# ClimaMedix Handover — 2026-12-21 (Step 1 Done, Step 2 Tested & Hardened, Ready for Merge → `main`)

> **Resume prompt for next session:**
> *"Read `HANDOVER_2026_12_21_STEP1_2_AND_SPEC.md`. ALL 10 STEPS of ClimaMedix 2.0 + extra Edge/API hardening + nav wiring + shared `PageBanner` refactor + `/admin/fellowships` redesign are merged & LIVE on `main` (`ea81852`) at `https://climamedix.org`, all Supabase migrations `20261221a`–`n` are live on `wzytekdfbjlbtvsbxuyi`, and R2 token rotation (`climamedix-pages-r2`, server-only `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`, deleted `VITE_R2_*`) is deployed."*

---

## 1. Git Branch & Commit Status

- **Current branch:** `feat/v2-ecosystem` (synced with `main` at **`ea81852`** — live on `https://climamedix.org`)
- **Supabase CLI:** `npx --yes supabase` **v3.7.0** — `SUPABASE_ACCESS_TOKEN` is saved permanently as a **Windows User env var** via `setx`. Load in PowerShell with:
  ```powershell
  $env:SUPABASE_ACCESS_TOKEN = [System.Environment]::GetEnvironmentVariable('SUPABASE_ACCESS_TOKEN', 'User')
  ```
- **Local dev server:** `npm run dev` serves `http://localhost:9090/` (strict port; does not run Cloudflare Pages `/api/*`).
- **Untracked / generated local files (do NOT commit):** `src/generated/assets-manifest.json`, `supabase/.temp/`.

### New Commits Added This Session (on top of `00badc1`)
| Commit | Summary | Key Files |
|---|---|---|
| `6f2bdac` | **Step 2:** Removed silent course auto-enroll (on load & card click) in `LearningHubPage.jsx`; switched `CertificateVerificationPage.jsx` to non-PII `verify_certificate` RPC; switched `HomePage`, `ResearchHubPage`, `ResearchDetailPage` to `publications_accessible`; switched `lmsService.js:fetchLessonComments` & `ArticleReaderPage.jsx` to `public_profiles` (omitting `role`); split deferred RLS migration into **Part A (additive)** & **Part B (locks)**; discarded whitespace-only formatter diffs (`NewsFeed.jsx`, `DynamicHomeSlider.jsx`, `OpportunitiesPage.jsx`) | `LearningHubPage.jsx`, `CertificateVerificationPage.jsx`, `lmsService.js`, `HomePage.jsx`, `ArticleReaderPage.jsx`, `ResearchHubPage.jsx`, `ResearchDetailPage.jsx`, `certificates_audit_and_verification.test.jsx`, `20261221a_*`, `20261221b_*` |
| `e783922` | **Try 1 & Try 2 Adversarial Fixes (11 real bugs fixed):** strict `row.status === 'approved' && Boolean(row.id)` allowlist + trim/reject blank `certId` in `CertificateVerificationPage.jsx`; `http:`/`https:` protocol check on `pdf_url` + `typeof url === 'string'` guard in `ResearchDetailPage.jsx` & `ResearchHubPage.jsx` + `loadError` alert in `ResearchDetailPage.jsx`; migrated `lmsService.js:postLessonComment` from raw `profiles`(+`role`) to `public_profiles` (no `role`) + `.filter(Boolean)` in `fetchLessonComments`; `Array.isArray(...)` guards + `enrollingRef` double-submit lock in `LearningHubPage.jsx`; wrapped `ArticleReaderPage.jsx` avatar fetch in its own `try/catch` + `.maybeSingle()`; added `pubsError` alert in `HomePage.jsx`. Added Try 1 & Try 2 test suites | `CertificateVerificationPage.jsx`, `ResearchDetailPage.jsx`, `ResearchHubPage.jsx`, `lmsService.js`, `LearningHubPage.jsx`, `ArticleReaderPage.jsx`, `HomePage.jsx`, `red_flags_step2_adversarial.test.jsx`, `red_flags_step2_try2.test.jsx` |
| `69cefad` | **Bug Hunter A & B Fixes:** Fixed live `verify_certificate()` (`cr.created_at` → **`cr.requested_at`**) & added missing `SELECT` policy on `certificate_requests` (`20261221c_*`); closed **stored XSS** in `POST /api/assignments` (`http:`/`https:` validation + length caps + safe `href` guards in `AdminSubmissionsModal.jsx` & `AssignmentWidget.jsx`); fixed `CourseDetailModal.jsx` (`!userId` guard, `.maybeSingle()`, `?mock=1`/`?mockClaim=1` gated to `import.meta.env.DEV`); fixed `useAuth.jsx` `signOut()` retry race (`currentUserIdRef = null; profileReqIdRef += 1`); tightened `functions/_lib/network.js` (`g.is_granted === true` + `DELETE` in CORS methods) | `20261221a_*`, `20261221c_*`, `functions/api/assignments.js`, `functions/_lib/network.js`, `AdminSubmissionsModal.jsx`, `AssignmentWidget.jsx`, `CourseDetailModal.jsx`, `useAuth.jsx` |
| `b06a2ac` | **Security Surface Audit Fixes (ALL FIXED ✅):** Moved R2 signing server-side (`POST /api/r2-upload-url` with JWT + folder RBAC + MIME/ext/size allowlists; `s3Client-*.js` shrank **210.6 kB → 2.4 kB**, zero client R2 keys, removed `esm.sh/aws4fetch` CDN import); replaced regex sanitizer in `contentFormatter.js` with `DOMPurify.sanitize()`; blocked `image/svg+xml` in `PeopleManagerModal.jsx`; added `Referrer-Policy`, `HSTS`, `CSP-Report-Only` to `public/_headers`; validated `DynamicHomeSlider.jsx` `link_url`; switched `RichTextRenderer.jsx` to `ALLOWED_TAGS` allowlist + filtered inline `style`; removed `window.open` catch fallbacks in `OpportunityCard`/`OpportunityDetailModal`; removed non-atomic fallback in `UserManagementDashboard.jsx`; cleaned `.env.example` | `functions/api/r2-upload-url.js`, `src/utils/s3Client.js`, `adminLmsService.js`, `.env.example`, `contentFormatter.js`, `public/_headers`, `DynamicHomeSlider.jsx`, `RichTextRenderer.jsx`, `OpportunityCard.jsx`, `OpportunityDetailModal.jsx`, `UserManagementDashboard.jsx`, `PeopleManagerModal.jsx` |
| `daa6ab1` | **Server-Side Quiz Grading:** Added `submitQuizAnswers(quizId, answers)` in `lmsService.js` calling live `public.submit_quiz_attempt` RPC; updated `QuizWidget.jsx` to grade via `onSubmitAnswers` (never trusts `opt.is_correct`); wired both in `CourseDetailModal.jsx` (`59/59` quiz/LMS tests pass, `npm run build` pass) | `lmsService.js`, `QuizWidget.jsx`, `CourseDetailModal.jsx` |
| `92e744e` | **5 HIGH Bug Fixes + 28 Regression Tests:** Fixed `ArticleEditorPage.jsx` AR/EN silent overwrite & Cancel route (`'news-blog'`→`'news'`), added null `canvas.toBlob` guards in `ArticleEditorPage.jsx` & `RichTextEditor.jsx`, guarded `quillRef.current?.getEditor?.()` after async uploads, and fixed `flushTelemetry` double-counting/stale race in `CustomVideoPlayer.jsx` & `CustomAudioPlayer.jsx` (pre-await snapshot/zero + `flushingRef` lock + `.maybeSingle()` + error restore). Added `regression_security_and_high_fixes.test.jsx` (`19/19`) & `regression_high_fixes.test.jsx` (`9/9`) | `ArticleEditorPage.jsx`, `CustomVideoPlayer.jsx`, `CustomAudioPlayer.jsx`, `RichTextEditor.jsx`, `regression_security_and_high_fixes.test.jsx`, `regression_high_fixes.test.jsx` |
| `8a4cdbb` | **Aligned 5 Drifted Test Suites (221/221 PASS):** `v2_api_and_services.test.js` (`85/85`), `red_flags_wave4_v2_and_api.test.jsx` (`25/25`), `v2_ecosystem_permissions_and_gating.test.jsx` (`68/68`), `v2_ui_edge_cases.test.jsx` (`24/24`), and `red_flags_wave3_router_utils.test.jsx` (`19/19`) — updated assertions for `401`/`server_error`, portal-rendered `PeopleManagerModal`, `publications_accessible`, `manage:fellowships`, blocked SVG, `window.confirm`, and server-signed `s3Client` | `src/__tests__/v2_api_and_services.test.js`, `red_flags_wave4_v2_and_api.test.jsx`, `v2_ecosystem_permissions_and_gating.test.jsx`, `v2_ui_edge_cases.test.jsx`, `red_flags_wave3_router_utils.test.jsx` |
| `4255ecc` | **Step 3 DB Hygiene & Merge → `main`:** Added `20261221d_step3_db_hygiene.sql` (revoked `EXECUTE` on 8 internal trigger RPCs, replaced hardcoded email in `protect_superadmin_role()` with RBAC check); fixed `1 course` plural; fast-forwarded `main` (`a19d83c..4255ecc`) & pushed | `20261221d_*`, `FellowshipProgramsSection.jsx`, `v2_ui_edge_cases.test.jsx` |
| `5864954` | **Step 4 — Academy Backend Foundation:** Added `20261221e_academy_metadata.sql` (9 defaulted cols on `courses`, `can_enroll_in_course` RPC, `enrollments_enforce_guards` trigger); added `functions/api/academy-enroll.js`; added `PATCH update_discipline` in `fellowships.js` (`manage:disciplines`); added `step4_academy_backend.test.js` (`18/18`) | `20261221e_*`, `academy-enroll.js`, `fellowships.js`, `step4_academy_backend.test.js` |
| `71edf98` | **Audit Round-1 Fixes (14/14 regression tests):** Closed R2 folder auth bypass (5 underscore folders) & switched to strict `MIME_ALLOWED_EXTENSIONS`; added `TG_OP = 'UPDATE'` guard (`20261221f_*`); fixed `QuizWidget` single-select & 85% pass display, `contentFormatter` `//` & double-escape, `CustomAudioPlayer` telemetry reset & `AudioContext` close, `ArticleEditorPage` cross-language load & paste, `FellowshipProgramsSection` AR pluralization & `loadReqIdRef`, `DynamicHomeSlider` `//` pushState, `RichTextRenderer` `rel="noopener noreferrer"` & `key`/`ref`, `CertificateVerificationPage` EN name, CRLF test, `wss://` CSP | `r2-upload-url.js`, `s3Client.js`, `20261221f_*`, `QuizWidget.jsx`, `contentFormatter.js`, `CustomAudioPlayer.jsx`, `ArticleEditorPage.jsx`, `FellowshipProgramsSection.jsx`, `DynamicHomeSlider.jsx`, `RichTextRenderer.jsx`, `CertificateVerificationPage.jsx`, `public/_headers`, `regression_audit_fixes.test.jsx` |
| `7fc2a81` | **Audit Round-2 Fixes:** Closed critical `can_enroll_in_course` `service_role` bypass (`20261221g_*`); locked R2 user folders to explicit allowlist (`avatars`, `cvs`, `network-cvs`, `assignments`, `uploads`, default-deny); fixed `ArticleEditorPage` paste suppression & RTL title error, `CustomAudioPlayer` state reset & `lastPlayStart` clear, `contentFormatter` marker collision & bold links, `QuizWidget` quiz swap reset, `fellowships.js` `update_discipline` coercion, `FellowshipProgramsSection` `100+` plural & unmount | `20261221g_*`, `r2-upload-url.js`, `fellowships.js`, `ArticleEditorPage.jsx`, `QuizWidget.jsx`, `contentFormatter.js`, `CustomAudioPlayer.jsx`, `FellowshipProgramsSection.jsx`, `regression_audit_fixes.test.jsx`, `step4_academy_backend.test.js` |
| `7abd873` | **Step 5 — Academy UI Vertical Slice + Step 4 Round-2 Auditor Fixes:** Applied `20261221h_*` (`user_permissions` direct check for `p_user_id` under `service_role`); added `academyCatalogService.js`, `enrollInCourseViaApi()`, `adminFetchCourseDisciplines`/`adminSetCourseDisciplines`, `LearningHubPage` filter bar + 3-pillar separation banner + metadata badges + guard error alerts, `CourseBuilderPage` metadata & discipline tags editor, `CourseDetailModal` `require_final_assessment` cert gate; fixed `CustomAudioPlayer` duration restore on same-`src` swap & `QuizWidget` prop sync | `20261221h_*`, `academyCatalogService.js`, `lmsService.js`, `adminLmsService.js`, `LearningHubPage.jsx`, `CourseDetailModal.jsx`, `CourseBuilderPage.jsx`, `CustomAudioPlayer.jsx`, `QuizWidget.jsx`, `step5_academy_ui.test.jsx` |
| `94e317c` | **Step 6 — Fellowships Route Split & Core API:** Split `/fellows` vs `/fellowships` & guarded `/admin/fellowships` in `AppRouter.jsx`; finished `PATCH update_cohort` (integer/`null` seats, tracks, `application_schema`, `completion_rules`), rejected float seats in `create_cohort`, single-auth `create_discipline`, mapped `23505`/`23503`/`22P02`; added `functions/api/fellowship-applications.js` (draft/submit/dedupe/withdraw/review/bulk/CSV formula-safe export); added `step6_fellowships_api.test.js` (`10/10`) | `AppRouter.jsx`, `fellowships.js`, `fellowship-applications.js`, `step6_fellowships_api.test.js`, `v2_api_and_services.test.js` |
| `efa8dc3` | **Step 5 & 6 Adversarial Audit Suites (77/77 PASS):** Added `step5_adversarial_audit.test.jsx` (`30/30`) and `step6_adversarial_audit.test.js` (`47/47`); zero prod files touched | `src/__tests__/step5_adversarial_audit.test.jsx`, `src/__tests__/step6_adversarial_audit.test.js` |
| `8aeba0d` | **Step 7 — Fellowships Core MVP UI + API Knee-Breaker Suite (32/32 PASS):** Built `/fellowships` (`FellowshipsPage`, `ApplicationFormModal`) & `/admin/fellowships` (`FellowshipAdminDashboard`, `ApplicationFormBuilder`, `ApplicantReviewPanel`), extended `fellowshipsService.js`, removed hardcoded cards from `FellowsPage.jsx`, wired `AppRouter.jsx`; added `step7_fellowships_ui.test.jsx` (`3/3`) & `knee_break_auth_admin_edge.test.js` (`32/32`) | `FellowshipsPage.jsx`, `ApplicationFormModal.jsx`, `ApplicationFormBuilder.jsx`, `ApplicantReviewPanel.jsx`, `FellowshipAdminDashboard.jsx`, `fellowshipsService.js`, `FellowsPage.jsx`, `AppRouter.jsx`, `step7_fellowships_ui.test.jsx`, `knee_break_auth_admin_edge.test.js` |

*(Previous handover with Waves 1–6 & `main` commits: [HANDOVER_2026_12_20_V2_AND_SECURITY.md](file:///c:/Users/CLICK/Desktop/climamedix-pwa/HANDOVER_2026_12_20_V2_AND_SECURITY.md).)*

---

## 2. Live Supabase State (`wzytekdfbjlbtvsbxuyi`)

### Migrations Applied Live This Session
1. **`supabase/migrations/20261221a_deferred_rls_part_a_additive.sql`** — **APPLIED LIVE ✅**
   - Created `public.public_profiles` view with **ONLY `["id", "full_name", "avatar_url"]`** (no `role`, no email/phone/PII), `security_invoker=false`.
   - Created `public.verify_certificate(p_cert_id text)` RPC (`SECURITY DEFINER`, `search_path = public`, executable by `anon` & `authenticated`, zero PII).
   - Verified `news_articles_accessible` & `publications_accessible` have `reloptions: null` (default `security_invoker=false`, safe for Part B policy drops).
2. **`supabase/migrations/20261221c_fix_cert_requests_and_verify_rpc.sql`** — **APPLIED LIVE ✅**
   - Fixed `public.verify_certificate()` column bug (`cr.created_at` → **`cr.requested_at`**). Verified live via `pg_get_functiondef`.
   - Added missing `SELECT` policy **`cert_requests_select_own_or_admin`** on `public.certificate_requests` (`auth.uid() = user_id OR has_permission(auth.uid(), 'issue:certs') OR is_admin_or_superadmin()`). Previously `certificate_requests` had RLS enabled with **NO `SELECT` policy**, hiding all 56 pending requests from admins and breaking student "My Certificates".
3. **`supabase/migrations/20261221b_deferred_rls_part_b_locks.sql`** — **APPLIED LIVE ✅**
   - Dropped `"Allow public read access on profiles"` (replaced with `profiles_select_own_or_admin`).
   - Dropped `"Public Read Certificates"` (replaced with `certificates_select_own_or_admin`).
   - Dropped `"Anyone can view articles"` on `news_articles` & `"Allow public to view publications"` on `publications`.
   - Set `search_path = public` on `handle_update_timestamp` & `protect_superadmin_role`.
   - Verified: **0 users** hold `view:join_requests` right now (note `JoinUsPage.jsx` coupling below).
4. **`supabase/migrations/20261221d_step3_db_hygiene.sql`** — **APPLIED LIVE ✅**
   - Revoked `EXECUTE` from `public`, `anon`, and `authenticated` on all 8 internal trigger functions (`check_profile_role_update`, `handle_application_approval`, `handle_application_review_metadata`, `handle_new_user`, `handle_update_timestamp`, `handle_update_user`, `protect_superadmin_role`, `sync_profile_role_to_rbac`).
   - Replaced hardcoded email in `public.protect_superadmin_role()` with RBAC check (`public.is_superadmin()` / `service_role` / `postgres`) and locked `search_path = public`.
5. **`supabase/migrations/20261221e_academy_metadata.sql`** — **APPLIED LIVE ✅**
   - Added 9 defaulted/optional columns on `public.courses` (`level`, `language`, `price_cents`, `currency`, `is_fellowship_only`, `prerequisite_course_ids`, `completion_rules`, `is_published`, `estimated_minutes`) + indexes.
   - Created `public.can_enroll_in_course(uuid, uuid)` RPC and `enrollments_enforce_guards` `BEFORE INSERT` trigger.
6. **`supabase/migrations/20261221f_protect_superadmin_tg_op.sql`** — **APPLIED LIVE ✅**
   - Guarded `protect_superadmin_role()` with `tg_op = 'UPDATE'` before reading `old.role`.
7. **`supabase/migrations/20261221g_fix_can_enroll_service_role.sql`** — **APPLIED LIVE ✅**
   - Removed `auth.role() = 'service_role'` bypass in `can_enroll_in_course` (evaluates privilege strictly against target `p_user_id`).
8. **`supabase/migrations/20261221h_fix_can_enroll_perm_check.sql`** — **APPLIED LIVE ✅**
   - Queries `public.user_permissions` directly for `p_user_id` instead of `network_has_permission` (which fails when `auth.uid()` is `NULL` under `service_role`).

---

## 3. Test & Build Verification

- **`npm run build`:** **PASS** (2.51s, 84 precached entries)
- **Step 2 + Security Test Suites:** **187/189 passed** (`red_flags_step2_adversarial.test.jsx` **38/38**, `certificates_audit_and_verification.test.jsx` **52/52**, `red_flags_wave5_edge_and_editor.test.jsx` **25/25**, `red_flags_wave6_auth_and_people_deep.test.jsx` **22/22**, `network_functions_security.test.js` **27/27**, `red_flags_step2_try2.test.jsx` **23/25** — 2 documented LOW defense-in-depth notes).
- **Try 2 verdict:** **NO CRITICAL / HIGH / MEDIUM bugs remain** in Step 2 code.
- **Previously drifted test suites (now ALL FIXED & GREEN in `8a4cdbb` ✅):**
  - `v2_api_and_services.test.js`: **85/85 PASS**
  - `red_flags_wave4_v2_and_api.test.jsx`: **25/25 PASS**
  - `v2_ecosystem_permissions_and_gating.test.jsx`: **68/68 PASS**
  - `v2_ui_edge_cases.test.jsx`: **24/24 PASS**
  - `red_flags_wave3_router_utils.test.jsx`: **19/19 PASS**
- **New regression suites (28/28 PASS in `92e744e` ✅):**
  - `regression_security_and_high_fixes.test.jsx`: **19/19 PASS**
  - `regression_high_fixes.test.jsx`: **9/9 PASS**

---

## 4. Deferred Non-Blocking Backlog (From Bug Hunters A & B)

- **Step 3 DB hygiene:** Revoke `EXECUTE` from `anon`/`authenticated` on internal trigger functions (`check_profile_role_update`, `handle_*`, `sync_profile_role_to_rbac`), remove hardcoded email in `protect_superadmin_role()`, enable **Leaked Password Protection** in Supabase Auth, wire `RESEND_API_KEY` in Cloudflare Pages, remove dead `lmsService.js:305,320` direct `certificates` inserts, fix `1 courses` plural in `FellowshipProgramsSection.jsx`.
- **LOW defense-in-depth (Try 2):** Reject protocol-relative `//evil.com/x.pdf` in `isSafeHttpUrl` (`ResearchDetailPage.jsx`, `ResearchHubPage.jsx`); optional `isSafeHttpUrl` on `HomePage.jsx` `pub.cover_image`.
- **API hardening (Bug Hunter A):**
  - `functions/api/assignments.js`: enrollment check, UUID validation, `upsert` race handling, chunked `.in('id', userIds)`.
  - `functions/api/admin-course-analytics.js`: add `onRequestOptions`, paginate `listUsers`, chunk `.in('id', userIds)`, check query errors.
  - `functions/api/network-contact.js`: IP-based rate limit layered over per-email limit.
  - `supabase/functions/get-video-url/index.ts`: strict `https://` regex for `.climamedix.pages.dev` & `decodeURIComponent` before `..` check.
  - `functions/api/fellowships.js`, `people.js`, `network-membership.js`: minor `401`/`400`/`409` status-code polish.
- **UI polish (Bug Hunter B):**
  - `PeopleManagerModal.jsx`: `fileInputRef` reset, `isSafePhotoUrl` on pasted preview, busy lock on toggle/delete, `Escape` handler.
  - `FellowshipProgramsSection.jsx`: show error alert for non-managers when `fetchFellowships` fails, `saving` lock on submit buttons.
  - `ProfilePage.jsx`: wait for `auth.loading` before redirect, refresh `userProfile` on save, reset avatar file input.
  - `JoinUsPage.jsx`: guard Approve button when `profilesErr` occurs.
  - `FellowsPage.jsx`: unmount `active` guard & reactive `isAr` error text.

### Security Surface Audit Findings (2026-12-21 — **ALL FIXED in `b06a2ac` & `daa6ab1` ✅**)
> **Required manual action on deploy:** Rotate R2 API token in Cloudflare Dashboard, set server-only `R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY` in Cloudflare Pages, and delete `VITE_R2_ACCESS_KEY_ID` & `VITE_R2_SECRET_ACCESS_KEY`.

### Whole-Codebase Bug Hunt (Remaining Areas — 2026-12-21)
- **HIGH (5 — ALL FIXED in `92e744e` ✅):**
  1. `ArticleEditorPage.jsx:200-202` — silent AR/EN content overwrite on create/edit (only writes active language column).
  2. `CustomVideoPlayer.jsx:103-138` & `CustomAudioPlayer.jsx:33-64` — `flushTelemetry` double-counting & stale race (snapshot/zero before `await` + `flushingRef` lock + `.maybeSingle()` + error restore).
  3. `ArticleEditorPage.jsx:398` — broken Cancel route (`'news-blog'` → `'news'`).
  4. `RichTextEditor.jsx:144,193,229,263` — null-deref `quillRef.current?.getEditor?.()` if unmounted during upload.
  5. `ArticleEditorPage.jsx:29-33` & `RichTextEditor.jsx:78-80` — rejects cleanly when `canvas.toBlob` returns `null`.
- **MEDIUM (10 — NOT YET FIXED):** `EventCard.jsx:8-9` (UTC off-by-one day), `EventsPage.jsx:84-86` (uncaught invalid date `RangeError`), `CustomVideoPlayer.jsx:1519-1524` (online Retry doesn't re-fetch signed URL), `CustomAudioPlayer.jsx:75-115` (`AudioContext` leak), `CustomVideoPlayer.jsx:492-531` (subtitle fetch race), `NewsMap.jsx` (unbounded retry/listener leaks), `RichTextEditor.jsx:153-279` (stale `useCallback(..., [])` closures), `NetworkAdminDashboard.jsx:61-71` (`useLoader` race), `UserStatsDashboard.jsx:73,113` ("Unknown" role filter bug), `CalendarSidebarWidget.jsx:33-38,52` (EN shows Arabic).
- **LOW (9):** `CustomVideoPlayer` drag listeners leak, `CourseAnalyticsPanel` `NaN` sort comparator, unrevoked Object URLs, uncleaned 2s redirect timeout, hardcoded AR in EN mode, `shortId.js:24` redundant prefix check, `EventCard` `registration_link` unwired, global Quill tooltip query, `t.loadError` undefined key.
- **Verified clean:** `subtitleParser.js`, `geoUtils.js`, `ics.js`, `NetworkAdminDashboard` route guard, `NetworkContact.jsx`, `NewsMap` popup HTML escaping.

### Adversarial Audits & Knee-Breaker Findings Logged (2026-12-21 — NOT YET FIXED)
- **Step 5 Audit (`step5_adversarial_audit.test.jsx`, 30/30 PASS):**
  - **HIGH (4):** `CourseDetailModal.jsx:222-234` (`require_final_assessment` fails open when 0 `is_quiz` lessons exist; trusts `completedSet` instead of passed `quiz_attempts`); `CourseBuilderPage.jsx:599-613` (`+ New Course` leaks previous `selectedDisciplineIds` & never loads `availableDisciplines`).
  - **MEDIUM (4):** `+ New Course` drops Step 5 fields from reset; `adminSetCourseDisciplines` errors silently swallowed & non-atomic delete-then-insert; `LearningHubPage.jsx:183` (`err.code || err.message` masks DB guard message on `code: 'P0001'`).
  - **LOW (4):** `fetchCourseDisciplinesMap` no dedupe; `price_cents` coerces negative/float to `0`; `enrollInCourseViaApi` unwired in `LearningHubPage`; single-course hero card omits metadata badges.
- **Step 6 Audit (`step6_adversarial_audit.test.js`, 47/47 PASS — 0 CRITICAL/HIGH):**
  - **MEDIUM (4):** `fellowships.js` unmapped `23505`/`23503`/`22P02` in `create_cohort`/`link_course`/`update_discipline`/`update_fellowship`/`DELETE`; `create_cohort` persists `available_tracks: []` when all invalid; `update_fellowship` rejects partial clear of `name_ar`; `fellowship-applications.js:174-184` missing `.eq('status', 'draft')` lock on draft→submitted upgrade.
- **API & Edge Knee-Breaker (`knee_break_auth_admin_edge.test.js`, 32/32 PASS):**
  - **CRITICAL (1):** `supabase/functions/get-video-url/index.ts:14-16` — `endsWith('.climamedix.pages.dev')` matches `http://evil.climamedix.pages.dev` & `https://attacker.com?.climamedix.pages.dev`.
  - **HIGH (7):** `get-video-url` URL-encoded path traversal (`%2e%2e%2f`); `assignments.js` missing enrollment check & non-UUID → `500`; `admin-course-analytics.js` unpaginated `listUsers` + unchecked DB errors; `network-contact.js` email-only rate limit (no IP); `JoinUsPage.jsx` raw `profiles` query & Approve enabled on `profilesErr`.
  - **MEDIUM (5):** `assignments.js` read-then-insert TOCTOU & `GET` swallows `PGRST116`; `admin-course-analytics.js` missing `OPTIONS`; `network-membership.js` resubmit `.single()` race; `people.js` `/\evil.com/x.png` backslash protocol-relative bypass.
- **In-flight:** Legacy UI Knee-Breaker subagent (`8eb78491...`) writing `src/__tests__/knee_break_media_events_map.test.jsx`.

---

## 5. ClimaMedix 2.0 ChatGPT Spec, UI Tree & Captured Mockups

- **Source URL:** `https://chatgpt.com/s/t_6b2014b240c881918e2d3107d6c78a20`
- **Full verbatim text snapshot (1,247 lines, AR/EN):**
  `C:\Users\CLICK\.gemini\antigravity\brain\827ad4aa-e9ce-432b-901a-ba503c0fce7d\.system_generated\steps\26\output.txt`
- **Fresh accessibility snapshot (from visual capture session):**
  `C:\Users\CLICK\.gemini\antigravity\brain\3d8bb7eb-69d6-45f8-97e9-3133aefecf37\.system_generated\steps\11\output.txt`
- **Full browser recording of the ChatGPT page:**
  `C:\Users\CLICK\.gemini\antigravity\brain\3d8bb7eb-69d6-45f8-97e9-3133aefecf37\recording.mp4`
- **Session artifacts (this conversation `76bc7a57-0136-4e18-8d10-563292f70f7f`):**
  - **Final 10-step plan:** `C:\Users\CLICK\.gemini\antigravity\brain\76bc7a57-0136-4e18-8d10-563292f70f7f\climamedix_v2_plan.md`
  - **Complete UI Tree & Behavior Map (AR/EN, role matrix, 3 Mermaid flowcharts):** `C:\Users\CLICK\.gemini\antigravity\brain\76bc7a57-0136-4e18-8d10-563292f70f7f\climamedix_v2_ui_tree.md`
  - **Index of all 26 captured HTML/SVG visual mockup sections (32 PNGs):** `C:\Users\CLICK\.gemini\antigravity\brain\76bc7a57-0136-4e18-8d10-563292f70f7f\climamedix_v2_mockups.md`

### Key Mockup PNG Quick Links (Sections 1–26)
- **§1 Platform Architecture card:** `3d8bb7eb-...\steps\41\media_0.png`
- **§2 Homepage wireframe:** `3d8bb7eb-...\steps\47\media_0.png`, `steps\53\media_0.png`
- **§3.2 Explore Courses / §3.5 Progress:** `steps\65\media_0.png`, `steps\77\media_0.png`
- **§4.3 Fellowships / §4.5 Course Reuse / §4.6 Tracks:** `steps\83\media_0.png`, `steps\101\media_0.png`, `steps\107\media_0.png`
- **§5.2 Community Dashboard:** `steps\119\media_0.png`
- **§6.2 Interdisciplinary Team / §6.3 Research Workspace:** `steps\236\media_0.png`, `steps\131\media_0.png`
- **§7.1 Nabd Akhdar 8-stage pipeline:** `steps\137\media_0.png`
- **§9.3 My Dashboard:** `steps\155\media_0.png`
- **§10.3 Certificate Verification:** `steps\161\media_0.png`
- **§12 Admin Dashboard (12 modules):** `steps\167\media_0.png`
- **§13.1 Impact Analytics chart:** `steps\173\media_0.png`
- **§16 Color Palette (`#167568`, `#164B40`, `#E1F0E8`, `#F7F8F7`, `#25352F`):** `steps\191\media_0.png`
- **§18 Checklist (0/25) & Roadmap Gantt:** `steps\197\media_0.png`, `steps\203\media_0.png`, `steps\250\media_0.png`

---

## 6. Final Agreed 10-Step ClimaMedix 2.0 Plan (2-Agent Debate Outcome)

**Core Architecture Rule:** **3 administratively independent pillars** under 1 unified account — buying a course **≠** Fellowship acceptance **≠** Community membership (and graduating a Fellowship does **NOT** auto-activate Community).

| # | Step | Status | Summary |
|---|---|---|---|
| **1** | Part A Additive DB Prep (`20261221a` + `20261221c`) | **DONE & LIVE ✅** | `public_profiles` (no `role`), `verify_certificate` RPC (`cr.requested_at`), `cert_requests_select_own_or_admin` |
| **2** | Test, Clean & Merge `feat/v2-ecosystem` → `main` | **DONE & MERGED (`4255ecc`) ✅** | All code hardened (`92e744e` / `8a4cdbb`), fast-forwarded & pushed to `origin/main` |
| **3** | Part B Destructive RLS Lock (`20261221b`) & DB Hygiene (`20261221d`) | **DONE & LIVE ✅** | Locked `profiles`, `certificates`, `news_articles`, `publications`; locked `search_path`; revoked trigger RPCs; replaced hardcoded email in `protect_superadmin_role()`; fixed `1 course` plural. Manual dashboard checks left: Leaked Password Protection, `RESEND_API_KEY`, R2 key rotation |
| **4** | Academy Backend Foundation | **DONE & LIVE (`5864954`, `20261221e/g/h`) ✅** | `courses` metadata, `can_enroll_in_course` RPC + trigger, `/api/academy-enroll`, `PATCH update_discipline` (`19/19` tests) |
| **5** | Academy UI Vertical Slice (Mockups #3–6) | **DONE on `feat/v2-ecosystem` (`7abd873`) ✅** | `academyCatalogService`, filters, separation banner, `CourseBuilderPage` metadata/disciplines, `require_final_assessment` cert gate (`step5_academy_ui.test.jsx` `2/2` pass, build green) |
| **6** | Fellowships Route Split & Core API | **DONE on `feat/v2-ecosystem` (`94e317c`) ✅** | `/fellows` vs `/fellowships` & `/admin/fellowships`; `PATCH update_cohort` + POST hardening; `/api/fellowship-applications` (draft/submit/dedupe/withdraw/review/bulk/CSV; `10/10` + `85/85` tests) |
| **7** | Fellowships Core MVP UI (Mockups #7–9) | **DONE on `feat/v2-ecosystem` (`8aeba0d`) ✅** | Public `/fellowships` + `ApplicationFormModal`, `/admin/fellowships` (`FellowshipAdminDashboard`, `ApplicationFormBuilder`, `ApplicantReviewPanel`), removed hardcoded cards in `FellowsPage.jsx` (`3/3` + `24/24` + `10/10` pass, build green) |
| **8** | Fellowship Training & 2-Track Pipeline (Mockups #10–11) | **DONE & LIVE (`5978061`, `20261221i`) ✅** | Training tables, `/api/fellowship-enrollments`, `CourseReuseLinker`, `FellowDashboardPage` (`6/6` + `3/3` pass) |
| **9** | 3-Pillar Shell, `My Dashboard` & Community Workspaces (Mockups #1–2, #12–19) | **DONE & LIVE (`927a518`, `20261221j/l/m`) ✅** | `research_projects` (≥2 disciplines enforced on all transitions + member deletes/moves), Nabd Akhdar Stage 4+6 reviewer gates, `MyDashboardPage` (`/my-dashboard`) |
| **10** | Certificates v2, Manual Payment Bridge, 13 Emails & Admin Hub (Mockups #20–22) | **DONE & LIVE (`8767a4e`, `aed2e0c`, `20261221k/l`) ✅** | Sequential `CMX-YYYY-CRS/FEL-XXXXXX` IDs, `certificates_v2` revocation log + `CHECK`, `course_orders` manual approval bridge + unique pending index + compensating rollback, `notification_log` |


---

## 7. Local Dev Preview & Changed Pages Index

- **Local dev server:** `npm run dev` → `http://localhost:9090/` *(does not run Cloudflare Pages `/api/*` functions; use deployed site or preview URL for API-backed flows)*

### New Pages Added
- **Fellowships (public & apply):** `http://localhost:9090/fellowships`
- **Fellow Dashboard (tracks & waivers):** `http://localhost:9090/fellowship/dashboard`
- **Fellowships Admin (programmes, form builder, course linker, review/CSV):** `http://localhost:9090/admin/fellowships`
- **My Dashboard (3-pillar hub):** `http://localhost:9090/my-dashboard`

### Major Updated Pages
- **Learning Hub (filters, metadata badges, separation notice, guard messages):** `http://localhost:9090/courses`
- **Course Builder (metadata & discipline tagging):** `http://localhost:9090/admin/courses`
- **Fellows & Alumni (hardcoded cards removed, links to `/fellowships`):** `http://localhost:9090/fellows`
- **Certificate Verification (non-PII RPC, EN/AR name fix):** `http://localhost:9090/verify/CERT-ID`
- **Article Editor (AR/EN overwrite, Cancel route, paste & blob fixes):** `http://localhost:9090/write-article`
- **Article Reader (`public_profiles` view):** `http://localhost:9090/news`

### Other Updated Pages & Hubs
- **Home / Slider:** `http://localhost:9090/`
- **Research Hub & Upload:** `http://localhost:9090/research` · `http://localhost:9090/research-upload`
- **Events:** `http://localhost:9090/events`
- **Opportunities:** `http://localhost:9090/opportunities`
- **About Us:** `http://localhost:9090/about`
- **Join Us:** `http://localhost:9090/join`
- **Profile:** `http://localhost:9090/profile`
- **Network Pages:** `http://localhost:9090/network` · `http://localhost:9090/network/membership` · `http://localhost:9090/network/community` · `http://localhost:9090/admin/network`
- **Admin Dashboards:** `http://localhost:9090/admin/users` · `http://localhost:9090/admin/stats` · `http://localhost:9090/admin/certificates` · `http://localhost:9090/admin/slider`
- **Auth:** `http://localhost:9090/auth`

---

## 8. Live URLs & User Navigation Paths (`main` @ `9a6abd0`)

> **Commits:** `ebb5ded` (wired missing paths across Header dropdown, mobile drawer, Footer, `/fellowships` hero; fixed `Manage Fellowships` → `/admin/fellowships`; removed dead `#debug` link) and `9a6abd0` (promoted `Fellowships` & `My Dashboard` to top-level desktop header + top-level mobile drawer links).

### Site Navigation Tree (Visual Map)

```text
climamedix.org/ (Home)
|
├── [Top Bar — Everyone]
│   ├── / (Home)
│   ├── /courses (Learning Hub / Academy)
│   │   └── /verify/<CERT-ID> (Public certificate verification)
│   ├── /news (News & Blog)
│   │   ├── /article?id=<ID> (Article Reader)
│   │   └── /write-article (Article Editor — write:articles | manage:any_article)
│   ├── /fellows (Fellows & Alumni)
│   │   └── [CTA button] ──> /fellowships
│   ├── /fellowships (Fellowship Programmes & Apply)
│   │   ├── [Signed-in button] ──> /fellowship/dashboard
│   │   └── [Manager button]   ──> /admin/fellowships
│   ├── /network (Our Community / Professionals Network)
│   │   ├── /network/membership
│   │   ├── /network/community
│   │   └── /network/focus-areas/<slug>
│   └── /about (About Us)
|
├── [Top Bar — Signed-in Users]
│   └── /my-dashboard (3-Pillar Hub)
│       ├── Pillar 1: Academy     ──> /courses
│       ├── Pillar 2: Fellowships ──> /fellowships  |  /fellowship/dashboard
│       └── Pillar 3: Community   ──> /network
|
├── [Mobile Drawer — Top-Level Links]
│   ├── / (Home)
│   ├── /my-dashboard (signed in)
│   ├── /fellowship/dashboard (signed in)
│   ├── /about
│   ├── /courses (Learning Hub)
│   ├── /opportunities
│   ├── /news
│   ├── /network (Our Community)
│   ├── /fellowships
│   └── /fellows
|
├── [Account Dropdown — Profile & Admin Tools]
│   ├── /my-dashboard (top button)
│   ├── /fellowship/dashboard
│   ├── /profile (My Profile)
│   ├── /admin/users        (manage:system | approve:users)
│   ├── /admin/courses      (manage:any_course | manage:courses | write:courses)
│   ├── /admin/network      (manage:network)
│   ├── /research           (write:research | manage:any_publication)
│   │   └── /research-upload
│   ├── /news               (write:articles | manage:any_article)
│   │   └── /write-article
│   ├── /admin/fellowships  (manage:fellowships | manage:disciplines)
│   ├── /admin/slider       (manage:slider)
│   ├── /admin/stats        (view:user_stats — superadmin)
│   └── /admin/certificates (issue:certs | manage:system)
|
└── [Footer]
    ├── Quick Links: /courses · /fellowships · /research · /news · /opportunities · /events · /assets · /write-article
    ├── My Account (signed in): /my-dashboard · /fellowship/dashboard · /profile · /courses · /join
    └── My Account (guest): /auth · /join · /courses
```

### New / Core V2 Pages — How Users Reach Them

| Page | Live URL | Access | Desktop Top Bar | Account Dropdown (`حسابي / My Account`) | Mobile Drawer | Footer | In-Page Entry |
|---|---|---|---|---|---|---|---|
| **My Dashboard** (3-pillar hub) | https://climamedix.org/my-dashboard | Signed-in user | `لوحة حسابي / My Dashboard` | Top button | Top-level link + chip | `My Account` column | — |
| **Fellowships** (public & apply) | https://climamedix.org/fellowships | Public | `برامج الزمالة / Fellowships` | — | Top-level link | `Quick Links` column | `/fellows` CTA, `/my-dashboard` |
| **Fellow Dashboard** (tracks & waivers) | https://climamedix.org/fellowship/dashboard | Signed-in user | — *(via `My Dashboard` or `Fellowships`)* | Button | Top-level link + chip | `My Account` column | `/my-dashboard`, `/fellowships` hero |
| **Fellowships Admin** (programmes, form builder, course linker, review/CSV) | https://climamedix.org/admin/fellowships | `manage:fellowships` or `manage:disciplines` | — | `إدارة الزمالات / Manage Fellowships` | Chip | — | `/fellowships` hero *(managers only)* |
| **Fellows & Alumni** | https://climamedix.org/fellows | Public | `الزملاء والخريجون / Fellows` | — | Top-level link | — | — |
| **Learning Hub** (Academy) | https://climamedix.org/courses | Public | `المركز التعليمي / Learning Hub` | — | Top-level link | `Quick Links` & `My Account` | `/my-dashboard` |
| **Our Community** (Network) | https://climamedix.org/network | Public *(member actions gated server-side)* | `مجتمعنا / Our Community` | — | Top-level link | — | `/my-dashboard` |

### Admin & Creator Pages (Permission-Gated)

| Page | Live URL | Permission | Entry Path |
|---|---|---|---|
| **User Management** | https://climamedix.org/admin/users | `manage:system` or `approve:users` | Account Dropdown → `إدارة المستخدمين` / Mobile chip |
| **Course Builder** | https://climamedix.org/admin/courses | `manage:any_course`, `manage:courses`, or `write:courses` | Account Dropdown → `منشئ المساقات` / Mobile chip |
| **Network Admin** | https://climamedix.org/admin/network | `manage:network` | Account Dropdown → `إدارة شبكة المهنيين` / Mobile chip |
| **Certificate Audit** | https://climamedix.org/admin/certificates | `issue:certs` or `manage:system` | Account Dropdown → `تدقيق الشهادات` / Mobile chip |
| **Slider Manager** | https://climamedix.org/admin/slider | `manage:slider` | Account Dropdown → `إدارة الرئيسية` |
| **Statistics** | https://climamedix.org/admin/stats | `view:user_stats` *(superadmin in dropdown)* | Account Dropdown → `الإحصائيات` / Mobile chip |
| **Research Upload** | https://climamedix.org/research-upload | `write:research` | `/research` (via Account Dropdown → `إدارة البحث`) |
| **Article Editor** | https://climamedix.org/write-article | `write:articles` or `manage:any_article` | `/news` (via Account Dropdown → `إدارة المقالات`) or Footer → `كتابة مقال` |

### Standard User Journeys

1. **Guest discovering Fellowships:** Desktop/Mobile header → `برامج الزمالة / Fellowships` (`/fellowships`) → browse open cohorts → click Apply (prompts sign-in if logged out) → submit application.
2. **Signed-in user navigating all 3 pillars:** Desktop/Mobile header → `لوحة حسابي / My Dashboard` (`/my-dashboard`) → jump to **Academy** (`/courses`), **Fellowships** (`/fellowships` or `/fellowship/dashboard`), or **Community** (`/network`).
3. **Accepted Fellow:** Header → `برامج الزمالة` → `لوحة الزميل` (or `My Dashboard` → `Fellow Dashboard`) → `/fellowship/dashboard` for tracks, linked courses, and waivers.
4. **Fellowship Manager / Admin:** Account Dropdown → `إدارة الزمالات / Manage Fellowships` (or `/fellowships` hero button) → `/admin/fellowships` for programmes/cohorts, linked courses, form builder, applicant review, and CSV export.
5. **Certificate verification (public):** Direct link `/verify/<CERT-ID>` (no login required; non-PII RPC).

### Other Public Live Links

- Home: https://climamedix.org/ · About: https://climamedix.org/about · Research: https://climamedix.org/research · News: https://climamedix.org/news
- Events: https://climamedix.org/events · Opportunities: https://climamedix.org/opportunities · Join Us: https://climamedix.org/join
- Profile: https://climamedix.org/profile · Auth: https://climamedix.org/auth
- Network sub-pages: https://climamedix.org/network/membership · https://climamedix.org/network/community

---

## 9. Session Log — Navigation, Shared `PageBanner`, Live Smoke Test & `/admin/fellowships` Redesign

### Commits Merged & Pushed to `main` (on top of `9b45934`)

| Commit | Summary | Key Files |
|---|---|---|
| `30352a2` | **Extra Edge/API hardening** (merged to `main` with user approval) | `get-video-url/index.ts`, `assignments.js`, `admin-course-analytics.js`, `network-contact.js`, `network-membership.js` |
| `d9c36e1` | Added Section 7 (Local Dev Preview & Changed Pages Index) | `HANDOVER_2026_12_21_STEP1_2_AND_SPEC.md` |
| `ebb5ded` | **User paths wiring:** added `/my-dashboard` & `/fellowship/dashboard` to Header dropdown, mobile drawer, and Footer; added `/fellowships` to mobile drawer & Footer; fixed `Manage Fellowships` → `/admin/fellowships` (`manage:fellowships \| manage:disciplines`); removed dead `#debug` link; added `Fellow Dashboard` button to `/fellowships` hero; updated 3 `#debug` test assertions | `Header.jsx`, `Footer.jsx`, `FellowshipsPage.jsx`, `header_and_navigation_matrix.test.jsx` |
| `9a6abd0` | **Top-level navigation promotion:** added `برامج الزمالة / Fellowships` (`/fellowships`, everyone) and `لوحة حسابي / My Dashboard` (`/my-dashboard`, signed-in) directly to the **desktop top bar**; added `/my-dashboard` and `/fellowship/dashboard` as full-width top-level links in the **mobile drawer** | `Header.jsx` |
| `d6ac8dc` | Added Section 8 (Live URLs & User Navigation Paths) | `HANDOVER_2026_12_21_STEP1_2_AND_SPEC.md` |
| `d5850e9` | **Shared `PageBanner` + `MyDashboard` bugfix + ASCII sitemap:** extracted `src/features/shared/components/PageBanner.jsx` (`CLIMAMEDIX_BANNER_GRADIENT` `#15b47a → #004c6d` from `/fellows`) and applied to first 5 pages (`FellowsPage`, `FellowshipsPage`, `FellowDashboardPage`, `FellowshipAdminDashboard`, `MyDashboardPage`); fixed live **`حالة العضوية: 200`** bug in `MyDashboardPage.jsx` (was reading HTTP status `200` from `networkApi.getMyMembership()` instead of `res.data.status` + added AR/EN status labels); added ASCII navigation tree to Section 8 | `PageBanner.jsx`, `FellowsPage.jsx`, `FellowshipsPage.jsx`, `FellowDashboardPage.jsx`, `FellowshipAdminDashboard.jsx`, `MyDashboardPage.jsx`, `step8_9_redteam.test.jsx`, `HANDOVER_2026_12_21_STEP1_2_AND_SPEC.md` |
| `ea81852` | **Full `PageBanner` rollout + `/admin/fellowships` redesign (22 files):** extended `PageBanner.jsx` (`align`, `dir`, `className`, `style`) and replaced duplicated top gradient banners across all remaining pages (removing duplicate CSS gradients in `CourseBuilderPage.css`, `LegalPage.css`, `network.css`, `ArticleEditorPage.css`); redesigned `/admin/fellowships` body to match ClimaMedix admin dashboards (`#f8fafc`, `Tajawal`/`Outfit`, full-width `1140px` segmented pill tab bar with `lucide-preact` icons, navy `#0b2849` active tab + `#15b47a` icon accent, styled cohort selector bar, `AlertCircle` error alert, dashed `FolderOpen` empty state, `embedded` prop on `FellowshipProgramsSection.jsx` leaving `/fellows` untouched) | `PageBanner.jsx`, `FellowshipAdminDashboard.jsx`, `FellowshipProgramsSection.jsx`, `CertificateAuditDashboard.jsx`, `SliderManagerPage.jsx`, `EventsPage.jsx`, `JoinUsPage.jsx`, `CourseBuilderPage.jsx/css`, `LearningHubPage.jsx`, `CopyrightPolicyPage.jsx`, `PrivacyPolicyPage.jsx`, `LegalPage.css`, `NetworkUi.jsx`, `network.css`, `ArticleEditorPage.jsx/css`, `NewsPage.jsx`, `OpportunitiesPage.jsx`, `ResearchDetailPage.jsx`, `ResearchHubPage.jsx`, `ResearchUploadPage.jsx` |

### Live Browser Smoke Test Results (2026-12-21, authenticated as Yahya Amoodi)
- **`/fellowships`:** HTTP `200` on `/api/fellowships` & `/api/fellowship-applications`, 0 console errors.
- **`/fellowship/dashboard`:** HTTP `200` on `/api/fellowship-enrollments`, 0 console errors.
- **`/admin/fellowships`:** HTTP `200` on `/api/fellowships?includeDrafts=true`, 0 console errors.
- **`/my-dashboard`:** HTTP `200` on `/api/fellowship-applications`, `/api/fellowship-enrollments`, `/api/network-membership`, 0 console errors *(caught & fixed `حالة العضوية: 200` bug in `d5850e9`)*.

### Test & Build Status
- `step7_fellowships_ui.test.jsx`, `v2_ui_edge_cases.test.jsx`, `v2_ecosystem_permissions_and_gating.test.jsx`: **95/95 passed**
- `step8_fellowship_training.test.jsx`: **6/6 passed**
- `red_flags_wave3_network_people.test.jsx`: **11/11 passed**
- `npm run build`: **passed** (`2.27s`)
- **Known pre-existing test debt (untouched):** 4 `#research` header link assertions in `header_and_navigation_matrix.test.jsx`; 2 API red-team tests in `step8_9_redteam.test.jsx` asserting old unhardened behavior.
- **Note on local dev:** `npm run dev` (Vite `localhost:9090`) does **not** execute Cloudflare Pages Functions under `functions/api/*` (only `/api/assets`), so API-backed pages throw `Invalid fellowships response format` locally unless run via `wrangler pages dev` or tested on `https://climamedix.org`.
