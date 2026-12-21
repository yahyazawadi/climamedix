-- =====================================================================
-- Step 3: ClimaMedix Deferred RLS — PART B (DESTRUCTIVE, POST-DEPLOY)
-- DO NOT RUN until AFTER:
--   1. Part A (20261221a_deferred_rls_part_a_additive.sql) is applied
--   2. Step 2 (frontend updates) is merged & LIVE on climamedix.org
-- =====================================================================

begin;

-- 1. CRITICAL: Lock down public.profiles SELECT (own row or admin only)
drop policy if exists "Allow public read access on profiles" on public.profiles;
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select to authenticated
  using (
    auth.uid() = id
    or public.is_admin_or_superadmin()
  );

-- 2. HIGH: Lock down public.certificates SELECT (own row or admin only)
drop policy if exists "Public Read Certificates" on public.certificates;
drop policy if exists "certificates_select_own_or_admin" on public.certificates;
create policy "certificates_select_own_or_admin"
  on public.certificates for select to authenticated
  using (
    auth.uid() = user_id
    or public.is_admin_or_superadmin()
  );

-- 3. HIGH: Drop USING (true) paywall bypasses on news_articles & publications
drop policy if exists "Anyone can view articles" on public.news_articles;
drop policy if exists "Allow public to view publications" on public.publications;

-- 4. LOW hygiene: Lock mutable search_path on remaining helper functions
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_update_timestamp'
  ) then
    alter function public.handle_update_timestamp() set search_path = public;
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'protect_superadmin_role'
  ) then
    alter function public.protect_superadmin_role() set search_path = public;
  end if;
end $$;

commit;

