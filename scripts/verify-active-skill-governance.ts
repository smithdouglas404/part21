import "dotenv/config";
import mysql from "mysql2/promise";
import { configurationDigest } from "../server/config-governance";
import { getExecutableSkillRoutes } from "../server/agentkit";
import { getSkillRegistry } from "../server/skill-registry";
import { validatePhaseGuidePayload, validateSkillContractPayload } from "../server/skill-contract";

async function main() {
  const db = await mysql.createConnection(process.env.DATABASE_URL!);
  const [rows]: any = await db.query(
    "SELECT config_id, version, payload, source_sha256, status FROM part21_controlled_configuration WHERE kind=? AND status=? ORDER BY config_id",
    ["skill", "active"],
  );
  const [reviews]: any = await db.query(
    "SELECT review_id, config_id, version, payload FROM part21_configuration_reviews WHERE kind=? ORDER BY review_id",
    ["skill"],
  );
  const reviewIndex = new Map<string, any>();
  for (const review of reviews) {
    const payload = typeof review.payload === "string" ? JSON.parse(review.payload) : review.payload;
    reviewIndex.set(`${review.config_id}|${review.version}`, { reviewId: review.review_id, ...payload });
  }
  const routes = getExecutableSkillRoutes();
  const routeSet = new Set(routes);
  const runtimeRows = rows.filter((row: any) => row.config_id !== "audit-phases");
  const failures: string[] = [];
  const syntheticActive: string[] = [];
  for (const row of rows) {
    const review = reviewIndex.get(`${row.config_id}|${row.version}`);
    if (review?.synthetic === true) syntheticActive.push(`${row.config_id}|${row.version}`);
  }
  for (const row of runtimeRows) {
    const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    const review = reviewIndex.get(`${row.config_id}|${row.version}`);
    if (!review) failures.push(`${row.config_id}: no review for active ${row.version}`);
    if (review?.synthetic === true) failures.push(`${row.config_id}: active review is synthetic`);
    if (review?.disposition !== "approved") failures.push(`${row.config_id}: active review disposition is ${review?.disposition}`);
    if (review?.reviewerId !== "hJb4ZHUeEmhQEsRt87jMfS") failures.push(`${row.config_id}: reviewer is ${review?.reviewerId}`);
    if (configurationDigest(payload) !== row.source_sha256) failures.push(`${row.config_id}: digest mismatch`);
    if (!routeSet.has(payload.route)) failures.push(`${row.config_id}: route ${payload.route} missing`);
    try {
      validateSkillContractPayload(payload, routes);
    } catch (error: any) {
      failures.push(`${row.config_id}: ${error.message}`);
    }
  }
  const phaseRow = rows.find((row: any) => row.config_id === "audit-phases");
  const phasePayload = phaseRow ? (typeof phaseRow.payload === "string" ? JSON.parse(phaseRow.payload) : phaseRow.payload) : null;
  if (phaseRow) {
    try {
      validatePhaseGuidePayload(phasePayload);
    } catch (error: any) {
      failures.push(`audit-phases: ${error.message}`);
    }
    const phaseReview = reviewIndex.get(`audit-phases|${phaseRow.version}`);
    if (!phaseReview) failures.push("audit-phases: no review for active version");
    if (phaseReview?.synthetic === true) failures.push("audit-phases: active review is synthetic");
    if (phaseReview?.reviewerId !== "hJb4ZHUeEmhQEsRt87jMfS") failures.push(`audit-phases: reviewer is ${phaseReview?.reviewerId}`);
  }
  const registry = await getSkillRegistry();
  const finding = runtimeRows.find((row: any) => row.config_id === "finding-challenge");
  const findingPayload = finding ? (typeof finding.payload === "string" ? JSON.parse(finding.payload) : finding.payload) : null;
  const summary = {
    activeRows: rows.length,
    runtimeSkills: runtimeRows.length,
    auditPhasesActive: rows.some((row: any) => row.config_id === "audit-phases"),
    auditPhasesVersion: phaseRow?.version ?? null,
    syntheticActive,
    registryCounts: registry.counts,
    allActiveGoverned: registry.allActiveGoverned,
    allClaudeModesCovered: registry.allClaudeModesCovered,
    failures,
    findingChallenge: finding ? {
      version: finding.version,
      sourceSha256: finding.source_sha256,
      requiredEvidence: findingPayload?.requiredEvidence?.length ?? 0,
      regulatoryRefs: findingPayload?.regulatoryRefs ?? [],
      review: reviewIndex.get(`finding-challenge|${finding.version}`) ?? null,
    } : null,
  };
  console.log(JSON.stringify(summary, null, 2));
  await db.end();
  if (failures.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
