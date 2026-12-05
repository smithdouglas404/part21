// Per-audit pre-audit preparation checklist. Each change is a new revision with who and when.
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { getDomainRecordEnvelopeScoped, writeDomainRecordWithEvent } from "./domain-store";
import { PART21_PREP_CHECKLIST, PREP_CATEGORIES } from "../shared/part21-prep-checklist";

type ItemState = { done: boolean; note: string; owner: string; by: string; at: string };
type PrepRecord = { auditId: string; items: Record<string, ItemState> };
const recordId = (auditId: string) => `${auditId}-prep`;

export async function getPrep(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const envelope = await getDomainRecordEnvelopeScoped<PrepRecord>("prep_checklist", recordId(auditId), auditId);
  const items = envelope?.payload.items ?? {};
  const done = PART21_PREP_CHECKLIST.filter(item => items[item.id]?.done).length;
  return { auditId, categories: PREP_CATEGORIES, checklist: PART21_PREP_CHECKLIST, state: items, revision: envelope?.revision ?? 0, done, total: PART21_PREP_CHECKLIST.length };
}

export async function updatePrepItem(input: { auditId: string; itemId: string; done?: unknown; note?: unknown; owner?: unknown; expectedRevision?: number }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (!PART21_PREP_CHECKLIST.some(item => item.id === input.itemId)) throw new AssuranceAccessError("Unknown checklist item.", 400);
  const envelope = await getDomainRecordEnvelopeScoped<PrepRecord>("prep_checklist", recordId(input.auditId), input.auditId);
  const current = envelope?.payload ?? { auditId: input.auditId, items: {} };
  const previous = current.items[input.itemId] ?? { done: false, note: "", owner: "", by: "", at: "" };
  const next: ItemState = {
    done: typeof input.done === "boolean" ? input.done : previous.done,
    note: typeof input.note === "string" ? input.note.slice(0, 1000) : previous.note,
    owner: typeof input.owner === "string" ? input.owner.slice(0, 120) : previous.owner,
    by: principal.actor,
    at: new Date().toISOString(),
  };
  const payload: PrepRecord = { auditId: input.auditId, items: { ...current.items, [input.itemId]: next } };
  await writeDomainRecordWithEvent(
    { recordType: "prep_checklist", recordId: recordId(input.auditId), auditId: input.auditId, payload: payload as unknown as Record<string, unknown> },
    envelope ? { expectedRevision: input.expectedRevision ?? envelope.revision, actor: principal.id } : { expectedRevision: 0, actor: principal.id, createOnly: true },
    { id: `EVT-${crypto.randomUUID()}`, type: "part21.prep_item_updated", actor: principal.actor, auditId: input.auditId, entityId: recordId(input.auditId), payload: { itemId: input.itemId, done: next.done } }
  );
  return getPrep(input.auditId, principal);
}
