-- ============================================================================
-- PASHU AYURVEDA — STAGE 5B/6 PROTOTYPE SIMPLIFICATION
-- Strictly additive migration (never modifies historical migrations 001-007).
--
-- Goals:
--   1. Simplify RBAC to exactly two roles: 'user' and 'admin'.
--   2. Preserve public read-only access to published entries, images, and sources
--      (login remains optional for public users; bookmarks still require user login).
--   3. Keep one direct, non-destructive Admin review & publication workflow:
--      - Creating an entry can stay 'in_review' or publish directly if requested.
--      - Merging into an existing 'published' entry appends curated sections and
--        tags directly while keeping the entry 'published' (never hiding it).
-- ============================================================================

-- 1. MIGRATE EXISTING ROLES SAFELY TO TWO-ROLE MODEL ('user' | 'admin') -------
update public.profiles
   set role = case
     when role in ('admin', 'reviewer') then 'admin'
     else 'user'
   end
 where role not in ('user', 'admin');

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('user', 'admin'));

alter table public.profiles
  alter column role set default 'user';

-- Update role lookup & signup functions cleanly
create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select case
        when role in ('admin', 'reviewer') then 'admin'
        else 'user'
      end
      from public.profiles
      where id = auth.uid()
    ),
    'user'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  user_count integer;
  assigned_role text;
begin
  select count(*) into user_count from public.profiles;
  if user_count = 0 then
    assigned_role := 'admin';
  else
    assigned_role := 'user';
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

-- 2. ALIGN ALL RLS POLICIES TO TWO ROLES ('admin' vs public/'user') ----------
-- PROFILES
drop policy if exists "profiles_select_self_or_staff" on public.profiles;
create policy "profiles_select_self_or_staff"
  on public.profiles for select
  using (auth.uid() = id or public.get_my_role() = 'admin');

-- ENTRIES (public reads published; admin manages all)
drop policy if exists "entries_select_published_or_staff" on public.entries;
create policy "entries_select_published_or_staff"
  on public.entries for select
  using (
    status = 'published'
    or public.get_my_role() = 'admin'
    or author_id = auth.uid()
  );

drop policy if exists "entries_insert_editor_or_admin" on public.entries;
create policy "entries_insert_editor_or_admin"
  on public.entries for insert
  with check (public.get_my_role() = 'admin');

drop policy if exists "entries_update_by_role" on public.entries;
create policy "entries_update_by_role"
  on public.entries for update
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "entries_delete_admin_or_own_draft" on public.entries;
create policy "entries_delete_admin_or_own_draft"
  on public.entries for delete
  using (public.get_my_role() = 'admin');

-- AUDIT LOGS
drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select"
  on public.audit_logs for select
  using (public.get_my_role() = 'admin');

drop policy if exists "audit_logs_staff_insert" on public.audit_logs;
create policy "audit_logs_staff_insert"
  on public.audit_logs for insert
  with check (public.get_my_role() = 'admin');

-- ENTRY IMAGES STORAGE (public read; admin write/delete)
drop policy if exists "entry_images_staff_upload" on storage.objects;
create policy "entry_images_staff_upload"
  on storage.objects for insert
  with check (
    bucket_id = 'entry-images'
    and public.get_my_role() = 'admin'
  );

drop policy if exists "entry_images_staff_delete" on storage.objects;
create policy "entry_images_staff_delete"
  on storage.objects for delete
  using (
    bucket_id = 'entry-images'
    and public.get_my_role() = 'admin'
  );

-- INGESTION & STAGED TABLES (admin only; public keeps read on published entry_sources)
drop policy if exists "source_docs_staff_select" on public.source_documents;
create policy "source_docs_staff_select"
  on public.source_documents for select
  using (public.get_my_role() = 'admin');

drop policy if exists "source_docs_editor_admin_insert" on public.source_documents;
create policy "source_docs_editor_admin_insert"
  on public.source_documents for insert
  with check (public.get_my_role() = 'admin');

drop policy if exists "ingestion_jobs_staff_select" on public.ingestion_jobs;
create policy "ingestion_jobs_staff_select"
  on public.ingestion_jobs for select
  using (public.get_my_role() = 'admin');

drop policy if exists "ingestion_jobs_editor_admin_insert" on public.ingestion_jobs;
create policy "ingestion_jobs_editor_admin_insert"
  on public.ingestion_jobs for insert
  with check (
    public.get_my_role() = 'admin'
    and status = 'queued'
    and current_stage = 'init'
  );

drop policy if exists "document_segments_staff_select" on public.document_segments;
create policy "document_segments_staff_select"
  on public.document_segments for select
  using (public.get_my_role() = 'admin');

drop policy if exists "ai_extraction_jobs_staff_select" on public.ai_extraction_jobs;
create policy "ai_extraction_jobs_staff_select"
  on public.ai_extraction_jobs for select
  using (public.get_my_role() = 'admin');

drop policy if exists "staged_entries_staff_select" on public.staged_entries;
create policy "staged_entries_staff_select"
  on public.staged_entries for select
  using (public.get_my_role() = 'admin');

drop policy if exists "staged_entries_editor_reviewer_admin_update" on public.staged_entries;
create policy "staged_entries_editor_reviewer_admin_update"
  on public.staged_entries for update
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

create or replace function public.guard_staged_entry_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (
    new.review_status in ('approved', 'rejected', 'published')
    and new.review_status is distinct from old.review_status
  ) then
    if public.get_my_role() <> 'admin' then
      raise exception 'Only administrators can approve, reject, or publish staged entries';
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists "entry_sources_select_published_or_staff" on public.entry_sources;
create policy "entry_sources_select_published_or_staff"
  on public.entry_sources for select
  using (
    public.get_my_role() = 'admin'
    or exists (
      select 1 from public.entries e
      where e.id = entry_sources.entry_id
        and e.status = 'published'
    )
  );

drop policy if exists "entry_sources_reviewer_admin_write" on public.entry_sources;
create policy "entry_sources_reviewer_admin_write"
  on public.entry_sources for all
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "source_docs_bucket_staff_read" on storage.objects;
create policy "source_docs_bucket_staff_read"
  on storage.objects for select
  using (
    bucket_id = 'source-documents'
    and public.get_my_role() = 'admin'
  );

drop policy if exists "source_docs_bucket_editor_admin_upload" on storage.objects;
create policy "source_docs_bucket_editor_admin_upload"
  on storage.objects for insert
  with check (
    bucket_id = 'source-documents'
    and public.get_my_role() = 'admin'
  );

-- Also update publish sync trigger from 007 for admin role
create or replace function public.sync_staged_entries_on_entry_publish()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    if public.get_my_role() = 'admin' then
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

-- 3. SIMPLIFIED ADMIN REVIEW & APPROVAL RPCS (KEEP EXISTING SIGNATURE COMPAT) -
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
begin
  if v_uid is null or public.get_my_role() <> 'admin' then
    raise exception 'Only administrators can inspect review history'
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
  v_actor_email text;
  v_prop public.staged_entries%rowtype;
  v_notes text := btrim(coalesce(p_reviewer_notes, ''));
  v_next_status text;
  v_audit_action text;
  v_has_payload boolean := p_reviewed_payload is not null and jsonb_typeof(p_reviewed_payload) = 'object';
  v_new_version integer;
begin
  if v_uid is null or public.get_my_role() <> 'admin' then
    raise exception 'Only administrators can review staged proposals'
      using errcode = '42501';
  end if;

  if p_operation not in ('save_edits', 'request_revision', 'reject') then
    raise exception 'Unsupported review operation: %', coalesce(p_operation, '<null>')
      using errcode = '22023';
  end if;

  select email into v_actor_email from public.profiles where id = v_uid;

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
           reviewer_notes = case when p_reviewer_notes is not null then v_notes else reviewer_notes end
     where id = p_proposal_id
     returning review_version into v_new_version;
  elsif p_operation = 'request_revision' then
    if v_notes = '' then
      raise exception 'Requesting correction requires a non-empty note'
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

  insert into public.audit_logs (actor_id, actor_email, action, target_type, target_id, details)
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
      'review_version', v_new_version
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

-- Simplified direct conversion:
-- * Merging into an already-published entry appends curated sections/tags directly
--   while KEEPING `status = 'published'` and `published_at` intact (never hiding live entries).
-- * `p_confirm_published_target` acts as optional `publish_now` for newly created entries
--   or triggers immediate sync to `published`.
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
  v_images jsonb;
  v_existing_sections jsonb;
  v_merged_sections jsonb;
  v_slug text;
  v_entry_id uuid;
  v_final_entry_status text;
  v_final_review_status text;
  v_published_entry_ref uuid;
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
  if v_uid is null or public.get_my_role() <> 'admin' then
    raise exception 'Only administrators can approve staged proposals'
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

  select email, full_name into v_actor_email, v_actor_name
    from public.profiles where id = v_uid;

  select * into v_prop from public.staged_entries where id = p_proposal_id for update;
  if not found then
    raise exception 'Staged proposal % not found', p_proposal_id using errcode = 'P0002';
  end if;

  if v_prop.review_status = 'rejected' then
    raise exception 'Rejected proposals cannot be approved' using errcode = '40900';
  end if;

  if v_prop.review_status in ('approved', 'published') or v_prop.reviewed_entry_id is not null then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'proposal_id', v_prop.id,
      'mode', v_prop.proposed_action,
      'review_status', v_prop.review_status,
      'review_version', v_prop.review_version,
      'reviewed_by', v_prop.reviewed_by,
      'reviewed_entry_id', v_prop.reviewed_entry_id,
      'published_entry_id', v_prop.published_entry_id
    );
  end if;

  if p_expected_version is not null and v_prop.review_version <> p_expected_version then
    raise exception 'Version conflict: expected %, current %', p_expected_version, v_prop.review_version
      using errcode = '40001';
  end if;

  select * into v_doc from public.source_documents where id = v_prop.source_document_id;
  if not found then
    raise exception 'Source document % not found', v_prop.source_document_id using errcode = 'P0002';
  end if;

  if v_prop.source_segment_id is not null then
    select * into v_seg from public.document_segments where id = v_prop.source_segment_id;
    v_has_seg := found;
  end if;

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
        v_seg.segment_order + 1,
        case when nullif(btrim(coalesce(v_seg.detected_heading, '')), '') is not null
          then ' · ' || left(btrim(v_seg.detected_heading), 80) else '' end
      );
    else
      v_page_range_label := 'Unpaginated source segment';
    end if;
  end if;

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
    raise exception 'Invalid entry category: %', v_category using errcode = '22023';
  end if;

  v_sanskrit_name := coalesce(nullif(btrim(v_effective_payload->>'sanskrit_name'), ''), nullif(btrim(v_prop.original_term), ''), '');
  v_summary := coalesce(nullif(btrim(v_effective_payload->>'summary'), ''), nullif(btrim(v_effective_payload->>'description'), ''), '');
  v_icon := coalesce(nullif(btrim(v_effective_payload->>'icon'), ''), '📜');

  select coalesce(array_agg(elem), '{}'::text[]) into v_dosha_tags
    from jsonb_array_elements_text(coalesce(v_effective_payload->'dosha_tags', '[]'::jsonb)) as elem
   where btrim(elem) <> '';

  select coalesce(array_agg(elem), '{}'::text[]) into v_species_tags
    from jsonb_array_elements_text(coalesce(v_effective_payload->'species_tags', '[]'::jsonb)) as elem
   where btrim(elem) <> '';
  if coalesce(array_length(v_species_tags, 1), 0) = 0 then
    v_species_tags := array['Cattle', 'Buffalo'];
  end if;

  v_sections := coalesce(v_effective_payload->'sections', '[]'::jsonb);
  if jsonb_typeof(v_sections) <> 'array' or jsonb_array_length(v_sections) = 0 then
    raise exception 'Approved payload must contain at least one clinical section' using errcode = '22023';
  end if;

  v_images := case
    when jsonb_typeof(v_effective_payload->'images') = 'array' then v_effective_payload->'images'
    else '[]'::jsonb
  end;

  if p_mode = 'create' then
    v_slug := public._generate_unique_entry_slug(
      coalesce(nullif(btrim(v_effective_payload->>'slug'), ''), nullif(btrim(v_prop.proposed_slug), ''), v_title)
    );
    v_final_entry_status := case when p_confirm_published_target then 'published' else 'in_review' end;

    insert into public.entries (
      slug, category, icon, title, sanskrit_name, dosha_tags, species_tags,
      summary, sections, images, status, review_note, author_id, author_name, reviewed_by, published_at
    )
    values (
      v_slug, v_category, v_icon, v_title, v_sanskrit_name, v_dosha_tags, v_species_tags,
      v_summary, v_sections, v_images, v_final_entry_status, v_notes, v_uid,
      coalesce(nullif(btrim(v_actor_name), ''), v_actor_email, 'Admin'),
      case when v_final_entry_status = 'published' then v_uid else null end,
      case when v_final_entry_status = 'published' then now() else null end
    )
    returning id into v_entry_id;
    v_previous_entry_status := null;
  else
    select * into v_target_entry from public.entries where id = p_target_entry_id for update;
    if not found then
      raise exception 'Target entry % not found', p_target_entry_id using errcode = 'P0002';
    end if;
    if v_target_entry.status = 'archived' then
      raise exception 'Cannot merge into archived entry %', p_target_entry_id using errcode = '40900';
    end if;

    v_previous_entry_status := v_target_entry.status;
    v_existing_sections := coalesce(v_target_entry.sections, '[]'::jsonb);
    v_merged_sections := v_existing_sections || v_sections;

    select coalesce(array_agg(distinct t), '{}'::text[]) into v_dosha_tags
      from unnest(coalesce(v_target_entry.dosha_tags, '{}'::text[]) || v_dosha_tags) as t;
    select coalesce(array_agg(distinct t), '{}'::text[]) into v_species_tags
      from unnest(coalesce(v_target_entry.species_tags, '{}'::text[]) || v_species_tags) as t;

    -- Preserve 'published' visibility when updating an already-published entry
    if v_target_entry.status = 'published' or p_confirm_published_target then
      v_final_entry_status := 'published';
    else
      v_final_entry_status := 'in_review';
    end if;

    update public.entries
       set sections = v_merged_sections,
           images = case
             when jsonb_array_length(v_images) > 0 then coalesce(images, '[]'::jsonb) || v_images
             else images
           end,
           dosha_tags = v_dosha_tags,
           species_tags = v_species_tags,
           status = v_final_entry_status,
           review_note = case when v_notes <> '' then v_notes else review_note end,
           reviewed_by = case when v_final_entry_status = 'published' then coalesce(reviewed_by, v_uid) else null end,
           published_at = case when v_final_entry_status = 'published' then coalesce(published_at, now()) else null end
     where id = v_target_entry.id
     returning id into v_entry_id;
  end if;

  -- Safe entry_sources upsert
  select * into v_existing_source
    from public.entry_sources
   where entry_id = v_entry_id
     and source_document_id = v_prop.source_document_id
     and relationship_type = v_rel_type
   for update;

  if not found then
    insert into public.entry_sources (
      entry_id, source_document_id, staged_entry_id, page_ranges, page_range_label, relationship_type, verified_by, verified_at
    )
    values (
      v_entry_id, v_prop.source_document_id, v_prop.id, v_page_ranges, v_page_range_label, v_rel_type, v_uid, now()
    );
  else
    select coalesce(jsonb_agg(distinct r), '[]'::jsonb) into v_merged_page_ranges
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

  if v_final_entry_status = 'published' then
    v_final_review_status := 'published';
    v_published_entry_ref := v_entry_id;
  else
    v_final_review_status := 'approved';
    v_published_entry_ref := null;
  end if;

  -- Step staged_entries status cleanly (when publishing directly, set approved first if needed by trigger, or set directly since v_final_entry_status = 'published' satisfies guard)
  if v_final_review_status = 'published' then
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
     where id = p_proposal_id;

    update public.staged_entries
       set review_status = 'published',
           published_entry_id = v_published_entry_ref
     where id = p_proposal_id
     returning review_version into v_new_version;
  else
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
  end if;

  insert into public.audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  values
    (
      v_uid,
      coalesce(v_actor_email, ''),
      case when v_final_review_status = 'published' then 'staged_entry.published' else 'staged_entry.approved' end,
      'staged_entry',
      p_proposal_id::text,
      jsonb_build_object(
        'mode', p_mode,
        'new_status', v_final_review_status,
        'reviewed_entry_id', v_entry_id,
        'published_entry_id', v_published_entry_ref,
        'review_version', v_new_version
      )
    ),
    (
      v_uid,
      coalesce(v_actor_email, ''),
      case when p_mode = 'create' then 'entry.created_from_staged' else 'entry.merged_from_staged' end,
      'entry',
      v_entry_id::text,
      jsonb_build_object(
        'staged_entry_id', p_proposal_id,
        'previous_status', v_previous_entry_status,
        'new_status', v_final_entry_status
      )
    );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'proposal_id', p_proposal_id,
    'mode', p_mode,
    'review_status', v_final_review_status,
    'review_version', v_new_version,
    'reviewed_by', v_uid,
    'reviewed_entry_id', v_entry_id,
    'published_entry_id', v_published_entry_ref,
    'entry_status', v_final_entry_status,
    'page_ranges', v_page_ranges,
    'page_range_label', v_page_range_label
  );
end;
$$;
