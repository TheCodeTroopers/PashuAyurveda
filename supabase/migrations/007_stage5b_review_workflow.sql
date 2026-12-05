-- ============================================================================
-- PASHU AYURVEDA — STAGE 5B PHASE 1: DOCTOR REVIEW & CONVERSION WORKFLOW
-- Strict additive migration (never modifies migrations 001-006).
--
-- Goals:
--   1. Preserve original Stage 5A `extracted_payload` and provenance as immutable.
--   2. Store veterinarian-edited content separately in `reviewed_payload`.
--   3. Track `reviewed_entry_id` separately from `published_entry_id`.
--   4. Enforce valid `review_status` transitions and optimistic locking (`review_version`).
--   5. Provide atomic SECURITY DEFINER RPCs using `auth.uid()` and `SELECT ... FOR UPDATE`.
-- ============================================================================

-- 1. ADDITIVE COLUMNS ON STAGED_ENTRIES --------------------------------------
alter table public.staged_entries
  add column if not exists reviewed_payload jsonb,
  add column if not exists last_edited_by uuid references public.profiles(id) on delete set null,
  add column if not exists last_edited_at timestamptz,
  add column if not exists reviewed_entry_id uuid references public.entries(id) on delete set null,
  add column if not exists review_version integer not null default 1 check (review_version >= 1);

create index if not exists idx_staged_entries_reviewed_entry
  on public.staged_entries (reviewed_entry_id)
  where reviewed_entry_id is not null;

create index if not exists idx_staged_entries_doc_fingerprint_all
  on public.staged_entries (source_document_id, proposal_fingerprint)
  where proposal_fingerprint is not null;

create index if not exists idx_staged_entries_review_filters
  on public.staged_entries (review_status, source_document_id, knowledge_category, created_at desc);

-- 2. IMMUTABILITY, TRANSITION & CONCURRENCY GUARD TRIGGER --------------------
create or replace function public.guard_staged_entry_stage5b_integrity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target_entry_status text;
begin
  -- Preserve Stage 5A AI extraction evidence and immutable provenance
  if new.extracted_payload is distinct from old.extracted_payload then
    raise exception 'Original extracted_payload is immutable; store edits in reviewed_payload';
  end if;

  if new.source_document_id is distinct from old.source_document_id
     or new.ingestion_job_id is distinct from old.ingestion_job_id
     or new.ai_extraction_job_id is distinct from old.ai_extraction_job_id
     or new.source_segment_id is distinct from old.source_segment_id
     or new.knowledge_category is distinct from old.knowledge_category
     or new.original_term is distinct from old.original_term
     or new.proposal_fingerprint is distinct from old.proposal_fingerprint then
    raise exception 'Source provenance fields on staged_entries are immutable';
  end if;

  -- Enforce strict review_status lifecycle transitions
  if new.review_status is distinct from old.review_status then
    if old.review_status = 'pending' then
      if new.review_status not in ('needs_revision', 'approved', 'rejected') then
        raise exception 'Invalid review_status transition from pending to %', new.review_status;
      end if;
    elsif old.review_status = 'needs_revision' then
      if new.review_status not in ('pending', 'approved', 'rejected') then
        raise exception 'Invalid review_status transition from needs_revision to %', new.review_status;
      end if;
    elsif old.review_status = 'approved' then
      if new.review_status <> 'published' then
        raise exception 'Invalid review_status transition from approved to %', new.review_status;
      end if;
      if new.published_entry_id is null then
        raise exception 'published_entry_id must be set when transitioning approved -> published';
      end if;
      select status
        into v_target_entry_status
        from public.entries
       where id = new.published_entry_id;
      if v_target_entry_status is distinct from 'published' then
        raise exception 'Proposal can become published only after referenced entry % is published', new.published_entry_id;
      end if;
    elsif old.review_status = 'rejected' then
      raise exception 'Rejected proposals are terminal and cannot transition to %', new.review_status;
    elsif old.review_status = 'published' then
      raise exception 'Published proposals are terminal and cannot transition to %', new.review_status;
    end if;
  end if;

  -- Reject setting published_entry_id prematurely while not published
  if new.published_entry_id is not null and new.review_status <> 'published' then
    raise exception 'published_entry_id may only be set when review_status is published';
  end if;

  -- Monotonically increment optimistic concurrency version on every row update
  new.review_version := old.review_version + 1;
  return new;
end;
$$;

drop trigger if exists trg_guard_staged_entry_stage5b_integrity on public.staged_entries;
create trigger trg_guard_staged_entry_stage5b_integrity
  before update on public.staged_entries
  for each row execute function public.guard_staged_entry_stage5b_integrity();

-- 3. SYNC APPROVED PROPOSALS WHEN RESULTING ENTRY IS ACTUALLY PUBLISHED ------
create or replace function public.sync_staged_entries_on_entry_publish()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    v_role := public.get_my_role();
    if v_role in ('reviewer', 'admin') then
      update public.staged_entries
         set review_status = 'published',
             published_entry_id = new.id
       where reviewed_entry_id = new.id
         and review_status = 'approved';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_staged_entries_on_entry_publish on public.entries;
create trigger trg_sync_staged_entries_on_entry_publish
  after update of status on public.entries
  for each row execute function public.sync_staged_entries_on_entry_publish();

-- 4. INTERNAL SLUG HELPER ----------------------------------------------------
create or replace function public._generate_unique_entry_slug(p_base text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_clean text;
  v_candidate text;
  v_suffix integer := 1;
begin
  v_clean := regexp_replace(lower(btrim(coalesce(p_base, ''))), '[^a-z0-9]+', '-', 'g');
  v_clean := regexp_replace(v_clean, '^-+|-+$', '', 'g');
  v_clean := left(v_clean, 72);
  if v_clean = '' then
    v_clean := 'clinical-entry';
  end if;

  v_candidate := v_clean;
  while exists (select 1 from public.entries where slug = v_candidate) loop
    v_suffix := v_suffix + 1;
    v_candidate := left(v_clean, 64) || '-' || v_suffix::text;
  end loop;

  return v_candidate;
end;
$$;

-- 5. REVIEW HISTORY READ RPC (SCOPED TO TARGET STAGED ENTRY) -----------------
create or replace function public.get_staged_proposal_review_history(
  p_proposal_id uuid
)
returns table (
  id uuid,
  actor_id uuid,
  actor_email text,
  action text,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.get_my_role();
begin
  if v_uid is null or v_role not in ('reviewer', 'admin') then
    raise exception 'Only clinical reviewers or administrators can inspect review history'
      using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.actor_id,
    a.actor_email,
    a.action,
    a.target_type,
    a.target_id,
    a.details,
    a.created_at
  from public.audit_logs a
  where a.target_type = 'staged_entry'
    and a.target_id = p_proposal_id::text
  order by a.created_at desc
  limit 100;
end;
$$;

-- 6. RPC: SAVE EDITS, REQUEST REVISION, OR REJECT ----------------------------
create or replace function public.review_update_staged_proposal(
  p_proposal_id uuid,
  p_operation text,
  p_reviewed_payload jsonb default null,
  p_reviewer_notes text default null,
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.get_my_role();
  v_actor_email text;
  v_prop public.staged_entries%rowtype;
  v_notes text := btrim(coalesce(p_reviewer_notes, ''));
  v_next_status text;
  v_audit_action text;
  v_has_payload boolean := p_reviewed_payload is not null and jsonb_typeof(p_reviewed_payload) = 'object';
  v_new_version integer;
begin
  if v_uid is null or v_role not in ('reviewer', 'admin') then
    raise exception 'Only clinical reviewers or administrators can review staged proposals'
      using errcode = '42501';
  end if;

  if p_operation not in ('save_edits', 'request_revision', 'reject') then
    raise exception 'Unsupported review operation: %', coalesce(p_operation, '<null>')
      using errcode = '22023';
  end if;

  select email
    into v_actor_email
    from public.profiles
   where id = v_uid;

  select *
    into v_prop
    from public.staged_entries
   where id = p_proposal_id
   for update;

  if not found then
    raise exception 'Staged proposal % not found', p_proposal_id
      using errcode = 'P0002';
  end if;

  if p_expected_version is not null and v_prop.review_version <> p_expected_version then
    raise exception 'Version conflict: expected %, current %', p_expected_version, v_prop.review_version
      using errcode = '40001';
  end if;

  if v_prop.review_status in ('approved', 'rejected', 'published') then
    raise exception 'Proposal in status % cannot be modified', v_prop.review_status
      using errcode = '40900';
  end if;

  if p_operation = 'save_edits' then
    if not v_has_payload then
      raise exception 'save_edits requires a valid reviewed_payload JSON object'
        using errcode = '22023';
    end if;
    v_next_status := v_prop.review_status;
    v_audit_action := 'staged_entry.edited';

    update public.staged_entries
       set reviewed_payload = p_reviewed_payload,
           last_edited_by = v_uid,
           last_edited_at = now(),
           reviewer_notes = case
             when p_reviewer_notes is not null then v_notes
             else reviewer_notes
           end
     where id = p_proposal_id
     returning review_version into v_new_version;

  elsif p_operation = 'request_revision' then
    if v_notes = '' then
      raise exception 'Requesting revision requires a non-empty reviewer note'
        using errcode = '22023';
    end if;
    v_next_status := 'needs_revision';
    v_audit_action := 'staged_entry.needs_revision';

    update public.staged_entries
       set review_status = v_next_status,
           reviewer_notes = v_notes,
           reviewed_by = v_uid,
           reviewed_at = now(),
           reviewed_payload = case when v_has_payload then p_reviewed_payload else reviewed_payload end,
           last_edited_by = case when v_has_payload then v_uid else last_edited_by end,
           last_edited_at = case when v_has_payload then now() else last_edited_at end
     where id = p_proposal_id
     returning review_version into v_new_version;

  else
    -- reject
    if v_notes = '' then
      raise exception 'Rejecting a proposal requires a non-empty reason'
        using errcode = '22023';
    end if;
    v_next_status := 'rejected';
    v_audit_action := 'staged_entry.rejected';

    update public.staged_entries
       set review_status = v_next_status,
           reviewer_notes = v_notes,
           reviewed_by = v_uid,
           reviewed_at = now(),
           reviewed_payload = case when v_has_payload then p_reviewed_payload else reviewed_payload end,
           last_edited_by = case when v_has_payload then v_uid else last_edited_by end,
           last_edited_at = case when v_has_payload then now() else last_edited_at end
     where id = p_proposal_id
     returning review_version into v_new_version;
  end if;

  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_uid,
    coalesce(v_actor_email, ''),
    v_audit_action,
    'staged_entry',
    p_proposal_id::text,
    jsonb_build_object(
      'previous_status', v_prop.review_status,
      'new_status', v_next_status,
      'operation', p_operation,
      'reviewer_notes', v_notes,
      'source_document_id', v_prop.source_document_id,
      'source_segment_id', v_prop.source_segment_id,
      'knowledge_category', v_prop.knowledge_category,
      'original_term', v_prop.original_term,
      'review_version', v_new_version,
      'edited_payload_saved', v_has_payload
    )
  );

  return jsonb_build_object(
    'ok', true,
    'proposal_id', p_proposal_id,
    'review_status', v_next_status,
    'review_version', v_new_version,
    'reviewed_by', v_uid,
    'reviewed_entry_id', v_prop.reviewed_entry_id,
    'published_entry_id', v_prop.published_entry_id,
    'audit_action', v_audit_action
  );
end;
$$;

-- 7. RPC: ATOMIC APPROVE & CONVERT (CREATE OR MERGE) ------------------------
create or replace function public.approve_and_convert_staged_proposal(
  p_proposal_id uuid,
  p_mode text,
  p_target_entry_id uuid default null,
  p_reviewed_payload jsonb default null,
  p_reviewer_notes text default '',
  p_relationship_type text default 'primary_source',
  p_confirm_published_target boolean default false,
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.get_my_role();
  v_actor_email text;
  v_actor_name text;
  v_prop public.staged_entries%rowtype;
  v_doc public.source_documents%rowtype;
  v_seg public.document_segments%rowtype;
  v_has_seg boolean := false;
  v_target_entry public.entries%rowtype;
  v_effective_payload jsonb;
  v_title text;
  v_category text;
  v_sanskrit_name text;
  v_summary text;
  v_icon text;
  v_dosha_tags text[];
  v_species_tags text[];
  v_sections jsonb;
  v_existing_sections jsonb;
  v_merged_sections jsonb;
  v_slug text;
  v_entry_id uuid;
  v_previous_entry_status text;
  v_rel_type text := coalesce(nullif(btrim(p_relationship_type), ''), 'primary_source');
  v_notes text := btrim(coalesce(p_reviewer_notes, ''));
  v_page_ranges jsonb := '[]'::jsonb;
  v_page_range_label text := '';
  v_existing_source public.entry_sources%rowtype;
  v_merged_page_ranges jsonb;
  v_merged_label text;
  v_new_version integer;
begin
  if v_uid is null or v_role not in ('reviewer', 'admin') then
    raise exception 'Only clinical reviewers or administrators can approve staged proposals'
      using errcode = '42501';
  end if;

  if p_mode not in ('create', 'merge') then
    raise exception 'Invalid approval mode % (expected create or merge)', coalesce(p_mode, '<null>')
      using errcode = '22023';
  end if;

  if p_mode = 'create' and p_target_entry_id is not null then
    raise exception 'target_entry_id must be null when mode is create'
      using errcode = '22023';
  end if;

  if p_mode = 'merge' and p_target_entry_id is null then
    raise exception 'target_entry_id is required when mode is merge'
      using errcode = '22023';
  end if;

  if v_rel_type not in ('primary_source', 'supplemental', 'dosage_reference', 'case_study', 'image_source') then
    raise exception 'Invalid relationship_type: %', v_rel_type
      using errcode = '22023';
  end if;

  select email, full_name
    into v_actor_email, v_actor_name
    from public.profiles
   where id = v_uid;

  select *
    into v_prop
    from public.staged_entries
   where id = p_proposal_id
   for update;

  if not found then
    raise exception 'Staged proposal % not found', p_proposal_id
      using errcode = 'P0002';
  end if;

  if v_prop.review_status = 'rejected' then
    raise exception 'Rejected proposals cannot be approved'
      using errcode = '40900';
  end if;

  -- Idempotent guard: already approved/converted in an earlier call
  if v_prop.review_status in ('approved', 'published') or v_prop.reviewed_entry_id is not null then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'proposal_id', v_prop.id,
      'mode', v_prop.proposed_action,
      'review_status', v_prop.review_status,
      'review_version', v_prop.review_version,
      'reviewed_entry_id', v_prop.reviewed_entry_id,
      'published_entry_id', v_prop.published_entry_id
    );
  end if;

  if p_expected_version is not null and v_prop.review_version <> p_expected_version then
    raise exception 'Version conflict: expected %, current %', p_expected_version, v_prop.review_version
      using errcode = '40001';
  end if;

  select *
    into v_doc
    from public.source_documents
   where id = v_prop.source_document_id;

  if not found then
    raise exception 'Source document % not found', v_prop.source_document_id
      using errcode = 'P0002';
  end if;

  if v_prop.source_segment_id is not null then
    select *
      into v_seg
      from public.document_segments
     where id = v_prop.source_segment_id;
    v_has_seg := found;
  end if;

  -- Preserve DOCX null page semantics strictly; keep actual PDF page ranges
  if v_has_seg and v_seg.start_page is not null then
    v_page_ranges := jsonb_build_array(
      jsonb_build_object('start', v_seg.start_page, 'end', coalesce(v_seg.end_page, v_seg.start_page))
    );
    if v_seg.end_page is null or v_seg.end_page = v_seg.start_page then
      v_page_range_label := format('p. %s', v_seg.start_page);
    else
      v_page_range_label := format('pp. %s-%s', v_seg.start_page, v_seg.end_page);
    end if;
  else
    v_page_ranges := '[]'::jsonb;
    if v_has_seg then
      v_page_range_label := format(
        'Segment #%s%s',
        v_seg.segment_order,
        case
          when nullif(btrim(coalesce(v_seg.detected_heading, '')), '') is not null
          then ' · ' || left(btrim(v_seg.detected_heading), 80)
          else ''
        end
      );
    else
      v_page_range_label := 'Unpaginated source segment';
    end if;
  end if;

  -- Determine effective reviewed payload (never overwrites staged_entries.extracted_payload)
  if p_reviewed_payload is not null and jsonb_typeof(p_reviewed_payload) = 'object' then
    v_effective_payload := p_reviewed_payload;
  elsif v_prop.reviewed_payload is not null and jsonb_typeof(v_prop.reviewed_payload) = 'object' then
    v_effective_payload := v_prop.reviewed_payload;
  else
    v_effective_payload := v_prop.extracted_payload;
  end if;

  v_title := coalesce(nullif(btrim(v_effective_payload->>'title'), ''), v_prop.proposed_title);
  v_category := coalesce(nullif(btrim(v_effective_payload->>'category'), ''), v_prop.proposed_category);
  if v_category not in ('Fundamentals', 'Disease', 'Preventive Care') then
    raise exception 'Invalid entry category: %', v_category
      using errcode = '22023';
  end if;

  v_sanskrit_name := coalesce(
    nullif(btrim(v_effective_payload->>'sanskrit_name'), ''),
    nullif(btrim(v_prop.original_term), ''),
    ''
  );
  v_summary := coalesce(
    nullif(btrim(v_effective_payload->>'summary'), ''),
    nullif(btrim(v_effective_payload->>'description'), ''),
    ''
  );
  v_icon := coalesce(nullif(btrim(v_effective_payload->>'icon'), ''), '📜');

  select coalesce(array_agg(elem), '{}'::text[])
    into v_dosha_tags
    from jsonb_array_elements_text(coalesce(v_effective_payload->'dosha_tags', '[]'::jsonb)) as elem
   where btrim(elem) <> '';

  select coalesce(array_agg(elem), '{}'::text[])
    into v_species_tags
    from jsonb_array_elements_text(coalesce(v_effective_payload->'species_tags', '[]'::jsonb)) as elem
   where btrim(elem) <> '';
  if coalesce(array_length(v_species_tags, 1), 0) = 0 then
    v_species_tags := array['Cattle', 'Buffalo'];
  end if;

  v_sections := coalesce(v_effective_payload->'sections', '[]'::jsonb);
  if jsonb_typeof(v_sections) <> 'array' or jsonb_array_length(v_sections) = 0 then
    raise exception 'Approved payload must contain at least one clinical section'
      using errcode = '22023';
  end if;

  if p_mode = 'create' then
    v_slug := public._generate_unique_entry_slug(
      coalesce(nullif(btrim(v_effective_payload->>'slug'), ''), nullif(btrim(v_prop.proposed_slug), ''), v_title)
    );

    insert into public.entries (
      slug,
      category,
      icon,
      title,
      sanskrit_name,
      dosha_tags,
      species_tags,
      summary,
      sections,
      images,
      status,
      review_note,
      author_id,
      author_name,
      reviewed_by,
      published_at
    )
    values (
      v_slug,
      v_category,
      v_icon,
      v_title,
      v_sanskrit_name,
      v_dosha_tags,
      v_species_tags,
      v_summary,
      v_sections,
      '[]'::jsonb,
      'in_review',
      v_notes,
      v_uid,
      coalesce(nullif(btrim(v_actor_name), ''), v_actor_email, 'Clinical Reviewer'),
      null,
      null
    )
    returning id into v_entry_id;

    v_previous_entry_status := null;
  else
    -- MODE B: MERGE INTO EXISTING ENTRY (strictly append-only on sections, never auto-published)
    select *
      into v_target_entry
      from public.entries
     where id = p_target_entry_id
     for update;

    if not found then
      raise exception 'Target entry % not found', p_target_entry_id
        using errcode = 'P0002';
    end if;

    if v_target_entry.status = 'archived' then
      raise exception 'Cannot merge into archived entry %', p_target_entry_id
        using errcode = '40900';
    end if;

    if v_target_entry.status = 'published' and not p_confirm_published_target then
      raise exception 'Target entry % is currently published; explicit confirmation required before reopening to in_review', p_target_entry_id
        using errcode = '40900';
    end if;

    v_previous_entry_status := v_target_entry.status;
    v_existing_sections := coalesce(v_target_entry.sections, '[]'::jsonb);
    v_merged_sections := v_existing_sections || v_sections;

    -- Union tags safely without erasing existing tags
    select coalesce(array_agg(distinct t), '{}'::text[])
      into v_dosha_tags
      from unnest(coalesce(v_target_entry.dosha_tags, '{}'::text[]) || v_dosha_tags) as t;

    select coalesce(array_agg(distinct t), '{}'::text[])
      into v_species_tags
      from unnest(coalesce(v_target_entry.species_tags, '{}'::text[]) || v_species_tags) as t;

    update public.entries
       set sections = v_merged_sections,
           dosha_tags = v_dosha_tags,
           species_tags = v_species_tags,
           status = 'in_review',
           review_note = case
             when v_notes <> '' then v_notes
             else review_note
           end,
           reviewed_by = null,
           published_at = null
     where id = v_target_entry.id
     returning id into v_entry_id;
  end if;

  -- Upsert entry_sources safely across repeated merges from the same document
  select *
    into v_existing_source
    from public.entry_sources
   where entry_id = v_entry_id
     and source_document_id = v_prop.source_document_id
     and relationship_type = v_rel_type
   for update;

  if not found then
    insert into public.entry_sources (
      entry_id,
      source_document_id,
      staged_entry_id,
      page_ranges,
      page_range_label,
      relationship_type,
      verified_by,
      verified_at
    )
    values (
      v_entry_id,
      v_prop.source_document_id,
      v_prop.id,
      v_page_ranges,
      v_page_range_label,
      v_rel_type,
      v_uid,
      now()
    );
  else
    select coalesce(jsonb_agg(distinct r), '[]'::jsonb)
      into v_merged_page_ranges
      from jsonb_array_elements(coalesce(v_existing_source.page_ranges, '[]'::jsonb) || v_page_ranges) as r;

    if v_existing_source.page_range_label = '' then
      v_merged_label := v_page_range_label;
    elsif v_page_range_label = '' or position(v_page_range_label in v_existing_source.page_range_label) > 0 then
      v_merged_label := v_existing_source.page_range_label;
    else
      v_merged_label := left(v_existing_source.page_range_label || '; ' || v_page_range_label, 500);
    end if;

    update public.entry_sources
       set staged_entry_id = coalesce(staged_entry_id, v_prop.id),
           page_ranges = v_merged_page_ranges,
           page_range_label = v_merged_label,
           verified_by = v_uid,
           verified_at = now()
     where id = v_existing_source.id;
  end if;

  -- Update staged_entries (never sets published_entry_id on approval; satisfies chk_staged_action_match)
  update public.staged_entries
     set review_status = 'approved',
         proposed_action = p_mode,
         matched_entry_id = case when p_mode = 'merge' then v_entry_id else null end,
         reviewed_entry_id = v_entry_id,
         published_entry_id = null,
         reviewed_payload = v_effective_payload,
         reviewer_notes = case when v_notes <> '' then v_notes else reviewer_notes end,
         reviewed_by = v_uid,
         reviewed_at = now(),
         last_edited_by = v_uid,
         last_edited_at = now()
   where id = p_proposal_id
   returning review_version into v_new_version;

  -- Transactional audit log entries
  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_uid,
    coalesce(v_actor_email, ''),
    'staged_entry.approved',
    'staged_entry',
    p_proposal_id::text,
    jsonb_build_object(
      'mode', p_mode,
      'previous_status', v_prop.review_status,
      'new_status', 'approved',
      'reviewed_entry_id', v_entry_id,
      'published_entry_id', null,
      'source_document_id', v_prop.source_document_id,
      'source_segment_id', v_prop.source_segment_id,
      'knowledge_category', v_prop.knowledge_category,
      'original_term', v_prop.original_term,
      'relationship_type', v_rel_type,
      'review_version', v_new_version
    )
  );

  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_uid,
    coalesce(v_actor_email, ''),
    case when p_mode = 'create' then 'entry.created_from_staged' else 'entry.merged_from_staged' end,
    'entry',
    v_entry_id::text,
    jsonb_build_object(
      'staged_entry_id', p_proposal_id,
      'source_document_id', v_prop.source_document_id,
      'source_segment_id', v_prop.source_segment_id,
      'previous_status', v_previous_entry_status,
      'new_status', 'in_review',
      'knowledge_category', v_prop.knowledge_category,
      'original_term', v_prop.original_term
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'proposal_id', p_proposal_id,
    'mode', p_mode,
    'review_status', 'approved',
    'review_version', v_new_version,
    'reviewed_by', v_uid,
    'reviewed_entry_id', v_entry_id,
    'published_entry_id', null,
    'entry_status', 'in_review',
    'page_ranges', v_page_ranges,
    'page_range_label', v_page_range_label
  );
end;
$$;

-- 8. LOCK DOWN INTERNAL HELPERS & GRANT REVIEW RPCS TO AUTHENTICATED ----------
revoke all on function public.guard_staged_entry_stage5b_integrity() from public, anon, authenticated;
revoke all on function public.sync_staged_entries_on_entry_publish() from public, anon, authenticated;
revoke all on function public._generate_unique_entry_slug(text) from public, anon, authenticated;

revoke all on function public.get_staged_proposal_review_history(uuid) from public, anon;
grant execute on function public.get_staged_proposal_review_history(uuid) to authenticated;

revoke all on function public.review_update_staged_proposal(uuid, text, jsonb, text, integer) from public, anon;
grant execute on function public.review_update_staged_proposal(uuid, text, jsonb, text, integer) to authenticated;

revoke all on function public.approve_and_convert_staged_proposal(uuid, text, uuid, jsonb, text, text, boolean, integer) from public, anon;
grant execute on function public.approve_and_convert_staged_proposal(uuid, text, uuid, jsonb, text, text, boolean, integer) to authenticated;
