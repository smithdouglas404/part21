import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getClaudeProvenance, getSkillRegistry } from "../server/skill-registry";
import { CLAUDE_SKILL_SOURCE_SHA256, claudePart21Modes } from "../shared/claude-part21-modes";

const ROOT = process.cwd();
const SOURCE = resolve(ROOT, "docs/skills/nuclear-part21-audit/source/CLAUDE-SKILL.md");
const SKILL_PACKAGE = resolve(ROOT, "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.skill");
const ZIP_PACKAGE = resolve(ROOT, "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.zip");
const REQUIRED_FILES = [
  "nuclear-part21-audit/SKILL.md",
  "nuclear-part21-audit/manifest.json",
  "nuclear-part21-audit/references/CLAUDE-SKILL.md",
  "nuclear-part21-audit/references/claude-mode-coverage.md",
  "nuclear-part21-audit/references/part21-assurance-os-method.md",
  "nuclear-part21-audit/references/user-guide.md",
  "nuclear-part21-audit/references/provenance.json",
];

const checks: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail: string) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}
function sha256(value: Buffer | string) {
  return createHash("sha256").update(value).digest("hex");
}
function zipList(path: string) {
  return execFileSync("unzip", ["-Z1", path], { encoding: "utf8" })
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
}
function zipRead(path: string, entry: string) {
  return execFileSync("unzip", ["-p", path, entry], { encoding: "utf8" });
}

async function main() {
  check("Claude source exists", existsSync(SOURCE), SOURCE);
  if (!existsSync(SOURCE)) throw new Error("Retained Claude source is missing.");
  const source = readFileSync(SOURCE);
  const sourceHash = sha256(source);
  check(
    "Claude source hash is exact",
    sourceHash === CLAUDE_SKILL_SOURCE_SHA256,
    `${sourceHash} (${source.length} bytes)`,
  );
  check(
    "Claude source size is exact",
    source.length === 50992,
    `${source.length} bytes`,
  );

  const routerRows = Array.from(
    source.toString("utf8").matchAll(/^\|\s*\*\*(\d+)\.\s*([^|*]+?)\s*\*\*\s*\|/gm),
  ).map(match => ({ mode: Number(match[1]), name: match[2].trim() }));
  const routerModes = routerRows.map(row => row.mode);
  check(
    "Claude mode router contains eleven modes",
    routerRows.length === 11 &&
      Array.from({ length: 11 }, (_, index) => index + 1).every(mode =>
        routerModes.includes(mode),
      ),
    routerRows.map(row => `${row.mode}:${row.name}`).join(" | "),
  );
  check(
    "Application mode contracts are eleven and unique",
    claudePart21Modes.length === 11 &&
      new Set(claudePart21Modes.map(mode => mode.id)).size === 11 &&
      new Set(claudePart21Modes.map(mode => mode.route)).size === 11,
    claudePart21Modes.map(mode => mode.id).join(", "),
  );

  const registry = await getSkillRegistry();
  const modes = registry.claude.modes;
  check(
    "All eleven modes are registered and active",
    modes.length === 11 &&
      modes.every(
        mode =>
          mode.registered &&
          mode.active &&
          mode.governanceVerified &&
          mode.digestValid &&
          mode.handlerPresent,
      ),
    modes
      .map(
        mode =>
          `${mode.mode}:${mode.skillId}@${mode.version ?? "none"}:${mode.registered && mode.active && mode.governanceVerified && mode.digestValid && mode.handlerPresent ? "ready" : "NOT READY"}`,
      )
      .join(" | "),
  );
  check(
    "Every active skill has complete governance proof",
    registry.allActiveGoverned &&
      registry.counts.activeSkills === registry.counts.activeGoverned &&
      registry.counts.activeSkills >= 30,
    `${registry.counts.activeGoverned}/${registry.counts.activeSkills} active governed, ${registry.counts.activeHandlerPresent} handlers, ${registry.counts.executableRoutes} executable routes`,
  );
  check(
    "Registry reports full Claude mode coverage",
    registry.allClaudeModesCovered &&
      registry.counts.claudeModesCovered === registry.counts.claudeModes &&
      registry.counts.claudeModes === 11,
    `${registry.counts.claudeModesCovered}/${registry.counts.claudeModes}`,
  );
  check(
    "Every registered mode carries questions, evidence, a human gate and a contract",
    modes.every(
      mode =>
        mode.questionCount >= 3 &&
        Array.isArray(mode.requiredEvidence) &&
        mode.requiredEvidence.length >= 3 &&
        Boolean(mode.humanGate) &&
        Boolean(mode.contract),
    ),
    modes
      .map(
        mode =>
          `${mode.mode}:${mode.questionCount}q/${mode.requiredEvidence.length}e`,
      )
      .join(" "),
  );
  check(
    "No active skill has an invalid digest or missing handler",
    registry.counts.activeDigestValid === registry.counts.activeSkills &&
      registry.counts.activeHandlerPresent === registry.counts.activeSkills,
    `${registry.counts.activeDigestValid} valid digests, ${registry.counts.activeHandlerPresent} handlers, ${registry.counts.activeSkills} active`,
  );

  const provenance = getClaudeProvenance();
  check(
    "Provenance endpoint view matches the retained source",
    provenance.sourcePresent &&
      provenance.sourceHashMatches &&
      provenance.sourceBytes === 50992,
    `${provenance.sourceSha256} / ${provenance.sourceBytes} bytes`,
  );
  check(
    "Importable .skill and .zip packages exist",
    existsSync(SKILL_PACKAGE) && existsSync(ZIP_PACKAGE),
    `${provenance.export.skillBytes} bytes / ${provenance.export.skillSha256}`,
  );
  check(
    "The .skill and .zip archives are byte-identical",
    provenance.export.skillSha256 === provenance.export.zipSha256 &&
      provenance.export.skillBytes === provenance.export.zipBytes,
    `${provenance.export.skillSha256}`,
  );

  const entries = zipList(SKILL_PACKAGE);
  check(
    "Package contains every required entry",
    REQUIRED_FILES.every(file => entries.includes(file)),
    `${entries.length} entries: ${entries.join(", ")}`,
  );
  const packagedSource = zipRead(
    SKILL_PACKAGE,
    "nuclear-part21-audit/references/CLAUDE-SKILL.md",
  );
  check(
    "Packaged Claude source is byte-for-byte exact",
    sha256(packagedSource) === CLAUDE_SKILL_SOURCE_SHA256 &&
      Buffer.byteLength(packagedSource) === 50992,
    `${sha256(packagedSource)} / ${Buffer.byteLength(packagedSource)} bytes`,
  );
  const packagedSkill = zipRead(SKILL_PACKAGE, "nuclear-part21-audit/SKILL.md");
  check(
    "Packaged SKILL.md contains Part C implementation record",
    packagedSkill.includes("# PART C — PART 21 ASSURANCE OS IMPLEMENTATION") &&
      packagedSkill.includes("C2. Mode-to-application registry") &&
      packagedSkill.includes("C5. Human gates and decision limits"),
    `${Buffer.byteLength(packagedSkill)} bytes`,
  );
  const manifest = JSON.parse(
    zipRead(SKILL_PACKAGE, "nuclear-part21-audit/manifest.json"),
  );
  check(
    "Package manifest proves eleven modes and eleven method stages",
    manifest.modes?.length === 11 &&
      manifest.stages?.length === 11 &&
      manifest.implementation?.allClaudeModesCovered === true &&
      manifest.implementation?.allActiveGoverned === true &&
      manifest.source?.sha256 === CLAUDE_SKILL_SOURCE_SHA256,
    `modes=${manifest.modes?.length}, stages=${manifest.stages?.length}, coverage=${manifest.implementation?.modeCoverage}, governed=${manifest.implementation?.activeGovernedSkills}/${manifest.implementation?.activeSkills}`,
  );
  check(
    "Package manifest lists every delivered file",
    Array.isArray(manifest.files) &&
      manifest.files.length === 7 &&
      manifest.files.every((file: string) =>
        entries.includes(`nuclear-part21-audit/${file}`),
      ),
    (manifest.files ?? []).join(", "),
  );

  const failed = checks.filter(item => !item.ok);
  const summary = {
    verifiedAt: new Date().toISOString(),
    sourceSha256: sourceHash,
    sourceBytes: source.length,
    claudeModes: `${registry.counts.claudeModesCovered}/${registry.counts.claudeModes}`,
    activeGovernedSkills: `${registry.counts.activeGoverned}/${registry.counts.activeSkills}`,
    executableRoutes: registry.counts.executableRoutes,
    packageSha256: provenance.export.skillSha256,
    packageBytes: provenance.export.skillBytes,
    checks: checks.length,
    failed: failed.length,
    result: failed.length === 0 ? "PASS" : "FAIL",
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
