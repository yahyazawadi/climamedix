-- =====================================================================
-- Step 4 Audit Fix: Check public.user_permissions directly for p_user_id
-- inside can_enroll_in_course() because network_has_permission() checks
-- auth.uid(), which is NULL when invoked via service_role.
-- =====================================================================

begin;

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
  v_user_role text;
  v_has_manage_fellowships boolean := false;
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

  select p.role into v_user_role
  from public.profiles p
  where p.id = p_user_id;

  select exists (
    select 1
    from public.user_permissions up
    join public.permissions perm on perm.id = up.permission_id
    where up.user_id = p_user_id
      and perm.perm_key = 'manage:fellowships'
      and up.is_granted = true
  ) into v_has_manage_fellowships;

  v_is_privileged :=
    coalesce(v_user_role, '') in ('admin', 'superadmin')
    or v_has_manage_fellowships;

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

  if coalesce(v_course.is_fellowship_only, false) and not v_has_fellowship_access then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'fellowship_only',
      'missing_prerequisites', '[]'::jsonb
    );
  end if;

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

commit;

notify pgrst, 'reload schema';

