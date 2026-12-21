-- =====================================================================
-- Audit Follow-up: Guard protect_superadmin_role() with TG_OP = 'UPDATE'
-- Prevents "record old is not assigned yet" if trigger is ever bound
-- to INSERT OR UPDATE on public.profiles.
-- =====================================================================

begin;

create or replace function public.protect_superadmin_role()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if tg_op = 'UPDATE'
     and old.role = 'superadmin'
     and new.role is distinct from 'superadmin' then
    if not (
      public.is_superadmin()
      or coalesce(auth.role(), '') = 'service_role'
      or current_user in ('postgres', 'supabase_admin')
    ) then
      raise exception 'Security Violation: Only a superadmin or service role can demote a superadmin. Action blocked.';
    end if;
  end if;

  return new;
end;
$function$;

revoke execute on function public.protect_superadmin_role() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

