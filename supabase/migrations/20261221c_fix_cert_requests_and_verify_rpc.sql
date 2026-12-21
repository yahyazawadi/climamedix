-- =====================================================================
-- Fix 2 CRITICAL live DB bugs caught by Bug Hunter B (2026-12-21):
--   1. public.verify_certificate() referenced nonexistent cr.created_at
--      (actual column on certificate_requests is cr.requested_at).
--   2. public.certificate_requests had RLS enabled with NO SELECT policy,
--      hiding all 56 pending requests from admins and breaking student
--      "My Certificates" + CourseDetailModal upsert(...).select().
-- =====================================================================

begin;

-- 1. Fix cr.created_at -> cr.requested_at in verify_certificate()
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

-- 2. Add missing SELECT policies on certificate_requests (own row OR cert manager/admin)
drop policy if exists "cert_requests_select_own_or_admin" on public.certificate_requests;
create policy "cert_requests_select_own_or_admin"
  on public.certificate_requests for select to authenticated
  using (
    auth.uid() = user_id
    or public.has_permission(auth.uid(), 'issue:certs')
    or public.is_admin_or_superadmin()
  );

commit;

notify pgrst, 'reload schema';
