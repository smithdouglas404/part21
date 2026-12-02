import "dotenv/config";
import { getLatestControlledConfiguration, upsertControlledConfiguration } from "../server/config-store";

/**
 * Draft ontology revision for paragraph-level regulation traversal.
 *
 * This script never activates the revision. The active ontology remains the
 * reviewed baseline until a qualified configuration reviewer records an
 * approval. The application must show the projection as blocked until then.
 */
async function main() {
  const active = await getLatestControlledConfiguration<any>("ontology", "part21-assurance-ontology");
  const base = active.payload;
  const classes = [...(base.classes ?? [])];
  const addClass = (item: any) => { if (!classes.some(existing => existing.id === item.id)) classes.push(item); };
  addClass({
    id: "Provision",
    label: "Regulatory provision / paragraph",
    description: "A paragraph-level provision in an ingested regulatory source, including its citation, heading, text digest and snapshot provenance.",
    properties: [
      { name: "citation", type: "string", required: true },
      { name: "provisionId", type: "string", required: true },
      { name: "snapshotId", type: "string", required: true },
      { name: "textSha256", type: "string", required: true },
      { name: "sourceAsOf", type: "date", required: true },
    ],
  });
  addClass({
    id: "Obligation",
    label: "Testable obligation",
    description: "A testable duty derived from a provision and attached to an audit criterion or control.",
    properties: [
      { name: "identifier", type: "string", required: true },
      { name: "statement", type: "string", required: true },
      { name: "provisionId", type: "string", required: true },
    ],
  });
  const relations = [...(base.relations ?? [])];
  const addRelation = (item: any) => { if (!relations.some(existing => existing.id === item.id)) relations.push(item); };
  addRelation({ id: "cites", from: "Finding", to: "Provision", label: "cites", description: "A finding cites the paragraph-level provision that governs it." });
  addRelation({ id: "partOf", from: "Provision", to: "Regulation", label: "part of", description: "A provision is part of a regulation or standard." });
  addRelation({ id: "derivedFrom", from: "Requirement", to: "Provision", label: "derived from", description: "A requirement is derived from a published provision." });
  addRelation({ id: "implements", from: "Obligation", to: "Provision", label: "implements", description: "An obligation implements a provision in an audit criterion." });
  addRelation({ id: "satisfiedBy", from: "Obligation", to: "Evidence", label: "satisfied by", description: "Evidence offered to demonstrate an obligation was met." });
  const payload = {
    ...base,
    version: "0.3",
    status: "draft",
    description: "Paragraph-level regulatory traversal. Adds Provision and Obligation classes plus Finding→Provision, Provision→Regulation, Requirement→Provision and Obligation→Provision relations.",
    classes,
    relations,
    approvalBasis: "Draft ontology revision. Qualified configuration and nuclear QA review required before activation. This is a schema change, not a regulatory interpretation.",
  };
  const result = await upsertControlledConfiguration({ kind: "ontology", configId: "part21-assurance-ontology", version: "0.3", payload, status: "draft" });
  console.log(JSON.stringify({ source: "mysql-database-controlled-configuration", configId: result.configId, version: result.version, status: result.status, sourceSha256: result.sourceSha256, classes: classes.length, relations: relations.length, note: "Draft only. Active ontology remains 0.1-demo until a qualified reviewer approves and activates this revision." }, null, 2));
  process.exit(0);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
