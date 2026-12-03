import crypto from "node:crypto";
import { getDomainRecordEnvelopeScoped, getStoreDatabase, listAudits, writeDomainRecordWithEvent } from "../server/domain-store";

/**
 * Backfill audit ownership only from an immutable `audit.created` event. A display name
 * is profile text and is never accepted as ownership. Audits created before ownership
 * identifiers were recorded remain accessible through explicit administrator grants.
 *
 * Run with: pnpm tsx scripts/backfill-audit-ownership.ts
 */
async function main() {
  const db = getStoreDatabase();
  const audits = await listAudits();
  let updated = 0;
  let skipped = 0;
  for (const audit of audits as any[]) {
    const auditId = String(audit.id ?? "");
    if (!auditId || audit.ownerPrincipalId || audit.ownerOpenId) continue;
    const [rows] = await db.query(
      "SELECT actor FROM part21_assurance_events WHERE event_type='audit.created' AND audit_id=? ORDER BY occurred_at ASC LIMIT 1",
      [auditId],
    );
    const actor = String((rows as any[])[0]?.actor ?? "").trim();
    if (!actor || /^(system|seed|fixture|demo)$/i.test(actor)) {
      skipped += 1;
      continue;
    }
    const envelope = await getDomainRecordEnvelopeScoped<Record<string, unknown>>("audit", auditId, auditId);
    if (!envelope) {
      skipped += 1;
      continue;
    }
    await writeDomainRecordWithEvent(
      {
        recordType: "audit",
        recordId: auditId,
        auditId,
        payload: { ...envelope.payload, ownerPrincipalId: actor },
      },
      { expectedRevision: envelope.revision, actor: "system:ownership-backfill" },
      {
        id: `EVT-${crypto.randomUUID()}`,
        type: "audit.ownership_backfilled",
        actor: "system:ownership-backfill",
        auditId,
        entityId: auditId,
        payload: { sourceEvent: "audit.created", ownerPrincipalId: actor },
      },
    );
    updated += 1;
  }
  console.log(JSON.stringify({ ok: true, updated, skipped, source: "mysql-database" }));
}

main().then(() => process.exit(0)).catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
