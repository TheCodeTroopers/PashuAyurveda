-- ============================================================================
-- PASHU AYURVEDA — STAGE 2 ADDITIVE DOCUMENT INGESTION SCHEMA
-- Non-destructive migration: preserves profiles, entries, bookmarks, audit_logs
-- ============================================================================

-- 1. SOURCE DOCUMENTS --------------------------------------------------------
create table if not exists public.source_documents (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  drive_file_id text,
  drive_web_view_link text not null default '',
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
  ),
  file_size bigint not null check (file_size >= 0),
  checksum text not null,
  storage_path text not null,
  page_count integer check (page_count is null or page_count >= 0),
  processing_status text not null default 'pending' check (
    processing_status in (
      'pending',
      'queued',
      'processing',
      'extracted',
      'completed',
      'failed',
      'archived'
    )
  ),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_source_documents_updated_at on public.source_documents;
create trigger trg_source_documents_updated_at
  before update on public.source_documents
  for each row execute function public.set_updated_at();

-- 2. INGESTION JOBS ----------------------------------------------------------
create table if not exists public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  source_document_id uuid not null references public.source_documents(id) on delete cascade,
  idempotency_key text unique,
  status text not null default 'queued' check (
    status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')
  ),
  current_stage text not null default 'init' check (
    current_stage in (
      'init',
      'downloading',
      'extracting',
      'segmenting',
      'matching',
      'structuring',
      'staging',
      'done'
    )
  ),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  retry_count integer not null default 0 check (retry_count >= 0),
  error_details jsonb not null default '{}'::jsonb,
  triggered_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_ingestion_jobs_timestamps check (
    completed_at is null or started_at is null or completed_at >= started_at
  )
);

-- 3. DOCUMENT SEGMENTS -------------------------------------------------------
create table if not exists public.document_segments (
  id uuid primary key default gen_random_uuid(),
  source_document_id uuid not null references public.source_documents(id) on delete cascade,
  ingestion_job_id uuid not null references public.ingestion_jobs(id) on delete cascade,
  segment_order integer not null default 0 check (segment_order >= 0),
  detected_heading text not null default '',
  extracted_text text not null default '',
  structured_extraction jsonb not null default '{}'::jsonb,
  start_page integer check (start_page is null or start_page >= 1),
  end_page integer check (
    end_page is null or (start_page is not null and end_page >= start_page)
  ),
  detected_concept text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 4. STAGED ENTRIES ----------------------------------------------------------
create table if not exists public.staged_entries (
  id uuid primary key default gen_random_uuid(),
  ingestion_job_id uuid not null references public.ingestion_jobs(id) on delete cascade,
  source_document_id uuid not null references public.source_documents(id) on delete cascade,
  proposed_title text not null,
  proposed_slug text not null default '',
  proposed_category text not null check (
    proposed_category in ('Fundamentals', 'Disease', 'Preventive Care')
  ),
  matched_entry_id uuid references public.entries(id) on delete set null,
  published_entry_id uuid references public.entries(id) on delete set null,
  proposed_action text not null check (proposed_action in ('create', 'merge')),
  confidence_score numeric(4,3) not null default 0.000 check (
    confidence_score >= 0 and confidence_score <= 1
  ),
  extracted_payload jsonb not null default '{}'::jsonb,
  review_status text not null default 'pending' check (
    review_status in ('pending', 'needs_revision', 'approved', 'rejected', 'published')
  ),
  reviewer_notes text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_staged_action_match check (
    (proposed_action = 'create' and matched_entry_id is null)
    or (proposed_action = 'merge' and matched_entry_id is not null)
  )
);

drop trigger if exists trg_staged_entries_updated_at on public.staged_entries;
create trigger trg_staged_entries_updated_at
  before update on public.staged_entries
  for each row execute function public.set_updated_at();

-- 5. ENTRY SOURCES -----------------------------------------------------------
create table if not exists public.entry_sources (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries(id) on delete cascade,
  source_document_id uuid not null references public.source_documents(id) on delete restrict,
  staged_entry_id uuid references public.staged_entries(id) on delete set null,
  page_ranges jsonb not null default '[]'::jsonb,
  page_range_label text not null default '',
  relationship_type text not null default 'primary_source' check (
    relationship_type in (
      'primary_source',
      'supplemental',
      'dosage_reference',
      'case_study',
      'image_source'
    )
  ),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz not null default now(),
  constraint uq_entry_sources_unique_link unique (
    entry_id,
    source_document_id,
    relationship_type
  )
);

-- 6. INDEXES & DEDUPLICATION CONSTRAINTS -------------------------------------
create unique index if not exists uq_source_documents_drive_file_id
  on public.source_documents (drive_file_id)
  where drive_file_id is not null;

create unique index if not exists uq_source_documents_checksum
  on public.source_documents (checksum)
  where processing_status <> 'archived';

create index if not exists idx_source_documents_status_created
  on public.source_documents (processing_status, created_at desc);

create index if not exists idx_ingestion_jobs_doc_created
  on public.ingestion_jobs (source_document_id, created_at desc);

create index if not exists idx_ingestion_jobs_status_stage
  on public.ingestion_jobs (status, current_stage);

create unique index if not exists uq_ingestion_jobs_active_per_doc
  on public.ingestion_jobs (source_document_id)
  where status in ('queued', 'running');

create unique index if not exists uq_document_segments_job_order
  on public.document_segments (ingestion_job_id, segment_order);

create index if not exists idx_document_segments_doc_pages
  on public.document_segments (source_document_id, start_page, end_page);

create index if not exists idx_document_segments_concept
  on public.document_segments (detected_concept)
  where detected_concept <> '';

create index if not exists idx_staged_entries_review_queue
  on public.staged_entries (review_status, created_at desc);

create index if not exists idx_staged_entries_matched_entry
  on public.staged_entries (matched_entry_id)
  where matched_entry_id is not null;

create index if not exists idx_staged_entries_job
  on public.staged_entries (ingestion_job_id);

create index if not exists idx_entry_sources_entry
  on public.entry_sources (entry_id);

create index if not exists idx_entry_sources_source_doc
  on public.entry_sources (source_document_id);

-- 7. ENABLE ROW LEVEL SECURITY & POLICIES ------------------------------------
alter table public.source_documents enable row level security;
alter table public.ingestion_jobs enable row level security;
alter table public.document_segments enable row level security;
alter table public.staged_entries enable row level security;
alter table public.entry_sources enable row level security;

-- SOURCE DOCUMENTS
drop policy if exists "source_docs_staff_select" on public.source_documents;
create policy "source_docs_staff_select"
  on public.source_documents for select
  using (public.get_my_role() in ('editor', 'reviewer', 'admin'));

drop policy if exists "source_docs_editor_admin_insert" on public.source_documents;
create policy "source_docs_editor_admin_insert"
  on public.source_documents for insert
  with check (public.get_my_role() in ('editor', 'admin'));

drop policy if exists "source_docs_admin_update" on public.source_documents;
create policy "source_docs_admin_update"
  on public.source_documents for update
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "source_docs_admin_delete" on public.source_documents;
create policy "source_docs_admin_delete"
  on public.source_documents for delete
  using (public.get_my_role() = 'admin');

-- INGESTION JOBS
drop policy if exists "ingestion_jobs_staff_select" on public.ingestion_jobs;
create policy "ingestion_jobs_staff_select"
  on public.ingestion_jobs for select
  using (public.get_my_role() in ('editor', 'reviewer', 'admin'));

drop policy if exists "ingestion_jobs_editor_admin_insert" on public.ingestion_jobs;
create policy "ingestion_jobs_editor_admin_insert"
  on public.ingestion_jobs for insert
  with check (
    public.get_my_role() in ('editor', 'admin')
    and status = 'queued'
    and current_stage = 'init'
  );

drop policy if exists "ingestion_jobs_admin_manage" on public.ingestion_jobs;
create policy "ingestion_jobs_admin_manage"
  on public.ingestion_jobs for all
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- DOCUMENT SEGMENTS
drop policy if exists "document_segments_staff_select" on public.document_segments;
create policy "document_segments_staff_select"
  on public.document_segments for select
  using (public.get_my_role() in ('editor', 'reviewer', 'admin'));

drop policy if exists "document_segments_admin_delete" on public.document_segments;
create policy "document_segments_admin_delete"
  on public.document_segments for delete
  using (public.get_my_role() = 'admin');

-- STAGED ENTRIES
drop policy if exists "staged_entries_staff_select" on public.staged_entries;
create policy "staged_entries_staff_select"
  on public.staged_entries for select
  using (public.get_my_role() in ('editor', 'reviewer', 'admin'));

drop policy if exists "staged_entries_editor_reviewer_admin_update" on public.staged_entries;
create policy "staged_entries_editor_reviewer_admin_update"
  on public.staged_entries for update
  using (
    public.get_my_role() in ('reviewer', 'admin')
    or (
      public.get_my_role() = 'editor'
      and review_status in ('pending', 'needs_revision')
    )
  )
  with check (
    public.get_my_role() in ('reviewer', 'admin')
    or (
      public.get_my_role() = 'editor'
      and review_status in ('pending', 'needs_revision')
    )
  );

drop policy if exists "staged_entries_admin_delete" on public.staged_entries;
create policy "staged_entries_admin_delete"
  on public.staged_entries for delete
  using (public.get_my_role() = 'admin');

-- Prevent editors from self-approving or publishing staged entries
create or replace function public.guard_staged_entry_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    new.review_status in ('approved', 'rejected', 'published')
    and new.review_status is distinct from old.review_status
  ) then
    if public.get_my_role() not in ('reviewer', 'admin') then
      raise exception 'Only clinical reviewers or administrators can approve, reject, or publish staged entries';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_staged_entry_review on public.staged_entries;
create trigger trg_guard_staged_entry_review
  before update on public.staged_entries
  for each row execute function public.guard_staged_entry_review();

-- ENTRY SOURCES
drop policy if exists "entry_sources_select_published_or_staff" on public.entry_sources;
create policy "entry_sources_select_published_or_staff"
  on public.entry_sources for select
  using (
    public.get_my_role() in ('editor', 'reviewer', 'admin')
    or exists (
      select 1 from public.entries e
      where e.id = entry_sources.entry_id
        and e.status = 'published'
    )
  );

drop policy if exists "entry_sources_reviewer_admin_write" on public.entry_sources;
create policy "entry_sources_reviewer_admin_write"
  on public.entry_sources for all
  using (public.get_my_role() in ('reviewer', 'admin'))
  with check (public.get_my_role() in ('reviewer', 'admin'));

-- 8. PRIVATE STORAGE BUCKET FOR SOURCE PDF / DOCX FILES ----------------------
insert into storage.buckets (id, name, public)
values ('source-documents', 'source-documents', false)
on conflict (id) do nothing;

drop policy if exists "source_docs_bucket_staff_read" on storage.objects;
create policy "source_docs_bucket_staff_read"
  on storage.objects for select
  using (
    bucket_id = 'source-documents'
    and public.get_my_role() in ('editor', 'reviewer', 'admin')
  );

drop policy if exists "source_docs_bucket_editor_admin_upload" on storage.objects;
create policy "source_docs_bucket_editor_admin_upload"
  on storage.objects for insert
  with check (
    bucket_id = 'source-documents'
    and public.get_my_role() in ('editor', 'admin')
  );

drop policy if exists "source_docs_bucket_admin_delete" on storage.objects;
create policy "source_docs_bucket_admin_delete"
  on storage.objects for delete
  using (
    bucket_id = 'source-documents'
    and public.get_my_role() = 'admin'
  );
