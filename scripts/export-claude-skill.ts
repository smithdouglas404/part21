import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getClaudeProvenance, getSkillRegistry } from "../server/skill-registry";

const ROOT = process.cwd();
const PACKAGE_NAME = "nuclear-part21-audit";
const BUILD_ROOT = resolve(ROOT, "docs/skills/nuclear-part21-audit/export");
const PACKAGE_ROOT = resolve(BUILD_ROOT, PACKAGE_NAME);
const SOURCE = resolve(ROOT, "docs/skills/nuclear-part21-audit/source/CLAUDE-SKILL.md");
const PROVENANCE = resolve(ROOT, "docs/skills/nuclear-part21-audit/source/PROVENANCE.json");
const METHOD = resolve(ROOT, "content/part21-method.v1.json");
const PUBLIC_URL = process.env.PART21_PUBLIC_URL || "https://part21-app-production.up.railway.app";

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const read = (path: string) => readFileSync(path, "utf8");
const write = (path: string, content: string) => {
  mkdirSync(resolve(path, ".."), { recursive: true });
  writeFileSync(path, content, "utf8");
};

function escapeCell(value: unknown) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

async function main() {
  if (!existsSync(SOURCE)) throw new Error("Retained Claude source is missing.");
  const registry = await getSkillRegistry();
  const provenance = getClaudeProvenance();
  const method = JSON.parse(read(METHOD));
  const source = read(SOURCE);
  const generatedAt = new Date().toISOString();

  rmSync(PACKAGE_ROOT, { recursive: true, force: true });
  mkdirSync(resolve(PACKAGE_ROOT, "references"), { recursive: true });

  const modeRows = registry.claude.modes.map(mode =>
    `| ${mode.mode} | ${escapeCell(mode.name)} | \`${mode.skillId}\` | ${escapeCell(mode.version)} | \`${mode.contract}\` | \`${mode.route}\` | ${mode.questionCount} | ${mode.handlerPresent && mode.governanceVerified ? "active and governed" : "NOT READY"} |`,
  ).join("\n");

  const stageRows = (method.stages ?? []).map((stage: any) => {
    const governor = registry.skills.find(skill => skill.id === stage.governorSkillId);
    return `| ${stage.stage} | ${escapeCell(stage.title)} | \`${stage.governorSkillId}\` | ${escapeCell(governor?.version ?? "not active")} | ${escapeCell(stage.phase)} | ${escapeCell(stage.humanGate?.label ?? "")} |`;
  }).join("\n");

  const partC = `
---

# PART C — PART 21 ASSURANCE OS IMPLEMENTATION

Generated from the governed application registry at ${generatedAt}. This part is not a replacement for Parts A and B. It records how the uploaded skill was implemented, which application contracts now own each mode, and how Claude should query the live system instead of guessing at state.

## C1. Provenance and what was implemented

The uploaded source is preserved byte-for-byte at \`references/CLAUDE-SKILL.md\` inside this package. Its SHA-256 is \`${provenance.sourceSha256}\` and its size is ${provenance.sourceBytes} bytes. The generated export adds this Part C, four reference documents, and a machine-readable manifest.

The application implements all eleven modes as governed, executable skill contracts. A mode is not considered covered by a card in a UI. It is covered only when the database contains an active skill revision whose payload digest matches its stored SHA-256, whose review and activation event carry the same digest and approval ID, whose reviewer is a current qualified person, and whose route has an executable handler. At generation time the application reports **${registry.claude.modeCoverage}** mode coverage and **${registry.counts.activeGoverned}/${registry.counts.activeSkills}** active skills with complete governance proof.

## C2. Mode-to-application registry

| Mode | Claude mode | Application skill ID | Governed version | Contract | Agent route | Questions | Runtime state |
|---|---|---|---|---|---|---|---|
${modeRows}

Every mode delegates its deep domain work to existing governed skills. The delegation list is in \`references/claude-mode-coverage.md\`. Delegation is not a substitution: the mode owns its own interview, evidence requirements, human gate, completion signal and agent route.

## C3. Live application interfaces

Use these read-only endpoints to ground a response before drafting. Do not infer a version, approval, finding or evidence record from this document; query the application.

| Interface | Method | Purpose |
|---|---|---|
| \`${PUBLIC_URL}/api/skills/registry\` | GET | Live mode coverage, active versions, SHA-256 digests, governance proof, handlers, questions, evidence and draft history. |
| \`${PUBLIC_URL}/api/skills/provenance\` | GET | Retained Claude source hash, source size, provenance record and generated export hashes. |
| \`${PUBLIC_URL}/api/nuclear/skills\` | GET | Active nuclear skill payloads, including questions, regulatory references and clock metadata. |
| \`${PUBLIC_URL}/api/part21/method?auditId=AUD-026\` | GET | Eleven-stage method, stage governors, gate state and method status for the selected audit. |
| \`${PUBLIC_URL}/api/part21/regulatory-graph?auditId=AUD-026\` | GET | Regulation, provision and obligation graph with finding links and traversal proof. |
| \`${PUBLIC_URL}/api/part21/agent-brief?auditId=AUD-026\` | GET | Audit-scoped clock and agent brief computed from persisted facts. |
| \`${PUBLIC_URL}/api/domain/audits\` | GET | Audit portfolio. Always select an audit explicitly. |
| \`${PUBLIC_URL}/api/skills/claude-export\` | GET | Download this package as a \`.skill\` archive. |
| \`${PUBLIC_URL}/api/skills/claude-export.zip\` | GET | Download the same package as a \`.zip\` archive. |

The application MCP server exposes the following operational tool families. Tool names are stable; arguments and current schemas come from the live MCP manifest.

- Graph and ontology: \`search_entities\`, \`ontology_resolve\`, \`temporal_findings_query\`, \`traverse_regulatory_tree\`, \`trace_product_genealogy\`, \`compare_temporal_versions\`.
- Policy and regulation: \`policy_evaluate\`, \`policy_coverage\`, \`policy_graph\`, \`policy_compile\`, \`recommend_remediation\`.
- Audit and evidence: \`check_audit_readiness\`, \`detect_control_gaps\`, \`evaluate_supplier_risk\`, \`create_finding\`, \`recommend_next_moves\`, \`audit_brief_agent\`, \`agent_intake\`.
- Workbook adapters: \`excel_list_workbooks\`, \`excel_describe_workbook\`, \`excel_read_range\`, \`excel_import_workbook\`, \`excel_compare_revision\`, \`excel_import_local_workbook\`, \`excel_approve_import\`.
- Field engagement: \`field_kanban_list\`, \`field_kanban_create\`, \`field_kanban_move\`, \`field_kanban_attach\`.

## C4. Evidence contract

Every mode has a required evidence list. A response is not complete when a question is answered but its evidence is missing. The application returns evidence as existing audit-scoped records with IDs and SHA-256 digests. Claude must never invent an evidence ID, a revision, a date, a signature or a test result.

When evidence is absent, the correct output is an explicit unknown or a request for the record, not a conclusion. When a record is present but not linked to the selected finding, the correct output is a linking gap. When a decision requires a qualified human, the application returns \`humanReviewRequired: true\` and a pending human gate.

## C5. Human gates and decision limits

The application enforces these limits in code and in the governed contracts:

1. The agent may draft, explain, recommend and ask questions. It may not issue a final Part 21 reportability, substantial-safety-hazard, notification, compliance or closure decision.
2. The human gate named in each mode must be satisfied by a current, named, non-synthetic person with retained qualification evidence and a current audit access grant.
3. The mode cannot complete on answered questions alone. Required evidence must resolve to existing records linked to the selected audit and finding.
4. A missing policy baseline or a policy evaluation advisory is disclosed as a governance condition. It is not silently converted into a pass.
5. The export is not legal advice and is not an NRC approval. Verify the current eCFR text, the organization's NRC-accepted QA program and site procedures before reliance.

## C6. Eleven-stage method binding

| Stage | Method stage | Governor skill | Active version | Phase | Human gate |
|---|---|---|---|---|---|
${stageRows}

The method map is read-only in the application. It does not substitute a sub-capability for a missing governor. If a stage governor is not active, the stage reports the block instead of presenting a skill as if it governed the stage.

## C7. How Claude should answer with this skill

1. Identify the mode. State the mode number and name. Ask at most one clarifying question if the mode is genuinely ambiguous.
2. Query \`/api/skills/registry\` and confirm the mode's application skill is active, governed and handler-backed. If it is not, say so and stop; do not simulate the mode.
3. Query the audit portfolio and select the audit explicitly. Never assume the first audit.
4. Query the method and regulatory graph for the selected audit. Cite the exact provision IDs returned by the application.
5. Walk the mode's questions in order. For each answer, state whether the evidence requirement is satisfied, unknown or linked to the wrong finding.
6. Produce professional prose, not one-line fragments. Separate facts, unknowns, recommendations and the human decision that remains open.
7. End every deliverable with: "Prepared with AI assistance as a draft for qualified-reviewer verification. Not legal advice. Verify against current 10 CFR Part 21, the organization's NRC-accepted QA program, and site procedures."

## C8. Package contents

- \`SKILL.md\` — the uploaded Claude skill plus this implementation part.
- \`references/CLAUDE-SKILL.md\` — exact uploaded source.
- \`references/claude-mode-coverage.md\` — eleven-mode coverage, delegation, evidence and gates.
- \`references/part21-assurance-os-method.md\` — eleven-stage method and governor bindings.
- \`references/user-guide.md\` — practical operator guide for Claude and the application.
- \`references/provenance.json\` — source and generated hashes.
- \`manifest.json\` — machine-readable package manifest.

Generated package version: 2.0.0. Source skill: ${provenance.sourceSha256}. Mode coverage: ${registry.claude.modeCoverage}. Active governed skills: ${registry.counts.activeGoverned}/${registry.counts.activeSkills}.
`;

  const skillMd = `${source.trimEnd()}\n${partC}`;
  write(resolve(PACKAGE_ROOT, "SKILL.md"), skillMd);
  write(resolve(PACKAGE_ROOT, "references/CLAUDE-SKILL.md"), source);

  const coverage = `# Claude mode coverage\n\nGenerated ${generatedAt} from the live MySQL-backed registry. A mode is covered only when its governed skill is active, its payload digest matches, its review and activation event match, and its agent route has an executable handler.\n\nCoverage: **${registry.claude.modeCoverage}**.\n\n| Mode | Name | Skill ID | Version | SHA-256 | Questions | Evidence requirements | Delegates to | Human gate |\n|---|---|---|---|---|---|---|---|---|\n${registry.claude.modes.map(mode => `| ${mode.mode} | ${escapeCell(mode.name)} | \`${mode.skillId}\` | ${escapeCell(mode.version)} | \`${mode.sourceSha256}\` | ${mode.questionCount} | ${mode.requiredEvidence.map((item: string) => `\`${item}\``).join(", ")} | ${mode.delegatesTo.map((item: string) => `\`${item}\``).join(", ")} | ${escapeCell(mode.humanGate)} |`).join("\n")}\n\n## What each mode owns\n\n${registry.claude.modes.map(mode => `### Mode ${mode.mode} — ${mode.name}\n\nApplication skill \`${mode.skillId}\` at version \`${mode.version}\`, contract \`${mode.contract}\`, agent \`${mode.agent}\`, route \`${mode.route}\`. The mode is ${mode.active && mode.governanceVerified && mode.digestValid && mode.handlerPresent ? "active and executable" : "not ready"}. It delegates deep domain work to ${mode.delegatesTo.map((item: string) => `\`${item}\``).join(", ")}. The human gate is: ${mode.humanGate}`).join("\n\n")}\n`;
  write(resolve(PACKAGE_ROOT, "references/claude-mode-coverage.md"), coverage);

  const methodDoc = `# Part 21 Assurance OS method\n\nGenerated ${generatedAt}. The method is loaded from the active controlled configuration, not from this document. This reference records the eleven-stage binding at export time.\n\n| Stage | Title | Governor | Active version | Phase | Human gate |\n|---|---|---|---|---|---|\n${stageRows}\n\n## Operating rule\n\nThe method map is read-only. A stage with no active governor reports a block; the application does not substitute a sub-capability or a nearby skill. The stage governor owns the stage interview, evidence requirements, human gate and completion signal. Sub-capabilities provide depth and are not a substitute for the governor.\n\n## Runtime endpoints\n\n- \`GET /api/part21/method?auditId=<AUDIT_ID>\`\n- \`GET /api/part21/regulatory-graph?auditId=<AUDIT_ID>\`\n- \`GET /api/part21/agent-brief?auditId=<AUDIT_ID>\`\n\n## Limits\n\nThe method is an operating model, not a legal interpretation. Part 21 applicability, reportability and notification decisions require qualified nuclear quality, legal and compliance review.\n`;
  write(resolve(PACKAGE_ROOT, "references/part21-assurance-os-method.md"), methodDoc);

  const userGuide = `# User guide — Claude and the Part 21 Assurance OS\n\nGenerated ${generatedAt}.\n\n## Start with an audit\n\nThe application is audit-scoped. Ask the user which audit to work in, or query \`GET /api/domain/audits\`. Never assume the first audit or reuse an audit ID from another conversation.\n\n## Confirm the mode is real\n\nQuery \`GET /api/skills/registry\`. Confirm the requested mode has \`registered: true\`, \`active: true\`, \`governanceVerified: true\`, \`digestValid: true\` and \`handlerPresent: true\`. If any of those is false, say the mode is not available and stop. Do not simulate it from this document.\n\n## Work the mode\n\nUse the mode's questions in order. For each answer, record the evidence record ID that supports it. If the evidence is missing, say what is missing and what record would satisfy it. If the evidence exists but is linked to a different finding, say so. Do not convert an unanswered question into an assumption.\n\n## Use the graph and the regulation\n\nQuery \`GET /api/part21/regulatory-graph?auditId=<AUDIT_ID>\` before citing a provision. Cite the provision ID and paragraph returned by the application. If the provision is not in the graph, say it is unresolved and escalate; do not invent a citation.\n\n## Respect the human gate\n\nEvery mode returns a human gate. The agent may recommend, but the named qualified reviewer decides. When the application returns \`humanReviewRequired: true\`, the deliverable must say which decision is still open and who must make it.\n\n## Field and evidence work\n\nUse the MCP tools for field Kanban items and attachments. Every attachment carries a SHA-256 digest and an audit scope. A field note is not a finding until a human reviews it. A conversation is not evidence unless it is persisted to the audit-scoped record.\n\n## Export and re-import\n\nThe generated \`.skill\` and \`.zip\` are the same archive. Import the \`.skill\` into Claude, or unzip it and point Claude at the \`nuclear-part21-audit/SKILL.md\` file. The package is self-contained; the live application endpoints are optional grounding, not a substitute for the skill text.\n\n## Limitations\n\nThis package does not grant NRC approval, legal advice, or a qualified nuclear quality determination. It does not replace the organization's NRC-accepted QA program, site procedures, or a qualified reviewer. External ERP, supplier, document-control, HR and configuration systems remain adapters: a configured endpoint is required before live data can be claimed.\n`;
  write(resolve(PACKAGE_ROOT, "references/user-guide.md"), userGuide);

  const generatedProvenance = {
    ...JSON.parse(read(PROVENANCE)),
    generated: {
      generatedAt,
      packageVersion: "2.0.0",
      sourceSha256: provenance.sourceSha256,
      sourceBytes: provenance.sourceBytes,
      generatedSkillSha256: sha256(skillMd),
      modeCoverage: registry.claude.modeCoverage,
      activeGovernedSkills: registry.counts.activeGoverned,
      activeSkills: registry.counts.activeSkills,
      applicationRegistry: `${PUBLIC_URL}/api/skills/registry`,
      applicationProvenance: `${PUBLIC_URL}/api/skills/provenance`,
    },
  };
  write(resolve(PACKAGE_ROOT, "references/provenance.json"), JSON.stringify(generatedProvenance, null, 2));

  const manifest = {
    name: PACKAGE_NAME,
    version: "2.0.0",
    generatedAt,
    format: "claude-skill",
    entrypoint: "SKILL.md",
    source: {
      skill: "nuclear-part21-audit",
      sha256: provenance.sourceSha256,
      bytes: provenance.sourceBytes,
      retainedPath: provenance.retainedSourcePath,
      hashMatches: provenance.sourceHashMatches,
    },
    implementation: {
      application: "Part 21 Assurance OS",
      publicUrl: PUBLIC_URL,
      registry: `${PUBLIC_URL}/api/skills/registry`,
      provenance: `${PUBLIC_URL}/api/skills/provenance`,
      export: `${PUBLIC_URL}/api/skills/claude-export`,
      modeCoverage: registry.claude.modeCoverage,
      activeSkills: registry.counts.activeSkills,
      activeGovernedSkills: registry.counts.activeGoverned,
      allClaudeModesCovered: registry.allClaudeModesCovered,
      allActiveGoverned: registry.allActiveGoverned,
    },
    modes: registry.claude.modes,
    stages: (method.stages ?? []).map((stage: any) => ({
      stage: stage.stage,
      title: stage.title,
      governorSkillId: stage.governorSkillId,
      governorVersion: registry.skills.find(skill => skill.id === stage.governorSkillId)?.version ?? null,
      phase: stage.phase,
      humanGate: stage.humanGate?.label ?? null,
    })),
    files: [
      "SKILL.md",
      "manifest.json",
      "references/CLAUDE-SKILL.md",
      "references/claude-mode-coverage.md",
      "references/part21-assurance-os-method.md",
      "references/user-guide.md",
      "references/provenance.json",
    ],
    limits: [
      "Not legal advice and not an NRC approval.",
      "Part 21 applicability, reportability and notification decisions require qualified human review.",
      "External ERP, supplier, document-control, HR and configuration systems require configured adapters before live data can be claimed.",
    ],
  };
  write(resolve(PACKAGE_ROOT, "manifest.json"), JSON.stringify(manifest, null, 2));

  const skillPath = resolve(BUILD_ROOT, `${PACKAGE_NAME}.skill`);
  const zipPath = resolve(BUILD_ROOT, `${PACKAGE_NAME}.zip`);
  for (const path of [skillPath, zipPath]) rmSync(path, { force: true });
  execFileSync("zip", ["-r", "-q", skillPath, PACKAGE_NAME], { cwd: BUILD_ROOT });
  copyFileSync(skillPath, zipPath);

  const summary = {
    generatedAt,
    packageRoot: PACKAGE_ROOT,
    skillPath,
    zipPath,
    skillBytes: readFileSync(skillPath).length,
    skillSha256: sha256(readFileSync(skillPath)),
    sourceSha256: provenance.sourceSha256,
    modeCoverage: registry.claude.modeCoverage,
    activeGovernedSkills: `${registry.counts.activeGoverned}/${registry.counts.activeSkills}`,
  };
  write(resolve(BUILD_ROOT, "export-summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
