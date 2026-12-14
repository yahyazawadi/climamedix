-- =====================================================================
-- ClimaMedix People Directory (Our Team & Fellows / Alumni)
-- Table: public.people
-- Permission: manage:people (granted via user_permissions or admin/superadmin)
--
-- Design rules:
--   * Public can only SELECT visible rows via RLS.
--   * All writes (create, update, reorder, hide, delete) go through
--     functions/api/people.js using the service role after checking
--     manage:people server-side.
-- =====================================================================

begin;

insert into public.permissions (perm_key, description) values
  ('manage:people', 'People Editor: manage Our Team members and Fellows/Alumni profiles')
on conflict (perm_key) do nothing;

create table if not exists public.people (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('team', 'fellow')),
  cohort      text not null default '',
  name_ar     text not null default '',
  name_en     text not null default '',
  role_ar     text not null default '',
  role_en     text not null default '',
  bio_ar      text not null default '',
  bio_en      text not null default '',
  photo_url   text not null default '',
  sort_order  integer not null default 0,
  is_visible  boolean not null default true,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint people_has_name check (length(trim(name_ar)) > 0 or length(trim(name_en)) > 0)
);

create index if not exists people_kind_visible_idx on public.people (kind, is_visible, sort_order);
create index if not exists people_cohort_idx on public.people (cohort);

drop trigger if exists people_touch_updated_at on public.people;
create trigger people_touch_updated_at
  before update on public.people
  for each row execute function public.network_touch_updated_at();

alter table public.people enable row level security;

drop policy if exists "people_public_read_visible" on public.people;
create policy "people_public_read_visible"
  on public.people
  for select
  using (
    is_visible = true
    or public.network_has_permission(auth.uid(), 'manage:people')
  );

commit;

