# Part 21 Assurance OS method integration

**Status as of 2 December 2026.** The method map, governance header, stage execution, stage gate decisions and stage-level evidence acceptance are implemented against persisted records. The method pack itself remains a draft. Three stage governors and the paragraph ontology remain draft because qualified configuration approval is not configured.

This reference tells the assistant how to use the Part 21 audit skill with the Part 21 Assurance OS. It is not a replacement for the application's database records, the stage governors or the qualified human gate.

## 1. Licensing answer

**10 CFR Part 21 is not a license.** It is an NRC reporting and evaluation rule. It does not grant a license, certificate, permit or approval.

Part 21 imposes duties on entities within NRC jurisdiction:

- licensees and applicants
- their directors and responsible officers
- suppliers of basic components
- design-certification and standard-design applicants and holders

The license or approval comes from another part, such as 10 CFR 30, 40, 50, 52, 60, 61, 63, 70, 71 or 72. Part 21 attaches to the licensed activity or basic-component supply relationship.

**10 CFR 50 Appendix B is separate.** It contains the eighteen quality-assurance criteria. It is not part of Part 21. Appendix B applies to nuclear power plants and fuel reprocessing plants; other nuclear facilities may have different quality-assurance requirements.

**All of this work is nuclear-specific, but "nuclear" does not automatically mean "Part 21 applies."** Applicability is an entity-and-activity decision under 10 CFR 21.2. Section 21.7 contains exemptions, including the exemption for suppliers of commercial grade items to the extent that they supply commercial grade items. A nuclear-looking record is not automatically a Part 21 record.

### Pending rulemaking

The attached skill's note is accurate as of 2 December 2026. The NRC proposed rule **RIN 3150-AL45**, Docket **NRC-2025-1138**, "Regulatory Enhancements for Reactor Licensing, Decommissioning, and Operational Oversight" (91 FR 60702, 24 September 2026), proposes to:

- move 10 CFR 50.55(e) and 53.605 reporting into Part 21
- amend the definitions of basic component, commercial grade item, dedication, dedicating entity and notification
- replace the facsimile initial-notification route with an email option
- remove 10 CFR Part 76 from Part 21 scope

The comment period closed on 9 November 2026. The rule is **proposed, not final**. Audit against the rule in force and label any proposed-change effect as a pending regulatory change.

## 2. The eleven-stage method

The controlled method pack is `part21-audit-method@1.0.0`, status `draft`. It contains eleven stages and five phases.

| # | Stage | Expected phase | Governing skill | Governor status | Gate |
|---|---|---|---|---|---|
| 1 | Applicability and scope | scope | `part21-applicability` | active | G01-scope |
| 2 | Regulatory basis and obligations | scope | `p21-stage-02-regulatory-basis` | **draft — activation required** | G02-regulatory-basis |
| 3 | Audit design and independence | scope | `p21-stage-03-audit-design` | **draft — activation required** | G03-audit-design |
| 4 | Control and process mapping | evidence | `p21-stage-04-control-mapping` | **draft — activation required** | G04-control-map |
| 5 | Evidence acquisition and sufficiency | evidence | `evidence-intake` | active | G05-evidence-sufficiency |
| 6 | Traceability and genealogy | traceability | `trace-chain` | active | G06-trace-boundary |
| 7 | Supplier and external change oversight | traceability | `supplier-evaluation-transfer` | active; phase card differs, stage instance binds the governor | G07-supplier-transfer |
| 8 | Records, data integrity and retention | traceability | `appendix-b-records-audit` | active; phase card differs, stage instance binds the governor | G08-records-retention |
| 9 | Nonconformance evaluation and findings | findings | `finding-challenge` | active | G09-finding-approval |
| 10 | Reportability, notification and clocks | findings | `part21-notification` | active; phase card differs, stage instance binds the governor | G10-reportability |
| 11 | Corrective action, report, approval and closure | closure | `readiness-close` | active | G11-closure |

The five-phase rollup is:

| Phase | Stages | Meaning |
|---|---|---|
| Scope | 1–3 | Applicability, regulatory basis, audit design |
| Evidence | 4–5 | Control mapping, evidence acquisition |
| Traceability | 6–8 | Genealogy, supplier change, records |
| Findings | 9–10 | Finding approval, reportability and clocks |
| Closure | 11 | Corrective action, report, approval, closure |

The strongest design choice is the separation of Stage 9 from Stage 10. A finding can be real without being reportable. Stage 2 now has a governed draft, but the stage is blocked until a qualified reviewer activates it. The stage instance, not the five-phase card, is the authoritative governor binding.

## 3. Migration gaps

For the live `AUD-026` review:

- **17 active skill rows** = 8 stage governors + 8 sub-capabilities + 1 phase guide (`audit-phases`)
- **8 of 11 governors active**
- **3 governors are governed drafts, not active:** `p21-stage-02-regulatory-basis`, `p21-stage-03-audit-design`, `p21-stage-04-control-mapping`
- **0 unresolved phase-card mismatches:** the three phase-card differences at Stages 7, 8 and 10 are resolved by persisted stage instances that bind the actual governor. A phase card is a phase-level work surface, not a stage record.
- The parent method is a controlled method pack, not an active skill row
- The phase guide is still an active skill row
- All **11 stage instances** exist for `AUD-026`; Stage 1 is complete, the other ten are `not_started`. Stage instances bind the actual governor and gate.

Do not count the three draft governors as active rows. Do not substitute a sub-capability for a draft governor. Show the activation gap and disable the stage start.

## 4. Governance header rules

The governance header appears on every workspace screen. It must show:

- the audit scope
- the current stage and stage title, or `No stage gate selected` on the method-wide page
- the governing skill and version
- the human gate, eligible roles and segregation-of-duties requirement
- the clock state and whether it is computed on read, supervised or written by the durable worker
- the graph node, edge and temporal-event counts
- the evidence count and whether stage evidence decisions are recorded
- a next action and a link to the method map

Rules:

1. **Never label a method-wide page as a human gate.** The method page says `No stage gate selected`; gate decisions belong to the stage work surface.
2. **Never present a phase card as a stage record.** A phase card at 100% is `gate_pending`, not stage completion.
3. **Never present a persona as permission.** A persona lens is not an approval role.
4. **Never hide a missing governor.** Show `Not configured` and disable the governing-skill action.
5. **Never claim stage completion** from a phase card. Read the stage instance and the gate record.
6. **Do not truncate the governing skill or gate label.** Let the header values wrap; the gate wording is part of the control.

## 5. API contract

Read the method map from:

```text
GET /api/part21/method?auditId=AUD-026
```

The response is read-only and database-backed. It includes:

- `readOnly: true`
- `method.status` (`draft` or `active`)
- `stages` (11)
- `phaseRollup` (5)
- `governors` and `governance.missingGovernorIds`
- `governance.phaseMisalignedGovernors`
- `citationResolution` and citation counts
- `graph` counts and ontology version
- `evidence` counts and `stageAttribution`
- `clock` cases and open branches
- `currentStage` with `humanGate` and `gate`

Do not infer stage completion from `currentStage`. The current stage is derived from persisted stage instances and their gate decisions, not from a phase percentage. A phase card at 100% is `gate_pending`, not a completed stage.

The operations workspace adds these database-backed endpoints:

```text
GET  /api/part21/operations?auditId=AUD-026&type=evaluation
GET  /api/part21/operations/:type/:id?auditId=AUD-026
POST /api/part21/operations
POST /api/part21/operations/:type/:id/transition
GET  /api/part21/operations/:type/:id/export?auditId=AUD-026
GET  /api/part21/stages?auditId=AUD-026
POST /api/part21/stages/initialize
POST /api/part21/stages/:stage/start
POST /api/part21/stages/:stage/evidence
POST /api/part21/stages/:stage/gate
GET  /api/part21/program-dashboard?auditId=AUD-026
GET  /api/part21/rules?auditId=AUD-026
GET  /api/part21/citations?auditId=AUD-026
GET  /api/part21/regulatory-graph
GET  /api/part21/clock-worker
POST /api/part21/clock-worker/run
```

`POST /api/part21/operations` writes a revisioned domain record and an immutable assurance event. `POST /api/part21/stages/:stage/gate` requires an eligible role, a written rationale and segregation of duties; an administrator override is recorded explicitly. `GET /api/part21/operations/:type/:id/export` returns an `.xlsx` checklist, inspection-readiness workbook or `.docx` evaluation memo, notification package, independent-review log, audit report or generic controlled record summary generated from the persisted record. It never adds a signature or approval.

## 6. Crosswalk: skill modes to application stages

This crosswalk is guidance for using the audit skill with the application. The stage governor remains authoritative.

| Skill mode | Primary application stages | Boundary |
|---|---|---|
| 1. Program Audit | 1–4, 8, 11 | The program audit tests the whole method; it does not create stage records. |
| 2. Deviation Evaluation | 5, 6, 9, 10 | The evaluation supports evidence, traceability, finding and reportability decisions. |
| 3. Clock / Timeline | 10; discovery input at 5 | Clocks are computed from recorded facts, not from opening a card. |
| 4. NRC Notification Draft | 10 | The responsible officer decides; the skill drafts. |
| 5. Procurement Flowdown Review | 7 | Supplier and purchaser obligations, not a generic contract review. |
| 6. CGD Package Review | 6, 7 | Critical characteristics and dedication trace. |
| 7. Inspection Readiness | 3, 8, 11 | Independence, records and closure readiness. |
| 8. Design-Change Screen | 4, 6 | Control mapping and design-interface trace. |
| 9. Independent Review | 9 and every gate | Challenges the work; cannot approve the gate. |
| 10. Compliance Dashboard | Method-wide | Reporting view; not a stage. |
| 11. Rules Reference | 2, 10 | Citation lookup; not a legal interpretation. |

## 7. Data and integrity rules

- All operational data must come from the database or the controlled method pack. Do not use fixtures, demo records, hard-coded counts or a local fallback.
- The method pack is a draft. The UI must label it as draft and must not show an approval that does not exist.
- The active ontology (`0.1-demo`) does not admit `Provision` or `Obligation`, and it has no `Finding→Provision` relation. A draft `0.3` ontology adds those classes and relations, but it is not active. The projection code is Provision-aware: when a governed revision admits `Finding→Provision` and `Provision→Regulation`, it writes `Provision` nodes, root `Regulation` nodes and `partOf` edges, and links finding citations to the Provision. `GET /api/part21/regulatory-graph` still reports `canProject: false` on the active 0.1 ontology until a qualified configuration reviewer activates 0.3. Do not claim that an agent traverses from a finding to a provision before that gate is cleared.
- Agents are event- and phase-oriented facilitators. They do not yet carry `stageBindings`, `stageId`, `capabilityId` or `gateId`. Do not claim stage-bound agent execution.
- The citation normalizer resolves exact paragraphs, maps a narrower unpublished paragraph to its published ancestor, labels external rules and guidance, and leaves unresolved claims unresolved. It does not prove applicability, interpretation, implementation or reportability.
- Evidence is registered audit-wide. Stage instances record evidence decisions with the evidence ID, revision, decision, rationale and actor; the dashboard does not convert those decisions into a stage-level evidence percentage.
- The durable clock worker scans the latest immutable deadline revision, writes idempotent reminder and overdue notices, and records a heartbeat in `part21_clock_worker_heartbeats`. A notice is not a notification to the NRC.
- The business calendar is read from the controlled `clock_policy` configuration `part21-business-calendar`. The seeded 1.0.0 policy is a draft and is labelled `not-approved-for-reliance`; working-day deadlines remain provisional until the client supplies its site calendar and a qualified reviewer activates the policy.
- The rules reference serves an exhaustive 21.1–21.62 appendix from the controlled `regulatory_baseline` configuration `part21-coverage-appendix`. The appendix has 62 rows: 2 audited, 9 referenced, 1 not applicable, 1 out of scope, 48 no-section and 1 not covered. It is a draft reference baseline.
- The configuration review service is configured at server startup with database-backed authorization, qualification and evidence validators. It does not qualify anyone. A reviewer must be a named, non-synthetic person with a current access grant that references retained qualification evidence; a synthetic directory person is rejected by design.
- Independent-review assignment is limited to active people whose directory role is `independent_reviewer`, `quality`, `manager`, `legal` or `responsible_officer`. The server rejects a role mismatch and rejects the author, owner or assignee as reviewer.

## 8. Verification baseline

At the time of this integration:

- 248 tests pass across 30 files
- 11 method-specific tests pass
- 21 API contract probes pass; none return the SPA shell
- Live `AUD-026` contract: 11 stage instances, 8/11 active governors, 3 governed drafts, 0 unresolved phase-card mismatches, 34/36 exact + 2 external citations (0 unresolved), 1 completed stage, 10 not started, 9 audit-wide evidence records, durable clock worker healthy, business calendar draft and not approved for reliance

Re-run the live verifier after any method or catalog change:

```bash
python3 /home/ubuntu/skills/part21-governed-method-builder/scripts/verify-method-contract.py \
  --base-url https://part21ops-l6crvfht.manus.space \
  --audit-id AUD-026
```

## 9. Application support required by the skill

The skill is broader than the method map. The method map describes the eleven-stage audit; the skill supplies eleven task modes and the outputs those tasks need. The application now persists the mode-specific records and controlled outputs. The table records what is verified and what remains a named external dependency.

Do not add a card or a button for a mode unless its record type and write path exist. A disabled control with a truthful "not configured" explanation is acceptable; a control that opens an empty shell is not.

| Skill capability | Verified implementation | Remaining dependency |
|---|---|---|
| 1. Program audit | `audit_program` record, scope, sampling plan, `checklist` record with lines and completion, audit report `.docx` export | None for the record path. A10 branding is a client template decision. |
| 2. Deviation evaluation | `evaluation` record with G1–G10 gates, determination, SSH rationale, evaluator and reviewer, memo export with blank signature lines | Qualified e-signature is a deployment control; the application does not fabricate signatures. |
| 3. Clock / timeline | Durable worker, heartbeat, idempotent notices, deadline revisions, manual pass, persisted calendar policy | Calendar activation requires the client’s site timezone, working weekdays and holidays plus a qualified reviewer. |
| 4. NRC notification draft | `notification` record, 21.21(d)(4) completeness, responsible-officer approval with named approver and rationale, submission evidence, purchaser notification, package export | Final reportability and submission remain qualified human decisions. |
| 5. Procurement flowdown review | `procurement_review` record with PO clause matrix, sample and flowdown evidence | Supplier ERP/Salesforce connection remains `configure_later`. |
| 6. CGD package review | `cgd_package` record with safety function, critical characteristics and acceptance methods | Supplier data connection remains `configure_later`. |
| 7. Inspection readiness | `inspection_readiness` record, IP 36100 area model, document-request and interview fields, scored heat map, workbook export | None for the record path. |
| 8. Design-change screen | `design_change` record with affected SSCs, safety classification and Part 21 impact determination | None for the record path. |
| 9. Independent review | `independent_review` record, reviewer queue, named active reviewer, segregation check, round and two-round disposition, review log export | Reviewer qualification evidence must exist in the directory; the application rejects an unqualified or author-reviewer assignment. |
| 10. Compliance dashboard | Program dashboard with source lineage and drill targets for every tile | None. It is deliberately separate from audit readiness. |
| 11. Rules reference | Rules tab, 119 Part 21 provisions and 42 Appendix B provisions, 62-section coverage appendix, 18 Appendix B criteria, external guidance metadata, source-as-of provenance | None for the reference. It is not a legal interpretation. |
| Cross-cutting: skill execution | Skill contracts, agent routes, grounded context packet, per-run logs and human-gate handoff | A production LLM endpoint must be approved and configured. |
| Cross-cutting: stage execution | `stage_instance`, `stage_gate`, stage evidence decisions, start blocked on an inactive governor, audit-wide rollup, 11 instances for `AUD-026` | Three governors await qualified activation. |
| Cross-cutting: regulation graph | Regulatory snapshots, citation resolver, draft `Provision`/`Obligation` ontology 0.3, honest `canProject:false` | Active ontology activation requires a qualified configuration reviewer. |
| Cross-cutting: evidence attribution | Stage evidence decisions with evidence ID, revision, decision, rationale and actor; audit-wide evidence register | None for the record path. |
| Cross-cutting: output generation | Checklist `.xlsx`, evaluation memo `.docx`, notification package `.docx`, audit report `.docx`, review log `.docx`, inspection workbook `.xlsx`, generic record summary `.docx` | PDF rendering is available through the existing report/print path. |
| Cross-cutting: access and records | RBAC with `responsible_officer` and `independent_reviewer`, named people, immutable audit events, evidence custody | Retention enforcement and legal hold are deployment records controls, not yet enforced by a scheduler. |

The shortest honest path was not eleven new pages. It was six new record types (audit program and checklist, evaluation, notification, procurement review, CGD package, independent review), three cross-cutting capabilities (stage execution and gating, paragraph-level regulation graph, durable clocks), and output generation that writes those records into the existing document and report surfaces. All six record types and two of the three cross-cutting capabilities are implemented and verified; the paragraph-level regulation graph is implemented but cannot be activated without qualified configuration approval.

This reference is a scope and method description, not legal advice.
