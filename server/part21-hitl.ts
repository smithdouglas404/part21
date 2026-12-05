// Human-in-the-loop Part 21 case work: raw observations, the engineering evaluation draft,
// comments, sign-offs and closures. Every action checks the person's Part 21 role (no
// administrator bypass for determinations), every change is a new revision, nothing is deleted.
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, requireQualifiedReviewer, type AssurancePrincipal } from "./access-control";
import { getDomainRecordEnvelopeScoped, listDomainRecordRevisions, listDomainRecords, writeDomainRecordWithEvent } from "./domain-store";
import { PART21_CASE_RECORD, computePart21Schedule, loadCalendarPolicy, type Part21CaseFacts } from "./part21-case";
import { can, closureSignoffState, denial, part21RolesOf, type Part21Action, type Part21Role, type Signoff } from "../shared/part21-roles";
import { evaluationCompleteness, type EvaluationDraft } from "../shared/part21-completeness";

export type CaseFactsExtended = Part21CaseFacts & {
  evaluationDraft?: EvaluationDraft & { revision: number; updatedBy: string; updatedAt: string };
  evaluationComments?: { id: string; by: string; actor: string; role: string; at: string; text: string; evaluationRevision: number }[];
  signoffs?: Signoff[];
  lateAcknowledgement?: { note: string; correctiveActionRef: string; by: string; actor: string; at: string };
  observationIds?: string[];
};

export function requirePart21(principal: AssurancePrincipal, action: Part21Action) {
  if (!can(principal.roleIds, action)) throw new AssuranceAccessError(denial(action), 403);
}
function primaryRole(principal: AssurancePrincipal, preferred: Part21Role[]): Part21Role {
  const roles = part21RolesOf(principal.roleIds);
  return preferred.find(role => roles.includes(role)) ?? roles[0] ?? "shop_floor";
}
const text = (value: unknown, max = 8000) => String(value ?? "").trim().slice(0, max);

async function loadCase(auditId: string, caseId: string) {
  const envelope = await getDomainRecordEnvelopeScoped<CaseFactsExtended>(PART21_CASE_RECORD, caseId, auditId);
  if (!envelope) throw new AssuranceAccessError("Part 21 case not found in this audit.", 404);
  return envelope;
}
async function saveCase(auditId: string, caseId: string, facts: CaseFactsExtended, revision: number, principal: AssurancePrincipal, type: string, payload: Record<string, unknown>) {
  facts.updatedAt = new Date().toISOString();
  const written = await writeDomainRecordWithEvent(
    { recordType: PART21_CASE_RECORD, recordId: caseId, auditId, payload: facts as unknown as Record<string, unknown> },
    { expectedRevision: revision, actor: principal.id },
    { id: `EVT-${crypto.randomUUID()}`, type, actor: principal.actor, auditId, entityId: caseId, payload: { ...payload, roles: part21RolesOf(principal.roleIds), principalId: principal.id } }
  );
  return written;
}

export function caseCompleteness(facts: CaseFactsExtended) {
  const draft = facts.evaluationDraft ?? {};
  const state = closureSignoffState(facts.signoffs ?? [], facts.evaluationDraft?.revision ?? 0);
  return {
    ...evaluationCompleteness({
      discoveryAt: facts.discovery?.documentedAt ?? null,
      interimIssuedAt: facts.interim?.issuedAt ?? null,
      draft,
      closureReady: state.ready,
      closureMissing: state.missing,
      lateAcknowledged: Boolean(facts.lateAcknowledgement),
    }),
    signoffs: state,
  };
}

export async function caseWorkView(auditId: string, caseId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const envelope = await loadCase(auditId, caseId);
  const facts = envelope.payload;
  const { calendar } = await loadCalendarPolicy();
  const revisions = await listDomainRecordRevisions<CaseFactsExtended>(PART21_CASE_RECORD, caseId, auditId);
  const names = new Map<string, string>();
  for (const r of revisions as any[]) for (const s of r.payload?.signoffs ?? []) if (s.by && s.actor) names.set(s.by, s.actor);
  if (envelope.payload.evaluationDraft?.updatedBy) names.set(String((envelope.payload as any).evaluationDraftUpdatedById ?? ""), envelope.payload.evaluationDraft.updatedBy);
  names.set(principal.id, principal.actor);
  const history = revisions.map((r: any) => ({
    revision: r.revision,
    at: r.recordedAt,
    by: names.get(r.recordedBy) ?? r.recordedBy,
    byId: r.recordedBy,
    evaluationRevision: r.payload.evaluationDraft?.revision ?? null,
    basis: r.payload.evaluationDraft?.basis ?? null,
    outcome: r.payload.evaluationDraft?.outcome ?? r.payload.evaluation?.outcome ?? null,
    signoffs: (r.payload.signoffs ?? []).length,
    closed: Boolean(r.payload.closure),
  }));
  const roles = part21RolesOf(principal.roleIds);
  const allowed = (["evaluation.edit", "evaluation.comment", "closure.propose", "closure.coapprove", "closure.approve", "reportable.recommend", "reportable.route", "reportable.sign", "records.record", "export.package"] as Part21Action[]).filter(action => can(principal.roleIds, action));
  return {
    auditId, caseId, title: facts.title, revision: envelope.revision, closed: Boolean(facts.closure), facts,
    schedule: computePart21Schedule(facts, calendar),
    completeness: caseCompleteness(facts),
    history,
    you: { roles, allowed, actor: principal.actor },
  };
}

/** Engineering writes or revises the evaluation. Each save is a new revision; sign-offs on an earlier revision no longer count. */
export async function saveEvaluationDraft(input: { auditId: string; caseId: string; draft: Record<string, unknown>; expectedRevision?: number }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "evaluation.edit");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed. A change needs a separate controlled reopening.", 409);
  const d = input.draft ?? {};
  const pick = (v: unknown, allowed: string[]) => (allowed.includes(String(v)) ? String(v) : undefined);
  const evidenceIds = Array.isArray(d.evidenceIds) ? d.evidenceIds.map(String).filter(Boolean) : [];
  for (const id of evidenceIds) {
    const record = await getDomainRecordEnvelopeScoped("evidence", id, input.auditId).catch(() => null) ?? await getDomainRecordEnvelopeScoped("document", id, input.auditId).catch(() => null);
    if (!record) throw new AssuranceAccessError(`Evidence ${id} isn't in this audit. Upload it under Documents first.`, 400);
  }
  facts.evaluationDraft = {
    basicComponent: pick(d.basicComponent, ["yes", "no", "unknown"]) as EvaluationDraft["basicComponent"],
    basicComponentBasis: text(d.basicComponentBasis),
    part21OnPurchaseOrder: pick(d.part21OnPurchaseOrder, ["yes", "no", "unknown"]) as EvaluationDraft["part21OnPurchaseOrder"],
    purchaseOrderRefs: text(d.purchaseOrderRefs, 1000),
    safetyFunction: text(d.safetyFunction),
    asFound: text(d.asFound),
    verification: text(d.verification),
    extentOfCondition: text(d.extentOfCondition),
    basis: text(d.basis),
    outcome: pick(d.outcome, ["reportable", "not_reportable", "incomplete"]) as EvaluationDraft["outcome"],
    completedAt: d.completedAt ? new Date(String(d.completedAt)).toISOString() : undefined,
    evidenceIds,
    revision: (envelope.payload.evaluationDraft?.revision ?? 0) + 1,
    updatedBy: principal.actor,
    updatedAt: new Date().toISOString(),
  };
  await saveCase(input.auditId, input.caseId, facts, input.expectedRevision ?? envelope.revision, principal, "part21.evaluation_revised", { evaluationRevision: facts.evaluationDraft.revision, aiDrafted: d.aiDrafted === true });
  return caseWorkView(input.auditId, input.caseId, principal);
}

export async function commentOnEvaluation(input: { auditId: string; caseId: string; text: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "evaluation.comment");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts = { ...envelope.payload };
  const body = text(input.text, 4000);
  if (!body) throw new AssuranceAccessError("Write a comment first.", 400);
  facts.evaluationComments = [...(facts.evaluationComments ?? []), { id: `C-${crypto.randomUUID().slice(0, 8)}`, by: principal.id, actor: principal.actor, role: primaryRole(principal, ["qa_lead", "responsible_officer"]), at: new Date().toISOString(), text: body, evaluationRevision: facts.evaluationDraft?.revision ?? 0 }];
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.evaluation_commented", {});
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** QA or the Responsible Officer records a late evaluation (over 60 days, no interim report) with its corrective action. */
export async function acknowledgeLateEvaluation(input: { auditId: string; caseId: string; note: unknown; correctiveActionRef: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (!can(principal.roleIds, "closure.coapprove") && !can(principal.roleIds, "closure.approve")) throw new AssuranceAccessError(denial("closure.coapprove"), 403);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts = { ...envelope.payload };
  const note = text(input.note, 2000);
  const ref = text(input.correctiveActionRef, 200);
  if (note.length < 20 || !ref) throw new AssuranceAccessError("Describe the late evaluation and give the corrective action reference.", 400);
  facts.lateAcknowledgement = { note, correctiveActionRef: ref, by: principal.id, actor: principal.actor, at: new Date().toISOString() };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.late_evaluation_recorded", { correctiveActionRef: ref });
  return caseWorkView(input.auditId, input.caseId, principal);
}

const SIGNOFF_ACTION: Record<Signoff["action"], Part21Action> = {
  propose: "closure.propose",
  coapprove: "closure.coapprove",
  approve: "closure.approve",
  recommend_reportable: "reportable.recommend",
  route_reportable: "reportable.route",
  sign_reportable: "reportable.sign",
};

/** Proposing, co-approving or approving. Final approvals need a qualified, named person. */
export async function signOff(input: { auditId: string; caseId: string; action: Signoff["action"]; note?: unknown; viaAgent?: boolean }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (input.viaAgent) throw new AssuranceAccessError("An agent can't sign off. A person signs in and does it.", 403);
  const action = SIGNOFF_ACTION[input.action];
  if (!action) throw new AssuranceAccessError("Unknown sign-off.", 400);
  requirePart21(principal, action);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed.", 409);
  const draft = facts.evaluationDraft;
  if (!draft) throw new AssuranceAccessError("There's no evaluation to sign off yet.", 409);
  const notReportable = input.action === "propose" || input.action === "coapprove" || input.action === "approve";
  if (notReportable && draft.outcome !== "not_reportable") throw new AssuranceAccessError("The evaluation's outcome isn't 'not reportable'.", 409);
  if (!notReportable && draft.outcome !== "reportable") throw new AssuranceAccessError("The evaluation's outcome isn't 'reportable'.", 409);
  const signoffs = facts.signoffs ?? [];
  const current = signoffs.filter(s => s.evaluationRevision === draft.revision);
  if (input.action === "coapprove" || input.action === "route_reportable") {
    const first = current.find(s => s.action === (input.action === "coapprove" ? "propose" : "recommend_reportable"));
    if (!first) throw new AssuranceAccessError(input.action === "coapprove" ? "An engineer must propose the closure first." : "An engineer must recommend it first.", 409);
    if (first.by === principal.id) throw new AssuranceAccessError("Separation of duties: the person who proposed it can't also co-approve it.", 403);
  }
  if (notReportable) {
    // Everything except the sign-offs themselves must be complete before anyone signs.
    const check = evaluationCompleteness({ discoveryAt: facts.discovery?.documentedAt, interimIssuedAt: facts.interim?.issuedAt, draft, lateAcknowledged: Boolean(facts.lateAcknowledgement) });
    const blocking = check.issues.filter(issue => issue.severity === "block");
    if (blocking.length) throw new AssuranceAccessError(`Not complete yet: ${blocking.map(issue => issue.message).join(" ")}`, 409);
  }
  if (input.action === "coapprove" || input.action === "approve" || input.action === "sign_reportable") requireQualifiedReviewer(principal, input.auditId);
  const role = primaryRole(principal, input.action === "propose" || input.action === "recommend_reportable" ? ["engineering"] : input.action === "coapprove" || input.action === "route_reportable" ? ["qa_lead"] : ["responsible_officer"]);
  const entry: Signoff = { action: input.action, by: principal.id, actor: principal.actor, role, at: new Date().toISOString(), note: text(input.note, 2000), evaluationRevision: draft.revision };
  facts.signoffs = [...signoffs, entry];
  if (input.action === "sign_reportable") {
    // The Responsible Officer has the information now: the 2-day and 30-day NRC clocks start.
    facts.evaluation = { completedAt: draft.completedAt ?? new Date().toISOString(), outcome: "reportable", basis: draft.basis ?? "", decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id, evidence: (draft.evidenceIds ?? []).map(id => ({ id, kind: "evidence" as const })) };
    facts.officerReceipt = { receivedAt: entry.at, officerPersonId: principal.personId ?? principal.id, decisionId: `P21D-${crypto.randomUUID()}`, evidence: (draft.evidenceIds ?? []).map(id => ({ id, kind: "evidence" as const })) };
  }
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, `part21.signoff_${input.action}`, { evaluationRevision: draft.revision });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** Close as not a substantial safety hazard: only with complete evaluation and the required sign-offs. */
export async function closeNotReportable(input: { auditId: string; caseId: string; disposition?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (!can(principal.roleIds, "closure.coapprove") && !can(principal.roleIds, "closure.approve")) throw new AssuranceAccessError(denial("closure.approve"), 403);
  requireQualifiedReviewer(principal, input.auditId);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is already closed.", 409);
  const check = caseCompleteness(facts);
  if (!check.ready) throw new AssuranceAccessError(`The case can't close yet: ${check.issues.filter(i => i.severity === "block").map(i => i.message).join(" ")}`, 409);
  const draft = facts.evaluationDraft!;
  facts.evaluation = { completedAt: draft.completedAt ?? new Date().toISOString(), outcome: "not_reportable", basis: draft.basis ?? "", decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id, evidence: (draft.evidenceIds ?? []).map(id => ({ id, kind: "evidence" as const })) };
  facts.closure = { closedAt: new Date().toISOString(), disposition: text(input.disposition, 2000) || "Not a substantial safety hazard; not reportable.", decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.closed_not_reportable", { evaluationRevision: draft.revision, late: check.late });
  return caseWorkView(input.auditId, input.caseId, principal);
}

// ── Raw observations (voice, photo, text). Never a discovery date. ─────────────
export type Observation = { id: string; auditId: string; kind: "voice" | "photo" | "text"; text: string; transcript?: string; documentIds: string[]; lot?: string; capturedBy: string; capturedById: string; capturedAt: string; status: "draft" | "screened"; caseId?: string; note: string };

export async function submitObservation(input: { auditId: string; kind?: unknown; text?: unknown; transcript?: unknown; documentIds?: unknown; lot?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "observation.submit");
  const body = text(input.text ?? input.transcript, 8000);
  const docs = Array.isArray(input.documentIds) ? input.documentIds.map(String).filter(Boolean) : [];
  if (!body && !docs.length) throw new AssuranceAccessError("Say, type or attach something first.", 400);
  const id = `OBS-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const observation: Observation = {
    id, auditId: input.auditId,
    kind: ["voice", "photo", "text"].includes(String(input.kind)) ? (String(input.kind) as Observation["kind"]) : docs.length && !body ? "photo" : "text",
    text: body, transcript: text(input.transcript, 8000) || undefined, documentIds: docs, lot: text(input.lot, 120) || undefined,
    capturedBy: principal.actor, capturedById: principal.id, capturedAt: new Date().toISOString(), status: "draft",
    note: "Raw observation. This is not a Part 21 discovery date; discovery is recorded only when documented screening identifies a potential deviation.",
  };
  await writeDomainRecordWithEvent(
    { recordType: "observation", recordId: id, auditId: input.auditId, payload: observation as unknown as Record<string, unknown> },
    { expectedRevision: 0, actor: principal.id, createOnly: true },
    { id: `EVT-${crypto.randomUUID()}`, type: "part21.observation_captured", actor: principal.actor, auditId: input.auditId, entityId: id, payload: { kind: observation.kind, documents: docs.length, clockStarted: false } }
  );
  return { ok: true, observation };
}

export async function listObservations(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const rows = await listDomainRecords<Observation>("observation", auditId);
  // Shop floor users see their own drafts; reviewers see all.
  const own = !can(principal.roleIds, "discovery.record") && !principal.isAdmin;
  return rows.filter(row => !own || row.capturedById === principal.id);
}

/** Engineering, QA or the Responsible Officer screens an observation and records the documented discovery. */
export async function screenObservation(input: { auditId: string; observationId: string; title: unknown; documentedAt: unknown; basis: unknown; reviewerPersonId: unknown; evidence?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "discovery.record");
  const envelope = await getDomainRecordEnvelopeScoped<Observation>("observation", input.observationId, input.auditId);
  if (!envelope) throw new AssuranceAccessError("Observation not found in this audit.", 404);
  if (envelope.payload.status !== "draft") throw new AssuranceAccessError(`This observation was already screened into case ${envelope.payload.caseId}.`, 409);
  const { createPart21CaseRecord } = await import("./part21-case");
  const evidence = Array.isArray(input.evidence) && input.evidence.length ? input.evidence as any[] : [{ id: envelope.payload.id, kind: "observation" }, ...envelope.payload.documentIds.map(id => ({ id, kind: "document" }))];
  const created = await createPart21CaseRecord({ auditId: input.auditId, title: text(input.title, 300), documentedAt: String(input.documentedAt ?? ""), basis: text(input.basis, 4000), reviewerPersonId: String(input.reviewerPersonId ?? ""), evidence }, principal);
  const observation = { ...envelope.payload, status: "screened" as const, caseId: created.caseId };
  await writeDomainRecordWithEvent(
    { recordType: "observation", recordId: observation.id, auditId: input.auditId, payload: observation as unknown as Record<string, unknown> },
    { expectedRevision: envelope.revision, actor: principal.id },
    { id: `EVT-${crypto.randomUUID()}`, type: "part21.observation_screened", actor: principal.actor, auditId: input.auditId, entityId: observation.id, payload: { caseId: created.caseId, documentedAt: created.facts.discovery?.documentedAt } }
  );
  return { ok: true, caseId: created.caseId, observation };
}
