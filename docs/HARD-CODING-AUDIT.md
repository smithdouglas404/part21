# Hard-coding, fallback and threshold audit

Date: 6 December 2026. Scope: every TypeScript file under `server/`, `shared/` and `client/src/` (198 files, tests and generated UI kit excluded), plus the AI Exchange repository. This replaces the audit of 17 November 2026, most of whose findings had already been closed.

The question asked: is there any hard-coded data, any hard-coded parameter, any fallback, or any threshold that does not come from 10 CFR Part 21?

## Answer in brief

- **Compliance thresholds:** every deadline, clock and gate in the case engine traces to a paragraph of 10 CFR Part 21, and a test (`server/part21-deadline-citations.test.ts`) checks each citation against the regulation's own words. No compliance threshold was found that is not from Part 21.
- **Fallbacks:** no code path substitutes invented data, a default audit, a default finding or a canned AI answer. When the database, the model provider or a connector is missing, the app says so and stops. Two features are named "fallback" but are opt-in switches an administrator controls (listed below).
- **Hard-coded data:** one file of unused sample figures remained (`shared/demo.ts`). It is deleted. The Apex and Vanguard demonstration audits are hard-coded on purpose, marked Demo, and kept apart from real audits.
- **Hard-coded parameters:** three addresses defaulted to production or to a vendor when a setting was missing. They are fixed. The remaining fixed numbers are engineering limits (file sizes, page sizes, retries), not compliance values; they are listed so they can be moved into settings if wanted.

## Fixed today (commit "Audit: remove unused demo data…")

| What | Where | Why it mattered | Fix |
|---|---|---|---|
| Unused sample data: coverage percentages (for example "coverage: 61"), invented graph nodes, record counts such as "62,110", a supplier called Asterion | `shared/demo.ts` | Not displayed anywhere any more, but a future change could have wired it back in by mistake | File deleted. The only live part, the MCP tool list, moved to `shared/mcp-tools.ts` |
| MCP server named `part21-assurance-demo` | `server/mcp.ts` | Agents and Nasiko saw the production server called "demo" | Renamed `part21-assurance-os` |
| Tool description said "List synthetic workbooks" | `shared/mcp-tools.ts` | Described the tool wrongly | Now "List the supplier and audit-input workbooks that have been uploaded" |
| Dify's MCP address fell back to the production URL | `server/dify-settings.ts` | A forked or test environment without `PART21_PUBLIC_URL` would have pointed Dify at production | Now an explicit error asking for the setting (production uses Railway's private network, so it is unaffected) |
| Case-tool directions fell back to the production URL | `server/part21-case-tools.ts` | Same risk: directions to another environment's address | Without the setting the directions name the screen only |
| Muse app-wide sharing assumed a vendor address | `server/muse-settings.ts` | A missing setting silently pointed at a third-party service | Requires `MUSE_ADMIN_BASE_URL` explicitly (not set in production, so no change in behaviour) |

## Update, 6 December 2026 (later the same day)

**Settings that were missing now say what to do next.** A missing setting returns `code: SETUP_REQUIRED`, names the setting and lists the steps to fix it (where in Railway, what value, redeploy). The app's own address now comes from `PART21_PUBLIC_URL` when an administrator sets it (needed only for a custom domain), otherwise from `RAILWAY_PUBLIC_DOMAIN`, which Railway sets for each environment. A fork therefore always points at itself, never at production, and no address is written in the code.

**The numbers that are not from Part 21 are now administrator settings** (Admin → Audit access, rule sets & settings → Engineering settings). Each shows its starting value, its allowed range, why it exists and where it belongs. A change needs a reason and is kept in a history (who, when, old value, new value, why).

| Setting | Starting value | Belongs in |
|---|---|---|
| Longest AI answer | 1,200 tokens | App, per call. Nasiko's FinOps view tracks the resulting spend per agent. |
| Ask again when an answer is shorter than | 120 words (0 turns it off) | App |
| Longest voice-advisor answer | 700 tokens | App |
| Regulation excerpts per question / length of each | 4 / 700 characters | App |
| Similarity needed to show an earlier finding | 2 points | App |
| Evidence: largest file, per audit, per person per day (MB and files) | 10 MB, 250 MB, 50 MB, 100 files | App, per tenant |
| Restarts of a stuck Dify flow / stuck after | 5 / 10 minutes | App's Dify runner (Dify doesn't restart flows itself) |

Why not Nasiko or Dify: Nasiko governs which tools and models an agent may use and tracks spend; it has a coarse per-person budget level but no per-call token cap, so the cap stays with the caller. Dify runs the case flow; the restart and stuck-flow rules are enforced by the app's runner around Dify, so they can't live inside Dify.

Kept as code: workbook parser limits (25 MB, 600 rows), model-call retries (4, 30 s), the 12-character password minimum and the self-heal schedule choices. These are safety and security limits, not tuning.

**New finding: a vendor address in the Dockerfile.** `STUDIO_UPSTREAM_BASE_URL` and `STUDIO_UPSTREAM_OPENAPI_URL` are set to `studio.innume.com` in the Dockerfile for the Socra Studio sidecar. They should move to Railway variables so a fork or a customer install doesn't call that service. Not changed today because the sidecar depends on them.

## Thresholds that come from 10 CFR Part 21 (kept)

| Clock or gate | Value | Citation | Where |
|---|---|---|---|
| Evaluation | 60 calendar days from discovery | 10 CFR 21.21(a)(1) | `server/part21-case.ts` |
| Interim report when the evaluation can't finish | within the same 60 days | 10 CFR 21.21(a)(2) | `server/part21-case.ts` |
| Director or responsible officer informed | 5 working days after the evaluation | 10 CFR 21.21(a)(3) | `server/part21-case.ts` |
| Supplier that can't evaluate tells purchasers | 5 working days | 10 CFR 21.21(b) | `server/part21-case.ts`, `part21-case-tools.ts` |
| NRC initial notification | 2 days after the officer receives the information | 10 CFR 21.21(d)(3)(i) | `server/part21-case.ts` |
| NRC written report | 30 days after the same receipt | 10 CFR 21.21(d)(3)(ii) | `server/part21-case.ts` |
| No notice needed when the NRC already has it in writing | — | 10 CFR 21.21(d)(2) | `server/part21-case.ts` (rule R-NRC-05) |
| Written report contents | the (d)(4) elements | 10 CFR 21.21(d)(4) | `server/part21-export.ts` |
| Discovery date | completion of the documentation that first identifies the deviation | 10 CFR 21.3 | Landing page and case engine |

Working days depend on a reviewed business calendar (holidays configured by the administrator, `server/part21-calendar.ts`); the app refuses to treat five working days as 120 hours. The calendar is labelled "not approved for reliance" until a qualified reviewer approves it.

## Numbers that are not from Part 21 (and are not compliance decisions)

None of these decides whether something is a defect, reportable, late or compliant. They are listed so nothing is hidden.

| Number | Where | What it does | Recommendation |
|---|---|---|---|
| Precedent match score of at least 2 | `server/precedent.ts` | Decides which earlier findings are shown as "similar" (a shared title word scores 2) | Keep, but show the score and make the cut-off a setting |
| Re-ask the model when an answer is under 120 words | `server/ai.ts` | Asks once more for a fuller narrative; costs a second call | Make the minimum a setting under TokenOps; it is a writing-style rule |
| Model answer cap of 1,200 tokens (700 for the voice advisor) | `server/ai.ts`, `server/advisor.ts` | Caps cost per call | Move to the admin TokenOps settings |
| Regulation excerpts: 4 excerpts, 700 characters each | `server/regulatory-context.ts` | Bounds how much regulation text goes into each prompt | Keep; document as a TokenOps control |
| Evidence limits: 10 MB a file, 250 MB an audit, 50 MB and 100 files a person a day | `server/vault/types.ts` | Storage safety | Move to settings for enterprise tenants |
| Workbook limit 25 MB, 600 rows read | `server/xlsx-adapter.ts`, `server/audit-workbook.ts` | Parser safety | Keep |
| LLM retries: 4, capped at 30 s | `server/_core/llm.ts` | Network resilience | Keep |
| Dify: 4 flows at once, 5 restarts, stale after 10 minutes | `server/dify-runner.ts` | Orchestration safety (the first is a setting, `DIFY_MAX_CONCURRENT`) | Make the other two settings |
| Self-heal schedule choices 6, 12 or 24 hours, off by default | `server/integration-health.ts` | Operations | Keep |
| Password minimum 12 characters | `server/_core/oauth.ts` | Security | Keep |

## Features named "fallback" (both opt-in, both off unless an administrator turns them on)

1. **Company key** (`ai.company_key_fallback`, `server/ai-accounts.ts`). When a person has no model key of their own, the administrator may let the company's key pay for their calls. It is stored as false until switched on, every call records who paid, and nothing is invented when it is off: the person is told to add a key.
2. **Muse built-in agent** (`server/muse-settings.ts`). When no Muse connector is configured, field dialogue uses the app's own grounded agent (database plus graph). It is a different route to the same governed agent, not a substitute answer.

## Hard-coded on purpose

- **Apex and Vanguard demonstration audits** (`server/demo-apex.ts`, `server/demo-vanguard.ts`). They are the two demonstration cases (one failure, one success), marked Demo in the audit list, and stress tests are required to leave the real audit list unchanged.
- **Role definitions and the 16 permission areas** (`server/rbac.ts`) are seeded defaults that administrators can change; changes are versioned.
- **Regulatory references in skills** are bound to ingested eCFR provisions and refused at activation if they don't resolve.

## Small duplication to tidy

- The reviewer role list on the Operations screen (`client/src/components/assurance/Operations.tsx`) repeats role names the server already owns. It should read them from `/api/rbac`.
- The active ontology is still labelled `0.1-demo`. Renaming it changes a stored configuration key, so it should be renamed by a configuration change with a reviewer, not in code.

## AI decisions: verified in code

- Sign-offs, approvals, the reportable determination, notice signature and sending are refused for any agent or integration: `requireSignedInPerson` rejects every `connector:` principal (`server/part21-hitl.ts`), and the MCP tool says so in its own description.
- Separation of duties is enforced: the person who proposes a determination can't co-approve it.
- The model is told never to compute, extend or restart a statutory clock, and the clocks are computed by the case engine, not by the model.
- When the model provider fails, the response is "Provider unavailable; no AI recommendation issued", never a substitute.

## Regulatory change to watch

The NRC published a proposed rule on 24 September 2026 (91 FR 60702, docket NRC-2025-1138) that revises and republishes 10 CFR 21.21, consolidates 10 CFR 50.55(e) and 53.605 defect reporting into Part 21, changes the definitions of basic component, commercial grade item, dedication and dedicating entity, and removes the "initial notification by facsimile" requirement. Comments closed on 9 November 2026; the NRC's schedule shows a final rule in mid-2027. The case engine should be ready to hold two rule sets with effective dates, so open cases stay on the rule that applied when they were discovered.

## AI Exchange (the skills hub): same audit

- **Fallbacks:** none. Without Clerk keys the server answers "Sign-in isn't set up on this server yet" (503) rather than letting anyone in.
- **Hard-coded parameters that should become settings:**
  - Plan feature keys `premium` and `regulated` appear in admin and review drop-downs. They match Clerk Billing today, but they should be read from Clerk.
  - Scan limits: 5 MB a file, 25 MB an item and 400 files.
  - The list of well-known web domains the scanner doesn't flag.
- **Seeded data:** six top categories with sub-categories, four tag groups and four libraries. All of them can be edited from Admin.
- **Heuristics:** import category and tag suggestions are starting labels only. A reviewer confirms every one before anything is listed.
