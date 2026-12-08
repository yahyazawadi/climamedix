-- =====================================================================
-- ClimaMedix Professionals Network — Phase 1 migration
-- Tables: network_memberships, network_cms_content, network_contact_messages
-- Permissions: manage:network (Network Manager), review:network_content (Editor)
--
-- Design rules enforced here:
--   * Network membership is a separate record linked to profiles.id.
--     Nothing in this migration (no trigger, no default) creates a
--     membership from a sign-up or a course enrollment.
--   * Clients can only READ through RLS. Every write (apply, review,
--     CMS edit, contact message) goes through the Cloudflare Pages
--     Functions in functions/api/network-*.js using the service role,
--     so status changes can never be made from the browser.
--
-- Safe to re-run: uses IF NOT EXISTS / ON CONFLICT / OR REPLACE.
-- Run in the Supabase SQL editor (or `supabase db push`).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Permissions (granted per user through public.user_permissions)
-- ---------------------------------------------------------------------
insert into public.permissions (perm_key, description) values
  ('manage:network',         'Network Manager: review membership applications, manage members, Network CMS content and messages'),
  ('review:network_content', 'Network Content Editor: review, request revisions, approve and publish Network articles and research')
on conflict (perm_key) do nothing;

-- ---------------------------------------------------------------------
-- 2. Helper functions
-- ---------------------------------------------------------------------
-- Mirrors evaluatePermission() in src/features/auth/hooks/useAuth.jsx:
-- admin/superadmin roles hold both Network permissions by default,
-- anyone else needs an explicit grant in user_permissions.
create or replace function public.network_has_permission(p_user uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null and (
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

-- network_is_member() is defined after network_memberships below.


create or replace function public.network_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. network_memberships
-- ---------------------------------------------------------------------
create table if not exists public.network_memberships (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null unique references public.profiles(id) on delete cascade,
  status                  text not null default 'pending'
                            check (status in ('not_member', 'pending', 'approved', 'rejected', 'inactive', 'needs_info')),

  -- Application fields
  full_name               text not null,
  email                   text not null,
  country                 text not null,
  city                    text not null,
  professional_category   text not null
                            check (professional_category in ('student', 'healthcare_professional', 'researcher', 'other')),
  healthcare_specialty    text not null,
  institution             text not null,
  current_position        text not null,
  linkedin_url            text,
  areas_of_interest       text[] not null default '{}',
  why_join                text not null,
  cv_url                  text,
  consent_public_profile  boolean not null default false,

  -- Review fields
  reviewed_by             uuid references public.profiles(id) on delete set null,
  reviewed_at             timestamptz,
  admin_notes             text,               -- internal, never shown to the applicant
  info_request_message    text,               -- shown to the applicant when status = needs_info

  submitted_at            timestamptz not null default timezone('utc', now()),
  created_at              timestamptz not null default timezone('utc', now()),
  updated_at              timestamptz not null default timezone('utc', now())
);

create index if not exists network_memberships_status_idx  on public.network_memberships (status);
create index if not exists network_memberships_country_idx on public.network_memberships (country);

drop trigger if exists network_memberships_touch on public.network_memberships;
create trigger network_memberships_touch
  before update on public.network_memberships
  for each row execute function public.network_touch_updated_at();

-- True only for an approved Network membership. Course enrollment or
-- profiles.role never make this true.
create or replace function public.network_is_member(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null and exists (
    select 1 from public.network_memberships
    where user_id = p_user and status = 'approved'
  );
$$;

alter table public.network_memberships enable row level security;

drop policy if exists "network_memberships_select_own" on public.network_memberships;
create policy "network_memberships_select_own"
  on public.network_memberships for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "network_memberships_select_manager" on public.network_memberships;
create policy "network_memberships_select_manager"
  on public.network_memberships for select
  to authenticated
  using (public.network_has_permission(auth.uid(), 'manage:network'));

-- No insert / update / delete policies on purpose: writes go through
-- functions/api/network-membership.js with the service role.

-- ---------------------------------------------------------------------
-- 4. network_cms_content  (editable copy for Home, About, Focus Areas)
-- ---------------------------------------------------------------------
create table if not exists public.network_cms_content (
  section_key  text primary key,               -- e.g. 'home', 'about', 'focus:research'
  content_ar   jsonb not null default '{}'::jsonb,
  content_en   jsonb not null default '{}'::jsonb,
  media_url    text,
  updated_by   uuid references public.profiles(id) on delete set null,
  updated_at   timestamptz not null default timezone('utc', now())
);

drop trigger if exists network_cms_content_touch on public.network_cms_content;
create trigger network_cms_content_touch
  before update on public.network_cms_content
  for each row execute function public.network_touch_updated_at();

alter table public.network_cms_content enable row level security;

drop policy if exists "network_cms_content_public_read" on public.network_cms_content;
create policy "network_cms_content_public_read"
  on public.network_cms_content for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------
-- 5. network_contact_messages
-- ---------------------------------------------------------------------
create table if not exists public.network_contact_messages (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  email       text not null,
  subject     text not null,
  message     text not null,
  user_id     uuid references public.profiles(id) on delete set null,
  status      text not null default 'unread' check (status in ('unread', 'read', 'replied')),
  created_at  timestamptz not null default timezone('utc', now())
);

create index if not exists network_contact_messages_status_idx on public.network_contact_messages (status, created_at desc);

alter table public.network_contact_messages enable row level security;

drop policy if exists "network_contact_messages_select_manager" on public.network_contact_messages;
create policy "network_contact_messages_select_manager"
  on public.network_contact_messages for select
  to authenticated
  using (public.network_has_permission(auth.uid(), 'manage:network'));

-- ---------------------------------------------------------------------
-- 6. Public aggregate stats (no personal data leaves the database)
-- ---------------------------------------------------------------------
create or replace function public.network_public_stats()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'members',     count(*),
    'countries',   count(distinct country),
    'specialties', count(distinct lower(trim(healthcare_specialty)))
  )
  from public.network_memberships
  where status = 'approved';
$$;

revoke all on function public.network_public_stats() from public;
grant execute on function public.network_public_stats() to anon, authenticated;
grant execute on function public.network_has_permission(uuid, text) to authenticated;
grant execute on function public.network_is_member(uuid) to authenticated;

commit;
