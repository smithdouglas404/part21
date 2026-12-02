# Part 21 Method Map: Stage Table and Migration Review

**Reviewed:** 2 December 2026  
**Application:** Part 21 Assurance OS, audit `AUD-026`  
**Review basis:** live `/api/part21/method?auditId=AUD-026`, `/api/nuclear/skills`, `/api/kanban?auditId=AUD-026`, `/api/graph/context?auditId=AUD-026`, and the controlled ontology configuration.  
**Status:** The read-only method map and governance header are implemented and verified. The method pack is a draft, the stage execution model is not implemented, and the migration is incomplete. This review is not a legal opinion or a compliance certification.

---

## 1. Verdict

The eleven-stage design is coherent. It separates the decisions that most audit tools collapse: applicability from regulatory basis, audit design from control mapping, evidence from traceability, supplier change from records, and findings from reportability. The five-phase rollup is a sensible executive layer over the eleven stages.

The migration is not complete. Eight of eleven stage governors are active. Three governors do not exist. Three active governors carry the wrong phase. The parent method is a controlled method pack, not an active skill row. The phase guide is still an active skill row. Most importantly, only one of the five persisted phase cards binds the governor of the stage it is being used to explain.

The read-only map does not hide those facts. It labels missing governors, disables their actions, shows phase mismatches, identifies the phase card's actual skill binding, and states that stage completion, gate decisions and stage-level evidence acceptance are not recorded. That honesty is the main reason the map is safe to demonstrate.

---

## 2. Stage-table review

The stage table contains eleven stages and five phases. Every stage has a purpose, entry criteria, key questions, required evidence, regulatory anchors, a human gate, a completion signal, outputs and a next action. The stage names are specific enough to audit and do not overlap.

| # | Stage | Expected phase | Governing skill | Governor status | Phase card binding | Gate |
|---|---|---|---|---|---|---|
| 1 | Applicability and scope | scope | `part21-applicability` | active | `part21-applicability` — aligned | G01-scope |
| 2 | Regulatory basis and obligations | scope | `p21-stage-02-regulatory-basis` | **missing** | `part21-applicability` — mismatch | G02-regulatory-basis |
| 3 | Audit design and independence | scope | `p21-stage-03-audit-design` | **missing** | `part21-applicability` — mismatch | G03-audit-design |
| 4 | Control and process mapping | evidence | `p21-stage-04-control-mapping` | **missing** | `part21-discovery-clock` — mismatch | G04-control-map |
| 5 | Evidence acquisition and sufficiency | evidence | `evidence-intake` | active | `part21-discovery-clock` — mismatch | G05-evidence-sufficiency |
| 6 | Traceability and genealogy | traceability | `trace-chain` | active | `appendix-b-interface-control` — mismatch | G06-trace-boundary |
| 7 | Supplier and external change oversight | traceability | `supplier-evaluation-transfer` | active, **phase mismatch** | `appendix-b-interface-control` — mismatch | G07-supplier-transfer |
| 8 | Records, data integrity and retention | traceability | `appendix-b-records-audit` | active, **phase mismatch** | `appendix-b-interface-control` — mismatch | G08-records-retention |
| 9 | Nonconformance evaluation and findings | findings | `finding-challenge` | active | `appendix-b-nonconformance-cap` — mismatch | G09-finding-approval |
| 10 | Reportability, notification and clocks | findings | `part21-notification` | active, **phase mismatch** | `appendix-b-nonconformance-cap` — mismatch | G10-reportability |
| 11 | Corrective action, report, approval and closure | closure | `readiness-close` | active | `appendix-b-records-audit` — mismatch | G11-closure |

The stage gates are appropriately separated. Stage 9 approves a finding; Stage 10 approves reportability and notification; Stage 11 approves closure. The gate roles are not a permission model by themselves, and the map says so. A persona selection is not an approval, and an agent cannot approve a gate.

The strongest part of the stage table is the separation of Stage 9 from Stage 10. A finding can be real without being reportable. The weakest part is Stage 2: the regulatory basis is supposed to turn the regulation into a resolved obligation register, but no governor exists for it. That is the most consequential missing skill because every later citation, control, evidence test and finding criterion depends on it.

---

## 3. Migration-map review

### 3.1 The catalog is fully accounted for

The active skill catalog contains **17 rows**:

- **8 active stage governors**
- **8 active sub-capabilities**
- **1 active phase guide** (`audit-phases`)

The three missing governors are not active rows. They are proposed stage governors that must be authored and approved. Counting them as active skills would inflate the catalog and hide the gap.

| Active row | Classification | Stage | Payload phase | Migration result |
|---|---|---|---|---|
| `part21-applicability` | governor | 1 | scope | aligned |
| `evidence-intake` | governor | 5 | evidence | aligned |
| `trace-chain` | governor | 6 | traceability | aligned |
| `supplier-evaluation-transfer` | governor | 7 | evidence | **phase mismatch: expected traceability** |
| `appendix-b-records-audit` | governor | 8 | closure | **phase mismatch: expected traceability** |
| `finding-challenge` | governor | 9 | findings | aligned |
| `part21-notification` | governor | 10 | closure | **phase mismatch: expected findings** |
| `readiness-close` | governor | 11 | closure | aligned |
| `frame-scope` | sub-capability | 1 | scope | reusable; not a governor |
| `part21-postings-communications` | sub-capability | 2 | scope | reusable; not a governor |
| `appendix-b-interface-control` | sub-capability | 6 | traceability | reusable; not a governor |
| `commercial-grade-dedication` | sub-capability | 6 | traceability | reusable; not a governor |
| `part21-deviation-screening` | sub-capability | 9 | findings | reusable; not a governor |
| `part21-substantial-safety-hazard` | sub-capability | 9 | findings | reusable; not a governor |
| `part21-discovery-clock` | sub-capability | 10 | evidence | reusable; not a governor |
| `appendix-b-nonconformance-cap` | sub-capability | 11 | findings | reusable; not a governor |
| `audit-phases` | phase guide | — | none | must become the five-phase rollup configuration |

### 3.2 Three stage governors are missing

The missing governors are:

- `p21-stage-02-regulatory-basis` for Stage 2
- `p21-stage-03-audit-design` for Stage 3
- `p21-stage-04-control-mapping` for Stage 4

The method map shows “Governor missing,” disables “Open governing skill,” and explains that it will not substitute a sub-capability. That is correct. The practical consequence is that the audit currently has no governed way to convert the regulation into an obligation register, design an independent audit, or map obligations to controls. Those are not cosmetic gaps. They are the front half of the method.

### 3.3 Three governors carry the wrong phase

The live skill payloads show:

| Governor | Expected phase | Actual phase | Consequence |
|---|---|---|---|
| `supplier-evaluation-transfer` | traceability | evidence | The supplier stage is grouped with evidence intake instead of the traceability rollup. |
| `appendix-b-records-audit` | traceability | closure | Records work is pulled into closure before the traceability boundary is accepted. |
| `part21-notification` | findings | closure | Reportability is grouped with closure instead of the findings decision. |

These are phase-field defects, not missing skills. The skills exist and their content is usable. The method map labels each as a phase mismatch and says to move it in the next skill revision. The correction must be a new controlled revision with an approval record, not an in-place database edit.

### 3.4 The parent method is not a skill

`part21-audit-method` is a controlled method pack at version `1.0.0`, status `draft`. It is not an active skill row. The governance header therefore labels it “Method pack,” not “Governing skill.” That distinction matters: the pack owns the stage map and rules, but it cannot be executed as a skill until a parent skill contract is authored and approved.

### 3.5 The phase guide is still a skill row

`audit-phases` remains an active skill row. The design says it should become the five-phase rollup configuration. It still drives the five-phase baseline cards and the guided flow, so it cannot simply be deleted. The migration must preserve existing cards and runs while moving the guide to a configuration role, with a compatibility alias if necessary.

### 3.6 The phase-card binding defect is the largest migration gap

The method service derives stage state from the persisted five-phase cards. Those cards were created before the eleven-stage method existed, and their active skills do not match the stage governors:

| Phase | Phase card | Bound skill | Expected governor | Result |
|---|---|---|---|---|
| scope | `KB-b9460489-edb8-4380-b411-a45036cbddc6` | `part21-applicability` | `part21-applicability` for Stage 1 | aligned for Stage 1 only |
| evidence | `KB-f9186672-29d0-4cb9-b5b1-2c59cafc29de` | `part21-discovery-clock` | `evidence-intake` for Stage 5 | mismatch |
| traceability | `KB-f7eb374c-14aa-41c5-babf-59f5a0be272f` | `appendix-b-interface-control` | `trace-chain` for Stage 6 | mismatch |
| findings | `KB-8c203ea0-0bff-49bd-9fc4-c6c03e3075e8` | `appendix-b-nonconformance-cap` | `finding-challenge` for Stage 9 | mismatch |
| closure | `KB-f902593a-4a13-46db-a340-6e6eba703ddc` | `appendix-b-records-audit` | `readiness-close` for Stage 11 | mismatch |

Only Stage 1's card binds its governor. The other ten stage cards inherit a phase card that binds a sub-capability or a governor from another stage. For Stages 2–4 the governor is also missing; for Stages 5–11 the governor exists but the card is not executing it.

The method map now exposes this per stage: `phaseCard.activeSkillId` and `phaseCard.skillAligned`. A mismatched card is not presented as the stage's execution record. The remediation is to rebind the five phase cards through a controlled revision that preserves history and records why the old binding was replaced. Do not overwrite the card payload in place.

### 3.7 Stage-level records do not exist

There is no persisted stage run, stage gate decision, or stage evidence acceptance record. The service derives stage state from the phase cards and labels it “Derived from phase board.” The UI states that stage completion and evidence acceptance are not recorded. That is accurate.

This means the application cannot currently answer, from the database:

- Which stage gate was decided, by whom, on what evidence, and when?
- Which evidence was accepted for a stage?
- Which stage was reopened, by whom, and why?
- Which agent run executed which stage skill and capability?
- Which stage produced which graph revision?

Those are the next build items. The method map is a map, not an execution record.

---

## 4. Citation review

The method pack contains **26 unique citations**. All 26 resolve by exact normalized form to the ingested snapshots:

- 119 provisions from `ecfr-part-21`
- 42 provisions from `ecfr-part-50-appendix-b`
- snapshot date: 9 November 2026
- legal status: unofficial eCFR compilation

There are no unresolved citations in the current pack. That is a good result, but it proves only that the citation strings exist in the snapshot. It does not prove that the cited obligation applies to the audited entity, that the provision is current law, that the obligation is implemented, or that a finding is reportable.

The citation resolver has a fail-closed assertion, but the live card-activation path does not call it. An active skill with an unresolved citation would not be blocked by `activateCardSkill`. The method map reports citation status; it does not enforce citation sufficiency at activation. That is a remaining control gap.

---

## 5. Graph review

The audit-scoped graph for `AUD-026` contains:

- **20 nodes**
- **9 edges**
- **26 temporal events**
- ontology version `0.1-demo`

Node types:

| Type | Count |
|---|---|
| evidence | 9 |
| control | 4 |
| finding | 3 |
| audit | 1 |
| change | 1 |
| product | 1 |
| supplier | 1 |

Edge relations: `identifiedBy` 3, `evidencedBy` 3, `impacts` 2, `supportedBy` 1.

The ontology declares `Regulation`, `Requirement`, `Facility`, `Component`, `MaterialLot`, `Person`, and `Document`, but the graph contains no nodes of those types. It cannot answer “show every finding touching 10 CFR 21.21(a)(3)” by traversal, because there is no provision node to traverse to. The application can show the citation string and the finding, but the regulation is not a graph entity.

This matters for the claim that agents traverse the graph. They traverse findings, products, suppliers, changes, controls and evidence. They do not traverse the regulation. The graph is temporal and audit-scoped; it is not yet a regulation-to-finding graph.

---

## 6. Agent review

There are **5 active agent routes**:

| Route | Trigger | Human gate | Tools |
|---|---|---|---|
| `scope-facilitator` | `audit.started` | Scope confirmation | `search_entities`, `detect_control_gaps`, `recommend_next_moves` |
| `evidence-curator` | `audit.scope_confirmed` | Evidence sufficiency | `search_entities`, `get_evidence`, `check_audit_readiness` |
| `genealogy-navigator` | `evidence.set_ready` | Trace acceptance | `trace_product_genealogy`, `compare_temporal_versions` |
| `finding-challenger` | `trace.unresolved_edge` | Finding approval | `detect_control_gaps`, `create_finding` |
| `readiness-facilitator` | `finding.reviewed` | Report disposition | `check_audit_readiness`, `recommend_next_moves` |

These are phase- and event-oriented facilitators. Their payloads do not declare `stageBindings`, `allowedSkills`, `allowedCapabilities`, `canApprove`, `canWriteGraph`, or an output schema. The proposed six stage-bound agents are not implemented. The live activity endpoint returned 83 persisted runs. Those runs carry `skillId`, `agent`, `traceId`, graph grounding and tool calls, but no `stageId`, `capabilityId`, or `gateId`. A run can therefore show which skill was invoked; it cannot show which stage gate the run was serving.

The application can show agent activity and persisted dialogue. It cannot yet prove that an agent executed a specific stage skill, within a specific stage binding, against a specific gate. That is the gap between “an agent is running” and “the method is being executed by a governed agent.”

---

## 7. What the read-only method map now does

The implementation adds:

- a controlled method pack in the database, seeded as a draft
- `GET /api/part21/method?auditId=...` with an explicit audit scope
- a “Part 21 method” navigation item under Audit execution
- a governance header on every workspace screen
- a method hero, summary cards, licensing and scope panel, five-phase rollup, eleven stage cards, migration table, sub-capability inventory, citation/source-health panel and limits panel
- per-stage phase-card binding status
- current-stage derivation from the furthest active phase
- disabled actions with reasons when a governor or card is missing
- stage-chip scrolling, governing-skill focus, phase-card opening and graph navigation

Live verification on `AUD-026`:

- 11 stages
- 8 of 11 governors active
- 3 missing governors
- 3 phase mismatches
- 26 of 26 citations resolved
- 20 graph nodes, 9 edges, 26 events
- 9 audit-wide evidence records
- 1 clock case, 2 open branches, next due 17 January 2027, 45 days remaining
- current derived stage: Stage 9, Nonconformance evaluation and findings, human gate pending
- no stage marked complete
- phase-card click opens the correct findings dossier

The method pack is still a draft. The map says so. The pack is not approved, and the UI does not present it as approved.

---

## 8. Licensing and nuclear scope

### Is there licensing in Part 21?

No. **10 CFR Part 21 is not a license.** It is an NRC rule for reporting defects and noncompliance. It imposes evaluation and notification duties on entities within NRC jurisdiction, including licensees and applicants, their directors and responsible officers, suppliers of basic components, and design-certification or standard-design applicants and holders.

The license or approval itself comes from another part, such as:

- 10 CFR 30 — byproduct material
- 10 CFR 40 — source material
- 10 CFR 50 — domestic licensing of production and utilization facilities
- 10 CFR 52 — licenses, certifications and approvals for nuclear power plants
- 10 CFR 60 — geologic repository operations
- 10 CFR 61 — land disposal of radioactive waste
- 10 CFR 63 — Yucca Mountain repository
- 10 CFR 70 — special nuclear material
- 10 CFR 71 — packaging and transportation of radioactive material
- 10 CFR 72 — independent spent fuel storage installations

Part 21 attaches to the licensed activity or basic-component supply relationship. It does not create the license.

### Is all of this for nuclear?

Yes. The method, the skills, the evidence model, the clocks and the graph are nuclear-specific. They use 10 CFR Part 21 and 10 CFR 50 Appendix B, and they are written for nuclear quality-assurance work.

But “nuclear” is not the same as “Part 21 applies.” Applicability is an entity-and-activity decision under 10 CFR 21.2. Section 21.7 contains exemptions, including suppliers of commercial grade items to the extent they supply commercial grade items. A nuclear-looking record is not automatically a Part 21 record.

### Is Appendix B part of Part 21?

No. **10 CFR 50 Appendix B** contains the eighteen quality-assurance criteria. It is a separate QA framework. It applies to nuclear power plants and fuel reprocessing plants. Other nuclear facilities may have different QA requirements. The application must always say “10 CFR Part 21 + 10 CFR 50 Appendix B,” never “Part 21 Appendix B.”

### What Part 21 requires in practice

The core duties are:

- evaluate potential defects and failures to comply under 10 CFR 21.21
- notify the responsible officer and the NRC when the criteria are met
- flow down Part 21 requirements in procurement documents under 10 CFR 21.31
- permit inspections and keep records under 10 CFR 21.41 and 10 CFR 21.51
- understand the consequences of failure to notify under 10 CFR 21.61 and 10 CFR 21.62

The exact clocks are:

| Branch | Trigger | Outer limit |
|---|---|---|
| Evaluation | Documented discovery | As soon as practicable, within 60 days |
| Interim report | Evaluation incomplete at 60 days | Within the same 60 days |
| Officer information | Qualifying evaluation completed | Within 5 working days |
| Supplier capability | Supplier cannot evaluate | Within 5 working days |
| NRC initial notice | Responsible officer receives qualifying information | Within 2 days |
| NRC written notice | Same receipt | Within 30 days |

These are computed from recorded facts. They are not started or restarted by opening an audit, creating a card, sending a chat message, or clicking an approval. Working days require a reviewed calendar.

---

## 9. Recommended sequence

1. **Approve the method and terminology.** Confirm the eleven stage names, the five-phase rollup, the gate roles, and “10 CFR Part 21 + 10 CFR 50 Appendix B.”
2. **Author the three missing governors.** Stage 2, 3 and 4 are the front half of the method. Without them, the audit cannot produce a resolved obligation register, an independence plan, or a control map.
3. **Revise the three phase fields.** Move `supplier-evaluation-transfer` to traceability, `appendix-b-records-audit` to traceability, and `part21-notification` to findings through controlled revisions.
4. **Rebind the five phase cards.** Preserve history, record the reason, and make each card execute its stage governor. Do not overwrite the old binding.
5. **Add stage records and gates.** Create persisted stage runs, gate decisions, stage evidence acceptance and reopening records. Only then can the map claim stage completion.
6. **Add regulation and obligation nodes.** Persist `Regulation`, `Provision`, `Requirement` and `Obligation` entities and the edges from finding to provision and obligation to control. This is what makes “the agent traverses the regulation” true.
7. **Bind the agents to stages.** Add `stageBindings`, `allowedSkills`, `allowedCapabilities`, `canApprove: false`, `canWriteGraph: false`, `canProposeGraph: true`, and an output schema. Record `stageId`, `skillId`, `capabilityId` and `gateId` on every run.
8. **Enforce citation fail-closed activation.** Call the resolver assertion when a skill is activated, not only in tests.
9. **Validate and publish.** Run the contract verifier, the test suite, the negative tests, and a qualified stage-by-stage review before calling the method operational.

The read-only map is ready to demonstrate now. The stage execution model is not. The difference is visible in the map, which is the point.
