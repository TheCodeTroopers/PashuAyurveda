-- ============================================================================
-- PASHU AYURVEDA — STAGE 3B GOOGLE DRIVE OAUTH 2.0 ADMIN CONNECTION
-- Stores per-admin encrypted Google OAuth refresh tokens & designated folder
-- ============================================================================

create table if not exists public.drive_connections (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null unique references public.profiles(id) on delete cascade,
  google_email text not null default '',
  encrypted_refresh_token text not null,
  access_token text not null default '',
  token_expires_at timestamptz,
  root_folder_id text,
  root_folder_name text not null default '',
  scopes text not null default 'https://www.googleapis.com/auth/drive.readonly',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_drive_connections_updated_at on public.drive_connections;
create trigger trg_drive_connections_updated_at
  before update on public.drive_connections
  for each row execute function public.set_updated_at();

alter table public.drive_connections enable row level security;

drop policy if exists "drive_connections_admin_own_all" on public.drive_connections;
create policy "drive_connections_admin_own_all"
  on public.drive_connections for all
  using (
    public.get_my_role() = 'admin'
    and admin_user_id = auth.uid()
  )
  with check (
    public.get_my_role() = 'admin'
    and admin_user_id = auth.uid()
  );
