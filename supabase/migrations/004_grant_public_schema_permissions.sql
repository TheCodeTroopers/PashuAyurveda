-- ============================================================================
-- PASHU AYURVEDA — SUPABASE PUBLIC SCHEMA GRANTS FOR ANON / AUTHENTICATED / SERVICE_ROLE
-- Fixes "permission denied for table profiles / entries" when Postgres default
-- privileges did not grant table access to Supabase API roles.
-- Note: Row-Level Security (RLS) remains enforced on all tables.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

grant select on public.entries to anon;
grant select on public.entry_sources to anon;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;

alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
