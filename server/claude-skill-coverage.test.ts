import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getExecutableSkillRoutes } from "./agentkit";
import { auditSkills } from "../shared/skills";
import { nuclearPart21Skills } from "../shared/nuclear-skills";
import { CLAUDE_SKILL_SOURCE_SHA256, claudePart21Modes, claudeModeCoverage } from "../shared/claude-part21-modes";

const sourcePath = resolve(process.cwd(), "docs/skills/nuclear-part21-audit/source/CLAUDE-SKILL.md");
const source = readFileSync(sourcePath);
const sourceText = source.toString("utf8");
const knownSkills = new Set([
  ...auditSkills.map(skill => skill.id),
  ...nuclearPart21Skills.map(skill => skill.id),
  "p21-stage-02-regulatory-basis",
  "p21-stage-03-audit-design",
  "p21-stage-04-control-mapping",
]);

describe("Claude nuclear Part 21 skill provenance", () => {
  it("retains the exact uploaded source and byte size", () => {
    expect(createHash("sha256").update(source).digest("hex")).toBe(CLAUDE_SKILL_SOURCE_SHA256);
    expect(source.length).toBe(50992);
  });

  it("contains the eleven-mode router from the uploaded skill", () => {
    const modes = Array.from(sourceText.matchAll(/^\|\s*\*\*(\d+)\.\s*([^|*]+?)\s*\*\*\s*\|/gm)).map(match => Number(match[1]));
    expect(modes).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(sourceText).toContain("10 CFR Part 21");
    expect(sourceText).toContain("10 CFR 50 Appendix B");
  });
});

describe("Claude mode implementation contracts", () => {
  it("implements every uploaded mode exactly once with a unique governed skill and route", () => {
    expect(claudePart21Modes).toHaveLength(11);
    expect(new Set(claudePart21Modes.map(skill => skill.claudeMode))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
    expect(new Set(claudePart21Modes.map(skill => skill.id)).size).toBe(11);
    expect(new Set(claudePart21Modes.map(skill => skill.route)).size).toBe(11);
    expect(new Set(claudePart21Modes.map(skill => skill.skillContract)).size).toBe(11);
  });

  it("gives every mode questions, evidence, regulatory references, a human gate and a real handler", () => {
    const routes = new Set(getExecutableSkillRoutes());
    for (const skill of claudePart21Modes) {
      expect(skill.questions.length, `${skill.id} questions`).toBeGreaterThanOrEqual(3);
      expect(skill.questions.every(question => Boolean(question.id) && Boolean(question.prompt)), `${skill.id} question text`).toBe(true);
      expect(skill.requiredEvidence?.length ?? 0, `${skill.id} evidence`).toBeGreaterThanOrEqual(3);
      expect(skill.regulatoryRefs?.length ?? 0, `${skill.id} citations`).toBeGreaterThanOrEqual(2);
      expect(skill.humanGate, `${skill.id} human gate`).toBeTruthy();
      expect(skill.sourceSkill, `${skill.id} source skill`).toBe("nuclear-part21-audit");
      expect(routes.has(skill.route), `${skill.id} handler`).toBe(true);
      expect(skill.delegatesTo?.length ?? 0, `${skill.id} delegation`).toBeGreaterThan(0);
      for (const delegate of skill.delegatesTo ?? []) {
        expect(knownSkills.has(delegate), `${skill.id} delegates to known skill ${delegate}`).toBe(true);
      }
    }
  });

  it("publishes a coverage index that resolves every mode to its contract and route", () => {
    expect(claudeModeCoverage).toHaveLength(11);
    for (const entry of claudeModeCoverage) {
      const mode = claudePart21Modes.find(skill => skill.claudeMode === entry.mode);
      expect(mode).toBeTruthy();
      expect(entry.skillId).toBe(mode!.id);
      expect(entry.contract).toBe(mode!.skillContract);
      expect(entry.route).toBe(mode!.route);
      expect(entry.agent).toBe(mode!.agent);
    }
  });

  it("does not duplicate a Claude mode skill ID or route in the native skill catalog", () => {
    const nativeIds = new Set([...auditSkills, ...nuclearPart21Skills].map(skill => skill.id));
    for (const skill of claudePart21Modes) {
      expect(nativeIds.has(skill.id)).toBe(false);
    }
  });
});
