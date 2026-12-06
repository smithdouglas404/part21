# Part 21 Assurance OS: Technical Guide

Version: December 2026 (Beta). For engineers, operators and enterprise IT teams who deploy, configure, integrate or review the application. Read the User Manual (`docs/USER-MANUAL.md`) for how people use it.

---

## Contents

1. Architecture at a glance
2. Services and where they run
3. Code layout
4. Data model
5. Multi-tenancy: organizations and data separation
6. Identity, sign-in and access control
7. Plans, the Beta agreement and entitlements
8. Identity verification (Didit) and location controls
9. The Part 21 case engine and clocks
10. Rule-set versioning and the regulatory watch
11. The knowledge graph, ontology and RDF
12. AI: grounding, guardrails, keys and cost
13. Nasiko (agent gateway) and the MCP server
14. Dify (case-flow orchestration)
15. The skills library (AI Exchange)
16. Configuration reference (environment variables)
17. Administrator settings stored in the database
18. API reference (by area)
19. Testing
20. Deployment and operations
21. Packaging for enterprises: container and wiring guide
22. Security notes
23. Known limits and decisions

---

## 1. Architecture at a glance

```
 Browser (React SPA + static pages)
   │  HTTPS, session cookie (two-step sign-in)
   ▼
 part21-app (Node 22, Express, tRPC)  ── MCP server (/mcp, 50 tools) ◄── Nasiko gateway ◄── agents
   │                │                 ── A2A endpoint (/a2a)          ◄── Nasiko
   │                ├─ MySQL: domain records, graph, events, settings, tenancy, identity
   │                ├─ Temporal (in-container): durable Part 21 clock workflows
   │                ├─ Dify (separate services): case-flow orchestration over MCP (private network)
   │                ├─ Nasiko: per-person model keys, model calls, FinOps, tool rules
   │                ├─ AI Exchange: governed skills (MCP, sealed service key)
   │                ├─ Didit: identity verification and IP risk (HTTPS API)
   │                ├─ Clerk: Google / email-code sign-in with required MFA
   │                └─ eCFR and Federal Register APIs (read only)
```

Design rules that hold throughout the code:

- **No invented data and no silent fallback.** A missing dependency produces an explicit error that says what to do next (`SetupError` with `fix` steps), not a substitute value.
- **People decide.** Every regulatory decision path refuses connector (agent or integration) principals and enforces separation of duties.
- **Everything versioned and fingerprinted.** Configuration revisions, ontology, rule sets, skills, the agreement and exports carry SHA-256 fingerprints.

---

## 2. Services and where they run

Production runs in one Railway project ("Part 21 Assurance OS"):

| Service | Role |
|---|---|
| `part21-app` | The application (Express API, SPA, MCP server, Temporal worker sidecar) |
| `MySQL` | The application's database |
| `nasiko` (+ `gateway`, `otel-collector`, `loki`, `tempo`) | Agent gateway, model routing, observability |
| `api`, `web`, `worker`, `worker-beat`, `plugin-daemon`, `sandbox`, `ssrf-proxy`, `postgres`, `redis`, `Redis`, `Postgres` | Dify and its dependencies |

The application reaches Dify and Nasiko on Railway's private network. The public address comes from `PART21_PUBLIC_URL` or, when that isn't set, from Railway's own `RAILWAY_PUBLIC_DOMAIN`, so a fork always points at itself.

---

## 3. Code layout

```
client/                 React SPA (Vite) and static pages
  src/components/assurance/  Workspace screens (Admin, CaseWork, Graph, RuleSetUpdates, EngineeringSettings, PlanBanner…)
  public/               Static pages: login, me/plan, me/ai-keys, org/setup, beta/agreement, why, admin/*
server/
  _core/                Express bootstrap (index.ts), sign-in (oauth.ts), MFA (mfa.ts), Nasiko (nasiko.ts), public URL
  access-control.ts     Principal resolution, grants, tenancy scoping, write blocking
  tenancy.ts            Organizations, members, invitations, Beta agreement
  tenancy-routes.ts     /api/org, /api/beta, /public/beta-agreement.json, /public/differentiators.json
  identity.ts           Plans, entitlements, access policy, Didit, geolocation, sign-in gate
  identity-routes.ts    /api/me/plan, /api/me/identity/*, /api/admin/identity*, /webhooks/didit, /public/plans.json
  ruleset.ts            Rule-set versions, impact analysis, moves, daily regulatory watch
  ontology-store.ts     Governed ontology registry and validation
  ontology-rdf.ts       OWL/Turtle and N-Triples (graph and cases)
  graph-store.ts        Bitemporal graph projection
  part21-case.ts        Case facts, gates, clocks
  runtime-settings.ts   Engineering settings
  ai.ts, advisor.ts     Grounded AI and the advisor
  mcp.ts, mcp-protocol.ts  MCP server
  dify-runner.ts        Case-flow orchestration driver
shared/                 Code shared by client and server (process, roles, ontology base, MCP tool list)
content/                Governed content files: method, ontology additions, plans, Beta agreement, differentiators
docs/                   Documentation and skills (docs/skills/*/SKILL.md)
drizzle/                Users table migration
```

---

## 4. Data model

The authoritative store is MySQL.

| Table(s) | What they hold |
|---|---|
| `users`, `user_credentials`, `user_mfa` | Accounts, password hashes (scrypt), authenticator secrets (encrypted) and hashed recovery codes |
| `part21_user_profiles` | Requested and approved work roles |
| `part21_domain_records` | Audits, findings, evidence metadata, cases (`part21_case`), access grants, people, Kanban items: JSON payloads keyed by record type, id and audit |
| `part21_graph_nodes`, `_edges`, `_events`, `_revisions` | The bitemporal knowledge graph |
| `part21_controlled_configuration` | Governed configuration revisions: policy, ontology, method, clock policy, regulatory baseline, skills… (draft, active, retired; approver and SHA-256) |
| `part21_rulesets` | Rule-set manifests by id |
| `part21_app_settings` | Settings (engineering settings and history, access policy, rule watch, company key switch…) |
| `part21_organizations`, `part21_org_members`, `part21_org_invitations` | Tenancy |
| `part21_agreements` | Signed Beta agreements with the text snapshot and acknowledgements |
| `part21_identity_checks`, `part21_access_events` | Identity results and sign-in and check events |
| `part21_evidence_versions` | Evidence bytes and custody |
| Regulatory source tables | eCFR snapshots, provisions and originals |

Dates written with `UTC_TIMESTAMP()` are read back as UTC (`server/utc.ts`) whatever the server's time zone.

---

## 5. Multi-tenancy: organizations and data separation

**Model.** Logical tenants on shared infrastructure. Each organization is a row in `part21_organizations`; each person belongs to at most one (`part21_org_members`, role `admin` or `member`).

**The unit of separation is the audit.** Every audit an organization member creates carries `orgId` in its payload. Cases, evidence, findings, graph nodes, edges and events, Kanban items and rule-set pins are all keyed by audit, so scoping audits scopes everything.

**Enforcement** (`applyGrants` in `server/access-control.ts`), applied to every request:

- A member's audit scope = audits they own + audits granted to them + all audits of their organization + the demonstration audits.
- Audits belonging to **another** organization are removed from scope even if an old grant names them.
- Write scope = owned + granted + (for organization administrators) every audit of the organization. Demonstration audits are never writable.
- Every audit-scoped route calls `assertAuditPermission`, which checks this scope.

**Tests.** `server/tenancy-separation.test.ts` covers cross-organization reads, member versus administrator writes, stale foreign grants, people outside any organization, and demo write protection. The end-to-end test in development created two organizations and confirmed the second could not list, read cases of, read the portfolio of or export the graph of the first organization's audit (all 404).

**Shared versus per-organization.** The ontology, rule engine, governed configuration and demonstration audits are shared. Each organization has its own audits, graph slice, people, plan and agreement.

**Dedicated tenant.** The same code deployed with one organization gives an Enterprise customer its own deployment (section 21).

---

## 6. Identity, sign-in and access control

**Sign-in paths** (`server/_core/oauth.ts`):

- `POST /api/auth/login` (password) → never issues a session directly; returns `mfa: "verify"` or `mfa: "enroll"` with a 10-minute challenge token.
- `POST /api/auth/mfa/enroll` (first code, returns 8 recovery codes) and `POST /api/auth/mfa/verify` (code or recovery code) issue the session.
- `POST /api/auth/setup` (setup code or invitation) sets a password, then the same two-step flow.
- `POST /api/auth/clerk` verifies a Clerk session token (JWKS) and refuses a token whose `fva` claim shows no second factor. The Clerk instance requires an authenticator app and backup codes at sign-in and sign-up.

**TOTP** (`server/_core/mfa.ts`): RFC 6238, HMAC-SHA1, 6 digits, 30-second step, ±1 step tolerance, no reuse of a step, secret encrypted with `PART21_SECRETS_KEY`, recovery codes SHA-256 hashed and single use. Tested against the RFC test vectors.

**Every sign-in** passes `signInGate`: it records the sign-in, applies the access policy's country rules and VPN check, and sets the session length.

**Principal** (`resolveRequestPrincipal`): resolves the session or a connector bearer token, applies grants and tenancy, computes the entitlement, and sets `writeBlockedReason` when real records may not be changed. `assertAuditPermission(write)` throws that reason.

**RBAC** (`server/rbac.ts`): 16 permission areas and default roles (shop floor, tenant admin, manager, quality, responsible officer, independent reviewer, auditor, supplier, engineering, document control, regulatory, legal, observer). Organization administrators approve work roles for their members (`POST /api/org/members/:id/work-role`). The founder of an organization gets their requested role, or Assurance manager.

**Platform administrator** (`users.role = admin`) is the service operator, separate from organization administrators, and is exempt from the Beta agreement requirement.

---

## 7. Plans, the Beta agreement and entitlements

**Plans** live in `content/plans.v1.json` (catalog, Beta length, deletion period, liability cap, trust points). The plan belongs to the organization (`part21_organizations.plan`, `beta_started_at`, `beta_ends_at`). After `beta_ends_at` the effective plan is Free.

**Agreement** text lives in `content/beta-agreement.v1.json` (15 sections, each with body and confirmation text). Placeholders are filled from `PART21_PROVIDER_LEGAL_NAME`, `PART21_LEGAL_NOTICE_EMAIL`, `PART21_GOVERNING_LAW`, `PART21_LEGAL_VENUE` and the plans file. The rendered text's SHA-256 is the version a signature binds to; any change to the text or those variables requires re-signing. Until the four variables are set, the agreement can be read but not signed, and the error lists the fix.

**Signing** (`POST /api/beta/sign`): checks the version and fingerprint, that every section was acknowledged, the signer's full name and title; in one transaction creates the organization, the admin membership and the agreement record (text snapshot, acknowledgements, IP, country, user agent). The signed copy is served at `/api/beta/signed/:id`, visible to the organization's members and the platform operator.

**Entitlement** (`decide` in `server/identity.ts`), cached 15 seconds per person and cleared on any membership, plan or agreement change:

- Real records require a **current signed agreement** for the person's organization (always), unless they are the platform operator.
- When the administrator switches **enforcement on**, real records also require a paid plan (Beta, Professional, Enterprise), an approved and unexpired identity check, and an allowed location (or "flag" mode).
- Location "block" refuses the request altogether.

---

## 8. Identity verification (Didit) and location controls

**Didit** (`server/identity.ts`):

- `POST /api/me/identity/start` creates a session (`/v3/session/`, workflow `DIDIT_KYC_WORKFLOW_ID`, `vendor_data` = person id, callback `/me/plan.html?verified=1`).
- The result is always read from `GET /v3/session/{id}/decision/` with the API key. The webhook `/webhooks/didit` only names the session to refresh; its body is never trusted.
- Stored: status, decided date, expiry (re-verification months), document country, IP country, VPN and data-centre flags, sanctions (AML) status, risk warning codes. No images.
- The workflow used: ID document (OCR), passive liveness, face match, AML screening and device and IP analysis.

**Data residency.** Identity checks run in a Didit application in a U.S. data region dedicated to this product. Development and testing used a separate sandbox; it holds no real person's data.

**Location** (local, no data leaves the server): country from the DB-IP country database (`@ip-location-db/dbip-country-mmdb`, CC BY 4.0) read with `maxmind`, using the `X-Real-IP` address Railway's edge sets. VPN, Tor and data-centre detection at sign-in uses Didit's IP risk API when the policy asks for it.

**Policy settings** (Access policy & plans): enforcement on/off, allowed and blocked countries, VPN blocking, block or flag, re-verification months, sign-in length. Switching enforcement or VPN blocking on without Didit configured is refused with the fix steps.

---

## 9. The Part 21 case engine and clocks

`server/part21-case.ts` holds the case facts (`part21_case` records), the gates (applicability, discovery, evaluation, interim, officer receipt, reportability, transmission, records, closure) and the schedule. Each gate has a citation; each clock is computed by `computePart21Schedule` from recorded trigger facts and the declared business calendar (`server/part21-calendar.ts`). Working days come from the approved `clock_policy` configuration; an unapproved calendar is labelled "not approved for reliance". Temporal workflows (`server/temporal`) run durable clock reminders.

Guardrails: discovery can't be rewritten (no clock restart), closure requires a complete evaluation, the 21.21(b) referral closes only after purchasers are told, agents can't record decisions, and the proposer of a determination can't approve it.

---

## 10. Rule-set versioning and the regulatory watch

**Rule set** (`server/ruleset.ts`): the active revisions of `method`, `policy`, `clock_policy`, `regulatory_baseline`, `ontology`, `authorization_policy`, `audit_profile`, the latest Part 21 eCFR snapshot and `RULE_ENGINE_VERSION`. The id is `RS-` + the first 10 hex characters of the SHA-256 of those parts. Manifests are kept in `part21_rulesets`.

**Pins on a case**: `ruleSet.atOpen` (set at creation), `inForce`, `atClose` (frozen at closure), and a history of moves with who and why. The case's clocks use the business-calendar revision of its `inForce` rule set.

**Impact analysis** (`GET /api/rulesets/updates`, MCP `check_rule_updates`): current versus proposed rule set (active plus pending drafts), eCFR sections amended since the snapshot (`/api/versioner/v1/versions/title-10.json?part=21`), the newest Federal Register rules and proposed rules for 10 CFR Part 21, and for each open case the configuration changes with their effect, whether the eCFR snapshot differs, gates citing amended sections and decided gates to re-confirm. Closed cases are listed as keeping their version.

**Moving cases** (`POST /api/rulesets/move`): administrators, QA leads and responsible officers; reason required; closed cases refused; connector principals refused.

**Daily watch**: on start-up and every 24 hours the application runs the upstream check and raises an alert for new Federal Register documents or newly amended sections (the first run only learns what exists). Alerts appear on Rule-set updates and in `check_rule_updates`; administrators mark them reviewed.

**Agent skill**: `docs/skills/part21-rule-update-validator/SKILL.md` tells the Nasiko agent to run the check, validate each change against the regulation text, and brief a person. Code changes are not applied by agents: they ship as reviewed releases.

---

## 11. The knowledge graph, ontology and RDF

**Graph** (`server/graph-store.ts`): nodes, edges, events and append-only revisions with valid time and transaction time; queries take `asOf` (what was recorded by then) and `effectiveAt` (what was true then). Every node, edge and event is audit-scoped.

**Ontology** (`server/ontology-store.ts`): a governed configuration; the runtime requires an active revision with a recorded human approval and a valid SHA-256. Version 0.2.0 (`content/part21-ontology-additions.v0.2.0.json`) adds Organization, Licensee, Purchaser, DedicatingEntity, BasicComponent, CommercialGradeItem, Dedication, ProcurementDocument, Deviation, FailureToComply, Defect, SubstantialSafetyHazard, Part21Case, Evaluation, InterimReport, Determination, NrcNotification, PurchaserNotification, Deadline, Signoff, RegulatorySnapshot, Provision, RuleSetVersion and Skill, with 32 relationships, and removes nothing. Classes may declare `subClassOf`; the four definitions the proposed rule revises carry `definitionBasis` and `definitionVersion`. It is proposed as a draft (`POST /api/admin/ontology/propose-update`) and takes effect when a qualified reviewer approves it.

**RDF** (`server/ontology-rdf.ts`):

- `GET /api/ontology.ttl` (in force, with its approval status), `GET /api/ontology/proposed.ttl`: OWL in Turtle (classes, subclasses, object properties with domain, range and a `p21:temporal` flag, datatype properties).
- `GET /api/graph/triples?auditId=&asOf=&effectiveAt=&format=nt|ttl`: the audit's graph (each relationship as a triple and as a `p21:Assertion` carrying `validFrom`, `validTo`, `recordedAt`), temporal events, and the audit's Part 21 cases typed by the 0.2.0 classes (case, deviation, evaluation, determination, defect, interim report, notifications, deadlines with citations, rule-set versions and eCFR snapshots).
- IRIs are URNs (`urn:part21-assurance:…`), never tied to an installation's address.

---

## 12. AI: grounding, guardrails, keys and cost

**Grounding** (`server/ai.ts`): each answer is built from an audit-scoped packet: graph traversal proof, records, the governed skill with its revision and hash, policy results, regulation excerpts (eCFR text for the cited provisions) and precedent from earlier audits. If the regulation text or precedent can't be read, the packet carries `groundingGaps` and the model must say what it couldn't see.

**Guardrails**: the system prompt forbids inventing facts, clocks, approvals or compliance conclusions; answers are checked for unsupported citations, record ids and numbers; traces are immutable; answers go to a person with a Part 21 role for verification. Provider failure returns "Provider unavailable; no AI recommendation issued".

**Keys and cost**: model keys live in Nasiko, per person, encrypted. Every call is recorded with who, feature, model, tokens, cost and who paid. The company key is used only when an administrator turns it on.

**Engineering settings** (`server/runtime-settings.ts`, Admin → Engineering settings): longest AI answer (1,200 tokens), re-ask threshold (120 words, 0 = off), longest advisor answer (700 tokens), regulation excerpts per question (4) and their length (700 characters), precedent similarity (2 points), evidence limits (10 MB per file, 250 MB per audit, 50 MB and 100 files per person per day), Dify restarts (5) and stuck time (10 minutes). These are starting values; changes need a reason and are kept in a history. None decides compliance.

---

## 13. Nasiko (agent gateway) and the MCP server

**MCP server**: `POST /mcp` (Streamable HTTP JSON-RPC), 50 tools: search, ontology, temporal queries, regulatory traversal, policy, genealogy, readiness, Excel adapter, Kanban, case tools, knowledge tools and `check_rule_updates`. Write tools require an audit-scoped write principal; administrator tools require an administrator.

**Nasiko**: the application registers itself as an agent (agent card at `/.well-known/agent-card.json`, A2A at `/a2a`) and registers its MCP server as a connector with a **read-only** connect token. Tool rules: read tools allowed, write tools blocked, everything else asks. The AI Exchange is connected with a sealed service key. The application keeps Nasiko's tool catalog in step with its own (recreating the connector when tools are missing).

---

## 14. Dify (case-flow orchestration)

Dify runs the case flow; it reaches the MCP server on Railway's private network. The application's runner (`server/dify-runner.ts`) starts flows, restarts stuck or failed ones (engineering settings), and sweeps for flows that ended on a branch that no longer fits the case. The case flow is backed up daily and on change (last five kept) and can be restored from Admin → Dify.

---

## 15. The skills library (AI Exchange)

A separate service (`ai-exchange`) holds skills, agents, MCP servers and documents. Every uploaded or imported version is scanned (secrets, prompt injection, shell risks, licence) and approved by a person before it is listed. Agents reach it over MCP (`search_exchange`, `get_item`, `get_item_files`, `list_categories`).

---

## 16. Configuration reference (environment variables)

Set these on the `part21-app` service in Railway (or your container platform).

**Core**

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | MySQL connection (required) |
| `SESSION_SECRET` | Signs session cookies and two-step challenges (required) |
| `PART21_SECRETS_KEY` | 32 bytes, base64: encrypts stored secrets and authenticator keys (required) |
| `APP_ID` | Application id embedded in sessions |
| `PART21_PUBLIC_URL` | Public address; needed only for a custom domain (otherwise `RAILWAY_PUBLIC_DOMAIN`) |
| `PART21_SETUP_CODE` | Operator code allowing first-time password setup and resets |
| `PART21_SELF_SIGNUP` | `off` to require invitations for Google and email-code sign-in |
| `PORT`, `NODE_ENV` | Standard |

**Sign-in and identity**

| Variable | Purpose |
|---|---|
| `CLERK_PUBLISHABLE_KEY` | Google and email-code sign-in |
| `DIDIT_API_KEY`, `DIDIT_KYC_WORKFLOW_ID` | Identity verification and IP risk |

**Beta agreement**

| Variable | Purpose |
|---|---|
| `PART21_PROVIDER_LEGAL_NAME` | The operating company's legal name |
| `PART21_LEGAL_NOTICE_EMAIL` | Where legal and security notices go |
| `PART21_GOVERNING_LAW` | A U.S. state, for example `Georgia` |
| `PART21_LEGAL_VENUE` | Courts, for example `Fulton County, Georgia` |

**AI and agents**

| Variable | Purpose |
|---|---|
| `NASIKO_URL`, `NASIKO_PUBLIC_URL`, `NASIKO_ADMIN_USERNAME`, `NASIKO_ADMIN_PASSWORD`, `NASIKO_AGENT_JWT_SECRET`, `NASIKO_A2A_CREDENTIAL` | Nasiko gateway |
| `PART21_LLM_MODEL` | Optional model override (otherwise each person's chosen model) |
| `PART21_AI_DAILY_LIMIT`, `PART21_AI_MINUTE_LIMIT` | Per-person rate limits |
| `AI_EXCHANGE_MCP_URL`, `AI_EXCHANGE_SEALED_KEY` | Skills library connection |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_STT_MODEL` | Advisor voice |

**Orchestration and clocks**

| Variable | Purpose |
|---|---|
| `DIFY_URL`, `DIFY_PUBLIC_URL`, `DIFY_FLOW_APP_ID`, `DIFY_CASE_FLOW_KEY`, `DIFY_MAX_CONCURRENT` | Dify |
| `PART21_AUTO_SUPERVISE` | Start the clock worker and Temporal sidecar |
| `PART21_CLOCK_INTERVAL_MS`, `PART21_CLOCK_REMINDER_LEAD_MS`, `PART21_CLOCK_WORKER_ID`, `PART21_CALENDAR_TIMEZONE` | Clock worker |
| `TEMPORAL_*` | Temporal sidecar (set in the Dockerfile; container-internal) |

**Integrations**

| Variable | Purpose |
|---|---|
| `MUSE_ADMIN_BASE_URL`, `MUSE_ADMIN_TOKEN` | Muse field connector (app-wide sharing) |
| `PART21_ALERT_WEBHOOK_URL`, `PART21_ALERT_WEBHOOK_SECRET` | Outbound alert webhook |
| `STUDIO_GATEWAY_MODE`, `STUDIO_UPSTREAM_BASE_URL`, `STUDIO_UPSTREAM_OPENAPI_URL`, `STUDIO_BRIDGE_ACCESS`, `STUDIO_*` | Socra Studio sidecar |
| `EXCEL_ROOT` | Folder for local workbook import |
| `PART21_ONTOLOGY_CONFIG_ID` | Ontology configuration id (default `part21-assurance-ontology`) |

---

## 17. Administrator settings stored in the database

| Setting | Where it's changed |
|---|---|
| Engineering settings and their history | Admin → Engineering settings |
| Access policy | Access policy & plans |
| Organization plans | Access policy & plans → Organizations |
| Company key switch | Company AI key |
| Rule watch state | Rule-set updates (alerts) |
| Governed configuration (policy, calendar, ontology, method, skills…) | Admin → Configuration (draft → review → activate, with qualified reviewers) |
| Voice | Advisor voice |

---

## 18. API reference (by area)

All `/api` routes need a signed-in session or a connector bearer token, except `/api/auth/*`, `/api/health`, `/api/platform/config.js`, `/api/v1/openapi.json` and `/api/public/roles`. Cookie-authenticated changes require a same-origin request. `/public/*`, `/webhooks/didit` and `/.well-known/*` are outside `/api`.

- **Sign-in**: `/api/auth/login`, `/api/auth/setup`, `/api/auth/clerk`, `/api/auth/mfa/enroll`, `/api/auth/mfa/verify`.
- **Me**: `/api/me/plan`, `/api/me/identity/start`, `/api/me/identity/refresh`, `/api/me/ai-keys` (+ `/test`, `/:id/default`), `/api/me/ai-usage`, `/api/me/profile`, `/api/me/muse`.
- **Organization**: `GET /api/org`, `POST /api/org/invite`, `/api/org/members/:id/role`, `/api/org/members/:id/work-role`, `/api/org/members/:id/remove`, `/api/org/invitations/:id/revoke`, `/api/org/invitations/:id/accept`, `GET /api/org/roles`.
- **Beta**: `GET /public/beta-agreement.json`, `POST /api/beta/sign`, `GET /api/beta/signed/:id`, `GET /public/plans.json`, `GET /public/differentiators.json`.
- **Platform admin**: `/api/admin/identity`, `/api/admin/identity/policy`, `/api/admin/identity/plan`, `/api/admin/organizations`, `/api/admin/users*` (incl. `/reset-mfa`), `/api/admin/runtime-settings*`, `/api/admin/ontology/propose-update`, `/api/admin/ai-company-key*`, `/api/admin/ai-usage(.csv)`, `/api/admin/dify*`, `/api/admin/nasiko/*`, `/api/admin/health*`, `/api/admin/rbac*`, `/api/admin/voice`.
- **Audits and records**: `/api/domain/audits`, `/api/domain/portfolio`, `/api/evidence/*`, `/api/documents*`, `/api/kanban*`, `/api/people`, `/api/access/grants*`.
- **Part 21**: `/api/part21/cases*`, `/api/part21/casework/:caseId/*` (evaluation, signoff, notice prepare/sign/sent, close, close-referred, purchasers-told, export), `/api/part21/observations*`, `/api/part21/operations*`, `/api/part21/method`, `/api/part21/stages*`, `/api/part21/rules`, `/api/part21/citations`, `/api/part21/clock-worker*`, `/api/part21/audit-export.json`.
- **Rule sets**: `/api/rulesets`, `/api/rulesets/updates`, `/api/rulesets/move`, `/api/rulesets/watch/run`, `/api/rulesets/watch/dismiss`.
- **Graph and ontology**: `/api/graph/context`, `/api/graph/export`, `/api/graph/triples`, `/api/graph/store/status`, `/api/ontology.ttl`, `/api/ontology/proposed.ttl`, `/api/ontology/update`.
- **Configuration**: `/api/configuration/catalog`, `/api/configuration/drafts`, `/api/configuration/diff`, `/api/configuration/:operation`.
- **AI**: `/api/ai/ask`, `/api/ai/verification`, `/api/ai/tool-calls`, `/api/advisor/*`.
- **Governance**: `/api/hitl/*`, `/api/governance/*`, `/api/approvals/*`, `/api/reports/*`, `/api/alerts/*`.
- **Regulatory**: `/api/regulatory/*`, `/api/policy/*`.
- **Agents**: `/mcp`, `/api/mcp/tools`, `/api/mcp/call`, `/a2a`, `/.well-known/agent-card.json`, `/.well-known/integration-public-key.json`.

---

## 19. Testing

- **Unit and integration**: `npx vitest run` (57 files, 504 tests at the time of writing, all passing). Notable suites: MFA against RFC 6238 vectors; plans, agreement and identity rules; tenancy separation; ontology merge and RDF validity (parsed with `n3`); public address and setup errors; clock citations against the regulation text; policy, RBAC, MCP policy, evidence vault limits.
- **End to end** (development): Playwright against a local copy with a local MySQL, on desktop (1366×900) and phone (390×844): two-step enrolment and verification, recovery codes and replay refusal, Beta agreement section by section, organization creation, invitations, role changes, work-role approval, audit creation and cross-organization refusal, identity verification against the Didit sandbox with a simulated decision, location block from a non-allowed country, plan gating, rule-set check and moves, engineering settings with reason validation, ontology proposal, RDF export, and every new page for script errors and horizontal overflow.
- **Live checks** after each deploy: public pages on desktop and phone, protected routes refusing unauthenticated calls, Nasiko catalog in step.

---

## 20. Deployment and operations

- **Build**: Dockerfile (Node 22, pnpm, `pnpm build`, Temporal CLI). Pushing to `main` deploys `part21-app` on Railway.
- **Start**: `scripts/start-stack.sh` (application plus Temporal sidecar when `PART21_AUTO_SUPERVISE=true`).
- **Health**: `/api/health`, Admin → Service health, `/admin/health.html`; optional self-heal schedule (off by default).
- **Logs**: Railway deploy logs; look for `[Nasiko]`, `[rule-watch]`, `[identity]`, `[tenancy]`, `[Auth]` prefixes.
- **Backups**: MySQL (Railway backups) and the Dify case-flow backups (last five).
- **Rotating secrets**: changing `PART21_SECRETS_KEY` makes stored secrets and authenticator keys unreadable; people would need to set up two-step again. Rotate with a planned re-encryption.

---

## 21. Packaging for enterprises: container and wiring guide

**Self-contained container** (for a customer's own network): the application image plus MySQL, Nasiko and Dify, using the same variables (section 16). Model calls can point at the customer's own provider or a local model through Nasiko. Configure one organization; the tenancy model then gives one tenant.

**Wiring guide for enterprises with their own services**:

1. Provision MySQL 8 and set `DATABASE_URL`.
2. Generate `SESSION_SECRET` and `PART21_SECRETS_KEY`; set `PART21_PUBLIC_URL`.
3. Sign-in: their identity provider through Clerk (SAML or OIDC) with MFA required, or the built-in password plus authenticator.
4. Identity verification: their Didit application (or skip and rely on their own HR identity proofing, documented in their QA program) and the access policy.
5. AI: deploy Nasiko, add their model provider, set the `NASIKO_*` variables.
6. Orchestration: deploy Dify, import the case flow, set the `DIFY_*` variables.
7. Skills: connect their AI Exchange, or none.
8. Approve the governed configuration (business calendar, ontology, policy) with their qualified reviewers.
9. Ingest the eCFR snapshot of Part 21 and review it.

---

## 22. Security notes

- Two-step sign-in for every person; two-step challenge tokens can't be used as sessions.
- Passwords scrypt-hashed; authenticator secrets AES-256-GCM encrypted; recovery codes hashed.
- Same-origin requirement for cookie-authenticated changes; API never returns HTML errors; unknown `/api` routes return JSON 404.
- Agent and integration tokens are scoped, can be read-only, and are refused for decisions.
- Identity images never stored; Didit decisions fetched with the server's key.
- Location from a local database; no visitor data sent to a geolocation service.
- Every organization's data scoped by audit; automated separation tests.
- Setup errors return the fix steps, never secrets.

---

## 23. Known limits and decisions

- **U.S. identity region**: identity checks go live when Didit's U.S. data region opens; until then enforcement stays off and the setup step shows "Later".
- **Beta agreement legal details**: signing opens once the four `PART21_*` legal variables are set; counsel review of the agreement text is recommended before broad release.
- **Ontology approval**: the knowledge graph requires an approved ontology revision; 0.2.0 is ready to propose.
- **Checkout**: Professional and Enterprise show "Coming soon"; the platform operator sets an organization's plan directly for pilots.
- **Business calendar**: shared by all organizations today; per-organization calendars are a future configuration.
- **Code updates**: shipped as reviewed releases, never applied by an agent.
