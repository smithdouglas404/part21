/**
 * Activates the paragraph-level regulatory graph for the audits that apply a published snapshot.
 *
 * The projection is deliberately derived from the ingested eCFR snapshot and the active controlled
 * ontology. There is no bundled provision list, no label-to-citation guess, and no graph write when
 * the ontology does not admit the required classes and relations.
 */
import crypto from "node:crypto";
import { getStoreDatabase } from "./domain-store";
import { getControlledOntology } from "./ontology-store";
import { listSourceSnapshots } from "./regulatory-source";
import { appendAssuranceEvent } from "./event-store";
import {
  assertRegulatoryProjectionAllowed,
  linkFindingProvisionsFromRequirements,
  linkRequirementProvisions,
  projectObligationsAndCriteria,
  projectRegulatoryProvisions,
  regulationNodeId,
} from "./regulatory-graph";

export type RegulatoryActivationResult = {
  auditId: string;
  auditIds: string[];
  snapshotId: string;
  sourceAsOf: string;
  ontologyVersion: string;
  nodesWritten: number;
  regulationEdgesWritten: number;
  requirementEdgesWritten: number;
  findingEdgesWritten: number;
  graphEventId: string;
  applicationEventId: string | null;
};

const inFlight = new Map<string, Promise<RegulatoryActivationResult>>();

async function activate(auditId: string): Promise<RegulatoryActivationResult> {
  if (!auditId.trim()) throw new Error("auditId is required for regulatory graph activation.");
  const db = getStoreDatabase();
  const [auditRows] = await db.query("SELECT record_id FROM part21_domain_records WHERE record_type='audit' ORDER BY record_id");
  const auditIds: string[] = [...new Set(((auditRows as any[]) ?? []).map(row => String(row.record_id ?? "").trim()).filter(Boolean))];
  if (!auditIds.includes(auditId)) throw new Error(`Audit ${auditId} was not found in the database; regulatory graph activation is scoped to persisted audits.`);

  const snapshots = await listSourceSnapshots("ecfr-part-21");
  const snapshot = snapshots[0];
  if (!snapshot) throw new Error("No ingested 10 CFR Part 21 snapshot is available; regulatory projection cannot invent one.");
  const ontology = await getControlledOntology(process.env.PART21_ONTOLOGY_CONFIG_ID ?? "part21-assurance-ontology");
  const status = assertRegulatoryProjectionAllowed(ontology);

  const runner = { execute: (sql: string, values?: any[]) => db.query(sql, values) };
  const projection = await projectRegulatoryProvisions(runner, snapshot, ontology, auditIds);
  // 10 CFR 50 Appendix B is projected beside Part 21 when it has been ingested and the ontology admits it.
  const appendixB = (await listSourceSnapshots("ecfr-part-50-appendix-b"))[0] ?? null;
  if (appendixB) {
    const b = await projectRegulatoryProvisions(runner, appendixB, ontology, auditIds);
    projection.nodesWritten += b.nodesWritten; projection.edgesWritten += b.edgesWritten;
  }
  const duties = await projectObligationsAndCriteria(runner, [snapshot, ...(appendixB ? [appendixB] : [])], ontology);
  projection.nodesWritten += duties.nodesWritten; projection.edgesWritten += duties.edgesWritten;
  const requirements = await linkRequirementProvisions(runner, {
    auditId,
    auditIds,
    snapshot,
    ontology,
    recordedBy: "regulatory-graph-activation",
  });

  let findingEdgesWritten = 0;
  const findingSkipped: string[] = [];
  for (const scopedAuditId of auditIds) {
    const findings = await linkFindingProvisionsFromRequirements(runner, {
      auditId: scopedAuditId,
      ontology,
      recordedBy: "regulatory-graph-activation",
    });
    findingEdgesWritten += findings.edgesWritten;
    findingSkipped.push(...findings.skipped);
  }

  const graphEventId = `regulatory-activation:${snapshot.id}:${crypto.createHash("sha256").update(auditIds.join(",")).digest("hex").slice(0, 16)}`;
  const rootProvision = (snapshot.provisions ?? []).find(provision => String(provision.id).match(/:(21)$/)) ?? snapshot.provisions?.[0];
  const entityId = rootProvision ? regulationNodeId(snapshot.id, String(rootProvision.id)) : `regulation:${snapshot.id}`;
  await db.query(
    "INSERT IGNORE INTO part21_graph_events (id,entity_id,valid_from,valid_to,recorded_at,recorded_by,operation,payload) VALUES (?,?,?,?,?,?,?,?)",
    [
      graphEventId,
      entityId,
      snapshot.sourceAsOf,
      null,
      new Date(),
      "regulatory-graph-activation",
      "regulatory-projection-activated",
      JSON.stringify({
        auditIds,
        sourceRecordType: "regulation",
        sourceRecordId: String(rootProvision?.id ?? "10-cfr:21"),
        snapshotId: snapshot.id,
        sourceAsOf: snapshot.sourceAsOf,
        ontologyVersion: ontology.version,
        projectionMode: status.projectionMode,
        nodesWritten: projection.nodesWritten,
        regulationEdgesWritten: projection.edgesWritten,
        requirementEdgesWritten: requirements.edgesWritten,
        findingEdgesWritten,
        skipped: [...requirements.skipped, ...findingSkipped],
        source: "mysql-database",
      }),
    ],
  );

  const applicationEvent = await appendAssuranceEvent({
    type: "regulatory_graph_activated",
    actor: "regulatory-graph-activation",
    auditId,
    entityId: graphEventId,
    payload: {
      auditIds,
      snapshotId: snapshot.id,
      sourceAsOf: snapshot.sourceAsOf,
      ontologyVersion: ontology.version,
      projectionMode: status.projectionMode,
      nodesWritten: projection.nodesWritten,
      regulationEdgesWritten: projection.edgesWritten,
      requirementEdgesWritten: requirements.edgesWritten,
      findingEdgesWritten,
      source: "mysql-database",
    },
  });

  return {
    auditId,
    auditIds,
    snapshotId: snapshot.id,
    sourceAsOf: snapshot.sourceAsOf,
    ontologyVersion: ontology.version,
    nodesWritten: projection.nodesWritten,
    regulationEdgesWritten: projection.edgesWritten,
    requirementEdgesWritten: requirements.edgesWritten,
    findingEdgesWritten,
    graphEventId,
    applicationEventId: applicationEvent?.id ?? null,
  };
}

/**
 * Idempotent, process-cached activation. A failed activation is evicted so the next request retries
 * against the live database rather than serving a stale readiness claim.
 */
export async function activateRegulatoryGraphForAudit(auditId: string, options: { force?: boolean } = {}): Promise<RegulatoryActivationResult> {
  const key = auditId.trim();
  if (!key) throw new Error("auditId is required for regulatory graph activation.");
  if (options.force) inFlight.delete(key);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = activate(key).catch(error => {
    inFlight.delete(key);
    throw error;
  });
  inFlight.set(key, promise);
  return promise;
}
