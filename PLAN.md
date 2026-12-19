# ClimaMedix — Action Plan & ClimaMedix 2.0 Audit

> **First, breathe.**
> The ChatGPT document (`ClimaMedix 2.0`) is a **6-month, 4-phase Technical Proposal request** (Sections 18 & 20), **NOT** a 2-hour coding task.
> Even better: **you already have ~60–70% of the core foundation built** in this repository.

This document separates:
1. **Part A — Immediate Tasks (From Today's WhatsApp Chat):** Small, concrete updates you can ship right now.
2. **Part B — ClimaMedix 2.0 Codebase Audit & Phased Roadmap:** What already exists in `climamedix-pwa` vs. what needs to be built across Phases 1–4, so you can reply to her Technical Proposal request with confidence.
3. **Part C — Suggested WhatsApp Reply:** To reset expectations clearly and calmly.

---

## Part A — Immediate Tasks (Today's Chat Requests)

These are the **5 concrete things** she asked for in the WhatsApp chat today:

### 1. Dynamic Link Previews (WhatsApp / Social Open Graph Tags)
- **What she asked:** *"لما اعمل نسخ للرابط... خليه يبين شو المنسوخ قبل ما الواحد يفوت عليه"* (6:30 PM)
- **Current state:**
  - `index.html` only has static `og:title` / `og:description` for the homepage and no `og:image`.
  - `functions/_middleware.js` only redirects `climateaction.site` → `climamedix.org`.
- **Implementation:**
  - Update `index.html` to include default `og:image` and `twitter:card` tags.
  - Update `functions/_middleware.js` (Cloudflare Pages Edge Middleware) to intercept HTML requests (or social/WhatsApp crawler User-Agents + normal page loads) and rewrite `<title>`, `og:title`, `og:description`, `og:image`, and `og:url` per route:
    - Static routes (`/about`, `/courses`, `/opportunities`, `/events`, `/news`, `/research`, `/community`, `/join`, `/network`, `/fellows` / `/alumni`).
    - Dynamic item routes (`/article/<id>`, `/courses/<id>` or `/c/<id>`, `/research/<id>`, `/verify/<id>`) by fetching the item's title, summary, and cover image from Supabase on the edge.

### 2. "Our Team" Section inside About Us (`من نحن`)
- **What she asked:** *"من نحن يكون فيها كمان التيم"* and *"كل شي حطني اديتور عليه"* (5:55 PM)
- **Current state:** `src/features/about-us/AboutUsPage.jsx`
- **Implementation:**
  - Add an **Our Team** section inside `AboutUsPage.jsx` (and corresponding translation keys in `src/i18n/translations.js`).
  - Back it by Supabase (or admin-editable config/table) so she has Editor/Admin permission to add, edit, reorder, or remove team members (photo, name, role/title, bio) without touching code.

### 3. "2026 Fellows / Our Alumni" Page
- **What she asked:** *"2026 fellows — انه المشاركين عندنا نحط صورهم — زي صفحه our fellow or alumni"* (5:53–5:55 PM)
- **Current state:** No dedicated `/fellows` or `/alumni` route in `src/AppRouter.jsx`.
- **Implementation:**
  - Create a new page (e.g. `src/features/fellows/FellowsPage.jsx` or inside `community`/`programs`) and register `/fellows` and `/alumni` in `src/AppRouter.jsx` + navigation.
  - Display **2026 Fellows / Alumni** cards (photo, name, discipline, cohort/year, short bio/role).
  - Support a submission link / form (or profile opt-in) where fellows can submit their name & photo, and give her Editor approval/edit controls over the list.

### 4. "Our Community" Page (Replacing "انضم إلينا" in Top Nav)
- **What she asked:** *"وبدنا نضيف صفحه جديدة Our Community بدل انضم الينا — انضم الينا حتكون من ضمنها بس"* + the ClimaMedix Social Enterprise Model diagram (5:56–5:58 PM)
- **Current state:** `src/features/join-us/JoinUsPage.jsx` (`/join`) and `src/features/community/components/NetworkDirectory.jsx` + `src/features/network/`.
- **Implementation:**
  - Update the navigation menu so **Our Community** replaces **Join Us (`انضم إلينا`)** as the top-level link.
  - Build/update the **Our Community** page (`/community`) to reflect the diagram's structure:
    - **ClimaMedix Community** overview (membership based on commitment and active engagement)
    - **8 Pillars / Benefits:** Research collaboration, Scholarships & training, Conference opportunities, International exchanges, Professional networking, Expert mentorship, International representation, Selected learning benefits
    - **Impact:** Scientific Impact (interdisciplinary research) & Community Impact (free public education through **Nabd Akhdar**)
    - **Embedded / Linked "Join Us (`انضم إلينا`)"** section or CTA button inside Our Community (keeping `/join` working as well).

### 5. Public Article Submission + Admin Approval ("كل حد يقدر يكتب مقال وانا اقبلو او ارفضو")
- **What she asked:** *"وكل حد يقدر يكتب مقال وانا اقبلو او ارفضو"* (5:54 PM)
- **Current state:** `src/features/news-blog/` already has `ArticleEditorPage.jsx` (`/write-article`), `NewsPage.jsx`, `ArticleReaderPage.jsx`, and `articleService.js`.
- **Implementation:**
  - Audit permissions in `ArticleEditorPage.jsx` / `AppRouter.jsx` / Supabase RLS so any authenticated user (or via shareable link) can submit an article with status `pending` (draft/review).
  - Ensure her Editor/Admin account sees a **Pending Articles Queue** with one-click **Approve (Publish)** or **Reject** actions (and optional feedback/notes).

---

## Part B — ClimaMedix 2.0 Audit (For Your Technical Proposal)

The ChatGPT document (`ClimaMedix 2.0`) asks for an evaluation of what already exists vs. what needs to be built. Here is the honest map against `climamedix-pwa`:

| ClimaMedix 2.0 Requirement | What Already Exists in `climamedix-pwa` | What Is Missing / Needs Expansion |
|---|---|---|
| **1–2. Homepage & Architecture** | `src/features/main/components/NewHomePage.jsx`, `AppRouter.jsx`, `translations.js` (AR/EN + RTL/LTR) | Reorganize homepage sections (Learning Paths, Disciplines, Featured Courses, Active Fellowships, Impact stats, Nabd Akhdar, Partners) and make stats/partners admin-editable |
| **3. ClimaMedix Academy (LMS)** | `src/features/learning-hub/` (`LearningHubPage`, `CourseBuilderPage`, modules, lessons, video/audio, quizzes, progress tracking, `assignments.js`, `admin-course-analytics.js`) | Dynamic **Disciplines** table (not hardcoded), General vs. Discipline-Specific filtering, course prerequisites, free preview lessons, course enrollment/checkout integration |
| **4. Fellowships System** | `src/features/programs/` (early/partial), `join-us` | Full **Fellowship & Cohort Management**: dynamic Application Form Builder, applicant review/scoring/CSV export, linking existing Academy courses to cohorts & disciplines, Track Selection (Research vs. Health Education), Live Sessions & Attendance, graduation rules |
| **5. ClimaMedix Community** | `src/features/community/` (`NetworkDirectory.jsx`), `src/features/network/` (`NetworkSection`, `NetworkAdminDashboard`, `functions/api/network-*.js`) | Selective membership gated by Fellowship graduation + admin approval (`Pending` / `Active` / `Inactive` / `Suspended`), Member Directory privacy controls, Benefits & Perks management |
| **6. Research Hub** | `src/features/research-center/` (`ResearchHubPage`, `ResearchUploadPage`, `ResearchDetailPage`) | Interdisciplinary team formation rules (e.g. min 2 disciplines), private Project Workspace (tasks, milestones, meeting notes, mentor feedback, ethics status) |
| **7. Health Education & Nabd Akhdar** | `src/features/news-blog/` (`ArticleEditorPage`, `NewsPage`, editorial lifecycle) | 8-stage Content Production Pipeline (Topic Proposal → Evidence → Script → Scientific Review → Production → Editorial Approval → Nabd Akhdar link → Impact Metrics) |
| **8. Opportunities Hub** | `src/features/opportunities/` | Visibility scoping (All users vs. Fellowship-only vs. Community-only) and internal vs. external application tracking |
| **9. Unified Accounts & RBAC** | `src/features/auth/`, `src/features/profile/`, `UserManagementDashboard.jsx`, server-side checks | Expand roles (`Visitor`, `Registered Learner`, `Fellowship Applicant`, `Fellow`, `Graduate`, `Community Member`, `Instructor`, `Mentor`, `Scientific Reviewer`, `Programme Manager`, `Finance Manager`, `Admin`, `Super Admin`) + 2FA for admins |
| **10. Certificates & Verification** | `CertificateVerificationPage.jsx` (`/verify/...`), `CertificateAuditDashboard.jsx` | Dynamic certificate templates per type (Course, Fellowship, Track, Workshop, Recognition), QR code, bulk issue/revoke/reissue, `CMX-YYYY-TYPE-XXXXXX` numbering while keeping legacy IDs valid |
| **11. Payments & Sustainability** | *(Not built yet)* | Course pricing, coupons, scholarships/waivers, bundles, institutional access, payment gateway integration (legal/regional check needed first; manual payment confirmation can be Phase 1 interim) |
| **12–13. Admin & M&E Analytics** | `UserManagementDashboard`, `UserStatsDashboard`, `admin-course-analytics.js`, `SliderManagerPage` | Unified Admin Dashboard + Donor/M&E Impact reports (pre/post test comparisons, cohort/country/discipline filters, Excel/CSV export) |
| **14. Notifications** | `functions/_lib/networkEmails.js` | Event-driven in-app + email notification system with admin-editable templates and user preferences |
| **17. Security & Hosting** | Supabase + Cloudflare Pages + R2 (`s3Client.js`) | Automated DB backups + restore testing, staging environment, error monitoring, audit logs across all admin actions |

### Recommended 4-Phase Rollout (Matching Section 18 of the Doc)
1. **Phase 1 — Core Platform & Academy:** Backup/staging, Homepage & Nav restructure, Unified RBAC hardening, Dynamic Disciplines + Academy LMS polish, Dynamic Certificates & Verification, Link Previews.
2. **Phase 2 — Fellowship Management:** Fellowship & Cohort builder, Custom Application Form Builder & Reviewer Dashboard, Course-to-Cohort/Discipline linking, Track selection, Live sessions/attendance/assignments, Graduation engine.
3. **Phase 3 — Community & Collaboration:** Selective Community membership, Member Directory, Research Project Workspaces, Nabd Akhdar Content Pipeline, Scoped Opportunities & Benefits.
4. **Phase 4 — Sustainability & Optimization:** Payment Gateway + Coupons + Scholarships, Full M&E Donor Analytics & CSV/Excel export, Notification Engine, Security/Performance audit & documentation.

---

## Part C — Suggested WhatsApp Reply (Send This First to Remove Pressure)

> شفت الملف والصور، التصميم والتقسيم الجديد كتير مرتب وواضح، وبصراحة جزء كبير من الأساس (الأكاديمية، الشهادات، الأبحاث، الصلاحيات، والمقالات) أصلاً موجود ومبني عنا.
>
> عشان نكون واضحين بالخطة:
> 1. **التعديلات الفورية:** صفحة الـ 2026 Fellows/Alumni، إضافة الـ Team بصفحة من نحن، صفحة Our Community (وجواتها انضم إلينا)، نظام إرسال المقالات وموافقتك عليها، ومعاينة الروابط (Link Previews) — هدول بشتغل عليهم مباشرة.
> 2. **وثيقة ClimaMedix 2.0 الكاملة:** متل ما انكتب بالملف، هاي خطة تطوير على مراحل. رح أراجعها بند بند مقابل الكود الحالي وأبعتلك تقييم تفصيلي شو جاهز حالياً وشو بده تطوير، مع تقسيم المراحل والمدة والتكلفة.

