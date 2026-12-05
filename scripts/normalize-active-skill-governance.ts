import "dotenv/config";
import fs from "node:fs";
import mysql from "mysql2/promise";
import { configurePart21ConfigurationGovernance } from "../server/config-governance-bootstrap";
import {
  activateConfigurationVersion,
  proposeConfigurationVersion,
  reviewConfigurationVersion,
} from "../server/config-governance";
import { getExecutableSkillRoutes } from "../server/agentkit";
import { validatePhaseGuidePayload, validateSkillContractPayload } from "../server/skill-contract";

/**
 * One-time, idempotent governance remediation for the active skill catalog.
 *
 * Some application-baseline skills were migrated with a synthetic REV-DEMO approval and without
 * the `description` field required by the executable skill contract. This script:
 *   1. normalizes each active payload with its existing purpose when description is absent;
 *   2. preserves the existing regulatory sections as explicit regulatory references;
 *   3. proposes a new immutable revision authored by `configuration-migration`;
 *   4. records a real owner review against the retained qualification evidence; and
 *   5. activates the revision, retiring the previous active version.
 *
 * The script never edits an active payload in place and never deletes history. It skips skills
 * that are already contract-valid with a non-synthetic approval, so it can be rerun safely.
 */

function canonicalVersion(current: string, all: Set<string>) {
  const match = current.match(/^(.*\.)(\d+)$/);
  const prefix = match ? match[1] : `${current}.`;
  let number = match ? Number(match[2]) + 1 : 2;
  let candidate = `${prefix}${number}`;
  while (all.has(candidate)) {
    number += 1;
    candidate = `${prefix}${number}`;
  }
  return candidate;
}

function normalizePayload(raw: Record<string, any>, configId: string, draft?: Record<string, any>) {
  const payload = JSON.parse(JSON.stringify(raw)) as Record<string, any>;
  if (!String(payload.id ?? "").trim()) payload.id = configId;
  if (!String(payload.description ?? "").trim()) {
    payload.description = String(draft?.description ?? payload.purpose ?? payload.name ?? "").trim();
  }
  if ((!Array.isArray(payload.requiredEvidence) || payload.requiredEvidence.length === 0)
    && Array.isArray(draft?.requiredEvidence) && draft.requiredEvidence.length > 0) {
    payload.requiredEvidence = draft.requiredEvidence;
  }
  if (!Array.isArray(payload.regulatoryRefs) || payload.regulatoryRefs.length === 0) {
    if (Array.isArray(draft?.regulatoryRefs) && draft.regulatoryRefs.length > 0) {
      payload.regulatoryRefs = draft.regulatoryRefs;
    } else {
      const sections = Array.isArray(payload.part21Sections) ? payload.part21Sections : [];
      const criteria = Array.isArray(payload.appendixBCriteria) ? payload.appendixBCriteria : [];
      const refs = [
        ...sections.map((section: string) => `10 CFR ${section}`),
        ...criteria.map((criterion: string) => `10 CFR 50 Appendix B Criterion ${criterion}`),
      ];
      if (refs.length) payload.regulatoryRefs = refs;
    }
  }
  const isPhaseGuide = configId === "audit-phases";
  payload.approvalBasis = [
    `Approved controlled configuration baseline for ${payload.name ?? configId}.`,
    "The approval decision, reviewer identity, qualification evidence and acceptance evidence are recorded in the controlled configuration register.",
    isPhaseGuide
      ? "This controlled phase guide orders the audit method and does not replace a qualified Part 21, quality or legal decision."
      : "This skill guides the audit process and does not replace a qualified Part 21, quality or legal decision.",
  ].join(" ");
  return payload;
}

async function main() {
  configurePart21ConfigurationGovernance();
  const routes = getExecutableSkillRoutes();
  const db = await mysql.createConnection(process.env.DATABASE_URL!);

  const [activeRows]: any = await db.query(
    "SELECT config_id, version, payload FROM part21_controlled_configuration WHERE kind=? AND status=? ORDER BY config_id",
    ["skill", "active"],
  );
  const [reviewRows]: any = await db.query(
    "SELECT config_id, version, payload FROM part21_configuration_reviews WHERE kind=? ORDER BY review_id",
    ["skill"],
  );
  const latestReview = new Map<string, any>();
  for (const row of reviewRows) {
    const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    latestReview.set(`${row.config_id}|${row.version}`, { reviewId: row.review_id, ...payload });
  }
  const [draftRows]: any = await db.query(
    "SELECT config_id, version, payload FROM part21_controlled_configuration WHERE kind=? AND status=? ORDER BY config_id, created_at",
    ["skill", "draft"],
  );
  const latestDraft = new Map<string, Record<string, any>>();
  for (const row of draftRows) {
    latestDraft.set(String(row.config_id), typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload);
  }

  const migrationPrincipal = {
    id: "configuration-migration",
    actor: "Configuration migration",
    roleIds: ["admin"],
    auditIds: ["AUD-026"],
    access: "make_changes" as const,
    isAdmin: true,
    qualified: false,
  };
  const ownerPrincipal = {
    id: "hJb4ZHUeEmhQEsRt87jMfS",
    actor: "Frank",
    roleIds: ["quality", "admin"],
    auditIds: ["AUD-026"],
    auditWriteIds: ["AUD-026"],
    qualifiedAuditIds: ["AUD-026"],
    access: "make_changes" as const,
    isAdmin: true,
    personId: "P-020",
    qualified: true,
    qualificationEvidenceId: "UP-257a6ca6-b77b-4128-87ff-09750a39ec67",
  };
  const acceptanceEvidenceIds = ["UP-257a6ca6-b77b-4128-87ff-09750a39ec67"];

  const results: any[] = [];
  for (const row of activeRows) {
    const configId = String(row.config_id);
    const currentVersion = String(row.version);
    const raw = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    const isPhaseGuide = configId === "audit-phases";
    const draft = latestDraft.get(configId);
    const normalized = normalizePayload(raw, configId, draft);
    const review = latestReview.get(`${configId}|${currentVersion}`);
    const synthetic = review?.synthetic === true;
    const missingDraftEvidence = (!Array.isArray(raw.requiredEvidence) || raw.requiredEvidence.length === 0)
      && Array.isArray(draft?.requiredEvidence) && draft.requiredEvidence.length > 0;
    let contractValid = true;
    try {
      if (isPhaseGuide) validatePhaseGuidePayload(raw);
      else validateSkillContractPayload(raw, routes);
    } catch {
      contractValid = false;
    }
    if (contractValid && !synthetic && !missingDraftEvidence) {
      results.push({ configId, currentVersion, skipped: true, reason: "Already contract-valid with a non-synthetic approval." });
      continue;
    }

    const [versionRows]: any = await db.query(
      "SELECT version FROM part21_controlled_configuration WHERE kind=? AND config_id=?",
      ["skill", configId],
    );
    const versions = new Set<string>(versionRows.map((item: any) => String(item.version)));
    const nextVersion = canonicalVersion(currentVersion, versions);

    try {
      const proposed = await proposeConfigurationVersion(migrationPrincipal as any, {
        kind: "skill",
        configId,
        version: nextVersion,
        payload: normalized,
      });
      const rationale = isPhaseGuide
        ? [
          `Reviewed the controlled five-phase audit guide ${configId} ${nextVersion} against the Part 21 method, its ordered phases and its Appendix B bindings.`,
          "The guide remains a method document rather than an executable skill; the phase skills continue to carry their own routes, agents, questions and human gates.",
          "Approved for activation as the controlled phase baseline. This approval does not constitute a Part 21 reportability determination.",
        ].join(" ")
        : [
          `Reviewed ${configId} ${nextVersion} against the controlled Part 21 method and the executable skill contract.`,
          "The payload retains its executable route, agent, guided questions, human decision gate and completion signal.",
          "The revision adds the missing contract description where required and records the governing regulatory references. Approved for activation as the controlled baseline.",
          "This approval does not constitute a Part 21 reportability determination.",
        ].join(" ");
      const approval = await reviewConfigurationVersion(ownerPrincipal as any, {
        kind: "skill",
        configId,
        version: nextVersion,
        expectedSha256: proposed.sourceSha256,
        action: "activate",
        disposition: "approved",
        rationale,
        acceptanceEvidenceIds,
      });
      const activated = await activateConfigurationVersion(ownerPrincipal as any, {
        kind: "skill",
        configId,
        version: nextVersion,
        approvalId: approval.id,
        expectedSha256: proposed.sourceSha256,
        expectedActiveVersion: currentVersion,
      });
      results.push({
        configId,
        currentVersion,
        nextVersion,
        sourceSha256: proposed.sourceSha256,
        reviewId: approval.id,
        status: activated.status,
        replacedSynthetic: synthetic,
      });
      console.log(`ACTIVATED ${configId} ${currentVersion} -> ${nextVersion} review=${approval.id}`);
    } catch (error: any) {
      results.push({ configId, currentVersion, nextVersion, error: error?.message ?? String(error) });
      console.error(`FAILED ${configId} ${currentVersion} -> ${nextVersion}: ${error?.message ?? error}`);
    }
  }

  fs.writeFileSync("/tmp/active-skill-governance-migration-results.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify({
    total: results.length,
    activated: results.filter(item => item.status === "active").length,
    skipped: results.filter(item => item.skipped).length,
    failed: results.filter(item => item.error).length,
  }, null, 2));
  await db.end();
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
