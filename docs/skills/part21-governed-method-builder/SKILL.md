---
name: part21-governed-method-builder
description: Build or extend a database-backed, read-only 11-stage Part 21 method map and governance header for a nuclear QA assurance application. Use when designing stage tables, migration maps, stage governors, five-phase rollups, citation resolution, phase-card binding checks, or governance context that must never claim stage work the database has not recorded.
---

# Part 21 Governed Method Builder

Use this skill when a nuclear QA application needs a visible audit method rather than another dashboard. The method is a controlled spine: eleven stages, five executive phases, one governor per stage, reusable sub-capabilities, human gates, and a governance header on every screen.

The core rule:

> **Skills decide what must be true. Agents go find it. Humans decide whether it is true enough to act on.**

## Non-negotiable facts

- **10 CFR Part 21 is not a license.** It is an NRC evaluation and notification rule attached to licensed activities and basic-component supply. Licenses and approvals come from other parts, including 10 CFR 30, 40, 50, 52, 60, 61, 63, 70, 71, and 72.
- **10 CFR 50 Appendix B is separate.** It contains the eighteen QA criteria for nuclear power plants and fuel reprocessing plants. Never call it “Part 21 Appendix B.” Other nuclear facilities may have different QA requirements.
- **Applicability is an entity-and-activity decision.** 10 CFR 21.2 defines scope; 10 CFR 21.7 contains exemptions, including suppliers of commercial grade items to the extent they supply them. Do not apply Part 21 to every nuclear-looking record.
- **A finding is not automatically reportable.** Applicability, safety significance, and reportability are separate qualified decisions.
- **A resolved citation is not a legal interpretation.** Exact provision existence proves the string is in the snapshot, not that the obligation applies.

## Read first

Read these references before designing or changing a method map:

- `references/stage-model.md` — the eleven stages, expected phases, gates, outputs, migration rules, and derivation rules.
- `references/implementation-checklist.md` — the data contract, service, UI, test, review, and demo checklist.

Run `scripts/verify-method-contract.py` against a live deployment after any method or catalog change.

## Workflow

### 1. Establish the evidence base

Collect these facts from the database and the live API, not from a design document alone:

1. The controlled method pack and its status, version, digest, and approval record.
2. Every active skill row, with its `configId`, version, payload `phase`, and domain.
3. Every persisted five-phase baseline card, including `baselinePhase`, `status`, `activeSkillId`, `skillIds`, and `skillActivation`.
4. The audit-scoped graph projection: node count, edge count, temporal-event count, ontology version, and node types.
5. The regulatory snapshots and the provision index.
6. The open clock branches and whether they are computed on read or supervised.
7. The evidence count and whether evidence is stage-attributed.

If any source is unavailable, show a blocked state. Never substitute a fixture, a generic checklist, or a local stage table.

### 2. Build the stage table

For every stage, record:

- stage number and stable stage id
- title, phase, purpose
- governing skill id
- sub-capability ids
- entry criteria
- key questions
- required evidence classes
- regulatory references
- human gate: id, label, decision, eligible roles, segregation of duties
- completion signal
- outputs
- next action

Use the eleven-stage model in `references/stage-model.md`. Do not merge finding and reportability, or evidence and traceability. Do not make the stages a rigid waterfall; allow reopening with a reason.

### 3. Audit the migration

Account for every active skill row. Classify each row as exactly one of:

- **stage governor** — one per stage; owns the gate
- **sub-capability** — reusable work instruction; no independent gate
- **phase guide** — the five-phase rollup configuration, not a competing stage governor
- **unmapped** — a defect; do not hide it

Check these failure modes explicitly:

- a governor id with no active skill row
- a governor whose payload `phase` does not match the expected phase
- a parent method id that is a method pack but not an active skill row
- a phase guide still active as a skill row
- a baseline phase card bound to a sub-capability or to a governor from another stage
- a graph ontology that declares regulation or requirement classes but has no persisted nodes of those types
- agent routes that are event-triggered facilitators but have no stage bindings

Show every gap in the UI. A missing governor disables its stage action and explains why. Do not substitute a sub-capability for a missing governor.

### 4. Implement the controlled pack and read-only service

Store the method as a controlled configuration row. Seed it as a draft unless a qualified approval has actually occurred. The service must:

- require an explicit `auditId`
- validate exactly eleven stages
- load active skills, phase cards, graph projection, evidence, snapshots, and clocks
- resolve citations by exact normalized form only
- return citation status, not legal advice
- return phase-level derivation, not stage completion
- return graph and clock provenance
- return `readOnly: true` and a source label
- fail closed when the pack or required data is unavailable

Do not compute a stage's completion from a phase card. If stage-level records do not exist, say so.

### 5. Derive the current stage correctly

Use the **furthest active phase**, not the earliest incomplete phase. A backlog card is not activity.

1. Filter phases whose work state is not `not_started`.
2. Take the last such phase in method order.
3. Within that phase, take the first stage that is not `complete`.
4. If every stage in the phase is complete, take the last stage in that phase.
5. If no phase is active, take the first stage.

Label the result “derived from the phase board” and show the phase card id. Never call it a stage record.

### 6. Check phase-card binding

For each stage, compare the persisted phase card's `activeSkillId` with the stage governor:

- equal → the card is bound to the governor
- different → the card cannot be presented as that stage's execution record

Expose `phaseCard.activeSkillId` and `phaseCard.skillAligned` in the API. Render the mismatch in the stage card. This is a migration defect, not a cosmetic warning.

### 7. Build the read-only method surface

Include these regions:

1. **Governance header** on every workspace screen: current stage or method-wide context, governing skill or method pack, gate, clock, graph, evidence, next action.
2. **Method hero** with the current derived stage and a clear “read-only” statement.
3. **Summary cards** for method version, governors, sub-capabilities, citations, graph, and evidence.
4. **Licensing and scope panel** with “not a license,” scope, exemptions, Appendix B separation, and license parts.
5. **Five-phase rollup** with stage ranges and phase work state.
6. **Eleven stage cards** with purpose, questions, evidence, citations, gate, completion signal, and next action.
7. **Migration table** for all governors, including missing and phase-misaligned rows.
8. **Sub-capability inventory** with parent stage.
9. **Citation and source-health panel** with exact-match status and snapshot dates.
10. **Limits panel** that states what the view does not claim.

Every control must work or explain why it is blocked. “Open governing skill” must focus the skill; “Open phase card” must open the persisted card; stage chips must scroll to the card; “Open audit graph” must navigate to the graph. No dead clicks.

### 8. Verify before claiming completion

Run:

```bash
pnpm check
pnpm test
python3 scripts/verify-method-contract.py --base-url http://127.0.0.1:3000 --audit-id AUD-026
```

Then visually verify:

- the method page at desktop width
- a stage card with an active governor
- a stage card with a missing governor
- a stage card with a phase-card binding mismatch
- the migration table
- the governance header on the workbench, clocks, graph, and method views
- the phase-card click landing on the correct dossier

Do not claim a feature is complete if any of these checks is unverified.

## Output standard

Write findings as professional prose, not one-line labels. State the fact, the consequence, and the next qualified action. Keep draft and approved states distinct. Keep “derived” and “recorded” distinct. Keep “citation resolved” and “obligation satisfied” distinct.

## Reference files

- `references/stage-model.md` — stage table and migration rules.
- `references/implementation-checklist.md` — implementation and review checklist.
- `scripts/verify-method-contract.py` — live contract verifier.
