// Human-in-the-loop Part 21 case work: raw observations, the engineering evaluation draft,
// comments, sign-offs and closures. Every action checks the person's Part 21 role (no
// administrator bypass for determinations), every change is a new revision, nothing is deleted.
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, requireQualifiedReviewer, type AssurancePrincipal } from "./access-control";
import { getDomainRecordEnvelopeScoped, listDomainRecordRevisions, listDomainRecords, writeDomainRecordWithEvent } from "./domain-store";
import { PART21_CASE_RECORD, computePart21Schedule, loadCalendarPolicy, type Part21CaseFacts } from "./part21-case";
import { can, closureSignoffState, denial, metadataOnly, ownItemsOnly, part21RolesOf, type Part21Action, type Part21Role, type Signoff } from "../shared/part21-roles";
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
  // The Dify flow for this case moves on when the stage it waits for is finished.
  void import("./dify-runner").then(m => m.advanceCaseFlow(auditId, caseId)).catch(() => undefined);
  return written;
}

/** Discovery recorded by an engineer (not QA or the Responsible Officer) needs a QA check. */
export function discoveryCheckPending(facts: CaseFactsExtended) {
  const d: any = facts.discovery;
  if (!d) return false;
  if ((facts as any).discoveryCheck) return false;
  const roles: string[] = d.recordedByRoles ?? [];
  return roles.length > 0 && !roles.includes("qa_lead") && !roles.includes("responsible_officer");
}

/** A QA lead checks the discovery date and basis that engineering recorded. */
export async function confirmDiscovery(input: { auditId: string; caseId: string; note?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Checking the discovery date");
  requirePart21(principal, "discovery.check");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (!facts.discovery) throw new AssuranceAccessError("No discovery is recorded on this case.", 409);
  if (facts.discoveryCheck) throw new AssuranceAccessError("The discovery date has already been checked.", 409);
  if (facts.discovery.recordedById === principal.id) throw new AssuranceAccessError("Separation of duties: the person who recorded discovery can't check it.", 403);
  const note = text(input.note, 2000);
  if (note.length < 10) throw new AssuranceAccessError("Say what you checked (at least 10 characters).", 400);
  facts.discoveryCheck = { by: principal.id, actor: principal.actor, at: new Date().toISOString(), note, documentedAt: facts.discovery.documentedAt };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.discovery_checked", { documentedAt: facts.discovery.documentedAt });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** Affected items, structured (10 CFR 21.21(d)(4)(vi); 21.51(a)(3)): part, lots, serials, disposition, purchasers. */
const DISPOSITIONS = ["quarantined", "reworked_and_verified", "shipped_to_customer", "scrapped", "mixed"];
export function parseTraceability(raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;
  const t = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(/[,;\n]+/)).map(x => text(x, 120)).filter(Boolean);
  const purchasers = (Array.isArray(t.purchasers) ? t.purchasers : []).map((p: any) => ({
    name: text(p?.name, 300), facility: text(p?.facility, 300), deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p?.deliveryDate ?? "")) ? String(p.deliveryDate) : "", quantity: Number.isFinite(Number(p?.quantity)) && String(p?.quantity ?? "") !== "" ? Math.max(0, Number(p.quantity)) : undefined,
  })).filter(p => p.name);
  for (const p of purchasers) if (!p.deliveryDate) throw new AssuranceAccessError(`Give the delivery date for ${p.name}: the purchaser record is kept 10 years from delivery (10 CFR 21.51(a)(3)).`, 400);
  const subtierPos = list(t.subtierPos);
  const subtierFlowdown = (Array.isArray(t.subtierFlowdown) ? t.subtierFlowdown : []).map((f: any) => ({ po: text(f?.po, 120), part21Clause: ["yes", "no"].includes(String(f?.part21Clause)) ? String(f.part21Clause) as "yes" | "no" : "" as const, reason: text(f?.reason, 1000) })).filter(f => subtierPos.includes(f.po));
  const out = { partNumber: text(t.partNumber, 120), customerPo: text(t.customerPo, 120), subtierPos, subtierFlowdown, lots: list(t.lots), serials: list(t.serials), disposition: DISPOSITIONS.includes(String(t.disposition)) ? String(t.disposition) : "", purchasers };
  return out.partNumber || out.lots.length || out.purchasers.length ? out : undefined;
}

/** R-RO-02: a reportable call has been routed to the Responsible Officer (on any revision). */
export function routedToOfficer(facts: CaseFactsExtended) {
  return (facts.signoffs ?? []).some(s => s.action === "route_reportable");
}

export function caseCompleteness(facts: CaseFactsExtended) {
  const draft = facts.evaluationDraft ?? {};
  const state = closureSignoffState(facts.signoffs ?? [], facts.evaluationDraft?.revision ?? 0);
  const routed = routedToOfficer(facts);
  return {
    ...evaluationCompleteness({
      discoveryAt: facts.discovery?.documentedAt ?? null,
      interimIssuedAt: facts.interim?.issuedAt ?? null,
      draft,
      closureReady: routed ? Boolean(state.officer) : state.ready,
      closureMissing: routed && !state.officer ? ["The Responsible Officer's approval (the case was routed to the officer as reportable)."] : state.missing,
      lateAcknowledged: Boolean(facts.lateAcknowledgement),
      discoveryCheckPending: discoveryCheckPending(facts),
      supplierCannotEvaluate: Boolean(facts.supplier),
      routedToOfficer: routed,
      officerApproved: Boolean(state.officer),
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
  for (const r of revisions as any[]) { const ed = r.payload?.evaluationDraft; if (ed?.updatedById) names.set(ed.updatedById, ed.updatedBy); const dc = r.payload?.discovery; if (dc?.recordedById) names.set(dc.recordedById, dc.recordedBy); const ck = r.payload?.discoveryCheck; if (ck?.by) names.set(ck.by, ck.actor); }
  names.set(principal.id, principal.actor);
  const describe = (cur: any, prev: any): string => {
    if (!prev) return "Case opened; discovery recorded";
    const out: string[] = [];
    const ps = prev.signoffs ?? [], cs = cur.signoffs ?? [];
    for (const x of cs.slice(ps.length)) out.push(`${String(x.action).replace(/_/g, " ")} by ${x.actor}`);
    if (cur.evaluationDraft?.revision !== prev.evaluationDraft?.revision) out.push(`Evaluation revision ${cur.evaluationDraft?.revision} saved`);
    if ((cur.evaluationComments ?? []).length > (prev.evaluationComments ?? []).length) out.push("Comment added");
    if (cur.discoveryCheck && !prev.discoveryCheck) out.push(`Discovery date checked by ${cur.discoveryCheck.actor}`);
    if (cur.lateAcknowledgement && !prev.lateAcknowledgement) out.push(`Late evaluation recorded (${cur.lateAcknowledgement.correctiveActionRef})`);
    for (const n of cur.notices ?? []) {
      const before = (prev.notices ?? []).find((m: any) => m.id === n.id);
      const label = String(n.kind).replace(/_/g, " ");
      if (!before || n.versions.length > before.versions.length) out.push(`Notice (${label}) version ${n.versions.length} drafted`);
      if (n.prepared && (!before?.prepared || before.prepared.version !== n.prepared.version)) out.push(`Notice (${label}) prepared by ${n.prepared.actor}`);
      if (n.signed && !before?.signed) out.push(`Notice (${label}) signed by ${n.signed.actor}`);
    }
    for (const g of ["applicability", "interim", "supplier", "officerReceipt", "transmissions", "records"]) if (JSON.stringify(cur[g] ?? null) !== JSON.stringify(prev[g] ?? null) && cur[g]) out.push(`${g === "officerReceipt" ? "Responsible Officer receipt" : g} recorded`);
    if (cur.reversal && !prev.reversal) out.push(`Responsible Officer ${cur.reversal.actor} approved reversing the reportable call`);
    if (cur.evaluationDraft?.reversalReason && cur.evaluationDraft?.revision !== prev.evaluationDraft?.revision) out.push("Reversal of the routed reportable call proposed");
    if (cur.closure && !prev.closure) out.push("Case closed");
    return out.join("; ") || "Updated";
  };
  const history = revisions.map((r: any, index: number) => ({
    change: describe(r.payload, index > 0 ? (revisions as any[])[index - 1].payload : null),
    revision: r.revision,
    at: r.recordedAt,
    by: names.get(r.recordedBy) ?? r.recordedBy,
    byId: r.recordedBy,
    evaluationRevision: r.payload.evaluationDraft?.revision ?? null,
    basis: r.payload.evaluationDraft?.basis ?? null,
    outcome: r.payload.evaluationDraft?.outcome ?? r.payload.evaluation?.outcome ?? null,
    pushback: r.payload.evaluationDraft?.pushback ?? null,
    signoffs: (r.payload.signoffs ?? []).length,
    closed: Boolean(r.payload.closure),
  }));
  const roles = part21RolesOf(principal.roleIds);
  const allowed = (["discovery.check", "evaluation.edit", "evaluation.comment", "closure.propose", "closure.coapprove", "closure.approve", "reportable.recommend", "reportable.route", "reportable.sign", "notice.draft", "notice.prepare", "notice.signoff", "records.record", "export.package", "ai.verify"] as Part21Action[]).filter(action => can(principal.roleIds, action));
  if (metadataOnly(principal.roleIds, principal.isAdmin)) {
    // Tenant admin: metadata only. No evaluation text, comments, notice text or observations.
    const f: any = facts;
    return {
      auditId, caseId, title: facts.title, revision: envelope.revision, closed: Boolean(facts.closure), metadataOnly: true,
      facts: { title: facts.title, discovery: f.discovery ? { documentedAt: f.discovery.documentedAt } : null, evaluationDraft: f.evaluationDraft ? { revision: f.evaluationDraft.revision, updatedAt: f.evaluationDraft.updatedAt } : null, signoffs: (f.signoffs ?? []).map((x: any) => ({ action: x.action, actor: x.actor, role: x.role, at: x.at, evaluationRevision: x.evaluationRevision })), notices: (f.notices ?? []).map((n: any) => ({ id: n.id, kind: n.kind, versions: n.versions.length, prepared: Boolean(n.prepared), signed: Boolean(n.signed) })), closure: f.closure ? { closedAt: f.closure.closedAt } : null },
      schedule: computePart21Schedule(facts, calendar),
      completeness: { ready: false, issues: [], daysToEvaluate: null, late: false },
      history: history.map((h: any) => ({ revision: h.revision, at: h.at, by: h.by, evaluationRevision: h.evaluationRevision, signoffs: h.signoffs })),
      you: { roles, allowed: allowed.filter(a => a === "export.package"), actor: principal.actor },
    };
  }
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
  if (d.completedAt !== undefined && d.completedAt !== null && d.completedAt !== "" && !Number.isFinite(Date.parse(String(d.completedAt)))) throw new AssuranceAccessError("The completion date isn't a valid date.", 400);
  { const issue = completionChronologyIssue(facts.discovery?.documentedAt, d.completedAt ? new Date(String(d.completedAt)).toISOString() : null); if (issue) throw new AssuranceAccessError(issue, 400); }
  const evidenceIds = Array.isArray(d.evidenceIds) ? d.evidenceIds.map(String).filter(Boolean) : [];
  for (const id of evidenceIds) {
    const record = await getDomainRecordEnvelopeScoped("evidence", id, input.auditId).catch(() => null) ?? await getDomainRecordEnvelopeScoped("document", id, input.auditId).catch(() => null);
    if (!record) throw new AssuranceAccessError(`Evidence ${id} isn't in this audit. Upload it under Documents first.`, 400);
  }
  const reversing = routedToOfficer(facts) && String(d.outcome) === "not_reportable" && !(facts as any).reversal;
  const reversalReason = text(d.reversalReason, 2000);
  if (reversing && reversalReason.length < 40) throw new AssuranceAccessError("This case was routed to the Responsible Officer as reportable. To change it to 'not reportable', give the reason (at least 40 characters): what new evidence or analysis changes the call. The officer is alerted and must approve; the NRC clocks keep running until then. Rule R-RO-03.", 400);
  facts.evaluationDraft = {
    ...(reversing ? { reversalReason } : {}),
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
    commercialGradeDedicated: pick(d.commercialGradeDedicated, ["yes", "no"]) as EvaluationDraft["commercialGradeDedicated"],
    traceability: parseTraceability(d.traceability),
    ...(d.aiDrafted === true ? { aiDrafted: true } : {}),
    purchaserScopeConfirmation: text(d.purchaserScopeConfirmation, 2000),
    evidenceIds,
    revision: (envelope.payload.evaluationDraft?.revision ?? 0) + 1,
    updatedBy: principal.actor,
    updatedById: principal.id,
    updatedAt: new Date().toISOString(),
  } as any;
  // Keep the checker's pushback with this revision, so history shows what was challenged and when.
  const atSave = caseCompleteness(facts);
  (facts.evaluationDraft as any).pushback = atSave.issues.filter(i => i.id !== "signoffs").map(i => ({ id: i.id, severity: i.severity, message: i.message }));
  await saveCase(input.auditId, input.caseId, facts, input.expectedRevision ?? envelope.revision, principal, "part21.evaluation_revised", { evaluationRevision: facts.evaluationDraft!.revision, aiDrafted: d.aiDrafted === true, ...(reversing ? { reversalProposed: true, rule: "R-RO-03" } : {}) });
  if (reversing) await alertResponsibleOfficer(input.auditId, input.caseId, facts.title, "reversal", principal, reversalReason).catch(error => console.error("[part21] reversal alert failed", (error as Error).message));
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
  requireSignedInPerson(principal, "Recording a late evaluation");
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

/** Human decisions need a signed-in person. Connector tokens are how agents and integrations
 *  connect, so they can capture and read but never decide (guardrail 4: scoped agent actions). */
export function requireSignedInPerson(principal: AssurancePrincipal, what: string) {
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError(`${what} needs a signed-in person. Agents and integrations connect with tokens and can't make this decision.`, 403);
}

async function alertResponsibleOfficer(auditId: string, caseId: string, title: string, stage: "recommended" | "routed" | "reversal", principal: AssurancePrincipal, reason?: string) {
  const { listAuditAlerts, persistAuditAlerts } = await import("./alerts");
  const existing = await listAuditAlerts(auditId).catch(() => []);
  const now = new Date().toISOString();
  const alert: any = {
    id: `ALERT-P21-RO-${caseId}-${stage}`,
    auditId,
    code: `P21-RO-${stage.toUpperCase()}-${caseId}`,
    severity: stage === "recommended" ? "high" : "critical",
    title: stage === "reversal" ? `Responsible Officer: reversal of a routed reportable call proposed (${caseId})` : stage === "routed" ? `Responsible Officer: reportable defect routed for sign-off (${caseId})` : `Responsible Officer: engineering recommends reportable (${caseId})`,
    narrative: stage === "reversal" ? `${title}. ${principal.actor} saved an evaluation saying 'not reportable' after the case was routed to you as reportable. Reason given: ${reason ?? "—"}. Only you can approve the reversal (rule R-RO-03). Until you do, the NRC clocks keep running: initial notification within 2 days (10 CFR 21.21(d)(3)(i)) and written notification within 30 days (10 CFR 21.21(d)(3)(ii)) of when it was routed to you.` : `${title}. ${principal.actor} ${stage === "routed" ? "verified and routed" : "recommended"} a reportable determination. Under 10 CFR 21.21(a)(3) the director or Responsible Officer must be informed within 5 working days of completing the evaluation. Once the Responsible Officer has the information, initial NRC notification is due within 2 days (10 CFR 21.21(d)(3)(i)) and the written notification within 30 days (10 CFR 21.21(d)(3)(ii)).`,
    status: "open",
    findingId: null,
    sourceIds: [caseId],
    raisedAt: now,
  };
  await persistAuditAlerts(auditId, [alert], { preserveCodes: existing.map(a => a.code) });
}

/** Proposing, co-approving or approving. Final approvals need a qualified, named person. */
export async function signOff(input: { auditId: string; caseId: string; action: Signoff["action"]; note?: unknown; viaAgent?: boolean }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (input.viaAgent) throw new AssuranceAccessError("An agent can't sign off. A person signs in and does it.", 403);
  requireSignedInPerson(principal, "Signing off");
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
    const check = evaluationCompleteness({ discoveryAt: facts.discovery?.documentedAt, interimIssuedAt: facts.interim?.issuedAt, draft, lateAcknowledged: Boolean(facts.lateAcknowledgement), discoveryCheckPending: input.action === "propose" ? false : discoveryCheckPending(facts), supplierCannotEvaluate: Boolean(facts.supplier) });
    const blocking = check.issues.filter(issue => issue.severity === "block");
    if (blocking.length) throw new AssuranceAccessError(`Not complete yet: ${blocking.map(issue => issue.message).join(" ")}`, 409);
  }
  if (input.action === "coapprove" || input.action === "approve" || input.action === "sign_reportable") requireQualifiedReviewer(principal, input.auditId);
  const role = primaryRole(principal, input.action === "propose" || input.action === "recommend_reportable" ? ["engineering"] : input.action === "coapprove" || input.action === "route_reportable" ? ["qa_lead"] : ["responsible_officer"]);
  const entry: Signoff = { action: input.action, by: principal.id, actor: principal.actor, role, at: new Date().toISOString(), note: text(input.note, 2000), evaluationRevision: draft.revision };
  facts.signoffs = [...signoffs, entry];
  if (input.action === "approve" && routedToOfficer(facts) && !(facts as any).reversal) {
    // R-RO-03: the officer approves reversing a routed reportable call, with a reason on record.
    if (text(input.note, 2000).length < 20) throw new AssuranceAccessError("Say why you approve reversing the reportable call (at least 20 characters). It goes on the record. Rule R-RO-03.", 400);
    (facts as any).reversal = { approvedAt: entry.at, by: principal.id, actor: principal.actor, reason: (draft as any).reversalReason ?? "", note: entry.note, evaluationRevision: draft.revision };
  }
  if (input.action === "route_reportable") {
    // R-RO-01 (21.21(a)(3)): QA routing it is how the Responsible Officer is informed, so the officer
    // "has the information" now. The 2-day and 30-day NRC clocks start here, whether or not the
    // officer signs today. Waiting to sign can't hold the clock.
    const evidence = (draft.evidenceIds ?? []).map(id => ({ id, kind: "evidence" as const }));
    facts.evaluation = { completedAt: draft.completedAt ?? entry.at, outcome: "reportable", basis: draft.basis ?? "", decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id, evidence };
    facts.officerReceipt = { receivedAt: entry.at, officerPersonId: "responsible_officer (routed)", routedBy: principal.actor, decisionId: `P21D-${crypto.randomUUID()}`, evidence } as any;
  }
  if (input.action === "sign_reportable") {
    // The officer confirms the reportable call. The receipt time stays the routing time.
    const evidence = (draft.evidenceIds ?? []).map(id => ({ id, kind: "evidence" as const }));
    facts.evaluation = { completedAt: draft.completedAt ?? new Date().toISOString(), outcome: "reportable", basis: draft.basis ?? "", decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id, evidence };
    const routedAt = (facts.officerReceipt as any)?.receivedAt;
    facts.officerReceipt = { receivedAt: routedAt ?? entry.at, officerPersonId: principal.personId ?? principal.id, signedAt: entry.at, decisionId: `P21D-${crypto.randomUUID()}`, evidence } as any;
  }
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, `part21.signoff_${input.action}`, { evaluationRevision: draft.revision });
  if (input.action === "recommend_reportable" || input.action === "route_reportable") await alertResponsibleOfficer(input.auditId, input.caseId, facts.title, input.action === "route_reportable" ? "routed" : "recommended", principal).catch(error => console.error("[part21] officer alert failed", (error as Error).message));
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** Close as not a substantial safety hazard: only with complete evaluation and the required sign-offs. */
export async function closeNotReportable(input: { auditId: string; caseId: string; disposition?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Closing a case");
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
  if (input.auditId) void import("./dify-runner").then(m => m.startCaseFlow(input.auditId, { observationId: (observation as any).id }, "observation captured")).catch(error => console.warn("[dify] start failed", (observation as any).id, (error as Error).message));
  return { ok: true, observation };
}

export async function listObservations(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const rows = await listDomainRecords<Observation>("observation", auditId);
  // Shop floor users see their own drafts; reviewers see all; a tenant admin sees metadata only.
  const own = ownItemsOnly(principal.roleIds, principal.isAdmin) || (!can(principal.roleIds, "discovery.record") && !principal.isAdmin && !metadataOnly(principal.roleIds));
  const visible = rows.filter(row => !own || row.capturedById === principal.id);
  return metadataOnly(principal.roleIds, principal.isAdmin) ? visible.map(row => ({ id: row.id, auditId: row.auditId, kind: row.kind, capturedBy: row.capturedBy, capturedAt: row.capturedAt, status: row.status, caseId: (row as any).caseId, text: "", documentIds: [], note: row.note } as any)) : visible;
}

/** Engineering, QA or the Responsible Officer screens an observation and records the documented discovery. */
export async function screenObservation(input: { auditId: string; observationId: string; title: unknown; documentedAt: unknown; basis: unknown; reviewerPersonId: unknown; evidence?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "discovery.record");
  requireSignedInPerson(principal, "Recording discovery");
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
  void import("./dify-runner").then(m => m.linkObservationRun(input.auditId, observation.id, created.caseId)).catch(error => console.warn("[dify] link failed", created.caseId, (error as Error).message));
  return { ok: true, caseId: created.caseId, observation };
}


// ── Notices: engineering drafts, QA prepares and verifies, the Responsible Officer signs ──
import { NOTICE_KINDS, noticeContentIssues, type NoticeKind } from "../shared/part21-notices";
import { completionChronologyIssue } from "../shared/part21-rules";

type NoticeVersion = { version: number; text: string; elements: Record<string, string>; by: string; actor: string; at: string };
type Notice = { id: string; kind: NoticeKind; versions: NoticeVersion[]; prepared?: { version: number; by: string; actor: string; at: string; note: string }; signed?: { version: number; by: string; actor: string; at: string; note: string } };

export async function draftNotice(input: { auditId: string; caseId: string; noticeId?: unknown; kind?: unknown; text?: unknown; elements?: unknown; aiAssisted?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requirePart21(principal, "notice.draft");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed.", 409);
  const notices: Notice[] = [...(facts.notices ?? [])];
  let notice = notices.find(n => n.id === input.noticeId);
  if (!notice) {
    const kind = String(input.kind ?? "") as NoticeKind;
    if (!NOTICE_KINDS[kind]) throw new AssuranceAccessError("Choose the kind of notice.", 400);
    notice = { id: `NTC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, kind, versions: [] };
    notices.push(notice);
  }
  if (notice.signed) throw new AssuranceAccessError("This notice is signed. Start a new notice for a correction.", 409);
  const elements = input.elements && typeof input.elements === "object" ? Object.fromEntries(Object.entries(input.elements as Record<string, unknown>).map(([k, v]) => [k, text(v, 4000)])) : {};
  const version: NoticeVersion = { version: notice.versions.length + 1, text: text(input.text, 20000), elements, by: principal.id, actor: principal.actor, at: new Date().toISOString(), ...(input.aiAssisted ? { aiAssisted: true } : {}) } as any;
  // A new version needs fresh preparation and sign-off; earlier versions stay on record.
  const updated: Notice = { ...notice, versions: [...notice.versions, version], prepared: undefined };
  facts.notices = notices.map(n => (n.id === notice!.id ? updated : n));
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.notice_drafted", { noticeId: updated.id, kind: updated.kind, version: version.version });
  return caseWorkView(input.auditId, input.caseId, principal);
}

async function stepNotice(input: { auditId: string; caseId: string; noticeId: unknown; note?: unknown }, principal: AssurancePrincipal, step: "prepare" | "sign") {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, step === "sign" ? "Signing a notice" : "Preparing a notice");
  requirePart21(principal, step === "sign" ? "notice.signoff" : "notice.prepare");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  const notice: Notice | undefined = (facts.notices ?? []).find((n: Notice) => n.id === input.noticeId);
  if (!notice) throw new AssuranceAccessError("Notice not found on this case.", 404);
  const latest = notice.versions[notice.versions.length - 1];
  if (!latest) throw new AssuranceAccessError("The notice has no text yet.", 409);
  if (notice.signed) throw new AssuranceAccessError("This notice is already signed.", 409);
  const issues = noticeContentIssues(notice.kind, latest.text, latest.elements);
  if (issues.length) throw new AssuranceAccessError(`The notice isn't complete: ${issues.join(" ")}`, 409);
  if (latest.by === principal.id) throw new AssuranceAccessError("Separation of duties: the person who wrote this version can't also " + (step === "sign" ? "sign" : "prepare") + " it.", 403);
  if (step === "sign") {
    if (!notice.prepared || notice.prepared.version !== latest.version) throw new AssuranceAccessError("QA must prepare and verify this version before the Responsible Officer signs it.", 409);
    if (notice.kind === "nrc_written") {
      // R-NRC-02: the 30-day written report doesn't replace the 2-day initial notification.
      const initialDone = (facts.notices ?? []).some((n: Notice) => n.kind === "nrc_initial" && n.signed) || (facts.transmissions ?? []).some((t: any) => t.branch === "nrc-initial");
      if (!initialDone) throw new AssuranceAccessError("The initial notification to the NRC Operations Center (within 2 days, 10 CFR 21.21(d)(3)(i)) isn't on file. Sign that first; the 30-day written report doesn't replace it. Rule R-NRC-02.", 409);
    }
    requireQualifiedReviewer(principal, input.auditId);
  }
  const entry = { version: latest.version, by: principal.id, actor: principal.actor, at: new Date().toISOString(), note: text(input.note, 2000) };
  const updated: Notice = step === "sign" ? { ...notice, signed: entry } : { ...notice, prepared: entry };
  facts.notices = facts.notices.map((n: Notice) => (n.id === notice.id ? updated : n));
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, step === "sign" ? "part21.notice_signed" : "part21.notice_prepared", { noticeId: notice.id, kind: notice.kind, version: latest.version });
  return caseWorkView(input.auditId, input.caseId, principal);
}
export const stepNoticeForTools = stepNotice;
export const prepareNotice = (input: { auditId: string; caseId: string; noticeId: unknown; note?: unknown }, principal: AssurancePrincipal) => stepNotice(input, principal, "prepare");
export const signNotice = (input: { auditId: string; caseId: string; noticeId: unknown; note?: unknown }, principal: AssurancePrincipal) => stepNotice(input, principal, "sign");

// ── 10 CFR 21.21(b): the supplier can't perform the evaluation (rule R-SUPP-01) ─────────────
/** QA or the Responsible Officer records that the organization can't evaluate this. The 5-working-day clock to tell purchasers starts now. */
export async function declareCannotEvaluate(input: { auditId: string; caseId: string; reason: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Recording that you can't evaluate");
  requirePart21(principal, "notice.prepare");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed.", 409);
  if (facts.supplier) throw new AssuranceAccessError("This is already recorded.", 409);
  const reason = text(input.reason, 2000);
  if (reason.length < 20) throw new AssuranceAccessError("Say why the evaluation can't be done here (at least 20 characters): for example, no access to the plant's design basis.", 400);
  facts.supplier = { determinedAt: new Date().toISOString(), reason, recipients: [], evidence: [], recordedBy: principal.actor };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.cannot_evaluate", { rule: "R-SUPP-01", citation: "10 CFR 21.21(b)" });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** Record which purchasers or affected licensees were told, and when. */
export async function recordPurchasersTold(input: { auditId: string; caseId: string; recipients: unknown; notifiedAt: unknown; evidenceIds?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Recording the notice to purchasers");
  requirePart21(principal, "notice.prepare");
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed.", 409);
  if (!facts.supplier) throw new AssuranceAccessError("Record first that you can't evaluate this (10 CFR 21.21(b)).", 409);
  const recipients = (Array.isArray(input.recipients) ? input.recipients : String(input.recipients ?? "").split(/[\n;]+/)).map(r => text(r, 300)).filter(Boolean);
  if (!recipients.length) throw new AssuranceAccessError("Name the purchasers or affected licensees who were told.", 400);
  const at = Date.parse(String(input.notifiedAt ?? ""));
  if (!Number.isFinite(at)) throw new AssuranceAccessError("Give the date and time they were told.", 400);
  const notifiedAt = new Date(at).toISOString();
  const { futureDateIssue } = await import("../shared/part21-rules");
  const future = futureDateIssue(notifiedAt, "The date purchasers were told");
  if (future) throw new AssuranceAccessError(future, 400);
  if (at < Date.parse(facts.supplier.determinedAt) - 60000) throw new AssuranceAccessError("Purchasers can't have been told about this before you determined you couldn't evaluate it.", 400);
  const evidenceIds = Array.isArray(input.evidenceIds) ? input.evidenceIds.map(String).filter(Boolean) : [];
  facts.supplier = { ...facts.supplier, notifiedAt, recipients, evidence: evidenceIds.map(id => ({ id, kind: "document" })), notifiedRecordedBy: principal.actor };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.purchasers_told", { rule: "R-SUPP-01", recipients, notifiedAt });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** Close as referred: purchasers were told and evaluate it themselves. */
export async function closeReferred(input: { auditId: string; caseId: string; disposition?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Closing a case");
  if (!can(principal.roleIds, "closure.coapprove") && !can(principal.roleIds, "closure.approve")) throw new AssuranceAccessError(denial("closure.approve"), 403);
  requireQualifiedReviewer(principal, input.auditId);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is already closed.", 409);
  if (!facts.supplier?.notifiedAt || !facts.supplier.recipients?.length) throw new AssuranceAccessError("Record which purchasers or affected licensees were told, and when, before closing it as referred (10 CFR 21.21(b)). Rule R-SUPP-01.", 409);
  facts.closure = { closedAt: new Date().toISOString(), disposition: text(input.disposition, 2000) || `Referred under 10 CFR 21.21(b) to ${facts.supplier.recipients.join(", ")}, who evaluate it.`, decisionId: `P21D-${crypto.randomUUID()}`, reviewerPersonId: principal.personId ?? principal.id, referred: true };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.closed_referred", { rule: "R-SUPP-01" });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** After final sign-off: record that the notice was actually sent. This (not the signature) satisfies the clock. */
const NOTICE_BRANCH: Record<string, string> = { interim: "interim-report", nrc_initial: "nrc-initial", nrc_written: "nrc-written", customer: "customer", supplier_inability: "supplier-notification" };
export async function recordNoticeSent(input: { auditId: string; caseId: string; noticeId: unknown; method: unknown; sentAt: unknown; recipients?: unknown; confirmation: unknown; receiptDocumentId?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Recording that a notice was sent");
  if (!can(principal.roleIds, "notice.prepare") && !can(principal.roleIds, "notice.signoff")) throw new AssuranceAccessError(denial("notice.signoff"), 403);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  const notice = (facts.notices ?? []).find((n: any) => n.id === input.noticeId);
  if (!notice) throw new AssuranceAccessError("Notice not found on this case.", 404);
  if (!notice.signed) throw new AssuranceAccessError("Only a signed notice can be sent.", 409);
  if (notice.sent) throw new AssuranceAccessError("This notice is already recorded as sent.", 409);
  const method = String(input.method ?? "");
  if (!["fax", "phone", "email", "mail", "portal"].includes(method)) throw new AssuranceAccessError("Choose how it was sent: fax, phone, email, mail or portal.", 400);
  const at = Date.parse(String(input.sentAt ?? ""));
  if (!Number.isFinite(at)) throw new AssuranceAccessError("Give the date and time it was sent.", 400);
  const sentAt = new Date(at).toISOString();
  const { futureDateIssue } = await import("../shared/part21-rules");
  const future = futureDateIssue(sentAt, "The send date");
  if (future) throw new AssuranceAccessError(future, 400);
  if (at < Date.parse(notice.signed.at) - 60000) throw new AssuranceAccessError("A notice can't be sent before the Responsible Officer signed it.", 400);
  const confirmation = text(input.confirmation, 1000);
  if (confirmation.length < 10) throw new AssuranceAccessError(method === "fax" ? "Say how receipt was confirmed: 10 CFR 21.21(d)(3)(i) asks you to call the NRC Operations Center to verify the fax arrived." : "Say how receipt was confirmed (who, reference number).", 400);
  const isNrc = ["interim", "nrc_initial", "nrc_written"].includes(notice.kind);
  const recipients = (Array.isArray(input.recipients) ? input.recipients : String(input.recipients ?? "").split(/[\n;]+/)).map(r => text(r, 300)).filter(Boolean);
  if (!isNrc && !recipients.length) throw new AssuranceAccessError("Name who it was sent to.", 400);
  const receipt = input.receiptDocumentId ? String(input.receiptDocumentId) : undefined;
  if (receipt && !(await getDomainRecordEnvelopeScoped("document", receipt, input.auditId).catch(() => null))) throw new AssuranceAccessError("The receipt document isn't in this audit.", 400);
  const branch = NOTICE_BRANCH[notice.kind];
  facts.notices = facts.notices.map((n: any) => (n.id === notice.id ? { ...n, sent: { at: sentAt, method, confirmation, by: principal.id, actor: principal.actor } } : n));
  facts.transmissions = [...(facts.transmissions ?? []), { branch, transmittedAt: sentAt, method, recipients: isNrc ? (recipients.length ? recipients : ["NRC Operations Center"]) : recipients, artifact: { id: notice.id, kind: "notice" }, ...(receipt ? { receipt: { id: receipt, kind: "document" } } : {}), confirmation, recordedBy: principal.actor }];
  if (notice.kind === "supplier_inability" && facts.supplier && !facts.supplier.notifiedAt) facts.supplier = { ...facts.supplier, notifiedAt: sentAt, recipients };
  if (notice.kind === "interim" && !facts.interim) facts.interim = { issuedAt: sentAt, expectedCompletionAt: sentAt, decisionId: `P21D-${crypto.randomUUID()}`, evidence: [{ id: notice.id, kind: "notice" }] };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.notice_sent", { noticeId: notice.id, kind: notice.kind, branch, sentAt, method });
  return caseWorkView(input.auditId, input.caseId, principal);
}

/** R-NRC-05 (21.21(d)(2)): the officer has actual knowledge the NRC was already notified in writing. Only the officer records it, with the written notice as evidence. */
export async function recordNrcAlreadyNotified(input: { auditId: string; caseId: string; documentId: unknown; description: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireSignedInPerson(principal, "Recording that the NRC already has it");
  requirePart21(principal, "reportable.sign");
  requireQualifiedReviewer(principal, input.auditId);
  const envelope = await loadCase(input.auditId, input.caseId);
  const facts: any = { ...envelope.payload };
  if (facts.closure) throw new AssuranceAccessError("The case is closed.", 409);
  if (facts.nrcAlreadyNotified) throw new AssuranceAccessError("This is already recorded.", 409);
  const documentId = text(input.documentId, 120);
  if (!documentId || !(await getDomainRecordEnvelopeScoped("document", documentId, input.auditId).catch(() => null))) throw new AssuranceAccessError("Link the written notice the NRC already received (upload it under Documents first). Rule R-NRC-05.", 400);
  const description = text(input.description, 2000);
  if (description.length < 30) throw new AssuranceAccessError("Say who notified the NRC, when, and the reference (at least 30 characters).", 400);
  facts.nrcAlreadyNotified = { at: new Date().toISOString(), by: principal.id, actor: principal.actor, documentId, description };
  await saveCase(input.auditId, input.caseId, facts, envelope.revision, principal, "part21.nrc_already_notified", { documentId, rule: "R-NRC-05" });
  return caseWorkView(input.auditId, input.caseId, principal);
}
