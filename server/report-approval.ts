import crypto from "node:crypto";
import { appendAssuranceEvent } from "./event-store";
import { getControlledConfiguration, listControlledConfigurationPayloads } from "./config-store";
import { getDomainRecordEnvelopeScoped, getDomainRecordScoped, listDomainRecords, upsertDomainRecord, writeDomainRecord } from "./domain-store";
import { prepareAuditReportSnapshot } from "./agentkit";
import { promoteApprovedAuditToGraph, recordFinalizedGraphSnapshot } from "./graph-projection";
import { activateRegulatoryGraphForAudit } from "./regulatory-activation";
import { listAssurancePeople } from "./people";
import { requireApprovalRule } from "./approval-rules";

type ApprovalTask = {
  approvalId: string;
  recordType: "report_approval_task";
  auditId: string;
  status: "pending" | "approved" | "declined";
  routedAt: string;
  routedBy: string;
  target: { personId: string; personName: string; personEmail: string; personaId: string; role: string; title: string; humanGate: string; focus: string[] };
  report: { reportType: "audit-readiness"; requested: boolean };
  decision?: { actor: string; note: string; decidedAt: string; reportId: string; snapshotHash: string; graphSnapshot: unknown };
};

async function resolvePersona(personaId: string) {
  const personas = await listControlledConfigurationPayloads<any>("persona");
  const match = personas.map((item) => item.payload).find((persona) => persona.id === personaId);
  if (!match) throw new Error(`Persona ${personaId} is not present in controlled configuration.`);
  return match;
}

export async function routeFinalReportApproval(auditId: string, personaId: string, routedBy: string, note = "Final report requires qualified human disposition.", person?: { id: string; name: string; email: string }) {
  if (!auditId) throw new Error("auditId is required.");
  const persona = await resolvePersona(personaId);
  const rule = await requireApprovalRule("audit_report_finalization");
  if (!rule.allowedRoleIds.includes(personaId)) throw new Error(`${persona.title} is not authorized to approve a final Part 21 report. Authorized roles: ${rule.allowedRoleIds.join(", ")}.`);
  const approvalId = `approval-${auditId.toLowerCase()}-${personaId}`;
  const existing = await getDomainRecordScoped<ApprovalTask>("report_approval_task", approvalId, auditId);
  if (existing?.status === "approved") return { ok: true, reused: true, task: existing };
  if (!person?.id || !person.name) throw new Error("A named approver from the database people directory is required.");
  const directory = await listAssurancePeople();
  const personRecord = directory.people.find(candidate => candidate.id === person.id && candidate.active);
  if (!personRecord) throw new Error(`Person ${person.id} is not an active named approver in the database directory.`);
  if (personRecord.roleId !== persona.id) throw new Error(`${personRecord.name} does not hold the ${persona.title} role required for this approval.`);
  const namedPerson = { id: personRecord.id, name: personRecord.name, email: personRecord.email };
  const task: ApprovalTask = {
    approvalId,
    recordType: "report_approval_task",
    auditId,
    status: "pending",
    routedAt: new Date().toISOString(),
    routedBy,
    target: {
      personId: namedPerson.id,
      personName: namedPerson.name,
      personEmail: namedPerson.email,
      personaId: persona.id,
      role: persona.title,
      title: persona.label,
      humanGate: persona.alertRule,
      focus: persona.focus,
    },
    report: { reportType: "audit-readiness", requested: true },
  };
  await upsertDomainRecord({ recordType: "report_approval_task", recordId: approvalId, auditId, payload: { ...task, note, authorization: { ruleId: rule.id, allowedRoleIds: rule.allowedRoleIds, separationOfDutiesRequired: rule.separationOfDutiesRequired } } });
  const event = await appendAssuranceEvent({ type: "audit_report_routed_for_approval", actor: routedBy, auditId, entityId: approvalId, payload: { approvalId, personaId, role: persona.title, personId: person.id, personName: person.name, note, humanGate: persona.alertRule, authorizationRuleId: rule.id } });
  return { ok: true, task, event };
}

export async function listReportApprovalTasks(auditId?: string) {
  return { tasks: await listDomainRecords<ApprovalTask>("report_approval_task", auditId), source: "mysql-domain-records" };
}
/**
 * Finalize an approved report without accepting a client boolean as authority.
 *
 * The routed approval task is the persisted human decision. Finalization computes the exact report
 * artifact, stores it with its SHA-256, promotes the approved audit projection into the graph, links
 * the regulatory provisions, and records the finalized graph snapshot. If any step fails the caller
 * receives an error and the approval task remains pending; no lifecycle status is fabricated.
 */
async function finalizeApprovedReport(task: ApprovalTask, actor: string, note: string) {
  const prepared = await prepareAuditReportSnapshot(task.auditId);
  const reportId = `RPT-${crypto.randomUUID().toUpperCase()}`;
  const approvedAt = new Date().toISOString();
  const graphPromotion = await promoteApprovedAuditToGraph(task.auditId, actor);
  const regulatoryActivation = await activateRegulatoryGraphForAudit(task.auditId, { force: true });
  const graphSnapshot = await recordFinalizedGraphSnapshot({
    auditId: task.auditId,
    reportId,
    snapshotHash: prepared.artifactSha256,
    actor,
  });
  const reportRecord = {
    reportId,
    recordType: "final_report",
    auditId: task.auditId,
    reportType: "audit-readiness",
    status: "approved",
    approvalTaskId: task.approvalId,
    approvedBy: actor,
    approvedAt,
    artifactSha256: prepared.artifactSha256,
    artifact: prepared.artifact,
    note,
    graphPromotion,
    regulatoryActivation,
    graphSnapshot,
  };
  await writeDomainRecord(
    { recordType: "final_report", recordId: reportId, auditId: task.auditId, payload: reportRecord },
    { expectedRevision: 0, actor, createOnly: true },
  );
  return {
    ok: true,
    reportId,
    auditId: task.auditId,
    artifactSha256: prepared.artifactSha256,
    approvedAt,
    graphPromotion,
    regulatoryActivation,
    graphSnapshot,
    lifecycle: {
      reportStatus: "approved",
      hashStatus: "sha256_recorded",
      repositoryStatus: "stored_in_mysql_domain_repository",
      graphStatus: "approved_snapshot_promoted",
    },
  };
}
export async function approveRoutedFinalReport(approvalId: string, actor: string, note: string, personId?: string, auditId?: string) {
  if (!actor.trim()) throw new Error("An approving actor is required.");
  if (!note.trim()) throw new Error("An approval note is required.");
  if (!auditId?.trim()) throw new Error("auditId is required to approve a scoped report task.");
  const task = await getDomainRecordScoped<ApprovalTask>("report_approval_task", approvalId, auditId);
  if (!task) throw new Error(`Approval task ${approvalId} was not found in the database.`);
  if (task.status !== "pending") throw new Error(`Approval task ${approvalId} is already ${task.status}.`);
  const assigned = personId ? String(personId) === String(task.target.personId) : actor.trim().toLowerCase() === task.target.personName.trim().toLowerCase();
  if (!assigned) throw new Error("Only the assigned named approver may approve this report.");
  if (actor.trim().toLowerCase() === task.routedBy.trim().toLowerCase()) throw new Error("Separation-of-duties violation: the auditor who routed the report cannot approve their own work.");
  const qualified = await getControlledConfiguration<any>("persona", task.target.personaId);
  if (!qualified.payload) throw new Error("The routed persona is no longer available in controlled configuration.");
  const rule = await requireApprovalRule("audit_report_finalization");
  if (!rule.allowedRoleIds.includes(task.target.personaId)) throw new Error(`${task.target.role} is not authorized to approve a final Part 21 report.`);
  const finalization = await finalizeApprovedReport(task, actor, note);
  const decidedAt = new Date().toISOString();
  const completed: ApprovalTask = { ...task, status: "approved", decision: { actor, note, decidedAt, reportId: finalization.reportId, snapshotHash: finalization.artifactSha256, graphSnapshot: finalization.graphSnapshot } };
  const envelope = await getDomainRecordEnvelopeScoped<ApprovalTask>("report_approval_task", approvalId, task.auditId);
  await writeDomainRecord(
    { recordType: "report_approval_task", recordId: approvalId, auditId: task.auditId, payload: completed },
    { expectedRevision: envelope?.revision ?? 1, actor },
  );
  const event = await appendAssuranceEvent({ type: "audit_report_approval_completed", actor, auditId: task.auditId, entityId: approvalId, payload: { approvalId, reportId: finalization.reportId, snapshotHash: finalization.artifactSha256, graphSnapshot: finalization.graphSnapshot, humanGate: task.target.role, note, databaseRecord: true } });
  return {
    ok: true,
    approval: completed,
    finalization,
    event,
    lifecycle: {
      reportStatus: "approved",
      hashStatus: "sha256_recorded",
      repositoryStatus: "stored_in_mysql_domain_repository",
      graphStatus: "approved_snapshot_promoted",
      completionStatus: "completed",
      separationOfDuties: { routedBy: task.routedBy, approvedBy: actor, assignedPerson: task.target.personName, enforced: true },
    },
  };
}
