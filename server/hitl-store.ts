import crypto from "node:crypto";
import { getStoreDatabase } from "./domain-store";
import type { AssurancePrincipal } from "./access-control";

export type HitlStatus = "open" | "in_review" | "changes_requested" | "approved" | "closed";
export type HitlPriority = "critical" | "high" | "normal" | "low";

export type HitlItem = {
  itemId: string;
  auditId: string;
  sourceType: string;
  sourceId: string;
  title: string;
  question: string;
  context: Record<string, unknown>;
  status: HitlStatus;
  priority: HitlPriority;
  assignedTo: string | null;
  assignedRole: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionRationale: string | null;
  responses: Record<string, unknown>;
};

let ready = false;
async function db() { return getStoreDatabase(); }
export async function ensureHitlStore() {
  if (ready) return;
  const database = await db();
  await database.query(`CREATE TABLE IF NOT EXISTS part21_hitl_items (
    item_id VARCHAR(64) PRIMARY KEY,
    audit_id VARCHAR(180) NOT NULL,
    source_type VARCHAR(60) NOT NULL,
    source_id VARCHAR(180) NOT NULL,
    title VARCHAR(300) NOT NULL,
    question TEXT NOT NULL,
    context JSON NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'open',
    priority VARCHAR(20) NOT NULL DEFAULT 'normal',
    assigned_to VARCHAR(180) NULL,
    assigned_role VARCHAR(80) NULL,
    created_by VARCHAR(180) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    decided_by VARCHAR(180) NULL,
    decided_at DATETIME(3) NULL,
    decision_rationale TEXT NULL,
    responses JSON NOT NULL,
    INDEX idx_hitl_audit_status (audit_id, status),
    INDEX idx_hitl_assigned (audit_id, assigned_role, status)
  ) ENGINE=InnoDB`);
  await database.query(`CREATE TABLE IF NOT EXISTS part21_hitl_messages (
    message_id VARCHAR(64) PRIMARY KEY,
    item_id VARCHAR(64) NOT NULL,
    audit_id VARCHAR(180) NOT NULL,
    actor VARCHAR(180) NOT NULL,
    actor_role VARCHAR(80) NULL,
    body TEXT NOT NULL,
    attachments JSON NOT NULL,
    created_at DATETIME(3) NOT NULL,
    INDEX idx_hitl_messages_item (item_id, created_at)
  ) ENGINE=InnoDB`);
  ready = true;
}

function iso(value: unknown) { return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString(); }
function parse(value: unknown) { return typeof value === "string" ? JSON.parse(value) : value ?? {}; }

function mapItem(row: any): HitlItem {
  return {
    itemId: String(row.item_id), auditId: String(row.audit_id), sourceType: String(row.source_type), sourceId: String(row.source_id),
    title: String(row.title), question: String(row.question), context: parse(row.context) as Record<string, unknown>,
    status: String(row.status) as HitlStatus, priority: String(row.priority) as HitlPriority,
    assignedTo: row.assigned_to ?? null, assignedRole: row.assigned_role ?? null,
    createdBy: String(row.created_by), createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
    decidedBy: row.decided_by ?? null, decidedAt: row.decided_at ? iso(row.decided_at) : null,
    decisionRationale: row.decision_rationale ?? null, responses: parse(row.responses) as Record<string, unknown>,
  };
}

export async function createHitlItem(input: {
  auditId: string; sourceType: string; sourceId: string; title: string; question: string;
  context?: Record<string, unknown>; priority?: HitlPriority; assignedTo?: string | null; assignedRole?: string | null;
  createdBy: string; responses?: Record<string, unknown>;
}): Promise<HitlItem> {
  await ensureHitlStore();
  if (!input.auditId?.trim()) throw new Error("auditId is required for a HITL item.");
  if (!input.title?.trim() || !input.question?.trim()) throw new Error("A HITL item requires a title and question.");
  const itemId = `HITL-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = new Date().toISOString();
  const database = await db();
  await database.query(
    "INSERT INTO part21_hitl_items (item_id,audit_id,source_type,source_id,title,question,context,status,priority,assigned_to,assigned_role,created_by,created_at,updated_at,responses) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [itemId, input.auditId, input.sourceType, input.sourceId, input.title.slice(0, 300), input.question, JSON.stringify(input.context ?? {}),
      "open", input.priority ?? "normal", input.assignedTo ?? null, input.assignedRole ?? null, input.createdBy, now, now, JSON.stringify(input.responses ?? {})],
  );
  return (await getHitlItem(itemId, input.auditId))!;
}

export async function listHitlItems(auditId: string, filters: { status?: string; assignedRole?: string } = {}) {
  await ensureHitlStore();
  if (!auditId?.trim()) throw new Error("auditId is required to list HITL items.");
  const clauses = ["audit_id=?"]; const values: unknown[] = [auditId];
  if (filters.status && filters.status !== "all") { clauses.push("status=?"); values.push(filters.status); }
  if (filters.assignedRole) { clauses.push("(assigned_role=? OR assigned_role IS NULL)"); values.push(filters.assignedRole); }
  const [rows] = await (await db()).query(`SELECT * FROM part21_hitl_items WHERE ${clauses.join(" AND ")} ORDER BY FIELD(priority,'critical','high','normal','low'), created_at DESC`, values);
  return (rows as any[]).map(mapItem);
}

export async function getHitlItem(itemId: string, auditId: string) {
  await ensureHitlStore();
  const [rows] = await (await db()).query("SELECT * FROM part21_hitl_items WHERE item_id=? AND audit_id=?", [itemId, auditId]);
  const row = (rows as any[])[0];
  if (!row) return null;
  const [messages] = await (await db()).query("SELECT * FROM part21_hitl_messages WHERE item_id=? AND audit_id=? ORDER BY created_at", [itemId, auditId]);
  return { ...mapItem(row), messages: (messages as any[]).map(message => ({ messageId: String(message.message_id), actor: String(message.actor), actorRole: message.actor_role ?? null, body: String(message.body), attachments: parse(message.attachments), createdAt: iso(message.created_at) })) };
}

export async function addHitlMessage(input: { itemId: string; auditId: string; actor: string; actorRole?: string | null; body: string; attachments?: unknown[] }) {
  await ensureHitlStore();
  if (!input.body?.trim()) throw new Error("A message body is required.");
  const item = await getHitlItem(input.itemId, input.auditId);
  if (!item) throw new Error("HITL item not found in this audit.");
  const messageId = `HMSG-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = new Date().toISOString();
  await (await db()).query("INSERT INTO part21_hitl_messages (message_id,item_id,audit_id,actor,actor_role,body,attachments,created_at) VALUES (?,?,?,?,?,?,?,?)",
    [messageId, input.itemId, input.auditId, input.actor, input.actorRole ?? null, input.body, JSON.stringify(input.attachments ?? []), now]);
  await (await db()).query("UPDATE part21_hitl_items SET status=IF(status='open','in_review',status),updated_at=? WHERE item_id=? AND audit_id=?", [now, input.itemId, input.auditId]);
  return getHitlItem(input.itemId, input.auditId);
}

export async function assignHitlItem(input: { itemId: string; auditId: string; assignedTo?: string | null; assignedRole?: string | null; actor: string }) {
  await ensureHitlStore();
  const item = await getHitlItem(input.itemId, input.auditId);
  if (!item) throw new Error("HITL item not found in this audit.");
  const now = new Date().toISOString();
  await (await db()).query("UPDATE part21_hitl_items SET assigned_to=?,assigned_role=?,updated_at=? WHERE item_id=? AND audit_id=?",
    [input.assignedTo ?? null, input.assignedRole ?? null, now, input.itemId, input.auditId]);
  await addHitlMessage({ itemId: input.itemId, auditId: input.auditId, actor: input.actor, body: `Assigned to ${input.assignedTo ?? "role"} ${input.assignedRole ?? ""}.`.trim() });
  return getHitlItem(input.itemId, input.auditId);
}

export async function decideHitlItem(input: {
  itemId: string; auditId: string; decision: "approved" | "changes_requested" | "closed";
  rationale: string; responses?: Record<string, unknown>; actor: string; actorRole?: string | null;
}) {
  await ensureHitlStore();
  if (!input.rationale?.trim()) throw new Error("A written rationale is required for a HITL decision.");
  const item = await getHitlItem(input.itemId, input.auditId);
  if (!item) throw new Error("HITL item not found in this audit.");
  if (item.status === "closed") throw new Error("This HITL item is already closed.");
  const now = new Date().toISOString();
  await (await db()).query("UPDATE part21_hitl_items SET status=?,decided_by=?,decided_at=?,decision_rationale=?,responses=?,updated_at=? WHERE item_id=? AND audit_id=?",
    [input.decision, input.actor, now, input.rationale, JSON.stringify(input.responses ?? item.responses ?? {}), now, input.itemId, input.auditId]);
  await addHitlMessage({ itemId: input.itemId, auditId: input.auditId, actor: input.actor, actorRole: input.actorRole, body: `${input.decision.replaceAll("_", " ")}: ${input.rationale}` });
  return getHitlItem(input.itemId, input.auditId);
}

export async function hitlSummary(auditId: string) {
  await ensureHitlStore();
  const [rows] = await (await db()).query("SELECT status,COUNT(*) AS count FROM part21_hitl_items WHERE audit_id=? GROUP BY status", [auditId]);
  const counts: Record<string, number> = {};
  for (const row of rows as any[]) counts[String(row.status)] = Number(row.count);
  return { auditId, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

export async function hitlStoreHealth() {
  await ensureHitlStore();
  const [rows] = await (await db()).query("SELECT COUNT(*) AS count FROM part21_hitl_items");
  return { table: "part21_hitl_items", ready: true, items: Number((rows as any[])[0]?.count ?? 0) };
}

export function canDecideHitl(principal: AssurancePrincipal) {
  return principal.isAdmin || principal.access === "make_changes";
}
