-- =====================================================================
-- Step 9: ClimaMedix 2.0 Community Workspaces
-- Strictly additive migration:
--   1. research_projects & research_project_members (enforces >= 2 distinct
--      healthcare disciplines on transition out of 'forming')
--   2. content_projects (Nabd Akhdar 8-stage pipeline enforcing Stage 4 & 6
--      scientific review gates before advancing to published/design)
--   3. opportunities.audience column ('public' | 'fellows' | 'community')
-- =====================================================================

begin;

-- 1. Interdisciplinary Research Projects
create table if not exists public.research_projects (
  id              uuid primary key default gen_random_uuid(),
  title_ar        text not null,
  title_en        text not null default '',
  summary         text not null default '',
  status          text not null default 'forming'
                    check (status in ('forming', 'active', 'review', 'published', 'archived')),
  lead_user_id    uuid references public.profiles(id) on delete set null,
  is_private      boolean not null default true,
  created_at      timestamptz not null default timezone('utc', now()),
  updated_at      timestamptz not null default timezone('utc', now())
);

create table if not exists public.research_project_members (
  project_id    uuid not null references public.research_projects(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  discipline_id uuid not null references public.disciplines(id) on delete restrict,
  role          text not null default 'member' check (role in ('lead', 'member', 'advisor')),
  joined_at     timestamptz not null default timezone('utc', now()),
  primary key (project_id, user_id)
);

alter table public.research_projects enable row level security;
alter table public.research_project_members enable row level security;

drop policy if exists "research_projects_select" on public.research_projects;
create policy "research_projects_select"
  on public.research_projects for select to authenticated
  using (
    is_private = false
    or lead_user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:network')
    or exists (
      select 1 from public.research_project_members m
      where m.project_id = research_projects.id and m.user_id = auth.uid()
    )
  );

drop policy if exists "research_project_members_select" on public.research_project_members;
create policy "research_project_members_select"
  on public.research_project_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:network')
    or exists (
      select 1 from public.research_project_members m
      where m.project_id = research_project_members.project_id and m.user_id = auth.uid()
    )
  );

-- Enforce >= 2 distinct disciplines when activating a research project
create or replace function public.enforce_research_interdisciplinary()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_distinct_disciplines integer := 0;
begin
  if new.status in ('active', 'review', 'published') and (tg_op = 'INSERT' or old.status = 'forming') then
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

drop trigger if exists research_projects_interdisciplinary_trg on public.research_projects;
create trigger research_projects_interdisciplinary_trg
  before insert or update on public.research_projects
  for each row execute function public.enforce_research_interdisciplinary();

-- 2. Nabd Akhdar Content Projects (8-stage pipeline with Stage 4 & 6 scientific review gates)
create table if not exists public.content_projects (
  id                       uuid primary key default gen_random_uuid(),
  title_ar                 text not null,
  title_en                 text not null default '',
  stage                    integer not null default 1 check (stage between 1 and 8),
  -- Stages: 1=Idea, 2=Brief, 3=Draft, 4=Scientific Review 1, 5=Design,
  --         6=Scientific Review 2 (Final QA), 7=Approved/Scheduled, 8=Published
  stage4_reviewer_id       uuid references public.profiles(id) on delete set null,
  stage4_approved_at       timestamptz,
  stage6_reviewer_id       uuid references public.profiles(id) on delete set null,
  stage6_approved_at       timestamptz,
  author_user_id           uuid references public.profiles(id) on delete set null,
  is_private               boolean not null default true,
  created_at               timestamptz not null default timezone('utc', now()),
  updated_at               timestamptz not null default timezone('utc', now())
);

alter table public.content_projects enable row level security;

drop policy if exists "content_projects_select" on public.content_projects;
create policy "content_projects_select"
  on public.content_projects for select to authenticated
  using (
    stage = 8
    or is_private = false
    or author_user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:network')
  );

create or replace function public.enforce_nabd_akhdar_gates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Stage 5+ requires Stage 4 scientific review sign-off
  if new.stage >= 5 and new.stage4_approved_at is null then
    raise exception 'Nabd Akhdar Stage 4 scientific review sign-off required before stage 5.'
      using errcode = '23514';
  end if;
  -- Stage 7+ (scheduled/published) requires Stage 6 final scientific QA sign-off
  if new.stage >= 7 and new.stage6_approved_at is null then
    raise exception 'Nabd Akhdar Stage 6 final scientific QA sign-off required before stage 7.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_nabd_akhdar_gates() from public, anon, authenticated;

drop trigger if exists content_projects_gates_trg on public.content_projects;
create trigger content_projects_gates_trg
  before insert or update on public.content_projects
  for each row execute function public.enforce_nabd_akhdar_gates();

-- 3. Optional audience tag on public.opportunities (if table exists)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'opportunities'
  ) then
    alter table public.opportunities
      add column if not exists audience text not null default 'public'
      check (audience in ('public', 'fellows', 'community'));
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
