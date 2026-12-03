import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AssurancePrincipal } from "./access-control";

const state = vi.hoisted(() => ({
  pack: null as any,
  skills: [] as any[],
  cards: [] as any[],
  evidence: [] as any[],
  snapshots: [] as any[],
  graph: null as any,
  clock: null as any,
  stageInstances: [] as any[],
}));

vi.mock("./config-store", () => ({
  getLatestControlledConfiguration: vi.fn(async () => state.pack),
  listControlledConfigurationPayloads: vi.fn(async () => state.skills),
  listControlledConfigurations: vi.fn(async () =>
    state.skills.map((entry: any) => ({
      configId: entry.configId,
      version: entry.version,
      status: "active",
    }))
  ),
}));
vi.mock("./kanban-store", () => ({
  listKanbanItems: vi.fn(async () => ({ items: state.cards })),
}));
vi.mock("./graph-store", () => ({
  listAuditGraphProjection: vi.fn(async () => state.graph),
}));
vi.mock("./domain-store", () => ({
  getDomainPortfolio: vi.fn(async () => ({ evidence: state.evidence })),
  listDomainRecords: vi.fn(async () => state.stageInstances),
}));
vi.mock("./regulatory-source", () => ({
  listSourceSnapshots: vi.fn(async () => state.snapshots),
}));
vi.mock("./part21-case", () => ({
  part21ClockBrief: vi.fn(async () => state.clock),
}));

import {
  deriveCurrentStage,
  derivePhaseWorkState,
  getPart21Method,
  normalizeCitation,
} from "./part21-method";

const method = JSON.parse(
  readFileSync(path.resolve(process.cwd(), "content/part21-method.v1.json"), "utf8")
);

const actualPhase: Record<string, string> = {
  "supplier-evaluation-transfer": "evidence",
  "appendix-b-records-audit": "closure",
  "part21-notification": "closure",
};

function skill(configId: string, phase: string | null, name = configId) {
  return {
    configId,
    version: "1.0.0",
    payload: { name, phase, domain: "nuclear-qa-method" },
  };
}

function phaseCard(
  phase: string,
  id: string,
  status: string,
  activeSkillId: string,
  activation: Record<string, unknown> | null
) {
  return {
    id,
    sourceRecordId: `AUDIT-BASELINE:${phase}`,
    baselinePhase: phase,
    status,
    activeSkillId,
    skillIds: [activeSkillId],
    skillActivation: activation,
  };
}

beforeEach(() => {
  const refs = [...new Set<string>(method.stages.flatMap((stage: any) => stage.regulatoryRefs))];
  state.pack = {
    configId: "part21-audit-method",
    version: "1.0.0",
    status: "draft",
    sourceSha256: "a".repeat(64),
    approvedBy: null,
    approvedAt: null,
    updatedAt: "2026-12-02T00:00:00.000Z",
    payload: method,
  };
  state.skills = [
    ...method.migration.governors
      .filter((entry: any) => entry.status === "existing")
      .map((entry: any) => skill(entry.skillId, actualPhase[entry.skillId] ?? entry.expectedPhase)),
    ...method.migration.subCapabilities.map((entry: any) => skill(entry.skillId, "shared")),
    skill("audit-phases", null, "Nuclear QA audit phase guide"),
  ];
  state.cards = [
    phaseCard("scope", "card-scope", "in_progress", "part21-applicability", {
      status: "executed",
      completion: 0,
    }),
    phaseCard("evidence", "card-evidence", "in_progress", "part21-discovery-clock", {
      status: "executed",
      completion: 0,
    }),
    phaseCard("traceability", "card-traceability", "in_progress", "appendix-b-interface-control", {
      status: "executed",
      completion: 0,
    }),
    phaseCard("findings", "card-findings", "in_progress", "appendix-b-nonconformance-cap", {
      status: "executed",
      completion: 100,
      runStatus: "ready_for_human_gate",
    }),
    phaseCard("closure", "card-closure", "backlog", "appendix-b-records-audit", null),
  ];
  state.evidence = Array.from({ length: 9 }, (_, index) => ({ id: `evidence-${index}` }));
  state.snapshots = [
    {
      id: "snapshot-21",
      sourceId: "ecfr-part-21",
      sourceAsOf: "2026-11-09",
      legalStatus: "unofficial-ecfr-compilation",
      provisions: refs.map((citation, index) => ({
        id: `provision-${index}`,
        citation,
        heading: `Heading for ${citation}`,
      })),
    },
  ];
  state.graph = {
    nodeCount: 20,
    edgeCount: 9,
    temporalEventCount: 26,
    ontologyVersion: "0.1-demo",
    historyComplete: true,
    capturedAt: "2026-12-02T00:00:00.000Z",
  };
  state.clock = {
    calendarApproval: "not-approved-for-reliance",
    cases: [
      {
        caseId: "case-1",
        findingId: "F-042",
        branches: [
          {
            status: "open",
            dueAt: "2027-01-17T00:00:00.000Z",
            label: "60-day evaluation",
            daysRemaining: 45,
            citation: "10 CFR 21.21",
          },
        ],
      },
    ],
  };
});

describe("method citation normalization", () => {
  it("normalizes section and paragraph punctuation without fuzzy matching", () => {
    expect(normalizeCitation("10 CFR § 21.21(a)(1)")).toBe("10 cfr part 21.21(a)(1)");
    expect(normalizeCitation("10 CFR Part 21.21(a)(1)")).toBe("10 cfr part 21.21(a)(1)");
    expect(normalizeCitation("10 CFR 21.21(a)(9)")).not.toBe(
      normalizeCitation("10 CFR 21.21(a)(1)")
    );
  });

  it("normalizes an Appendix B criterion and removes trailing punctuation", () => {
    expect(normalizeCitation("10 CFR 50 Appendix B, Criterion XVII.")).toBe(
      "10 cfr part 50 appendix b criterion xvii"
    );
  });
});

describe("phase work-state derivation", () => {
  it("never turns a missing card into work", () => {
    expect(derivePhaseWorkState(null)).toMatchObject({
      state: "not_started",
      label: "No phase card",
      completion: null,
    });
  });

  it("distinguishes a pending human gate from completion", () => {
    expect(
      derivePhaseWorkState({
        id: "card-1",
        status: "in_progress",
        skillActivation: { status: "executed", completion: 100, runStatus: "ready_for_human_gate" },
      })
    ).toMatchObject({ state: "gate_pending", completion: 100 });
  });

  it("does not infer completion from a 100% skill run alone", () => {
    expect(
      derivePhaseWorkState({
        id: "card-1",
        status: "in_progress",
        skillActivation: { status: "executed", completion: 100 },
      }).state
    ).toBe("in_progress");
  });

  it("reports a final phase card as phase completion, not stage completion", () => {
    expect(derivePhaseWorkState({ id: "card-1", status: "final" })).toMatchObject({
      state: "complete",
      label: "Phase card final",
    });
  });
});

describe("current-stage derivation", () => {
  it("selects the furthest active phase, not the earliest incomplete phase", () => {
    const stages = method.stages.map((stage: any) => ({
      ...stage,
      workState: stage.phase === "findings" ? "gate_pending" : "in_progress",
    }));
    const rollup = method.phaseRollup.map((phase: any) => ({
      ...phase,
      workState:
        phase.id === "findings"
          ? "gate_pending"
          : phase.id === "closure"
            ? "not_started"
            : "in_progress",
    }));
    expect(deriveCurrentStage(stages, rollup)?.stage).toBe(9);
  });
});

const testPrincipal: AssurancePrincipal = {
  id: "test-principal",
  actor: "Test Auditor",
  roleIds: ["auditor"],
  auditIds: ["AUD-026"],
  auditWriteIds: ["AUD-026"],
  access: "make_changes",
  isAdmin: false,
  qualified: false,
};

describe("GET /api/part21/method contract", () => {
  it("returns eleven stages, eight governors, three gaps, three mismatches and 26 resolved citations", async () => {
    const result = await getPart21Method("AUD-026", testPrincipal);
    expect(result.readOnly).toBe(true);
    expect(result.source).toBe("mysql-database");
    expect(result.method.status).toBe("draft");
    expect(result.stages).toHaveLength(11);
    expect(result.governance.governorConfiguredCount).toBe(8);
    expect(result.governance.governorCount).toBe(11);
    expect(result.governance.missingGovernorIds).toEqual([
      "p21-stage-02-regulatory-basis",
      "p21-stage-03-audit-design",
      "p21-stage-04-control-mapping",
    ]);
    expect(result.governance.phaseMisalignedGovernors.map((item: any) => item.stage)).toEqual([
      7, 8, 10,
    ]);
    expect(result.governance.citationCount).toBe(26);
    expect(result.governance.citationResolvedCount).toBe(26);
    expect(result.governance.auditEvidenceCount).toBe(9);
    expect(result.graph).toMatchObject({ nodeCount: 20, edgeCount: 9, temporalEventCount: 26 });
    expect(result.clock).toMatchObject({
      source: "computed-on-read",
      supervised: false,
      caseCount: 1,
      openBranchCount: 1,
      daysRemaining: 45,
    });
  });

  it("derives the findings stage as current and never fabricates stage completion", async () => {
    const result = await getPart21Method("AUD-026", testPrincipal);
    expect(result.currentStage?.stage).toBe(9);
    expect(result.currentStage?.methodState).toBe("gate_pending");
    expect(result.currentStage?.humanGate).toMatchObject({
      gateId: "G09-finding-approval",
      decision: "approve-finding",
    });
    expect(result.currentStage?.gate).toEqual(result.currentStage?.humanGate);
    expect(result.stages.every((stage: any) => stage.methodState !== "complete")).toBe(true);
    expect(result.governance.stageAttribution).toBe("not-recorded");
    expect(result.evidence.stageAttributed).toBe(false);
  });

  it("exposes whether the phase card is bound to the stage governor", async () => {
    const result = await getPart21Method("AUD-026", testPrincipal);
    const scope = result.stages.find((stage: any) => stage.stage === 1);
    const evidence = result.stages.find((stage: any) => stage.stage === 5);
    expect(scope!.phaseCard).toMatchObject({
      activeSkillId: "part21-applicability",
      skillAligned: true,
    });
    expect(evidence!.phaseCard).toMatchObject({
      activeSkillId: "part21-discovery-clock",
      skillAligned: false,
    });
  });

  it("requires an explicit audit scope", async () => {
    await expect(getPart21Method("")).rejects.toThrow("explicit auditId");
  });

  it("refuses to load the method map for an audit outside the principal's grant", async () => {
    await expect(getPart21Method("AUD-002", testPrincipal)).rejects.toMatchObject({
      name: "AssuranceAccessError",
      status: 404,
    });
  });
});
