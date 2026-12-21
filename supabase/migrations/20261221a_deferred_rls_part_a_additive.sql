-- =====================================================================
-- Step 1: ClimaMedix Deferred RLS — PART A (ADDITIVE, PRE-DEPLOY)
-- Safe to apply immediately on live Supabase (wzytekdfbjlbtvsbxuyi).
-- Does NOT drop any existing policies, so live climamedix.org continues
-- working with zero downtime while feat/v2-ecosystem is prepared.
--
-- After applying Part A and deploying Step 2 (frontend changes), run
-- Part B: supabase/migrations/20261221b_deferred_rls_part_b_locks.sql
-- =====================================================================

begin;

-- 1. Non-PII public_profiles view (intentionally omits role, email, phone, etc.)
create or replace view public.public_profiles
with (security_invoker = false)
as
select
  id,
  full_name,
  avatar_url
from public.profiles;

revoke all on public.public_profiles from public;
grant select on public.public_profiles to anon, authenticated;

-- 2. Non-PII certificate verification RPC (approved certificate_requests + legacy certificates)
create or replace function public.verify_certificate(p_cert_id text)
returns table (
  id text,
  recipient_name_ar text,
  recipient_name_en text,
  course_title_ar text,
  course_title_en text,
  issued_at timestamptz,
  status text,
  source text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_cert_id is null or length(trim(p_cert_id)) = 0 then
    return;
  end if;

  -- Primary lookup: approved certificate_requests
  return query
  select
    cr.id::text,
    cr.requested_name_ar::text,
    cr.requested_name_en::text,
    c.title_ar::text,
    c.title_en::text,
    cr.requested_at,
    cr.status::text,
    'certificate_requests'::text
  from public.certificate_requests cr
  left join public.courses c on c.id = cr.course_id
  where cr.id::text = trim(p_cert_id)
    and cr.status = 'approved'
  limit 1;

  if found then
    return;
  end if;

  -- Legacy fallback: public.certificates (zero email/user PII exposed)
  return query
  select
    cert.id::text,
    cert.name::text,
    cert.name::text,
    cert.course::text,
    cert.course::text,
    cert.issued_at,
    'approved'::text,
    'certificates'::text
  from public.certificates cert
  where cert.id::text = trim(p_cert_id)
  limit 1;
end;
$$;

revoke execute on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;

commit;

-- Refresh PostgREST schema cache so new view & RPC are immediately callable
notify pgrst, 'reload schema';

-- Optional read-only sanity checks (run separately after commit):
-- select table_name, is_insertable_into from information_schema.views
--   where table_schema = 'public' and table_name in ('public_profiles', 'news_articles_accessible', 'publications_accessible');
-- select schemaname, tablename, policyname, cmd, qual from pg_policies
--   where schemaname = 'public' and tablename = 'certificate_requests';

