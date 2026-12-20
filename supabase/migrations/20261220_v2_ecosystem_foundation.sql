-- =====================================================================
-- ClimaMedix 2.0 Ecosystem Foundation Migration
-- Pillar 1 (Academy): dynamic disciplines & course_disciplines
-- Pillar 2 (Fellowships): fellowships, cohorts, course requirements
--                         (reusing Academy courses), applications,
--                         enrollments (2 tracks + full status pipeline)
-- Permissions: manage:disciplines, manage:fellowships
--
-- Design rules:
--   * Strictly additive — zero changes to existing courses, users,
--     certificates, people, or network tables.
--   * RLS enabled on every table.
--   * All admin/write mutations go through Cloudflare Pages Functions
--     using the service role after server-side permission checks.
--   * Buying a course NEVER grants Fellowship or Community membership.
--   * Graduating a Fellowship NEVER auto-grants Community membership.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. New Permissions
-- ---------------------------------------------------------------------
insert into public.permissions (perm_key, description) values
  ('manage:disciplines', 'Create, edit, and archive dynamic healthcare disciplines for Academy & Fellowships'),
  ('manage:fellowships', 'Create fellowships/cohorts, link courses, review applications, and manage fellow progress')
on conflict (perm_key) do nothing;

-- ---------------------------------------------------------------------
-- 2. Dynamic Healthcare Disciplines (NOT hardcoded)
-- ---------------------------------------------------------------------
create table if not exists public.disciplines (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name_ar     text not null,
  name_en     text not null,
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now())
);

drop trigger if exists disciplines_touch_updated_at on public.disciplines;
create trigger disciplines_touch_updated_at
  before update on public.disciplines
  for each row execute function public.network_touch_updated_at();

alter table public.disciplines enable row level security;

drop policy if exists "disciplines_public_read_active" on public.disciplines;
create policy "disciplines_public_read_active"
  on public.disciplines for select
  using (is_active = true or public.network_has_permission(auth.uid(), 'manage:disciplines'));

insert into public.disciplines (slug, name_ar, name_en, sort_order) values
  ('medicine',      'الطب البشري',      'Medicine',      1),
  ('nursing',       'التمريض',          'Nursing',       2),
  ('dentistry',     'طب الأسنان',       'Dentistry',     3),
  ('pharmacy',      'الصيدلة',          'Pharmacy',      4),
  ('laboratory',    'المختبرات الطبية', 'Laboratory',    5),
  ('physiotherapy', 'العلاج الطبيعي',   'Physiotherapy', 6)
on conflict (slug) do nothing;

-- Many-to-many link between existing Academy courses and disciplines
create table if not exists public.course_disciplines (
  course_id     uuid not null references public.courses(id) on delete cascade,
  discipline_id uuid not null references public.disciplines(id) on delete cascade,
  primary key (course_id, discipline_id)
);

create index if not exists course_disciplines_discipline_idx on public.course_disciplines (discipline_id);

alter table public.course_disciplines enable row level security;

drop policy if exists "course_disciplines_public_read" on public.course_disciplines;
create policy "course_disciplines_public_read"
  on public.course_disciplines for select
  using (true);

-- ---------------------------------------------------------------------
-- 3. Fellowships & Cohorts
-- ---------------------------------------------------------------------
create table if not exists public.fellowships (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique,
  name_ar         text not null,
  name_en         text not null,
  type            text not null default 'multidisciplinary'
                    check (type in ('multidisciplinary', 'discipline_specific', 'thematic')),
  description_ar  text not null default '',
  description_en  text not null default '',
  objectives_ar   text not null default '',
  objectives_en   text not null default '',
  eligibility_ar  text not null default '',
  eligibility_en  text not null default '',
  cover_url       text not null default '',
  funding_note_ar text not null default '',
  funding_note_en text not null default '',
  is_published    boolean not null default false,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default timezone('utc', now()),
  updated_at      timestamptz not null default timezone('utc', now())
);

drop trigger if exists fellowships_touch_updated_at on public.fellowships;
create trigger fellowships_touch_updated_at
  before update on public.fellowships
  for each row execute function public.network_touch_updated_at();

alter table public.fellowships enable row level security;

drop policy if exists "fellowships_public_read_published" on public.fellowships;
create policy "fellowships_public_read_published"
  on public.fellowships for select
  using (is_published = true or public.network_has_permission(auth.uid(), 'manage:fellowships'));

create table if not exists public.fellowship_cohorts (
  id                     uuid primary key default gen_random_uuid(),
  fellowship_id          uuid not null references public.fellowships(id) on delete cascade,
  cohort_label           text not null, -- e.g. '2026', 'Cohort 2'
  name_ar                text not null default '',
  name_en                text not null default '',
  status                 text not null default 'upcoming'
                           check (status in ('draft', 'upcoming', 'open', 'active', 'completed', 'archived')),
  application_open_at    timestamptz,
  application_deadline   timestamptz,
  start_date             date,
  end_date               date,
  available_seats        integer,
  available_tracks       text[] not null default array['research', 'health_education'],
  track_deadline_at      timestamptz,
  application_schema     jsonb not null default '[]'::jsonb,
  completion_rules       jsonb not null default '{}'::jsonb,
  created_at             timestamptz not null default timezone('utc', now()),
  updated_at             timestamptz not null default timezone('utc', now())
);

create index if not exists fellowship_cohorts_fellowship_idx on public.fellowship_cohorts (fellowship_id, status);

drop trigger if exists fellowship_cohorts_touch_updated_at on public.fellowship_cohorts;
create trigger fellowship_cohorts_touch_updated_at
  before update on public.fellowship_cohorts
  for each row execute function public.network_touch_updated_at();

alter table public.fellowship_cohorts enable row level security;

drop policy if exists "fellowship_cohorts_public_read" on public.fellowship_cohorts;
create policy "fellowship_cohorts_public_read"
  on public.fellowship_cohorts for select
  using (status <> 'draft' or public.network_has_permission(auth.uid(), 'manage:fellowships'));

-- ---------------------------------------------------------------------
-- 4. Course Reuse Rule: Link existing Academy courses to cohorts
-- ---------------------------------------------------------------------
create table if not exists public.fellowship_course_requirements (
  id               uuid primary key default gen_random_uuid(),
  cohort_id        uuid not null references public.fellowship_cohorts(id) on delete cascade,
  course_id        uuid not null references public.courses(id) on delete cascade,
  requirement_type text not null default 'general_required'
                     check (requirement_type in ('general_required', 'discipline_required', 'elective', 'fellowship_only')),
  discipline_id    uuid references public.disciplines(id) on delete set null,
  recognize_prior  boolean not null default true,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default timezone('utc', now()),
  unique (cohort_id, course_id, discipline_id)
);

create index if not exists fellowship_course_req_cohort_idx on public.fellowship_course_requirements (cohort_id);
create index if not exists fellowship_course_req_course_idx on public.fellowship_course_requirements (course_id);

alter table public.fellowship_course_requirements enable row level security;

drop policy if exists "fellowship_course_req_public_read" on public.fellowship_course_requirements;
create policy "fellowship_course_req_public_read"
  on public.fellowship_course_requirements for select
  using (true);

-- ---------------------------------------------------------------------
-- 5. Fellowship Applications (with duplicate prevention)
-- ---------------------------------------------------------------------
create table if not exists public.fellowship_applications (
  id             uuid primary key default gen_random_uuid(),
  cohort_id      uuid not null references public.fellowship_cohorts(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  discipline_id  uuid references public.disciplines(id) on delete set null,
  responses      jsonb not null default '{}'::jsonb,
  status         text not null default 'submitted'
                   check (status in ('draft', 'submitted', 'under_review', 'waitlisted', 'accepted', 'rejected', 'withdrawn')),
  score          numeric(5,2),
  reviewer_id    uuid references public.profiles(id) on delete set null,
  internal_notes text not null default '',
  submitted_at   timestamptz,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default timezone('utc', now()),
  updated_at     timestamptz not null default timezone('utc', now()),
  unique (cohort_id, user_id)
);

create index if not exists fellowship_apps_cohort_status_idx on public.fellowship_applications (cohort_id, status);
create index if not exists fellowship_apps_user_idx on public.fellowship_applications (user_id);

drop trigger if exists fellowship_applications_touch_updated_at on public.fellowship_applications;
create trigger fellowship_applications_touch_updated_at
  before update on public.fellowship_applications
  for each row execute function public.network_touch_updated_at();

alter table public.fellowship_applications enable row level security;

drop policy if exists "fellowship_apps_select_own" on public.fellowship_applications;
create policy "fellowship_apps_select_own"
  on public.fellowship_applications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "fellowship_apps_select_manager" on public.fellowship_applications;
create policy "fellowship_apps_select_manager"
  on public.fellowship_applications for select
  to authenticated
  using (public.network_has_permission(auth.uid(), 'manage:fellowships'));

-- ---------------------------------------------------------------------
-- 6. Fellowship Enrollments & 2-Track Progression
-- ---------------------------------------------------------------------
create table if not exists public.fellowship_enrollments (
  id                     uuid primary key default gen_random_uuid(),
  cohort_id              uuid not null references public.fellowship_cohorts(id) on delete cascade,
  user_id                uuid not null references public.profiles(id) on delete cascade,
  application_id         uuid references public.fellowship_applications(id) on delete set null,
  discipline_id          uuid references public.disciplines(id) on delete set null,
  track                  text check (track in ('research', 'health_education')),
  track_selected_at      timestamptz,
  status                 text not null default 'accepted'
                           check (status in (
                             'accepted',
                             'active',
                             'foundation_completed',
                             'track_training',
                             'final_assessment',
                             'graduated',
                             'withdrawn',
                             'incomplete',
                             'dismissed'
                           )),
  graduated_at           timestamptz,
  created_at             timestamptz not null default timezone('utc', now()),
  updated_at             timestamptz not null default timezone('utc', now()),
  unique (cohort_id, user_id)
);

create index if not exists fellowship_enrollments_cohort_status_idx on public.fellowship_enrollments (cohort_id, status);
create index if not exists fellowship_enrollments_user_idx on public.fellowship_enrollments (user_id);

drop trigger if exists fellowship_enrollments_touch_updated_at on public.fellowship_enrollments;
create trigger fellowship_enrollments_touch_updated_at
  before update on public.fellowship_enrollments
  for each row execute function public.network_touch_updated_at();

alter table public.fellowship_enrollments enable row level security;

drop policy if exists "fellowship_enrollments_select_own" on public.fellowship_enrollments;
create policy "fellowship_enrollments_select_own"
  on public.fellowship_enrollments for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "fellowship_enrollments_select_manager" on public.fellowship_enrollments;
create policy "fellowship_enrollments_select_manager"
  on public.fellowship_enrollments for select
  to authenticated
  using (public.network_has_permission(auth.uid(), 'manage:fellowships'));

commit;

notify pgrst, 'reload schema';

