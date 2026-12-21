-- =====================================================================
-- Step 10: ClimaMedix 2.0 Certificates v2, Manual Payment Bridge & Emails
-- Strictly additive migration:
--   1. Sequential ID generators (CMX-YYYY-CRS-XXXXXX / CMX-YYYY-FEL-XXXXXX)
--   2. certificates_v2 with revocation audit trail
--   3. course_orders for manual bank-transfer / scholarship approval
--   4. notification_log for Resend email tracking (13 lifecycle triggers)
-- =====================================================================

begin;

-- 1. Sequences & atomic ID generator RPC
create sequence if not exists public.cmx_cert_course_seq start 1;
create sequence if not exists public.cmx_cert_fellow_seq start 1;

create or replace function public.next_certificate_code(p_kind text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year text := to_char(timezone('utc', now()), 'YYYY');
  v_seq bigint;
  v_prefix text;
begin
  if p_kind = 'fellowship' then
    v_seq := nextval('public.cmx_cert_fellow_seq');
    v_prefix := 'FEL';
  else
    v_seq := nextval('public.cmx_cert_course_seq');
    v_prefix := 'CRS';
  end if;
  return format('CMX-%s-%s-%s', v_year, v_prefix, lpad(v_seq::text, 6, '0'));
end;
$$;

revoke execute on function public.next_certificate_code(text) from public, anon, authenticated;
grant execute on function public.next_certificate_code(text) to service_role;

-- 2. Certificates v2 (with revocation audit log)
create table if not exists public.certificates_v2 (
  id                uuid primary key default gen_random_uuid(),
  cert_code         text not null unique,
  kind              text not null default 'course' check (kind in ('course', 'fellowship')),
  user_id           uuid references public.profiles(id) on delete set null,
  course_id         uuid references public.courses(id) on delete set null,
  cohort_id         uuid references public.fellowship_cohorts(id) on delete set null,
  recipient_name_ar text not null default '',
  recipient_name_en text not null default '',
  title_ar          text not null default '',
  title_en          text not null default '',
  issued_by         uuid references public.profiles(id) on delete set null,
  issued_at         timestamptz not null default timezone('utc', now()),
  status            text not null default 'valid' check (status in ('valid', 'revoked')),
  revoked_at        timestamptz,
  revoked_by        uuid references public.profiles(id) on delete set null,
  revocation_reason text not null default ''
);

create index if not exists certificates_v2_user_idx on public.certificates_v2 (user_id);
create index if not exists certificates_v2_code_idx on public.certificates_v2 (cert_code);
alter table public.certificates_v2 enable row level security;

drop policy if exists "certificates_v2_select_own_or_admin" on public.certificates_v2;
create policy "certificates_v2_select_own_or_admin"
  on public.certificates_v2 for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_permission(auth.uid(), 'issue:certs')
    or public.is_admin_or_superadmin()
  );

-- 3. Manual Payment / Scholarship Orders Bridge
create table if not exists public.course_orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  course_id       uuid not null references public.courses(id) on delete cascade,
  amount_cents    integer not null check (amount_cents >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'EUR', 'SAR', 'JOD', 'EGP')),
  method          text not null default 'bank_transfer' check (method in ('bank_transfer', 'scholarship')),
  reference_note  text not null default '',
  proof_url       text not null default '',
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  review_note     text not null default '',
  created_at      timestamptz not null default timezone('utc', now()),
  updated_at      timestamptz not null default timezone('utc', now())
);

create index if not exists course_orders_user_idx on public.course_orders (user_id, course_id);
create index if not exists course_orders_status_idx on public.course_orders (status);
alter table public.course_orders enable row level security;

drop policy if exists "course_orders_select_own_or_admin" on public.course_orders;
create policy "course_orders_select_own_or_admin"
  on public.course_orders for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin_or_superadmin()
  );

-- 4. Notification Log (for 13 Resend lifecycle email triggers)
create table if not exists public.notification_log (
  id          uuid primary key default gen_random_uuid(),
  event_key   text not null,
  recipient   text not null,
  user_id     uuid references public.profiles(id) on delete set null,
  status      text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  provider_id text not null default '',
  error_text  text not null default '',
  created_at  timestamptz not null default timezone('utc', now())
);

create index if not exists notification_log_event_idx on public.notification_log (event_key, status);
alter table public.notification_log enable row level security;

drop policy if exists "notification_log_admin_select" on public.notification_log;
create policy "notification_log_admin_select"
  on public.notification_log for select to authenticated
  using (public.is_admin_or_superadmin());

commit;

notify pgrst, 'reload schema';
