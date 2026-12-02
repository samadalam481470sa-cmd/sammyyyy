# Follow-up sprint (Dec 2026): demo data, engagement navigation, UI fixes

Branch `sprint/dec-2026-followup` (from merged PR #13). Status per priority:

| # | Item | Status |
|---|------|--------|
| P1 | Demo-only reset (Settings › Demo Data): Company A–T, 49 deals, contacts, tasks; preview + typed confirm; idempotent | DONE (code). NOT APPLIED: the user runs it from Settings after reviewing the preview |
| P2 | Dashboard quick actions/header button/icon alignment; Relationships filter; Save Company gating; fit rows; company attention badge | PARTIAL: quick actions (New Company/Opportunity/Contact/Add Task), header button removed, Save Company gated + server name check DONE. NEXT: server test for empty company name, Deals in Pipeline icon alignment, Relationships filter, fit-rows overflow, company attention badge |
| P3 | Company Profile Needs Attention pill (same rules as card badge) | NOT STARTED |
| P4 | Engagement views (All/Meetings/Emails/Follow-Ups), click routing, Meetings split view, Opportunity Meetings split view | NOT STARTED |
| P5 | Email Saved state, Saved rows open Email page, Back-to-company hydration, project preselect | NOT STARTED |
| P6 | Tasks consistency between Company and Opportunity profiles | NOT STARTED |
| P7 | New Document centered modal, icon tiles, Summarizing spinner | NOT STARTED |
| P8 | QA, PR, handoff | NOT STARTED |

Demo scope rules live in `src/lib/demoReset.ts` (header comment). Records without a demo id or demo company are never changed.

---

# CRM sprint — December 2026 (company-first relationships)

Brief: `Newport_CRM_Claude_Code_Master_Development_Prompt_Dec2026.txt` (owner's prompt, not in repo).
Branch: `sprint/dec-2026-company-profiles` (pushed after each section; one PR into `main` at the end).
On resumption: read this file, continue with the first item that is not DONE.

Status keys: DONE · PARTIAL · NOT STARTED · BLOCKED

## Design decisions (from reading the code)
- Shared data lives in `workspace_records` (server) and syncs through `DataContext` like `contacts`.
  New shared collections: `companies`, `engagements`, `followUps` (same sync/audit path, server-validated).
- Opportunity ↔ company is many-to-many via `opportunity.companyLinks: [{ companyId, role }]` (canonical ids).
- Contact → company: `contact.companyId`. Task → company: `task.companyId` (required on create/edit), project optional.
- Company documents: `document.companyId` (opportunity documents keep `opportunityId`). No copying between scopes.
- Backfill of companies from existing data is an explicit, previewed Settings action (not an automatic migration).
- Saved Meeting History is published to company Engagement only when saved with a Linked Company.

## Status
| # | Item | Status |
|---|------|--------|
| 0 | Foundation: types, server collections + integrity rules, client sync, company helpers + tests | DONE |
| P1 | Relationships (companies) page, Company Profile (Overview/Opps/Contacts/Activity), opp↔company links, contact company + last contact date, backfill | DONE (Engagement/Tasks/Documents tabs are stubs until P2–P4) |
| P2 | Engagement (All / Meetings & Notes / Emails / Follow-Ups), attachments + AI, Meeting History company link + publishing, Save email to Records | DONE |
| P3 | Task company/project linking everywhere, Tasks page columns/filters, company + opportunity Tasks tabs | DONE |
| P4 | Documents redesign (named entries, drawer, lifecycle dates, versions, company docs), remove Documents page | DONE (old preset-slot records show as entries named after the slot; no data rewrite) |
| P5 | Dashboard (remove 2 sections, Deals in Pipeline), attention ordering, Opportunities filters + column sort | DONE |
| P6 | Contacts page filters; Meetings form company/project | DONE (contacts soft-delete to Deleted with Restore / Delete Permanently) |
| — | Final checks, PR, manual checklist | DONE (tsc clean, 365 tests pass, build OK; PR opened into main, not merged or deployed) |

## Follow-ups (not in this sprint)
- Database backup download now includes companies, engagements and follow-ups; restoring a backup does not restore them yet.
- A deleted (soft) contact still counts as a company dependency until it is deleted permanently.
- Opportunity Company column still shows the older Entity name text.
