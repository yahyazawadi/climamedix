-- =====================================================================
-- ClimaMedix Security & Integrity Hardening Migration
-- Fixes CRITICAL, HIGH, MEDIUM, and LOW findings from the live
-- adversarial DB audit (2026-12-20).
-- =====================================================================

-- 1. CRITICAL: Block arbitrary certificate forgery
drop policy if exists "Users can insert issued certificates" on public.certificates;

-- 2. CRITICAL: Lock down quiz_options answer key (is_correct)
drop policy if exists "Allow read options" on public.quiz_options;
drop policy if exists "quiz_options_select_manager" on public.quiz_options;
create policy "quiz_options_select_manager"
  on public.quiz_options for select to authenticated
  using (
    public.is_admin_or_superadmin()
    or public.has_permission(auth.uid(), 'manage:any_course')
    or exists (
      select 1 from public.quiz_questions qq
      join public.quizzes q on qq.quiz_id = q.id
      join public.courses c on q.course_id = c.id
      where qq.id = quiz_options.question_id and c.created_by = auth.uid()
    )
  );

-- 3. CRITICAL: Lock down home_slider writes to admin/superadmin
drop policy if exists "Enable insert/update/delete for authenticated" on public.home_slider;
drop policy if exists "home_slider_manage_admin" on public.home_slider;
create policy "home_slider_manage_admin"
  on public.home_slider for all to authenticated
  using (public.is_admin_or_superadmin())
  with check (public.is_admin_or_superadmin());

-- 4. CRITICAL: Lock down news_map_nodes writes to admin/superadmin or edit:news_map
drop policy if exists "Authenticated users can insert nodes" on public.news_map_nodes;
drop policy if exists "Users can update their own nodes" on public.news_map_nodes;
drop policy if exists "Users can delete their own nodes" on public.news_map_nodes;
drop policy if exists "news_map_nodes_manage_admin" on public.news_map_nodes;
create policy "news_map_nodes_manage_admin"
  on public.news_map_nodes for all to authenticated
  using (
    public.is_admin_or_superadmin()
    or public.has_permission(auth.uid(), 'edit:news_map')
    or public.has_permission(auth.uid(), 'manage:any_article')
  )
  with check (
    public.is_admin_or_superadmin()
    or public.has_permission(auth.uid(), 'edit:news_map')
    or public.has_permission(auth.uid(), 'manage:any_article')
  );

-- 5. HIGH: Remove unauthorized news_articles write bypasses
drop policy if exists "Authenticated users can create articles" on public.news_articles;
drop policy if exists "Authors can update own articles" on public.news_articles;
drop policy if exists "Authors can delete own articles" on public.news_articles;

-- 6. HIGH: Prevent self-approving certificate_requests
drop policy if exists "Users can insert and view their own requests" on public.certificate_requests;
drop policy if exists "cert_requests_insert_own_pending" on public.certificate_requests;
drop policy if exists "cert_requests_update_admin" on public.certificate_requests;
create policy "cert_requests_insert_own_pending"
  on public.certificate_requests for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending');
create policy "cert_requests_update_admin"
  on public.certificate_requests for update to authenticated
  using (public.has_permission(auth.uid(), 'issue:certs') or public.is_admin_or_superadmin())
  with check (public.has_permission(auth.uid(), 'issue:certs') or public.is_admin_or_superadmin());

-- 7. HIGH: Close enrollments, lesson_completions, quiz_attempts LMS bypasses
drop policy if exists "Users can enroll themselves" on public.enrollments;
drop policy if exists "Users can update their enrollments" on public.enrollments;
drop policy if exists "Users can insert own completions" on public.lesson_completions;
drop policy if exists "Users can insert their own lesson completions" on public.lesson_completions;
drop policy if exists "Users can delete own completions" on public.lesson_completions;
drop policy if exists "Users can delete their own lesson completions" on public.lesson_completions;
drop policy if exists "Allow insert own quiz attempts" on public.quiz_attempts;
drop policy if exists "Insert own quiz attempt" on public.quiz_attempts;

-- 8. HIGH: Lock user_roles enumeration (own row or admin/superadmin)
drop policy if exists "Allow public read on user_roles" on public.user_roles;
drop policy if exists "user_roles_select_own_or_admin" on public.user_roles;
create policy "user_roles_select_own_or_admin"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id or public.is_admin_or_superadmin());

-- 9. MEDIUM: Fix fellowship_course_requirements UNIQUE NULL trap
alter table public.fellowship_course_requirements
  drop constraint if exists fellowship_course_requirement_cohort_id_course_id_disciplin_key;
alter table public.fellowship_course_requirements
  drop constraint if exists fellowship_course_requirements_cohort_course_discipline_key;
alter table public.fellowship_course_requirements
  add constraint fellowship_course_requirements_cohort_course_discipline_key
  unique nulls not distinct (cohort_id, course_id, discipline_id);

-- 10. MEDIUM: Tighten profiles UPDATE policy with explicit WITH CHECK
drop policy if exists "Allow profile updates for owner" on public.profiles;
drop policy if exists "Allow users to update own profile" on public.profiles;
create policy "Allow users to update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 11. HIGH: Fix network_is_member & network_has_permission oracle + revokes
create or replace function public.network_is_member(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null
    and (p_user = auth.uid() or public.is_admin_or_superadmin())
    and exists (
      select 1 from public.network_memberships
      where user_id = p_user and status = 'approved'
    );
$$;

create or replace function public.network_has_permission(p_user uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null
    and (p_user = auth.uid() or public.is_admin_or_superadmin())
    and (
      exists (
        select 1 from public.profiles
        where id = p_user and role in ('admin', 'superadmin')
      )
      or exists (
        select 1
        from public.user_permissions up
        join public.permissions p on p.id = up.permission_id
        where up.user_id = p_user
          and coalesce(up.is_granted, true)
          and p.perm_key = p_perm
      )
    );
$$;

-- 12. HIGH: Fix mutable search_path on SECURITY DEFINER / trigger functions
alter function public.admin_update_user_access(uuid, text, uuid[]) set search_path = public;
alter function public.increment_article_view(uuid) set search_path = public;
alter function public.is_admin_or_superadmin() set search_path = public;
alter function public.is_superadmin() set search_path = public;
alter function public.network_touch_updated_at() set search_path = public;

-- 13. HIGH: Revoke excessive EXECUTE grants from PUBLIC / anon
revoke execute on function public.network_is_member(uuid) from public, anon;
revoke execute on function public.network_has_permission(uuid, text) from public, anon;
revoke execute on function public.admin_update_user_access(uuid, text, uuid[]) from public, anon;
revoke execute on function public.claim_certificate(uuid) from public, anon;
revoke execute on function public.submit_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.network_is_member(uuid) to authenticated;
grant execute on function public.network_has_permission(uuid, text) to authenticated;
grant execute on function public.admin_update_user_access(uuid, text, uuid[]) to authenticated;
grant execute on function public.claim_certificate(uuid) to authenticated;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;

-- 14. MEDIUM: Revoke write/DDL ACLs on all 5 SECURITY DEFINER views
revoke all on public.quiz_options_accessible from public, anon, authenticated;
grant select on public.quiz_options_accessible to authenticated;
revoke all on public.user_resolved_permissions from public, anon, authenticated;
grant select on public.user_resolved_permissions to authenticated;
revoke all on public.news_articles_accessible, public.publications_accessible, public.opportunities_accessible from public, anon, authenticated;
grant select on public.news_articles_accessible, public.publications_accessible, public.opportunities_accessible to anon, authenticated;

-- 15. LOW: Drop 4 orphaned barbershop/salon functions left in public
drop function if exists public.cancel_appointment_by_customer(uuid, text);
drop function if exists public.get_customer_appointments(text, text);
drop function if exists public.reschedule_appointment_by_customer(uuid, text, timestamptz);
drop function if exists public.normalize_phone(text);

-- 16. LOW: Add missing foreign key indexes on v2 / network / people tables
create index if not exists fellowship_apps_discipline_idx on public.fellowship_applications (discipline_id);
create index if not exists fellowship_apps_reviewer_idx on public.fellowship_applications (reviewer_id);
create index if not exists fellowship_course_req_discipline_idx on public.fellowship_course_requirements (discipline_id);
create index if not exists fellowship_enrollments_application_idx on public.fellowship_enrollments (application_id);
create index if not exists fellowship_enrollments_discipline_idx on public.fellowship_enrollments (discipline_id);
create index if not exists fellowships_created_by_idx on public.fellowships (created_by);
create index if not exists network_cms_content_updated_by_idx on public.network_cms_content (updated_by);
create index if not exists network_contact_messages_user_idx on public.network_contact_messages (user_id);
create index if not exists network_memberships_reviewed_by_idx on public.network_memberships (reviewed_by);
create index if not exists people_updated_by_idx on public.people (updated_by);

notify pgrst, 'reload schema';

