# Stage model and migration rules

## 1. Eleven-stage table

| # | Stage | Expected phase | Governing skill | Human gate | Primary output |
|---|---|---|---|---|---|
| 1 | Applicability and scope | scope | `part21-applicability` | Qualified reviewer confirms scope and any exclusion | Scope decision, scope nodes, audit charter seed |
| 2 | Regulatory basis and obligations | scope | `p21-stage-02-regulatory-basis` | Regulatory or quality reviewer approves the obligation baseline | Obligation register, requirement nodes, coverage report |
| 3 | Audit design and independence | scope | `p21-stage-03-audit-design` | Audit lead and quality manager approve the plan and independence | Audit plan, roles, risk-ranked scope, sampling plan |
| 4 | Control and process mapping | evidence | `p21-stage-04-control-mapping` | Process owner and audit lead accept the control map | Control nodes, obligation-to-control edges, coverage scores |
| 5 | Evidence acquisition and sufficiency | evidence | `evidence-intake` | Evidence owner and audit lead confirm sufficiency or record the gap | Evidence register, control-to-evidence edges, sufficiency decision |
| 6 | Traceability and genealogy | traceability | `trace-chain` | Quality reviewer accepts the trace boundary and unresolved edges | Graph nodes and edges, temporal events, orphan list, trace proof |
| 7 | Supplier and external change oversight | traceability | `supplier-evaluation-transfer` | Supplier quality and licensee quality approve transfer, acceptance, or escalation | Supplier nodes, change events, impact edges, supplier risk |
| 8 | Records, data integrity and retention | traceability | `appendix-b-records-audit` | Quality records owner and lead auditor accept completeness and retrievability | Record index, retention edges, integrity proof, audit-trail events |
| 9 | Nonconformance evaluation and findings | findings | `finding-challenge` | Audit lead approves severity, wording, and owner before issue | Finding nodes, finding-to-evidence-to-criterion edges, draft report section |
| 10 | Reportability, notification and clocks | findings | `part21-notification` | Responsible officer or designated person approves notification, interim report, or documented non-notification | Reportability decision, clock events, NRC package, communication record |
| 11 | Corrective action, report, approval and closure | closure | `readiness-close` | Audit lead and quality approver sign the report; records owner confirms retention | Final report, approval record, hash, graph revision, closure event |

## 2. Five-phase rollup

| Phase | Stages | Purpose |
|---|---|---|
| Scope | 1–3 | Establish applicability, resolve the regulatory basis, and design an independent audit before evidence work begins. |
| Evidence | 4–5 | Map obligations to controls, then acquire and test evidence for sufficiency. |
| Traceability | 6–8 | Prove the product, supplier, change, person, record, and decision chain, including external change and retention. |
| Findings | 9–10 | Turn evidence into a defensible finding, then separate the finding decision from reportability and the clock decision. |
| Closure | 11 | Contain, correct, verify effectiveness, route the report, record the approval, and promote the approved graph revision. |

The phases are the executive board. The stages are the operational spine. Do not create eleven top-level navigation items.

## 3. Migration classification

Every active skill row must be classified once:

- **Stage governor:** exactly one per stage. It owns the stage gate and is the only skill that can advance the stage.
- **Sub-capability:** reusable work instruction. It can support several stages but never exposes an independent stage gate.
- **Phase guide:** the five-phase rollup configuration. It is not a stage governor.
- **Unmapped:** a defect. Surface it; do not hide it.

### Typical migration set

An existing nuclear QA catalog often has:

- eight existing governors
- three new governors to author
- eight existing sub-capabilities
- one phase guide

That produces 17 active rows: 8 + 8 + 1. Three missing governors are not rows. Do not count them as active skills.

### Known migration traps

1. A missing governor is not a sub-capability. Do not substitute one.
2. A phase field can lag the stage model. A governor whose `phase` is `evidence` may be expected in `traceability`, or a `closure` governor may be expected in `findings`.
3. A baseline phase card can bind a sub-capability. The stage state is then derived from work that is not governed by the stage governor.
4. The parent method id may be a controlled method pack, not an active skill row. Do not label it “governing skill.”
5. The phase guide may still be an active skill row. Migrating it to a configuration requires preserving existing cards and runs.
6. The graph ontology may declare `Regulation` and `Requirement` classes while the graph contains no such nodes. Declared classes are not traversal proof.

## 4. Stage-state rules

- A phase card with `status=final` is **phase complete**, not stage complete.
- A skill run at 100% with `runStatus=ready_for_human_gate` is **gate pending**, not complete.
- A card with `status=blocked` or `runStatus=failed` is **blocked**.
- A card with no activation and `status=backlog` is **not started**.
- A missing governor overrides the phase state with **governor missing**.
- If the database has no stage-level record, do not assert stage completion, stage evidence acceptance, or a stage gate decision.

## 5. Current-stage rule

Use the furthest active phase, not the earliest incomplete phase:

1. Filter phases with `workState != not_started`.
2. Take the last such phase in method order.
3. Within it, take the first stage whose `workState != complete`.
4. If all stages in that phase are complete, take the last stage in the phase.
5. If no phase is active, take the first stage.

A backlog phase card is not activity. This rule prevents a completed findings gate from being hidden behind an older scope card that is still open.

## 6. Phase-card binding rule

For each stage:

```text
phaseCard.activeSkillId == stage.governorSkillId
  ? skillAligned = true
  : skillAligned = false
```

If false, the card cannot be presented as the stage's execution record. Render the bound skill id and the mismatch in the stage card. Preserve the phase card; do not rewrite its history to make the map look clean.

## 7. Citation rule

Resolve every method citation by exact normalized form against the ingested snapshot. Normalization may remove `§`, normalize the `10 CFR` prefix, normalize `Appendix B Criterion`, remove trailing punctuation, and collapse whitespace. It must not fuzzy-match.

A resolved citation means the provision exists in the snapshot. It does not mean:

- the provision applies to this entity or activity
- the provision is current law
- the obligation has been implemented
- the finding is reportable
- a qualified reviewer has approved the interpretation

## 8. Licensing and scope facts

- 10 CFR Part 21 is a reporting and evaluation rule. It is not a license or approval.
- Licenses and approvals come from other parts, including 10 CFR 30, 40, 50, 52, 60, 61, 63, 70, 71, and 72.
- 10 CFR 21.2 defines the entities and activities within scope.
- 10 CFR 21.7 contains exemptions, including suppliers of commercial grade items to the extent they supply commercial grade items.
- 10 CFR 50 Appendix B contains the eighteen QA criteria. It applies to nuclear power plants and fuel reprocessing plants; other nuclear facilities may have different QA requirements.
- Always write “10 CFR Part 21 + 10 CFR 50 Appendix B,” never “Part 21 Appendix B.”

## 9. Clock facts to preserve

- Evaluation: as soon as practicable, within 60 days of documented discovery.
- Interim report: within the same 60 days when the evaluation cannot be completed.
- Officer information: as soon as practicable, within 5 working days after a qualifying evaluation.
- Supplier capability: within 5 working days after the supplier determines it cannot evaluate.
- NRC initial notice: within 2 days after the responsible officer receives qualifying information.
- NRC written notice: within 30 days of that same receipt, not 30 days after the initial call.

Working days require a reviewed calendar. “As soon as practicable” remains visible even when the outer limit has not expired.
