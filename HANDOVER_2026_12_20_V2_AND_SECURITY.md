# ClimaMedix Handover — 2026-12-20 (v2 Ecosystem & DB Security Hardening)

## 1. Git Branch Status
- **`main` (LIVE on `climamedix.org`):**
  - `ff45446` — Added direct photo upload (`uploadFileToR2(file, 'people')`) to `PeopleManagerModal.jsx` + added **تواصل للشراكات / Partner With Us** button to `AboutUsPage.jsx`.
  - `e3ab944` — Added **إدارة البحث / إدارة المقالات / إدارة الزمالات** quick-access links to Account dropdown & mobile drawer (`Header.jsx`) + renamed join button to **انضم لفريق كلايماميدكس / Join the ClimaMedix Team**.
  - `a19d83c` — Enabled PWA auto-update (`skipWaiting`, `clientsClaim`, `cleanupOutdatedCaches`, 60s + focus update check, auto-reload on `controllerchange`) + hid Opportunities/Activities/Community links in `NetworkSubNav.jsx` for non-members.
- **`feat/v2-ecosystem` (pushed to `origin`, NOT merged into `main`):**
  - `97b2a10` — Removed public **أبحاث** link from `Header.jsx` (kept **إدارة البحث** in admin dropdown); removed `<ResearchMembersBar />` from `ResearchHubPage.jsx`; added hard route gating (`MembersOnlyPanel`) in `NetworkSection.jsx`; added `supabase/migrations/20261220_v2_ecosystem_foundation.sql`; built `functions/api/fellowships.js`, `src/features/fellowships/fellowshipsService.js`, `src/features/fellowships/FellowshipProgramsSection.jsx` (wired into `FellowsPage.jsx`); updated `useAuth.jsx` (`manage:disciplines`, `manage:fellowships`); added 153 tests (`v2_ecosystem_permissions_and_gating.test.jsx`, `v2_api_and_services.test.js`).
  - `6a536f8` — Added 24 UI edge-case tests (`v2_ui_edge_cases.test.jsx`).
  - `2c862b2` — Saved `supabase/migrations/20261220_security_hardening.sql` (16/16 verified live).

> **Note:** Home page circular hero photo (`HomePage.jsx` `doctorImg`) does **not** need replacement (confirmed by Shaza).

---

## 2. Live Supabase State (`wzytekdfbjlbtvsbxuyi`, Postgres 17)

### Applied Migrations / Schema Changes
1. **Network Phase 1 + People Directory:** `people`, `network_memberships`, `network_cms_content`, `network_contact_messages` (all RLS enabled) + permissions `manage:network`, `review:network_content`, `manage:people`.
2. **Research Permission Fix:** Granted `write:research` to `admin` in `public.role_permissions` (now `admin`, `researcher`, `superadmin`).
3. **Seeded Placeholder Data Deleted:**
   - `public.publications`: **0 rows** (deleted 8 fake research rows)
   - `public.opportunities`: **0 rows** (deleted 3 fake opportunity rows)
   - `public.events`: **0 rows** (deleted 4 fake event rows)
   - `public.news_articles`: **2 rows** (untouched)
4. **`v2_ecosystem_foundation` (LIVE):**
   - 7 new tables (all RLS enabled): `disciplines` (6 seeded: Medicine, Nursing, Dentistry, Pharmacy, Laboratory, Physiotherapy), `course_disciplines`, `fellowships`, `fellowship_cohorts`, `fellowship_course_requirements`, `fellowship_applications`, `fellowship_enrollments`.
   - 2 new permissions: `manage:disciplines`, `manage:fellowships`.
5. **`security_hardening_20261220` (LIVE — 16/16 verified blocked via rolled-back exploit tests):**
   - Blocked certificate forgery (`certificates` INSERT policy dropped).
   - Locked `quiz_options.is_correct` (`quiz_options_select_manager`).
   - Locked `home_slider` writes to `admin`/`superadmin`.
   - Locked `news_map_nodes` writes to `admin`/`superadmin`/`edit:news_map`/`manage:any_article`.
   - Removed unauthorized `news_articles` write bypasses.
   - Locked `certificate_requests` so users can only insert `status = 'pending'`; only `issue:certs`/`admin`/`superadmin` can update.
   - Dropped LMS bypass policies on `enrollments`, `lesson_completions`, `quiz_attempts`.
   - Locked `user_roles` enumeration (own row or `admin`/`superadmin`).
   - Fixed `fellowship_course_requirements` `UNIQUE NULLS NOT DISTINCT (cohort_id, course_id, discipline_id)`.
   - Tightened `profiles` UPDATE policy with explicit `WITH CHECK (auth.uid() = id)`.
   - Closed `network_is_member` / `network_has_permission` `anon` oracle + fixed `search_path = public` on 5 functions.
   - Revoked `PUBLIC`/`anon` `EXECUTE` on 5 protected RPCs.
   - Revoked write/DDL ACLs on all 5 `SECURITY DEFINER` views (now `SELECT`-only).
   - Dropped 4 orphaned barbershop/salon functions (`cancel_appointment_by_customer`, `get_customer_appointments`, `reschedule_appointment_by_customer`, `normalize_phone`).
   - Added 10 missing FK indexes on v2 / network / people tables.

---

## 3. Verified Test Coverage
- `src/__tests__/v2_api_and_services.test.js` — **85/85 passed** (`100%` line coverage on `fellowships.js` & `fellowshipsService.js`, `99.21%` on `people.js`)
- `src/__tests__/v2_ecosystem_permissions_and_gating.test.jsx` — **68/68 passed** (all 6 roles × v2 permissions, `NetworkSubNav`/`NetworkSection` gating, `Header` menu, `FellowshipProgramsSection` RBAC, `PeopleManagerModal` upload)
- `src/__tests__/v2_ui_edge_cases.test.jsx` — **24/24 passed**
- `src/__tests__/header_permissions.test.jsx` — **10/10 passed**
- `src/__tests__/network_routes_permissions_and_ui.test.jsx` — **45/45 passed**
- Live Supabase adversarial RLS & exploit verification — **16/16 PASS** (0 leftover rows)
- `npm run build` — **PASS**

---

## 4. Next Steps (When Resuming)

### Immediate (Priority 0)
1. **Merge `feat/v2-ecosystem` → `main`** (only after reviewing the open Chrome tabs and giving explicit approval).
2. **Close the 3 intentionally deferred DB security items** (require tiny frontend query updates first):
   - `profiles` `SELECT`: create a non-PII public view for display names/avatars, then restrict `profiles` `SELECT` to `auth.uid() = id OR is_admin_or_superadmin()` (currently exposes 136 emails).
   - `certificates` `SELECT`: add a `SECURITY DEFINER` verification RPC omitting `email`, update `CertificateVerificationPage.jsx`, then lock `certificates` `SELECT`.
   - `news_articles` & `publications` `SELECT`: drop `USING (true)` policies after confirming public views use `news_articles_accessible` / `publications_accessible`.
3. **Hardening follow-up (low):** revoke `TRUNCATE` from `anon`/`authenticated` on `public` tables; fix `admin_update_user_access()` role validation & NULL handling; add `search_path = public` to remaining `handle_update_timestamp`, `protect_superadmin_role`, `is_superadmin` (already done for `is_superadmin`).

### ClimaMedix 2.0 Spec Roadmap (From Shared ChatGPT Spec)
- **Phase 1 — Academy:** Dynamic discipline tagging & filtering in Course Builder and catalog UI; prerequisites; final assessment rules.
- **Phase 2 — Fellowships:** Application Form Builder UI; Applicant Review Dashboard (scoring/notes/CSV export); Course Reuse UI (link existing Academy courses to cohorts); Track Selection UI (Research vs Health Ed); live sessions & attendance.
- **Phase 3 — Community & Workspaces:** Member directory privacy controls; Research project workspaces (min-2-disciplines rule); Nabd Akhdar editorial approval workflow.
- **Phase 4 — Certificates, Payments & Notifications:** Multi-type certificate templates with standardized IDs (`CMX-2027-CRS-000001`) & QR codes + revocation audit log; manual enrollment bridge → payment gateway + coupons/scholarships; wire `RESEND_API_KEY` email notifications.

### Reference
- Full verbatim ChatGPT spec snapshot: `C:\Users\CLICK\.gemini\antigravity\brain\827ad4aa-e9ce-432b-901a-ba503c0fce7d\.system_generated\steps\26\output.txt`
- Local dev server command: `npm run dev` (runs on `http://localhost:9090/`)
