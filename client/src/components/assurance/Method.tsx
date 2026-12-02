import { useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CircleAlert,
  FileCheck2,
  GitBranch,
  Network,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { Badge, Empty, Panel, ResourceState } from "./Common";
import { text, type Row } from "./api";

type MethodResource = {
  data: any;
  loading: boolean;
  error: Error | null;
  refresh: () => void;
};

const VIEW_CONTEXT: Record<
  string,
  { label: string; stage?: number; description: string }
> = {
  overview: {
    label: "Command center",
    description:
      "Portfolio and audit context. The active stage is derived from the persisted five-phase board; it is not a stage-level completion record.",
  },
  audit: {
    label: "Audit workbench",
    description:
      "The workbench executes the persisted five-phase cards. The method header shows the stage context those cards imply, not a new stage record.",
  },
  method: {
    label: "Part 21 method",
    description:
      "The read-only method map. It shows the eleven-stage design, the five-phase rollup, the active skill catalog and the stage and gate state recorded in the database.",
  },
  skills: {
    label: "Audit skills",
    description:
      "The skill library is method-wide. A skill's presence in the library does not prove it is bound to a stage, executed, or approved as a stage governor.",
  },
  governance: {
    label: "Human governance",
    description:
      "Human gates across the method. Gate metadata is shown from the controlled method pack; this screen does not create a gate decision.",
  },
  clocks: {
    label: "Case clocks",
    stage: 10,
    description:
      "Reportability and statutory clocks. The case view reports whether each recorded case is bound to a running Temporal workflow; the database remains the system of record.",
  },
  graph: {
    label: "Knowledge graph",
    stage: 6,
    description:
      "Audit-scoped graph projection. The header reports the persisted node, edge and temporal-event counts for this audit.",
  },
  controls: {
    label: "Control coverage",
    stage: 4,
    description:
      "Control coverage is a stage 4 work surface. Coverage is computed from the pinned policy baseline, not from the method map.",
  },
  evidence: {
    label: "Evidence register",
    stage: 5,
    description:
      "Evidence intake and sufficiency. Evidence is registered audit-wide; stage-level acceptance is not yet recorded.",
  },
  documents: {
    label: "Document control",
    stage: 8,
    description:
      "Controlled documents, revisions and retention. The header shows records-stage context; it does not assert stage completion.",
  },
  reports: {
    label: "Audit reports",
    stage: 11,
    description:
      "Report approval and closure. Closure is not complete until the approval, hash, graph revision and retention evidence exist.",
  },
  policy: {
    label: "Policy as code",
    stage: 4,
    description:
      "Policy bindings support the control map. A pinned policy baseline is required before coverage can be evaluated.",
  },
  regulatory: {
    label: "Regulatory sources",
    stage: 2,
    description:
      "The regulatory basis stage resolves citations to an ingested snapshot. Resolution is not a legal interpretation.",
  },
  agents: {
    label: "Agent observability",
    description:
      "Agent runs cross the method. The header shows method-wide governance; it does not imply that an agent may approve a gate.",
  },
  roles: {
    label: "Identity and role lens",
    description:
      "Persona changes emphasis, not permission. RBAC remains the authority for every read and write.",
  },
  data: {
    label: "Data plane and MCP",
    description:
      "Connector and source operations. Operational records remain database-backed; this header does not create a data fallback.",
  },
  rbac: {
    label: "Role access",
    description:
      "Access administration is method-wide. A role name in a gate is not proof that the person holding it is qualified.",
  },
  admin: {
    label: "Administration",
    description:
      "Administration is method-wide. Configuration changes require the reviewed governance path; this header is read-only.",
  },
};

const STATE_TONE: Record<string, string> = {
  complete: "ok",
  gate_pending: "warn",
  in_progress: "info",
  blocked: "danger",
  governor_missing: "danger",
  not_started: "muted",
};

function toneFor(state: string) {
  return STATE_TONE[state] ?? "muted";
}

function methodStateLabel(stage: Row) {
  if (stage.methodState === "governor_missing") return "Governor missing";
  return text(stage.methodLabel, "Unknown");
}

function factValue(value: unknown, fallback = "Not recorded") {
  return text(value, fallback);
}

function stageRange(stages: number[]) {
  if (!stages.length) return "No stages";
  if (stages.length === 1) return `Stage ${stages[0]}`;
  return `Stages ${stages[0]}–${stages[stages.length - 1]}`;
}

export function GovernanceHeader({
  auditId,
  view,
  resource,
  onOpenMethod,
  onOpenSkill,
  onNavigate,
}: {
  auditId: string;
  view: string;
  resource: MethodResource;
  onOpenMethod: () => void;
  onOpenSkill: (skillId: string) => void;
  onNavigate: (view: string) => void;
}) {
  const data = resource.data;
  const context = VIEW_CONTEXT[view] ?? {
    label: view,
    description: "This screen is governed by the controlled Part 21 method pack.",
  };
  const stage = useMemo(() => {
    if (!data?.stages) return null;
    if (context.stage) return data.stages.find((row: Row) => row.stage === context.stage) ?? null;
    if (view === "overview" || view === "audit") return data.currentStage ?? null;
    return null;
  }, [context.stage, data, view]);

  if (resource.loading)
    return (
      <section className="governance-header governance-header-loading">
        <div>
          <span className="governance-kicker">GOVERNANCE CONTEXT</span>
          <strong>Loading the controlled method pack and audit-scoped context…</strong>
        </div>
      </section>
    );

  if (resource.error || !data)
    return (
      <section className="governance-header governance-header-error">
        <div>
          <span className="governance-kicker">GOVERNANCE CONTEXT</span>
          <strong>The method context could not be loaded.</strong>
          <p>
            {resource.error?.message ??
              "No method response was returned. This screen will not substitute a generic stage label."}
          </p>
        </div>
        <button className="ghost-button" onClick={resource.refresh}>
          Retry method context
        </button>
      </section>
    );

  if (!data.configured)
    return (
      <section className="governance-header governance-header-error">
        <div>
          <span className="governance-kicker">GOVERNANCE CONTEXT</span>
          <strong>The controlled Part 21 method pack is not configured.</strong>
          <p>
            This screen is blocked from claiming a stage, gate or method status until the
            controlled method configuration exists in the database.
          </p>
        </div>
        <button className="ghost-button" onClick={resource.refresh}>
          Retry method context
        </button>
      </section>
    );

  const title = stage
    ? `Stage ${stage.stage} of 11 · ${stage.title}`
    : `Method-wide · ${context.label}`;
  const badge = stage ? methodStateLabel(stage) : data.governance.methodStatus === "active" ? "Approved method" : "Draft method pack";
  const tone = stage ? toneFor(stage.methodState) : data.governance.methodStatus === "active" ? "ok" : "warn";
  const governor = stage?.governor;
  const gate = stage?.humanGate ?? stage?.gate;
  const clockValue =
    stage?.stage === 10 && data.clock?.caseCount
      ? `${factValue(data.clock.daysRemaining)} days · ${factValue(data.clock.nextDueLabel)}`
      : stage?.stage === 10
        ? "No active case clock"
        : "No stage clock recorded";
  const graphValue = data.graph?.configured
    ? `${data.graph.nodeCount} nodes · ${data.graph.edgeCount} edges`
    : "Graph not configured";
  const evidenceValue = `${data.governance.auditEvidenceCount} registered audit-wide`;

  return (
    <section className={`governance-header tone-${tone}`}>
      <div className="governance-header-main">
        <span className="governance-kicker">
          GOVERNANCE CONTEXT · READ-ONLY · AUDIT {auditId}
        </span>
        <div className="governance-title-row">
          <h2>{title}</h2>
          <Badge tone={tone}>{badge}</Badge>
          {stage && <Badge tone="muted">Derived from phase board</Badge>}
          {!stage && <Badge tone="muted">Method-wide view</Badge>}
        </div>
        <p>{stage ? stage.purpose : context.description}</p>
      </div>
      <div className="governance-facts">
        <div className="governance-fact">
          <span>{stage ? "Governing skill" : "Method pack"}</span>
          <strong>
            {governor?.configured
              ? `${governor.id} · ${governor.version}`
              : stage
                ? "Not configured"
                : `${data.method.configId} · ${data.method.version}`}
          </strong>
          <small>
            {governor?.configured
              ? `${governor.name} · ${governor.phase ?? "no phase"}`
              : stage
                ? "The stage cannot execute until a governor is approved."
                : `Controlled method configuration · ${data.governance.governorConfiguredCount} of ${data.governance.governorCount} stage governors configured`}
          </small>
        </div>
        <div className="governance-fact">
          <span>Human gate</span>
          <strong>{gate ? gate.label : "Stage gates open on the stage surface"}</strong>
          <small>
            {gate
              ? `Eligible roles: ${(gate.eligibleRoles ?? []).join(", ")} · segregation of duties ${gate.segregationOfDuties ? "required" : "not stated"}`
              : "The method page is method-wide. Gate decisions are recorded on the stage work surface, not here."}
          </small>
        </div>
        <div className="governance-fact">
          <span>Clock</span>
          <strong>{clockValue}</strong>
          <small>
            {data.clock?.supervised
              ? "Supervised durable timer."
              : "Computed on read until a recorded case is bound to a durable Temporal workflow."}
          </small>
        </div>
        <div className="governance-fact">
          <span>Graph</span>
          <strong>{graphValue}</strong>
          <small>
            {data.graph?.configured
              ? `${data.graph.temporalEventCount} temporal events · ${data.graph.ontologyVersion ?? "ontology version not recorded"}`
              : data.graph?.error ?? "No audit-scoped graph projection is available."}
          </small>
        </div>
        <div className="governance-fact">
          <span>Evidence</span>
          <strong>{evidenceValue}</strong>
          <small>
            {data.evidence?.stageAttributed
              ? `${data.evidence.stageAttributedCount} accepted evidence record${data.evidence.stageAttributedCount === 1 ? "" : "s"} attributed to a controlled stage.`
              : "Audit-wide registration; stage attribution is enabled and awaiting the first accepted stage decision."}
          </small>
        </div>
      </div>
      <div className="governance-actions">
        <button className="ghost-button" onClick={onOpenMethod}>
          <BookOpen size={14} /> Open method map
        </button>
        {stage && governor?.configured && (
          <button className="ghost-button" onClick={() => onOpenSkill(governor.id)}>
            <Workflow size={14} /> Open governing skill
          </button>
        )}
        {stage?.stage === 10 && (
          <button className="ghost-button" onClick={() => onNavigate("clocks")}>
            <CalendarClock size={14} /> Open case clocks
          </button>
        )}
        {(stage?.stage === 6 || stage?.stage === 8) && (
          <button className="ghost-button" onClick={() => onNavigate("graph")}>
            <Network size={14} /> Open audit graph
          </button>
        )}
        <span className="governance-next">
          <ArrowRight size={13} />
          {stage ? stage.nextAction : "Review the stage table, governor bindings and gate state in the method map."}
        </span>
      </div>
    </section>
  );
}

function StageCard({
  stage,
  currentStage,
  onOpenSkill,
  onOpenPhaseCard,
  onNavigate,
}: {
  stage: Row;
  currentStage: number | null;
  onOpenSkill: (skillId: string) => void;
  onOpenPhaseCard: (cardId: string) => void;
  onNavigate: (view: string) => void;
}) {
  const governor = stage.governor ?? {};
  const phaseCard = stage.phaseCard ?? {};
  const gate = stage.humanGate ?? {};
  const citations = Array.isArray(stage.citations) ? stage.citations : [];
  const subCapabilities = Array.isArray(stage.subCapabilities) ? stage.subCapabilities : [];
  const unresolved = Number(stage.citationSummary?.unresolved ?? 0);
  return (
    <details
      id={`method-stage-${stage.stage}`}
      className={`method-stage method-state-${stage.methodState}`}
      open={stage.stage === currentStage}
    >
      <summary className="method-stage-summary">
        <span className="method-stage-number">{stage.stage}</span>
        <span className="method-stage-heading">
          <strong>{stage.title}</strong>
          <small>
            {stage.phase} rollup · {stage.purpose}
          </small>
        </span>
        <span className="method-stage-meta">
          <Badge tone={toneFor(stage.methodState)}>{methodStateLabel(stage)}</Badge>
          <Badge tone={governor.configured ? "info" : "danger"}>
            {governor.configured ? "Governor active" : "Governor missing"}
          </Badge>
          <Badge tone={unresolved ? "warn" : "ok"}>
            {stage.citationSummary?.resolved ?? 0}/{stage.citationSummary?.total ?? 0} citations
          </Badge>
        </span>
      </summary>
      <div className="method-stage-body">
        <div className="method-grid two">
          <section>
            <h4>Governing skill</h4>
            {governor.configured ? (
              <>
                <strong>{governor.name}</strong>
                <p>
                  <code>{governor.id}</code> · version {governor.version} · phase{" "}
                  {governor.phase ?? "not recorded"} · contract{" "}
                  {governor.skillContract ?? "not recorded"}
                </p>
              </>
            ) : (
              <div className="method-inline-warning">
                <CircleAlert size={15} />
                <span>
                  No active governor exists for <code>{stage.governorSkillId}</code>. The method
                  map will not substitute a sub-capability or a draft candidate.
                </span>
              </div>
            )}
            {subCapabilities.length > 0 && (
              <div className="method-chip-row">
                {subCapabilities.map((skill: Row) => (
                  <Badge key={skill.id} tone={skill.configured ? "info" : "danger"}>
                    {skill.id} {skill.configured ? "active" : "missing"}
                  </Badge>
                ))}
              </div>
            )}
          </section>
          <section>
            <h4>Derived stage context</h4>
            <p>{stage.workDetail}</p>
            <p>
              <strong>{stage.workLabel}</strong>
              {phaseCard.id ? (
                <>
                  {" "}· phase card <code>{phaseCard.id}</code>
                  {phaseCard.completion !== null ? ` · ${phaseCard.completion}% skill completion` : ""}
                </>
              ) : (
                " · no phase card is persisted for this phase."
              )}
            </p>
            {phaseCard.activeSkillId && (
              <p className={`method-phase-binding ${phaseCard.skillAligned ? "aligned" : "mismatched"}`}>
                Phase card binds <code>{phaseCard.activeSkillId}</code>
                {phaseCard.skillAligned
                  ? " · this is the stage governor."
                  : " · this is not the stage governor. The stage instance is the authoritative binding, not the phase card."}
              </p>
            )}
            {stage.stageBinding && (
              <p className={`method-phase-binding ${stage.stageBinding.governorMatchesMethod && stage.stageBinding.governorActive ? "aligned" : "mismatched"}`}>
                Stage instance binds <code>{text(stage.stageBinding.governorSkillId, "no governor")}</code>
                {stage.stageBinding.governorMatchesMethod
                  ? stage.stageBinding.governorActive
                    ? " · active governor, stage executable."
                    : " · draft governor. A qualified reviewer must activate it before the stage can start."
                  : " · the stage instance does not match the controlled method governor."}
              </p>
            )}
            <small>
              This is a phase-level derivation. It is not an 11-stage record and it does not
              assert that the stage gate has been decided.
            </small>
          </section>
        </div>

        <section>
          <h4>Purpose</h4>
          <p>{stage.purpose}</p>
        </section>

        <div className="method-grid two">
          <section>
            <h4>Key questions</h4>
            <ul className="method-list">
              {(stage.keyQuestions ?? []).map((question: string, index: number) => (
                <li key={index}>{question}</li>
              ))}
            </ul>
          </section>
          <section>
            <h4>Required evidence</h4>
            <ul className="method-list">
              {(stage.requiredEvidence ?? []).map((item: string, index: number) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </section>
        </div>

        <section>
          <h4>Regulatory anchors</h4>
          <div className="method-citations">
            {citations.map((citation: Row) => (
              <span
                key={citation.citation}
                className={`method-citation ${citation.resolved ? "resolved" : "unresolved"}`}
                title={citation.resolved ? citation.heading : citation.reason}
              >
                {citation.resolved ? <ShieldCheck size={12} /> : <CircleAlert size={12} />}
                {citation.citation}
                <small>{citation.resolved ? "resolved" : "unresolved"}</small>
              </span>
            ))}
          </div>
        </section>

        <div className="method-grid two">
          <section>
            <h4>Human gate</h4>
            <p>{gate.label}</p>
            <small>
              {gate.gateId} · decision {gate.decision} · eligible roles{" "}
              {(gate.eligibleRoles ?? []).join(", ")} · segregation of duties{" "}
              {gate.segregationOfDuties ? "required" : "not stated"}
            </small>
          </section>
          <section>
            <h4>Completion signal</h4>
            <p>{stage.completionSignal}</p>
            <small>Outputs: {(stage.outputs ?? []).join(" · ")}</small>
          </section>
        </div>

        <section className="method-next-action">
          <h4>Next action</h4>
          <p>{stage.nextAction}</p>
        </section>

        <div className="method-actions">
          <button
            className="ghost-button"
            disabled={!governor.configured}
            title={governor.configured ? "Open the active governing skill" : "No active stage governor is configured."}
            onClick={() => governor.configured && onOpenSkill(governor.id)}
          >
            <Workflow size={14} /> Open governing skill
          </button>
          <button
            className="ghost-button"
            disabled={!phaseCard.id}
            title={phaseCard.id ? "Open the persisted phase card in the audit workbench" : "No phase card exists for this phase."}
            onClick={() => phaseCard.id && onOpenPhaseCard(phaseCard.id)}
          >
            <FileCheck2 size={14} /> Open phase card
          </button>
          <button className="ghost-button" onClick={() => onNavigate("graph")}>
            <GitBranch size={14} /> Open audit graph
          </button>
        </div>
      </div>
    </details>
  );
}

export function Method({
  auditId,
  resource,
  onOpenSkill,
  onOpenPhaseCard,
  onNavigate,
}: {
  auditId: string;
  resource: MethodResource;
  onOpenSkill: (skillId: string) => void;
  onOpenPhaseCard: (cardId: string) => void;
  onNavigate: (view: string) => void;
}) {
  const data = resource.data;
  if (resource.loading)
    return (
      <Panel title="Part 21 method map">
        <ResourceState resource={resource} />
      </Panel>
    );
  if (resource.error || !data)
    return (
      <Panel title="Part 21 method map">
        <ResourceState resource={resource} />
        <Empty>
          No method response was returned. This screen will not substitute a local method
          definition, a demo stage table or a generic quality checklist.
        </Empty>
      </Panel>
    );
  if (!data.configured)
    return (
      <Panel title="Part 21 method map">
        <Empty>
          The controlled method pack is not configured. Seed or approve the method
          configuration before using this view.
        </Empty>
      </Panel>
    );

  const governance = data.governance ?? {};
  const stages = Array.isArray(data.stages) ? data.stages : [];
  const phaseRollup = Array.isArray(data.phaseRollup) ? data.phaseRollup : [];
  const governors = Array.isArray(data.governors) ? data.governors : [];
  const subCapabilities = Array.isArray(data.subCapabilities) ? data.subCapabilities : [];
  const citations = Array.isArray(data.citationResolution) ? data.citationResolution : [];
  const basis = data.method?.regulatoryBasis ?? {};
  const currentStageNumber = data.currentStage?.stage ?? null;
  const summaryCards = [
    {
      label: "Method pack",
      value: `v${data.method.version}`,
      detail: `${governance.methodStatus} · ${governance.methodApproved ? "approved" : "not approved"}`,
    },
    {
      label: "Stage governors",
      value: `${governance.governorConfiguredCount} / ${governance.governorCount}`,
      detail: `${governance.governorConfiguredCount} active · ${governance.draftGovernorIds?.length ?? 0} draft · ${governance.phaseMisalignedUnresolved ?? 0} unresolved phase mismatch`,
    },
    {
      label: "Sub-capabilities",
      value: `${governance.subCapabilityConfiguredCount} / ${governance.subCapabilityCount}`,
      detail: "shared library · not stage governors",
    },
    {
      label: "Citations resolved",
      value: `${governance.citationResolvedCount} / ${governance.citationCount}`,
      detail: "exact match to ingested snapshot",
    },
    {
      label: "Graph",
      value: data.graph?.configured ? `${data.graph.nodeCount} nodes` : "Not configured",
      detail: data.graph?.configured
        ? `${data.graph.edgeCount} edges · ${data.graph.temporalEventCount} events`
        : data.graph?.error ?? "No audit-scoped projection",
    },
    {
      label: "Evidence",
      value: `${governance.auditEvidenceCount}`,
      detail: data.evidence?.stageAttributed
        ? `${data.evidence.stageAttributedCount} accepted · stage-attributed`
        : "audit-wide · stage attribution enabled",
    },
  ];

  return (
    <div className="view-stack method-view">
      <section className="method-hero">
        <div>
          <span className="tiny-label">READ-ONLY · 11 STAGES · 5-PHASE ROLLUP</span>
          <h1>Part 21 method map</h1>
          <p>
            The method is the audit. It is not eleven new navigation items and it is not
            eleven chatbots. This map shows the controlled stage design, the skill that
            governs each stage, the gate that must be decided, the clock that may apply and
            the stage and gate state recorded in the database.
          </p>
          <div className="method-hero-badges">
            <Badge tone={governance.methodApproved ? "ok" : "warn"}>
              {governance.methodApproved ? "Approved method pack" : "Draft method pack"}
            </Badge>
            <Badge tone="info">10 CFR Part 21 + 10 CFR 50 Appendix B</Badge>
            <Badge tone={governance.governorConfiguredCount === governance.governorCount ? "ok" : "warn"}>
              {governance.governorConfiguredCount}/{governance.governorCount} governors active
            </Badge>
          </div>
        </div>
        <div className="method-hero-current">
          <span className="tiny-label">CURRENT DERIVED STAGE</span>
          <strong>
            {data.currentStage
              ? `${data.currentStage.stage} · ${data.currentStage.title}`
              : "No current stage"}
          </strong>
          <p>{data.currentStage?.derivation ?? "No phase card is available."}</p>
          <button className="ghost-button" onClick={() => onNavigate("audit")}>
            Open audit workbench
          </button>
        </div>
      </section>

      <div className="method-summary-grid">
        {summaryCards.map(card => (
          <div className="method-summary-card" key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <small>{card.detail}</small>
          </div>
        ))}
      </div>

      <Panel
        title="Licensing and scope"
        subtitle="The regulatory basis is stored in the controlled method pack and rendered read-only. It is a scope statement, not legal advice."
      >
        <div className="method-basis">
          <div className="method-basis-headline">
            <Badge tone={basis.isLicense ? "danger" : "ok"}>
              {basis.isLicense ? "License instrument" : "Not a license"}
            </Badge>
            <h3>{basis.headline}</h3>
          </div>
          <p>{basis.summary}</p>
          <div className="method-grid two">
            <section>
              <h4>Scope and exemptions</h4>
              <p>{basis.scope}</p>
              <small>
                {basis.scopeCitation} defines scope; {basis.exemptionCitation} contains
                exemptions. Applicability still requires a qualified entity-and-activity
                decision.
              </small>
            </section>
            <section>
              <h4>Appendix B is separate</h4>
              <p>{basis.appendixB}</p>
              <small>
                The eighteen QA criteria are in 10 CFR 50 Appendix B, not in Part 21.
              </small>
            </section>
          </div>
          <div className="method-license-parts">
            <span>License or approval instruments are elsewhere:</span>
            {(basis.licenseParts ?? []).map((part: string) => (
              <Badge key={part} tone="muted">
                {part}
              </Badge>
            ))}
          </div>
        </div>
      </Panel>

      <Panel
        title="Five-phase rollup"
        subtitle="The existing five activity groups remain the operating board. Each phase rolls up two or three method stages."
      >
        <div className="method-phase-strip">
          {phaseRollup.map((phase: Row) => (
            <div className={`method-phase phase-${phase.workState}`} key={phase.id}>
              <header>
                <div>
                  <strong>{phase.label}</strong>
                  <span>{stageRange(phase.stages)}</span>
                </div>
                <Badge tone={toneFor(phase.workState)}>{phase.workLabel}</Badge>
              </header>
              <p>{phase.description}</p>
              <div className="method-phase-stages">
                {phase.stages.map((number: number) => {
                  const stage = stages.find((row: Row) => row.stage === number);
                  return (
                    <button
                      key={number}
                      className={`method-phase-stage ${stage?.methodState ?? "not_started"}`}
                      onClick={() =>
                        document
                          .getElementById(`method-stage-${number}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" })
                      }
                      title={stage ? `${stage.title} · ${methodStateLabel(stage)}` : `Stage ${number}`}
                    >
                      <span>{number}</span>
                      <small>{stage?.title ?? "Stage"}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Eleven governed stages"
        subtitle="Open a stage to inspect its purpose, questions, evidence, citations, gate and next action. Stage status is derived from the persisted phase board and labelled as such."
        actions={
          <button className="ghost-button" onClick={() => onNavigate("skills")}>
            <Workflow size={14} /> Browse skills
          </button>
        }
      >
        <div className="method-stage-list">
          {stages.map((stage: Row) => (
            <StageCard
              key={stage.stage}
              stage={stage}
              currentStage={currentStageNumber}
              onOpenSkill={onOpenSkill}
              onOpenPhaseCard={onOpenPhaseCard}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </Panel>

      <Panel
        title="Migration map"
        subtitle="Every existing skill is accounted for. The table distinguishes a stage governor from a sub-capability and shows where the current phase field no longer matches the eleven-stage rollup."
      >
        <div className="method-migration-table-wrap">
          <table className="method-migration-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Expected governor</th>
                <th>Status</th>
                <th>Expected phase</th>
                <th>Actual phase</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {governors.map((governor: Row) => (
                <tr key={governor.skillId}>
                  <td>{governor.stage}</td>
                  <td>
                    <strong>{governor.skillId}</strong>
                    <small>{governor.stageTitle}</small>
                  </td>
                  <td>
                    <Badge tone={governor.configured ? "info" : "danger"}>
                      {governor.configured ? `active · ${governor.version}` : "not configured"}
                    </Badge>
                  </td>
                  <td>{governor.expectedPhase}</td>
                  <td>{governor.actualPhase ?? "—"}</td>
                  <td>
                    {!governor.configured ? (
                      <span className="method-migration-gap">Author and approve this governor.</span>
                    ) : governor.phaseAligned || governor.resolvedByStageInstance ? (
                      <span className="method-migration-ok">
                        {governor.phaseAligned ? "Aligned" : "Aligned via stage instance"}
                      </span>
                    ) : (
                      <span className="method-migration-gap">
                        Phase mismatch: move to {governor.expectedPhase} in the next skill revision.
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="method-migration-subcaps">
          <h4>Shared sub-capabilities</h4>
          <p>
            These eight skills remain valid and reusable, but they do not govern a stage.
            Their parent binding is recorded in the method pack, not inferred from the phase
            field.
          </p>
          <div className="method-chip-row">
            {subCapabilities.map((skill: Row) => (
              <Badge key={skill.skillId} tone={skill.configured ? "info" : "danger"}>
                {skill.skillId} → stage {skill.stage}
              </Badge>
            ))}
          </div>
        </div>
        <div className="method-migration-note">
          <strong>Catalog accounting:</strong> {data.sourceHealth?.skillCatalogRows ?? 0} active
          rows = {governance.governorConfiguredCount} active stage governors +{" "}
          {governance.subCapabilityConfiguredCount} shared sub-capabilities +{" "}
          {data.governance?.claudeModeCount ?? 11} Claude mode skills + 1 parent method governor.
          The phase guide is a separate rollup row and is not counted as a stage governor.{" "}
          {governance.missingGovernorIds?.length
            ? `The ${governance.missingGovernorIds.length} missing governors are not active rows.`
            : "No stage governor is missing."}
          <br />
          <strong>Phase guide:</strong> <code>{governance.phaseGuide?.id}</code> is the active
          five-phase rollup guide. The parent method skill{" "}
          <code>{data.method.parentSkillId}</code> is{" "}
          {governance.parentSkill?.configured
            ? `configured at ${governance.parentSkill.version}`
            : "not configured"}
          .
        </div>
      </Panel>

      <Panel
        title="Citation resolution and source health"
        subtitle="Each method citation is compared by exact normalized form with the ingested regulatory snapshots. A resolved citation is not a legal interpretation."
      >
        <div className="method-source-health">
          <div>
            <strong>{governance.citationResolvedCount} / {governance.citationCount}</strong>
            <span>method citations resolved</span>
          </div>
          <div>
            <strong>{data.sourceHealth?.skillCatalogRows ?? 0}</strong>
            <span>active skill catalog rows</span>
          </div>
          <div>
            <strong>{data.sourceHealth?.phaseCards ?? 0}</strong>
            <span>persisted phase cards</span>
          </div>
          <div>
            <strong>{data.sourceHealth?.regulatorySnapshots?.length ?? 0}</strong>
            <span>ingested regulatory snapshots</span>
          </div>
        </div>
        {citations.length > 0 && (
          <div className="method-citation-table">
            {citations.map((citation: Row) => (
              <div key={citation.citation} className="method-citation-row">
                <span className={citation.resolved ? "resolved" : "unresolved"}>
                  {citation.resolved ? <ShieldCheck size={13} /> : <CircleAlert size={13} />}
                  {citation.citation}
                </span>
                <small>
                  {citation.resolved
                    ? `${citation.heading} · ${citation.sourceId} · as of ${citation.sourceAsOf}`
                    : citation.reason}
                </small>
              </div>
            ))}
          </div>
        )}
        <div className="method-source-list">
          {(data.sourceHealth?.regulatorySnapshots ?? []).map((snapshot: Row) => (
            <div key={snapshot.id}>
              <strong>{snapshot.sourceId}</strong>
              <span>
                {snapshot.provisions} provisions · as of {snapshot.sourceAsOf} ·{" "}
                {snapshot.legalStatus}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="What this view does not claim"
        subtitle="The method map is intentionally narrower than a stage execution record."
      >
        <ul className="method-limits">
          {(data.method?.limits ?? []).map((limit: string, index: number) => (
            <li key={index}>{limit}</li>
          ))}
        </ul>
        <div className="method-final-actions">
          <button className="primary-button" onClick={() => onNavigate("audit")}>
            Open the audit workbench
          </button>
          <button className="ghost-button" onClick={() => onNavigate("skills")}>
            Open the skill library
          </button>
          <button className="ghost-button" onClick={resource.refresh}>
            Refresh method context
          </button>
        </div>
      </Panel>
    </div>
  );
}
