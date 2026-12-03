import crypto from "node:crypto";
import { getStoreDatabase } from "./domain-store";
import { AssuranceAccessError } from "./access-control";

/**
 * The paid-model boundary is a shared resource. Quotas are persisted per authenticated
 * principal so a restart or a second application instance cannot reset them. The limits are
 * environment-configurable and deliberately fail closed if the database cannot enforce them.
 */
const dailyLimit = () => Math.max(1, Number(process.env.PART21_AI_DAILY_LIMIT ?? 20) || 20);
const minuteLimit = () => Math.max(1, Number(process.env.PART21_AI_MINUTE_LIMIT ?? 3) || 3);

let schemaPromise: Promise<void> | null = null;
async function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = getStoreDatabase();
      await db.query(`CREATE TABLE IF NOT EXISTS part21_ai_usage (
        principal_id VARCHAR(191) NOT NULL,
        window_kind VARCHAR(16) NOT NULL,
        window_key VARCHAR(40) NOT NULL,
        used INT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (principal_id, window_kind, window_key)
      ) ENGINE=InnoDB`);
      await db.query(`CREATE TABLE IF NOT EXISTS part21_ai_answer_cache (
        cache_key CHAR(64) NOT NULL,
        principal_id VARCHAR(191) NOT NULL,
        audit_id VARCHAR(180) NOT NULL,
        finding_id VARCHAR(180) NULL,
        payload JSON NOT NULL,
        created_at DATETIME(3) NOT NULL,
        expires_at DATETIME(3) NOT NULL,
        PRIMARY KEY (cache_key),
        INDEX idx_ai_cache_expiry (expires_at)
      ) ENGINE=InnoDB`);
    })().catch((error) => { schemaPromise = null; throw error; });
  }
  return schemaPromise;
}

function utcDay(now: Date) { return now.toISOString().slice(0, 10); }
function utcMinute(now: Date) { return now.toISOString().slice(0, 16); }

export async function consumeAiQuota(principalId: string, operation = "ai") {
  if (!principalId || !principalId.trim()) throw new AssuranceAccessError("An authenticated principal is required for paid AI operations.", 401);
  await ensureSchema();
  const db = getStoreDatabase();
  const connection = await db.getConnection();
  const now = new Date();
  const windows = [
    { kind: "day", key: utcDay(now), limit: dailyLimit() },
    { kind: "minute", key: utcMinute(now), limit: minuteLimit() },
  ];
  try {
    await connection.beginTransaction();
    const used: Record<string, number> = {};
    for (const window of windows) {
      await connection.query(
        `INSERT INTO part21_ai_usage (principal_id, window_kind, window_key, used)
         VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE used = used + 1`,
        [principalId, window.kind, window.key],
      );
      const [rows] = await connection.query(
        `SELECT used FROM part21_ai_usage WHERE principal_id=? AND window_kind=? AND window_key=? FOR UPDATE`,
        [principalId, window.kind, window.key],
      );
      used[window.kind] = Number(rows?.[0]?.used ?? 0);
      if (used[window.kind] > window.limit) {
        throw new AssuranceAccessError(
          `The ${window.kind === "day" ? "daily" : "per-minute"} AI quota is exhausted for this account (${window.limit}). Wait for the window to reset or ask an administrator to raise the configured limit.`,
          429,
        );
      }
    }
    await connection.commit();
    return { ok: true, operation, daily: { limit: dailyLimit(), used: used.day, remaining: Math.max(0, dailyLimit() - used.day) }, minute: { limit: minuteLimit(), used: used.minute, remaining: Math.max(0, minuteLimit() - used.minute) } };
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

export function aiAnswerCacheKey(principalId: string, auditId: string, findingId: string | null | undefined, question: string) {
  // Bump this namespace whenever the grounded packet changes in a way that could leave
  // sensitive data in an older cached answer. Version 2 introduces principal-scoped
  // precedent traversal; version 1 payloads must never be replayed.
  const cacheVersion = "grounded-packet-v2-precedent-scope";
  return crypto.createHash("sha256").update(JSON.stringify({ cacheVersion, principalId, auditId, findingId: findingId ?? null, question })).digest("hex");
}

export async function readAiAnswerCache(cacheKey: string) {
  await ensureSchema();
  const db = getStoreDatabase();
  const [rows] = await db.query(`SELECT payload FROM part21_ai_answer_cache WHERE cache_key=? AND expires_at > UTC_TIMESTAMP(3) LIMIT 1`, [cacheKey]);
  if (!rows?.[0]) return null;
  const payload = rows[0].payload;
  return typeof payload === "string" ? JSON.parse(payload) : payload;
}

export async function writeAiAnswerCache(input: { cacheKey: string; principalId: string; auditId: string; findingId?: string | null; payload: Record<string, unknown> }) {
  await ensureSchema();
  const db = getStoreDatabase();
  await db.query(
    `INSERT INTO part21_ai_answer_cache (cache_key, principal_id, audit_id, finding_id, payload, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 1 HOUR))
     ON DUPLICATE KEY UPDATE payload=VALUES(payload), created_at=VALUES(created_at), expires_at=VALUES(expires_at)`,
    [input.cacheKey, input.principalId, input.auditId, input.findingId ?? null, JSON.stringify(input.payload)],
  );
}
