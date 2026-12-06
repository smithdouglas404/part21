/**
 * Platform decisions: changes to shared, governed configuration (for example a new ontology revision)
 * that a platform administrator approves in the HITL inbox.
 *
 * The proposal is stored as an immutable draft revision with its fingerprint, and a HITL item (scope
 * "PLATFORM") asks the question. Approving the item, with a written rationale, makes the draft the
 * active revision, retires the previous one and records who approved it, when and why. Nothing is
 * activated without that decision.
 */
import { createHitlItem, decideHitlItem, getHitlItem, listHitlItems } from "./hitl-store";
import { ensureConfigurationStore, getControlledConfiguration, listControlledConfigurations, upsertControlledConfiguration } from "./config-store";
import { configurationDigest } from "./config-governance";
import { getStoreDatabase } from "./domain-store";
import { appendAssuranceEvent } from "./event-store";

export const PLATFORM_SCOPE = "PLATFORM";
const ONTOLOGY_ID = () => process.env.PART21_ONTOLOGY_CONFIG_ID ?? "part21-assurance-ontology";

/** Stores the bundled ontology update as a draft and opens its approval in the HITL inbox (once). */
export async function proposeOntologyUpdate(actor: string) {
  const { mergeOntology, loadOntologyAdditions } = await import("./ontology-rdf");
  const { validateOntologyDefinition } = await import("./ontology-store");
  const configId = ONTOLOGY_ID();
  const additions = loadOntologyAdditions();
  const versions = (await listControlledConfigurations("ontology" as any)).filter((r: any) => r.configId === configId);
  const existing = versions.find((r: any) => r.version === additions.version);
  if (existing?.status === "active") return { status: "already active", version: additions.version };
  if (!existing) {
    const active = await getControlledConfiguration<any>("ontology", configId);
    const merged = mergeOntology(active.payload, additions);
    validateOntologyDefinition(merged);
    await upsertControlledConfiguration({ kind: "ontology", configId, version: additions.version, payload: merged, sourceSha256: configurationDigest(merged), status: "draft" } as any);
  }
  const draft = await getControlledConfiguration<any>("ontology", configId, additions.version);
  const open = (await listHitlItems(PLATFORM_SCOPE)).find(i => i.sourceType === "configuration_activation" && i.sourceId === `ontology/${configId}/${additions.version}` && i.status !== "closed" && i.status !== "approved");
  if (open) return { status: "awaiting approval", version: additions.version, itemId: open.itemId };
  const current = versions.find((r: any) => r.status === "active");
  const activePayload = current ? (await getControlledConfiguration<any>("ontology", configId)).payload : { classes: [], relations: [] };
  const had = { c: new Set(activePayload.classes.map((c: any) => c.id)), r: new Set(activePayload.relations.map((r: any) => r.id)) };
  const added = { classes: draft.payload.classes.map((c: any) => c.id).filter((id: string) => !had.c.has(id)), relations: draft.payload.relations.map((r: any) => r.id).filter((id: string) => !had.r.has(id)) };
  const item = await createHitlItem({
    auditId: PLATFORM_SCOPE, sourceType: "configuration_activation", sourceId: `ontology/${configId}/${additions.version}`,
    title: `Approve ontology ${additions.version} (${draft.payload.classes.length} classes, ${draft.payload.relations.length} relationships)`,
    question: `Make ontology ${additions.version} the version in force, replacing ${current?.version ?? "the current version"}? ${additions.summary}`,
    context: { kind: "ontology", configId, version: additions.version, sha256: draft.sourceSha256, replaces: current?.version ?? null, classes: draft.payload.classes.length, relations: draft.payload.relations.length, added },
    priority: "high", assignedRole: "administrator", createdBy: actor,
  });
  return { status: "awaiting approval", version: additions.version, itemId: item.itemId };
}

export async function listPlatformDecisions() {
  return (await listHitlItems(PLATFORM_SCOPE)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The administrator's decision. Approval activates the exact draft that was proposed (checked by fingerprint). */
export async function decidePlatformDecision(itemId: string, input: { decision: unknown; rationale: unknown }, actor: string) {
  const item = await getHitlItem(itemId, PLATFORM_SCOPE);
  if (!item) throw Object.assign(new Error("That decision wasn't found."), { status: 404 });
  if (item.status === "approved" || item.status === "closed") throw Object.assign(new Error("This decision has already been made."), { status: 409 });
  const decision = String(input.decision ?? "");
  if (!["approved", "changes_requested", "closed"].includes(decision)) throw Object.assign(new Error("Choose approve, request changes or reject."), { status: 400 });
  const rationale = String(input.rationale ?? "").trim();
  if (rationale.length < 5) throw Object.assign(new Error("Write the reason for your decision (a few words); it's kept with the approval."), { status: 400 });
  let activation: Record<string, unknown> | null = null;
  if (decision === "approved" && item.sourceType === "configuration_activation") {
    const ctx = item.context as any;
    await ensureConfigurationStore();
    const draft = await getControlledConfiguration<any>(ctx.kind, ctx.configId, ctx.version);
    if (draft.sourceSha256 !== ctx.sha256 || configurationDigest(draft.payload) !== draft.sourceSha256) throw Object.assign(new Error("The proposed revision changed since it was proposed. Nothing was activated; propose it again."), { status: 409 });
    const db = getStoreDatabase();
    const conn = await (db as any).getConnection();
    try {
      await conn.beginTransaction();
      const [prev] = await conn.query("SELECT version FROM part21_controlled_configuration WHERE kind=? AND config_id=? AND status='active' FOR UPDATE", [ctx.kind, ctx.configId]);
      await conn.query("UPDATE part21_controlled_configuration SET status='retired' WHERE kind=? AND config_id=? AND status='active'", [ctx.kind, ctx.configId]);
      await conn.query("UPDATE part21_controlled_configuration SET status='active', approved_by=?, approved_at=UTC_TIMESTAMP() WHERE kind=? AND config_id=? AND version=? AND status='draft'", [`${actor} (HITL ${item.itemId})`.slice(0, 180), ctx.kind, ctx.configId, ctx.version]);
      await conn.commit();
      activation = { activated: `${ctx.kind}/${ctx.configId}/${ctx.version}`, retired: (prev as any[]).map(r => r.version) };
    } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
    await appendAssuranceEvent({ type: "configuration_activated", actor, entityId: `${ctx.kind}/${ctx.configId}/${ctx.version}`, payload: { hitlItemId: item.itemId, rationale, sha256: ctx.sha256, ...activation } });
  }
  const decided = await decideHitlItem({ itemId, auditId: PLATFORM_SCOPE, decision: decision as any, rationale, actor, actorRole: "administrator" });
  let graph: unknown = null;
  if (activation && (item.context as any).kind === "ontology") graph = await backfillCaseGraph(actor);
  return { item: decided, activation, graph };
}

/** After a new ontology is in force, every audit's cases are written into the knowledge graph. */
export async function backfillCaseGraph(actor: string) {
  const { projectCasesToGraph } = await import("./graph-projection");
  // The regulation (Part 21 and Appendix B) goes in first so case deadlines link to the real paragraphs.
  const [first] = await (getStoreDatabase() as any).query("SELECT record_id FROM part21_domain_records WHERE record_type='audit' ORDER BY record_id LIMIT 1");
  const { activateRegulatoryGraphForAudit } = await import("./regulatory-activation");
  const regulation = first[0] ? await activateRegulatoryGraphForAudit(String(first[0].record_id), { force: true }) : null;
  const [rows] = await (getStoreDatabase() as any).query("SELECT DISTINCT audit_id FROM part21_domain_records WHERE record_type='part21_case' AND audit_id IS NOT NULL");
  const results: unknown[] = [];
  for (const r of rows) results.push(await projectCasesToGraph(String(r.audit_id), actor));
  // Deadlines first linked to a stand-in provision (before the regulation was in the graph) now point at the real paragraph.
  const db = getStoreDatabase() as any;
  await db.query("DELETE e FROM part21_graph_edges e JOIN part21_graph_nodes s ON s.id=e.to_id WHERE e.relation='deadlineCites' AND s.id LIKE 'provision-%' AND EXISTS (SELECT 1 FROM (SELECT label FROM part21_graph_nodes WHERE node_type='Provision' AND id LIKE 'provision:%') r WHERE r.label=s.label)");
  await db.query("DELETE n FROM part21_graph_nodes n WHERE n.id LIKE 'provision-%' AND n.node_type='Provision' AND NOT EXISTS (SELECT 1 FROM (SELECT to_id FROM part21_graph_edges) e WHERE e.to_id=n.id) AND NOT EXISTS (SELECT 1 FROM (SELECT from_id FROM part21_graph_edges) f WHERE f.from_id=n.id)");
  return { regulation, audits: rows.length, results };
}
