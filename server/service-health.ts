import { getStoreDatabase, getDomainStoreStatus, listDomainRecords } from "./domain-store";
import { getSkillRegistry } from "./skill-registry";
import { temporalIsConfigured, supervisionStatus } from "./part21-supervision";
import { listAuditGraphProjection, validateGraphOntology } from "./graph-store";
import { activateRegulatoryGraphForAudit } from "./regulatory-activation";
import { ontologyStorageStatus } from "./ontology-store";
import { getEvidenceVaultStatus } from "./evidence-vault";
import { getDocumentControlStatus } from "./document-control";
import { getExcelAdapterStatus } from "./xlsx-adapter";
import { getAiStatus } from "./ai";
import { ensureHitlStore, hitlStoreHealth } from "./hitl-store";
import { connectorHealth, ensureConnectorRegistry } from "./connector-registry";
import { effectivePermissions } from "./rbac";
import type { AssurancePrincipal } from "./access-control";

export type ServiceCheck = {
  id: string;
  label: string;
  group: string;
  required: boolean;
  status: "green" | "red";
  detail: string;
  evidence: Record<string, unknown>;
  latencyMs: number;
};

const REQUIRED_TABLES = [
  "part21_domain_records", "part21_domain_record_revisions", "part21_assurance_events", "part21_controlled_configuration",
  "part21_graph_nodes", "part21_graph_edges", "part21_graph_events", "part21_evidence_versions", "part21_evidence_streams",
  "part21_evidence_events", "part21_evidence_proofs", "part21_record_revisions", "part21_hitl_items", "part21_hitl_messages",
  "part21_cases", "part21_case_supervision", "part21_connectors",
];

async function timed<T>(fn: () => Promise<T>) {
  const started = Date.now();
  try { return { value: await fn(), latencyMs: Date.now() - started, error: null as unknown }; }
  catch (error) { return { value: null as T | null, latencyMs: Date.now() - started, error }; }
}
function message(error: unknown) { return error instanceof Error ? error.message : String(error); }
function check(input: Omit<ServiceCheck, "latencyMs"> & { latencyMs?: number }): ServiceCheck {
  return { ...input, latencyMs: input.latencyMs ?? 0 };
}
async function workerHealth() {
  const host = process.env.TEMPORAL_HEALTH_HOST || "127.0.0.1";
  const port = process.env.TEMPORAL_HEALTH_PORT || "8090";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const response = await fetch(`http://${host}:${port}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return { reachable: false, detail: `Worker health endpoint returned HTTP ${response.status}.` };
    const body = (await response.json()) as any;
    return { reachable: Boolean(body?.ready), detail: body?.ready ? `Worker ${body.workerState ?? "ready"} on ${body.taskQueue ?? "task queue"}.` : `Worker reports ${body?.workerState ?? "not ready"}.`, body };
  } catch (error) { return { reachable: false, detail: `Worker health endpoint is unreachable: ${message(error)}` }; }
}

export async function getServiceHealth(auditId: string, principal?: AssurancePrincipal) {
  if (!auditId?.trim()) throw new Error("An explicit auditId is required to evaluate service health.");
  await ensureHitlStore();
  await ensureConnectorRegistry();
  const checks: ServiceCheck[] = [];
  const db = getStoreDatabase();

  const mysql = await timed(async () => { const [rows] = await db.query("SELECT 1 AS ok"); return rows; });
  checks.push(check({ id: "mysql", label: "MySQL / TiDB connection", group: "Data", required: true,
    status: mysql.error ? "red" : "green", detail: mysql.error ? `Database query failed: ${message(mysql.error)}` : "The application database answered a live query.",
    evidence: { query: "SELECT 1", result: mysql.value }, latencyMs: mysql.latencyMs }));

  const schema = await timed(async () => {
    const placeholders = REQUIRED_TABLES.map(() => "?").join(",");
    const [rows] = await db.query(`SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (${placeholders})`, REQUIRED_TABLES);
    const present = new Set((rows as any[]).map(row => String(row.tableName)));
    return { present: [...present], missing: REQUIRED_TABLES.filter(table => !present.has(table)) };
  });
  checks.push(check({ id: "schema", label: "Audit schema and tables", group: "Data", required: true,
    status: schema.error || (schema.value?.missing.length ?? 1) > 0 ? "red" : "green",
    detail: schema.error ? `Schema inspection failed: ${message(schema.error)}` : schema.value!.missing.length ? `Missing tables: ${schema.value!.missing.join(", ")}` : `All ${REQUIRED_TABLES.length} required tables are present.`,
    evidence: schema.value ?? {}, latencyMs: schema.latencyMs }));

  const store = await timed(async () => getDomainStoreStatus());
  checks.push(check({ id: "domain-store", label: "Domain record store", group: "Data", required: true,
    status: store.error ? "red" : "green", detail: store.error ? `Domain store status failed: ${message(store.error)}` : "The revisioned domain record store is reachable.",
    evidence: (store.value ?? {}) as Record<string, unknown>, latencyMs: store.latencyMs }));

  const skills = await timed(async () => getSkillRegistry());
  const skillValue = skills.value;
  const skillsGreen = !skills.error && Boolean(skillValue) && skillValue!.counts.activeSkills > 0 && skillValue!.allActiveGoverned && skillValue!.allClaudeModesCovered;
  checks.push(check({ id: "skills", label: "Governed skill registry", group: "Skills", required: true,
    status: skillsGreen ? "green" : "red",
    detail: skills.error ? `Skill registry failed: ${message(skills.error)}` : `${skillValue!.counts.activeGoverned}/${skillValue!.counts.activeSkills} active skills governed and digest-valid; Claude modes ${skillValue!.claude.modeCoverage}; ${skillValue!.counts.executableRoutes} executable routes.`,
    evidence: skillValue ? { counts: skillValue.counts, allActiveGoverned: skillValue.allActiveGoverned, allClaudeModesCovered: skillValue.allClaudeModesCovered } : {}, latencyMs: skills.latencyMs }));

  const temporalConfig = await timed(async () => temporalIsConfigured());
  checks.push(check({ id: "temporal-config", label: "Temporal configuration", group: "Workflow", required: true,
    status: temporalConfig.value ? "green" : "red", detail: temporalConfig.value ? "Temporal connection settings are present and parseable." : `Temporal is not configured: ${message(temporalConfig.error) || "missing connection settings"}.`,
    evidence: { configured: temporalConfig.value === true }, latencyMs: temporalConfig.latencyMs }));

  const worker = await workerHealth();
  checks.push(check({ id: "temporal-worker", label: "Temporal worker", group: "Workflow", required: true,
    status: worker.reachable ? "green" : "red", detail: worker.detail, evidence: { health: worker.body ?? null } }));

  const cases = await timed(async () => listDomainRecords<Record<string, unknown>>("part21_case", auditId));
  const caseRows = cases.value ?? [];
  const supervision = await timed(async () => Promise.all(caseRows.map(async row => {
    const caseId = String(row.caseId ?? row.recordId ?? "");
    try { return { caseId, ...(await supervisionStatus(caseId)) }; }
    catch (error) { return { caseId, bound: false, running: false, error: message(error) }; }
  })));
  const supervisionRows = supervision.value ?? [];
  const supervisionGreen = !cases.error && !supervision.error && supervisionRows.every(row => row.bound && row.running === true);
  checks.push(check({ id: "case-supervision", label: "Audit case supervision", group: "Workflow", required: true,
    status: supervisionGreen ? "green" : "red",
    detail: cases.error ? `Case lookup failed: ${message(cases.error)}` : supervision.error ? `Supervision status failed: ${message(supervision.error)}` : supervisionRows.length === 0 ? "No statutory Part 21 case is open in this audit, so no clock is running." : `${supervisionRows.filter(row => row.bound && row.running).length}/${supervisionRows.length} open case workflows are bound and running.`,
    evidence: { cases: supervisionRows }, latencyMs: supervision.latencyMs }));

  const ontology = await timed(async () => ontologyStorageStatus());
  const ontologyGreen = !ontology.error && Boolean(ontology.value) && (ontology.value as any).mode !== "mysql-unavailable";
  checks.push(check({ id: "ontology", label: "Controlled ontology", group: "Knowledge graph", required: true,
    status: ontologyGreen ? "green" : "red",
    detail: ontology.error ? `Ontology status failed: ${message(ontology.error)}` : ontologyGreen ? `Ontology store is ${String((ontology.value as any).mode)} and configured.` : `Ontology store is unavailable: ${String((ontology.value as any).reason ?? "unknown")}`,
    evidence: (ontology.value ?? {}) as Record<string, unknown>, latencyMs: ontology.latencyMs }));

  const graph = await timed(async () => {
    const activation = await activateRegulatoryGraphForAudit(auditId);
    const projection = await listAuditGraphProjection(auditId);
    const validation = await validateGraphOntology(auditId);
    const provisionCount = projection.nodes.filter((node: any) => ["regulation", "provision"].includes(String(node.type).toLowerCase())).length;
    const citationCount = projection.edges.filter((edge: any) => String(edge.relation) === "cites").length;
    return { projection, validation, activation, provisionCount, citationCount };
  });
  const graphValue = graph.value;
  const graphGreen = !graph.error && Boolean(graphValue) && graphValue!.validation.consistent && graphValue!.projection.nodeCount > 0 && graphValue!.provisionCount > 0;
  checks.push(check({ id: "graph-projection", label: "Audit graph projection", group: "Knowledge graph", required: true,
    status: graphGreen ? "green" : "red",
    detail: graph.error ? `Graph projection failed: ${message(graph.error)}` : !graphValue!.validation.consistent ? `Ontology validation found ${graphValue!.validation.invalidNodes.length} invalid nodes and ${graphValue!.validation.invalidEdges.length} invalid edges.` : graphValue!.projection.nodeCount === 0 ? "The graph is reachable but has no projected nodes for this audit." : graphValue!.provisionCount === 0 ? "The audit graph has no Regulation or Provision nodes; paragraph-level regulatory traversal is not active." : `${graphValue!.projection.nodeCount} nodes and ${graphValue!.projection.edgeCount} edges are projected and ontology-consistent, including ${graphValue!.provisionCount} regulatory node(s) and ${graphValue!.citationCount} finding citation(s).`,
    evidence: graphValue ? { nodeCount: graphValue.projection.nodeCount, edgeCount: graphValue.projection.edgeCount, regulatoryNodeCount: graphValue.provisionCount, findingCitationCount: graphValue.citationCount, regulatoryActivation: graphValue.activation, ontologyVersion: graphValue.projection.ontologyVersion, historyComplete: graphValue.projection.historyComplete, consistent: graphValue.validation.consistent } : {}, latencyMs: graph.latencyMs }));

  const evidence = await timed(async () => getEvidenceVaultStatus(auditId, principal));
  checks.push(check({ id: "evidence-vault", label: "Evidence custody chain", group: "Evidence", required: true,
    status: evidence.error ? "red" : "green",
    detail: evidence.error ? `Evidence vault failed: ${message(evidence.error)}` : `${(evidence.value as any)?.chainProtected ?? 0} custody-chain protected version(s) are recorded.`,
    evidence: (evidence.value ?? {}) as Record<string, unknown>, latencyMs: evidence.latencyMs }));

  const documents = await timed(async () => getDocumentControlStatus(auditId, principal));
  checks.push(check({ id: "document-control", label: "Document control", group: "Evidence", required: true,
    status: documents.error ? "red" : "green",
    detail: documents.error ? `Document control failed: ${message(documents.error)}` : `${(documents.value as any)?.documents ?? 0} controlled document(s) are registered with database preservation.`,
    evidence: (documents.value ?? {}) as Record<string, unknown>, latencyMs: documents.latencyMs }));

  const hitl = await timed(async () => hitlStoreHealth());
  checks.push(check({ id: "hitl", label: "HITL inbox store", group: "Human review", required: true,
    status: hitl.error ? "red" : "green", detail: hitl.error ? `HITL store failed: ${message(hitl.error)}` : `The HITL inbox is reachable with ${(hitl.value as any)?.items ?? 0} item(s).`,
    evidence: (hitl.value ?? {}) as Record<string, unknown>, latencyMs: hitl.latencyMs }));

  const ai = await timed(async () => getAiStatus());
  checks.push(check({ id: "llm", label: "Live grounded LLM", group: "Intelligence", required: true,
    status: (ai.value as any)?.liveDemoAvailable ? "green" : "red",
    detail: (ai.value as any)?.liveDemoAvailable ? `Live model ${(ai.value as any)?.liveDemoModel ?? "managed"} is configured through the server runtime.` : `The live model is not configured: ${(ai.value as any)?.mode ?? "provider-unconfigured"}.`,
    evidence: (ai.value ?? {}) as Record<string, unknown>, latencyMs: ai.latencyMs }));

  const excel = await timed(async () => getExcelAdapterStatus());
  checks.push(check({ id: "excel", label: "Excel / MCP workbook adapter", group: "Inputs", required: true,
    status: !excel.error && Boolean((excel.value as any)?.liveMcpConnection) ? "green" : "red",
    detail: excel.error ? `Excel adapter failed: ${message(excel.error)}` : (excel.value as any)?.liveMcpConnection ? "The workbook adapter is connected to its MCP transport and local XLSX parser." : "The workbook adapter reports no live MCP connection.",
    evidence: (excel.value ?? {}) as Record<string, unknown>, latencyMs: excel.latencyMs }));

  const connectors = await timed(async () => connectorHealth());
  const connectorValue = connectors.value;
  checks.push(check({ id: "connector-registry", label: "External connector registry", group: "Inputs", required: true,
    status: !connectors.error && Boolean(connectorValue?.requiredReady) ? "green" : "red",
    detail: connectors.error ? `Connector registry failed: ${message(connectors.error)}` : `${connectorValue?.connected ?? 0}/${connectorValue?.total ?? 0} adapters connected; ${connectorValue?.required ?? 0} required adapter(s) ready. Optional client adapters remain configure_later until endpoints and credentials are supplied.`,
    evidence: connectorValue ? { total: connectorValue.total, connected: connectorValue.connected, required: connectorValue.required, requiredReady: connectorValue.requiredReady, connectors: connectorValue.connectors } : {}, latencyMs: connectors.latencyMs }));

  const access = await timed(async () => {
    const [roles, people] = await Promise.all([listDomainRecords<any>("rbac_role"), listDomainRecords<any>("person")]);
    const permissions = principal ? await effectivePermissions(principal) : [];
    return { roles, people: people.filter(person => person.active !== false), permissions };
  });
  const accessValue = access.value;
  const accessGreen = !access.error && (accessValue?.roles.length ?? 0) > 0 && (accessValue?.people.length ?? 0) > 0;
  checks.push(check({ id: "access-control", label: "RBAC and named people", group: "Governance", required: true,
    status: accessGreen ? "green" : "red", detail: access.error ? `RBAC status failed: ${message(access.error)}` : `${accessValue?.roles.length ?? 0} role(s) and ${accessValue?.people.length ?? 0} named person(s) are configured.`,
    evidence: accessValue ? { roles: accessValue.roles.length, people: accessValue.people.length, effectivePermissions: accessValue.permissions } : {}, latencyMs: access.latencyMs }));

  const auditRecords = await timed(async () => listDomainRecords<any>("audit"));
  const auditExists = (auditRecords.value ?? []).some((row: any) => String(row.id ?? row.auditId ?? row.recordId ?? "") === auditId);
  checks.push(check({ id: "audit-record", label: "Selected audit record", group: "Data", required: true,
    status: auditExists ? "green" : "red", detail: auditExists ? `Audit ${auditId} is present in the domain store.` : `Audit ${auditId} was not found in the domain store.`,
    evidence: { auditId }, latencyMs: auditRecords.latencyMs }));

  const required = checks.filter(item => item.required);
  const failures = required.filter(item => item.status === "red");
  return {
    auditId, generatedAt: new Date().toISOString(), ready: failures.length === 0,
    summary: { total: checks.length, required: required.length, green: checks.filter(item => item.status === "green").length, red: failures.length },
    requiredFailures: failures.map(item => ({ id: item.id, label: item.label, detail: item.detail })),
    checks,
    banner: failures.length === 0
      ? { status: "green" as const, title: "Audit execution ready", message: "Every required service for this audit is green. The method, skills, graph, evidence, HITL inbox and statutory clock supervision are available." }
      : { status: "red" as const, title: "Audit execution is blocked", message: `${failures.length} required service${failures.length === 1 ? "" : "s"} are red. Resolve ${failures.map(item => item.label).join(", ")} before relying on audit output.` },
    humanGate: "Green means the technical dependency answered its live check. It does not replace qualification, validation or qualified human approval of audit content.",
  };
}
