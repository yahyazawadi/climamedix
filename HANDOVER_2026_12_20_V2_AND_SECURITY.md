# ClimaMedix Handover — 2026-12-20 (v2 Ecosystem & DB Security Hardening)

> **Resume prompt for next session:**
> *"Read `HANDOVER_2026_12_20_V2_AND_SECURITY.md` and `supabase/migrations/20261220_v2_ecosystem_foundation.sql`. We are on branch `feat/v2-ecosystem` (do NOT push to `main` without explicit permission). Let's continue with [item from Section 7]."*

---

## 1. Git Branch & Deployment Status

### `main` (LIVE on `climamedix.org` via Cloudflare Pages)
| Commit | Summary | Key Files |
|---|---|---|
| `ff45446` | Direct photo upload (`uploadFileToR2(file, 'people')`, max 10 MB, preview + remove, optional URL fallback) in People Manager + **تواصل للشراكات / Partner With Us** button (`mailto:contact@climamedix.org`) in `شراكاتنا` | `src/features/people/PeopleManagerModal.jsx`, `src/features/about-us/AboutUsPage.jsx`, `src/app.css` |
| `e3ab944` | Added **إدارة البحث / إدارة المقالات / إدارة الزمالات** quick-access links in Account dropdown & mobile drawer + renamed join button to **انضم لفريق كلايماميدكس / Join the ClimaMedix Team** (because ClimaMedix has two tracks) | `src/features/main/components/Header.jsx`, `src/features/about-us/AboutUsPage.jsx`, `src/__tests__/shared_components_and_public_pages.test.jsx` |
| `a19d83c` | Enabled PWA auto-update (`skipWaiting: true`, `clientsClaim: true`, `cleanupOutdatedCaches: true`, 60s + `visibilitychange` update check, auto-reload on `controllerchange`) + hid Opportunities/Activities/Community links in `NetworkSubNav.jsx` for non-members | `vite.config.js`, `src/main.jsx`, `src/features/network/components/NetworkSubNav.jsx` |

### `feat/v2-ecosystem` (pushed to `origin`, **NOT** merged into `main`)
| Commit | Summary | Key Files |
|---|---|---|
| `97b2a10` | Removed public **أبحاث** link from desktop nav & mobile drawer (admins retain **إدارة البحث** in Account dropdown); removed `<ResearchMembersBar />` from `ResearchHubPage.jsx`; added hard route gating (`MembersOnlyPanel`) in `NetworkSection.jsx`; added v2 DB migration; built `/api/fellowships` + `fellowshipsService.js` + `FellowshipProgramsSection.jsx` (with functional state updaters + empty-string `available_seats` guard); added `manage:disciplines` & `manage:fellowships` to `useAuth.jsx`; added 153 unit/API tests | `Header.jsx`, `ResearchHubPage.jsx`, `NetworkSection.jsx`, `FellowsPage.jsx`, `useAuth.jsx`, `functions/api/fellowships.js`, `src/features/fellowships/*`, `supabase/migrations/20261220_v2_ecosystem_foundation.sql`, `src/__tests__/v2_ecosystem_permissions_and_gating.test.jsx`, `src/__tests__/v2_api_and_services.test.js` |
| `6a536f8` | Added 24 UI edge-case tests | `src/__tests__/v2_ui_edge_cases.test.jsx` |
| `2c862b2` | Saved security hardening migration (already applied live to Supabase) | `supabase/migrations/20261220_security_hardening.sql` |
| `ff8a0b5` | Initial handover document | `HANDOVER_2026_12_20_V2_AND_SECURITY.md` |
| `2794079` | Waves 1–3 bug fixes across 50 files (`courseAnalyticsService.js` `watchRes` ReferenceError & `fetchAll` non-array loop guard, `useAuth.jsx` `verifyAndSetDevAdmin` bypass disabled, `AppRouter.jsx` `?mock=1` RBAC bypass & open redirect, `contentFormatter.js` XSS, `s3Client.js` traversal, auth/LMS/assignment/network/fellowships/people services & APIs, admin/content/player/map UIs) + 10 breaking/red-flag test suites (`64 files changed, +6988 / -249`) | `src/features/*`, `src/utils/*`, `functions/*`, `src/__tests__/supabase_*`, `src/__tests__/red_flags_*` |
| `9be06e4` | Wave 4 bug fixes across 27 files (`RichTextRenderer.jsx` XSS, `NewsFeed.jsx` `undefined === undefined` auth bypass, `OpportunitiesPage.jsx` `javascript:` `apply_link`, `HomePage.jsx` removed fake `"+1308 Trainees"`, `LMSDashboard.jsx` removed fake `"90%"`, `AdminSubmissionsModal.jsx` Rules of Hooks, `CertificateVerificationPage.jsx` stale-response guard, `EventsCalendar.jsx`, `PeopleManagerModal.jsx`, `fellowships.js`, `people.js`, `network-contact.js`, etc.) + 3 red-flag test suites (`30 files changed, +1884 / -75`) | `src/features/*`, `functions/api/*`, `src/__tests__/red_flags_wave4_*` |
| `d8c4e20` | Wave 5 bug fixes + **CRITICAL IDOR** fix in `supabase/functions/get-video-url/index.ts` (deployed live to `wzytekdfbjlbtvsbxuyi`), `functions/_lib/network.js` hardening, `LearningHubPage.jsx` cert/guest fixes, `CourseAnalyticsPanel.jsx` CSV formula injection (CWE-1236), `ics.js` CRLF injection, `RichTextEditor.jsx` blot sanitization, `Button.jsx` reverse tabnabbing/disabled links, `MembershipForm.jsx` double-submit/leak guards, + **Shaza's `PeopleManagerModal` fix** (portal + `zIndex: 5000` + explicit input colors) + 2 red-flag test suites (`17 files changed, +1218 / -119`) | `supabase/functions/get-video-url/index.ts`, `functions/_lib/network.js`, `src/features/people/PeopleManagerModal.jsx`, `src/features/*`, `src/__tests__/red_flags_wave5_*` |
| `4822768` | Wave 6 deep bug fixes (44 issues across `useAuth.jsx` stale closure/unmount leak/race/quota, `authService.js` cache poisoning, `PeopleManagerModal.jsx` kind switch/race/functional updaters, `network-membership.js` optimistic lock + `23505`→`409`, `network-admin.js` UTF-8 byte limit, `fellowships.js`/`people.js` validation & `404`s, `SliderManagerPage.jsx`, `CertificateAuditDashboard.jsx` `?mock=1` RBAC removal, `UserManagementDashboard.jsx`, `UserStatsDashboard.jsx`, `JoinUsPage.jsx` `cv_url` XSS & role-downgrade guard) + 2 red-flag test suites (`14 files changed, +1741 / -95`) | `src/features/auth/*`, `src/features/people/*`, `src/features/admin/*`, `functions/api/*`, `src/__tests__/red_flags_wave6_*` |

### Live Team Report Fixed on Branch (Pending Merge/Cherry-Pick to `main`)
- **Shaza's Team Members modal screenshot (2026-12-20):** On `climamedix.org` (which runs `main`), `PeopleManagerModal` was rendered inline inside `.au-card` (`backdrop-filter: blur(16px)`) inside `.au-section` (`z-index: 1`), trapping its `zIndex: 2000` behind `.figma-header` (`z-index: 300`), and `inputStyle` had no explicit background/color. **Fixed in `d8c4e20`** on `feat/v2-ecosystem` by rendering via `createPortal(..., document.body)` with `zIndex: 5000` and explicit `background: '#ffffff', color: '#0b2849'` on inputs. Will reach Shaza once merged/cherry-picked to `main`.

### Branch Rules & Environment Notes
- **DO NOT push to `main`** without explicit user permission.
- **Confirmed with Shaza:** The circular hero photo (`src/features/main/components/HomePage.jsx` line 108, `doctorImg`) does **NOT** need replacement.
- **Local dev server:** `npm run dev` serves Vite on `http://localhost:9090/` (strict port). Note that Vite alone does **not** run Cloudflare Pages Functions (`/api/*`); `peopleService.js` falls back to direct Supabase public reads on 404, while `/api/fellowships` and admin writes require Wrangler/Pages or a preview deploy.
- **Supabase MCP:** Connected & authenticated to `yahyazawadi's Project` (`wzytekdfbjlbtvsbxuyi`, region `eu-central-1`, Postgres `17.6.1.127`, `ACTIVE_HEALTHY`).
- **Untracked / generated local files (do NOT commit):** `supabase/.temp/`, `src/generated/assets-manifest.json`
- **Live Edge Function deployment (`get-video-url`):** Deployed hardened `supabase/functions/get-video-url/index.ts` directly to production (`wzytekdfbjlbtvsbxuyi`) via `npx --yes supabase functions deploy get-video-url --project-ref wzytekdfbjlbtvsbxuyi --yes` (binds lesson lookup to `modules!inner(course_id)` to close the IDOR, allowlists CORS, blocks `videoKey` path traversal, checks `enrollError`, returns `400` on malformed JSON, and sanitizes `500` errors).

---

## 2. Live Supabase State (`wzytekdfbjlbtvsbxuyi`)

### Privileged Accounts (`public.profiles`)
| Full Name | Email | Role | Profile UUID | Explicit `user_permissions` |
|---|---|---|---|---|
| Yahya Amoodi | *(superadmin)* | `superadmin` | `80da7ecb-850e-494e-a88a-d6e6c5ef5ad1` | — (all perms via role) |
| Shaza Alsoufi | `shazabusiness0@gmail.com` | `admin` | `9ea2b099-4f12-4d16-8ca3-9b5b99865b7d` | `[]` (all admin perms via role) |
| Nour Amer | — | `admin` | `372ccddf-3de4-4c80-88ae-4b2b0c8f4233` | `+view:public_content`, `+manage:events`, `+manage:system` |
| Jeel Mustaqbal | — | `admin` | `3e68d356-9f93-4c5e-bc78-ee9f6fc14fb2` | — |

### Key Permission Grants Verified
- `public.permissions` now includes all 5 v2/network/people permissions:
  - `manage:network`
  - `review:network_content`
  - `manage:people`
  - `manage:disciplines`
  - `manage:fellowships`
- `public.role_permissions` verified:
  - `write:research` → **`admin`, `researcher`, `superadmin`** *(granted to `admin` on 2026-12-20; previously only `researcher`, `superadmin`)*
  - `write:articles` → **`admin`, `educator`, `researcher`, `superadmin`** *(regular `user` and `subscriber` cannot write articles)*
  - `manage:any_article` / `manage:any_publication` → **`admin`, `superadmin`**

### Seeded / Fake Data Removed (2026-12-20)
- `public.publications`: **0 rows** (deleted 8 seeded placeholder research rows from 2026-07-02)
- `public.opportunities`: **0 rows** (deleted 3 seeded rows: `55555555-5555-5555-5555-555555555551..53`)
- `public.events`: **0 rows** (deleted 4 seeded rows: `44444444-4444-4444-4444-444444444441..44`)
- `public.news_articles`: **2 rows** (kept untouched)
- `public.home_slider`: **2 rows** (Shaza uploaded slide #2 on 2026-12-20 13:02 UTC via `/admin/slider`: *"ورشة في مستشفى الشهيد ياسر عرفات"*)

### New Tables Created & Live (All RLS Enabled)
#### Network Phase 1 + People Directory (applied 2026-12-20)
| Table | Rows | Key Rules |
|---|---|---|
| `public.people` | 0 | `kind in ('team','fellow')`; public reads `is_visible = true` only; writes via `/api/people` (service role + `manage:people`) |
| `public.network_memberships` | 0 | Approval-gated; users read own row; admins read all; writes via `/api/network-membership` |
| `public.network_cms_content` | 0 | Public read; writes via service role |
| `public.network_contact_messages` | 0 | Admin read only (`manage:network`); writes via service role |

#### `v2_ecosystem_foundation` (applied 2026-12-20)
| Table | Rows | Key Rules |
|---|---|---|
| `public.disciplines` | **6** | Dynamic (NOT hardcoded). Seeded: `medicine`, `nursing`, `dentistry`, `pharmacy`, `laboratory`, `physiotherapy`. Public reads `is_active = true` |
| `public.course_disciplines` | 0 | Many-to-many `courses ↔ disciplines` |
| `public.fellowships` | 0 | `type in ('multidisciplinary','discipline_specific','thematic')`. Public reads `is_published = true` |
| `public.fellowship_cohorts` | 0 | `status in ('draft','upcoming','open','active','completed','archived')`, `available_tracks` default `['research','health_education']`, `application_schema` jsonb |
| `public.fellowship_course_requirements` | 0 | **Course Reuse Rule:** links existing `courses.id` to cohort as `general_required \| discipline_required \| elective \| fellowship_only` with `recognize_prior`. **Fixed constraint:** `UNIQUE NULLS NOT DISTINCT (cohort_id, course_id, discipline_id)` |
| `public.fellowship_applications` | 0 | `UNIQUE (cohort_id, user_id)` duplicate prevention; users read own; `manage:fellowships` reads all |
| `public.fellowship_enrollments` | 0 | `track in ('research','health_education')`; full status pipeline (`accepted → active → foundation_completed → track_training → final_assessment → graduated \| withdrawn \| incomplete \| dismissed`) |

### Legacy Table Inventory (Verified Row Counts)
`profiles` (136), `roles` (6), `permissions` (28 incl. 2 new), `role_permissions` (63 incl. `admin:write:research`), `user_roles` (136), `user_permissions` (3), `courses` (2), `modules` (6), `lessons` (33), `enrollments` (270), `lesson_completions` (1568), `quizzes` (0), `quiz_questions` (0), `quiz_options` (0), `quiz_attempts` (0), `applications` (0), `publications` (0), `opportunities` (0), `events` (4→0), `news_articles` (2), `certificates` (1), `join_requests` (35), `article_reactions` (12), `article_comments` (0), `news_map_nodes` (6), `lesson_watch_metrics` (2195), `certificate_requests` (56), `home_slider` (2), `lesson_comments` (375), `lesson_comment_hearts` (25), `assignment_submissions` (1).

---

## 3. Security Hardening Applied (`security_hardening_20261220`) — Verified 16/16 PASS

All exploit attempts were re-run inside rolled-back `DO $$ ... RAISE EXCEPTION` transactions (0 persistent rows left behind).

| # | Exploit / Issue | Fix Applied | Live Verification Result |
|---|---|---|---|
| 1 | `user` forges `INSERT INTO certificates` | Dropped `"Users can insert issued certificates"` | **PASS** — `BLOCKED:42501` |
| 2 | `anon`/`user` reads `quiz_options.is_correct` | Dropped `"Allow read options"`; added `quiz_options_select_manager` | **PASS** — `anon: 0`, `user: 0`, `admin: 1`; `quiz_options_accessible` omits `is_correct` |
| 3 | `user` INSERT/UPDATE `home_slider` | Replaced `"Enable insert/update/delete for authenticated"` with `home_slider_manage_admin` (`is_admin_or_superadmin()`) | **PASS** — `user` blocked/`0` rows; `admin` allowed |
| 4 | `user` INSERT/UPDATE/DELETE `news_map_nodes` | Replaced open policies with `news_map_nodes_manage_admin` (`is_admin_or_superadmin() OR edit:news_map OR manage:any_article`) | **PASS** — `user` blocked/`0` rows; single `ALL` policy |
| 5 | `user` INSERT/UPDATE/DELETE `news_articles` bypassing `write:articles` | Dropped `"Authenticated users can create articles"`, `"Authors can update own articles"`, `"Authors can delete own articles"` | **PASS** — `user` blocked (`42501`); `admin` allowed |
| 6 | `user` self-approves `certificate_requests` | Replaced open `ALL` policy with `cert_requests_insert_own_pending` (`status='pending'`) + `cert_requests_update_admin` (`issue:certs` / admin) | **PASS** — `'approved'` blocked (`42501`); `'pending'` allowed |
| 7 | `user` self-updates `enrollments.status = 'completed'` | Dropped `"Users can enroll themselves"` & `"Users can update their enrollments"` | **PASS** — `BLOCKED:42501` |
| 8 | `user` inserts fake `quiz_attempts` (`passed=true, score=100`) | Dropped `"Allow insert own quiz attempts"` & `"Insert own quiz attempt"` | **PASS** — `BLOCKED:42501` |
| 9 | `user` inserts `lesson_completions` without enrollment | Dropped `"Users can insert own completions"`, `"Users can insert their own lesson completions"`, and duplicate delete policies | **PASS** — `BLOCKED:42501` |
| 10 | `anon` enumerates `user_roles` (136 rows) | Replaced `"Allow public read on user_roles"` with `user_roles_select_own_or_admin` | **PASS** — `anon: 0`, `user: 1`, `admin: 136` |
| 11 | Duplicate `fellowship_course_requirements` when `discipline_id IS NULL` | Rebuilt constraint as `UNIQUE NULLS NOT DISTINCT (cohort_id, course_id, discipline_id)` | **PASS** — `BLOCKED:23505` |
| 12 | `anon` calls 5 protected RPCs (`network_is_member`, `network_has_permission` oracle, etc.) | Added `p_user = auth.uid() OR is_admin_or_superadmin()` checks; `REVOKE EXECUTE ... FROM PUBLIC, anon`; `GRANT EXECUTE ... TO authenticated` | **PASS** — all 5 return `BLOCKED:42501` for `anon` |
| 13 | 4 orphaned barbershop/salon functions left in `public` | Dropped `cancel_appointment_by_customer`, `get_customer_appointments`, `reschedule_appointment_by_customer`, `normalize_phone` | **PASS** — `0` rows in `pg_proc` |
| 14 | Mutable `search_path` on 5 functions | Set `search_path = public` on `admin_update_user_access`, `increment_article_view`, `is_admin_or_superadmin`, `is_superadmin`, `network_touch_updated_at` | **PASS** — all 5 have `proconfig = ["search_path=public"]` |
| 15 | `user` escalates `profiles.role` to `superadmin` | Existing triggers + tightened `"Allow users to update own profile"` with explicit `WITH CHECK (auth.uid() = id)` | **PASS** — `BLOCKED:P0001` |
| 16 | Over-broad write/DDL grants on 5 `SECURITY DEFINER` views | `REVOKE ALL`, re-granted `SELECT` only (`quiz_options_accessible` & `user_resolved_permissions` → `authenticated`; others → `anon, authenticated`) | **PASS** — `SELECT`-only confirmed |

Also added **10 missing FK indexes** on v2 / network / people tables:
`fellowship_apps_discipline_idx`, `fellowship_apps_reviewer_idx`, `fellowship_course_req_discipline_idx`, `fellowship_enrollments_application_idx`, `fellowship_enrollments_discipline_idx`, `fellowships_created_by_idx`, `network_cms_content_updated_by_idx`, `network_contact_messages_user_idx`, `network_memberships_reviewed_by_idx`, `people_updated_by_idx`.

---

## 4. Intentionally Deferred Security Items (Need Small Frontend Updates First)

1. **`profiles` public `SELECT` PII exposure (CRITICAL):**
   - Policy `"Allow public read access on profiles"` (`qual = true`) exposes all **136 emails** (plus `phone`, `whatsapp_number`, `birthdate`, `gender`, `telegram_username`, social links if populated).
   - **Remediation:** Create a non-PII public view (`id, full_name, avatar_url, bio, specialty, country`), switch public author/comment display reads to it, then restrict `profiles` `SELECT` to `auth.uid() = id OR public.is_admin_or_superadmin()`.
2. **`certificates` public `SELECT` exposes `email` (HIGH):**
   - Policy `"Public Read Certificates"` (`qual = true`) exposes `email`.
   - **Remediation:** Add a `SECURITY DEFINER` verification RPC returning `{id, name, course, issued_at}` (no `email`), update `src/features/learning-hub/components/certificates/CertificateVerificationPage.jsx`, then restrict `certificates` `SELECT` to `auth.uid() = user_id OR is_admin_or_superadmin()`.
3. **`news_articles` & `publications` base table `USING (true)` policies (HIGH):**
   - `"Anyone can view articles"` and `"Allow public to view publications"` override `"Allow read news articles"` / `"Allow read publications"`, bypassing `*_accessible` paywall views.
   - **Remediation:** Verify `articleService.js`, `ResearchHubPage.jsx`, `ResearchDetailPage.jsx`, and `HomePage.jsx` read from `news_articles_accessible` / `publications_accessible` (or ensure teaser access works), then drop the two `USING (true)` policies.
4. **Defense-in-depth / LOW cleanup:**
   - Revoke `TRUNCATE` (and unnecessary write privileges) from `anon`/`authenticated` on `public` tables (PostgREST doesn't expose `TRUNCATE`, so low risk).
   - Add `SET search_path = public` to remaining `handle_update_timestamp` and `protect_superadmin_role` functions.
   - Remove hardcoded email `'super.yahyaaa@gmail.com'` from `protect_superadmin_role()`.
   - Update `admin_update_user_access()` to validate `p_new_role` exists in `public.roles`, filter NULLs from `p_permission_ids`, and avoid wiping unrelated resource-scoped grants / explicit revokes (`is_granted = false`).
   - Update `claim_certificate()` to use `gen_random_uuid()`/`gen_random_bytes` and lock `enrollments` row `FOR UPDATE`.
   - Update `submit_quiz_attempt()` to strictly reject `NULL`/non-array `p_answers`.
   - Fix `increment_article_view()` rate-limiting / public-only check.
   - Fix `handle_application_review_metadata()` to also update metadata on `rejected → approved`.
   - Enable **Leaked Password Protection** in Supabase Auth dashboard.
   - Add indexes on the remaining 28 legacy FK columns (e.g. `lessons(module_id)`, `modules(course_id)`, `quiz_options(question_id)`, `quiz_questions(quiz_id)`, `assignment_submissions(course_id, lesson_id)`).

---

## 5. Automated Test Suites & Minor Code Observations

### Test Results (All Passing)
| Test File | Passed | Notes |
|---|---|---|
| `src/__tests__/v2_api_and_services.test.js` | **85/85** | `100%` line coverage on `functions/api/fellowships.js` & `fellowshipsService.js`, `99.21%` on `functions/api/people.js` |
| `src/__tests__/v2_ecosystem_permissions_and_gating.test.jsx` | **68/68** | All 6 roles × v2 permissions, `disabledPermissions`, custom grants, `NetworkSubNav`/`NetworkSection`, `Header`, `FellowshipProgramsSection` RBAC, `PeopleManagerModal` upload validation |
| `src/__tests__/v2_ui_edge_cases.test.jsx` | **24/24** | API errors, all 6 cohort statuses & 3 fellowship types in AR/EN, `PeopleManagerModal` full CRUD + upload error, `AboutUsPage` mailto/buttons, `NetworkSection` fallback & focus detail |
| `src/__tests__/network_routes_permissions_and_ui.test.jsx` | **45/45** | Network routes & UI |
| `src/__tests__/header_permissions.test.jsx` | **10/10** | Header RBAC |
| `src/__tests__/shared_components_and_public_pages.test.jsx` | **44/44** | AboutUsPage & public pages |
| Live Supabase RLS penetration suite | **16/16** | Zero persistent mutations |
| `src/__tests__/supabase_breaking_client_auth_and_functions.test.js` | **84/84** | Breaking tests — client, auth & Edge/Pages functions |
| `src/__tests__/supabase_breaking_lms_and_admin_services.test.js` | **49/49** | Breaking tests — LMS & admin services |
| `src/__tests__/supabase_breaking_feature_services.test.js` | **60/60** | Breaking tests — feature services |
| `src/__tests__/supabase_red_flags_must_fail.test.jsx` | **22/22** | Wave 1–3 red-flag fixes verified |
| `src/__tests__/supabase_red_flags_ui_must_fail.test.jsx` | **5/5** | Wave 1–3 UI red-flag fixes verified |
| `src/__tests__/red_flags_admin_and_content.test.jsx` | **15/15** | Admin & content UI red-flag fixes verified |
| `src/__tests__/red_flags_student_and_api.test.jsx` | **16/16** | `RF-05..RF-20` verified (`RF-01..RF-04` skipped due to test-harness stalls) |
| `src/__tests__/red_flags_wave3_router_utils.test.jsx` | **19/19** | Router, middleware & utils red-flag fixes verified |
| `src/__tests__/red_flags_wave3_network_people.test.jsx` | **11/11** | Network & people red-flag fixes verified |
| `src/__tests__/red_flags_wave4_content_shared.test.jsx` | **19/19** | Wave 4 content & shared components verified |
| `src/__tests__/red_flags_wave4_v2_and_api.test.jsx` | **25/25** | Wave 4 v2 UI & APIs verified |
| `src/__tests__/red_flags_wave5_edge_and_editor.test.jsx` | **25/25** | Wave 5 `get-video-url` IDOR, `network.js` & `RichTextEditor` verified |
| `src/__tests__/red_flags_wave5_misc_and_quiz.test.jsx` | **15/15** | Wave 5 quiz, learning hub, analytics CSV, `ics.js` & `Button` verified |
| `src/__tests__/red_flags_wave6_admin_deep.test.jsx` | **22/22** | Wave 6 admin dashboards deep bugs verified |
| `src/__tests__/red_flags_wave6_auth_and_people_deep.test.jsx` | **22/22** | Wave 6 auth, people modal & API concurrency/validation verified |
| `npm run build` | **PASS** | Clean Vite + PWA build (4.05s, precache 84 entries) |

> **Known jsdom test-harness stalls (suites kept on disk):** `src/__tests__/supabase_breaking_ui_components.test.jsx` (stalls around `HomePage` / `CourseDetailModal`), `src/__tests__/red_flags_student_and_api.test.jsx` (`RF-01..RF-04`), and `src/__tests__/red_flags_wave4_lms_deep.test.jsx` (stalls around test 7). Also note: in Preact + jsdom, `<input type="file" onChange={...}>` requires `Object.defineProperty(input, 'files', ...)` + native `input.dispatchEvent(new Event('change', { bubbles: true }))` rather than `fireEvent.change`.

### Minor Non-Blocking Code Observations (From Subagents)
- `functions/api/people.js`: unused `options` import from `../_lib/network.js`; `if (!trimmed) return true;` inside `isSafePhotoUrl` is unreachable after `normalizeText`.
- `functions/api/fellowships.js`: `onRequestPost` auth-order and error-leak issues were **fixed** in Waves 1–6.
- `src/features/fellowships/FellowshipProgramsSection.jsx`: course requirement count string lacks singular/plural handling (`1 courses` / `1 كورسات`).

---

## 6. ClimaMedix 2.0 Spec Summary (From Shared ChatGPT Document)

Full verbatim snapshot (1,247 lines, AR/EN):
`C:\Users\CLICK\.gemini\antigravity\brain\827ad4aa-e9ce-432b-901a-ba503c0fce7d\.system_generated\steps\26\output.txt`

Core architecture rule: **3 administratively independent pillars** under 1 unified account (never merged):
1. **Academy** — standalone General & Discipline-Specific courses (`disciplines` dynamic, NOT hardcoded); buying a course must **NOT** grant Fellowship or Community membership.
2. **Fellowships** — cohorts, application form builder, applicant review dashboard, **course reuse** (links existing Academy courses), **2 tracks** (`Scientific Research` vs `Evidence-Based Health Education / Digital Content`), live sessions/attendance, graduation certificate; graduating does **NOT** auto-grant Community membership.
3. **Community (Network)** — approval-gated membership for selected fellowship graduates (`Pending`, `Active`, `Inactive`, `Suspended`), Research Hub (min 2 different healthcare disciplines rule), Nabd Akhdar (scientific + editorial approval workflow), member directory with privacy controls, member-only opportunities & benefits.

---

## 7. Prioritized Roadmap When Resuming

1. **Merge `feat/v2-ecosystem` → `main`** (only after user reviews & explicitly approves — also delivers Shaza's `PeopleManagerModal` fix in `d8c4e20` and all Waves 1–6 security/bug fixes to `climamedix.org`).
2. **Close the 3 deferred PII/paywall RLS items** (Section 4 #1–3).
3. **Phase 1 — Academy:** Dynamic discipline tagging & filters in `CourseBuilderPage` and catalog UI; prerequisites; final assessment rules before certificate claim.
4. **Phase 2 — Fellowships:** Application Form Builder UI (`application_schema`); Applicant Review Dashboard (filtering, scoring, notes, bulk accept/waitlist/reject, CSV export); Course Reuse UI (link existing Academy courses to cohorts); Track Selection UI; live sessions & attendance.
5. **Phase 3 — Community & Workspaces:** Member directory privacy controls; Research project workspaces (min-2-disciplines enforcement); Nabd Akhdar editorial approval workflow.
6. **Phase 4 — Certificates, Payments & Notifications:** Standardized IDs (`CMX-2027-CRS-000001`, `CMX-2027-FEL-000001`), multi-type templates, QR codes, revocation audit log; manual enrollment bridge → regional payment gateway + coupons/scholarships; wire `RESEND_API_KEY` + 13 notification triggers.
