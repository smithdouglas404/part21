import "dotenv/config";
import { query, closePool } from "../server/db-pool";

/**
 * Explicit operator migration for the Part 21 clock worker.
 *
 * This is deliberately not run from server startup or an API request. Apply it
 * once in a reviewed deployment step, then start the worker.
 */
async function main() {
  await query(`
    CREATE TABLE IF NOT EXISTS part21_clock_worker_heartbeats (
      worker_id VARCHAR(180) NOT NULL PRIMARY KEY,
      last_run_at DATETIME(3) NOT NULL,
      last_success_at DATETIME(3) NULL,
      runs BIGINT UNSIGNED NOT NULL DEFAULT 0,
      notices_created BIGINT UNSIGNED NOT NULL DEFAULT 0,
      last_scanned INT UNSIGNED NOT NULL DEFAULT 0,
      last_error TEXT NULL
    ) ENGINE=InnoDB
  `);
  const [rows] = await query<any>("SELECT COUNT(*) AS tables_present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('part21_deadlines','part21_deadline_notices','part21_clock_worker_heartbeats')");
  console.log(JSON.stringify({ ok: true, migration: "part21-clock-worker-v1", tablesPresent: rows[0]?.tables_present ?? 0 }, null, 2));
}

main().then(() => closePool()).catch(async error => { console.error(error instanceof Error ? error.message : error); await closePool(); process.exit(1); });
