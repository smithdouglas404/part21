import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createAgentServices } from "./agent-runtime";
import { getExecutableSkillRoutes } from "./agentkit";
import { configurationDigest } from "./config-governance";
import { CLAUDE_SKILL_SOURCE_SHA256, claudePart21Modes } from "../shared/claude-part21-modes";

const SOURCE_PATH = "docs/skills/nuclear-part21-audit/source/CLAUDE-SKILL.md";
const PROVENANCE_PATH = "docs/skills/nuclear-part21-audit/source/PROVENANCE.json";
const EXPORT_SKILL_PATH = "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.skill";
const EXPORT_ZIP_PATH = "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.zip";

function sha256(bytes: Buffer | string) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readProvenance() {
  const absolute = resolve(process.cwd(), PROVENANCE_PATH);
  if (!existsSync(absolute)) return null;
  return JSON.parse(readFileSync(absolute, "utf8"));
}

/**
 * Older application-baseline skills carry structured Part 21 sections and Appendix B criteria
 * instead of a flat regulatoryRefs array. The registry proof must report the citations the skill
 * actually declares, not an empty array caused by a naming difference.
 */
function declaredRegulatoryRefs(payload: Record<string, any>): string[] {
  if (Array.isArray(payload.regulatoryRefs) && payload.regulatoryRefs.length) return payload.regulatoryRefs;
  const sections = Array.isArray(payload.part21Sections) ? payload.part21Sections : [];
  const criteria = Array.isArray(payload.appendixBCriteria) ? payload.appendixBCriteria : [];
  return [
    ...sections.map((section: string) => `10 CFR ${section}`),
    ...criteria.map((criterion: string) => `10 CFR 50 Appendix B Criterion ${criterion}`),
  ];
}

export function getClaudeProvenance() {
  const source = resolve(process.cwd(), SOURCE_PATH);
  const exists = existsSync(source);
  const bytes = exists ? readFileSync(source) : null;
  const digest = bytes ? sha256(bytes) : null;
  const provenance = readProvenance();
  const skill = resolve(process.cwd(), EXPORT_SKILL_PATH);
  const zip = resolve(process.cwd(), EXPORT_ZIP_PATH);
  return {
    source: "retained-file-and-mysql-registry",
    sourceSkill: "nuclear-part21-audit",
    retainedSourcePath: SOURCE_PATH,
    sourcePresent: exists,
    sourceBytes: bytes?.length ?? 0,
    sourceSha256: digest,
    expectedSourceSha256: CLAUDE_SKILL_SOURCE_SHA256,
    sourceHashMatches: digest === CLAUDE_SKILL_SOURCE_SHA256,
    provenance,
    export: {
      skillPath: EXPORT_SKILL_PATH,
      zipPath: EXPORT_ZIP_PATH,
      skillPresent: existsSync(skill),
      zipPresent: existsSync(zip),
      skillBytes: existsSync(skill) ? statSync(skill).size : 0,
      zipBytes: existsSync(zip) ? statSync(zip).size : 0,
      skillSha256: existsSync(skill) ? sha256(readFileSync(skill)) : null,
      zipSha256: existsSync(zip) ? sha256(readFileSync(zip)) : null,
    },
  };
}

export async function getSkillRegistry(input?: {
  rows?: Awaited<ReturnType<ReturnType<typeof createAgentServices>["skills"]>>;
  routes?: readonly string[];
}) {
  const services = createAgentServices();
  const rows = input?.rows ?? (await services.skills(true));
  const routes = new Set(input?.routes ?? getExecutableSkillRoutes());
  const active = rows.filter(row => row.status === "active");
  const drafts = rows.filter(row => row.status === "draft");
  const skills = active.map(row => {
    const payload = row.payload;
    const digestValid = configurationDigest(payload) === row.sourceSha256;
    return {
      id: row.configId,
      name: payload.name,
      version: row.version,
      status: row.status,
      sourceSha256: row.sourceSha256,
      digestValid,
      governanceVerified: row.governanceVerified === true,
      approvalDecisionId: row.approvalDecisionId ?? null,
      approvedBy: row.approvedBy ?? null,
      approvedAt: row.approvedAt ?? null,
      route: payload.route,
      handlerPresent: routes.has(payload.route),
      agent: payload.agent,
      phase: payload.phase,
      domain: payload.domain ?? null,
      claudeMode: payload.claudeMode ?? null,
      sourceSkill: payload.sourceSkill ?? null,
      delegatesTo: payload.delegatesTo ?? [],
      questionCount: payload.questions?.length ?? 0,
      requiredEvidence: payload.requiredEvidence ?? [],
      regulatoryRefs: declaredRegulatoryRefs(payload),
      humanGate: payload.humanGate,
      completionSignal: payload.completionSignal,
      purpose: payload.purpose,
    };
  });
  const modes = claudePart21Modes.map(definition => {
    const row = active.find(item => item.configId === definition.id);
    const skill = row ? skills.find(item => item.id === row.configId) : null;
    return {
      mode: definition.claudeMode,
      name: definition.name,
      skillId: definition.id,
      contract: definition.skillContract,
      route: definition.route,
      agent: definition.agent,
      registered: Boolean(row),
      active: row?.status === "active",
      governanceVerified: row?.governanceVerified === true,
      digestValid: skill?.digestValid === true,
      handlerPresent: routes.has(definition.route),
      questionCount: row?.payload.questions?.length ?? definition.questions.length,
      requiredEvidence: row?.payload.requiredEvidence ?? definition.requiredEvidence ?? [],
      delegatesTo: row?.payload.delegatesTo ?? definition.delegatesTo ?? [],
      humanGate: row?.payload.humanGate ?? definition.humanGate,
      version: row?.version ?? null,
      sourceSha256: row?.sourceSha256 ?? null,
    };
  });
  const covered = modes.filter(mode => mode.registered && mode.active && mode.governanceVerified && mode.digestValid && mode.handlerPresent).length;
  const activeGoverned = skills.filter(skill => skill.digestValid && skill.governanceVerified && skill.handlerPresent).length;
  return {
    source: "mysql-database",
    generatedAt: new Date().toISOString(),
    counts: {
      activeSkills: active.length,
      activeGoverned,
      activeDigestValid: skills.filter(skill => skill.digestValid).length,
      activeHandlerPresent: skills.filter(skill => skill.handlerPresent).length,
      executableRoutes: routes.size,
      claudeModes: claudePart21Modes.length,
      claudeModesCovered: covered,
      supersededDrafts: drafts.length,
    },
    claude: {
      sourceSkill: "nuclear-part21-audit",
      sourceSha256: CLAUDE_SKILL_SOURCE_SHA256,
      modeCoverage: `${covered}/${claudePart21Modes.length}`,
      modes,
    },
    skills,
    drafts: drafts.map(row => ({
      id: row.configId,
      name: row.payload.name,
      version: row.version,
      status: row.status,
      supersededBy: active.find(item => item.configId === row.configId)?.version ?? null,
      note: active.some(item => item.configId === row.configId)
        ? "Superseded draft retained for audit history; it is not consumed by the runtime."
        : "Draft retained for review; it is not consumed by the runtime.",
    })),
    allActiveGoverned: activeGoverned === active.length,
    allClaudeModesCovered: covered === claudePart21Modes.length,
  };
}
