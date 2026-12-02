import { randomUUID } from "node:crypto";
import { assertAuditPermission, type AssurancePrincipal } from "./access-control";
import {
  getDomainRecordEnvelopeScoped,
  getPersonRecord,
  listDomainRecords,
  writeDomainRecordWithEvent,
} from "./domain-store";
import { getLatestControlledConfiguration, listControlledConfigurationPayloads } from "./config-store";

/**
 * Part 21 operations records.
 *
 * The application's domain store is the system of record. Every operation below
 * writes a revisioned domain record and an assurance event in one transaction.
 * There is no fixture, in-memory fallback or invented approval.
 */
export const OPERATION_RECORD_TYPES = [
  "audit_program",
  "checklist",
  "evaluation",
  "notification",
  "procurement_review",
  "cgd_package",
  "independent_review",
  "stage_instance",
  "stage_gate",
  "inspection_readiness",
  "design_change",
] as const;

export type OperationRecordType = (typeof OPERATION_RECORD_TYPES)[number];

export const OPERATION_LABELS: Record<OperationRecordType, string> = {
  audit_program: "Audit program",
  checklist: "Checklist",
  evaluation: "Deviation evaluation",
  notification: "NRC notification package",
  procurement_review: "Procurement flowdown review",
  cgd_package: "Commercial-grade dedication package",
  independent_review: "Independent review",
  stage_instance: "Stage instance",
  stage_gate: "Stage gate decision",
  inspection_readiness: "Inspection readiness workbook",
  design_change: "Design-change screen",
};

const PREFIX: Record<OperationRecordType, string> = {
  audit_program: "AP",
  checklist: "CHK",
  evaluation: "EVAL",
  notification: "NTF",
  procurement_review: "PRC",
  cgd_package: "CGD",
  independent_review: "IR",
  stage_instance: "STG",
  stage_gate: "GATE",
  inspection_readiness: "INS",
  design_change: "DCR",
};

const CREATE_REQUIRED: Record<OperationRecordType, string[]> = {
  audit_program: ["title", "auditee", "scope"],
  checklist: ["programId", "title"],
  evaluation: ["caseId", "component", "discoveryDate"],
  notification: ["evaluationId"],
  procurement_review: ["poNumber"],
  cgd_package: ["itemId"],
  independent_review: ["subjectType", "subjectId", "reviewerPersonId", "reviewerRole"],
  stage_instance: ["stage"],
  stage_gate: ["stage", "decision"],
  inspection_readiness: ["title"],
  design_change: ["changeId"],
};

const DEFAULT_STATUS: Record<OperationRecordType, string> = {
  audit_program: "draft",
  checklist: "draft",
  evaluation: "in_progress",
  notification: "draft",
  procurement_review: "draft",
  cgd_package: "draft",
  independent_review: "assigned",
  stage_instance: "not_started",
  stage_gate: "pending",
  inspection_readiness: "draft",
  design_change: "draft",
};

const REVIEWER_ROLES = ["independent_reviewer", "quality", "manager", "legal", "responsible_officer"];
const NOTIFICATION_APPROVER_ROLES = ["responsible_officer", "quality", "manager", "legal"];

export function assertReviewerAuthorization(input: {
  reviewerRole: string;
  personRole: string;
  reviewerPrincipalId: string;
  principalId: string;
  subjectOwnerIds?: string[];
}) {
  if (!REVIEWER_ROLES.includes(input.reviewerRole)) throw new Error(`Reviewer role must be one of: ${REVIEWER_ROLES.join(", ")}.`);
  if (input.personRole !== input.reviewerRole) throw new Error(`The assigned reviewer holds role ${input.personRole || "none"}, not the requested reviewer role ${input.reviewerRole}.`);
  if (input.reviewerPrincipalId && input.reviewerPrincipalId === input.principalId) throw new Error("Segregation of duties: the reviewer cannot be the person who created or owns the subject record.");
  if (input.reviewerPrincipalId && (input.subjectOwnerIds ?? []).includes(input.reviewerPrincipalId)) throw new Error("Segregation of duties: the reviewer cannot be the creator, owner or assignee of the subject record.");
}

export function assertNotificationApprover(input: {
  approvedBy: string;
  principalId: string;
  isAdmin: boolean;
  approver?: { active?: boolean; status?: string; roleId?: string } | null;
}) {
  if (!input.approver) throw new Error(`The named approver ${input.approvedBy} is not a person in the controlled directory.`);
  if (input.approver.active === false || (input.approver.status && input.approver.status !== "active")) throw new Error("The named approver is not active in the controlled directory.");
  if (!NOTIFICATION_APPROVER_ROLES.includes(String(input.approver.roleId ?? ""))) {
    throw new Error(`The named approver holds role ${input.approver.roleId || "none"}, which is not authorized to approve a Part 21 notification.`);
  }
  if (!input.isAdmin && input.approvedBy !== input.principalId) {
    throw new Error("The named approver must be the signed-in principal; another person's approval cannot be recorded on their behalf.");
  }
}

export function isOperationRecordType(value: unknown): value is OperationRecordType {
  return typeof value === "string" && (OPERATION_RECORD_TYPES as readonly string[]).includes(value);
}

export function requireOperationRecordType(value: unknown): OperationRecordType {
  if (!isOperationRecordType(value)) throw new Error(`Unknown Part 21 operation record type: ${String(value)}`);
  return value;
}

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : value == null ? fallback : String(value);
}

function requiredText(value: unknown, name: string) {
  const result = text(value);
  if (!result) throw new Error(`${name} is required.`);
  return result;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function sanitize(input: Record<string, unknown>) {
  const blocked = new Set(["recordType", "recordId", "revision", "createdAt", "updatedAt", "createdBy", "updatedBy"]);
  return Object.fromEntries(Object.entries(input).filter(([key]) => !blocked.has(key)));
}

function validateCreate(type: OperationRecordType, payload: Record<string, unknown>) {
  for (const field of CREATE_REQUIRED[type]) {
    if (field === "stage") {
      if (!Number.isInteger(Number(payload.stage)) || Number(payload.stage) < 1 || Number(payload.stage) > 11) throw new Error("stage must be an integer from 1 to 11.");
    } else if (!text(payload[field])) {
      throw new Error(`${field} is required for ${OPERATION_LABELS[type]}.`);
    }
  }
  if (type === "evaluation") {
    const gates = objectValue(payload.gates);
    if (Object.keys(gates).length === 0) throw new Error("At least one G1-G10 evaluation gate is required. Do not create an empty evaluation.");
  }
  if (type === "notification") {
    const elements = objectValue(payload.elements);
    if (Object.keys(elements).length === 0) throw new Error("21.21(d)(4) element completeness is required. Do not create an empty notification package.");
  }
  if (type === "stage_gate") {
    if (!["approve", "reject"].includes(text(payload.decision))) throw new Error("Stage gate decision must be approve or reject.");
  }
}

export type OperationRecord = Record<string, unknown> & {
  id: string;
  auditId: string;
  recordType: OperationRecordType;
  title: string;
  status: string;
  revision?: number;
  updatedAt?: string;
};

export async function listOperations(auditId: string, type?: OperationRecordType) {
  if (!auditId) throw new Error("auditId is required.");
  const types = type ? [type] : OPERATION_RECORD_TYPES;
  const records: Record<string, OperationRecord[]> = {};
  for (const recordType of types) {
    const rows = await listDomainRecords<Record<string, unknown>>(recordType, auditId);
    const withRevisions = await Promise.all(rows.map(async row => {
      const recordId = String(row.id ?? "");
      const envelope = recordId ? await getDomainRecordEnvelopeScoped<Record<string, unknown>>(recordType, recordId, auditId) : null;
      return { ...row, id: recordId, auditId, recordType, revision: envelope?.revision ?? 0, title: String(row.title ?? OPERATION_LABELS[recordType]), status: String(row.status ?? "draft") } as OperationRecord;
    }));
    records[recordType] = withRevisions.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
  }
  const counts = Object.fromEntries(Object.entries(records).map(([key, value]) => [key, value.length]));
  return { source: "mysql-domain-records", auditId, recordTypes: OPERATION_RECORD_TYPES, labels: OPERATION_LABELS, counts, records };
}

export async function getOperation(auditId: string, type: OperationRecordType, recordId: string) {
  const envelope = await getDomainRecordEnvelopeScoped<Record<string, unknown>>(type, recordId, auditId);
  if (!envelope) throw new Error(`${OPERATION_LABELS[type]} ${recordId} is not available in audit ${auditId}.`);
  return { source: "mysql-domain-records", auditId, recordType: type, record: { ...envelope.payload, id: recordId, auditId, recordType: type, revision: envelope.revision, updatedAt: envelope.updatedAt } };
}

export async function saveOperation(input: Record<string, unknown>, principal: AssurancePrincipal) {
  const auditId = requiredText(input.auditId, "auditId");
  const type = requireOperationRecordType(input.recordType ?? input.type);
  assertAuditPermission(principal, auditId, true);
  const existingId = text(input.recordId ?? input.id);
  const existing = existingId ? await getDomainRecordEnvelopeScoped<Record<string, unknown>>(type, existingId, auditId) : null;
  if (existingId && !existing) throw new Error(`${OPERATION_LABELS[type]} ${existingId} does not exist in audit ${auditId}.`);
  const expectedRevision = input.expectedRevision === undefined ? existing?.revision ?? 0 : Number(input.expectedRevision);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("expectedRevision must be a nonnegative integer.");
  if (existing && expectedRevision !== existing.revision) throw new Error(`Revision conflict: expected ${expectedRevision}, found ${existing.revision}. Reload before writing.`);

  const clean = sanitize(input);
  if (!existing) validateCreate(type, clean);
  const recordId = existingId || `${PREFIX[type]}-${auditId}-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const previous = existing?.payload ?? {};
  const payload: Record<string, unknown> = {
    ...previous,
    ...clean,
    id: recordId,
    auditId,
    recordType: type,
    title: text(clean.title ?? previous.title, OPERATION_LABELS[type]),
    status: text(clean.status ?? previous.status, DEFAULT_STATUS[type]),
    createdAt: text(previous.createdAt, now),
    createdBy: text(previous.createdBy, principal.id),
    updatedAt: now,
    updatedBy: principal.id,
  };
  if (type === "stage_instance" && !payload.governorSkillId) throw new Error("governorSkillId is required for a stage instance.");
  if (type === "stage_gate" && !payload.rationale) throw new Error("A gate decision requires a written rationale.");
  if (type === "independent_review" && (!existing || payload.reviewerRole)) {
    const reviewer = await getPersonRecord<Record<string, unknown>>(String(payload.reviewerPersonId));
    if (!reviewer) throw new Error(`Reviewer ${String(payload.reviewerPersonId)} is not a named person in the controlled directory.`);
    if (reviewer.active === false || (reviewer.status && String(reviewer.status) !== "active")) throw new Error("The assigned reviewer is not active in the controlled directory.");
    const reviewerRole = text(payload.reviewerRole);
    const reviewerPrincipalId = String(reviewer.principalId ?? reviewer.id ?? "");
    let subjectOwnerIds: string[] = [];
    if (payload.subjectType && payload.subjectId) {
      const subject = await getDomainRecordEnvelopeScoped<Record<string, unknown>>(String(payload.subjectType), String(payload.subjectId), auditId);
      if (!subject) throw new Error(`Review subject ${String(payload.subjectType)} ${String(payload.subjectId)} does not exist in this audit.`);
      subjectOwnerIds = [subject.payload.createdBy, subject.payload.updatedBy, subject.payload.ownerId, subject.payload.ownerPersonId, subject.payload.assignedTo]
        .map(value => String(value ?? ""))
        .filter(Boolean);
    }
    assertReviewerAuthorization({ reviewerRole, personRole: text(reviewer.roleId), reviewerPrincipalId, principalId: principal.id, subjectOwnerIds });
  }

  const result = await writeDomainRecordWithEvent(
    { recordType: type, recordId, auditId, payload },
    { expectedRevision, actor: principal.id, createOnly: !existing },
    {
      id: `EVT-${randomUUID()}`,
      type: existing ? `${type}.updated` : `${type}.created`,
      actor: principal.id,
      auditId,
      entityId: recordId,
      payload: { recordType: type, recordId, status: payload.status, title: payload.title, revision: expectedRevision + 1 },
    },
  );
  return {
    source: "mysql-domain-records",
    auditId,
    recordType: type,
    record: { ...payload, revision: result.record.revision },
    event: result.event,
    humanReviewRequired: true,
  };
}

export const OPERATION_TRANSITIONS: Record<OperationRecordType, Record<string, string[]>> = {
  audit_program: { draft: ["active", "cancelled"], active: ["completed", "cancelled"], completed: [], cancelled: [] },
  checklist: { draft: ["active", "cancelled"], active: ["completed", "cancelled"], completed: [], cancelled: [] },
  evaluation: { in_progress: ["draft_determination", "blocked", "cancelled"], draft_determination: ["review", "blocked"], review: ["approved", "returned"], returned: ["in_progress", "draft_determination"], approved: [], blocked: ["in_progress", "cancelled"], cancelled: [] },
  notification: { draft: ["element_review", "cancelled"], element_review: ["responsible_officer_review", "returned"], returned: ["draft", "element_review"], responsible_officer_review: ["approved", "returned"], approved: ["submitted"], submitted: [], cancelled: [] },
  procurement_review: { draft: ["in_review", "cancelled"], in_review: ["completed", "returned"], returned: ["draft", "in_review"], completed: [], cancelled: [] },
  cgd_package: { draft: ["in_review", "cancelled"], in_review: ["accepted", "rejected", "returned"], returned: ["draft", "in_review"], accepted: [], rejected: [], cancelled: [] },
  independent_review: { assigned: ["in_review", "cancelled"], in_review: ["accepted", "accepted_with_comments", "rejected"], accepted: [], accepted_with_comments: ["closed"], rejected: ["closed"], closed: [], cancelled: [] },
  stage_instance: { not_started: ["in_progress", "blocked"], in_progress: ["evidence_pending", "gate_pending", "blocked"], evidence_pending: ["gate_pending", "blocked"], gate_pending: ["complete", "returned"], returned: ["in_progress", "evidence_pending"], complete: [], blocked: ["in_progress", "not_started"] },
  stage_gate: { pending: ["approve", "reject"], approve: [], reject: [] },
  inspection_readiness: { draft: ["in_progress", "cancelled"], in_progress: ["completed", "cancelled"], completed: [], cancelled: [] },
  design_change: { draft: ["screening", "cancelled"], screening: ["part21_impact", "no_impact"], part21_impact: ["evaluation_required", "closed"], no_impact: ["closed"], evaluation_required: ["closed"], closed: [], cancelled: [] },
};

export async function transitionOperation(input: Record<string, unknown>, principal: AssurancePrincipal) {
  const auditId = requiredText(input.auditId, "auditId");
  const type = requireOperationRecordType(input.recordType ?? input.type);
  const recordId = requiredText(input.recordId ?? input.id, "recordId");
  const action = requiredText(input.action ?? input.status, "action");
  assertAuditPermission(principal, auditId, true);
  const current = await getDomainRecordEnvelopeScoped<Record<string, unknown>>(type, recordId, auditId);
  if (!current) throw new Error(`${OPERATION_LABELS[type]} ${recordId} does not exist.`);
  const status = text(current.payload.status, DEFAULT_STATUS[type]);
  const allowed = OPERATION_TRANSITIONS[type][status] ?? [];
  if (!allowed.includes(action)) throw new Error(`Transition ${status} -> ${action} is not allowed for ${OPERATION_LABELS[type]}. Allowed: ${allowed.join(", ") || "none"}.`);
  if (type === "independent_review" && ["accepted", "accepted_with_comments", "rejected"].includes(action)) {
    const rounds = arrayValue(current.payload.rounds);
    if (!rounds.length) throw new Error("A final independent-review disposition requires at least one recorded review round.");
    if (["accepted_with_comments", "rejected"].includes(action) && !text(current.payload.comments)) {
      throw new Error("A conditional acceptance or rejection requires written reviewer comments.");
    }
  }
  if (type === "notification" && action === "approved") {
    if (!principal.isAdmin && !NOTIFICATION_APPROVER_ROLES.some(role => (principal.roleIds ?? []).includes(role))) {
      throw new Error(`Notification approval requires one of these roles: ${NOTIFICATION_APPROVER_ROLES.join(", ")}.`);
    }
    if (!text(current.payload.approvedBy) || !text(current.payload.approvalRationale)) {
      throw new Error("Notification approval requires the named responsible officer and a written approval rationale on the record.");
    }
    const approvedBy = text(current.payload.approvedBy);
    const approver = await getPersonRecord<Record<string, unknown>>(approvedBy);
    assertNotificationApprover({ approvedBy, principalId: principal.id, isAdmin: Boolean(principal.isAdmin), approver: approver as any });
  }
  if (type === "notification" && action === "submitted") {
    if (!text(current.payload.submissionEvidence) || !text(current.payload.purchaserNotification)) {
      throw new Error("Notification submission requires both the transmission evidence and the purchaser notification record.");
    }
  }
  return saveOperation({ ...current.payload, auditId, recordType: type, recordId, status: action, expectedRevision: current.revision, transitionNote: text(input.note) }, principal);
}

export type MethodStage = {
  stage: number;
  id: string;
  title: string;
  phase: string;
  governorSkillId: string;
  humanGate: { gateId: string; label: string; decision: string; eligibleRoles: string[]; segregationOfDuties: boolean };
  requiredEvidence?: string[];
};

export async function methodStages(): Promise<{ method: any; stages: MethodStage[] }> {
  const method = await getLatestControlledConfiguration<any>("method", "part21-audit-method");
  return { method, stages: (method.payload.stages ?? []) as MethodStage[] };
}

async function stageInstance(auditId: string, stage: MethodStage) {
  const records = await listDomainRecords<Record<string, unknown>>("stage_instance", auditId);
  return records.find(record => Number(record.stage) === stage.stage) ?? null;
}

export async function listStages(auditId: string) {
  const { method, stages } = await methodStages();
  const [instances, gates, activeSkills] = await Promise.all([
    listDomainRecords<Record<string, unknown>>("stage_instance", auditId),
    listDomainRecords<Record<string, unknown>>("stage_gate", auditId),
    listControlledConfigurationPayloads<any>("skill"),
  ]);
  const activeGovernorIds = new Set(activeSkills.map(skill => String(skill.configId)));
  const rows = stages.map(stage => {
    const instance = instances.find(item => Number(item.stage) === stage.stage) ?? null;
    const stageGates = gates.filter(item => Number(item.stage) === stage.stage).sort((a, b) => String(b.decidedAt ?? "").localeCompare(String(a.decidedAt ?? "")));
    return {
      ...stage,
      instance,
      gates: stageGates,
      status: String(instance?.status ?? "not_started"),
      evidenceDecisions: arrayValue(instance?.evidenceDecisions),
      gateDecision: stageGates[0] ?? null,
      governorBound: Boolean(instance?.governorSkillId),
      phaseCardBypassed: Boolean(instance?.governorSkillId),
      stageBinding: {
        instanceId: instance ? String(instance.id ?? "") : null,
        governorSkillId: instance ? String(instance.governorSkillId ?? "") : null,
        governorMatchesMethod: Boolean(instance) && String(instance?.governorSkillId ?? "") === stage.governorSkillId,
        governorActive: activeGovernorIds.has(stage.governorSkillId),
        bindingSource: instance ? "stage_instance" : "method_only",
        resolution: instance
          ? activeGovernorIds.has(stage.governorSkillId)
            ? "The phase card is a phase-level work surface. This stage instance binds the actual active governor, so a phase-card skill label does not gate this stage."
            : `The stage instance binds ${stage.governorSkillId}, but that governor is not an active controlled skill. A qualified reviewer must activate it before the stage can start.`
          : "No stage instance binds this governor yet. Initialize the stage record before treating the stage as executable.",
      },
    };
  });
  const completed = rows.filter(row => row.status === "complete").length;
  const gatePending = rows.filter(row => row.status === "gate_pending").length;
  return {
    source: "mysql-domain-records+controlled-method",
    auditId,
    method: { configId: method.configId, version: method.version, status: method.status },
    stages: rows,
    counts: { total: rows.length, complete: completed, gatePending, notStarted: rows.filter(row => row.status === "not_started").length },
    note: "Stage instances are separate from phase cards. A stage instance binds the actual stage governor; a phase card is a phase-level work surface.",
  };
}

export async function initializeStages(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, true);
  const { stages } = await methodStages();
  const existing = await listDomainRecords<Record<string, unknown>>("stage_instance", auditId);
  const created: string[] = [];
  for (const stage of stages) {
    if (existing.some(item => Number(item.stage) === stage.stage)) continue;
    const result = await saveOperation({
      auditId,
      recordType: "stage_instance",
      title: `Stage ${stage.stage} — ${stage.title}`,
      stage: stage.stage,
      stageId: stage.id,
      phase: stage.phase,
      governorSkillId: stage.governorSkillId,
      gateId: stage.humanGate.gateId,
      status: "not_started",
      evidenceDecisions: [],
      requiredEvidence: stage.requiredEvidence ?? [],
    }, principal);
    created.push(String((result.record as any).id));
  }
  return { ...(await listStages(auditId)), created };
}

export async function startStage(auditId: string, stageNumber: number, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, true);
  const { stages } = await methodStages();
  const stage = stages.find(item => item.stage === stageNumber);
  if (!stage) throw new Error(`Stage ${stageNumber} is not in the controlled method.`);
  const activeSkills = await listControlledConfigurationPayloads<any>("skill");
  if (!activeSkills.some(skill => String(skill.configId) === stage.governorSkillId)) {
    throw new Error(`Stage ${stageNumber} governor ${stage.governorSkillId} is not an active controlled skill. A qualified reviewer must activate the governor before the stage can start.`);
  }
  let instance = await stageInstance(auditId, stage);
  if (!instance) {
    const initialized = await initializeStages(auditId, principal);
    instance = (initialized.stages.find(item => item.stage === stageNumber)?.instance ?? null) as any;
  }
  if (!instance) throw new Error(`Stage ${stageNumber} could not be initialized.`);
  if (String(instance.status) === "complete") throw new Error(`Stage ${stageNumber} is already complete.`);
  return saveOperation({
    ...instance,
    auditId,
    recordType: "stage_instance",
    recordId: instance.id,
    expectedRevision: (await getDomainRecordEnvelopeScoped("stage_instance", String(instance.id), auditId))?.revision,
    status: "in_progress",
    startedAt: instance.startedAt ?? new Date().toISOString(),
    startedBy: instance.startedBy ?? principal.id,
  }, principal);
}

export async function recordStageEvidence(input: Record<string, unknown>, principal: AssurancePrincipal) {
  const auditId = requiredText(input.auditId, "auditId");
  const stageNumber = Number(input.stage);
  const evidenceId = requiredText(input.evidenceId, "evidenceId");
  const decision = requiredText(input.decision ?? "accepted", "decision");
  if (!["accepted", "rejected", "requested"].includes(decision)) throw new Error("Evidence decision must be accepted, rejected or requested.");
  assertAuditPermission(principal, auditId, true);
  const evidence = await getDomainRecordEnvelopeScoped<Record<string, unknown>>("evidence", evidenceId, auditId);
  if (!evidence) throw new Error(`Evidence ${evidenceId} is not registered in audit ${auditId}.`);
  const { stages } = await methodStages();
  const stage = stages.find(item => item.stage === stageNumber);
  if (!stage) throw new Error(`Stage ${stageNumber} is not in the controlled method.`);
  let instance = await stageInstance(auditId, stage);
  if (!instance) {
    await initializeStages(auditId, principal);
    instance = await stageInstance(auditId, stage);
  }
  if (!instance) throw new Error(`Stage ${stageNumber} could not be initialized.`);
  const envelope = await getDomainRecordEnvelopeScoped<Record<string, unknown>>("stage_instance", String(instance.id), auditId);
  if (!envelope) throw new Error(`Stage ${stageNumber} record is unavailable.`);
  const decisions = arrayValue(instance.evidenceDecisions).filter((item: any) => String(item.evidenceId) !== evidenceId);
  decisions.push({ evidenceId, decision, rationale: text(input.rationale), decidedBy: principal.id, decidedAt: new Date().toISOString(), evidenceRevision: evidence.revision });
  const result = await saveOperation({
    ...instance,
    auditId,
    recordType: "stage_instance",
    recordId: instance.id,
    expectedRevision: envelope.revision,
    evidenceDecisions: decisions,
    status: instance.status === "not_started" ? "evidence_pending" : instance.status,
  }, principal);
  return { ...result, evidence: { id: evidenceId, revision: evidence.revision }, stage: stageNumber };
}

export async function decideStageGate(input: Record<string, unknown>, principal: AssurancePrincipal) {
  const auditId = requiredText(input.auditId, "auditId");
  const stageNumber = Number(input.stage);
  const decision = requiredText(input.decision, "decision");
  if (!["approve", "reject"].includes(decision)) throw new Error("Gate decision must be approve or reject.");
  const rationale = requiredText(input.rationale, "rationale");
  assertAuditPermission(principal, auditId, true);
  const { stages } = await methodStages();
  const stage = stages.find(item => item.stage === stageNumber);
  if (!stage) throw new Error(`Stage ${stageNumber} is not in the controlled method.`);
  const instance = await stageInstance(auditId, stage);
  if (!instance) throw new Error(`Start stage ${stageNumber} before deciding its gate.`);
  const envelope = await getDomainRecordEnvelopeScoped<Record<string, unknown>>("stage_instance", String(instance.id), auditId);
  if (!envelope) throw new Error(`Stage ${stageNumber} record is unavailable.`);
  const eligible = stage.humanGate.eligibleRoles ?? [];
  const roles = principal.roleIds ?? [];
  const roleMatch = principal.isAdmin || eligible.some(role => roles.includes(role));
  if (!roleMatch) throw new Error(`Gate ${stage.humanGate.gateId} requires one of these roles: ${eligible.join(", ")}.`);
  const segregationSatisfied = principal.id !== String(instance.startedBy ?? "");
  if (stage.humanGate.segregationOfDuties && !segregationSatisfied && !principal.isAdmin) throw new Error(`Gate ${stage.humanGate.gateId} requires segregation of duties: the person who started the stage cannot approve it.`);
  const gate = await saveOperation({
    auditId,
    recordType: "stage_gate",
    title: `${stage.humanGate.gateId} — ${decision}`,
    stage: stageNumber,
    gateId: stage.humanGate.gateId,
    decision,
    rationale,
    status: decision,
    evidenceIds: arrayValue(input.evidenceIds),
    decidedBy: principal.id,
    decidedAt: new Date().toISOString(),
    eligibleRoles: eligible,
    segregationSatisfied,
    segregationOverride: principal.isAdmin && !segregationSatisfied,
  }, principal);
  const nextStatus = decision === "approve" ? "complete" : "returned";
  const updated = await saveOperation({
    ...instance,
    auditId,
    recordType: "stage_instance",
    recordId: instance.id,
    expectedRevision: envelope.revision,
    status: nextStatus,
    gateDecisionId: (gate.record as any).id,
    gateDecision: decision,
    completedAt: decision === "approve" ? new Date().toISOString() : instance.completedAt ?? null,
  }, principal);
  return { source: "mysql-domain-records", auditId, stage: stageNumber, gate: gate.record, instance: updated.record, segregationSatisfied };
}

export async function programDashboard(auditId: string) {
  const [operations, stages, portfolio] = await Promise.all([
    listOperations(auditId),
    listStages(auditId),
    (await import("./domain-store")).getDomainPortfolio(auditId),
  ]);
  const records = operations.records;
  const findings = (portfolio.findings ?? []) as any[];
  const evidence = (portfolio.evidence ?? []) as any[];
  const evaluations = records.evaluation ?? [];
  const notifications = records.notification ?? [];
  const checklists = records.checklist ?? [];
  const reviews = records.independent_review ?? [];
  const procurement = records.procurement_review ?? [];
  const cgd = records.cgd_package ?? [];
  const approvedEvaluations = evaluations.filter(item => String(item.status) === "approved").length;
  const submittedNotifications = notifications.filter(item => String(item.status) === "submitted").length;
  const completedChecklists = checklists.filter(item => String(item.status) === "completed").length;
  const acceptedReviews = reviews.filter(item => ["accepted", "accepted_with_comments"].includes(String(item.status))).length;
  const tiles = [
    { id: "evaluations", label: "Evaluations", value: evaluations.length, detail: `${approvedEvaluations} approved`, source: "part21_domain_records:record_type=evaluation", drill: "evaluation" },
    { id: "notifications", label: "Notification packages", value: notifications.length, detail: `${submittedNotifications} submitted`, source: "part21_domain_records:record_type=notification", drill: "notification" },
    { id: "checklists", label: "Checklists", value: checklists.length, detail: `${completedChecklists} completed`, source: "part21_domain_records:record_type=checklist", drill: "checklist" },
    { id: "independentReviews", label: "Independent reviews", value: reviews.length, detail: `${acceptedReviews} accepted`, source: "part21_domain_records:record_type=independent_review", drill: "independent_review" },
    { id: "procurement", label: "Procurement reviews", value: procurement.length, detail: "PO clause and flowdown records", source: "part21_domain_records:record_type=procurement_review", drill: "procurement_review" },
    { id: "cgd", label: "CGD packages", value: cgd.length, detail: "Critical-characteristic records", source: "part21_domain_records:record_type=cgd_package", drill: "cgd_package" },
    { id: "findings", label: "Findings", value: findings.length, detail: "Audit-wide finding records", source: "part21_domain_records:record_type=finding", drill: "finding" },
    { id: "evidence", label: "Evidence", value: evidence.length, detail: "Registered evidence records", source: "part21_domain_records:record_type=evidence", drill: "evidence" },
    { id: "stages", label: "Stages complete", value: `${stages.counts.complete} / ${stages.counts.total}`, detail: `${stages.counts.gatePending} gate pending`, source: "part21_domain_records:record_type=stage_instance", drill: "stages" },
  ];
  return {
    source: "mysql-domain-records",
    auditId,
    tiles,
    records: { evaluations, notifications, checklists, reviews, procurement, cgd },
    stages: stages.counts,
    note: "Every tile names its source record type. No readiness percentage is used as a substitute for Part 21 program compliance.",
    humanReviewRequired: true,
  };
}

export const PART21_SECTION_NUMBERS = Array.from({ length: 62 }, (_, index) => `21.${index + 1}`);

function mentionsSection(value: unknown, section: string) {
  const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^0-9])${escaped}(?![0-9])`, "i").test(String(value ?? ""));
}

export async function rulesReference(auditId: string) {
  const [snapshots, method, operations, coverage] = await Promise.all([
    (await import("./regulatory-source")).listSourceSnapshots(),
    methodStages(),
    listOperations(auditId),
    getLatestControlledConfiguration<{ sections: Array<{ section: string; title: string; disposition: string; rationale: string }> }>("regulatory_baseline", "part21-coverage-appendix"),
  ]);
  const part21 = snapshots.find(snapshot => String(snapshot.sourceId).includes("part-21")) ?? snapshots[0];
  const appendixB = snapshots.find(snapshot => String(snapshot.sourceId).includes("appendix-b"));
  const provisions = (part21?.provisions ?? []) as any[];
  const appendixProvisions = (appendixB?.provisions ?? []) as any[];
  const checklistLines = (operations.records.checklist ?? []).flatMap(item => arrayValue(item.lines) as any[]);
  const stages = method.stages;
  const sectionRows = coverage.payload.sections.map(entry => {
    const section = String(entry.section);
    const provision = provisions.find(item => String(item.id) === `10-cfr:${section}` || mentionsSection(item.citation, section));
    const citedByStages = stages.filter(stage => (stage as any).regulatoryRefs?.some((ref: string) => mentionsSection(ref, section))).map(stage => stage.stage);
    const checklistIds = checklistLines.filter(line => mentionsSection(line.clause, section)).map(line => String(line.id ?? ""));
    const disposition = String(entry.disposition);
    const status =
      disposition === "no-section" || disposition === "out-of-scope" || disposition === "not-applicable"
        ? disposition
        : checklistIds.length
          ? "audited"
          : citedByStages.length
            ? "referenced"
            : provision
              ? "not-covered"
              : "not-in-snapshot";
    return {
      section,
      title: provision?.heading ?? entry.title,
      present: Boolean(provision),
      citation: provision?.citation ?? `10 CFR ${section}`,
      disposition,
      rationale: entry.rationale,
      status,
      citedByStages,
      checklistIds,
      sourceAsOf: part21?.sourceAsOf ?? null,
    };
  });
  const criteria = Array.from({ length: 18 }, (_, index) => String(index + 1)).map((number, index) => {
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII"][index];
    const provision = appendixProvisions.find(item => String(item.id).toUpperCase().endsWith(`:${roman}`) || String(item.citation ?? "").includes(`Criterion ${roman}`));
    const citedByStages = stages.filter(stage => (stage as any).regulatoryRefs?.some((ref: string) => String(ref).includes(`Criterion ${roman}`))).map(stage => stage.stage);
    return { criterion: roman, title: provision?.heading ?? null, present: Boolean(provision), citedByStages, status: provision ? (citedByStages.length ? "referenced" : "not-covered") : "not-in-snapshot" };
  });
  return {
    source: "ingested-ecfr-snapshots+controlled-method+checklist-records",
    auditId,
    part21: {
      snapshotId: part21?.id ?? null,
      sourceAsOf: part21?.sourceAsOf ?? null,
      appendixConfigId: coverage.configId,
      appendixVersion: coverage.version,
      appendixStatus: coverage.status,
      appendixSourceSha256: coverage.sourceSha256,
      sections: sectionRows,
      audited: sectionRows.filter(row => row.status === "audited").length,
      referenced: sectionRows.filter(row => row.status === "referenced").length,
      notApplicable: sectionRows.filter(row => row.status === "not-applicable").length,
      outOfScope: sectionRows.filter(row => row.status === "out-of-scope").length,
      noSection: sectionRows.filter(row => row.status === "no-section").length,
      notCovered: sectionRows.filter(row => row.status === "not-covered").length,
      covered: sectionRows.filter(row => row.status === "audited" || row.status === "referenced").length,
      total: sectionRows.length,
    },
    appendixB: { snapshotId: appendixB?.id ?? null, sourceAsOf: appendixB?.sourceAsOf ?? null, criteria, covered: criteria.filter(row => row.status === "referenced").length, total: 18 },
    guidance: [
      { id: "RG-1.234", title: "Evaluating Deviations and Reporting Defects and Noncompliance Under 10 CFR Part 21", revision: "Rev 1", date: "2024-03-26", source: "NRC regulatory guide", kind: "guidance", label: "Guidance, not regulation" },
      { id: "NEI-14-09", title: "Guidelines for Implementation of 10 CFR Part 21 Reporting of Defects and Noncompliance", revision: "Rev 1", date: "2016-02", source: "NEI industry guidance", kind: "guidance", label: "Guidance, not regulation" },
      { id: "RG-1.164", title: "Dedication of Commercial-Grade Items for Use in Nuclear Power Plants", revision: "Rev 1", date: "2024-04-29", source: "NRC regulatory guide", kind: "guidance", label: "Guidance, not regulation" },
      { id: "EPRI-3002002982", title: "Plant Engineering: Guideline for the Acceptance of Commercial-Grade Items in Nuclear Safety-Related Applications", revision: "2014", date: "2014", source: "EPRI technical report", kind: "guidance", label: "Guidance, not regulation" },
      { id: "IP-36100", title: "Inspection of 10 CFR Part 21 and Programs for Reporting Defects and Noncompliance", revision: "2023-02-10", date: "2023-02-10", source: "NRC inspection procedure", kind: "inspection", label: "Inspection guidance, not regulation" },
    ],
    note: "Section-level presence is not paragraph-level interpretation. Guidance documents are not Part 21 provisions.",
    humanReviewRequired: true,
  };
}
