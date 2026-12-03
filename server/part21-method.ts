import { getLatestControlledConfiguration, listControlledConfigurationPayloads, listControlledConfigurations } from "./config-store";
import { listKanbanItems } from "./kanban-store";
import { listAuditGraphProjection } from "./graph-store";
import { getDomainPortfolio, listDomainRecords } from "./domain-store";
import { listSourceSnapshots } from "./regulatory-source";
import { part21ClockBrief } from "./part21-case";
import { supervisionStatus } from "./part21-supervision";
import { assertAuditPermission, type AssurancePrincipal } from "./access-control";

type MethodStage = {
  stage: number;
  id: string;
  title: string;
  phase: string;
  governorSkillId: string;
  subCapabilities: string[];
  purpose: string;
  entryCriteria: string[];
  keyQuestions: string[];
  requiredEvidence: string[];
  regulatoryRefs: string[];
  humanGate: {
    gateId: string;
    label: string;
    decision: string;
    eligibleRoles: string[];
    segregationOfDuties: boolean;
  };
  completionSignal: string;
  outputs: string[];
  nextAction: string;
  clocks?: Array<Record<string, unknown>>;
};

type MethodPayload = {
  id: string;
  title: string;
  version: string;
  scope: string;
  parentSkillId: string;
  purpose: string;
  regulatoryBasis: Record<string, unknown>;
  phaseRollup: Array<{ id: string; label: string; stages: number[]; description: string }>;
  stages: MethodStage[];
  migration: {
    governors: Array<{ skillId: string; stage: number; expectedPhase: string; status: string }>;
    subCapabilities: Array<{ skillId: string; stage: number }>;
    phaseGuide: Record<string, unknown>;
  };
  limits: string[];
};

type WorkState = "complete" | "gate_pending" | "in_progress" | "blocked" | "not_started";

function executionMethodState(status: string): WorkState {
  if (status === "complete") return "complete";
  if (status === "gate_pending") return "gate_pending";
  if (status === "blocked") return "blocked";
  if (status === "in_progress" || status === "evidence_pending" || status === "returned") return "in_progress";
  return "not_started";
}

function executionLabel(status: string) {
  if (status === "complete") return "Stage complete";
  if (status === "gate_pending") return "Stage gate pending";
  if (status === "blocked") return "Stage blocked";
  if (status === "evidence_pending") return "Evidence pending";
  if (status === "returned") return "Returned for rework";
  if (status === "in_progress") return "Stage in progress";
  return "Stage not started";
}

/**
 * Citations are compared by their normalized form, never by fuzzy matching.
 * The resolver proves an exact provision exists in the ingested snapshot. It
 * does not interpret the provision and it does not establish legal sufficiency.
 */
export function normalizeCitation(value: string) {
  return String(value)
    .toLowerCase()
    .replace(/§/g, " ")
    .replace(/^10\s*cfr\s*(?:part\s*)?(\d+)/, "10 cfr part $1")
    .replace(/appendix\s+b\s*,?\s*criterion/g, "appendix b criterion")
    .replace(/[.,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function derivePhaseWorkState(card: any): {
  state: WorkState;
  label: string;
  detail: string;
  completion: number | null;
  cardId: string | null;
  cardStatus: string | null;
  activationStatus: string | null;
  runStatus: string | null;
} {
  if (!card) {
    return {
      state: "not_started",
      label: "No phase card",
      detail: "No persisted five-phase baseline card exists for this phase.",
      completion: null,
      cardId: null,
      cardStatus: null,
      activationStatus: null,
      runStatus: null,
    };
  }
  const activation = card.skillActivation && typeof card.skillActivation === "object" ? card.skillActivation : {};
  const completion = Number.isFinite(Number(activation.completion)) ? Number(activation.completion) : null;
  const activationStatus = activation.status ? String(activation.status) : null;
  const runStatus = activation.runStatus ? String(activation.runStatus) : null;
  const cardStatus = card.status ? String(card.status) : null;
  const base = {
    completion,
    cardId: card.id ? String(card.id) : null,
    cardStatus,
    activationStatus,
    runStatus,
  };
  if (cardStatus === "blocked" || runStatus === "failed") {
    return { ...base, state: "blocked", label: "Blocked", detail: "The persisted phase card is blocked or its skill run failed." };
  }
  if (runStatus === "ready_for_human_gate" && completion !== null && completion >= 100) {
    return { ...base, state: "gate_pending", label: "Human gate pending", detail: "The phase skill reached 100% and is waiting for a human gate decision; that is not stage completion." };
  }
  if (cardStatus === "final") {
    return { ...base, state: "complete", label: "Phase card final", detail: "The persisted five-phase card is final. This is a phase-level state, not an 11-stage completion record." };
  }
  if (activationStatus === "executed" || cardStatus === "in_progress" || cardStatus === "review") {
    return {
      ...base,
      state: "in_progress",
      label: activationStatus === "executed" ? "More context required" : "In progress",
      detail: "The persisted five-phase card is active. Stage-level completion and evidence acceptance are not recorded by that card.",
    };
  }
  return { ...base, state: "not_started", label: "Not started", detail: "The persisted phase card exists but has no active skill execution." };
}

/**
 * The phase board can hold several phases open at once. The current stage is
 * the furthest phase that has actually started, not the earliest phase that is
 * still incomplete. A backlog card is not activity.
 */
export function deriveCurrentStage(stages: any[], phaseRollup: any[]) {
  if (!stages.length) return null;
  const stageByNumber = new Map(stages.map(stage => [Number(stage.stage), stage]));
  const activePhases = phaseRollup.filter(phase => phase.workState !== "not_started");
  const currentPhase = activePhases[activePhases.length - 1] ?? phaseRollup[0] ?? null;
  if (!currentPhase) return stages[0];
  const phaseStages = (currentPhase.stages ?? [])
    .map((number: number) => stageByNumber.get(Number(number)))
    .filter(Boolean);
  return (
    phaseStages.find((stage: any) => stage.workState !== "complete") ??
    phaseStages[phaseStages.length - 1] ??
    stages[stages.length - 1]
  );
}

function skillSummary(id: string, catalog: Map<string, any>) {
  const row = catalog.get(id);
  if (!row) return { id, configured: false as const };
  const payload = row.payload && typeof row.payload === "object" ? row.payload : {};
  return {
    id,
    configured: true as const,
    version: String(row.version ?? ""),
    name: payload.name ? String(payload.name) : id,
    phase: payload.phase ? String(payload.phase) : null,
    domain: payload.domain ? String(payload.domain) : null,
    skillContract: payload.skillContract ? String(payload.skillContract) : null,
    humanGate: payload.humanGate ? String(payload.humanGate) : null,
  };
}

function uniqueCitations(stages: MethodStage[]) {
  return [...new Set(stages.flatMap(stage => stage.regulatoryRefs ?? []))];
}

export async function getPart21Method(auditId: string, principal?: AssurancePrincipal) {
  const scopedAuditId = String(auditId ?? "").trim();
  if (!scopedAuditId) throw new Error("An explicit auditId is required to load the Part 21 method map.");
  if (!principal) throw new Error("A trusted audit-scoped principal is required to load the Part 21 method map.");
  assertAuditPermission(principal, scopedAuditId, false);

  const pack = await getLatestControlledConfiguration<MethodPayload>("method", "part21-audit-method");
  const method = pack.payload;
  if (!method || !Array.isArray(method.stages) || method.stages.length !== 11) {
    throw new Error("The controlled Part 21 method pack does not contain eleven stages; the method map is blocked.");
  }

  const [skills, skillHeaders, kanban, portfolio, snapshots, clockBrief, stageInstances] = await Promise.all([
    listControlledConfigurationPayloads<any>("skill"),
    listControlledConfigurations("skill"),
    listKanbanItems(scopedAuditId),
    getDomainPortfolio(scopedAuditId),
    listSourceSnapshots(),
    part21ClockBrief(scopedAuditId, {}, principal).catch(() => null),
    listDomainRecords<Record<string, unknown>>("stage_instance", scopedAuditId).catch(() => []),
  ]);
  const stageInstanceByStage = new Map<number, Record<string, unknown>>();
  for (const instance of stageInstances) stageInstanceByStage.set(Number(instance.stage), instance);
  const draftSkillIds = new Set(skillHeaders.filter(row => row.status === "draft").map(row => String(row.configId)));

  const catalog = new Map<string, any>();
  for (const row of skills) catalog.set(String(row.configId), row);

  const graph = await listAuditGraphProjection(scopedAuditId)
    .then((projection: any) => ({
      configured: true,
      nodeCount: Number(projection.nodeCount ?? 0),
      edgeCount: Number(projection.edgeCount ?? 0),
      temporalEventCount: Number(projection.temporalEventCount ?? 0),
      ontologyVersion: projection.ontologyVersion ?? null,
      historyComplete: projection.historyComplete === true,
      capturedAt: projection.capturedAt ?? null,
      error: null as string | null,
    }))
    .catch((error: unknown) => ({
      configured: false,
      nodeCount: 0,
      edgeCount: 0,
      temporalEventCount: 0,
      ontologyVersion: null,
      historyComplete: false,
      capturedAt: null,
      error: error instanceof Error ? error.message : "Graph projection unavailable",
    }));
  const clockCases = Array.isArray(clockBrief?.cases) ? clockBrief.cases : [];
  const clockSupervision = await Promise.all(clockCases.map(async (item: any) => {
    try { return { caseId: String(item.caseId), ...(await supervisionStatus(String(item.caseId))) }; }
    catch { return { caseId: String(item.caseId), bound: false, running: null }; }
  }));
  const supervisedCases = clockSupervision.filter(item => item.bound && item.running === true);
  const allClocksSupervised = clockCases.length > 0 && supervisedCases.length === clockCases.length;
  const stageEvidenceDecisions = stageInstances.flatMap((instance: any) => {
    const decisions = Array.isArray(instance.evidenceDecisions) ? instance.evidenceDecisions : [];
    return decisions.map((decision: any) => ({
      stage: Number(instance.stage),
      stageId: String(instance.stageId ?? ""),
      evidenceId: String(decision.evidenceId ?? ""),
      decision: String(decision.decision ?? ""),
      decidedBy: decision.decidedBy ?? null,
      decidedAt: decision.decidedAt ?? null,
    }));
  }).filter((decision: any) => decision.evidenceId);
  const acceptedStageEvidence = stageEvidenceDecisions.filter((decision: any) => decision.decision === "accepted");
  const attributedEvidenceIds = [...new Set(acceptedStageEvidence.map((decision: any) => decision.evidenceId))];

  const cards = (kanban.items ?? [])
    .filter((item: any) => String(item.sourceRecordId ?? "").startsWith("AUDIT-BASELINE:"))
    .sort((a: any, b: any) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
  const cardByPhase = new Map<string, any>();
  const duplicatePhaseCards: string[] = [];
  for (const card of cards) {
    const phase = String(card.baselinePhase ?? "");
    if (!phase) continue;
    if (cardByPhase.has(phase)) duplicatePhaseCards.push(phase);
    else cardByPhase.set(phase, card);
  }

  const provisionIndex = new Map<string, { citation: string; provisionId: string; heading: string; snapshotId: string; sourceId: string; sourceAsOf: string }>();
  for (const snapshot of snapshots) {
    for (const provision of snapshot.provisions ?? []) {
      const key = normalizeCitation(provision.citation);
      if (!provisionIndex.has(key)) {
        provisionIndex.set(key, {
          citation: provision.citation,
          provisionId: provision.id,
          heading: provision.heading,
          snapshotId: snapshot.id,
          sourceId: snapshot.sourceId,
          sourceAsOf: snapshot.sourceAsOf,
        });
      }
    }
  }

  const stages = method.stages
    .slice()
    .sort((a, b) => a.stage - b.stage)
    .map(stage => {
      const phaseCard = cardByPhase.get(stage.phase);
      const work = derivePhaseWorkState(phaseCard);
      const governor = skillSummary(stage.governorSkillId, catalog);
      const stageInstance = stageInstanceByStage.get(stage.stage) ?? null;
      const stageGovernorId = stageInstance ? String(stageInstance.governorSkillId ?? "") : "";
      const stageGovernorBound = Boolean(stageGovernorId) && stageGovernorId === stage.governorSkillId;
      const subCapabilities = (stage.subCapabilities ?? []).map(id => skillSummary(id, catalog));
      const citations = (stage.regulatoryRefs ?? []).map(citation => {
        const match = provisionIndex.get(normalizeCitation(citation));
        return match
          ? { ...match, citation, resolved: true, reason: null as string | null }
          : {
              citation,
              resolved: false,
              provisionId: null,
              heading: null,
              snapshotId: null,
              sourceId: null,
              sourceAsOf: null,
              reason: "No exact provision match in the ingested regulatory snapshots. Do not treat this citation as verified.",
            };
      });
      return {
        ...stage,
        governor,
        subCapabilities,
        citations,
        citationSummary: {
          total: citations.length,
          resolved: citations.filter(citation => citation.resolved).length,
          unresolved: citations.filter(citation => !citation.resolved).map(citation => citation.citation),
        },
        phaseCard: {
          id: work.cardId,
          status: work.cardStatus,
          completion: work.completion,
          activationStatus: work.activationStatus,
          runStatus: work.runStatus,
          activeSkillId: phaseCard?.activeSkillId ? String(phaseCard.activeSkillId) : null,
          skillAligned:
            Boolean(phaseCard?.activeSkillId) &&
            String(phaseCard.activeSkillId) === stage.governorSkillId,
        },
        stageBinding: {
          instanceId: stageInstance ? String(stageInstance.id ?? "") : null,
          status: stageInstance ? String(stageInstance.status ?? "not_started") : "not_initialized",
          governorSkillId: stageGovernorId || null,
          governorMatchesMethod: stageGovernorBound,
          governorActive: governor.configured,
          bindingSource: stageGovernorBound ? "stage_instance" : "method_only",
          resolution: stageGovernorBound
            ? "The phase card is a phase-level work surface. The stage instance binds this stage's actual governor, so the phase-card skill label does not gate the stage."
            : "No stage instance binds this governor yet. Initialize the stage record before treating the stage as executable.",
        },
        workState: work.state,
        workLabel: work.label,
        workDetail: work.detail,
        phaseState: work.state,
        phaseLabel: work.label,
        methodState: !governor.configured
          ? "governor_missing"
          : stageInstance
            ? executionMethodState(String(stageInstance.status ?? "not_started"))
            : work.state,
        methodLabel: !governor.configured
          ? "Governor not configured"
          : stageInstance
            ? executionLabel(String(stageInstance.status ?? "not_started"))
            : work.label,
        nextAction: governor.configured
          ? work.state === "not_started"
            ? stage.nextAction
            : work.state === "gate_pending"
              ? "Open the persisted phase card and record the human gate decision; do not treat the gate as a stage completion."
              : stage.nextAction
          : "Author and approve the stage governor before this stage can be executed. The method map will not substitute a sub-capability for a missing governor.",
      };
    });

  const stageByNumber = new Map(stages.map(stage => [stage.stage, stage]));
  const phaseRollup = (method.phaseRollup ?? []).map(phase => {
    const phaseStages = phase.stages.map(number => stageByNumber.get(number)).filter(Boolean) as typeof stages;
    const counts = phaseStages.reduce<Record<string, number>>((accumulator, stage) => {
      accumulator[stage.phaseState] = (accumulator[stage.phaseState] ?? 0) + 1;
      return accumulator;
    }, {});
    return {
      ...phase,
      stageCount: phaseStages.length,
      counts,
      workState: derivePhaseWorkState(cardByPhase.get(phase.id)).state,
      workLabel: derivePhaseWorkState(cardByPhase.get(phase.id)).label,
    };
  });

  const phaseCurrentStage = deriveCurrentStage(stages, phaseRollup);
  const executionCurrentStage =
    stageInstances.length > 0
      ? stages.find(stage => stage.stageBinding.status !== "complete") ?? stages[stages.length - 1]
      : null;
  const currentStage = executionCurrentStage ?? phaseCurrentStage;
  const stageExecutionCounts = stages.reduce<Record<string, number>>((accumulator, stage) => {
    const status = String(stage.stageBinding.status ?? "not_initialized");
    accumulator[status] = (accumulator[status] ?? 0) + 1;
    return accumulator;
  }, {});

  const governors = (method.migration?.governors ?? []).map(entry => {
    const skill = skillSummary(entry.skillId, catalog);
    return {
      ...entry,
      ...skill,
      phaseAligned: skill.configured && skill.phase === entry.expectedPhase,
      stageTitle: stageByNumber.get(entry.stage)?.title ?? null,
    };
  });
  const subCapabilities = (method.migration?.subCapabilities ?? []).map(entry => {
    const skill = skillSummary(entry.skillId, catalog);
    return {
      ...entry,
      ...skill,
      parentStage: stageByNumber.get(entry.stage) ?? null,
    };
  });
  const parentSkill = skillSummary(method.parentSkillId, catalog);
  const phaseGuide = skillSummary(String(method.migration?.phaseGuide?.configId ?? "audit-phases"), catalog);

  const allCitations = uniqueCitations(method.stages);
  const citationResolution = allCitations.map(citation => {
    const match = provisionIndex.get(normalizeCitation(citation));
    return match
      ? { citation, resolved: true, provisionId: match.provisionId, heading: match.heading, snapshotId: match.snapshotId, sourceId: match.sourceId, sourceAsOf: match.sourceAsOf, reason: null as string | null }
      : { citation, resolved: false, provisionId: null, heading: null, snapshotId: null, sourceId: null, sourceAsOf: null, reason: "No exact provision match in the ingested regulatory snapshots." };
  });

  const evidence = Array.isArray(portfolio.evidence) ? portfolio.evidence : [];
  const openBranches = (clockBrief?.cases ?? []).flatMap((clockCase: any) =>
    (clockCase.branches ?? [])
      .filter((branch: any) => ["open", "due_soon", "overdue"].includes(String(branch.status ?? "")))
      .map((branch: any) => ({ ...branch, caseId: clockCase.caseId, findingId: clockCase.findingId ?? null }))
  );
  const sortedBranches = openBranches
    .filter((branch: any) => branch.dueAt)
    .sort((a: any, b: any) => String(a.dueAt).localeCompare(String(b.dueAt)));
  const nextBranch = sortedBranches[0] ?? null;

  return {
    source: "mysql-database",
    readOnly: true,
    auditId: scopedAuditId,
    generatedAt: new Date().toISOString(),
    configured: true,
    method: {
      configId: pack.configId,
      version: pack.version,
      status: pack.status,
      sourceSha256: pack.sourceSha256,
      approvedBy: pack.approvedBy ?? null,
      approvedAt: pack.approvedAt ?? null,
      updatedAt: pack.updatedAt ?? null,
      title: method.title,
      scope: method.scope,
      purpose: method.purpose,
      parentSkillId: method.parentSkillId,
      regulatoryBasis: method.regulatoryBasis,
      limits: method.limits ?? [],
    },
    governance: {
      methodStatus: pack.status,
      methodApproved: pack.status === "active" && Boolean(pack.approvedBy),
      parentSkill,
      governorCount: governors.length,
      governorConfiguredCount: governors.filter(governor => governor.configured).length,
      missingGovernorIds: governors.filter(governor => !governor.configured).map(governor => governor.skillId),
      draftGovernorIds: governors.filter(governor => !governor.configured && draftSkillIds.has(governor.skillId)).map(governor => governor.skillId),
      phaseMisalignedGovernors: governors.filter(governor => governor.configured && !governor.phaseAligned).map(governor => ({
        skillId: governor.skillId,
        expectedPhase: governor.expectedPhase,
        actualPhase: governor.phase,
        stage: governor.stage,
        resolvedByStageInstance: Boolean(stageInstanceByStage.get(governor.stage) && String(stageInstanceByStage.get(governor.stage)?.governorSkillId ?? "") === governor.skillId),
      })),
      phaseMisalignedUnresolved: governors.filter(governor => governor.configured && !governor.phaseAligned && !(stageInstanceByStage.get(governor.stage) && String(stageInstanceByStage.get(governor.stage)?.governorSkillId ?? "") === governor.skillId)).length,
      subCapabilityCount: subCapabilities.length,
      subCapabilityConfiguredCount: subCapabilities.filter(skill => skill.configured).length,
      claudeModeCount: skills.filter(skill => Number((skill.payload as any)?.claudeMode) >= 1).length,
      phaseGuide,
      phaseGuideTargetRole: method.migration?.phaseGuide?.targetRole ?? "five-phase rollup configuration",
      citationCount: allCitations.length,
      citationResolvedCount: citationResolution.filter(citation => citation.resolved).length,
      citationUnresolved: citationResolution.filter(citation => !citation.resolved).map(citation => citation.citation),
      auditEvidenceCount: evidence.length,
      stageAttribution: stageInstances.length === 11 ? "recorded" : stageInstances.length > 0 ? "partial" : "not-recorded",
      stageInstanceCount: stageInstances.length,
      stageExecutionCounts,
      derivation:
        stageInstances.length === 11
          ? "Stage execution status comes from the eleven persisted stage records. The five-phase cards remain a separate phase-level work surface and do not determine stage completion."
          : "Stage status falls back to the five-phase baseline cards because not all eleven stage records exist.",
    },
    stages,
    phaseRollup,
    currentStage: currentStage
      ? {
          stage: currentStage.stage,
          title: currentStage.title,
          phase: currentStage.phase,
          methodState: currentStage.methodState,
          methodLabel: currentStage.methodLabel,
          governor: currentStage.governor,
          gate: currentStage.humanGate,
          humanGate: currentStage.humanGate,
          nextAction: currentStage.nextAction,
          derivation:
            executionCurrentStage && currentStage === executionCurrentStage
              ? "Derived from the persisted eleven-stage record set: the first stage that is not complete."
              : currentStage.workDetail,
          phaseCardId: currentStage.phaseCard.id,
          phaseCardActiveSkillId: currentStage.phaseCard.activeSkillId,
          phaseCardSkillAligned: currentStage.phaseCard.skillAligned,
          stageBinding: currentStage.stageBinding,
          phaseState: currentStage.phaseState,
          phaseLabel: currentStage.phaseLabel,
        }
      : null,
    phaseCurrentStage: phaseCurrentStage
      ? {
          stage: phaseCurrentStage.stage,
          title: phaseCurrentStage.title,
          methodState: phaseCurrentStage.phaseState,
          methodLabel: phaseCurrentStage.phaseLabel,
          derivation: phaseCurrentStage.workDetail,
        }
      : null,
    governors,
    subCapabilities,
    citationResolution,
    graph,
    clock: {
      source: allClocksSupervised ? "temporal-supervised" : "computed-on-read",
      supervised: allClocksSupervised,
      supervisedCases: supervisedCases.length,
      cases: clockSupervision,
      calendarApproval: clockBrief?.calendarApproval ?? "not-available",
      caseCount: clockBrief?.cases?.length ?? 0,
      openBranchCount: openBranches.length,
      overdueCount: openBranches.filter((branch: any) => branch.status === "overdue").length,
      dueSoonCount: openBranches.filter((branch: any) => branch.status === "due_soon").length,
      nextDueAt: nextBranch?.dueAt ?? null,
      nextDueLabel: nextBranch?.label ?? null,
      nextDueCitation: nextBranch?.citation ?? null,
      daysRemaining: nextBranch?.daysRemaining ?? null,
      note: clockBrief?.calendarApproval === "approved-governed"
        ? allClocksSupervised
          ? "Every recorded case is bound to a running Temporal workflow. The durable worker supervises the statutory due dates and writes reminder and overdue notices against the approved business calendar; the database remains the system of record."
          : "Statutory clocks are computed from recorded facts; the durable worker writes reminder and overdue notices against the approved business calendar."
        : "Statutory clocks are computed from recorded facts; the durable worker writes reminder and overdue notices. The declared business calendar is not approved for reliance, so working-day deadlines remain provisional.",
    },
    evidence: {
      auditWideRegistered: evidence.length,
      stageAttributed: acceptedStageEvidence.length > 0,
      stageAttributedCount: attributedEvidenceIds.length,
      stageDecisionCount: stageEvidenceDecisions.length,
      stageAttribution: stageEvidenceDecisions,
      note: acceptedStageEvidence.length > 0
        ? `${attributedEvidenceIds.length} accepted evidence record${attributedEvidenceIds.length === 1 ? " is" : "s are"} attributed to a controlled stage through persisted stage-instance decisions. Rejected and requested evidence remains visible in the decision history and is not counted as attributed.`
        : "Stage evidence attribution is enabled from persisted stage-instance decisions. No evidence has been accepted against a stage yet, so the map reports audit-wide registration without inventing a stage count.",
    },
    sourceHealth: {
      skillCatalogRows: skills.length,
      phaseCards: cards.length,
      duplicatePhaseCards: [...new Set(duplicatePhaseCards)],
      regulatorySnapshots: snapshots.map(snapshot => ({
        id: snapshot.id,
        sourceId: snapshot.sourceId,
        sourceAsOf: snapshot.sourceAsOf,
        provisions: snapshot.provisions?.length ?? 0,
        legalStatus: snapshot.legalStatus,
      })),
    },
  };
}
