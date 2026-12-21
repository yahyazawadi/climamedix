-- =====================================================================
-- Final Audit Blocker Fixes (C1 + H3 + M4)
--   1. C1 CRITICAL: Lock down public.enrollments UPDATE policy AND fire
--      enrollments_enforce_guards BEFORE INSERT OR UPDATE OF user_id, course_id
--   2. H3 HIGH: Filter fellowship_sessions & fellowship_assignments RLS
--      to active/graduated fellowship_enrollments statuses only
--   3. M4 MEDIUM: Prevent Nabd Akhdar self-approval when author_user_id is NULL
--      by keeping author_user_id immutable once set & blocking NULL bypass
-- =====================================================================

begin;

-- 1. C1: Drop unconstrained UPDATE policy on enrollments and extend trigger to UPDATE
drop policy if exists "Allow update own enrollment" on public.enrollments;
drop policy if exists "enrollments_update_admin_only" on public.enrollments;
create policy "enrollments_update_admin_only"
  on public.enrollments for update to authenticated
  using (
    public.has_permission(auth.uid(), 'approve:users')
    or public.is_admin_or_superadmin()
  )
  with check (
    public.has_permission(auth.uid(), 'approve:users')
    or public.is_admin_or_superadmin()
  );

drop trigger if exists enrollments_enforce_guards on public.enrollments;
create trigger enrollments_enforce_guards
  before insert or update of user_id, course_id on public.enrollments
  for each row execute function public.enforce_enrollment_guards();

-- 2. H3: Filter fellowship_sessions & fellowship_assignments RLS by enrollment status
drop policy if exists "fellowship_sessions_select" on public.fellowship_sessions;
create policy "fellowship_sessions_select"
  on public.fellowship_sessions for select to authenticated
  using (
    public.network_has_permission(auth.uid(), 'manage:fellowships')
    or exists (
      select 1 from public.fellowship_enrollments fe
      where fe.cohort_id = fellowship_sessions.cohort_id
        and fe.user_id = auth.uid()
        and fe.status in (
          'accepted',
          'active',
          'foundation_completed',
          'track_training',
          'final_assessment',
          'graduated'
        )
    )
  );

drop policy if exists "fellowship_assignments_select" on public.fellowship_assignments;
create policy "fellowship_assignments_select"
  on public.fellowship_assignments for select to authenticated
  using (
    public.network_has_permission(auth.uid(), 'manage:fellowships')
    or exists (
      select 1 from public.fellowship_enrollments fe
      where fe.cohort_id = fellowship_assignments.cohort_id
        and fe.user_id = auth.uid()
        and fe.status in (
          'accepted',
          'active',
          'foundation_completed',
          'track_training',
          'final_assessment',
          'graduated'
        )
    )
  );

-- 3. M4: Tighten Nabd Akhdar author_user_id immutability & prevent NULL bypass
create or replace function public.enforce_nabd_akhdar_gates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.author_user_id is not null then
    new.author_user_id := old.author_user_id;
  end if;

  if new.stage >= 5 then
    if new.stage4_approved_at is null or new.stage4_reviewer_id is null then
      raise exception 'Nabd Akhdar Stage 4 scientific review sign-off and reviewer_id required before stage 5.'
        using errcode = '23514';
    end if;
    if new.author_user_id is null or new.stage4_reviewer_id = new.author_user_id then
      raise exception 'Nabd Akhdar Stage 4 requires a distinct non-author reviewer.'
        using errcode = '23514';
    end if;
  end if;

  if new.stage >= 7 then
    if new.stage6_approved_at is null or new.stage6_reviewer_id is null then
      raise exception 'Nabd Akhdar Stage 6 final scientific QA sign-off and reviewer_id required before stage 7.'
        using errcode = '23514';
    end if;
    if new.author_user_id is null or new.stage6_reviewer_id = new.author_user_id then
      raise exception 'Nabd Akhdar Stage 6 requires a distinct non-author reviewer.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_nabd_akhdar_gates() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

