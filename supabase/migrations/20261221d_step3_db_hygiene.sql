-- =====================================================================
-- Step 3 (addendum): ClimaMedix DB Hygiene
-- 1. Revoke EXECUTE from PUBLIC/anon/authenticated on internal trigger
--    functions so they cannot be invoked directly via PostgREST RPC.
-- 2. Replace hardcoded email in public.protect_superadmin_role() with
--    role-based RBAC check (is_superadmin() / service_role / postgres)
--    and lock search_path = public.
-- =====================================================================

begin;

do $$
declare
  fn_name text;
  trigger_fns text[] := array[
    'check_profile_role_update',
    'handle_application_approval',
    'handle_application_review_metadata',
    'handle_new_user',
    'handle_update_timestamp',
    'handle_update_user',
    'protect_superadmin_role',
    'sync_profile_role_to_rbac'
  ];
begin
  foreach fn_name in array trigger_fns loop
    if exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = fn_name
        and pg_get_function_identity_arguments(p.oid) = ''
    ) then
      execute format('revoke execute on function public.%I() from public, anon, authenticated', fn_name);
    end if;
  end loop;
end $$;

create or replace function public.protect_superadmin_role()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if old.role = 'superadmin' and new.role is distinct from 'superadmin' then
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

