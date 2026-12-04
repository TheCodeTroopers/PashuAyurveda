-- ============================================================================
-- PASHU AYURVEDA — STAGE 4 DOCUMENT EXTRACTION & ATOMIC WORKER COORDINATION
-- Additive migration extending ingestion_jobs + adding service_role RPCs
-- ============================================================================

-- 1. EXTEND INGESTION_JOBS WITH LEASE, HEARTBEAT & RETRY METADATA -----------
alter table public.ingestion_jobs
  add column if not exists worker_id text,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists last_heartbeat_at timestamptz,
  add column if not exists max_retries integer not null default 3 check (max_retries >= 0),
  add column if not exists failure_stage text,
  add column if not exists extraction_metadata jsonb not null default '{}'::jsonb;

-- Expand current_stage constraint to support Stage 4 extraction & OCR stages
alter table public.ingestion_jobs
  drop constraint if exists ingestion_jobs_current_stage_check;

alter table public.ingestion_jobs
  add constraint ingestion_jobs_current_stage_check check (
    current_stage in (
      'init',
      'downloading',
      'validating',
      'extracting',
      'ocr',
      'segmenting',
      'saving',
      'matching',
      'structuring',
      'staging',
      'done',
      'completed'
    )
  );

create index if not exists idx_ingestion_jobs_claimable
  on public.ingestion_jobs (status, lease_expires_at, created_at asc)
  where status in ('queued', 'running');

-- 2. ATOMIC JOB CLAIMING RPC (SELECT ... FOR UPDATE SKIP LOCKED) ---------------
create or replace function public.claim_next_ingestion_job(
  p_worker_id text,
  p_lease_seconds integer default 300
)
returns table (
  job_id uuid,
  source_document_id uuid,
  retry_count integer,
  max_retries integer,
  recovered_from_stale_lease boolean,
  filename text,
  mime_type text,
  file_size bigint,
  checksum text,
  storage_path text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.ingestion_jobs%rowtype;
  v_doc public.source_documents%rowtype;
  v_recovered boolean := false;
begin
  if p_worker_id is null or length(trim(p_worker_id)) = 0 then
    raise exception 'worker_id is required';
  end if;

  loop
    select j.*
      into v_job
      from public.ingestion_jobs j
     where j.status = 'queued'
        or (j.status = 'running' and j.lease_expires_at is not null and j.lease_expires_at < now())
     order by
       case when j.status = 'queued' then 0 else 1 end asc,
       j.created_at asc
     for update skip locked
     limit 1;

    exit when not found;

    if v_job.status = 'running' then
      -- Recovering an abandoned lease
      if v_job.retry_count >= v_job.max_retries then
        update public.ingestion_jobs
           set status = 'failed',
               completed_at = now(),
               lease_expires_at = null,
               failure_stage = v_job.current_stage,
               error_details = jsonb_build_object(
                 'code', 'LEASE_EXHAUSTED',
                 'message', 'Worker lease expired and max retries were exhausted.',
                 'previous_worker_id', v_job.worker_id
               )
         where id = v_job.id;

        update public.source_documents
           set processing_status = 'failed'
         where id = v_job.source_document_id;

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
      update public.ingestion_jobs
         set status = 'failed',
             completed_at = now(),
             lease_expires_at = null,
             failure_stage = 'validating',
             error_details = jsonb_build_object(
               'code', 'SOURCE_DOCUMENT_MISSING',
               'message', 'Referenced source_documents row no longer exists.'
             )
       where id = v_job.id;
      continue;
    end if;

    update public.ingestion_jobs
       set status = 'running',
           worker_id = p_worker_id,
           current_stage = 'downloading',
           progress = 5,
           retry_count = case when v_recovered then v_job.retry_count + 1 else v_job.retry_count end,
           started_at = coalesce(v_job.started_at, now()),
           last_heartbeat_at = now(),
           lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30))
     where id = v_job.id
     returning * into v_job;

    update public.source_documents
       set processing_status = 'processing'
     where id = v_doc.id;

    return query select
      v_job.id,
      v_job.source_document_id,
      v_job.retry_count,
      v_job.max_retries,
      v_recovered,
      v_doc.filename,
      v_doc.mime_type,
      v_doc.file_size,
      v_doc.checksum,
      v_doc.storage_path;
    return;
  end loop;
end;
$$;

-- 3. WORKER HEARTBEAT & STAGE PROGRESS RPC -----------------------------------
create or replace function public.heartbeat_ingestion_job(
  p_job_id uuid,
  p_worker_id text,
  p_stage text,
  p_progress integer,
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
  update public.ingestion_jobs
     set current_stage = p_stage,
         progress = greatest(0, least(100, p_progress)),
         last_heartbeat_at = now(),
         lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30))
   where id = p_job_id
     and worker_id = p_worker_id
     and status = 'running';

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

-- 4. TRANSACTIONAL SEGMENT PERSISTENCE & JOB COMPLETION RPC ------------------
create or replace function public.complete_ingestion_job_with_segments(
  p_job_id uuid,
  p_worker_id text,
  p_segments jsonb,
  p_page_count integer,
  p_extraction_metadata jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.ingestion_jobs%rowtype;
  v_inserted integer := 0;
begin
  select *
    into v_job
    from public.ingestion_jobs
   where id = p_job_id
   for update;

  if not found then
    raise exception 'Ingestion job % not found', p_job_id;
  end if;

  if v_job.status <> 'running' or v_job.worker_id is distinct from p_worker_id then
    raise exception 'Worker % does not hold active lock on job %', p_worker_id, p_job_id;
  end if;

  -- Idempotent replacement of extracted segments for this source document
  delete from public.document_segments
   where source_document_id = v_job.source_document_id;

  insert into public.document_segments (
    source_document_id,
    ingestion_job_id,
    segment_order,
    detected_heading,
    extracted_text,
    structured_extraction,
    start_page,
    end_page,
    detected_concept,
    metadata
  )
  select
    v_job.source_document_id,
    p_job_id,
    (elem->>'segment_order')::integer,
    coalesce(elem->>'detected_heading', ''),
    coalesce(elem->>'extracted_text', ''),
    coalesce(elem->'structured_extraction', '{}'::jsonb),
    nullif(elem->>'start_page', '')::integer,
    nullif(elem->>'end_page', '')::integer,
    coalesce(elem->>'detected_concept', ''),
    coalesce(elem->'metadata', '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_segments, '[]'::jsonb)) as elem;

  get diagnostics v_inserted = row_count;

  update public.ingestion_jobs
     set status = 'succeeded',
         current_stage = 'done',
         progress = 100,
         completed_at = now(),
         lease_expires_at = null,
         last_heartbeat_at = now(),
         failure_stage = null,
         error_details = '{}'::jsonb,
         extraction_metadata = coalesce(p_extraction_metadata, '{}'::jsonb)
   where id = p_job_id;

  update public.source_documents
     set processing_status = 'extracted',
         page_count = coalesce(p_page_count, page_count)
   where id = v_job.source_document_id;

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
    'extractor-worker@system',
    'ingestion_job.extracted',
    'ingestion_job',
    p_job_id::text,
    jsonb_build_object(
      'source_document_id', v_job.source_document_id,
      'segment_count', v_inserted,
      'page_count', p_page_count,
      'extraction_metadata', coalesce(p_extraction_metadata, '{}'::jsonb)
    )
  );

  return v_inserted;
end;
$$;

-- 5. BOUNDED RETRY & FAILURE RECORDING RPC -----------------------------------
create or replace function public.fail_ingestion_job(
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
  v_job public.ingestion_jobs%rowtype;
  v_next_status text;
begin
  select *
    into v_job
    from public.ingestion_jobs
   where id = p_job_id
   for update;

  if not found then
    raise exception 'Ingestion job % not found', p_job_id;
  end if;

  if v_job.status <> 'running' or v_job.worker_id is distinct from p_worker_id then
    raise exception 'Worker % does not hold active lock on job %', p_worker_id, p_job_id;
  end if;

  if p_retryable and v_job.retry_count < v_job.max_retries then
    v_next_status := 'queued';
    update public.ingestion_jobs
       set status = 'queued',
           worker_id = null,
           lease_expires_at = null,
           retry_count = v_job.retry_count + 1,
           failure_stage = p_failure_stage,
           error_details = coalesce(p_error_details, '{}'::jsonb)
     where id = p_job_id;

    update public.source_documents
       set processing_status = 'queued'
     where id = v_job.source_document_id;
  else
    v_next_status := 'failed';
    update public.ingestion_jobs
       set status = 'failed',
           completed_at = now(),
           lease_expires_at = null,
           failure_stage = p_failure_stage,
           error_details = coalesce(p_error_details, '{}'::jsonb)
     where id = p_job_id;

    update public.source_documents
       set processing_status = 'failed'
     where id = v_job.source_document_id;
  end if;

  return v_next_status;
end;
$$;

-- 6. LOCK DOWN SECURITY DEFINER RPC EXECUTION TO SERVICE_ROLE ONLY -----------
revoke all on function public.claim_next_ingestion_job(text, integer) from public, anon, authenticated;
grant execute on function public.claim_next_ingestion_job(text, integer) to service_role;

revoke all on function public.heartbeat_ingestion_job(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.heartbeat_ingestion_job(uuid, text, text, integer, integer) to service_role;

revoke all on function public.complete_ingestion_job_with_segments(uuid, text, jsonb, integer, jsonb) from public, anon, authenticated;
grant execute on function public.complete_ingestion_job_with_segments(uuid, text, jsonb, integer, jsonb) to service_role;

revoke all on function public.fail_ingestion_job(uuid, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.fail_ingestion_job(uuid, text, text, jsonb, boolean) to service_role;
