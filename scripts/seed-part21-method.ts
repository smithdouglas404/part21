import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { upsertControlledConfiguration } from "../server/config-store";

/**
 * Explicit staging only. This inserts the method pack as an unapproved draft.
 * It never activates the pack and never fabricates a qualified review.
 */
async function main() {
  const path = resolve(process.cwd(), "content/part21-method.v1.json");
  const payload = JSON.parse(readFileSync(path, "utf8"));
  const result = await upsertControlledConfiguration({
    kind: "method",
    configId: payload.id,
    version: payload.version,
    payload,
    status: "draft",
  });
  console.log(JSON.stringify({
    source: "mysql-database-controlled-configuration",
    configId: result.configId,
    version: result.version,
    status: result.status,
    sourceSha256: result.sourceSha256,
    approvedBy: result.approvedBy ?? null,
    note: "Draft only. The method map reports draft status until a qualified reviewer approves and activates the pack.",
  }, null, 2));
  process.exit(0);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
