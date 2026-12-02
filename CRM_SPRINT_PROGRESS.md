# Settings, Full Backup & Excel Export sprint (Dec 2026)

Branch `sprint/dec-2026-settings-backup` (from merged PR #15). No data was changed.

| # | Item | Status |
|---|------|--------|
| 1 | Settings: removed Old Sample Contacts / Demo Data / Company Links cards (+ their one-time code); compact 2-column layout; one page scroll | DONE |
| 2 | Download Full Backup: server-built `GET /api/workspace/backup` (`server/services/backupExport.ts`), viewers 403, own private meetings only, audit for admins, files as base64 up to 200 MB with an honest manifest | DONE |
| 3 | Import a Backup restores companies, engagements, follow-ups, own meetings and files; reference checks; parents-first order; children of skipped parents skipped | DONE |
| 4 | Excel Import & Export card; Export Excel dialog (`lib/excelExport.ts`, `ExcelExportDialog.tsx`) | DONE |
| 5 | Session / backup copy updated (shared vs private) | DONE |
| 6 | Tests: server backup auth/privacy, backup parse + round trip + partial import, Excel selection/filters/formula safety/workbook | DONE |

Gaps found before this sprint: the old download was built from the browser copy with no files or manifest; `parsePortableDatabase` dropped companies/engagements/followUps; `IMPORT_COLLECTIONS` covered only opportunities, tasks, documents, contacts and deal leads.

---

# Polish sprint (Dec 2026): counts, email thread, sidebar, old contacts, Relationships cards

Branch `sprint/dec-2026-polish` (from merged PR #14).

| # | Item | Status |
|---|------|--------|
| 1 | Company Profile tab counts + Engagement view counts (`lib/companyCounts.ts`) | DONE |
| 2 | Email page: full conversation for deep links, "Loading email…" spinner, error + Retry | DONE |
| 3 | New Document: no false duplicate-name warning while saving | DONE |
| 4 | Deals in Pipeline warning icons in one aligned column (verified in a rendered harness) | DONE |
| 5 | Default sidebar order; untouched old defaults migrate, custom orders kept | DONE |
| 6 | Old sample contacts: root cause fixed (`useContacts`, no mock re-merge) + Settings › Old Sample Contacts preview/apply | DONE (code). NOT APPLIED |
| 7 | Relationships 3×3 cards fill the space; Linked NWP / Linked PF EBITDA | DONE |
| 8 | Relationships default order by attention (`compareCompaniesByAttention`) | DONE |

---

# Follow-up sprint (Dec 2026): demo data, engagement navigation, UI fixes

Branch `sprint/dec-2026-followup` (from merged PR #13). Status per priority:

| # | Item | Status |
|---|------|--------|
| P1 | Demo-only reset (Settings › Demo Data): Company A–T, 49 deals, contacts, tasks; preview + typed confirm; idempotent | DONE (code). NOT APPLIED: the user runs it from Settings after reviewing the preview |
| P2 | Dashboard quick actions/header button/icon alignment; Relationships filter; Save Company gating; fit rows; company attention badge | DONE |
| P3 | Company Profile Needs Attention pill (same rules as card badge, `lib/companyAttention.ts`) | DONE |
| P4 | Engagement views (All/Meetings/Emails/Follow-Ups), click routing, Meetings split view, Opportunity Meetings split view | DONE |
| P5 | Email Saved state, Saved rows open Email page (`/email?saved=`), Back-to-company hydration (in-memory cache + scroll), project preselect | DONE |
| P6 | Tasks consistency between Company and Opportunity profiles (shared `TaskSections`) | DONE |
| P7 | New Document centered modal, icon tiles, Summarizing spinner + retry | DONE |
| P8 | QA, PR, handoff | DONE: tsc clean, 382 tests pass, build OK; PR opened, not merged or deployed. Demo reset NOT applied |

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
