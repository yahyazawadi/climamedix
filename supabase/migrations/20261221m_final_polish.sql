-- =====================================================================
-- Final Hardening Polish:
--   1. Prevent membership enumeration oracle in is_research_project_member
--   2. Add project_id to research_project_members_min_disc_trg
-- =====================================================================

begin;

create or replace function public.is_research_project_member(p_project_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select (
    p_user_id = auth.uid()
    or public.is_admin_or_superadmin()
    or public.network_has_permission(auth.uid(), 'manage:network')
  )
  and exists (
    select 1
    from public.research_project_members m
    where m.project_id = p_project_id
      and m.user_id = p_user_id
  );
$$;

revoke execute on function public.is_research_project_member(uuid, uuid) from public, anon;
grant execute on function public.is_research_project_member(uuid, uuid) to authenticated, service_role;

drop trigger if exists research_project_members_min_disc_trg on public.research_project_members;
create trigger research_project_members_min_disc_trg
  after delete or update of discipline_id, project_id on public.research_project_members
  for each row execute function public.enforce_research_members_min_disciplines();

commit;

notify pgrst, 'reload schema';
