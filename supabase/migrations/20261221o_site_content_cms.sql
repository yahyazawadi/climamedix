-- =====================================================================
-- Site Content Inline CMS (Hover-to-Edit Text & Static Images)
-- Permission: edit:site_content (STRICTLY decoupled — NO role bypass!)
--
-- Design rules:
--   * Public (anon & authenticated) can SELECT all rows from site_content.
--   * INSERT / UPDATE / DELETE on site_content require an EXPLICIT
--     user_permissions row with is_granted = true for 'edit:site_content'.
--     No role='admin' or role='superadmin' shortcut inside RLS!
--   * Existing superadmin accounts are seeded with an explicit
--     user_permissions grant row (which can be revoked per-user anytime).
-- =====================================================================

begin;

-- 1. Seed the decoupled permission
insert into public.permissions (perm_key, description) values
  ('edit:site_content', 'Inline Site Content Editor: hover-to-edit static texts and images across the site')
on conflict (perm_key) do nothing;

-- 2. Strict explicit-permission helper (ZERO role bypass)
create or replace function public.has_explicit_permission(p_user uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null and exists (
    select 1
    from public.user_permissions up
    join public.permissions p on p.id = up.permission_id
    where up.user_id = p_user
      and up.is_granted = true
      and up.resource_type is null
      and up.resource_id is null
      and p.perm_key = p_perm
  );
$$;

revoke execute on function public.has_explicit_permission(uuid, text) from public, anon;
grant execute on function public.has_explicit_permission(uuid, text) to authenticated;

-- 3. Grant edit:site_content explicitly to current superadmin user(s)
--    (revocable independently via user_permissions)
insert into public.user_permissions (user_id, permission_id, is_granted)
select pr.id, perm.id, true
from public.profiles pr
cross join public.permissions perm
where pr.role = 'superadmin'
  and perm.perm_key = 'edit:site_content'
  and not exists (
    select 1
    from public.user_permissions up
    where up.user_id = pr.id
      and up.permission_id = perm.id
      and up.resource_type is null
      and up.resource_id is null
  );

-- 4. Site content overrides table
create table if not exists public.site_content (
  key         text primary key check (length(trim(key)) between 1 and 120 and key ~ '^[a-z0-9][a-z0-9._-]*$'),
  value_ar    text,
  value_en    text,
  media_url   text,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint site_content_safe_media_url check (
    media_url is null
    or length(trim(media_url)) = 0
    or media_url ~ '^https?://'
    or (media_url ~ '^/' and media_url !~ '^//' and media_url !~ '^/\\')
  )
);

drop trigger if exists site_content_touch_updated_at on public.site_content;
create trigger site_content_touch_updated_at
  before update on public.site_content
  for each row execute function public.network_touch_updated_at();

-- 5. Row Level Security (strictly decoupled)
alter table public.site_content enable row level security;

drop policy if exists "site_content_public_read" on public.site_content;
create policy "site_content_public_read"
  on public.site_content
  for select
  using (true);

drop policy if exists "site_content_insert_explicit_perm" on public.site_content;
create policy "site_content_insert_explicit_perm"
  on public.site_content
  for insert
  with check (public.has_explicit_permission(auth.uid(), 'edit:site_content'));

drop policy if exists "site_content_update_explicit_perm" on public.site_content;
create policy "site_content_update_explicit_perm"
  on public.site_content
  for update
  using (public.has_explicit_permission(auth.uid(), 'edit:site_content'))
  with check (public.has_explicit_permission(auth.uid(), 'edit:site_content'));

drop policy if exists "site_content_delete_explicit_perm" on public.site_content;
create policy "site_content_delete_explicit_perm"
  on public.site_content
  for delete
  using (public.has_explicit_permission(auth.uid(), 'edit:site_content'));

-- Explicit least-privilege grants
revoke all on public.site_content from public, anon, authenticated;
grant select on public.site_content to anon, authenticated;
grant insert, update, delete on public.site_content to authenticated;

commit;
