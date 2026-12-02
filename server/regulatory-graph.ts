/**
 * Regulatory projection into the bitemporal property graph.
 *
 * Provisions become first-class Regulation nodes so a finding can be traversed to the text that
 * governs it, and so the graph can answer "which findings touch 21.21(a)(3)". Nothing is written
 * unless the active ontology admits the Regulation class and a finding-to-regulation relation;
 * an ontology that does not admit the link is a governance gap, not something to work around.
 */
import crypto from "node:crypto";
import { validateOntologyEdge, validateOntologyNode, type ControlledOntology } from "./ontology-store";
import type { RegulatoryProvision, RegulatorySnapshot } from "../shared/regulatory";
import type { CitationResolution } from "./citation-resolver";

type SqlRunner = { execute: (sql: string, values?: any[]) => Promise<any> };

export const REGULATION_NODE_PREFIX = "regulation:";
export const PROVISION_NODE_PREFIX = "provision:";
export const REGULATORY_RELATION_CANDIDATES = ["cites", "governedBy", "regulatedBy"] as const;
export const REQUIRED_REGULATORY_CLASSES = ["Regulation", "Provision", "Requirement", "Obligation"] as const;
export const REQUIRED_REGULATORY_RELATIONS = [
  "Finding->Provision:cites",
  "Provision->Regulation:partOf",
  "Requirement->Provision:derivedFrom",
  "Obligation->Provision:implements",
] as const;

export type RegulatoryGraphStatus = {
  ontologyConfigId: string;
  ontologyVersion: string;
  regulationClass: boolean;
  provisionClass: boolean;
  citationRelation: string | null;
  parentRelation: string | null;
  projectionMode: "regulation" | "provision" | "blocked";
  canProject: boolean;
  reason?: string;
};

export type RegulatoryProjectionReadiness = {
  requiredClasses: Array<{ id: string; presentInDraft: boolean; presentInActive: boolean }>;
  requiredRelations: Array<{ id: string; presentInDraft: boolean; presentInActive: boolean }>;
  canProject: boolean;
  projectionStatus: "active" | "blocked";
  reason: string | null;
  note: string;
  humanReviewRequired: boolean;
  humanReviewScope: "finding-disposition-and-notification" | "ontology-activation";
};

/**
 * Readiness is derived only from the approved, active ontology. A draft is shown for context but
 * never unlocks projection. When every required class and relation is active, the response says so
 * plainly instead of carrying a stale configuration-block message.
 */
export function regulatoryProjectionReadiness(input: {
  activeClasses: string[];
  activeRelations: string[];
  draftClasses: string[];
  draftRelations: string[];
}): RegulatoryProjectionReadiness {
  const requiredClasses = REQUIRED_REGULATORY_CLASSES.map(id => ({
    id,
    presentInDraft: input.draftClasses.includes(id),
    presentInActive: input.activeClasses.includes(id),
  }));
  const requiredRelations = REQUIRED_REGULATORY_RELATIONS.map(id => ({
    id,
    presentInDraft: input.draftRelations.includes(id),
    presentInActive: input.activeRelations.includes(id),
  }));
  const missingClasses = requiredClasses.filter(item => !item.presentInActive).map(item => item.id);
  const missingRelations = requiredRelations.filter(item => !item.presentInActive).map(item => item.id);
  const canProject = missingClasses.length === 0 && missingRelations.length === 0;
  return {
    requiredClasses,
    requiredRelations,
    canProject,
    projectionStatus: canProject ? "active" : "blocked",
    reason: canProject
      ? null
      : `The active ontology is missing ${[...missingClasses, ...missingRelations].join(", ")}. A qualified configuration reviewer must activate a revision that admits every required class and relation before paragraph-level projection can run.`,
    note: canProject
      ? "The active ontology admits Regulation, Provision, Requirement, Obligation and all four required relations. Paragraph-level projection is enabled. Each finding-to-provision link, disposition and notification remains subject to its audit human gate."
      : "The application does not write a regulatory graph against an ontology that does not admit the nodes and edges. A draft ontology is not an approval.",
    humanReviewRequired: true,
    humanReviewScope: canProject ? "finding-disposition-and-notification" : "ontology-activation",
  };
}

function provisionCitation(provision: RegulatoryProvision): string {
  const heading = String(provision.heading ?? "");
  const id = String((provision as any).provisionId ?? provision.id ?? "");
  const criterion = id.match(/:([IVX]+)$/)?.[1];
  if (String((provision as any).kind ?? "") === "criterion" && criterion) {
    return `10 CFR 50 Appendix B Criterion ${criterion}`;
  }
  const section = id.match(/(21\.\d+)(?::([a-z0-9]+))?/i);
  if (section) return `10 CFR ${section[1]}${section[2] ? `(${section[2]})` : ""}`;
  return heading.slice(0, 120) || id;
}

export function regulatoryGraphStatus(ontology: ControlledOntology): RegulatoryGraphStatus {
  const classes = (ontology.payload.classes ?? []).map(item => item.id.toLowerCase());
  const relations = ontology.payload.relations ?? [];
  const regulationRelation = relations.find(item =>
    item.from.toLowerCase() === "finding" &&
    item.to.toLowerCase() === "regulation" &&
    REGULATORY_RELATION_CANDIDATES.includes(item.id as any));
  const provisionRelation = relations.find(item =>
    item.from.toLowerCase() === "finding" &&
    item.to.toLowerCase() === "provision" &&
    REGULATORY_RELATION_CANDIDATES.includes(item.id as any));
  const parentRelation = relations.find(item =>
    item.from.toLowerCase() === "provision" &&
    item.to.toLowerCase() === "regulation" &&
    ["partOf", "inRegulation", "belongsTo"].includes(item.id));
  const regulationClass = classes.includes("regulation");
  const provisionClass = classes.includes("provision");
  const provisionMode = provisionClass && Boolean(provisionRelation) && Boolean(parentRelation);
  const citationRelation = provisionMode ? provisionRelation?.id ?? null : regulationRelation?.id ?? null;
  const canProject = provisionMode || (regulationClass && Boolean(regulationRelation));
  return {
    ontologyConfigId: ontology.configId,
    ontologyVersion: ontology.version,
    regulationClass,
    provisionClass,
    citationRelation,
    parentRelation: parentRelation?.id ?? null,
    projectionMode: provisionMode ? "provision" : canProject ? "regulation" : "blocked",
    canProject,
    reason: !regulationClass
      ? "The active ontology does not declare a Regulation class."
      : provisionClass && !provisionRelation
        ? "The active ontology declares Provision but no Finding→Provision citation relation."
        : provisionClass && !parentRelation
          ? "The active ontology declares Provision but no Provision→Regulation parent relation."
          : !provisionMode && !regulationRelation
            ? "The active ontology declares Regulation but no Finding→Regulation or Finding→Provision relation; a governed ontology revision is required before citations can be projected."
            : undefined,
  };
}

export function assertRegulatoryProjectionAllowed(ontology: ControlledOntology): RegulatoryGraphStatus {
  const status = regulatoryGraphStatus(ontology);
  if (!status.canProject) throw new Error(`Regulatory graph projection blocked: ${status.reason}`);
  return status;
}

export function regulationNodeId(snapshotId: string, provisionId: string) {
  return `${REGULATION_NODE_PREFIX}${snapshotId}:${provisionId}`;
}

export function provisionNodeId(snapshotId: string, provisionId: string) {
  return `${PROVISION_NODE_PREFIX}${snapshotId}:${provisionId}`;
}

/** Insert Regulation nodes for every provision in a snapshot. Idempotent. */
export async function projectRegulatoryProvisions(db: SqlRunner, snapshot: RegulatorySnapshot, ontology: ControlledOntology) {
  const status = assertRegulatoryProjectionAllowed(ontology);
  const upsertNode = async (node: { id: string; type: string; label: string; subtitle: string; payload: Record<string, unknown> }) => {
    validateOntologyNode(ontology, node as any);
    await db.execute(
      "INSERT INTO part21_graph_nodes (id,node_type,label,subtitle,status,payload,updated_at) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE node_type=VALUES(node_type),label=VALUES(label),subtitle=VALUES(subtitle),payload=VALUES(payload),updated_at=VALUES(updated_at)",
      [node.id, node.type, node.label, node.subtitle, "ingested", JSON.stringify(node.payload), new Date()],
    );
  };
  let written = 0;
  let edges = 0;
  const provisions = (snapshot.provisions ?? []) as any[];
  const byId = new Map(provisions.map(provision => [String(provision.provisionId ?? provision.id ?? ""), provision]));
  const rootProvision = (provisionId: string) => {
    let current = byId.get(provisionId);
    const seen = new Set<string>();
    while (current?.parentId && byId.has(String(current.parentId)) && !seen.has(String(current.parentId))) {
      seen.add(String(current.parentId));
      current = byId.get(String(current.parentId));
    }
    return current;
  };
  for (const provision of snapshot.provisions ?? []) {
    const provisionId = String((provision as any).provisionId ?? provision.id ?? "");
    if (!provisionId) continue;
    const citation = provisionCitation(provision);
    const text = String(provision.text ?? "");
    const commonPayload = {
      sourceRecordId: provisionId,
      citation,
      heading: String(provision.heading ?? ""),
      kind: String((provision as any).kind ?? ""),
      snapshotId: snapshot.id,
      sourceId: snapshot.sourceId,
      sourceAsOf: snapshot.sourceAsOf,
      legalStatus: snapshot.legalStatus,
      textSha256: crypto.createHash("sha256").update(text).digest("hex"),
      validFrom: `${snapshot.sourceAsOf}T00:00:00.000Z`,
      text: text.length > 2000 ? `${text.slice(0, 2000)}…` : text,
    };
    if (status.projectionMode === "regulation" || !(provision as any).parentId) {
      await upsertNode({
        id: regulationNodeId(snapshot.id, provisionId),
        type: "Regulation",
        label: citation,
        subtitle: snapshot.sourceAsOf,
        payload: { ...commonPayload, sourceRecordType: "regulation" },
      });
      written += 1;
      continue;
    }
    const root = rootProvision(provisionId) ?? provision;
    const rootId = String(root.provisionId ?? root.id ?? provisionId);
    const rootCitation = provisionCitation(root);
    await upsertNode({
      id: regulationNodeId(snapshot.id, rootId),
      type: "Regulation",
      label: rootCitation,
      subtitle: snapshot.sourceAsOf,
      payload: {
        ...commonPayload,
        sourceRecordType: "regulation",
        sourceRecordId: rootId,
        citation: rootCitation,
        heading: String(root.heading ?? ""),
        kind: String(root.kind ?? ""),
      },
    });
    await upsertNode({
      id: provisionNodeId(snapshot.id, provisionId),
      type: "Provision",
      label: citation,
      subtitle: snapshot.sourceAsOf,
      payload: { ...commonPayload, sourceRecordType: "provision", provisionId, parentProvisionId: String((provision as any).parentId ?? "") },
    });
    const edge = {
      id: `${status.parentRelation}:${provisionNodeId(snapshot.id, provisionId)}:${regulationNodeId(snapshot.id, rootId)}`,
      from: provisionNodeId(snapshot.id, provisionId),
      to: regulationNodeId(snapshot.id, rootId),
      relation: status.parentRelation as string,
    };
    const endpoints = new Map<string, any>([
      [edge.from, { id: edge.from, type: "Provision", payload: {} }],
      [edge.to, { id: edge.to, type: "Regulation", payload: {} }],
    ]);
    validateOntologyEdge(ontology, edge as any, endpoints);
    await db.execute(
      "INSERT INTO part21_graph_edges (id,from_id,to_id,relation,label,payload,updated_at) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE from_id=VALUES(from_id),to_id=VALUES(to_id),relation=VALUES(relation),payload=VALUES(payload),updated_at=VALUES(updated_at)",
      [edge.id, edge.from, edge.to, edge.relation, citation, JSON.stringify({ sourceRecordType: "provision", provisionId, snapshotId: snapshot.id, sourceAsOf: snapshot.sourceAsOf }), new Date()],
    );
    edges += 1;
    written += 1;
  }
  return { snapshotId: snapshot.id, sourceId: snapshot.sourceId, nodesWritten: written, edgesWritten: edges, projectionMode: status.projectionMode, relation: status.citationRelation, parentRelation: status.parentRelation };
}

/** Link a finding to the provisions its citations resolve to. Idempotent per finding+provision. */
export async function linkFindingCitations(
  db: SqlRunner,
  input: { auditId: string; findingId: string; resolutions: CitationResolution[]; ontology: ControlledOntology; recordedBy: string; validFrom?: string },
) {
  const status = assertRegulatoryProjectionAllowed(input.ontology);
  const validFrom = input.validFrom ?? new Date().toISOString();
  let edges = 0;
  const skipped: string[] = [];
  for (const resolution of input.resolutions) {
    if (resolution.status !== "resolved" || !resolution.provisionId || !resolution.snapshotId) {
      skipped.push(`${resolution.reference} (${resolution.status})`);
      continue;
    }
    const provisionMode = status.projectionMode === "provision";
    const targetId = provisionMode ? provisionNodeId(resolution.snapshotId, resolution.provisionId) : regulationNodeId(resolution.snapshotId, resolution.provisionId);
    const targetType = provisionMode ? "Provision" : "Regulation";
    const edge = {
      id: `${status.citationRelation}:${input.findingId}:${resolution.provisionId}`,
      from: input.findingId,
      to: targetId,
      relation: status.citationRelation as string,
    };
    // An edge is only meaningful when both endpoints exist in the graph. The finding must be a
    // real projected node; the regulation node is created by the provision projection.
    const [findingRows] = await db.execute("SELECT node_type FROM part21_graph_nodes WHERE id=? LIMIT 1", [input.findingId]);
    const findingType = (findingRows as any[])[0]?.node_type;
    if (!findingType) { skipped.push(`${resolution.reference} (finding ${input.findingId} is not projected in the graph)`); continue; }
    const endpoints = new Map<string, any>([
      [input.findingId, { id: input.findingId, type: String(findingType), payload: {} }],
      [edge.to, { id: edge.to, type: targetType, payload: {} }],
    ]);
    validateOntologyEdge(input.ontology, edge as any, endpoints);
    const payload = {
      sourceAuditId: input.auditId,
      sourceRecordType: "finding",
      sourceRecordId: input.findingId,
      citation: resolution.reference,
      provisionId: resolution.provisionId,
      snapshotId: resolution.snapshotId,
      sourceAsOf: resolution.sourceAsOf,
      validFrom,
      recordedBy: input.recordedBy,
    };
    await db.execute(
      "INSERT INTO part21_graph_edges (id,from_id,to_id,relation,label,payload,updated_at) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE from_id=VALUES(from_id),to_id=VALUES(to_id),relation=VALUES(relation),payload=VALUES(payload),updated_at=VALUES(updated_at)",
      [edge.id, edge.from, edge.to, edge.relation, resolution.reference, JSON.stringify(payload), new Date()],
    );
    edges += 1;
  }
  return { findingId: input.findingId, edgesWritten: edges, skipped };
}

/** Which findings cite a provision, by citation string or provision id. */
export async function findingsCiting(db: SqlRunner, input: { citation: string; auditId?: string }) {
  const [rows] = await db.execute(
    `SELECT e.from_id AS findingId, e.payload AS edgePayload, n.id AS regulationId, n.node_type AS nodeType, n.label AS citation, n.payload AS regulationPayload
       FROM part21_graph_edges e JOIN part21_graph_nodes n ON n.id = e.to_id
      WHERE n.node_type IN ('Regulation','Provision') AND (n.label = ? OR n.id LIKE ?)`,
    [input.citation, `%${input.citation}%`],
  );
  const findings = (rows as any[])
    .map(row => {
      const edge = typeof row.edgePayload === "string" ? JSON.parse(row.edgePayload) : row.edgePayload;
      return { findingId: row.findingId, auditId: edge?.sourceAuditId ?? null, citation: row.citation, regulationId: row.regulationId, nodeType: row.nodeType };
    })
    .filter(row => !input.auditId || row.auditId === input.auditId);
  return { citation: input.citation, count: findings.length, findings };
}
