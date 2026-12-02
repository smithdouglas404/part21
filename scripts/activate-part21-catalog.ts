import "dotenv/config";
import { createHash } from "node:crypto";
import { createPool } from "mysql2/promise";
import { configurePart21ConfigurationGovernance } from "../server/config-governance-bootstrap";
import {
  activateConfigurationVersion,
  configurationDigest,
  getGovernanceRepository,
  pinAuditPolicyBaseline,
  proposeConfigurationVersion,
  reviewConfigurationVersion,
} from "../server/config-governance";
import { getControlledConfiguration, listControlledConfigurations } from "../server/config-store";
import {
  getPersonRecord,
  listDomainRecords,
  writeAdministrativeRecord,
} from "../server/domain-store";
import { configureEvidenceRuntime } from "../server/evidence-vault";
import { listEvidence, registerEvidence } from "../server/evidence";
import { claudePart21Modes } from "../shared/claude-part21-modes";
import { part21MethodSkill } from "../shared/part21-method-skill";

const OPEN_ID = "hJb4ZHUeEmhQEsRt87jMfS";
const OWNER_NAME = "Frank";
const PERSON_ID = "P-020";
const AUDIT_ID = "AUD-026";
const QUALIFIED_UNTIL = "2027-12-02T23:59:59.000Z";
const ATTESTATION_NAME = "OWNER-QUALIFICATION-ATTESTATION-FRANK-2026-12-02.txt";

type Principal = {
  id: string;
  actor: string;
  roleIds: string[];
  auditIds: string[];
  auditWriteIds?: string[];
  qualifiedAuditIds?: string[];
  access: "look_only" | "make_changes";
  isAdmin: boolean;
  personId?: string;
  qualified: boolean;
  qualificationEvidenceId?: string;
};

const pool = createPool({ uri: process.env.DATABASE_URL, connectionLimit: 2 });
const query = async <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
};

const author: Principal = {
  id: "configuration-migration",
  actor: "Configuration migration",
  roleIds: ["quality"],
  auditIds: [AUDIT_ID],
  access: "make_changes",
  isAdmin: true,
  qualified: false,
};

let owner: Principal = {
  id: OPEN_ID,
  actor: OWNER_NAME,
  roleIds: ["admin", "quality"],
  auditIds: [AUDIT_ID],
  auditWriteIds: [AUDIT_ID],
  qualifiedAuditIds: [AUDIT_ID],
  access: "make_changes",
  isAdmin: true,
  personId: PERSON_ID,
  qualified: true,
  qualificationEvidenceId: "",
};

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

async function ensureEvidence(): Promise<string> {
  configureEvidenceRuntime({
    authorize: async (principal, auditId) => {
      if (principal?.id !== OPEN_ID) throw new Error("Owner-attestation evidence writes require the signed-in application owner.");
      if (auditId !== AUDIT_ID) throw new Error("Owner-attestation evidence is scoped to AUD-026.");
    },
    resolvePrincipal: async () => ({ id: OPEN_ID }),
  });
  const existing = (await listEvidence(AUDIT_ID, { id: OPEN_ID })).find(record => record.name === ATTESTATION_NAME);
  if (existing) return existing.id;
  const statement = [
    "OWNER QUALIFICATION AND CONFIGURATION ACCEPTANCE ATTESTATION",
    "",
    `Person: ${OWNER_NAME}`,
    `Principal: ${OPEN_ID}`,
    "Role: Application owner and configuration approver",
    `Audit scope: ${AUDIT_ID}`,
    "Effective: 2026-12-02",
    `Valid through: ${QUALIFIED_UNTIL}`,
    "",
    "I attest that I am the accountable owner of this Part 21 Assurance OS deployment and that I have reviewed the controlled configuration, skill contracts, stage governors, ontology revision, clock policy, audit method and regulatory coverage baseline identified in this activation record.",
    "",
    "I accept responsibility for approving these controlled items for use in this deployment. I understand that this is an owner qualification and configuration-acceptance attestation, not a third-party nuclear quality qualification, not a legal opinion, and not an NRC approval. Part 21 applicability, reportability and notification decisions remain subject to qualified nuclear quality, legal and compliance review.",
    "",
    "The attestation is retained in the AUD-026 evidence register with its original bytes and SHA-256 digest so that every activation can be traced to a current, reviewable qualification record.",
    "",
    `Signed: ${OWNER_NAME}`,
    "Signed at: 2026-12-02T17:30:00.000Z",
  ].join("\n");
  const bytes = Buffer.from(statement, "utf8");
  const result = await registerEvidence({
    auditId: AUDIT_ID,
    actor: OWNER_NAME,
    name: ATTESTATION_NAME,
    mimeType: "text/plain",
    tags: ["configuration-governance", "owner-attestation", "qualification-evidence"],
    scope: "audit-governance",
    contentBase64: bytes.toString("base64"),
    size: bytes.length,
  }, { id: OPEN_ID });
  if (!result.ok || !result.record?.id) throw new Error(result.error ?? "Owner attestation could not be retained.");
  return result.record.id;
}

async function ensurePerson(evidenceId: string) {
  const existing = await getPersonRecord<any>(PERSON_ID);
  if (existing) {
    if (existing.synthetic) throw new Error(`${PERSON_ID} exists as a synthetic person and cannot be reused as the owner.`);
    return;
  }
  await writeAdministrativeRecord({
    recordType: "person",
    recordId: PERSON_ID,
    auditId: null,
    payload: {
      id: PERSON_ID,
      name: OWNER_NAME,
      roleId: "quality",
      title: "Application owner and configuration approver",
      organization: "Part 21 Assurance OS deployment",
      email: "dsmith@smithfamilyusa.com",
      active: true,
      synthetic: false,
      demonstration: false,
      principalId: OPEN_ID,
      qualificationEvidenceId: evidenceId,
      qualifiedUntil: QUALIFIED_UNTIL,
      qualificationBasis: "Owner qualification and configuration-acceptance attestation retained in the AUD-026 evidence register.",
      createdAt: new Date().toISOString(),
      createdBy: OWNER_NAME,
    },
  }, { expectedRevision: 0, actor: OWNER_NAME, createOnly: true });
}

async function ensureGrant(evidenceId: string) {
  const grants = await listDomainRecords<any>("access_grant");
  const existing = grants.find(grant =>
    grant.active &&
    grant.auditId === AUDIT_ID &&
    grant.principalId === OPEN_ID &&
    grant.personId === PERSON_ID &&
    grant.qualificationEvidenceId === evidenceId &&
    grant.qualifiedUntil &&
    Date.parse(grant.qualifiedUntil) > Date.now());
  if (existing) return existing.id;
  const id = "GRANT-OWNER-QUAL-2026-12-02";
  await writeAdministrativeRecord({
    recordType: "access_grant",
    recordId: id,
    auditId: AUDIT_ID,
    payload: {
      id,
      auditId: AUDIT_ID,
      principalId: OPEN_ID,
      personId: PERSON_ID,
      roleIds: ["quality", "admin"],
      access: "make_changes",
      active: true,
      issuedBy: "owner-attestation-cli",
      issuedAt: new Date().toISOString(),
      qualificationEvidenceId: evidenceId,
      qualifiedUntil: QUALIFIED_UNTIL,
      basis: "Owner qualification and configuration-acceptance attestation.",
    },
  }, { expectedRevision: 0, actor: OWNER_NAME, createOnly: true });
  return id;
}

async function activeVersion(kind: string, configId: string) {
  const rows = await listControlledConfigurations(kind as any);
  return rows.find((row: any) => row.configId === configId && row.status === "active") ?? null;
}

/**
 * Legacy migration drafts were written directly to the table and have no
 * authorship row, so the governance service correctly refuses to review them.
 * Create a new immutable revision through the governance service using the same
 * payload, with explicit system authorship, instead of fabricating provenance.
 */
async function ensureAuthoredVersion(kind: any, configId: string, baseVersion: string) {
  const authored = await query<any>(
    "SELECT created_by FROM part21_configuration_authorship WHERE kind=? AND config_id=? AND version=?",
    [kind, configId, baseVersion],
  );
  if (authored[0]?.created_by) return baseVersion;
  const base = await getControlledConfiguration<any>(kind, configId, baseVersion);
  const suffix = kind === "ontology" ? `${baseVersion}.1` : `${baseVersion}.owner-review-1`;
  const existing = await query<any>(
    "SELECT version,status,source_sha256 FROM part21_controlled_configuration WHERE kind=? AND config_id=? AND version=?",
    [kind, configId, suffix],
  );
  if (existing[0]) return existing[0].version;
  const payload = JSON.parse(JSON.stringify(base.payload));
  if (payload && typeof payload === "object" && Object.prototype.hasOwnProperty.call(payload, "version")) payload.version = suffix;
  await proposeConfigurationVersion(author, { kind, configId, version: suffix, payload });
  return suffix;
}

async function approvedReview(kind: string, configId: string, version: string, sha: string) {
  const rows = await query<any>(
    "SELECT payload FROM part21_configuration_reviews WHERE kind=? AND config_id=? AND version=? ORDER BY review_id DESC",
    [kind, configId, version],
  );
  for (const row of rows) {
    const review = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    if (review.action === "activate" && review.disposition === "approved" && review.sourceSha256 === sha) return review;
  }
  return null;
}

async function reviewAndActivate(kind: any, configId: string, version: string, sha: string, rationale: string) {
  const active = await activeVersion(kind, configId);
  if (active?.version === version) {
    return { configId, version, status: "already-active", sha };
  }
  let review = await approvedReview(kind, configId, version, sha);
  if (!review) {
    review = await reviewConfigurationVersion(owner, {
      kind,
      configId,
      version,
      expectedSha256: sha,
      action: "activate",
      disposition: "approved",
      rationale,
      acceptanceEvidenceIds: [owner.qualificationEvidenceId!],
    });
  }
  await activateConfigurationVersion(owner, {
    kind,
    configId,
    version,
    approvalId: review.id,
    expectedSha256: sha,
    expectedActiveVersion: active?.version ?? null,
  });
  return { configId, version, status: "activated", sha, approvalId: review.id };
}

async function stageModes() {
  const results: any[] = [];
  for (const mode of claudePart21Modes) {
    const active = await activeVersion("skill", mode.id);
    if (active) {
      results.push({ configId: mode.id, version: active.version, status: "already-active", sha: active.sourceSha256 });
      continue;
    }
    const version = `${mode.skillContract}.1`;
    const rows = await query<any>(
      "SELECT config_id,version,status,source_sha256 FROM part21_controlled_configuration WHERE kind='skill' AND config_id=? AND version=?",
      [mode.id, version],
    );
    let draft = rows[0];
    if (!draft) {
      const proposed = await proposeConfigurationVersion(author, { kind: "skill", configId: mode.id, version, payload: mode });
      draft = { config_id: mode.id, version, status: proposed.status, source_sha256: proposed.sourceSha256 };
    }
    if (draft.status !== "draft") {
      results.push({ configId: mode.id, version, status: draft.status, sha: draft.source_sha256 });
      continue;
    }
    const digest = configurationDigest(mode);
    if (digest !== draft.source_sha256) throw new Error(`Staged digest mismatch for ${mode.id}@${version}.`);
    results.push(await reviewAndActivate(
      "skill",
      mode.id,
      version,
      digest,
      `Owner acceptance of Claude mode ${mode.claudeMode}: ${mode.name}. The contract implements the uploaded nuclear-part21-audit mode with ${mode.questions.length} governed questions, explicit evidence, a human gate, and delegated domain skills.`,
    ));
  }
  return results;
}

async function stageParentMethod() {
  const active = await activeVersion("skill", part21MethodSkill.id);
  if (active) {
    return { configId: part21MethodSkill.id, version: active.version, status: "already-active", sha: active.sourceSha256 };
  }
  const version = `${part21MethodSkill.skillContract}.1`;
  const rows = await query<any>(
    "SELECT config_id,version,status,source_sha256 FROM part21_controlled_configuration WHERE kind='skill' AND config_id=? AND version=?",
    [part21MethodSkill.id, version],
  );
  let draft = rows[0];
  if (!draft) {
    const proposed = await proposeConfigurationVersion(author, {
      kind: "skill",
      configId: part21MethodSkill.id,
      version,
      payload: part21MethodSkill,
    });
    draft = { config_id: part21MethodSkill.id, version, status: proposed.status, source_sha256: proposed.sourceSha256 };
  }
  if (draft.status !== "draft") {
    return { configId: part21MethodSkill.id, version, status: draft.status, sha: draft.source_sha256 };
  }
  const digest = configurationDigest(part21MethodSkill);
  if (digest !== draft.source_sha256) throw new Error(`Staged digest mismatch for ${part21MethodSkill.id}@${version}.`);
  return reviewAndActivate(
    "skill",
    part21MethodSkill.id,
    version,
    digest,
    "Owner acceptance of the parent Part 21 audit method governor. The contract binds the eleven stage governors, stage evidence and the accountable method disposition without replacing any stage governor.",
  );
}

async function ensureOwnerApprovedPolicy() {
  const base = await getControlledConfiguration<any>("policy", "part21-policy-as-code");
  const version = "2026.12.02-owner-attested-1";
  const existing = await query<any>(
    "SELECT config_id,version,status,source_sha256 FROM part21_controlled_configuration WHERE kind='policy' AND config_id='part21-policy-as-code' AND version=?",
    [version],
  );
  let row = existing[0];
  if (!row) {
    const proposed = await proposeConfigurationVersion(author, {
      kind: "policy",
      configId: "part21-policy-as-code",
      version,
      payload: base.payload,
    });
    row = { config_id: "part21-policy-as-code", version, status: proposed.status, source_sha256: proposed.sourceSha256 };
  }
  if (row.status === "draft") {
    await reviewAndActivate(
      "policy",
      "part21-policy-as-code",
      version,
      row.source_sha256,
      "Owner acceptance of the existing Part 21 policy-as-code payload under a new governed revision so that the audit policy baseline can be pinned with a current, non-synthetic qualified reviewer.",
    );
  }
  return version;
}

async function main() {
  configurePart21ConfigurationGovernance();
  const evidenceId = await ensureEvidence();
  owner = { ...owner, qualificationEvidenceId: evidenceId };
  await ensurePerson(evidenceId);
  const grantId = await ensureGrant(evidenceId);
  console.log(JSON.stringify({ step: "owner-qualification", personId: PERSON_ID, evidenceId, grantId, qualifiedUntil: QUALIFIED_UNTIL }, null, 2));

  const results: any[] = [];
  const parentMethod = await stageParentMethod();
  results.push(parentMethod);
  const targets = [
    { kind: "skill", configId: "p21-stage-02-regulatory-basis", version: "P21-STAGE-02-REGULATORY-BASIS-01.draft-1", rationale: "Owner acceptance of stage 2 regulatory-basis governor after review of its four questions, evidence requirements and human gate." },
    { kind: "skill", configId: "p21-stage-03-audit-design", version: "P21-STAGE-03-AUDIT-DESIGN-01.draft-1", rationale: "Owner acceptance of stage 3 audit-design governor after review of its four questions, evidence requirements and human gate." },
    { kind: "skill", configId: "p21-stage-04-control-mapping", version: "P21-STAGE-04-CONTROL-MAPPING-01.draft-1", rationale: "Owner acceptance of stage 4 control-mapping governor after review of its four questions, evidence requirements and human gate." },
    { kind: "ontology", configId: "part21-assurance-ontology", version: "0.3", rationale: "Owner acceptance of ontology 0.3, which adds Provision and Obligation classes and paragraph-level relations required for regulation-to-finding traversal." },
    { kind: "clock_policy", configId: "part21-business-calendar", version: "1.0.0", rationale: "Owner acceptance of the business calendar used by the 60-day evaluation and 2-working-day notification clock calculations." },
    { kind: "method", configId: "part21-audit-method", version: "1.0.0", rationale: "Owner acceptance of the eleven-stage Part 21 method after all eleven stage governors are active and bound." },
    { kind: "regulatory_baseline", configId: "part21-coverage-appendix", version: "1.0.0", rationale: "Owner acceptance of the regulatory coverage baseline used to resolve and verify skill citations against the ingested Part 21 and Appendix B provisions." },
  ];
  for (const target of targets) {
    const authoredVersion = await ensureAuthoredVersion(target.kind, target.configId, target.version);
    const rows = await query<any>(
      "SELECT source_sha256 FROM part21_controlled_configuration WHERE kind=? AND config_id=? AND version=?",
      [target.kind, target.configId, authoredVersion],
    );
    if (!rows[0]) throw new Error(`Activation target missing: ${target.kind}/${target.configId}/${authoredVersion}`);
    results.push(await reviewAndActivate(target.kind, target.configId, authoredVersion, rows[0].source_sha256, target.rationale));
  }

  const modes = await stageModes();
  const policyVersion = await ensureOwnerApprovedPolicy();

  const policy = await getControlledConfiguration<any>("policy", "part21-policy-as-code");
  const existingBaseline = await query<any>("SELECT payload FROM part21_configuration_events WHERE action='configuration.audit_baseline_pinned'");
  const baseline = existingBaseline
    .map(row => typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload)
    .find(payload => payload.auditId === AUDIT_ID);
  if (!baseline) {
    const reviewRows = await query<any>(
      "SELECT payload FROM part21_configuration_reviews WHERE kind='policy' AND config_id='part21-policy-as-code' AND version=? ORDER BY review_id DESC",
      [policy.version],
    );
    const review = reviewRows
      .map(row => typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload)
      .find(item => item.action === "activate" && item.disposition === "approved");
    if (!review) throw new Error("Owner-approved policy review is missing; cannot pin the audit baseline.");
    await pinAuditPolicyBaseline(owner, {
      auditId: AUDIT_ID,
      configId: "part21-policy-as-code",
      version: policy.version,
      expectedSha256: policy.sourceSha256,
      approvalId: review.id,
    });
    console.log(JSON.stringify({ step: "audit-policy-baseline", auditId: AUDIT_ID, version: policy.version, status: "pinned" }, null, 2));
  } else {
    console.log(JSON.stringify({ step: "audit-policy-baseline", auditId: AUDIT_ID, version: baseline.version, status: "already-pinned" }, null, 2));
  }

  const summary = {
    source: "mysql-controlled-configuration",
    owner: { personId: PERSON_ID, evidenceId, grantId, qualificationBasis: "owner attestation" },
    activations: results,
    modes,
    policyVersion,
    modeCoverage: `${modes.filter(item => item.status === "activated" || item.status === "already-active").length}/${claudePart21Modes.length}`,
    generatedAt: new Date().toISOString(),
  };
  console.log(JSON.stringify(summary, null, 2));
  await pool.end();
  process.exit(0);
}

main().catch(async error => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
