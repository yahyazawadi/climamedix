-- =====================================================================
-- Consolidated Red-Team Hardening (Steps 8, 9, 10)
-- Fixes ALL CRITICAL/HIGH DB issues found by red-team subagents:
--   1. research_projects: enforce >= 2 distinct disciplines on ANY
--      transition/state in ('active','review','published')
--   2. research_project_members: block DELETE/UPDATE that drops an active
--      project below 2 distinct disciplines
--   3. research_project_members: replace self-referential RLS policy
--      with SECURITY DEFINER helper to prevent 42P17 recursion
--   4. content_projects (Nabd Akhdar): require non-null reviewer_id AND
--      forbid self-approval (reviewer_id <> author_user_id)
--   5. course_orders: partial unique index preventing duplicate pending
--      orders per (user_id, course_id) + updated_at trigger
--   6. certificates_v2: require non-empty revocation_reason when revoked
--      + revoke direct sequence privileges from public/anon/authenticated
-- =====================================================================

begin;

-- 1. SECURITY DEFINER helper to avoid self-referential RLS recursion on research_project_members
create or replace function public.is_research_project_member(p_project_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.research_project_members m
    where m.project_id = p_project_id
      and m.user_id = p_user_id
  );
$$;

revoke execute on function public.is_research_project_member(uuid, uuid) from public, anon;
grant execute on function public.is_research_project_member(uuid, uuid) to authenticated, service_role;

drop policy if exists "research_project_members_select" on public.research_project_members;
create policy "research_project_members_select"
  on public.research_project_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:network')
    or public.is_research_project_member(research_project_members.project_id, auth.uid())
  );

-- 2. Close forming -> archived -> published bypass on research_projects
create or replace function public.enforce_research_interdisciplinary()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_distinct_disciplines integer := 0;
begin
  if new.status in ('active', 'review', 'published') then
    select count(distinct discipline_id) into v_distinct_disciplines
    from public.research_project_members
    where project_id = new.id;

    if v_distinct_disciplines < 2 then
      raise exception 'Research project requires at least 2 distinct healthcare disciplines before activation.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_research_interdisciplinary() from public, anon, authenticated;

-- 3. Prevent member deletion or discipline update from collapsing an active project below 2 disciplines
create or replace function public.enforce_research_members_min_disciplines()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_remaining integer := 0;
begin
  select status into v_status
  from public.research_projects
  where id = old.project_id;

  if v_status in ('active', 'review', 'published') then
    select count(distinct discipline_id) into v_remaining
    from public.research_project_members
    where project_id = old.project_id;

    if v_remaining < 2 then
      raise exception 'Cannot reduce an active research project below 2 distinct healthcare disciplines.'
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_research_members_min_disciplines() from public, anon, authenticated;

drop trigger if exists research_project_members_min_disc_trg on public.research_project_members;
create trigger research_project_members_min_disc_trg
  after delete or update of discipline_id on public.research_project_members
  for each row execute function public.enforce_research_members_min_disciplines();

-- 4. Tighten Nabd Akhdar scientific review gates (require reviewer_id & block self-approval)
create or replace function public.enforce_nabd_akhdar_gates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.stage >= 5 then
    if new.stage4_approved_at is null or new.stage4_reviewer_id is null then
      raise exception 'Nabd Akhdar Stage 4 scientific review sign-off and reviewer_id required before stage 5.'
        using errcode = '23514';
    end if;
    if new.author_user_id is not null and new.stage4_reviewer_id = new.author_user_id then
      raise exception 'Author cannot self-approve Stage 4 scientific review.'
        using errcode = '23514';
    end if;
  end if;

  if new.stage >= 7 then
    if new.stage6_approved_at is null or new.stage6_reviewer_id is null then
      raise exception 'Nabd Akhdar Stage 6 final scientific QA sign-off and reviewer_id required before stage 7.'
        using errcode = '23514';
    end if;
    if new.author_user_id is not null and new.stage6_reviewer_id = new.author_user_id then
      raise exception 'Author cannot self-approve Stage 6 final scientific QA.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_nabd_akhdar_gates() from public, anon, authenticated;

-- 5. Prevent duplicate pending orders per (user_id, course_id) + keep updated_at fresh
create unique index if not exists course_orders_one_pending_per_user_course_idx
  on public.course_orders (user_id, course_id)
  where status = 'pending';

do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_update_timestamp'
  ) then
    drop trigger if exists course_orders_touch_updated_at on public.course_orders;
    create trigger course_orders_touch_updated_at
      before update on public.course_orders
      for each row execute function public.handle_update_timestamp();
  end if;
end $$;

-- 6. certificates_v2 revocation reason CHECK & revoke direct sequence privileges
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'certificates_v2_revocation_reason_chk'
  ) then
    alter table public.certificates_v2
      add constraint certificates_v2_revocation_reason_chk
      check (status <> 'revoked' or length(trim(revocation_reason)) > 0);
  end if;
end $$;

revoke all on sequence public.cmx_cert_course_seq from public, anon, authenticated;
revoke all on sequence public.cmx_cert_fellow_seq from public, anon, authenticated;
grant usage, select on sequence public.cmx_cert_course_seq to service_role;
grant usage, select on sequence public.cmx_cert_fellow_seq to service_role;

commit;

notify pgrst, 'reload schema';
