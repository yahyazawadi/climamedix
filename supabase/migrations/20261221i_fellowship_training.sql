-- =====================================================================
-- Step 8: ClimaMedix 2.0 Fellowship Training & 2-Track Pipeline
-- Strictly additive migration:
--   1. fellowship_sessions & fellowship_attendance
--   2. fellowship_assignments & fellowship_submissions
--   3. fellowship_course_waivers (reviewer-confirmed prior Academy credit)
--   * Zero auto-activation of Community membership on graduation.
--   * RLS enabled on every table.
-- =====================================================================

begin;

-- 1. Sessions & Attendance
create table if not exists public.fellowship_sessions (
  id           uuid primary key default gen_random_uuid(),
  cohort_id    uuid not null references public.fellowship_cohorts(id) on delete cascade,
  title_ar     text not null,
  title_en     text not null default '',
  starts_at    timestamptz not null,
  duration_min integer not null default 60 check (duration_min > 0),
  meeting_url  text not null default '',
  is_mandatory boolean not null default true,
  created_at   timestamptz not null default timezone('utc', now())
);

create index if not exists fellowship_sessions_cohort_idx on public.fellowship_sessions (cohort_id, starts_at);
alter table public.fellowship_sessions enable row level security;

drop policy if exists "fellowship_sessions_select" on public.fellowship_sessions;
create policy "fellowship_sessions_select"
  on public.fellowship_sessions for select to authenticated
  using (
    public.network_has_permission(auth.uid(), 'manage:fellowships')
    or exists (
      select 1 from public.fellowship_enrollments fe
      where fe.cohort_id = fellowship_sessions.cohort_id
        and fe.user_id = auth.uid()
    )
  );

create table if not exists public.fellowship_attendance (
  session_id  uuid not null references public.fellowship_sessions(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  status      text not null default 'present' check (status in ('present', 'absent', 'excused')),
  marked_by   uuid references public.profiles(id) on delete set null,
  marked_at   timestamptz not null default timezone('utc', now()),
  primary key (session_id, user_id)
);

alter table public.fellowship_attendance enable row level security;

drop policy if exists "fellowship_attendance_select" on public.fellowship_attendance;
create policy "fellowship_attendance_select"
  on public.fellowship_attendance for select to authenticated
  using (
    user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:fellowships')
  );

-- 2. Assignments & Submissions
create table if not exists public.fellowship_assignments (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid not null references public.fellowship_cohorts(id) on delete cascade,
  track       text check (track in ('research', 'health_education')),
  title_ar    text not null,
  title_en    text not null default '',
  description text not null default '',
  due_at      timestamptz,
  created_at  timestamptz not null default timezone('utc', now())
);

create index if not exists fellowship_assignments_cohort_idx on public.fellowship_assignments (cohort_id);
alter table public.fellowship_assignments enable row level security;

drop policy if exists "fellowship_assignments_select" on public.fellowship_assignments;
create policy "fellowship_assignments_select"
  on public.fellowship_assignments for select to authenticated
  using (
    public.network_has_permission(auth.uid(), 'manage:fellowships')
    or exists (
      select 1 from public.fellowship_enrollments fe
      where fe.cohort_id = fellowship_assignments.cohort_id
        and fe.user_id = auth.uid()
    )
  );

create table if not exists public.fellowship_submissions (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.fellowship_assignments(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  submission_url text not null default '',
  notes          text not null default '',
  status         text not null default 'submitted' check (status in ('submitted', 'approved', 'revision_requested')),
  feedback       text not null default '',
  reviewed_by    uuid references public.profiles(id) on delete set null,
  submitted_at   timestamptz not null default timezone('utc', now()),
  reviewed_at    timestamptz,
  unique (assignment_id, user_id)
);

alter table public.fellowship_submissions enable row level security;

drop policy if exists "fellowship_submissions_select" on public.fellowship_submissions;
create policy "fellowship_submissions_select"
  on public.fellowship_submissions for select to authenticated
  using (
    user_id = auth.uid()
    or public.network_has_permission(auth.uid(), 'manage:fellowships')
  );

-- 3. Reviewer-confirmed prior Academy course waivers
create table if not exists public.fellowship_course_waivers (
  id            uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.fellowship_enrollments(id) on delete cascade,
  course_id     uuid not null references public.courses(id) on delete cascade,
  status        text not null default 'confirmed' check (status in ('suggested', 'confirmed', 'rejected')),
  confirmed_by  uuid references public.profiles(id) on delete set null,
  confirmed_at  timestamptz not null default timezone('utc', now()),
  note          text not null default '',
  unique (enrollment_id, course_id)
);

alter table public.fellowship_course_waivers enable row level security;

drop policy if exists "fellowship_course_waivers_select" on public.fellowship_course_waivers;
create policy "fellowship_course_waivers_select"
  on public.fellowship_course_waivers for select to authenticated
  using (
    public.network_has_permission(auth.uid(), 'manage:fellowships')
    or exists (
      select 1 from public.fellowship_enrollments fe
      where fe.id = fellowship_course_waivers.enrollment_id
        and fe.user_id = auth.uid()
    )
  );

commit;

notify pgrst, 'reload schema';

