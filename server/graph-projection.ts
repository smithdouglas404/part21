import "./mysql-datetime-compat";
import { createPool, type Pool } from "mysql2/promise";
import { appendAssuranceEvent } from "./event-store";
import { getControlledConfiguration } from "./config-store";

type DomainProjectionRecord = { recordType: string; recordId: string; auditId?: string | null; payload: any };
let pool: Pool | null = null;
let initialized = false;

function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required; graph projection fallback is disabled.");
  if (!pool) pool = createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5 });
  return pool;
}
async function ensureTables() {
  if (initialized) return;
  const connection = db();
  await connection.query(`CREATE TABLE IF NOT EXISTS part21_graph_nodes (id VARCHAR(180) PRIMARY KEY, node_type VARCHAR(80) NOT NULL, label VARCHAR(255) NOT NULL, subtitle TEXT, status VARCHAR(50), payload JSON NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
  await connection.query(`CREATE TABLE IF NOT EXISTS part21_graph_edges (id VARCHAR(220) PRIMARY KEY, from_id VARCHAR(180) NOT NULL, to_id VARCHAR(180) NOT NULL, relation VARCHAR(100) NOT NULL, label VARCHAR(255), payload JSON NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, INDEX idx_graph_edges_from (from_id), INDEX idx_graph_edges_to (to_id))`);
  await connection.query(`CREATE TABLE IF NOT EXISTS part21_graph_events (id VARCHAR(220) PRIMARY KEY, entity_id VARCHAR(180) NOT NULL, valid_from DATE NOT NULL, valid_to DATE NULL, recorded_at DATETIME NOT NULL, recorded_by VARCHAR(180) NOT NULL, operation VARCHAR(50) NOT NULL, payload JSON NOT NULL, INDEX idx_graph_events_entity (entity_id))`);
  initialized = true;
}
function nodeId(record: DomainProjectionRecord) {
  if (record.recordType === "finding") return record.recordId.replace(/^F-/i, "find-").toLowerCase();
  if (record.recordType === "audit") return `audit-${record.recordId.toLowerCase()}`;
  return String(record.payload?.id ?? record.recordId).toLowerCase();
}
function graphType(recordType: string) {
  const map: Record<string, string> = { audit: "audit", finding: "finding", evidence: "evidence", product: "product", supplier: "supplier", change: "change", control: "control", source: "evidence" };
  return map[recordType];
}
function asJson(value: unknown) { return JSON.stringify(value ?? {}); }
function tokens(value: unknown) { return String(value ?? "").split(/[·,;]/).map((item) => item.trim()).filter(Boolean); }

async function activeRelations() {
  const ontology = (await getControlledConfiguration<any>("ontology", "part21-assurance-ontology")).payload;
  return new Map<string, any>(ontology.relations.map((relation: any) => [relation.id, relation]));
}
async function insertEdge(fromId: string, toId: string, relationId: string, label: string, source: DomainProjectionRecord, relations: Map<string, any>, added: string[]) {
  const relation = relations.get(relationId);
  if (!relation) throw new Error(`Graph projection relation ${relationId} is not active in the controlled ontology.`);
  const id = `${fromId}-${toId}-${relationId}`;
  await db().query(`INSERT INTO part21_graph_edges (id,from_id,to_id,relation,label,payload) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE relation=VALUES(relation), label=VALUES(label), payload=VALUES(payload)`, [id, fromId, toId, relationId, label, asJson({ from: fromId, to: toId, relation: relationId, label, sourceRecordType: source.recordType, sourceRecordId: source.recordId, sourceAuditId: source.auditId ?? null })]);
  added.push(id);
}
async function ensureAuditNode(auditId: string, relations: Map<string, any>) {
  const auditNode = `audit-${auditId.toLowerCase()}`;
  const [rows] = await db().query<any[]>("SELECT payload FROM part21_domain_records WHERE record_type='audit' AND record_id=? LIMIT 1", [auditId]);
  if (!rows[0]) return null;
  const payload = typeof rows[0].payload === "string" ? JSON.parse(rows[0].payload) : rows[0].payload;
  await db().query(`INSERT INTO part21_graph_nodes (id,node_type,label,subtitle,status,payload) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE label=VALUES(label), subtitle=VALUES(subtitle), status=VALUES(status), payload=VALUES(payload)`, [auditNode, "audit", auditId, "Audit / review", payload.status ?? "Active", asJson({ ...payload, id: auditNode, sourceRecordType: "audit", sourceRecordId: auditId, source: "part21_domain_records" })]);
  return auditNode;
}

export async function projectDomainRecordToGraph(record: DomainProjectionRecord, actor = "approved-report-graph-promotion") {
  await ensureTables();
  const type = graphType(record.recordType);
  if (!type) return { projected: false, reason: `record type ${record.recordType} is not graph-mapped` };
  const relations = await activeRelations();
  const id = nodeId(record);
  const payload = { ...(record.payload ?? {}), id, sourceRecordType: record.recordType, sourceRecordId: record.recordId, sourceAuditId: record.auditId ?? null, source: "part21_domain_records" };
  await db().query(`INSERT INTO part21_graph_nodes (id,node_type,label,subtitle,status,payload) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE label=VALUES(label), subtitle=VALUES(subtitle), status=VALUES(status), payload=VALUES(payload)`, [id, type, record.payload?.label ?? record.recordId, record.payload?.meta ?? record.payload?.title ?? type, record.payload?.status ?? "Active", asJson(payload)]);
  const addedEdges: string[] = [];
  if (record.auditId) {
    const auditNode = await ensureAuditNode(record.auditId, relations);
    if (auditNode && record.recordType === "finding") await insertEdge(auditNode, id, "identifiedBy", "identified", record, relations, addedEdges);
  }
  if (record.recordType === "evidence") {
    for (const token of tokens(record.payload?.linkedTo)) {
      const [rows] = await db().query<any[]>("SELECT id,node_type,label,payload FROM part21_graph_nodes WHERE id=? OR label=? LIMIT 1", [token.toLowerCase(), token]);
      const target = rows[0];
      if (!target) continue;
      const targetType = String(target.node_type).toLowerCase();
      if (targetType === "product") await insertEdge(target.id, id, "evidencedBy", "evidenced by", record, relations, addedEdges);
      if (targetType === "finding") await insertEdge(target.id, id, "supportedBy", "supported by", record, relations, addedEdges);
      if (targetType === "change") await insertEdge(target.id, id, "impacts", "impacted", record, relations, addedEdges);
    }
  }
  const now = new Date();
  const eventId = `${id}-${now.getTime()}-domain-upserted`;
  await db().query(`INSERT IGNORE INTO part21_graph_events (id,entity_id,valid_from,valid_to,recorded_at,recorded_by,operation,payload) VALUES (?,?,?,?,?,?,?,?)`, [eventId, id, now.toISOString().slice(0, 10), null, now, actor, "approved-report-graph-promotion", asJson({ sourceTable: "part21_domain_records", sourceRecordType: record.recordType, sourceRecordId: record.recordId, auditId: record.auditId ?? null, graphNodeId: id, graphEdgesAdded: addedEdges, approvalRequired: true })]);
  await appendAssuranceEvent({ type: "graph_projection_completed", actor, auditId: record.auditId ?? undefined, entityId: id, payload: { sourceRecordType: record.recordType, sourceRecordId: record.recordId, graphNodeId: id, graphEdgesAdded: addedEdges, graphEventId: eventId, source: "mysql-database", promotion: "approved-report-only" } });
  return { projected: true, sourceRecordId: record.recordId, graphNodeId: id, graphEdgesAdded: addedEdges, graphEventId: eventId, source: "mysql-database" };
}

export async function promoteApprovedAuditToGraph(auditId: string, actor: string) {
  await ensureTables();
  const [rows] = await db().query<any[]>("SELECT record_type AS recordType, record_id AS recordId, audit_id AS auditId, payload FROM part21_domain_records WHERE audit_id=? AND record_type IN ('finding','evidence','product','supplier','change','control','source') ORDER BY record_type, record_id", [auditId]);
  const [audits] = await db().query<any[]>("SELECT record_id AS recordId, payload FROM part21_domain_records WHERE record_type='audit' AND record_id=? LIMIT 1", [auditId]);
  if (!audits[0]) throw new Error(`Audit ${auditId} was not found in the database.`);
  const auditPayload = typeof audits[0].payload === "string" ? JSON.parse(audits[0].payload) : audits[0].payload;
  const records = [{ recordType: "audit", recordId: auditId, auditId, payload: auditPayload }, ...rows.map((row) => ({ ...row, payload: typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload }))];
  const results = [];
  for (const record of records) results.push(await projectDomainRecordToGraph(record, actor));
  const cases = await projectCasesToGraph(auditId, actor);
  return { auditId, actor, status: "promoted_after_qualified_report_approval", recordsProjected: results.length, results, cases };
}

export async function recordFinalizedGraphSnapshot(input: { auditId: string; reportId: string; snapshotHash: string; actor: string }) {
  await ensureTables();
  const auditNodeId = `audit-${input.auditId.toLowerCase()}`;
  const eventId = `${auditNodeId}-${Date.now()}-report-finalized`;
  await db().query(`INSERT INTO part21_graph_events (id,entity_id,valid_from,valid_to,recorded_at,recorded_by,operation,payload) VALUES (?,?,?,?,?,?,?,?)`, [eventId, auditNodeId, new Date().toISOString().slice(0, 10), null, new Date(), input.actor, "report-finalized", asJson({ auditId: input.auditId, reportId: input.reportId, snapshotHash: input.snapshotHash, source: "mysql-database", immutableSnapshot: true })]);
  return { eventId, auditId: input.auditId, reportId: input.reportId, snapshotHash: input.snapshotHash, operation: "report-finalized" };
}

/**
 * Part 21 cases in the knowledge graph (ontology 0.2.0 classes). Each case becomes a Part21Case node
 * with its deviation, evaluation, determination, defect, interim report, notifications, statutory
 * deadlines and rule-set versions, linked to the finding it came from. Valid time is the date each
 * fact took effect (discovery, evaluation, notice); recorded time is when it was written.
 * Runs only when the ontology in force defines these classes; otherwise it says so and writes nothing.
 */
export async function projectCasesToGraph(auditId: string, actor: string) {
  await ensureTables();
  const relations = await activeRelations();
  const ontology = (await getControlledConfiguration<any>("ontology", "part21-assurance-ontology")).payload;
  const classes = new Set((ontology.classes ?? []).map((c: any) => String(c.id)));
  if (!classes.has("Part21Case")) return { auditId, projected: 0, reason: "The ontology in force doesn't define Part21Case yet; approve ontology 0.2.0 to add cases to the graph." };
  const [rows] = await db().query<any[]>("SELECT record_id, payload FROM part21_domain_records WHERE record_type='part21_case' AND audit_id=?", [auditId]);
  const { computePart21Schedule, loadCalendarPolicy } = await import("./part21-case");
  const { pinnedClockPolicyVersion } = await import("./ruleset");
  const nodesWritten: string[] = [];
  const [auditRows] = await db().query<any[]>("SELECT payload FROM part21_domain_records WHERE record_type='audit' AND record_id=? LIMIT 1", [auditId]);
  const auditPayload = auditRows[0] ? (typeof auditRows[0].payload === "string" ? JSON.parse(auditRows[0].payload) : auditRows[0].payload) : {};
  const orgId: string | null = auditPayload?.orgId ?? null;
  let orgName: string | null = null;
  if (orgId) { try { const [o] = await db().query<any[]>("SELECT name FROM part21_organizations WHERE id=?", [orgId]); orgName = o[0]?.name ?? null; } catch (error) { if (!/doesn't exist/i.test(String((error as Error).message))) throw error; } }
  const day = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : new Date().toISOString().slice(0, 10));
  const scope = (caseId: string) => ({ sourceRecordType: "part21_case", sourceRecordId: caseId, sourceAuditId: auditId, auditId, source: "part21_domain_records" });
  const node = async (id: string, type: string, label: string, status: string, extra: Record<string, unknown>, caseId: string, validFrom: string | null) => {
    if (!classes.has(type)) return null;
    await db().query(`INSERT INTO part21_graph_nodes (id,node_type,label,subtitle,status,payload) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE label=VALUES(label), subtitle=VALUES(subtitle), status=VALUES(status), payload=VALUES(payload)`,
      [id, type, label.slice(0, 250), type, status, asJson({ ...extra, id, ...scope(caseId), validFrom: validFrom ?? undefined })]);
    await db().query(`INSERT IGNORE INTO part21_graph_events (id,entity_id,valid_from,valid_to,recorded_at,recorded_by,operation,payload) VALUES (?,?,?,?,?,?,?,?)`,
      [`${id}-${validFrom ?? "now"}-case-projected`.slice(0, 220), id, day(validFrom), null, new Date(), actor, "case-projected", asJson({ ...scope(caseId), validFromExact: validFrom ?? undefined, graphNodeId: id })]);
    nodesWritten.push(id); return id;
  };
  const edge = async (from: string | null, to: string | null, rel: string, caseId: string) => {
    if (!from || !to || !relations.has(rel)) return;
    const id = `${from}-${to}-${rel}`.slice(0, 220);
    await db().query(`INSERT INTO part21_graph_edges (id,from_id,to_id,relation,label,payload) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE payload=VALUES(payload)`, [id, from, to, rel, relations.get(rel)?.label ?? rel, asJson({ from, to, relation: rel, ...scope(caseId) })]);
  };
  for (const row of rows) {
    const c = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    const k = String(c.caseId).toLowerCase();
    const opened = c.discovery?.documentedAt ?? null;
    const cs = await node(`case-${k}`, "Part21Case", c.title ?? c.caseId, c.closure ? "closed" : "open", { identifier: c.caseId, openedAt: opened, closedAt: c.closure?.closedAt ?? null, status: c.closure ? "closed" : "open" }, c.caseId, opened);
    if (c.findingId) await edge(cs, c.findingId.replace(/^F-/i, "find-").toLowerCase(), "raisedFrom", c.caseId);
    await edge(cs, await node(`deviation-${k}`, "Deviation", `Deviation in ${c.caseId}`, "documented", { identifier: `${c.caseId}-deviation`, documentedAt: opened }, c.caseId, opened), "concernsDeviation", c.caseId);
    if (c.evaluation) {
      await edge(cs, await node(`evaluation-${k}`, "Evaluation", `Evaluation of ${c.caseId}`, c.evaluation.outcome ?? "recorded", { identifier: `${c.caseId}-evaluation`, completedAt: c.evaluation.completedAt, outcome: c.evaluation.outcome }, c.caseId, c.evaluation.completedAt), "evaluatedIn", c.caseId);
      if (c.evaluation.decisionId) {
        const det = await node(`determination-${String(c.evaluation.decisionId).toLowerCase()}`, "Determination", `${c.evaluation.outcome} determination`, c.evaluation.outcome, { identifier: c.evaluation.decisionId, outcome: c.evaluation.outcome, decidedAt: c.evaluation.completedAt }, c.caseId, c.evaluation.completedAt);
        await edge(cs, det, "decidedBy", c.caseId);
        if (c.evaluation.outcome === "reportable") await edge(det, await node(`defect-${k}`, "Defect", `Defect in ${c.caseId}`, "identified", { identifier: `${c.caseId}-defect`, definitionBasis: "10 CFR 21.3" }, c.caseId, c.evaluation.completedAt), "identifiesDefect", c.caseId);
      }
    }
    if (c.interim?.issuedAt) await edge(cs, await node(`interim-${k}`, "InterimReport", `Interim report for ${c.caseId}`, "issued", { identifier: `${c.caseId}-interim`, issuedAt: c.interim.issuedAt }, c.caseId, c.interim.issuedAt), "hasInterimReport", c.caseId);
    for (const [i, t] of (c.transmissions ?? []).entries()) await edge(cs, await node(`notice-${k}-${i}`, "NrcNotification", `${t.branch} for ${c.caseId}`, "transmitted", { identifier: `${c.caseId}-${t.branch}`, notificationType: t.branch, transmittedAt: t.transmittedAt }, c.caseId, t.transmittedAt), "reportedTo", c.caseId);
    if (c.supplier?.notifiedAt) await edge(cs, await node(`purchaser-notice-${k}`, "PurchaserNotification", `Purchasers told for ${c.caseId}`, "sent", { identifier: `${c.caseId}-purchasers`, notifiedAt: c.supplier.notifiedAt }, c.caseId, c.supplier.notifiedAt), "notifiedPurchaser", c.caseId);
    const calendar = (await loadCalendarPolicy(pinnedClockPolicyVersion(c.ruleSet))).calendar;
    for (const b of computePart21Schedule(c, calendar).filter(b => b.triggerAt)) {
      const dl = await node(`deadline-${k}-${b.id}`, "Deadline", b.label, b.status, { identifier: `${c.caseId}-${b.id}`, citation: b.citation, dueAt: b.dueAt, status: b.status }, c.caseId, b.triggerAt);
      await edge(cs, dl, "hasDeadline", c.caseId);
      if (b.citation) await edge(dl, await node(`provision-${String(b.citation).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`, "Provision", String(b.citation), "in force", { identifier: b.citation, citation: b.citation }, c.caseId, null), "deadlineCites", c.caseId);
    }
    for (const [rel, ref] of [["openedUnder", c.ruleSet?.atOpen], ["judgedUnder", c.ruleSet?.inForce], ["closedUnder", c.ruleSet?.atClose]] as const) {
      if (!ref?.id) continue;
      await edge(cs, await node(`ruleset-${String(ref.id).toLowerCase()}`, "RuleSetVersion", ref.id, "pinned", { identifier: ref.id, sha256: ref.sha256, engine: ref.engine }, c.caseId, ref.capturedAt ?? null), rel, c.caseId);
    }
    // Evidence cited at discovery and evaluation: the evidence node is projected if it isn't in the graph yet.
    const evidenceIds = new Set<string>([...(c.discovery?.evidence ?? []), ...(c.evaluation?.evidence ?? [])].map((e: any) => String(e?.id ?? e)).filter(Boolean));
    for (const evId of evidenceIds) {
      const evNode = evId.toLowerCase();
      const [have] = await db().query<any[]>("SELECT id FROM part21_graph_nodes WHERE id=?", [evNode]);
      if (!have.length) {
        const [rec] = await db().query<any[]>("SELECT record_type AS recordType, record_id AS recordId, audit_id AS auditId, payload FROM part21_domain_records WHERE audit_id=? AND record_type IN ('evidence','source') AND record_id=?", [auditId, evId]);
        if (!rec.length) continue;
        await projectDomainRecordToGraph({ ...rec[0], payload: typeof rec[0].payload === "string" ? JSON.parse(rec[0].payload) : rec[0].payload }, actor);
      }
      await edge(cs, evNode, "evidencesCase", c.caseId);
    }
    if (orgId) await edge(cs, await node(`org-${String(orgId).toLowerCase()}`, "Organization", orgName ?? String(orgId), "active", { identifier: orgId, name: orgName ?? String(orgId) }, c.caseId, null), "caseOfOrganization", c.caseId);
  }
  await appendAssuranceEvent({ type: "graph_case_projection_completed", actor, auditId, entityId: auditId, payload: { cases: rows.length, nodesWritten: nodesWritten.length, source: "mysql-database" } });
  return { auditId, projected: rows.length, nodesWritten: nodesWritten.length };
}
