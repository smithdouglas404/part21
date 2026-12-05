// Re-tag a controlled document to the Part 21 sections and checklist lines it supports.
// Tagging writes a new document revision; the original bytes are untouched.
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { getEvidenceRuntime } from "./evidence-vault";

export async function retagDocument(auditId: string, documentId: string, tags: unknown, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, true);
  if (!Array.isArray(tags)) throw new AssuranceAccessError("tags must be a list.", 400);
  const clean = [...new Set(tags.map(t => String(t).trim()).filter(t => t && t.length <= 80))].slice(0, 40);
  const vault = getEvidenceRuntime();
  return vault.deps.repository.transaction(async (tx: any) => {
    const document = await vault.owner(tx, "document", documentId, auditId, true) as any;
    if (!document) throw new AssuranceAccessError("Document not found in this audit.", 404);
    const updated = await tx.putRecord("document", documentId, auditId, { ...document, tags: clean }, principal.actor, document.recordRevision);
    await tx.appendEvent({ type: "document.tags_changed", actor: principal.actor, auditId, entityId: documentId, revision: updated.recordRevision, payload: { before: document.tags ?? [], after: clean } });
    return { ok: true, document: updated };
  });
}
