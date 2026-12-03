import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createPool } from "mysql2/promise";

/**
 * Remove retired skill and skill-candidate revisions from the controlled
 * configuration table.
 *
 * The retired rows are superseded revisions, not the active configuration.
 * Before deletion, the script writes a complete snapshot of every removed row
 * to the immutable configuration event log so the historical payload, digest,
 * approval metadata and replacement revision remain auditable.
 *
 * Usage:
 *   pnpm tsx scripts/remove-retired-skills.ts --principal-id <authenticated-principal> [--dry-run]
 *
 * The principal must resolve to an active named person in part21_domain_records.
 * No principal is hard-coded.
 */

type RetiredRow = {
  kind: "skill" | "skill_candidate";
  config_id: string;
  version: string;
  payload: unknown;
  source_sha256: string;
  status: "retired";
  approved_by: string | null;
  approved_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const principalId =
    argument("principal-id") ?? process.env.PART21_CLEANUP_PRINCIPAL_ID;
  const dryRun = process.argv.includes("--dry-run");
  if (!principalId?.trim())
    throw new Error(
      "--principal-id or PART21_CLEANUP_PRINCIPAL_ID is required."
    );
  if (!process.env.DATABASE_URL)
    throw new Error("DATABASE_URL is required; no fallback is permitted.");

  const pool = createPool({
    uri: process.env.DATABASE_URL,
    connectionLimit: 2,
  });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [people] = await connection.query<any[]>(
      `SELECT record_id, payload FROM part21_domain_records
       WHERE record_type='person'
         AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.principalId'))=?
         AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.active'))='true'
       LIMIT 2`,
      [principalId]
    );
    if (people.length !== 1) {
      throw new Error(
        `Cleanup principal ${principalId} must resolve to exactly one active named person; found ${people.length}.`
      );
    }
    const person =
      typeof people[0].payload === "string"
        ? JSON.parse(people[0].payload)
        : people[0].payload;

    const [rawRows] = await connection.query<any[]>(
      `SELECT kind, config_id, version, payload, source_sha256, status, approved_by, approved_at, created_at, updated_at
       FROM part21_controlled_configuration
       WHERE kind IN ('skill','skill_candidate') AND status='retired'
       ORDER BY kind, config_id, version
       FOR UPDATE`
    );
    const rows = rawRows as RetiredRow[];

    if (!rows.length) {
      await connection.commit();
      console.log(
        JSON.stringify(
          {
            removed: 0,
            message: "No retired skill or skill-candidate revisions remain.",
          },
          null,
          2
        )
      );
      return;
    }

    for (const row of rows) {
      const [reviews] = await connection.query<any[]>(
        `SELECT review_id FROM part21_configuration_reviews
         WHERE kind=? AND config_id=? AND version=? LIMIT 1`,
        [row.kind, row.config_id, row.version]
      );
      if (reviews.length)
        throw new Error(
          `Retired row ${row.kind}/${row.config_id}/${row.version} has a review record; deletion would destroy governance history. Aborting.`
        );
      const [authorship] = await connection.query<any[]>(
        `SELECT created_by FROM part21_configuration_authorship
         WHERE kind=? AND config_id=? AND version=? LIMIT 1`,
        [row.kind, row.config_id, row.version]
      );
      if (authorship.length)
        throw new Error(
          `Retired row ${row.kind}/${row.config_id}/${row.version} has an authorship record; deletion would destroy provenance. Aborting.`
        );
    }

    const [replacements] = await connection.query<any[]>(
      `SELECT kind, config_id, version, source_sha256 FROM part21_controlled_configuration
       WHERE kind IN ('skill','skill_candidate') AND status='active'
         AND config_id IN (?)`,
      [[...new Set(rows.map(row => row.config_id))]]
    );
    const replacementByConfig = new Map<
      string,
      { kind: string; version: string; sourceSha256: string }
    >(
      (replacements as any[]).map(row => [
        String(row.config_id),
        {
          kind: row.kind,
          version: row.version,
          sourceSha256: row.source_sha256,
        },
      ])
    );

    const snapshot = rows.map(row => ({
      kind: row.kind,
      configId: row.config_id,
      version: row.version,
      payload:
        typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload,
      sourceSha256: row.source_sha256,
      status: row.status,
      approvedBy: row.approved_by,
      approvedAt: row.approved_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      activeReplacement: replacementByConfig.get(row.config_id) ?? null,
      removalReason:
        "Retired and superseded; removed from the controlled configuration table at the application owner's direction. The active replacement remains authoritative.",
    }));

    const eventId = `CFG-RETIRED-SKILL-CLEANUP-${randomUUID()}`;
    const eventPayload = {
      action: "configuration.retired_skills_removed",
      removedCount: snapshot.length,
      removed: snapshot,
      principal: {
        principalId,
        personId: people[0].record_id,
        name: person.name ?? null,
      },
      evidence:
        "Retired rows had no review or authorship record at their exact version; active replacements are recorded in each snapshot.",
    };
    if (!dryRun) {
      await connection.query(
        `INSERT INTO part21_configuration_events (event_id, principal_id, event_at, action, payload)
         VALUES (?,?,?,?,?)`,
        [
          eventId,
          principalId,
          new Date().toISOString(),
          "configuration.retired_skills_removed",
          JSON.stringify(eventPayload),
        ]
      );
      const keys = rows.map(row => [row.kind, row.config_id, row.version]);
      const [result] = await connection.query<any>(
        `DELETE FROM part21_controlled_configuration
         WHERE kind IN ('skill','skill_candidate') AND status='retired'
           AND (kind, config_id, version) IN (?)`,
        [keys]
      );
      if (Number(result.affectedRows) !== rows.length) {
        throw new Error(
          `Expected to remove ${rows.length} retired rows, removed ${result.affectedRows}. Rolling back.`
        );
      }
    }

    await connection.commit();
    console.log(
      JSON.stringify(
        {
          dryRun,
          removed: dryRun ? 0 : rows.length,
          wouldRemove: dryRun ? rows.length : 0,
          eventId,
          principal: {
            principalId,
            personId: people[0].record_id,
            name: person.name ?? null,
          },
          rows: rows.map(row => ({
            kind: row.kind,
            configId: row.config_id,
            version: row.version,
            activeReplacement:
              replacementByConfig.get(row.config_id)?.version ?? null,
          })),
        },
        null,
        2
      )
    );
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
