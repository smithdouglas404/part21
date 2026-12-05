// Traceability for every AI answer, and the human-in-the-loop check that follows it.
//
// 1. Grounding: before the model is called, the answer's material is gathered from the pinned
//    regulation text, the checked knowledge base and the audit's knowledge graph, typed by the
//    controlled ontology. The exact packet is hashed.
// 2. Check: after the model answers, every citation, record ID and number in the answer is
//    matched against that packet. Anything the packet does not support is flagged.
// 3. Trace: question, answer, model, packet hash, graph nodes and edges visited, ontology version
//    and the check result are written as an immutable record. Nothing is ever edited.
// 4. Verification: a person with a Part 21 technical role verifies, corrects or rejects the
//    answer. That decision is its own record; the AI output stays exactly as it was produced.
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { listDomainRecords, writeDomainRecordWithEvent } from "./domain-store";
import { listAuditGraphProjection } from "./graph-store";
import { getControlledConfiguration } from "./config-store";
import { can, denial, metadataOnly } from "../shared/part21-roles";

const sha = (value: unknown) => crypto.createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");

export type GraphGrounding = {
  available: boolean;
  reason?: string;
  ontology?: { configId: string; version: string | null; classes: string[] };
  ontologyVersion?: string | null;
  nodes: { id: string; type: string; label: string; status?: string; sourceRecordId: string; inOntology: boolean }[];
  edges: { id: string; from: string; relation: string; to: string }[];
  traversalProof?: { seedNodeIds: string[]; visitedNodeIds: string[]; traversedEdgeIds: string[]; projectionSource: string; asOf?: string | null };
};

const STOP = new Set(["about", "after", "before", "could", "should", "would", "there", "their", "which", "where", "these", "those", "audit", "what", "does", "this", "that", "with", "from", "have"]);

async function ontologyClasses() {
  try {
    const config = await getControlledConfiguration<any>("ontology", "part21-assurance-ontology");
    const payload = (config as any)?.payload ?? {};
    return { configId: "part21-assurance-ontology", version: String((config as any)?.version ?? payload.version ?? "") || null, classes: (payload.classes ?? []).map((c: any) => String(c.id)) as string[] };
  } catch {
    return { configId: "part21-assurance-ontology", version: null, classes: [] as string[] };
  }
}

/** Selects the part of the audit's knowledge graph that the question is about, plus one hop around it. */
export async function graphGrounding(auditId: string | undefined, question: string, citations: string[]): Promise<GraphGrounding> {
  if (!auditId) return { available: false, reason: "No audit open, so no audit graph was used.", nodes: [], edges: [] };
  const ontology = await ontologyClasses();
  let projection: any;
  try {
    projection = await listAuditGraphProjection(auditId);
  } catch (error) {
    return { available: false, reason: `Knowledge graph not available: ${(error as Error).message}`.slice(0, 300), ontology, nodes: [], edges: [] };
  }
  const nodes: any[] = projection?.nodes ?? [];
  const edges: any[] = projection?.edges ?? [];
  const q = question.toLowerCase();
  const sections = citations.map(c => c.replace(/^10 CFR /, "").replace(/\(.*$/, ""));
  const words = [...new Set(q.split(/[^a-z0-9.-]+/).filter(w => w.length >= 5 && !STOP.has(w)))];
  const ids = new Set((question.match(/\b[A-Z]{1,6}-[A-Z0-9-]{2,}\b/g) ?? []).map(s => s.toUpperCase()));
  const score = (n: any) => {
    const text = `${n.id} ${n.label ?? ""} ${n.subtitle ?? ""} ${n.sourceRecordId ?? ""}`.toLowerCase();
    let s = 0;
    if (ids.has(String(n.sourceRecordId ?? "").toUpperCase()) || [...ids].some(id => text.includes(id.toLowerCase()))) s += 10;
    for (const sec of sections) if (sec && text.includes(sec)) s += 5;
    for (const w of words) if (text.includes(w)) s += 1;
    return s;
  };
  const seeds = nodes.map(n => ({ n, s: score(n) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 12).map(x => x.n);
  const seedIds = new Set(seeds.map(n => n.id));
  const hop = edges.filter(e => seedIds.has(e.from) || seedIds.has(e.to)).slice(0, 60);
  const visited = new Set([...seedIds, ...hop.flatMap(e => [e.from, e.to])]);
  const chosen = nodes.filter(n => visited.has(n.id)).slice(0, 40);
  const chosenIds = new Set(chosen.map(n => n.id));
  const chosenEdges = hop.filter(e => chosenIds.has(e.from) && chosenIds.has(e.to));
  const classSet = new Set(ontology.classes);
  return {
    available: true,
    ontology,
    ontologyVersion: projection?.ontologyVersion ?? ontology.version,
    nodes: chosen.map(n => ({ id: String(n.id), type: String(n.type), label: String(n.label ?? ""), status: n.status ? String(n.status) : undefined, sourceRecordId: String(n.sourceRecordId ?? ""), inOntology: classSet.size === 0 ? true : classSet.has(String(n.type)) })),
    edges: chosenEdges.map(e => ({ id: String(e.id), from: String(e.from), relation: String(e.relation), to: String(e.to) })),
    traversalProof: { seedNodeIds: [...seedIds], visitedNodeIds: chosen.map(n => String(n.id)), traversedEdgeIds: chosenEdges.map(e => String(e.id)), projectionSource: String(projection?.traversalProof?.source ?? projection?.source ?? "mysql-database"), asOf: projection?.asOf ?? null },
  };
}

export type GroundingCheck = {
  status: "grounded" | "partially_grounded" | "ungrounded";
  citations: { cited: string; supported: boolean }[];
  recordIds: { id: string; supported: boolean }[];
  numbers: { value: string; supported: boolean }[];
  unsupported: string[];
  summary: string;
};

const CITE_RE = /\b(?:10\s*CFR\s*)?21\.\d+(?:\([a-z0-9]+\))*/gi;
const RECORD_RE = /\b(?:AUD|F|FND|FIND|EVD|EV|CASE|P21|DOC|OBS|CTL|SUP|CHG|NC|CAR|PO|CAL|RL)-[A-Za-z0-9-]{2,}\b/g;

function normCite(c: string) {
  return `10 CFR ${c.replace(/^10\s*CFR\s*/i, "").trim()}`;
}

/** Checks every citation, record ID and number in an AI answer against the material it was given. */
export function checkGrounding(answer: string, grounding: { citations: string[]; text: string }): GroundingCheck {
  const groundCites = grounding.citations.map(normCite);
  const cited = [...new Set((answer.match(CITE_RE) ?? []).map(normCite))];
  const citations = cited.map(c => ({ cited: c, supported: groundCites.some(g => g === c || g.startsWith(c) || c.startsWith(g)) }));
  const recordIds = [...new Set(answer.match(RECORD_RE) ?? [])].map(id => ({ id, supported: grounding.text.includes(id) }));
  const withoutCites = answer.replace(CITE_RE, " ").replace(RECORD_RE, " ");
  const numbers = [...new Set(withoutCites.match(/\b\d+(?:[.,]\d+)?\b/g) ?? [])]
    .filter(n => n.length > 0 && !/^[01]$/.test(n))
    .map(value => ({ value, supported: grounding.text.includes(value) }));
  const unsupported = [
    ...citations.filter(c => !c.supported).map(c => `citation ${c.cited}`),
    ...recordIds.filter(r => !r.supported).map(r => `record ${r.id}`),
    ...numbers.filter(n => !n.supported).map(n => `number ${n.value}`),
  ];
  const hard = citations.some(c => !c.supported) || recordIds.some(r => !r.supported);
  const status = hard ? "ungrounded" : unsupported.length ? "partially_grounded" : "grounded";
  const summary =
    status === "grounded"
      ? `Every citation (${citations.length}), record ID (${recordIds.length}) and number (${numbers.length}) in the answer matches the material it was given.`
      : status === "partially_grounded"
        ? `Citations and record IDs match. Check these numbers against the source: ${numbers.filter(n => !n.supported).map(n => n.value).join(", ")}.`
        : `The answer mentions things the material didn't contain: ${unsupported.join(", ")}. Treat it with caution until a person checks it.`;
  return { status, citations, recordIds, numbers, unsupported, summary };
}

export type AiTrace = {
  id: string;
  kind: "advisor_answer" | "agent_recommendation";
  auditId: string | null;
  askedBy: string;
  askedByActor: string;
  askedAt: string;
  question: string;
  answer: string;
  answerSha256: string;
  provider: string;
  model: string | null;
  grounding: { regulation: { citation: string; snapshotAsOf?: string }[]; knowledgeTopics: string[]; graph: GraphGrounding; packetSha256: string; packetChars: number };
  check: GroundingCheck;
  status: "awaiting_verification";
  humanReviewRequired: true;
  decisionBoundary: string;
};

const traceType = (auditId: string | null) => (auditId ? "ai_trace" : "ai_trace_general");
const verificationType = (auditId: string | null) => (auditId ? "ai_verification" : "ai_verification_general");

export async function recordAiTrace(input: Omit<AiTrace, "id" | "askedAt" | "answerSha256" | "status" | "humanReviewRequired" | "decisionBoundary" | "askedBy" | "askedByActor">, principal: AssurancePrincipal) {
  const id = `AIT-${crypto.randomUUID()}`;
  const trace: AiTrace = {
    ...input,
    id,
    askedBy: principal.id,
    askedByActor: principal.actor,
    askedAt: new Date().toISOString(),
    answerSha256: sha(input.answer),
    status: "awaiting_verification",
    humanReviewRequired: true,
    decisionBoundary: "AI guidance only. It is not a Part 21 determination, does not start or stop a clock, and is not relied on until a qualified person verifies it.",
  };
  const payload = input.auditId ? { ...trace } : { ...trace };
  await writeDomainRecordWithEvent(
    { recordType: traceType(input.auditId), recordId: id, auditId: input.auditId, payload: payload as unknown as Record<string, unknown> },
    { expectedRevision: 0, actor: principal.id, createOnly: true },
    { id: `EVT-${crypto.randomUUID()}`, type: "ai.answer_traced", actor: principal.actor, auditId: input.auditId, entityId: id, payload: { kind: input.kind, model: input.model, grounding: input.check.status, packetSha256: input.grounding.packetSha256, answerSha256: trace.answerSha256, graphNodes: input.grounding.graph.nodes.length } }
  );
  return trace;
}

export type AiVerification = {
  id: string;
  targetKind: "ai_trace" | "agent_run";
  targetId: string;
  auditId: string | null;
  decision: "verified" | "corrected" | "rejected";
  note: string;
  correction?: string;
  by: string;
  actor: string;
  roles: string[];
  at: string;
  targetSha256: string | null;
};

async function tracesFor(auditId: string | null) {
  return auditId ? listDomainRecords<AiTrace>("ai_trace", auditId) : listDomainRecords<AiTrace>("ai_trace_general");
}
async function verificationsFor(auditId: string | null) {
  return auditId ? listDomainRecords<AiVerification>("ai_verification", auditId) : listDomainRecords<AiVerification>("ai_verification_general");
}

/** Everything AI produced in this audit (or in general help) with its verification state. */
export async function listAiVerificationQueue(auditId: string | null, principal: AssurancePrincipal) {
  if (auditId) assertAuditPermission(principal, auditId, false);
  const [traces, verifications, runs] = await Promise.all([
    tracesFor(auditId),
    verificationsFor(auditId),
    auditId ? listDomainRecords<any>("agent_run", auditId).catch(() => []) : Promise.resolve([]),
  ]);
  // Shop floor and other non-reviewers see their own AI answers; a tenant admin sees metadata for all.
  const own = !can(principal.roleIds, "ai.verify") && !metadataOnly(principal.roleIds, principal.isAdmin) && !principal.isAdmin;
  const latest = (kind: string, id: string) => verifications.filter(v => v.targetKind === kind && v.targetId === id).sort((a, b) => b.at.localeCompare(a.at));
  const items = [
    ...traces
      .filter(t => !own || t.askedBy === principal.id)
      .map(t => ({ targetKind: "ai_trace" as const, id: t.id, kind: t.kind, at: t.askedAt, by: t.askedByActor, question: t.question, answer: t.answer, model: t.model, check: t.check, grounding: t.grounding, verifications: latest("ai_trace", t.id) })),
    ...(own ? [] : runs)
      .filter((r: any) => r?.traceId)
      .map((r: any) => ({ targetKind: "agent_run" as const, id: String(r.traceId), kind: "agent_recommendation", at: String(r.completedAt ?? r.startedAt ?? ""), by: String(r.actor ?? ""), question: `Skill ${r.skillId}${r.findingId ? ` on ${r.findingId}` : ""}`, answer: String(r.answer ?? r.narrative?.summary ?? r.recommendation ?? ""), model: r.model ?? null, check: null, grounding: { graph: { ontologyVersion: r.graph?.ontologyVersion ?? null, nodes: (r.graph?.nodes ?? []).length, edges: (r.graph?.edges ?? []).length }, sourceIds: r.sourceIds ?? [], humanGate: r.humanGate ?? null }, verifications: latest("agent_run", String(r.traceId)) })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const meta = metadataOnly(principal.roleIds, principal.isAdmin);
  return {
    auditId,
    metadataOnly: meta,
    items: items.map(item => ({ ...item, ...(meta ? { question: "", answer: "", grounding: null, verifications: item.verifications.map(v => ({ ...v, note: "", correction: undefined })) } : {}), state: item.verifications[0]?.decision ?? "awaiting_verification" })),
    awaiting: items.filter(i => !i.verifications.length).length,
    canVerify: can(principal.roleIds, "ai.verify"),
  };
}

/** A person verifies, corrects or rejects one AI output. The AI output itself is never changed. */
export async function verifyAiOutput(input: { auditId: string | null; targetKind: unknown; targetId: unknown; decision: unknown; note: unknown; correction?: unknown; viaAgent?: boolean }, principal: AssurancePrincipal) {
  if (input.viaAgent) throw new AssuranceAccessError("An agent can't verify AI output. A person does this.", 403);
  if (!can(principal.roleIds, "ai.verify")) throw new AssuranceAccessError(denial("ai.verify"), 403);
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("Verifying AI output needs a signed-in person. Agents and integrations connect with tokens and can't verify.", 403);
  const auditId = input.auditId || null;
  if (auditId) assertAuditPermission(principal, auditId, true);
  const targetKind = input.targetKind === "agent_run" ? "agent_run" : input.targetKind === "ai_trace" ? "ai_trace" : null;
  if (!targetKind) throw new AssuranceAccessError("Say what is being verified: ai_trace or agent_run.", 400);
  const decision = ["verified", "corrected", "rejected"].includes(String(input.decision)) ? (String(input.decision) as AiVerification["decision"]) : null;
  if (!decision) throw new AssuranceAccessError("Choose verified, corrected or rejected.", 400);
  const note = String(input.note ?? "").trim();
  if (note.length < 10) throw new AssuranceAccessError("Say what you checked (at least 10 characters).", 400);
  const correction = String(input.correction ?? "").trim();
  if (decision === "corrected" && correction.length < 10) throw new AssuranceAccessError("Write the corrected answer.", 400);
  const targetId = String(input.targetId ?? "");
  let targetSha: string | null = null;
  if (targetKind === "ai_trace") {
    const trace = (await tracesFor(auditId)).find(t => t.id === targetId);
    if (!trace) throw new AssuranceAccessError("AI answer not found here.", 404);
    if (trace.askedBy === principal.id) throw new AssuranceAccessError("Someone other than the person who asked verifies the answer.", 403);
    targetSha = trace.answerSha256;
  } else {
    if (!auditId) throw new AssuranceAccessError("Agent runs belong to an audit.", 400);
    const run = (await listDomainRecords<any>("agent_run", auditId)).find(r => String(r.traceId) === targetId);
    if (!run) throw new AssuranceAccessError("Agent run not found in this audit.", 404);
    if (run.actor === principal.actor || run.actor === principal.id) throw new AssuranceAccessError("Someone other than the person who ran the agent verifies it.", 403);
    targetSha = sha(run);
  }
  const id = `AIV-${crypto.randomUUID()}`;
  const verification: AiVerification = { id, targetKind, targetId, auditId, decision, note, correction: correction || undefined, by: principal.id, actor: principal.actor, roles: [...(principal.roleIds ?? [])], at: new Date().toISOString(), targetSha256: targetSha };
  await writeDomainRecordWithEvent(
    { recordType: verificationType(auditId), recordId: id, auditId, payload: verification as unknown as Record<string, unknown> },
    { expectedRevision: 0, actor: principal.id, createOnly: true },
    { id: `EVT-${crypto.randomUUID()}`, type: `ai.output_${decision}`, actor: principal.actor, auditId, entityId: id, payload: { targetKind, targetId, targetSha256: targetSha } }
  );
  return { ok: true, verification };
}

export { sha as sha256Of };


/** The recorded MCP and agent tool calls: tool, inputs, output fingerprint, timing, status and data versions. */
export async function listToolCalls(auditId: string | null, principal: AssurancePrincipal, limit = 100) {
  if (auditId) assertAuditPermission(principal, auditId, false);
  const meta = metadataOnly(principal.roleIds, principal.isAdmin);
  if (!meta && !principal.isAdmin && !can(principal.roleIds, "ai.verify")) throw new AssuranceAccessError("Tool-call records are for engineering, QA, the Responsible Officer and administrators.", 403);
  const { listAssuranceEvents } = await import("./event-store");
  const events = await listAssuranceEvents({ type: "mcp.tool_called", limit: Math.min(Math.max(limit, 1), 500) });
  return {
    calls: (events as any[])
      .filter(e => !e.auditId || e.auditId === auditId)
      .map(e => ({ id: e.id, at: e.occurredAt, actor: e.actor, auditId: e.auditId ?? null, ...(meta ? { tool: e.payload?.tool, status: e.payload?.status, durationMs: e.payload?.durationMs } : e.payload) })),
  };
}
