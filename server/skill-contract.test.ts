import { describe, expect, it } from "vitest";
import { validatePhaseGuidePayload, validateSkillContractPayload } from "./skill-contract";

const routes = ["agentkit.audit.finding_challenge"];

function payload(overrides: Record<string, unknown> = {}) {
  return {
    id: "finding-challenge",
    name: "Finding challenge dialogue (Appendix B XV/XVI)",
    purpose: "Help an employee challenge a signal before drafting a finding and preserve the reasoning trail.",
    description: "Challenges a candidate finding against the requirement, objective evidence and corrective-action obligation.",
    phase: "findings",
    domain: "nuclear-qa-method",
    humanGate: "Accountable audit lead approves severity, wording, and owner before issue.",
    completionSignal: "Signal, counter-evidence test, provisional severity, rationale, and owner are captured.",
    agent: "finding-challenger",
    route: "agentkit.audit.finding_challenge",
    skillContract: "P21-SKILL-FINDING-04",
    part21Sections: ["21.21(a)"],
    appendixBCriteria: ["XV", "XVI"],
    regulatoryRefs: ["10 CFR 50 Appendix B Criterion XV"],
    requiredEvidence: ["finding-signal"],
    questions: [
      { id: "finding-signal", prompt: "What signal needs to be evaluated?", input: "text", required: true },
      { id: "finding-severity", prompt: "What is the provisional significance?", input: "choice", required: true, options: ["Critical", "Major"] },
    ],
    ...overrides,
  };
}

describe("executable skill contract validation", () => {
  it("accepts a complete contract whose route has a real handler", () => {
    expect(validateSkillContractPayload(payload(), routes)).toMatchObject({
      id: "finding-challenge",
      route: "agentkit.audit.finding_challenge",
      questionCount: 2,
    });
  });

  it("rejects a decorative route with no executable handler", () => {
    expect(() => validateSkillContractPayload(payload({ route: "agentkit.audit.decorative_only" }), routes))
      .toThrow(/no executable handler/i);
  });

  it("rejects a skill with no questions", () => {
    expect(() => validateSkillContractPayload(payload({ questions: [] }), routes)).toThrow(/at least one question/i);
  });

  it("rejects duplicate question ids because they key answers and traces", () => {
    const duplicate = payload({
      questions: [
        { id: "finding-signal", prompt: "First?", input: "text", required: true },
        { id: "finding-signal", prompt: "Second?", input: "text", required: true },
      ],
    });
    expect(() => validateSkillContractPayload(duplicate, routes)).toThrow(/duplicated/i);
  });

  it("requires options for choice and checklist questions", () => {
    const noOptions = payload({
      questions: [{ id: "finding-severity", prompt: "Significance?", input: "choice", required: true }],
    });
    expect(() => validateSkillContractPayload(noOptions, routes)).toThrow(/declares no options/i);
  });

  it("rejects non-string regulatory references instead of silently dropping them", () => {
    expect(() => validateSkillContractPayload(payload({ regulatoryRefs: ["10 CFR 21.21", 42] }), routes))
      .toThrow(/array of non-empty strings/i);
  });
});

describe("controlled phase-guide validation", () => {
  const guide = {
    name: "Nuclear QA audit phase guide",
    description: "Orders the five phases of a nuclear quality assurance audit.",
    part21Sections: ["21.21(a)"],
    appendixBCriteria: ["I", "II", "XVIII"],
    "0": { id: "scope", label: "1. Frame the audit", short: "Scope", description: "Set the boundary and risk lens." },
    "1": { id: "evidence", label: "2. Pull evidence", short: "Evidence", description: "Gather source records." },
  };

  it("accepts an ordered guide with complete phase metadata", () => {
    expect(validatePhaseGuidePayload(guide)).toEqual({ name: "Nuclear QA audit phase guide", phaseCount: 2 });
  });

  it("rejects a guide without ordered phases", () => {
    const withoutPhases = Object.fromEntries(Object.entries(guide).filter(([key]) => !/^\d+$/.test(key)));
    expect(() => validatePhaseGuidePayload(withoutPhases))
      .toThrow(/at least one ordered phase/i);
  });

  it("rejects a phase that cannot be rendered or traversed", () => {
    expect(() => validatePhaseGuidePayload({ ...guide, "1": { id: "evidence", label: "2. Pull evidence", short: "Evidence" } }))
      .toThrow(/phases\[1\]\.description/i);
  });
});
