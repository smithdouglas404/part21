# Part 21 Assurance OS method integration

**Status as of 2 December 2026.** The read-only method map and governance header are implemented. The method pack is a draft. Stage execution, stage gate decisions and stage-level evidence acceptance are not implemented.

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
| 2 | Regulatory basis and obligations | scope | `p21-stage-02-regulatory-basis` | **missing** | G02-regulatory-basis |
| 3 | Audit design and independence | scope | `p21-stage-03-audit-design` | **missing** | G03-audit-design |
| 4 | Control and process mapping | evidence | `p21-stage-04-control-mapping` | **missing** | G04-control-map |
| 5 | Evidence acquisition and sufficiency | evidence | `evidence-intake` | active | G05-evidence-sufficiency |
| 6 | Traceability and genealogy | traceability | `trace-chain` | active | G06-trace-boundary |
| 7 | Supplier and external change oversight | traceability | `supplier-evaluation-transfer` | active, **phase mismatch** | G07-supplier-transfer |
| 8 | Records, data integrity and retention | traceability | `appendix-b-records-audit` | active, **phase mismatch** | G08-records-retention |
| 9 | Nonconformance evaluation and findings | findings | `finding-challenge` | active | G09-finding-approval |
| 10 | Reportability, notification and clocks | findings | `part21-notification` | active, **phase mismatch** | G10-reportability |
| 11 | Corrective action, report, approval and closure | closure | `readiness-close` | active | G11-closure |

The five-phase rollup is:

| Phase | Stages | Meaning |
|---|---|---|
| Scope | 1–3 | Applicability, regulatory basis, audit design |
| Evidence | 4–5 | Control mapping, evidence acquisition |
| Traceability | 6–8 | Genealogy, supplier change, records |
| Findings | 9–10 | Finding approval, reportability and clocks |
| Closure | 11 | Corrective action, report, approval, closure |

The strongest design choice is the separation of Stage 9 from Stage 10. A finding can be real without being reportable. The weakest point is Stage 2: no governor exists for the regulatory basis, yet every later citation, control and evidence test depends on it.

## 3. Migration gaps

For the live `AUD-026` review:

- **17 active skill rows** = 8 stage governors + 8 sub-capabilities + 1 phase guide (`audit-phases`)
- **8 of 11 governors active**
- **3 governors missing:** `p21-stage-02-regulatory-basis`, `p21-stage-03-audit-design`, `p21-stage-04-control-mapping`
- **3 phase mismatches:** `supplier-evaluation-transfer` (Stage 7), `appendix-b-records-audit` (Stage 8), `part21-notification` (Stage 10)
- The parent method is a controlled method pack, not an active skill row
- The phase guide is still an active skill row
- Only **Stage 1** has a phase card bound to its actual stage governor; the other four phase cards bind a sub-capability or a governor from another stage

Do not count the three missing governors as active rows. Do not substitute a sub-capability for a missing governor. Show the gap.

## 4. Governance header rules

The governance header appears on every workspace screen. It must show:

- the audit scope
- the current stage and stage title, or `No stage gate selected` on the method-wide page
- the governing skill and version
- the human gate, eligible roles and segregation-of-duties requirement
- the clock state and whether it is computed on read or supervised
- the graph node, edge and temporal-event counts
- the evidence count and whether stage attribution is recorded
- a next action and a link to the method map

Rules:

1. **Never label a method-wide page as a human gate.** The method page says `No stage gate selected`; gate decisions belong to the stage work surface.
2. **Never present a phase card as a stage record.** A phase card at 100% is `gate_pending`, not stage completion.
3. **Never present a persona as permission.** A persona lens is not an approval role.
4. **Never hide a missing governor.** Show `Not configured` and disable the governing-skill action.
5. **Never claim stage completion** when stage attribution is `not-recorded`.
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

Do not infer stage completion from `currentStage`. It is a derived stage from the furthest active phase, not a persisted stage run.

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
- The graph currently has evidence, control, finding, audit, change, product and supplier nodes. It does not yet have `Regulation`, `Provision`, `Requirement` or `Obligation` nodes. Do not claim that an agent traverses from a finding to a provision.
- Agents are event- and phase-oriented facilitators. They do not yet carry `stageBindings`, `stageId`, `capabilityId` or `gateId`. Do not claim stage-bound agent execution.
- The citation resolver proves exact provision existence in the ingested snapshot. It does not prove applicability, interpretation, implementation or reportability. The live card-activation path does not yet call the fail-closed assertion.
- Evidence is audit-wide; stage attribution is not recorded. Do not fabricate a per-stage evidence count.

## 8. Verification baseline

At the time of this integration:

- 234 tests pass across 29 files
- 11 method-specific tests pass
- 21 API contract probes pass; none return the SPA shell
- Live `AUD-026` contract: 11 stages, 8/11 governors, 3 missing, 3 phase mismatches, 26/26 citations, graph 20/9/26, 9 audit-wide evidence records, current stage 9 `gate_pending`

Re-run the live verifier after any method or catalog change:

```bash
python3 /home/ubuntu/skills/part21-governed-method-builder/scripts/verify-method-contract.py \
  --base-url https://part21ops-l6crvfht.manus.space \
  --audit-id AUD-026
```

## 9. Application support required by the skill

The skill is broader than the read-only method map. The method map describes the eleven-stage audit; the skill supplies eleven task modes and the outputs those tasks need. The application currently supports the method view and several surrounding records, but it does not persist most mode-specific outputs.

Do not add a card or a button for a mode until its record type and write path exist. A disabled control with a truthful "not configured" explanation is acceptable; a control that opens an empty shell is not.

| Skill capability | What exists now | What must be built | Priority |
|---|---|---|---|
| 1. Program audit | Audit workspace, findings, evidence register, controlled-document register, readiness report | Audit-program record, checklist instance, sampling plan, completed checklist, A10 report template, linkage from findings to checklist lines | P1 |
| 2. Deviation evaluation | `part21_cases`, case facts, case events, deadlines, findings and graph context | G1–G10 evaluation record, determination, substantial-safety-hazard rationale, evaluation memo, evaluator and reviewer signatures | P0 |
| 3. Clock / timeline | Case, deadline, outbox and notice tables; a computed-on-read method view | A live durable clock binding for the displayed case, calendar approval, escalation, and proof that a worker actually fires the notice | P0 |
| 4. NRC notification draft | No notification package record | 21.21(d)(4) element-completeness record, draft notification, responsible-officer approval, submission evidence, purchaser-notification record | P0 |
| 5. Procurement flowdown review | Supplier and product graph nodes; supplier exposure views | Procurement-review record, PO clause matrix, sample plan, sub-tier flowdown evidence, CFSI and CoC checks | P1 |
| 6. CGD package review | Product and supplier graph; Appendix B citations | CGD package record, safety function, critical characteristics, acceptance methods, sampling basis, dedicating-entity responsibility | P1 |
| 7. Inspection readiness | Readiness dashboard, findings, evidence, documents | IP 36100 area model, document-request log, interview record, scored heat map, mock-inspection report | P2 |
| 8. Design-change screen | Change nodes, graph events, affected products | Design-change record, affected SSC list, safety-classification check, Part 21 impact determination | P2 |
| 9. Independent review | Finding-challenger agent and human gates | Reviewer assignment, verdict, comment log, two-round disposition, segregation-of-duties enforcement, reviewer qualification | P1 |
| 10. Compliance dashboard | Command-center widgets and readiness reporting | Program-level dashboard sourced from evaluations, clocks, notifications, procurement, CGD and findings; every tile drillable to its records | P1 |
| 11. Rules reference | 119 Part 21 provisions and 42 Appendix B provisions; citation coverage API | Rules tab, clause-to-checklist mapping, pending-rule watch, paragraph-level citation display, source-as-of provenance | P1 |
| Cross-cutting: skill execution | Skill contracts, five agent routes, grounded context packet | Generic mode runner, per-run skill and stage binding, tool permissions, output record, run log, human-gate handoff | P0 |
| Cross-cutting: stage execution | Read-only method map; no stage-run or gate-decision tables | Stage instance, stage evidence acceptance, gate decision, stage status, audit-wide rollup | P0 |
| Cross-cutting: regulation graph | Regulatory snapshots and citation resolver | `Regulation`, `Provision`, `Requirement` and `Obligation` nodes with edges to findings, evaluations and controls | P1 |
| Cross-cutting: evidence attribution | Audit-wide evidence register with `stageAttribution: not-recorded` | Stage and gate attribution, acceptance decision, sufficiency test, evidence-to-checklist-line link | P0 |
| Cross-cutting: output generation | Readiness report, document register, evidence download | Checklist .xlsx generation, evaluation memo, notification package, audit report .docx/PDF, review log | P1 |
| Cross-cutting: access and records | RBAC, named people, audit events, evidence custody | Responsible-officer and independent-reviewer roles, e-signature, retention schedule enforcement, legal hold | P1 |

The shortest honest path is not eleven new pages. It is six new record types (audit program and checklist, evaluation, notification, procurement review, CGD package, independent review), three cross-cutting capabilities (stage execution and gating, paragraph-level regulation graph, durable clocks), and output generation that writes those records into the existing document and report surfaces.

This reference is a scope and method description, not legal advice.
