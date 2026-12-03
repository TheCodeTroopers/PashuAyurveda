-- ============================================================================
-- PASHU AYURVEDA REPOSITORY — SUPABASE POSTGRES SCHEMA & RBAC RLS POLICIES
-- ============================================================================
-- Roles:
--   viewer   : Read published entries, manage own bookmarks
--   editor   : Create & edit drafts/submissions, upload clinical photos
--   reviewer : Review submissions, approve & publish, request revisions, archive
--   admin    : Full CRUD, delete entries, manage user roles, view audit logs
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PROFILES TABLE ----------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text not null default '',
  title text not null default 'Clinical Practitioner',
  role text not null default 'viewer' check (role in ('viewer', 'editor', 'reviewer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helper to fetch current user's role without RLS recursion
create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid()),
    'viewer'
  );
$$;

-- Automatically keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Prevent non-admins from escalating their own role via direct update
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if public.get_my_role() <> 'admin' then
      raise exception 'Only administrators can change user roles';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_role on public.profiles;
create trigger trg_guard_profile_role
  before update on public.profiles
  for each row execute function public.guard_profile_role_change();

-- Auto-create profile on signup; first user becomes admin automatically
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_count integer;
  assigned_role text;
begin
  select count(*) into user_count from public.profiles;
  if user_count = 0 then
    assigned_role := 'admin';
  else
    assigned_role := 'viewer';
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'User'), '@', 1)),
    assigned_role
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. CLINICAL ENTRIES TABLE --------------------------------------------------
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  category text not null check (category in ('Fundamentals', 'Disease', 'Preventive Care')),
  icon text not null default '📜',
  title text not null,
  sanskrit_name text not null default '',
  dosha_tags text[] not null default '{}',
  species_tags text[] not null default '{"Cattle","Buffalo"}',
  summary text not null default '',
  sections jsonb not null default '[]'::jsonb,
  images jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'in_review', 'published', 'archived')),
  review_note text not null default '',
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default 'Dr. Ravi Bhat',
  reviewed_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_entries_status_sort on public.entries (status, sort_order, created_at desc);
create index if not exists idx_entries_category on public.entries (category);
create index if not exists idx_entries_slug on public.entries (slug);

drop trigger if exists trg_entries_updated_at on public.entries;
create trigger trg_entries_updated_at
  before update on public.entries
  for each row execute function public.set_updated_at();

-- 3. BOOKMARKS TABLE ---------------------------------------------------------
create table if not exists public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_id uuid not null references public.entries(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);

-- 4. AUDIT LOGS TABLE --------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_type text not null,
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

-- 5. ENABLE ROW LEVEL SECURITY -----------------------------------------------
alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.bookmarks enable row level security;
alter table public.audit_logs enable row level security;

-- PROFILES POLICIES
drop policy if exists "profiles_select_self_or_staff" on public.profiles;
create policy "profiles_select_self_or_staff"
  on public.profiles for select
  using (
    auth.uid() = id
    or public.get_my_role() in ('admin', 'reviewer')
  );

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
  on public.profiles for update
  using (
    auth.uid() = id
    or public.get_my_role() = 'admin'
  )
  with check (
    auth.uid() = id
    or public.get_my_role() = 'admin'
  );

-- ENTRIES POLICIES
drop policy if exists "entries_select_published_or_staff" on public.entries;
create policy "entries_select_published_or_staff"
  on public.entries for select
  using (
    status = 'published'
    or public.get_my_role() in ('editor', 'reviewer', 'admin')
    or author_id = auth.uid()
  );

drop policy if exists "entries_insert_editor_or_admin" on public.entries;
create policy "entries_insert_editor_or_admin"
  on public.entries for insert
  with check (
    public.get_my_role() = 'admin'
    or (
      public.get_my_role() = 'editor'
      and status in ('draft', 'in_review')
    )
  );

drop policy if exists "entries_update_by_role" on public.entries;
create policy "entries_update_by_role"
  on public.entries for update
  using (
    public.get_my_role() = 'admin'
    or public.get_my_role() = 'reviewer'
    or (
      public.get_my_role() = 'editor'
      and status in ('draft', 'in_review')
    )
  )
  with check (
    public.get_my_role() = 'admin'
    or public.get_my_role() = 'reviewer'
    or (
      public.get_my_role() = 'editor'
      and status in ('draft', 'in_review')
    )
  );

drop policy if exists "entries_delete_admin_or_own_draft" on public.entries;
create policy "entries_delete_admin_or_own_draft"
  on public.entries for delete
  using (
    public.get_my_role() = 'admin'
    or (
      public.get_my_role() = 'editor'
      and author_id = auth.uid()
      and status = 'draft'
    )
  );

-- BOOKMARKS POLICIES
drop policy if exists "bookmarks_own_all" on public.bookmarks;
create policy "bookmarks_own_all"
  on public.bookmarks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- AUDIT LOGS POLICIES
drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select"
  on public.audit_logs for select
  using (public.get_my_role() = 'admin');

drop policy if exists "audit_logs_staff_insert" on public.audit_logs;
create policy "audit_logs_staff_insert"
  on public.audit_logs for insert
  with check (public.get_my_role() in ('editor', 'reviewer', 'admin'));

-- 6. SUPABASE STORAGE BUCKET FOR CLINICAL PHOTOS -----------------------------
insert into storage.buckets (id, name, public)
values ('entry-images', 'entry-images', true)
on conflict (id) do nothing;

drop policy if exists "entry_images_public_read" on storage.objects;
create policy "entry_images_public_read"
  on storage.objects for select
  using (bucket_id = 'entry-images');

drop policy if exists "entry_images_staff_upload" on storage.objects;
create policy "entry_images_staff_upload"
  on storage.objects for insert
  with check (
    bucket_id = 'entry-images'
    and public.get_my_role() in ('editor', 'admin')
  );

drop policy if exists "entry_images_staff_delete" on storage.objects;
create policy "entry_images_staff_delete"
  on storage.objects for delete
  using (
    bucket_id = 'entry-images'
    and public.get_my_role() in ('editor', 'admin')
  );
