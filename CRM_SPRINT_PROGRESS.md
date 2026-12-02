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
