-- ============================================================================
-- PASHU AYURVEDA — STAGE 5A AI-ASSISTED KNOWLEDGE EXTRACTION ENGINE
-- Minimal additive migration:
--   1. Separate `ai_extraction_jobs` lifecycle (does not disrupt Stage 4 `ingestion_jobs`)
--   2. Additive provenance/category/fingerprint columns on `staged_entries`
--   3. Atomic service_role RPCs (`SELECT ... FOR UPDATE SKIP LOCKED`)
-- ============================================================================

-- 1. AI EXTRACTION JOBS TABLE ------------------------------------------------
create table if not exists public.ai_extraction_jobs (
  id uuid primary key default gen_random_uuid(),
  source_document_id uuid not null references public.source_documents(id) on delete cascade,
  source_ingestion_job_id uuid not null references public.ingestion_jobs(id) on delete cascade,
  idempotency_key text unique,
  status text not null default 'queued' check (
    status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')
  ),
  current_stage text not null default 'init' check (
    current_stage in (
      'init',
      'loading_segments',
      'matching',
      'extracting',
      'validating',
      'saving',
      'done',
      'failed'
    )
  ),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  total_batches integer not null default 0 check (total_batches >= 0),
  completed_batches integer not null default 0 check (completed_batches >= 0),
  retry_count integer not null default 0 check (retry_count >= 0),
  max_retries integer not null default 3 check (max_retries >= 0),
  worker_id text,
  lease_expires_at timestamptz,
  last_heartbeat_at timestamptz,
  failure_stage text,
  error_details jsonb not null default '{}'::jsonb,
  provider_name text not null default '',
  model_name text not null default '',
  prompt_version text not null default '',
  proposals_created integer not null default 0 check (proposals_created >= 0),
  extraction_metadata jsonb not null default '{}'::jsonb,
  triggered_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_ai_extraction_jobs_timestamps check (
    completed_at is null or started_at is null or completed_at >= started_at
  )
);

create unique index if not exists uq_ai_extraction_jobs_active_per_doc
  on public.ai_extraction_jobs (source_document_id)
  where status in ('queued', 'running');

create index if not exists idx_ai_extraction_jobs_claimable
  on public.ai_extraction_jobs (status, lease_expires_at, created_at asc)
  where status in ('queued', 'running');

create index if not exists idx_ai_extraction_jobs_doc_created
  on public.ai_extraction_jobs (source_document_id, created_at desc);

-- 2. EXTEND STAGED_ENTRIES ADDITIVELY FOR STAGE 5A PROVENANCE & PROPOSALS ----
alter table public.staged_entries
  add column if not exists ai_extraction_job_id uuid references public.ai_extraction_jobs(id) on delete cascade,
  add column if not exists source_segment_id uuid references public.document_segments(id) on delete set null,
  add column if not exists knowledge_category text,
  add column if not exists original_term text not null default '',
  add column if not exists proposal_fingerprint text;

alter table public.staged_entries
  drop constraint if exists chk_staged_entries_knowledge_category;

alter table public.staged_entries
  add constraint chk_staged_entries_knowledge_category check (
    knowledge_category is null
    or knowledge_category in (
      'disease',
      'symptom',
      'medicinal_plant',
      'formulation',
      'formulation_ingredient',
      'preparation_method',
      'treatment_procedure',
      'concept_relationship'
    )
  );

create unique index if not exists uq_staged_entries_doc_fingerprint
  on public.staged_entries (source_document_id, proposal_fingerprint)
  where proposal_fingerprint is not null and review_status <> 'rejected';

create index if not exists idx_staged_entries_ai_job
  on public.staged_entries (ai_extraction_job_id)
  where ai_extraction_job_id is not null;

create index if not exists idx_staged_entries_knowledge_cat
  on public.staged_entries (knowledge_category)
  where knowledge_category is not null;

-- 3. RLS FOR AI_EXTRACTION_JOBS ----------------------------------------------
alter table public.ai_extraction_jobs enable row level security;

drop policy if exists "ai_extraction_jobs_staff_select" on public.ai_extraction_jobs;
create policy "ai_extraction_jobs_staff_select"
  on public.ai_extraction_jobs for select
  using (public.get_my_role() in ('editor', 'reviewer', 'admin'));

drop policy if exists "ai_extraction_jobs_admin_manage" on public.ai_extraction_jobs;
create policy "ai_extraction_jobs_admin_manage"
  on public.ai_extraction_jobs for all
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- 4. ATOMIC AI JOB CLAIMING RPC (SELECT ... FOR UPDATE SKIP LOCKED) ----------
create or replace function public.claim_next_ai_extraction_job(
  p_worker_id text,
  p_lease_seconds integer default 300
)
returns table (
  job_id uuid,
  source_document_id uuid,
  source_ingestion_job_id uuid,
  retry_count integer,
  max_retries integer,
  recovered_from_stale_lease boolean,
  filename text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.ai_extraction_jobs%rowtype;
  v_doc public.source_documents%rowtype;
  v_recovered boolean := false;
begin
  if p_worker_id is null or length(trim(p_worker_id)) = 0 then
    raise exception 'worker_id is required';
  end if;

  loop
    select j.*
      into v_job
      from public.ai_extraction_jobs j
     where j.status = 'queued'
        or (j.status = 'running' and j.lease_expires_at is not null and j.lease_expires_at < now())
     order by
       case when j.status = 'queued' then 0 else 1 end asc,
       j.created_at asc
     for update skip locked
     limit 1;

    exit when not found;

    if v_job.status = 'running' then
      if v_job.retry_count >= v_job.max_retries then
        update public.ai_extraction_jobs
           set status = 'failed',
               current_stage = 'failed',
               completed_at = now(),
               lease_expires_at = null,
               failure_stage = v_job.current_stage,
               error_details = jsonb_build_object(
                 'code', 'LEASE_EXHAUSTED',
                 'message', 'AI worker lease expired and max retries were exhausted.',
                 'previous_worker_id', v_job.worker_id
               )
         where id = v_job.id;
        continue;
      end if;
      v_recovered := true;
    else
      v_recovered := false;
    end if;

    select d.*
      into v_doc
      from public.source_documents d
     where d.id = v_job.source_document_id
     for share;

    if not found then
      update public.ai_extraction_jobs
         set status = 'failed',
             current_stage = 'failed',
             completed_at = now(),
             lease_expires_at = null,
             failure_stage = 'loading_segments',
             error_details = jsonb_build_object(
               'code', 'SOURCE_DOCUMENT_MISSING',
               'message', 'Referenced source_documents row no longer exists.'
             )
       where id = v_job.id;
      continue;
    end if;

    update public.ai_extraction_jobs
       set status = 'running',
           worker_id = p_worker_id,
           current_stage = 'loading_segments',
           progress = 5,
           retry_count = case when v_recovered then v_job.retry_count + 1 else v_job.retry_count end,
           started_at = coalesce(v_job.started_at, now()),
           last_heartbeat_at = now(),
           lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30))
     where id = v_job.id
     returning * into v_job;

    return query select
      v_job.id,
      v_job.source_document_id,
      v_job.source_ingestion_job_id,
      v_job.retry_count,
      v_job.max_retries,
      v_recovered,
      v_doc.filename;
    return;
  end loop;
end;
$$;

-- 5. HEARTBEAT & PROGRESS RPC ------------------------------------------------
create or replace function public.heartbeat_ai_extraction_job(
  p_job_id uuid,
  p_worker_id text,
  p_stage text,
  p_progress integer,
  p_completed_batches integer default null,
  p_total_batches integer default null,
  p_lease_seconds integer default 300
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  update public.ai_extraction_jobs
     set current_stage = p_stage,
         progress = greatest(0, least(100, p_progress)),
         completed_batches = coalesce(p_completed_batches, completed_batches),
         total_batches = coalesce(p_total_batches, total_batches),
         last_heartbeat_at = now(),
         lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30))
   where id = p_job_id
     and worker_id = p_worker_id
     and status = 'running';

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

-- 6. TRANSACTIONAL PROPOSAL PERSISTENCE & COMPLETION RPC ---------------------
create or replace function public.complete_ai_extraction_job_with_proposals(
  p_job_id uuid,
  p_worker_id text,
  p_proposals jsonb,
  p_provider_name text,
  p_model_name text,
  p_prompt_version text,
  p_extraction_metadata jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.ai_extraction_jobs%rowtype;
  v_inserted integer := 0;
begin
  select *
    into v_job
    from public.ai_extraction_jobs
   where id = p_job_id
   for update;

  if not found then
    raise exception 'AI extraction job % not found', p_job_id;
  end if;

  if v_job.status <> 'running' or v_job.worker_id is distinct from p_worker_id then
    raise exception 'Worker % does not hold active lock on AI job %', p_worker_id, p_job_id;
  end if;

  -- Idempotently replace only unreviewed pending AI proposals for this document;
  -- preserve human-reviewed ('needs_revision', 'approved', 'rejected', 'published') rows.
  delete from public.staged_entries
   where source_document_id = v_job.source_document_id
     and ai_extraction_job_id is not null
     and review_status = 'pending';

  insert into public.staged_entries (
    ingestion_job_id,
    ai_extraction_job_id,
    source_document_id,
    source_segment_id,
    knowledge_category,
    original_term,
    proposal_fingerprint,
    proposed_title,
    proposed_slug,
    proposed_category,
    matched_entry_id,
    proposed_action,
    confidence_score,
    extracted_payload,
    review_status
  )
  select
    v_job.source_ingestion_job_id,
    p_job_id,
    v_job.source_document_id,
    nullif(elem->>'source_segment_id', '')::uuid,
    nullif(elem->>'knowledge_category', ''),
    coalesce(elem->>'original_term', ''),
    nullif(elem->>'proposal_fingerprint', ''),
    coalesce(elem->>'proposed_title', 'Untitled Proposal'),
    coalesce(elem->>'proposed_slug', ''),
    coalesce(elem->>'proposed_category', 'Fundamentals'),
    nullif(elem->>'matched_entry_id', '')::uuid,
    coalesce(elem->>'proposed_action', 'create'),
    coalesce((elem->>'confidence_score')::numeric(4,3), 0.000),
    coalesce(elem->'extracted_payload', '{}'::jsonb),
    'pending'
  from jsonb_array_elements(coalesce(p_proposals, '[]'::jsonb)) as elem
  on conflict (source_document_id, proposal_fingerprint)
    where proposal_fingerprint is not null and review_status <> 'rejected'
    do nothing;

  get diagnostics v_inserted = row_count;

  update public.ai_extraction_jobs
     set status = 'succeeded',
         current_stage = 'done',
         progress = 100,
         completed_at = now(),
         lease_expires_at = null,
         last_heartbeat_at = now(),
         failure_stage = null,
         error_details = '{}'::jsonb,
         provider_name = coalesce(p_provider_name, ''),
         model_name = coalesce(p_model_name, ''),
         prompt_version = coalesce(p_prompt_version, ''),
         proposals_created = v_inserted,
         extraction_metadata = coalesce(p_extraction_metadata, '{}'::jsonb)
   where id = p_job_id;

  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_job.triggered_by,
    'ai-extractor-worker@system',
    'ai_extraction_job.completed',
    'ai_extraction_job',
    p_job_id::text,
    jsonb_build_object(
      'source_document_id', v_job.source_document_id,
      'source_ingestion_job_id', v_job.source_ingestion_job_id,
      'proposals_created', v_inserted,
      'provider_name', coalesce(p_provider_name, ''),
      'model_name', coalesce(p_model_name, ''),
      'prompt_version', coalesce(p_prompt_version, ''),
      'extraction_metadata', coalesce(p_extraction_metadata, '{}'::jsonb)
    )
  );

  return v_inserted;
end;
$$;

-- 7. BOUNDED RETRY & FAILURE RPC ---------------------------------------------
create or replace function public.fail_ai_extraction_job(
  p_job_id uuid,
  p_worker_id text,
  p_failure_stage text,
  p_error_details jsonb,
  p_retryable boolean default false
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.ai_extraction_jobs%rowtype;
  v_next_status text;
begin
  select *
    into v_job
    from public.ai_extraction_jobs
   where id = p_job_id
   for update;

  if not found then
    raise exception 'AI extraction job % not found', p_job_id;
  end if;

  if v_job.status <> 'running' or v_job.worker_id is distinct from p_worker_id then
    raise exception 'Worker % does not hold active lock on AI job %', p_worker_id, p_job_id;
  end if;

  if p_retryable and v_job.retry_count < v_job.max_retries then
    v_next_status := 'queued';
    update public.ai_extraction_jobs
       set status = 'queued',
           worker_id = null,
           lease_expires_at = null,
           retry_count = v_job.retry_count + 1,
           failure_stage = p_failure_stage,
           error_details = coalesce(p_error_details, '{}'::jsonb)
     where id = p_job_id;
  else
    v_next_status := 'failed';
    update public.ai_extraction_jobs
       set status = 'failed',
           current_stage = 'failed',
           completed_at = now(),
           lease_expires_at = null,
           failure_stage = p_failure_stage,
           error_details = coalesce(p_error_details, '{}'::jsonb)
     where id = p_job_id;
  end if;

  return v_next_status;
end;
$$;

-- 8. LOCK DOWN SECURITY DEFINER RPC EXECUTION TO SERVICE_ROLE ONLY -----------
revoke all on function public.claim_next_ai_extraction_job(text, integer) from public, anon, authenticated;
grant execute on function public.claim_next_ai_extraction_job(text, integer) to service_role;

revoke all on function public.heartbeat_ai_extraction_job(uuid, text, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.heartbeat_ai_extraction_job(uuid, text, text, integer, integer, integer, integer) to service_role;

revoke all on function public.complete_ai_extraction_job_with_proposals(uuid, text, jsonb, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_ai_extraction_job_with_proposals(uuid, text, jsonb, text, text, text, jsonb) to service_role;

revoke all on function public.fail_ai_extraction_job(uuid, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.fail_ai_extraction_job(uuid, text, text, jsonb, boolean) to service_role;
