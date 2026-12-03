import { describe, expect, it } from "vitest";
import { configurationDigest } from "./config-governance";
import { getSkillRegistry } from "./skill-registry";
import { claudePart21Modes } from "../shared/claude-part21-modes";

function governedRow(skill: (typeof claudePart21Modes)[number], overrides: Record<string, unknown> = {}) {
  return {
    kind: "skill",
    configId: skill.id,
    version: `P21-CLAUDE-MODE-${String(skill.claudeMode).padStart(2, "0")}.1`,
    sourceSha256: configurationDigest(skill),
    status: "active",
    approvedBy: "owner-review",
    approvedAt: "2026-12-02T12:00:00.000Z",
    approvalDecisionId: `review-${skill.claudeMode}`,
    governanceVerified: true,
    payload: skill,
    ...overrides,
  } as any;
}

const routes = claudePart21Modes.map(skill => skill.route);

describe("governed Claude mode registry", () => {
  it("reports eleven of eleven modes covered only with digest, governance and handler proof", async () => {
    const registry = await getSkillRegistry({
      rows: claudePart21Modes.map(skill => governedRow(skill)),
      routes,
    });
    expect(registry.counts.claudeModes).toBe(11);
    expect(registry.counts.claudeModesCovered).toBe(11);
    expect(registry.counts.activeSkills).toBe(11);
    expect(registry.counts.activeGoverned).toBe(11);
    expect(registry.counts.activeDigestValid).toBe(11);
    expect(registry.counts.activeHandlerPresent).toBe(11);
    expect(registry.allClaudeModesCovered).toBe(true);
    expect(registry.allActiveGoverned).toBe(true);
    expect(registry.claude.modeCoverage).toBe("11/11");
    expect(registry.claude.modes.every(mode => mode.registered && mode.active)).toBe(true);
  });

  it("withholds coverage when a payload digest no longer matches the governed revision", async () => {
    const rows = claudePart21Modes.map(skill => governedRow(skill));
    rows[3] = { ...rows[3], sourceSha256: "0".repeat(64) };
    const registry = await getSkillRegistry({ rows, routes });
    expect(registry.counts.claudeModesCovered).toBe(10);
    expect(registry.allClaudeModesCovered).toBe(false);
    expect(registry.claude.modes.find(mode => mode.mode === 4)?.digestValid).toBe(false);
  });

  it("withholds coverage when a route has no executable handler", async () => {
    const registry = await getSkillRegistry({
      rows: claudePart21Modes.map(skill => governedRow(skill)),
      routes: routes.filter(route => route !== claudePart21Modes[6].route),
    });
    expect(registry.counts.claudeModesCovered).toBe(10);
    expect(registry.claude.modes.find(mode => mode.mode === 7)?.handlerPresent).toBe(false);
    expect(registry.counts.activeHandlerPresent).toBe(10);
  });

  it("withholds coverage when governance verification is absent", async () => {
    const rows = claudePart21Modes.map(skill => governedRow(skill));
    rows[8] = { ...rows[8], governanceVerified: false };
    const registry = await getSkillRegistry({ rows, routes });
    expect(registry.counts.claudeModesCovered).toBe(10);
    expect(registry.allActiveGoverned).toBe(false);
  });

  it("counts superseded drafts separately without treating them as active", async () => {
    const rows = [
      ...claudePart21Modes.map(skill => governedRow(skill)),
      governedRow(claudePart21Modes[0], {
        version: "P21-CLAUDE-MODE-01.0",
        status: "draft",
        approvedBy: null,
        approvedAt: null,
        approvalDecisionId: null,
        governanceVerified: false,
      }),
    ];
    const registry = await getSkillRegistry({ rows, routes });
    expect(registry.counts.activeSkills).toBe(11);
    expect(registry.counts.supersededDrafts).toBe(1);
    expect(registry.drafts[0].status).toBe("draft");
    expect(registry.drafts[0].supersededBy).toBe("P21-CLAUDE-MODE-01.1");
  });

  it("reports structured Part 21 and Appendix B citations in the registry proof", async () => {
    const { regulatoryRefs: _regulatoryRefs, ...base } = claudePart21Modes[0];
    const skill = {
      ...base,
      part21Sections: ["21.21(a)"],
      appendixBCriteria: ["XV"],
    } as any;
    const registry = await getSkillRegistry({
      rows: [governedRow(skill)],
      routes: [skill.route],
    });
    expect(registry.skills[0].regulatoryRefs).toEqual([
      "10 CFR 21.21(a)",
      "10 CFR 50 Appendix B Criterion XV",
    ]);
  });
});
