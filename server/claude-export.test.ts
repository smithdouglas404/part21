import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLAUDE_SKILL_SOURCE_SHA256 } from "../shared/claude-part21-modes";

const exportRoot = resolve(process.cwd(), "docs/skills/nuclear-part21-audit/export");
const skillPath = resolve(exportRoot, "nuclear-part21-audit.skill");
const zipPath = resolve(exportRoot, "nuclear-part21-audit.zip");
const sha256 = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const entries = execFileSync("unzip", ["-Z1", skillPath], { encoding: "utf8" }).split("\n").map(line => line.trim()).filter(Boolean);
const readEntry = (entry: string) => execFileSync("unzip", ["-p", skillPath, entry], { encoding: "utf8" });
const manifest = JSON.parse(readEntry("nuclear-part21-audit/manifest.json"));

describe("Claude-importable Part 21 package", () => {
  it("ships the same archive as .skill and .zip", () => {
    expect(sha256(readFileSync(skillPath))).toBe(sha256(readFileSync(zipPath)));
  });

  it("contains the entrypoint, manifest, exact source and four implementation references", () => {
    expect(entries).toEqual(expect.arrayContaining([
      "nuclear-part21-audit/SKILL.md",
      "nuclear-part21-audit/manifest.json",
      "nuclear-part21-audit/references/CLAUDE-SKILL.md",
      "nuclear-part21-audit/references/claude-mode-coverage.md",
      "nuclear-part21-audit/references/part21-assurance-os-method.md",
      "nuclear-part21-audit/references/user-guide.md",
      "nuclear-part21-audit/references/provenance.json",
    ]));
    expect(entries).toHaveLength(9);
  });

  it("preserves the uploaded Claude source byte-for-byte", () => {
    const packaged = readEntry("nuclear-part21-audit/references/CLAUDE-SKILL.md");
    expect(sha256(packaged)).toBe(CLAUDE_SKILL_SOURCE_SHA256);
    expect(Buffer.byteLength(packaged)).toBe(50992);
  });

  it("adds a Part C implementation record without altering Parts A and B", () => {
    const packaged = readEntry("nuclear-part21-audit/SKILL.md");
    expect(packaged.startsWith(readEntry("nuclear-part21-audit/references/CLAUDE-SKILL.md").trimEnd())).toBe(true);
    expect(packaged).toContain("# PART C — PART 21 ASSURANCE OS IMPLEMENTATION");
    expect(packaged).toContain("C2. Mode-to-application registry");
    expect(packaged).toContain("C4. Evidence contract");
    expect(packaged).toContain("C5. Human gates and decision limits");
    expect(packaged).toContain("C6. Eleven-stage method binding");
  });

  it("proves eleven modes, eleven stages and thirty governed skills in the manifest", () => {
    expect(manifest.format).toBe("claude-skill");
    expect(manifest.entrypoint).toBe("SKILL.md");
    expect(manifest.source.sha256).toBe(CLAUDE_SKILL_SOURCE_SHA256);
    expect(manifest.source.hashMatches).toBe(true);
    expect(manifest.modes).toHaveLength(11);
    expect(manifest.stages).toHaveLength(11);
    expect(manifest.implementation.modeCoverage).toBe("11/11");
    expect(manifest.implementation.allClaudeModesCovered).toBe(true);
    expect(manifest.implementation.allActiveGoverned).toBe(true);
    expect(manifest.implementation.activeGovernedSkills).toBe(manifest.implementation.activeSkills);
    expect(manifest.implementation.activeSkills).toBeGreaterThanOrEqual(30);
    expect(manifest.files).toHaveLength(7);
    expect(manifest.files.every((file: string) => entries.includes(`nuclear-part21-audit/${file}`))).toBe(true);
  });

  it("lists every mode with a governed version, route and human gate", () => {
    for (const mode of manifest.modes) {
      expect(mode.registered).toBe(true);
      expect(mode.active).toBe(true);
      expect(mode.governanceVerified).toBe(true);
      expect(mode.digestValid).toBe(true);
      expect(mode.handlerPresent).toBe(true);
      expect(mode.version).toMatch(/^P21-CLAUDE-MODE-\d{2}\.1$/);
      expect(mode.route).toMatch(/^agentkit\.claude\.mode_\d{2}_/);
      expect(mode.humanGate.length).toBeGreaterThan(10);
    }
  });
});
