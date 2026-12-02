# Part 21 skill merge and application gap analysis

**Date:** 2 December 2026

**Scope:** the attached `nuclear-part21-audit` skill, the installed and enriched version, and the Part 21 Assurance OS application.

## 1. What the attachment contains

The attachment contains **one skill package**, not a library of separate skills. It has one `SKILL.md` of 557 lines. The `.skill` archive and the `.zip` contain the same file; the `.skill` content hash is `d0c4b70327c2901264bdc26fa643f3841e4c8f73e69dfe33e2f15e78d11f29b5`. It is the same source that was attached earlier.

The package contains **eleven task modes** inside that one skill:

1. Program audit
2. Deviation evaluation
3. Clock and timeline
4. NRC notification draft
5. Procurement flowdown review
6. Commercial-grade dedication package review
7. Inspection readiness
8. Design-change screen
9. Independent review
10. Compliance dashboard
11. Rules reference

Those modes are not the same thing as the application's eleven audit stages. A mode is a task the assistant can perform. A stage is a governed position in the audit method. The crosswalk between them is in the skill's integration reference.

## 2. Merge decision

The original skill is a strong operating playbook. It should not be replaced. The merge keeps its Part A operating instructions, moves its long user guide into a reference, and adds a Part C integration reference for this application.

The installed package is now:

- `SKILL.md` — 357 lines, operating instructions and mode router
- `references/user-guide.md` — 224 lines, the original Part B user guide
- `references/part21-assurance-os-method.md` — 197 lines, licensing, method map, governance rules, API contract, mode-to-stage crosswalk, data limits and application support matrix

This is a **method-level reference skill**, not an active stage governor in the application's 17-row skill library. That distinction is deliberate. The application should not show a Run button for a skill that has no stage handler and no output record.

## 3. Modifications applied in this pass

The following changes make the skill portable and honest when it is used with the application:

1. **Vendor-neutral language.** References to Claude, the Agent tool, AskUserQuestion, Docs/Sheets artifacts, the dataviz skill and the docx/xlsx/pdf skills were removed. The skill now says "the assistant," "a separate reviewer context," "the application's report record" and "the document tools available in the environment."

2. **Record honesty.** A new guardrail says the assistant must write only to record types that exist: audit, finding, evidence, controlled document, case, deadline and report. It must not claim that a checklist, CGD package, procurement review, notification package, inspection workbook or independent-review record is persisted until the application provides that record type.

3. **Citation normalization.** A new guardrail requires full citations such as `10 CFR 21.21(d)(4)` and the narrowest exact paragraph. Ranges such as `21.21(d)(1)–(2)` must be expanded. A section-level citation proves only that the section exists; it does not prove the paragraph.

4. **Mode-versus-stage distinction.** The skill now states that a mode is a task, not a stage, and points to the crosswalk before any claim that a mode is stage-bound or satisfies a gate.

5. **Portable outputs.** The program-audit workflow now produces an `.xlsx` workbook or the application's checklist record, not a "Sheets artifact." The audit report is a `.docx`, PDF or the application's report record. The dashboard uses the application's dashboard surface when one exists.

6. **Application support matrix.** The integration reference now maps every mode and cross-cutting capability to what exists, what must be built and its priority.

## 4. Modifications still needed to the skill

These are content gaps in the skill itself, not application code gaps.

### 4.1 Clause coverage is a minimum, not a complete Part 21 coverage map

The A5 checklist is explicitly a "minimum content" checklist. It covers the core duties well: 21.2, 21.3, 21.6, 21.21, 21.31, 21.51 and 21.61, plus the 50.55(e) interface. It does not give a line-by-line treatment of every Part 21 section. Sections such as 21.5 (addresses), 21.7 (exemptions), 21.41 (inspections) and 21.62 (criminal penalties) appear in the rules reference but not as audit checklist lines.

**Modification needed:** add a clause-coverage appendix that lists every Part 21 section from 21.1 through 21.62 and marks each as audited, referenced, not applicable or out of scope. The same appendix should cover all eighteen Appendix B criteria, not only the criteria that interface with Part 21.

This matters because the application's method currently cites ten Appendix B criteria: I, II, III, IV, VII, VIII, XV, XVI, XVII and XVIII. Criteria V, VI, IX, X, XI, XII, XIII and XIV are not in the method. That is appropriate for a Part 21 method with Appendix B interfaces, but it is not a full Appendix B audit. If the client expects a full eighteen-criterion QA audit, the method scope must expand.

### 4.2 The citation set is narrower than the skill's citations

The skill uses 29 unique section and paragraph references. At least thirteen are narrower than, or outside, the method's 26-citation set:

- `21.2(c)`
- `21.21(d)(1)`
- `21.21(d)(3)(i)`
- `21.21(d)(3)(ii)`
- `21.21(d)(4)`
- `21.51(a)(2)`
- `21.51(a)(3)`
- `21.51(a)(4)`
- `21.51(b)`
- `50.55(e)`
- `50.72`
- `50.73`
- `53.605`

The notification and records paragraphs are the most important. They are exactly the paragraphs the skill uses to draft and check a notification. The method's 26/26 citation result does not prove that these paragraphs exist in the snapshot or that the skill's use of them is correct.

**Modification needed:** normalize every skill citation to the full `10 CFR` form, expand ranges, resolve each exact paragraph against the ingested snapshot, and mark external references such as 50.55(e), 50.72, 50.73 and 53.605 as external rather than pretending they are Part 21 provisions.

### 4.3 Guidance documents are not controlled references in the application

The skill relies on RG 1.234 Rev 1, NEI 14-09 Rev 1, RG 1.164, EPRI 3002002982 and NRC Inspection Procedure 36100. These are guidance or inspection references, not Part 21 regulations. The application has no controlled reference library for them.

**Modification needed:** add an external-reference metadata block for each guidance document with title, revision, date, source URL, applicability and a "guidance, not regulation" label. Do not let the citation resolver treat them as Part 21 provisions.

### 4.4 The independent-review mode assumes a reviewer that the application does not have

Mode 9 says to start a separate reviewer agent with fresh context. The application has a finding-challenger agent and human gates, but no independent-reviewer queue, verdict record, comment log or two-round disposition record.

**Modification needed:** keep the AI reviewer as an optional aid, but make the human independent reviewer the authoritative path. The skill should say: route the review to a qualified human reviewer; if an AI reviewer is used, label it as an aid and never as the approval.

### 4.5 The compliance dashboard is a program dashboard, not the readiness dashboard

Mode 10 is a Part 21 program dashboard built from evaluations, clocks, notifications, procurement reviews, CGD packages and findings. The application's command center is an audit-readiness view. They are not the same thing.

**Modification needed:** define the program-dashboard data contract and require every tile to name its source record. Do not let the readiness percentage stand in for Part 21 program compliance.

### 4.6 The user guide contains value estimates

Part B contains time-saved estimates and annual-value examples. They are useful for a business case, but they are estimates, not audit evidence or guaranteed savings.

**Modification needed:** label the estimates as illustrative planning assumptions and keep them out of audit reports and regulatory submissions.

## 5. Application build-out required by the skill

The skill is broader than the read-only method map. The application already has a substantial shell: audit workspace, findings, evidence register, controlled-document register, readiness report, cases, deadlines, graph, regulatory snapshots, RBAC, agents and a skills library. What it lacks is the **mode-specific record types** and the **stage-execution layer** that the skill's outputs require.

| Skill capability | What exists now | What must be built | Priority |
|---|---|---|---|
| 1. Program audit | Audit workspace, findings, evidence, controlled documents, readiness report | Audit-program record, checklist instance, sampling plan, completed checklist, A10 report template, finding-to-checklist linkage | P1 |
| 2. Deviation evaluation | `part21_cases`, case facts, case events, deadlines, findings, graph context | G1–G10 evaluation record, determination, substantial-safety-hazard rationale, evaluation memo, evaluator and reviewer signatures | P0 |
| 3. Clock and timeline | Case, deadline, outbox and notice tables; computed-on-read method view | Live durable clock binding, calendar approval, escalation, proof that a worker fires the notice | P0 |
| 4. NRC notification draft | No notification package record | 21.21(d)(4) element-completeness record, draft notification, responsible-officer approval, submission evidence, purchaser notification | P0 |
| 5. Procurement flowdown | Supplier and product graph; supplier exposure | Procurement-review record, PO clause matrix, sample plan, sub-tier flowdown, CFSI and CoC checks | P1 |
| 6. CGD package review | Product and supplier graph; Appendix B citations | CGD package record, safety function, critical characteristics, acceptance methods, sampling basis, dedicating-entity responsibility | P1 |
| 7. Inspection readiness | Readiness dashboard, findings, evidence, documents | IP 36100 area model, document-request log, interview record, scored heat map, mock-inspection report | P2 |
| 8. Design-change screen | Change nodes, graph events, affected products | Design-change record, affected SSC list, safety-classification check, Part 21 impact determination | P2 |
| 9. Independent review | Finding-challenger agent and human gates | Reviewer assignment, verdict, comment log, two-round disposition, segregation of duties, reviewer qualification | P1 |
| 10. Compliance dashboard | Command-center widgets and readiness reporting | Program-level dashboard sourced from evaluations, clocks, notifications, procurement, CGD and findings; every tile drillable | P1 |
| 11. Rules reference | 119 Part 21 provisions, 42 Appendix B provisions, citation coverage API | Rules tab, clause-to-checklist mapping, pending-rule watch, paragraph-level display, source-as-of provenance | P1 |
| Skill execution | Skill contracts, five agent routes, grounded context packet | Generic mode runner, per-run skill and stage binding, tool permissions, output record, run log, human-gate handoff | P0 |
| Stage execution | Read-only method map; no stage-run or gate-decision tables | Stage instance, stage evidence acceptance, gate decision, stage status, audit-wide rollup | P0 |
| Regulation graph | Regulatory snapshots and citation resolver | `Regulation`, `Provision`, `Requirement` and `Obligation` nodes with edges to findings, evaluations and controls | P1 |
| Evidence attribution | Audit-wide evidence register with `stageAttribution: not-recorded` | Stage and gate attribution, acceptance decision, sufficiency test, evidence-to-checklist-line link | P0 |
| Output generation | Readiness report, document register, evidence download | Checklist `.xlsx`, evaluation memo, notification package, audit report `.docx`/PDF, review log | P1 |
| Access and records | RBAC, named people, audit events, evidence custody | Responsible-officer and independent-reviewer roles, e-signature, retention enforcement, legal hold | P1 |

## 6. Priority sequence

### P0 — required before claiming the skill is operational

1. Add the six new record types: audit program and checklist, evaluation, notification, procurement review, CGD package and independent review.
2. Add stage instances, stage evidence acceptance and gate decisions. Without these, the method map remains a design document.
3. Bind the displayed case to a live durable clock and show whether the worker is actually running. Do not call a computed-on-read date a supervised clock.
4. Normalize and resolve the notification and records citations. Extend the citation set to the exact paragraphs the skill uses.
5. Add the three missing stage governors for Stages 2, 3 and 4, and fix the three phase-card mismatches for Stages 7, 8 and 10.
6. Make every disabled control explain what record type or governor is missing. No dead buttons.

### P1 — required for a credible program audit

1. Checklist and sampling records with `.xlsx` output.
2. Procurement-review and CGD-package records.
3. Independent-review queue and disposition log.
4. Program-level compliance dashboard with source lineage.
5. Rules-reference UI and clause-coverage appendix.
6. Regulation, provision and obligation nodes in the graph.
7. Responsible-officer and reviewer roles with segregation of duties.
8. Report and notification templates that write into the document and report surfaces.

### P2 — valuable, not demo-blocking

1. IP 36100 inspection-readiness workbook.
2. Design-change screen.
3. External ERP, supplier, document-control and HR connectors.
4. Guidance-document library for RG 1.234, NEI 14-09, RG 1.164, EPRI and IP 36100.

## 7. What not to build

Do not build eleven new pages that each open an empty shell. Do not add a Run button to a skill with no handler. Do not present a phase card at 100% as a completed stage. Do not present a citation that resolves to a section as if it proved the paragraph. Do not present a computed-on-read deadline as a supervised clock. Do not present the readiness dashboard as a Part 21 program-compliance dashboard.

The shortest honest path is six new record types, three cross-cutting capabilities and output generation. That is smaller than it sounds, and it is the difference between a method map and an operating Part 21 system.

## 8. Bottom line

The skill can be merged now as a method-level reference. It is installed, validated and versioned in the repository. The application already supports the read-only method map, governance header, findings, evidence, documents, reports, cases, deadlines and graph context.

The skill cannot yet be called fully operational inside the application. The missing pieces are the mode-specific records, the stage-execution layer, the durable clock binding, the paragraph-level regulation graph and the output templates. Those are concrete build items, not vague enhancements. The application support matrix in `references/part21-assurance-os-method.md` is the working checklist.

This document is an implementation analysis, not legal advice.
