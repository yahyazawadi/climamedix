# ClimaMedix Professionals Network — Phase 1

## What shipped
- **Header**: "Professionals Network" item with a NEW badge (desktop nav + mobile drawer). "Network Admin" link in the profile menu for `manage:network`.
- **Pages** (`src/features/network/`): Home, About, Focus Areas (overview + 5 detail pages), Membership (+ application form), Opportunities & Activities (existing pages under the Network sub-nav), Our Community, Contact. Arabic RTL / English LTR.
- **Admin** (`/admin/network`): Overview stats, Applications (Accept / Reject / Request more info, internal notes), Members (deactivate / reactivate), Website Content (CMS for Home, About, Contact and the 5 focus areas, AR + EN), Messages.
- **Server** (`functions/api/`): `network-membership.js`, `network-admin.js`, `network-contact.js`, shared helpers in `functions/_lib/`.
- **Database**: `supabase/migrations/20261208_network_phase1.sql`.

## Access rules
- Network membership is its own record (`network_memberships`, one per account, linked to `profiles.id`). Signing up, a `profiles.role`, or enrolling in a course never creates or approves one.
- Applying requires login. The application always uses the account email.
- Clients can only read through RLS: own membership; managers see all. **All writes go through the Pages Functions** with the service role — there are no client write policies, so status cannot be changed from the browser.
- Permissions (granted per user in `user_permissions`; admin/superadmin have both by default):
  - `manage:network` — Network Manager: applications, members, CMS, messages.
  - `review:network_content` — Network Content Editor: reserved for the Phase 2 editorial workflow.

## Setup checklist
1. Run `supabase/migrations/20261208_network_phase1.sql` in the Supabase SQL editor (safe to re-run).
2. Email: create a Resend account, verify `climamedix.org` (add the DNS records it gives you in Cloudflare), then add `RESEND_API_KEY` to the Cloudflare Pages environment. Optional: `NETWORK_EMAIL_FROM`, `NETWORK_ADMIN_EMAIL`, `PUBLIC_SITE_URL` (see `.env.example`). Until the key exists, emails are skipped and logged; everything else works.
3. Grant `manage:network` / `review:network_content` to non-admin staff from the user management dashboard.
4. Optional: add the Network's LinkedIn / Instagram URLs in Admin → Website Content → Contact (they are hidden until set).

## Tests
- `src/__tests__/network_functions_security.test.js` — server enforcement (login, 403s for non-managers, isolation from course roles, transitions, honeypot, rate limit).
- `src/__tests__/network_routes_permissions_and_ui.test.jsx` — routes, permissions, validation, CMS merge, i18n parity, gate modal, header entry.

## Phase 2 started
- **Add to Calendar (.ics)** on every event card (`src/features/events/utils/ics.js`, tested in `events_ics_calendar_export.test.jsx`). Times are stored as free text, so the file uses floating local time (1 hour default) or an all-day event when no time is given.

- **Research Hub members bar**: Submit a Research Project / Join a Research Group / Propose a Research Collaboration / Submit a Research Paper, with the "Be Part of the Research Community" gate for non-members (`ResearchMembersBar.jsx`). Published research stays public. Actions say "opens soon" for members until `network-research.js` is built.

## Known limits / next
- Members-only focus actions (join a research group, submit an initiative, …) show the join gate to non-members; for approved members they say "opens soon" until Phase 2 builds them.
- The CV upload reuses `uploadFileToR2`, which signs uploads in the browser with R2 keys exposed through `VITE_` variables, and stores CVs at public URLs. Moving uploads to a Pages Function with private storage is recommended before launch.
