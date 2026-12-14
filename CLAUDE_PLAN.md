# ClimaMedix — Action Plan & ClimaMedix 2.0 Audit

> **Read this first.**
> The ChatGPT document (`ClimaMedix 2.0`) asks for a **Technical Proposal** (Section 20): review the current platform, say what can be reused, and split the work into phases with cost and timeline. It is **not** a request to build everything tonight. The doc itself says its 6‑month timeline is an estimate until the developer reviews the code, so the final scope is our call.
>
> Funding context: she is applying for a **$10,000** grant. The whole roadmap, plus hosting, video, storage and maintenance (Section 20), has to fit inside that, so the proposal must be priced phase by phase.

This plan is based on a review of the actual code in this repo (14 Dec 2026).

- **Part A** — What we ship, in what order (tonight → this week)
- **Part B** — ClimaMedix 2.0 audit: what exists vs. what is new
- **Part C** — Reply to send her now

---

## Part A — Execution Order

### Tonight (UI work, low risk)

#### A1. Our Team inside About Us (`من نحن`)
- **Her words:** "من نحن يكون فيها كمان التيم" · "كل شي حطني اديتور عليه"
- **Current state:** `src/features/about-us/AboutUsPage.jsx` (172 lines) has no team section.
- **Do:**
  - One new table shared with A2, e.g. `public.people`:
    `id, kind ('team' | 'fellow'), cohort (e.g. '2026'), name_ar, name_en, role_ar, role_en, bio_ar, bio_en, photo_url, sort_order, is_visible, updated_by, updated_at`
  - RLS: public read where `is_visible`; **no client write policies**. Writes go through a Pages Function (same pattern as `functions/api/network-admin.js`).
  - New permission, e.g. `manage:people`, granted to her account via `user_permissions` (Admin → Users).
  - Team grid section in `AboutUsPage.jsx` + translation keys in `src/i18n/translations.js`.
  - Small admin tab (add / edit / hide / reorder). Reuse the layout of `NetworkAdminDashboard.jsx` → Website Content.

#### A2. 2026 Fellows / Our Alumni page
- **Her words:** "2026 fellows … نحط صورهم … زي صفحه our fellow or alumni" · "صفحه جديدة"
- **Current state:** no `/fellows` or `/alumni` route.
- **Do:**
  - Add `'fellows': ['/fellows', '/alumni', '/our-fellows']` to `ROUTE_ALIASES` in `src/AppRouter.jsx` + lazy page `src/features/fellows/FellowsPage.jsx`.
  - Cards from the `people` table (`kind = 'fellow'`), grouped/filtered by cohort, newest cohort first.
  - **She is the editor** (same admin tab as A1). No fellow self‑submission form for now: she never asked for one.
  - ⚠️ Photo uploads must **not** use the current browser‑side R2 upload (see B‑Security below). Tonight: she pastes image URLs, or uploads go through the new server function once S1 is done.

#### A3. "Our Community" replaces "انضم إلينا" in the nav
- **Her words:** "نضيف صفحه جديدة Our Community بدل انضم الينا — انضم الينا حتكون من ضمنها" + the diagram where she circled **Community** as a new page.
- **Important finding:** we **already built most of this** as the Professionals Network (`/network`, see `NETWORK_PHASE1.md`):
  - membership application form (`/network/membership`)
  - admin Accept / Reject / Request more info, activate / deactivate members (`/admin/network`)
  - CMS for page text in AR + EN (`network_cms_content`)
  - an existing "Our Community" subpage (`/network/community`)
  - There is **no** `/community` route; `src/features/community/` only holds an unrouted `NetworkDirectory.jsx`.
- **Do (recommended):** turn the Network into "Our Community" instead of building a third parallel section.
  - `Header.jsx` (desktop nav ~L815–835, mobile drawer ~L1193–1194): replace the `joinUs` item with **Our Community** → `/network`; drop the duplicate "Professionals Network" item.
  - Add `/community` as an alias of the network home in `ROUTE_ALIASES`.
  - Network home content: her diagram — "Membership based on commitment and active engagement", the **8 benefit tiles** (Research collaboration, Scholarships & training, Conference opportunities, International exchanges, Professional networking, Expert mentorship, International representation, Selected learning benefits), and the two impacts (Scientific / Community via Nabd Akhdar).
  - Join Us lives inside it as a CTA → `/network/membership`. Keep `/join` working (redirect or keep the old page).
- ❓ **Confirm with her:** is "Our Community" the same thing as the Network? Her doc says Community is for **fellowship graduates after approval**, while the Network currently takes open applications. If yes, that is an eligibility‑rule change later (Phase 3), not a rebuild.

#### A4. Default link preview image (5 minutes)
- `index.html` has `og:title`, `og:description`, `og:url`, `og:type` but **no `og:image`**, so WhatsApp shows no picture.
- Add `og:image` (1200×630 image in `public/`), `og:site_name`, `twitter:card="summary_large_image"`.

---

### Next 1–2 days

#### S1. 🔴 Security fix: R2 secret key is public (do before any public uploads)
- `src/utils/s3Client.js` builds the S3 client with `VITE_R2_ACCESS_KEY_ID` and `VITE_R2_SECRET_ACCESS_KEY`. Every `VITE_` variable is compiled into the public JS bundle, so **anyone can extract the key and upload to or delete from the bucket**. Also used by `src/features/learning-hub/services/adminLmsService.js`. Already flagged in `NETWORK_PHASE1.md` (CV uploads stored at public URLs).
- **Do:**
  1. Pages Function that checks the user's session + permission and returns a short‑lived presigned upload URL (we already depend on `@aws-sdk/s3-request-presigner`).
  2. Switch all browser uploads (articles, research, LMS admin, network CV, people photos) to it.
  3. Remove the `VITE_R2_*` secrets from the env, **rotate the R2 keys** in Cloudflare, redeploy.
  4. CVs → private bucket/prefix, served via signed URLs.

#### A5. Anyone can write an article, she approves or rejects
- **Her words:** "وكل حد يقدر يكتب مقال وانا اقبلو او ارفضو"
- **Current state (bigger than it looks):**
  - `news_articles` (in `schema.sql`) has **no status column**. `ArticleEditorPage.jsx` inserts/updates the table directly from the browser and the article is live immediately.
  - Writing is gated by `write:articles` on the client; the database rules and the `news_articles_accessible` view used by `NewsPage.jsx` are **not in the repo**, so they can't be reviewed from code.
  - ⚠️ Opening writing to everyone before this is fixed = anyone's text goes straight onto the public site.
- **Do:**
  1. Migration: `status ('draft' | 'pending' | 'published' | 'rejected')` default `'pending'`, `submitted_by`, `reviewed_by`, `reviewed_at`, `review_note`. Backfill existing rows to `'published'`.
  2. Update `news_articles_accessible` (and RLS) so the public only sees `published`; authors see their own.
  3. Submissions + approve/reject through a Pages Function (server checks permissions), not direct client writes.
  4. Reuse the already‑reserved permission **`review:network_content`** ("approve and publish Network articles") for her.
  5. Review queue tab for her: preview, Approve, Reject with note → email the author (`functions/_lib/networkEmails.js` + Resend).
  6. Any logged‑in user gets "Submit article"; the editor button says "Submit for review" for non‑reviewers.

#### A6. Per‑page link previews
- **Her words:** "لما اعمل نسخ للرابط … خليه يبين شو المنسوخ قبل ما الواحد يفوت عليه"
- **Current state:** `functions/_middleware.js` only redirects `climateaction.site` → `climamedix.org`.
- **Do:** in the middleware, for HTML responses, use `HTMLRewriter` to set `<title>`, `og:title`, `og:description`, `og:image`, `og:url`:
  1. Static map first: `/about`, `/courses`, `/news`, `/research`, `/events`, `/opportunities`, `/network`/`/community`, `/fellows`.
  2. Then dynamic: `/article/<id>` (7‑char short IDs → reuse `resolveArticleFilter` logic), `/research/<id>`, `/courses/<id>`, `/verify/<id>`, fetched from Supabase with the anon key. Cache responses.
  3. Test with WhatsApp and https://www.opengraph.xyz before telling her it's done (WhatsApp caches previews).

---

### This week

#### P1. Technical Proposal for ClimaMedix 2.0
Answer every point in Section 20 of her doc, using Part B below. Price each phase separately. Include hosting / video / storage / maintenance costs. **Don't commit to a price or timeline in chat before this is written.**

---

## Part B — ClimaMedix 2.0 Audit (input for the proposal)

| Doc section | Already in `climamedix-pwa` | Missing / to build |
|---|---|---|
| **1–2 Homepage & structure** | `NewHomePage.jsx`, `DynamicHomeSlider` + `SliderManagerPage` (admin), central router with aliases, AR/EN + RTL/LTR | Restructure homepage around Academy / Fellowships / Community; admin‑editable stats and partners |
| **3 Academy (LMS)** | `learning-hub`: course builder, modules, lessons, video player + captions pipeline, quizzes, assignments (`functions/api/assignments.js`), progress, comments, course analytics | Disciplines as an admin‑managed table; general vs. discipline‑specific courses; prerequisites; free preview lessons; enrollment tied to payment |
| **4 Fellowships** | Only `programs/ProgramDetailModal.jsx` | Almost all new: fellowships & cohorts, application form builder, reviewer scoring, linking courses to cohort + discipline, track selection (Research / Health Education), sessions & attendance, graduation rules, fellowship certificates |
| **5 Community** | **Professionals Network** (`/network`): applications, accept / reject / request info, member activate/deactivate, AR/EN CMS, contact messages, members‑only gates (`MemberGate.jsx`), email via Resend, server‑side checks + tests | Eligibility tied to fellowship graduation; member directory with privacy controls; benefits/perks management; members‑only actions marked "opens soon" |
| **6 Research** | `research-center`: hub, upload, detail pages; `ResearchMembersBar` (members‑only actions, not built yet) | Project workspaces (team, tasks, milestones, mentor feedback, ethics status); interdisciplinary team rules |
| **7 Health education / Nabd Akhdar** | `news-blog`: editor, reader, feed, news map, reactions, comments | Editorial status workflow (none today, see A5), then the multi‑stage content pipeline from the doc |
| **8 Opportunities** | `opportunities` page with `write:opportunities` permission | Visibility scoping (everyone / fellows / members), application tracking |
| **9 Accounts & roles** | `profiles.role` + `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permissions` tables; `UserManagementDashboard` | New roles from the doc (applicant, fellow, graduate, member, mentor, reviewer, programme/finance manager); 2FA for admins |
| **10 Certificates** | Public verification `/verify/<id>`, `CertificateAuditDashboard`, `certificate_setup.sql` | Certificate types (course / fellowship / track / workshop), templates, QR, bulk issue/revoke, new numbering while keeping old IDs valid |
| **11 Payments** | Nothing | Pricing, coupons, scholarships, gateway (check what works for Palestine/region first; manual confirmation as interim) |
| **12–13 Admin & reports** | `UserStatsDashboard`, `admin-course-analytics.js`, network admin overview | Unified admin dashboard; donor/M&E reports (pre/post scores, filters by cohort/country/discipline); Excel/CSV export |
| **14 Notifications** | Email for Network events (`networkEmails.js`, Resend) | Event‑based in‑app + email notifications, editable templates, user preferences |
| **17 Security & hosting** | Supabase + Cloudflare Pages + Functions + R2; server‑side permission checks on Network endpoints | **Fix public R2 secret (S1)**; save all DB policies/views into `supabase/migrations` (today only the Network migration exists, `schema.sql` has no policies); backups + restore test; staging environment; error monitoring; admin audit log |

### Proposed phases (aligned with Section 18 of her doc)
1. **Phase 1 — Foundation & Academy:** security fixes (S1, policies into migrations), backups + staging, homepage/nav restructure, disciplines + Academy improvements, article review workflow, certificates upgrade, link previews.
2. **Phase 2 — Fellowships:** fellowships & cohorts, applications + review, course ↔ cohort/discipline linking, tracks, sessions/attendance/assignments, graduation + fellowship certificates.
3. **Phase 3 — Community & collaboration:** Network → Community eligibility rules, member directory, research project workspaces, Nabd Akhdar content pipeline, scoped opportunities & benefits.
4. **Phase 4 — Sustainability:** payments, coupons & scholarships, M&E reports + export, notification system, security/performance review, documentation & handover.

> Don't put a "% already built" number in the proposal. List concrete existing features instead (the middle column above).

---

## Part C — Reply to send her now

> شفته 🔥 مرتب كتير، وأصلاً نص الأساس موجود عنا (الكورسات، الشهادات، الصلاحيات، المقالات، والنتورك).
> الليلة برفعلك: التيم بمن نحن، صفحة الـ Alumni، وصفحة Our Community مع انضم إلينا جواها.
> المقالات وقبولها/رفضها + معاينة الروابط بكرا أو بعده.
> والوثيقة الكبيرة رح أراجعها بند بند وأبعتلك خطة مراحل ووقت وتكلفة خلال هالأسبوع.

Question to ask her alongside it:

> سؤال: الـ Our Community هي نفسها الـ Professionals Network اللي عملناها؟ ولا بدك ياها بس لخريجين الزمالات؟
