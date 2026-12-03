import { createHash } from "node:crypto";
import { query } from "./db-pool";

/**
 * Durable Part 21 clock worker.
 *
 * The worker is deliberately small and database-backed. It does not invent a
 * deadline: it scans the latest immutable revision in part21_deadlines and
 * writes an idempotent reminder or overdue notice. The notice table is the
 * durable evidence that the clock actually fired, and the heartbeat table is
 * the durable evidence that a worker was alive.
 *
 * The heartbeat table is created only by the explicit operator migration
 * (scripts/migrate-clock-worker.ts), never by this worker or by an API request.
 */

export const CLOCK_WORKER_ID = process.env.PART21_CLOCK_WORKER_ID || `part21-clock-${process.pid}`;
const REMINDER_LEAD_MS = Number(process.env.PART21_CLOCK_REMINDER_LEAD_MS || 7 * 24 * 60 * 60 * 1000);
const DEFAULT_INTERVAL_MS = Number(process.env.PART21_CLOCK_INTERVAL_MS || 60_000);

type DeadlineRow = {
  audit_id: string;
  case_id: string;
  branch: string;
  version: number;
  due_at: string;
  deadline: string | Record<string, unknown>;
};

type NoticeResult = {
  auditId: string;
  caseId: string;
  branch: string;
  dueAt: string;
  kind: "reminder" | "overdue";
  created: boolean;
  noticeKey: string;
};

let timer: NodeJS.Timeout | null = null;
let running = false;

function json<T>(value: string | T): T {
  return typeof value === "string" ? JSON.parse(value) as T : value;
}

function noticeKey(input: unknown[]) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

async function recordHeartbeat(input: {
  ok: boolean;
  noticesCreated: number;
  scanned: number;
  error?: string;
}) {
  await query(
    `INSERT INTO part21_clock_worker_heartbeats
       (worker_id,last_run_at,last_success_at,runs,notices_created,last_error,last_scanned)
     VALUES (?,UTC_TIMESTAMP(3),IF(?,UTC_TIMESTAMP(3),NULL),1,?,?,?)
     ON DUPLICATE KEY UPDATE
       last_run_at=UTC_TIMESTAMP(3),
       last_success_at=IF(?,UTC_TIMESTAMP(3),last_success_at),
       runs=runs+1,
       notices_created=notices_created+VALUES(notices_created),
       last_error=?,
       last_scanned=VALUES(last_scanned)`,
    [CLOCK_WORKER_ID, input.ok ? 1 : 0, input.noticesCreated, input.error ?? null, input.scanned, input.ok ? 1 : 0, input.error ?? null],
  );
}

export async function runClockWorkerOnce(trigger: "scheduled" | "manual" | "startup" = "scheduled") {
  if (running) return { ok: false, skipped: true, reason: "A clock-worker pass is already running.", workerId: CLOCK_WORKER_ID };
  running = true;
  const observedAt = new Date().toISOString();
  const now = Date.now();
  const notices: NoticeResult[] = [];
  try {
    const [rows] = await query<DeadlineRow>(
      `SELECT d.audit_id,d.case_id,d.branch,d.version,d.due_at,d.deadline
         FROM part21_deadlines d
         JOIN (SELECT audit_id,case_id,branch,MAX(version) AS max_version
                 FROM part21_deadlines GROUP BY audit_id,case_id,branch) latest
           ON latest.audit_id=d.audit_id AND latest.case_id=d.case_id
          AND latest.branch=d.branch AND latest.max_version=d.version
        ORDER BY d.due_at ASC`,
    );
    for (const row of rows) {
      const deadline = json<Record<string, any>>(row.deadline);
      if (deadline.status && deadline.status !== "pending") continue;
      const dueMs = Date.parse(String(row.due_at));
      if (!Number.isFinite(dueMs)) continue;
      const kind: "reminder" | "overdue" | null = dueMs < now ? "overdue" : dueMs - now <= REMINDER_LEAD_MS ? "reminder" : null;
      if (!kind) continue;
      const leadMilliseconds = kind === "reminder" ? Math.max(0, dueMs - now) : undefined;
      const key = noticeKey([row.audit_id, row.case_id, row.branch, row.due_at, kind, leadMilliseconds ?? null]);
      const payload = {
        caseId: row.case_id,
        auditId: row.audit_id,
        branch: row.branch,
        dueAt: row.due_at,
        kind,
        ...(leadMilliseconds === undefined ? {} : { leadMilliseconds }),
        observedAt,
        version: Number(row.version),
        policyId: String(deadline.policyId ?? "unknown-policy"),
        policyVersion: String(deadline.policyVersion ?? "unknown-version"),
        trigger,
        workerId: CLOCK_WORKER_ID,
      };
      const [result]: any = await query<any>(
        `INSERT IGNORE INTO part21_deadline_notices
           (notice_key,audit_id,case_id,branch,due_at,observed_at,payload)
         VALUES (?,?,?,?,?,?,?)`,
        [key, row.audit_id, row.case_id, row.branch, row.due_at, observedAt, JSON.stringify(payload)],
      );
      notices.push({ auditId: row.audit_id, caseId: row.case_id, branch: row.branch, dueAt: row.due_at, kind, created: Number(result?.affectedRows ?? 0) === 1, noticeKey: key });
    }
    await recordHeartbeat({ ok: true, noticesCreated: notices.filter(n => n.created).length, scanned: rows.length });
    return {
      ok: true,
      source: "mysql-database",
      workerId: CLOCK_WORKER_ID,
      trigger,
      observedAt,
      scannedDeadlines: rows.length,
      createdNotices: notices.filter(n => n.created).length,
      notices,
      note: "A notice is written only when a matching immutable deadline revision exists. Duplicate passes are idempotent.",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Clock-worker pass failed.";
    try { await recordHeartbeat({ ok: false, noticesCreated: 0, scanned: 0, error: message }); } catch { /* the heartbeat table may not be migrated yet */ }
    return { ok: false, source: "mysql-database", workerId: CLOCK_WORKER_ID, trigger, observedAt, error: message, notices };
  } finally {
    running = false;
  }
}

export async function clockWorkerStatus(auditId: string) {
  const scopedAuditId = String(auditId ?? "").trim();
  if (!scopedAuditId) throw new Error("auditId is required; clock-worker status is audit-scoped.");
  try {
    const [heartbeats] = await query<any>(
      `SELECT worker_id,last_run_at,last_success_at,runs,notices_created,last_error,last_scanned
         FROM part21_clock_worker_heartbeats ORDER BY last_run_at DESC LIMIT 10`,
    );
    const [recent] = await query<any>(
      `SELECT notice_key,audit_id,case_id,branch,due_at,observed_at,payload,recorded_at
         FROM part21_deadline_notices WHERE audit_id=? ORDER BY recorded_at DESC LIMIT 25`,
      [scopedAuditId],
    );
    const [counts] = await query<any>(
      `SELECT COUNT(*) AS notices, MAX(recorded_at) AS last_notice_at
         FROM part21_deadline_notices WHERE audit_id=?`,
      [scopedAuditId],
    );
    const latest = heartbeats[0] ?? null;
    const lastRun = latest?.last_run_at ? new Date(latest.last_run_at).getTime() : 0;
    return {
      source: "mysql-database",
      auditId: scopedAuditId,
      workerId: CLOCK_WORKER_ID,
      intervalMs: DEFAULT_INTERVAL_MS,
      reminderLeadMs: REMINDER_LEAD_MS,
      healthy: Boolean(latest) && !latest.last_error && Date.now() - lastRun < Math.max(DEFAULT_INTERVAL_MS * 3, 180_000),
      heartbeats,
      notices: recent,
      totals: counts[0] ?? { notices: 0, last_notice_at: null },
      note: "A live worker writes a heartbeat and an idempotent notice. A date shown only when the page loads is not a durable clock.",
    };
  } catch (error) {
    return {
      source: "mysql-database",
      auditId: scopedAuditId,
      workerId: CLOCK_WORKER_ID,
      healthy: false,
      heartbeats: [],
      notices: [],
      error: error instanceof Error ? error.message : "Clock-worker status unavailable.",
      note: "Run scripts/migrate-clock-worker.ts to create the durable heartbeat table.",
    };
  }
}

export function startClockWorker() {
  if (timer) return timer;
  const tick = async () => {
    const result = await runClockWorkerOnce("scheduled");
    if (!result.ok && !result.skipped) console.error("[Part21 clock worker]", result.error);
  };
  timer = setInterval(() => { void tick(); }, DEFAULT_INTERVAL_MS);
  timer.unref?.();
  setTimeout(() => { void runClockWorkerOnce("startup"); }, 2_500).unref?.();
  return timer;
}

export function stopClockWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}
