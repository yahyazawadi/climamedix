-- =====================================================================
-- Step 4: ClimaMedix 2.0 Academy Backend Foundation
-- Strictly additive migration:
--   1. Adds optional/defaulted metadata columns to public.courses
--      (existing courses remain published, free, open, no prerequisites)
--   2. Adds public.can_enroll_in_course(p_user_id, p_course_id) RPC
--      enforcing fellowship_only, prerequisite_course_ids, & paid gates
--   3. Adds BEFORE INSERT trigger on public.enrollments so direct client
--      inserts cannot bypass server-side Academy guards
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Academy Metadata Columns on public.courses
-- ---------------------------------------------------------------------
alter table public.courses
  add column if not exists level text not null default 'beginner'
    check (level in ('beginner', 'intermediate', 'advanced')),
  add column if not exists language text not null default 'bilingual'
    check (language in ('ar', 'en', 'bilingual')),
  add column if not exists price_cents integer not null default 0
    check (price_cents >= 0),
  add column if not exists currency text not null default 'USD'
    check (currency in ('USD', 'EUR', 'SAR', 'JOD', 'EGP')),
  add column if not exists is_fellowship_only boolean not null default false,
  add column if not exists prerequisite_course_ids uuid[] not null default '{}'::uuid[],
  add column if not exists completion_rules jsonb not null default jsonb_build_object(
    'require_all_lessons', true,
    'min_quiz_score', null,
    'require_final_assessment', false
  ),
  add column if not exists is_published boolean not null default true,
  add column if not exists estimated_minutes integer
    check (estimated_minutes is null or estimated_minutes >= 0);

create index if not exists courses_level_language_idx
  on public.courses (level, language);

create index if not exists courses_fellowship_only_idx
  on public.courses (is_fellowship_only)
  where is_fellowship_only = true;

-- ---------------------------------------------------------------------
-- 2. Single Source of Truth Enrollment Eligibility Check RPC
-- ---------------------------------------------------------------------
create or replace function public.can_enroll_in_course(
  p_user_id uuid,
  p_course_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course record;
  v_is_privileged boolean := false;
  v_has_fellowship_access boolean := false;
  v_missing_prereqs uuid[] := '{}'::uuid[];
begin
  if p_user_id is null or p_course_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'invalid_input',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  -- Prevent callers from probing another user's eligibility unless privileged
  if auth.uid() is not null
     and auth.uid() <> p_user_id
     and not public.is_admin_or_superadmin()
     and not public.network_has_permission(auth.uid(), 'manage:fellowships') then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'forbidden',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  select
    c.id,
    c.is_published,
    c.is_fellowship_only,
    c.prerequisite_course_ids,
    c.price_cents,
    c.currency
  into v_course
  from public.courses c
  where c.id = p_course_id;

  if not found then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'course_not_found',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  v_is_privileged :=
    coalesce(auth.role(), '') = 'service_role'
    or public.is_admin_or_superadmin()
    or public.network_has_permission(p_user_id, 'manage:fellowships');

  if v_is_privileged then
    return jsonb_build_object(
      'allowed', true,
      'reason', 'privileged',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  if not coalesce(v_course.is_published, true) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'course_unpublished',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  -- Check whether user has active/graduated fellowship access to this course
  select exists (
    select 1
    from public.fellowship_enrollments fe
    join public.fellowship_course_requirements fcr
      on fcr.cohort_id = fe.cohort_id
     and fcr.course_id = p_course_id
    where fe.user_id = p_user_id
      and fe.status in (
        'accepted',
        'active',
        'foundation_completed',
        'track_training',
        'final_assessment',
        'graduated'
      )
  ) into v_has_fellowship_access;

  -- Guard 1: Fellowship-only courses
  if coalesce(v_course.is_fellowship_only, false) and not v_has_fellowship_access then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'fellowship_only',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  -- Guard 2: Prerequisite courses (must have completed enrollment OR approved certificate)
  if coalesce(cardinality(v_course.prerequisite_course_ids), 0) > 0 then
    select coalesce(array_agg(prereq_id), '{}'::uuid[])
    into v_missing_prereqs
    from unnest(v_course.prerequisite_course_ids) as prereq_id
    where prereq_id <> p_course_id
      and not exists (
        select 1
        from public.enrollments e
        where e.user_id = p_user_id
          and e.course_id = prereq_id
          and e.status = 'completed'
      )
      and not exists (
        select 1
        from public.certificate_requests cr
        where cr.user_id = p_user_id
          and cr.course_id = prereq_id
          and cr.status = 'approved'
      );

    if cardinality(v_missing_prereqs) > 0 then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'prerequisites_not_met',
        'missing_prerequisites', to_jsonb(v_missing_prereqs)
      );
    end if;
  end if;

  -- Guard 3: Paid courses (until Step 10 orders/manual approval bridge lands)
  if coalesce(v_course.price_cents, 0) > 0 and not v_has_fellowship_access then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'payment_required',
      'price_cents', v_course.price_cents,
      'currency', v_course.currency,
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'missing_prerequisites', '[]'::jsonb
  );
end;
$$;

revoke execute on function public.can_enroll_in_course(uuid, uuid) from public, anon;
grant execute on function public.can_enroll_in_course(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Trigger Guard on Direct public.enrollments Inserts
-- ---------------------------------------------------------------------
create or replace function public.enforce_enrollment_guards()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check jsonb;
  v_reason text;
begin
  -- Allow trusted backend/admin paths (use session_user, NOT current_user, because this function is SECURITY DEFINER)
  if coalesce(auth.role(), '') = 'service_role'
     or (auth.uid() is null and session_user in ('postgres', 'supabase_admin'))
     or public.is_admin_or_superadmin() then
    return new;
  end if;

  v_check := public.can_enroll_in_course(new.user_id, new.course_id);
  if not coalesce((v_check ->> 'allowed')::boolean, false) then
    v_reason := coalesce(v_check ->> 'reason', 'enrollment_blocked');
    raise exception 'Enrollment blocked: %', v_reason
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_enrollment_guards() from public, anon, authenticated;

drop trigger if exists enrollments_enforce_guards on public.enrollments;
create trigger enrollments_enforce_guards
  before insert on public.enrollments
  for each row execute function public.enforce_enrollment_guards();

commit;

notify pgrst, 'reload schema';
