# ClimaMedix Visual & Utility Upgrade Plan

Based on `antislop-ui` (avoiding both **Generic Slop** and **Sterile Default**) and your feedback that **Opportunities (`الفرص`)** and **Activities (`الأنشطة`)** feel rich and useful, while the other tabs in the sub-nav feel too bare.

---

## 1. Quick Visual Bug Fix (Sub-Nav Active/Focus Border)
- In `src/features/network/network.css`, `.cmn-subnav__link` shows a clipped double green border when clicked/focused (`overflow` clipping on `.cmn-subnav__list`).
- **Fix:** Remove the extra focus outline on mouse click (`:focus:not(:focus-visible)`), keep only the clean bottom indicator (`border-bottom: 2px solid #15b47a`) on `.is-active`, and use a clean `:focus-visible` ring that isn't clipped.

---

## 2. Upgrading the Bare Tabs (Utility + Brand Visual Identity)

Keep the ClimaMedix palette (`#0b2849` deep navy, `#004c6d` teal-blue, `#15b47a` emerald accent, `#f2f6f9` tint, `#e8f6f0` soft mint) with structured, scannable cards instead of plain text blocks:

| Tab | Current Problem | Upgrade (Visual + Useful Content) |
|---|---|---|
| **1. الرئيسية (Home)** | Static text + empty updates if DB has no events | Hero + **Community at a Glance** metrics + **8 Benefit Cards** (each with a short description and direct link to its real hub: `/research`, `/opportunities`, `/courses`, `/news`, `/fellows`) + Scientific & Community Impact (Nabd Akhdar) + Join CTA |
| **2. عن الشبكة (About)** | Plain text blocks | Visual **Membership Pathway** (3 steps: Join / Graduate → Review → Active Member), **Social Enterprise Model** summary, and direct links to `Our Team` (`/about`) and `Fellows` (`/fellows`) |
| **3. مجالات التركيز (Focus Areas)** | Member actions say "opens soon" / feel dead | Wire each of the 5 focus areas directly to real working pages (`/research`, `/courses`, `/news`, `/fellows`, `/network/opportunities`) so every card is immediately actionable |
| **4. العضوية (Membership)** | Form only | Clear eligibility & benefits summary cards above the application form |
| **5. الفرص (Opportunities)** | Already rich and functional | Keep functionality; align header/card borders smoothly with the rest of the site |
| **6. الأنشطة (Activities)** | Already rich and functional | Keep functionality; fix any spacing under the sub-nav |
| **7. مجتمعنا (Community)** | Empty gate if not signed in as approved member | Add a public **Community Showcase & Nabd Akhdar Contributions** section visible to all visitors, plus the **Member Directory** & member tools below |
| **8. تواصل (Contact)** | Plain form | Keep clean 2-column layout; add quick FAQ / direct channel cards (Partnerships, Research, Media) |

---

## 3. New Pages Outside the Sub-Nav
- **Fellows & Alumni (`/fellows`):** Already updated to ClimaMedix navy/teal-blue/mint with Section 4.3 (Upcoming Public Health Fellowship, Previous 2026 Cohort, and Fellows grid).
- **About Us — Our Team (`/about`):** Align `PeopleSection.jsx` card styling with the same `#0b2849` / `#f2f6f9` / `1px` border system.

---

## 4. Execution Order
1. Fix the clipped green outline on `.cmn-subnav__link` in `network.css` + rename sub-nav brand to `مجتمعنا` (`Our Community`) in `networkI18n.js`.
2. Upgrade `NetworkHome.jsx`, `NetworkAbout.jsx`, `NetworkFocus.jsx`, and `NetworkCommunity.jsx` so every tab has real utility and links to working hubs.
3. Verify all 8 tabs + `/fellows` + `/about` in the browser.
