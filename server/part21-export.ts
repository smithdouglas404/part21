// The audit package for one Part 21 case: a single self-contained HTML page an auditor can read
// without the application. Timeline, observations, every evaluation revision, comments,
// sign-offs, deadlines, linked documents with SHA-256, and the event log.
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { listDomainRecords } from "./domain-store";
import { listAssuranceEvents } from "./event-store";
import { caseWorkView } from "./part21-hitl";
import { can, denial } from "../shared/part21-roles";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const when = (value: unknown) => (value ? new Date(String(value)).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—");

export async function exportCasePackage(auditId: string, caseId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  if (!can(principal.roleIds, "export.package")) throw new AssuranceAccessError(denial("export.package"), 403);
  const view = await caseWorkView(auditId, caseId, principal);
  const facts: any = view.facts;
  const [observations, documents, events] = await Promise.all([
    listDomainRecords<any>("observation", auditId).catch(() => []),
    listDomainRecords<any>("document", auditId).catch(() => []),
    listAssuranceEvents({ auditId, entityId: caseId, limit: 500 }).catch(() => []),
  ]);
  const linkedObs = observations.filter(o => o.caseId === caseId);
  const evidenceIds = new Set<string>([...(facts.evaluationDraft?.evidenceIds ?? []), ...linkedObs.flatMap((o: any) => o.documentIds ?? []), ...(facts.discovery?.evidence ?? []).map((e: any) => e.id)]);
  const linkedDocs = documents.filter(d => evidenceIds.has(String(d.id)) || (d.tags ?? []).includes(`case:${caseId}`));
  const d = facts.evaluationDraft ?? {};
  const rows = (items: string[][]) => items.map(cells => `<tr>${cells.map(c => `<td>${c}</td>`).join("")}</tr>`).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Part 21 audit package ${esc(caseId)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#14212b;max-width:960px;margin:32px auto;padding:0 20px}h1{font-size:24px}h2{font-size:18px;margin-top:28px;border-bottom:2px solid #14212b;padding-bottom:4px}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #c5cfd4;padding:6px 8px;text-align:left;vertical-align:top}th{background:#eef2f3}.note{color:#55656f}.flag{color:#8a1c2b;font-weight:600}</style></head><body>
<h1>Part 21 audit package — ${esc(facts.title)}</h1>
<p class="note">Audit ${esc(auditId)} · case ${esc(caseId)} · exported ${esc(when(new Date().toISOString()))} by ${esc(principal.actor)} · record revision ${esc(view.revision)}. Guidance and AI drafts are not determinations; the sign-offs below are the human decisions.</p>
<h2>Status</h2>
<table>${rows([["Closed", view.closed ? `Yes — ${esc(facts.closure?.disposition)} (${esc(when(facts.closure?.closedAt))})` : "No"], ["Discovery (10 CFR 21.3)", esc(when(facts.discovery?.documentedAt)) + " — " + esc(facts.discovery?.basis)], ["Evaluation outcome", esc(d.outcome ?? facts.evaluation?.outcome ?? "not recorded")], ["Days from discovery to evaluation", esc(view.completeness.daysToEvaluate ?? "—") + (view.completeness.late ? ' <span class="flag">over 60 days without an interim report (10 CFR 21.21(a)(2))</span>' : "")], ["Discovery recorded by", `${esc(facts.discovery?.recordedBy ?? "—")}${facts.discoveryCheck ? ` · checked by ${esc(facts.discoveryCheck.actor)} (${esc(when(facts.discoveryCheck.at))}): ${esc(facts.discoveryCheck.note)}` : ""}`], ["Late evaluation record", facts.lateAcknowledgement ? `${esc(facts.lateAcknowledgement.note)} — corrective action ${esc(facts.lateAcknowledgement.correctiveActionRef)} (${esc(facts.lateAcknowledgement.actor)}, ${esc(when(facts.lateAcknowledgement.at))})` : "—"]])}</table>
<h2>Deadlines</h2>
<table><tr><th>Step</th><th>Citation</th><th>Due</th><th>Status</th><th>Note</th></tr>${rows(view.schedule.map((s: any) => [esc(s.label), esc(s.citation), esc(when(s.dueAt)), esc(String(s.status).replace(/_/g, " ")), esc(s.explanation ?? "")]))}</table>
<h2>Raw observations (not discovery dates)</h2>
${linkedObs.length ? `<table><tr><th>ID</th><th>Captured</th><th>By</th><th>Kind</th><th>Text</th></tr>${rows(linkedObs.map((o: any) => [esc(o.id), esc(when(o.capturedAt)), esc(o.capturedBy), esc(o.kind), esc(o.text)]))}</table>` : "<p>None linked.</p>"}
<h2>Final evaluation (revision ${esc(d.revision ?? "—")})</h2>
<table>${rows([["Basic component", `${esc(d.basicComponent ?? "—")} — ${esc(d.basicComponentBasis)}`], ["Part 21 on purchase order", `${esc(d.part21OnPurchaseOrder ?? "—")} — ${esc(d.purchaseOrderRefs)}`], ["Safety function", esc(d.safetyFunction)], ["As-found data", esc(d.asFound)], ["Verification", esc(d.verification)], ["Extent of condition", esc(d.extentOfCondition)], ["Rationale", esc(d.basis)], ["Completed", esc(when(d.completedAt))], ["Written by", `${esc(d.updatedBy)} (${esc(when(d.updatedAt))})`]])}</table>
<h2>Completeness at export</h2>
${view.completeness.issues.length ? `<table><tr><th>Check</th><th>Result</th><th>Citation</th></tr>${rows(view.completeness.issues.map((i: any) => [esc(i.message), i.severity === "block" ? '<span class="flag">Blocking</span>' : "Flag", esc(i.citation)]))}</table>` : "<p>All checks pass.</p>"}
<h2>Sign-offs</h2>
${(facts.signoffs ?? []).length ? `<table><tr><th>When</th><th>Who</th><th>Role</th><th>Action</th><th>Evaluation revision</th><th>Note</th></tr>${rows(facts.signoffs.map((s: any) => [esc(when(s.at)), esc(s.actor), esc(s.role), esc(s.action.replace(/_/g, " ")), esc(s.evaluationRevision), esc(s.note)]))}</table>` : "<p>None.</p>"}
<h2>Notices (every version kept)</h2>
${(facts.notices ?? []).length ? (facts.notices as any[]).map((n: any) => `<h3>${esc(n.kind.replace(/_/g, " "))} — ${esc(n.id)}</h3><p>${n.signed ? `Signed by ${esc(n.signed.actor)} (${esc(when(n.signed.at))}) on version ${esc(n.signed.version)}` : "Not signed"}${n.prepared ? ` · prepared by ${esc(n.prepared.actor)} (${esc(when(n.prepared.at))}) on version ${esc(n.prepared.version)}` : ""}</p><table><tr><th>Version</th><th>When</th><th>By</th><th>Text</th><th>21.21(d)(4) elements</th></tr>${rows(n.versions.map((v: any) => [esc(v.version), esc(when(v.at)), esc(v.actor), esc(v.text), esc(Object.entries(v.elements ?? {}).map(([k, x]) => `(${k}) ${x}`).join(" | ") || "—")]))}</table>`).join("") : "<p>None.</p>"}
<h2>Review comments</h2>
${(facts.evaluationComments ?? []).length ? `<table><tr><th>When</th><th>Who</th><th>On revision</th><th>Comment</th></tr>${rows(facts.evaluationComments.map((c: any) => [esc(when(c.at)), esc(`${c.actor} (${c.role})`), esc(c.evaluationRevision), esc(c.text)]))}</table>` : "<p>None.</p>"}
<h2>Evaluation history (every revision kept)</h2>
<table><tr><th>Record revision</th><th>When</th><th>By</th><th>Evaluation revision</th><th>Outcome</th><th>Rationale at that revision</th><th>Checker pushback at that revision</th></tr>${rows(view.history.map((h: any) => [esc(h.revision), esc(when(h.at)), esc(h.by), esc(h.evaluationRevision ?? "—"), esc(h.outcome ?? "—"), esc(h.basis ?? "—"), esc((h.pushback ?? []).map((p: any) => p.message).join(" ") || "—")]))}</table>
<h2>Linked documents</h2>
${linkedDocs.length ? `<table><tr><th>ID</th><th>Title</th><th>Type</th><th>SHA-256</th><th>Sections</th></tr>${rows(linkedDocs.map((x: any) => [esc(x.id), esc(x.title), esc(x.mimeType), `<code>${esc(x.sha256)}</code>`, esc((x.tags ?? []).join(", "))]))}</table>` : "<p>None linked.</p>"}
<h2>Event log</h2>
<table><tr><th>When</th><th>Event</th><th>Actor</th></tr>${rows((events as any[]).map(e => [esc(when(e.occurredAt)), esc(e.type), esc(e.actor)]))}</table>
</body></html>`;
  return html;
}
