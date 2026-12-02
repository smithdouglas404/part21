# Implementation checklist

## 1. Controlled data

- [ ] The method is stored in the database as a controlled configuration, not in TypeScript fixtures.
- [ ] The seed script writes a draft only; it does not self-approve.
- [ ] The service reads the active revision when present, otherwise the newest draft.
- [ ] The response exposes `status`, `approvedBy`, `approvedAt`, and `sourceSha256`.
- [ ] The UI labels a draft as “draft · not approved” everywhere it appears.
- [ ] No local stage table, generic checklist, or fallback is used when the pack is missing.
- [ ] The pack validates exactly eleven stages.

## 2. Service contract

Required response fields:

```text
source, readOnly, auditId, generatedAt, configured
method: configId, version, status, sourceSha256, approvedBy, approvedAt, title, scope, purpose, parentSkillId, regulatoryBasis, limits
governance: methodStatus, methodApproved, parentSkill, governorCount, governorConfiguredCount, missingGovernorIds, phaseMisalignedGovernors, subCapabilityCount, subCapabilityConfiguredCount, phaseGuide, citationCount, citationResolvedCount, citationUnresolved, auditEvidenceCount, stageAttribution, derivation
stages: stage, id, title, phase, governor, subCapabilities, citations, citationSummary, phaseCard, workState, workLabel, workDetail, methodState, methodLabel, nextAction
phaseRollup: id, label, stages, description, stageCount, counts, workState, workLabel
currentStage: stage, title, phase, methodState, methodLabel, governor, gate, humanGate, nextAction, derivation, phaseCardId, phaseCardActiveSkillId, phaseCardSkillAligned
governors: skillId, stage, expectedPhase, configured, phase, phaseAligned, stageTitle
subCapabilities: skillId, stage, configured, parentStage
citationResolution: citation, resolved, provisionId, heading, snapshotId, sourceId, sourceAsOf, reason
graph: configured, nodeCount, edgeCount, temporalEventCount, ontologyVersion, historyComplete, capturedAt, error
clock: source, supervised, calendarApproval, caseCount, openBranchCount, overdueCount, dueSoonCount, nextDueAt, nextDueLabel, nextDueCitation, daysRemaining, note
evidence: auditWideRegistered, stageAttributed, note
sourceHealth: skillCatalogRows, phaseCards, duplicatePhaseCards, regulatorySnapshots
```

- [ ] Require an explicit `auditId`.
- [ ] Fail with a clear error when the method pack is missing or malformed.
- [ ] Never fabricate stage evidence counts.
- [ ] Never fabricate a stage completion.
- [ ] Never present a computed clock as a durable timer.
- [ ] Never present a resolved citation as a legal interpretation.

## 3. Phase-card binding

- [ ] Load only cards whose `sourceRecordId` starts with `AUDIT-BASELINE:`.
- [ ] De-duplicate by `baselinePhase` and report duplicates.
- [ ] Expose `phaseCard.activeSkillId`.
- [ ] Compare it with `stage.governorSkillId`.
- [ ] Expose `phaseCard.skillAligned`.
- [ ] Render a visible mismatch line in the stage card.
- [ ] Do not rewrite the card to make the map look aligned.

## 4. Current-stage derivation

- [ ] Use the furthest phase with `workState != not_started`.
- [ ] Within it, choose the first stage that is not complete.
- [ ] Fall back to the last stage of the phase, then the last stage of the method.
- [ ] Label the result “derived from the phase board.”
- [ ] Include the phase card id and binding status.

## 5. UI

- [ ] Add one navigation item under Audit execution: “Part 21 method.”
- [ ] Render a governance header on every workspace screen.
- [ ] Header labels a stage governor as “Governing skill” and a method-wide context as “Method pack.”
- [ ] Header shows the real stage gate, not “Method-wide review,” when a stage is selected.
- [ ] Header shows graph counts, evidence count, and clock provenance.
- [ ] Stage ranges read “Stages 1–3,” not “Stages 1–2–3.”
- [ ] Stage chips scroll to the stage card.
- [ ] “Open governing skill” focuses the correct skill; disable it with a reason when no governor exists.
- [ ] “Open phase card” opens the persisted card dossier; disable it when no card exists.
- [ ] “Open audit graph” navigates to the audit-scoped graph.
- [ ] Migration table shows missing and phase-misaligned governors.
- [ ] Sub-capability inventory shows parent stages.
- [ ] Citation panel shows resolved and unresolved status with snapshot dates.
- [ ] Limits panel states what the view does not claim.
- [ ] Layout works at desktop and narrow widths.

## 6. Tests

- [ ] Citation normalization: section, paragraph, Appendix B criterion, trailing punctuation, no fuzzy matching.
- [ ] Phase-state derivation: missing card, blocked, gate pending, 100% without gate, final card.
- [ ] Current-stage derivation: furthest active phase wins over earliest incomplete phase.
- [ ] API contract: eleven stages, expected governor counts, expected missing ids, expected phase mismatches, expected citation counts.
- [ ] No stage completion when stage records do not exist.
- [ ] Phase-card binding exposes aligned and mismatched cases.
- [ ] Missing `auditId` is rejected.
- [ ] Live contract script passes against the running application.

## 7. Review evidence

Capture and state:

- [ ] Active skill row count and classification.
- [ ] Governor count, configured count, missing ids.
- [ ] Phase mismatch ids and actual versus expected phases.
- [ ] Parent method skill status.
- [ ] Phase guide status.
- [ ] Phase-card bindings for all five phases.
- [ ] Stage-level record status: present or not recorded.
- [ ] Gate decision status: present or not recorded.
- [ ] Stage evidence acceptance: present or not recorded.
- [ ] Citation count, resolved count, unresolved count, snapshot dates.
- [ ] Graph counts, ontology version, node types, and whether regulation nodes exist.
- [ ] Agent route count and whether stage bindings exist.
- [ ] Evidence count and stage attribution status.
- [ ] Clock count, next due date, and whether a durable timer exists.

## 8. Honest demo script

1. Open the method page.
2. Point to the draft badge and the approval status.
3. Show the current derived stage and read the derivation sentence.
4. Open an active-governor stage and show its questions, evidence, citations, and gate.
5. Open a missing-governor stage and show the disabled action and reason.
6. Show a phase-card binding mismatch.
7. Open the migration table and account for every active row.
8. Open the phase card and land on the correct dossier.
9. Open the graph and show the audit-scoped counts.
10. State the limits: no stage-level completion, no gate decision, no durable timer, no legal interpretation, no NRC transmission.

Do not demo a capability that the database cannot prove.
