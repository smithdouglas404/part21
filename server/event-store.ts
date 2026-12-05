import "./mysql-datetime-compat";
import crypto from "node:crypto";
import { createPool, type Pool } from "mysql2/promise";

export type AssuranceEvent = {
  id: string;
  type: string;
  occurredAt: string;
  actor: string;
  auditId?: string;
  entityId?: string;
  payload: Record<string, unknown>;
};

let pool: Pool | null = null;
let initialized = false;

function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required; filesystem event fallback is disabled.");
  if (!pool) pool = createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5 });
  return pool;
}

async function ensureStore() {
  const db = getPool();
  if (!initialized) {
    await db.query(`CREATE TABLE IF NOT EXISTS part21_assurance_events (id VARCHAR(180) PRIMARY KEY, event_type VARCHAR(160) NOT NULL, occurred_at DATETIME(3) NOT NULL, actor VARCHAR(255) NOT NULL, audit_id VARCHAR(180) NULL, entity_id VARCHAR(180) NULL, payload JSON NOT NULL, INDEX idx_events_type (event_type), INDEX idx_events_audit (audit_id), INDEX idx_events_entity (entity_id), INDEX idx_events_time (occurred_at))`);
    initialized = true;
  }
}

function parsePayload(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") return (value ?? {}) as Record<string, unknown>;
  try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; }
}

export async function appendAssuranceEvent(event: Omit<AssuranceEvent, "id" | "occurredAt"> & Partial<Pick<AssuranceEvent, "id" | "occurredAt">>) {
  await ensureStore();
  const persisted: AssuranceEvent = { id: event.id || `EVT-${crypto.randomUUID()}`, occurredAt: event.occurredAt || new Date().toISOString(), ...event };
  await getPool().query(`INSERT INTO part21_assurance_events (id, event_type, occurred_at, actor, audit_id, entity_id, payload) VALUES (?, ?, ?, ?, ?, ?, ?)`, [persisted.id, persisted.type, persisted.occurredAt, persisted.actor, persisted.auditId ?? null, persisted.entityId ?? null, JSON.stringify(persisted.payload)]);
  return persisted;
}

export const MAX_EVENT_PAGE_SIZE = 500;
export const DEFAULT_EVENT_PAGE_SIZE = 500;
export const MAX_EVENT_OFFSET = 100_000;

/**
 * Event timelines are operational collections, not export files. A caller may
 * request a page, but it may never ask the database for an unbounded result.
 * Invalid or missing values fall back to the bounded default rather than
 * producing NaN or a negative LIMIT.
 */
export function eventPageWindow(limitValue: unknown, offsetValue: unknown) {
  const parsedLimit = Number(limitValue);
  const parsedOffset = Number(offsetValue);
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
    ? Math.min(Math.trunc(parsedLimit), MAX_EVENT_PAGE_SIZE)
    : DEFAULT_EVENT_PAGE_SIZE;
  const offset = Number.isFinite(parsedOffset) && parsedOffset > 0
    ? Math.min(Math.trunc(parsedOffset), MAX_EVENT_OFFSET)
    : 0;
  return { limit, offset };
}

export async function listAssuranceEvents(filters: {
  type?: string;
  entityId?: string;
  auditId?: string;
  auditIds?: readonly string[];
  limit?: number;
  offset?: number;
} = {}) {
  await ensureStore();
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters.type) { clauses.push("event_type=?"); params.push(filters.type); }
  if (filters.entityId) { clauses.push("entity_id=?"); params.push(filters.entityId); }
  if (filters.auditId) { clauses.push("audit_id=?"); params.push(filters.auditId); }
  else if (filters.auditIds) {
    // A non-administrator's global timeline is the union of the audits they may read.
    // Push that scope into SQL; filtering after an unbounded SELECT would still read
    // every tenant's events into process memory.
    if (!filters.auditIds.length) return [];
    clauses.push(`audit_id IN (${filters.auditIds.map(() => "?").join(",")})`);
    params.push(...filters.auditIds);
  }
  const { limit, offset } = eventPageWindow(filters.limit, filters.offset);
  const [rows] = await getPool().query<any[]>(
    `SELECT id, event_type AS type, occurred_at AS occurredAt, actor, audit_id AS auditId, entity_id AS entityId, payload
       FROM part21_assurance_events
       ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
      ORDER BY occurred_at DESC, id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  // The API has always returned a chronological timeline. Read the newest page,
  // then present that page oldest-to-newest without ever loading the full table.
  return rows.reverse().map((row) => ({ ...row, payload: parsePayload(row.payload) }) as AssuranceEvent);
}

export async function getEventStoreStatus() {
  await ensureStore();
  const [rows] = await getPool().query<any[]>("SELECT COUNT(*) AS count FROM part21_assurance_events");
  return { provider: "mysql append-only event table", durable: true, table: "part21_assurance_events", eventCount: Number(rows[0]?.count ?? 0), productionTarget: "Client-qualified immutable event store with retention controls" };
}
