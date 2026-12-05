import "./mysql-datetime-compat";
import "dotenv/config";
import crypto from "node:crypto";
import { createPool, type Pool } from "mysql2/promise";
import { buildPrecedentPacket } from "./precedent";
import type { AgentPrincipal } from "./agent-runtime";
import {
  DomainRevisionConflict,
  getDomainRecordEnvelopeScoped,
  listDomainRecordRevisions,
  writeDomainRecordWithEvent,
} from "./domain-store";

/**
 * Audit alert engine.
 *
 * Alerts are derived from persisted audit state, never from free text or fixtures. An alert is a
 * request for human attention, never a regulatory conclusion.
 *
 * Lifecycle:
 *   open          condition present, no human acknowledgement
 *   acknowledged  a human has seen it, but the condition is still present
 *   cleared       the engine no longer derives the condition; this is not a human resolution
 *   resolved      a human has recorded a disposition with retained evidence after the engine cleared it
 *
 * A recurring condition reopens the same deterministic alert and preserves the full history. A
 * human cannot resolve an active condition by assertion; the underlying finding, evidence or change
 * must be corrected first and reconciliation must clear the alert.
 */

export type AlertSeverity = "critical" | "high" | "medium" | "low";
export type AlertStatus = "open" | "acknowledged" | "cleared" | "resolved";
export type AlertConditionState = "present" | "absent";
export type AlertHistoryAction = "raised" | "acknowledged" | "cleared" | "reopened" | "resolved";

export type AlertHistoryEntry = {
  at: string;
  action: AlertHistoryAction;
  from: AlertStatus | null;
  to: AlertStatus;
  actor: string;
  rationale?: string;
  evidenceIds?: string[];
  note?: string;
};

export type AuditAlert = {
  id: string;
  auditId: string;
  code: string;
  severity: AlertSeverity;
  title: string;
  narrative: string;
  status: AlertStatus;
  findingId: string | null;
  sourceIds: string[];
  raisedAt: string;
  firstRaisedAt?: string;
  lastObservedAt?: string;
  conditionState?: AlertConditionState;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  /** Retained for compatibility with the original acknowledgement contract. */
  rationale?: string;
  clearedAt?: string;
  clearedBy?: string;
  clearReason?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionRationale?: string;
  resolutionEvidenceIds?: string[];
  reopenCount?: number;
  reopenedAt?: string;
  history?: AlertHistoryEntry[];
  recordRevision?: number;
  updatedAt?: string;
};

/**
 * A rejected lifecycle transition is a client-actionable conflict, not a
 * server fault. Carrying an explicit status keeps the HTTP contract honest: an
 * operator who tries to resolve a still-present condition receives 409 with
 * the corrective step, never a 500 that implies the alert engine failed.
 */
export class AlertStateError extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = "AlertStateError";
    this.status = status;
  }
}

let shared: Pool | null = null;
function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for alerts.");
  if (!shared) shared = createPool({ uri: process.env.DATABASE_URL, connectionLimit: 3, waitForConnections: true });
  return shared;
}

function parsed(value: unknown): any {
  return typeof value === "string" ? JSON.parse(value) : value;
}

function alertId(auditId: string, code: string, subject: string) {
  return `WARN-${crypto.createHash("sha256").update(`${auditId}|${code}|${subject}`).digest("hex").slice(0, 16).toUpperCase()}`;
}

async function records(type: string, auditId: string) {
  const [rows] = await pool().query<any[]>(
    "SELECT record_id, payload FROM part21_domain_records WHERE record_type=? AND audit_id=?",
    [type, auditId],
  );
  return (rows as any[]).map(row => ({ id: String(row.record_id), ...parsed(row.payload) }));
}

const CLOSED = new Set(["closed", "verified", "complete", "completed", "cancelled", "void"]);

function historyEntry(input: {
  at: string;
  action: AlertHistoryAction;
  from: AlertStatus | null;
  to: AlertStatus;
  actor: string;
  rationale?: string;
  evidenceIds?: string[];
  note?: string;
}): AlertHistoryEntry {
  return {
    at: input.at,
    action: input.action,
    from: input.from,
    to: input.to,
    actor: input.actor,
    ...(input.rationale ? { rationale: input.rationale } : {}),
    ...(input.evidenceIds?.length ? { evidenceIds: [...input.evidenceIds] } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
}

/**
 * Alerts created before the lifecycle engine was introduced have a persisted
 * first-observation timestamp but no history array. Reconstruct only the
 * initial "raised" event from that timestamp, and label it as reconstructed so
 * no one mistakes it for a contemporaneous operator action.
 */
function lifecycleHistory(alert: AuditAlert): AlertHistoryEntry[] {
  if (alert.history?.length) return alert.history;
  return [
    historyEntry({
      at: alert.firstRaisedAt ?? alert.raisedAt,
      action: "raised",
      from: null,
      to: "open",
      actor: "alert-engine",
      note: "Initial state reconstructed from the persisted first-observation timestamp when this alert entered the lifecycle trace.",
    }),
  ];
}

/** Pure rule evaluation, exported so tests can exercise it without a database. */
export function deriveAlerts(input: {
  auditId: string;
  findings: Array<Record<string, any>>;
  evidence: Array<Record<string, any>>;
  changes?: Array<Record<string, any>>;
  precedent?: Awaited<ReturnType<typeof buildPrecedentPacket>> | null;
  now?: string;
}): AuditAlert[] {
  const now = input.now ?? new Date().toISOString();
  const alerts: AuditAlert[] = [];

  for (const finding of input.findings) {
    const severity = String(finding.severity ?? "").toLowerCase();
    const status = String(finding.status ?? "").toLowerCase();
    if (CLOSED.has(status)) continue;
    if (severity === "major" || severity === "critical") {
      const age = typeof finding.age === "number" ? ` It has been open for ${finding.age} days.` : "";
      const narrative = [
        `Finding ${finding.id}, "${finding.title ?? "Major finding"}", is recorded in this audit as ${finding.severity} severity and currently stands at "${finding.status}", with ${finding.owner ?? "an unassigned owner"} as the accountable owner.${age}`,
        `A finding at this severity is a recorded admission that a required control did not perform as specified, and the corrective-action expectation in 10 CFR Part 50 Appendix B is not satisfied while the record sits in an intermediate state with no verified action behind it. The uncertainty does not stay with the finding: any product, supplier or evidence record that depends on the failed control inherits the same unverified condition until the finding is closed on evidence.`,
        `The record needs one of two decisions from its owner, captured against ${finding.id} itself. Either a dated corrective action with objective evidence attached and a named verifier, or a documented justification for reclassifying the finding with the technical basis stated. Whichever path is chosen, the decision, the evidence and the resulting graph revision must reference the same record so that the audit report can be defended line by line.`,
      ].join("\n\n");
      alerts.push({
        id: alertId(input.auditId, "finding-open-major", String(finding.id)),
        auditId: input.auditId, code: "finding-open-major",
        severity: severity === "critical" ? "critical" : "high",
        title: `${finding.id}: ${finding.title ?? "Major finding"} remains open`,
        narrative,
        status: "open", findingId: String(finding.id), sourceIds: [input.auditId, String(finding.id)], raisedAt: now,
        firstRaisedAt: now, lastObservedAt: now, conditionState: "present",
        history: [historyEntry({ at: now, action: "raised", from: null, to: "open", actor: "alert-engine" })],
      });
    }
  }

  for (const item of input.evidence) {
    const status = String(item.status ?? item.state ?? "").toLowerCase();
    if (CLOSED.has(status)) continue;
    if (status.includes("review") || item.reviewDue === true) {
      const narrative = [
        `Evidence ${item.id}${item.title ? ` (${item.title})` : ""} is recorded as "${item.status ?? item.state}"${typeof item.confidence === "number" ? ` with a recorded confidence of ${item.confidence}` : ""}${item.linkedTo ? ` and is linked to ${item.linkedTo}` : ""}.`,
        `Until a qualified reviewer records a disposition, every finding that relies on this item is supported by material that nobody has accepted, and the audit trail cannot distinguish a document that proves a point from one that merely mentions it. The review decision is what converts an uploaded file into evidence that can carry a finding.`,
        `The reviewer should record one of three dispositions against ${item.id} with a short rationale and the review date: accepted as evidence, accepted with a stated limitation, or rejected with the reason. That disposition then becomes the link the finding and the report cite, rather than the raw upload.`,
      ].join("\n\n");
      alerts.push({
        id: alertId(input.auditId, "evidence-review-due", String(item.id)),
        auditId: input.auditId, code: "evidence-review-due", severity: "medium",
        title: `${item.id} is awaiting review`,
        narrative,
        status: "open", findingId: item.findingId ?? null, sourceIds: [input.auditId, String(item.id)], raisedAt: now,
        firstRaisedAt: now, lastObservedAt: now, conditionState: "present",
        history: [historyEntry({ at: now, action: "raised", from: null, to: "open", actor: "alert-engine" })],
      });
    }
  }

  for (const change of input.changes ?? []) {
    const status = String(change.status ?? "").toLowerCase();
    if (status === "review" || status === "pending") {
      const narrative = [
        `Change ${change.id}${change.title ? ` (${change.title})` : change.description ? ` (${change.description})` : ""} is recorded as "${change.status}" and has not been approved.`,
        `A configuration change that is being relied on before approval breaks the traceability chain this audit exists to test, because the as-built baseline no longer matches the approved design. It also removes the basis for any Part 21 evaluation of the change, since that evaluation has to start from an approved configuration rather than one still in motion.`,
        `The change owner should either complete the approval and record the approver and date, or word the related finding so that it does not rely on the unapproved state. The choice and its rationale belong in the change record so that the graph, the finding and the report all describe the same configuration.`,
      ].join("\n\n");
      alerts.push({
        id: alertId(input.auditId, "change-unapproved", String(change.id)),
        auditId: input.auditId, code: "change-unapproved", severity: "high",
        title: `${change.id} is still in review`,
        narrative,
        status: "open", findingId: change.findingId ?? null, sourceIds: [input.auditId, String(change.id)], raisedAt: now,
        firstRaisedAt: now, lastObservedAt: now, conditionState: "present",
        history: [historyEntry({ at: now, action: "raised", from: null, to: "open", actor: "alert-engine" })],
      });
    }
  }

  if (input.precedent?.coverageGap) {
    const narrative = [
      input.precedent.coverageStatement,
      `This is an observation about the audit record rather than a conclusion about the plant. It means the organisation cannot demonstrate from its own findings history whether this failure mode was previously detected, corrected and verified, so the same weakness may be present elsewhere without a precedent to point at.`,
      `The auditor should record the failure mode explicitly on the finding so that future audits can match it, and should note in the report that the gap is a coverage limitation of the audit programme rather than a clean history.`,
    ].join("\n\n");
    alerts.push({
      id: alertId(input.auditId, "precedent-coverage-gap", "portfolio"),
      auditId: input.auditId, code: "precedent-coverage-gap", severity: "low",
      title: input.precedent.scope.visibility === "all-audits"
        ? "No comparable finding exists in any prior audit"
        : "No comparable finding exists in your authorized audit scope",
      narrative,
      status: "open", findingId: input.precedent.scope.findingId ?? null,
      sourceIds: [input.auditId, ...input.precedent.relatedAudits.map(a => a.auditId)], raisedAt: now,
      firstRaisedAt: now, lastObservedAt: now, conditionState: "present",
      history: [historyEntry({ at: now, action: "raised", from: null, to: "open", actor: "alert-engine" })],
    });
  }

  return alerts;
}

export type AlertReconciliation = {
  alerts: AuditAlert[];
  inserted: number;
  existing: number;
  refreshed: number;
  cleared: number;
  reopened: number;
  unchanged: number;
};

/**
 * Reconcile the latest derivation with persisted alerts. This function is pure and is the single
 * authority for lifecycle transitions caused by re-evaluation. It never deletes history.
 */
export function reconcileAlerts(
  existingAlerts: AuditAlert[],
  derivedAlerts: AuditAlert[],
  now: string,
  options: { preserveCodes?: string[] } = {},
): AlertReconciliation {
  const preserveCodes = new Set(options.preserveCodes ?? []);
  const existingById = new Map(existingAlerts.map(alert => [alert.id, alert]));
  const derivedIds = new Set(derivedAlerts.map(alert => alert.id));
  const result: AuditAlert[] = [];
  let inserted = 0, refreshed = 0, cleared = 0, reopened = 0, unchanged = 0;

  for (const derived of derivedAlerts) {
    const current = existingById.get(derived.id);
    if (!current) {
      result.push({
        ...derived,
        status: "open",
        firstRaisedAt: derived.firstRaisedAt ?? derived.raisedAt,
        lastObservedAt: now,
        conditionState: "present",
        history: derived.history?.length
          ? derived.history
          : [historyEntry({ at: now, action: "raised", from: null, to: "open", actor: "alert-engine" })],
      });
      inserted++;
      continue;
    }

    if (current.status === "open" || current.status === "acknowledged") {
      const next: AuditAlert = {
        ...current,
        title: derived.title,
        severity: derived.severity,
        narrative: derived.narrative,
        findingId: derived.findingId,
        sourceIds: derived.sourceIds,
        lastObservedAt: now,
        conditionState: "present",
        history: lifecycleHistory(current),
      };
      if (JSON.stringify(next) === JSON.stringify(current)) unchanged++;
      else refreshed++;
      result.push(next);
      continue;
    }

    // A cleared or resolved condition that reappears is a new occurrence of the same deterministic
    // alert. Preserve the prior history and reopen it for human attention.
    const priorStatus = current.status;
    const next: AuditAlert = {
      ...current,
      title: derived.title,
      severity: derived.severity,
      narrative: derived.narrative,
      findingId: derived.findingId,
      sourceIds: derived.sourceIds,
      status: "open",
      conditionState: "present",
      lastObservedAt: now,
      reopenedAt: now,
      reopenCount: (current.reopenCount ?? 0) + 1,
      acknowledgedBy: undefined,
      acknowledgedAt: undefined,
      rationale: undefined,
      clearedAt: undefined,
      clearedBy: undefined,
      clearReason: undefined,
      resolvedAt: undefined,
      resolvedBy: undefined,
      resolutionRationale: undefined,
      resolutionEvidenceIds: undefined,
      history: [
        ...lifecycleHistory(current),
        historyEntry({
          at: now,
          action: "reopened",
          from: priorStatus,
          to: "open",
          actor: "alert-engine",
          note: `The condition recurred after the alert was ${priorStatus}. The prior ${priorStatus} record remains in this history and in the domain revision trace.`,
        }),
      ],
    };
    result.push(next);
    reopened++;
  }

  for (const current of existingAlerts) {
    if (derivedIds.has(current.id)) continue;
    if (preserveCodes.has(current.code)) {
      result.push(current);
      unchanged++;
      continue;
    }
    if (current.status === "open" || current.status === "acknowledged") {
      const reason = "The latest derivation no longer contains this condition. The engine cleared the alert; this is a condition observation, not a human resolution.";
      result.push({
        ...current,
        status: "cleared",
        conditionState: "absent",
        clearedAt: now,
        clearedBy: "alert-engine",
        clearReason: reason,
        history: [
          ...lifecycleHistory(current),
          historyEntry({
            at: now,
            action: "cleared",
            from: current.status,
            to: "cleared",
            actor: "alert-engine",
            rationale: reason,
          }),
        ],
      });
      cleared++;
      continue;
    }
    result.push(current);
    unchanged++;
  }

  return { alerts: result, inserted, existing: existingAlerts.length, refreshed, cleared, reopened, unchanged };
}

export function acknowledgeAlertState(alert: AuditAlert, input: { actor: string; rationale: string; at: string }): AuditAlert {
  if (!input.rationale?.trim()) throw new AlertStateError("An acknowledgement rationale is required.");
  if (alert.status === "acknowledged") return alert;
  if (alert.status !== "open") {
    throw new AlertStateError(`Only an open alert can be acknowledged. This alert is ${alert.status}; ${alert.status === "cleared" ? "record a resolution with retained evidence instead" : "no further acknowledgement is applicable"}.`);
  }
  return {
    ...alert,
    status: "acknowledged",
    acknowledgedBy: input.actor,
    acknowledgedAt: input.at,
    rationale: input.rationale.trim(),
    history: [
      ...(alert.history ?? []),
      historyEntry({
        at: input.at,
        action: "acknowledged",
        from: "open",
        to: "acknowledged",
        actor: input.actor,
        rationale: input.rationale.trim(),
        note: "Acknowledgement records that a human has seen the alert. It does not clear the underlying condition.",
      }),
    ],
  };
}

export function resolveAlertState(
  alert: AuditAlert,
  input: { actor: string; rationale: string; evidenceIds: string[]; at: string },
): AuditAlert {
  const rationale = input.rationale?.trim();
  const evidenceIds = [...new Set((input.evidenceIds ?? []).map(id => String(id).trim()).filter(Boolean))];
  if (!rationale) throw new AlertStateError("A resolution rationale is required.");
  if (!evidenceIds.length) throw new AlertStateError("At least one retained resolution-evidence ID is required.");
  if (alert.status === "resolved") {
    const same = alert.resolutionRationale === rationale
      && JSON.stringify(alert.resolutionEvidenceIds ?? []) === JSON.stringify(evidenceIds);
    if (same) return alert;
    throw new AlertStateError("This alert is already resolved with a different decision. A new occurrence must reopen it before another resolution can be recorded.");
  }
  if (alert.status !== "cleared") {
    const detail = alert.status === "open" || alert.status === "acknowledged"
      ? "The condition is still present. Correct the underlying finding, evidence or change, re-evaluate the audit, and wait for the engine to clear the alert before recording a resolution."
      : `The alert is ${alert.status} and cannot be resolved from that state.`;
    throw new AlertStateError(detail);
  }
  return {
    ...alert,
    status: "resolved",
    resolvedAt: input.at,
    resolvedBy: input.actor,
    resolutionRationale: rationale,
    resolutionEvidenceIds: evidenceIds,
    history: [
      ...(alert.history ?? []),
      historyEntry({
        at: input.at,
        action: "resolved",
        from: "cleared",
        to: "resolved",
        actor: input.actor,
        rationale,
        evidenceIds,
        note: "Human resolution recorded after the engine observed that the condition was no longer present.",
      }),
    ],
  };
}

async function persistAlert(alert: AuditAlert, eventType: string, actor: string | null, eventPayload: Record<string, unknown>) {
  // recordRevision and updatedAt are read-model fields assembled by listAuditAlerts. They must not
  // be written back into the domain payload, where a later read would treat a stale copy as data.
  const durable: AuditAlert = { ...alert };
  delete durable.recordRevision;
  delete durable.updatedAt;
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = await getDomainRecordEnvelopeScoped("warning", alert.id, alert.auditId);
    try {
      await writeDomainRecordWithEvent(
        { recordType: "warning", recordId: alert.id, auditId: alert.auditId, payload: durable },
        { expectedRevision: current?.revision ?? 0, actor },
        {
          id: `ALERT-EVT-${crypto.randomUUID()}`,
          type: eventType,
          actor: actor ?? "alert-engine",
          auditId: alert.auditId,
          entityId: alert.id,
          payload: {
            alertId: alert.id,
            code: alert.code,
            status: alert.status,
            conditionState: alert.conditionState ?? null,
            reopenCount: alert.reopenCount ?? 0,
            ...eventPayload,
          },
        },
      );
      return;
    } catch (error) {
      if (attempt === 0 && error instanceof DomainRevisionConflict) continue;
      throw error;
    }
  }
}

export async function persistAuditAlerts(
  auditId: string,
  alerts: AuditAlert[],
  options: { preserveCodes?: string[]; now?: string } = {},
): Promise<AlertReconciliation> {
  const now = options.now ?? new Date().toISOString();
  const existing = await listAuditAlerts(auditId);
  const reconciled = reconcileAlerts(existing, alerts, now, { preserveCodes: options.preserveCodes });
  const existingById = new Map(existing.map(alert => [alert.id, alert]));

  for (const alert of reconciled.alerts) {
    const before = existingById.get(alert.id);
    if (!before) {
      await persistAlert(alert, "alert.raised", null, { raisedAt: alert.firstRaisedAt ?? alert.raisedAt });
      continue;
    }
    if (JSON.stringify(before) === JSON.stringify(alert)) continue;
    const action = before.status !== alert.status
      ? alert.status === "open"
        ? "alert.reopened"
        : `alert.${alert.status}`
      : "alert.refreshed";
    await persistAlert(alert, action, null, {
      previousStatus: before.status,
      currentStatus: alert.status,
      ...(alert.clearReason ? { clearReason: alert.clearReason } : {}),
      ...(alert.reopenedAt ? { reopenedAt: alert.reopenedAt } : {}),
    });
  }

  return reconciled;
}

export async function raiseAuditAlerts(auditId: string, findingId: string | null | undefined, principal: AgentPrincipal) {
  const [findings, evidence, changes] = await Promise.all([records("finding", auditId), records("evidence", auditId), records("change", auditId)]);
  const preserveCodes: string[] = [];
  let precedent: Awaited<ReturnType<typeof buildPrecedentPacket>> | null = null;
  if (findingId) {
    try {
      precedent = await buildPrecedentPacket({ auditId, findingId, principal });
    } catch {
      // A precedent lookup failure must not silently clear an existing precedent alert.
      preserveCodes.push("precedent-coverage-gap");
    }
  } else {
    // Audit-level re-evaluation does not have a finding subject. Preserve finding-specific
    // precedent alerts until a finding-bound run can re-evaluate them.
    preserveCodes.push("precedent-coverage-gap");
  }
  const alerts = deriveAlerts({ auditId, findings, evidence, changes, precedent });
  const result = await persistAuditAlerts(auditId, alerts, { preserveCodes });
  // Return the durable rows, including their new revisions and reconstructed history, rather
  // than the in-memory reconciliation objects that existed before the writes completed.
  const persisted = await listAuditAlerts(auditId);
  // Imported lazily so the pure rules stay testable without a network or database layer.
  const { dispatchAuditAlerts } = await import("./alert-webhook");
  const deliveries = await dispatchAuditAlerts(persisted.filter(alert => alert.status === "open"));
  return {
    auditId,
    findingId: findingId ?? null,
    alerts: persisted,
    derived: alerts.length,
    inserted: result.inserted,
    existing: result.existing,
    refreshed: result.refreshed,
    cleared: result.cleared,
    reopened: result.reopened,
    unchanged: result.unchanged,
    deliveries,
  };
}

export async function listAuditAlerts(auditId: string): Promise<AuditAlert[]> {
  const [rows] = await pool().query<any[]>(
    `SELECT d.payload, d.updated_at,
      COALESCE((SELECT MAX(r.revision) FROM part21_domain_record_revisions r WHERE r.record_type='warning' AND r.record_id=d.record_id), 0) AS revision
     FROM part21_domain_records d
     WHERE d.record_type='warning' AND d.audit_id=?
     ORDER BY d.created_at DESC`,
    [auditId],
  );
  return (rows as any[]).map(row => {
    const alert = parsed(row.payload) as AuditAlert;
    const status: AlertStatus = alert.status === "acknowledged" || alert.status === "cleared" || alert.status === "resolved" ? alert.status : "open";
    return {
      ...alert,
      status,
      firstRaisedAt: alert.firstRaisedAt ?? alert.raisedAt,
      lastObservedAt: alert.lastObservedAt ?? alert.raisedAt,
      conditionState: alert.conditionState ?? (status === "cleared" || status === "resolved" ? "absent" : "present"),
      history: lifecycleHistory(alert),
      recordRevision: Number(row.revision ?? 0),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    };
  });
}

export async function acknowledgeAuditAlert(input: { auditId: string; alertId: string; actor: string; rationale: string }): Promise<AuditAlert> {
  if (!input.rationale?.trim()) throw new AlertStateError("An acknowledgement rationale is required.");
  const alerts = await listAuditAlerts(input.auditId);
  const alert = alerts.find(item => item.id === input.alertId);
  if (!alert) throw new AlertStateError("Alert does not exist in this audit.", 404);
  const updated = acknowledgeAlertState(alert, { actor: input.actor, rationale: input.rationale, at: new Date().toISOString() });
  if (updated === alert) return alert;
  await persistAlert(updated, "alert.acknowledged", input.actor, { rationale: updated.rationale });
  return (await listAuditAlerts(input.auditId)).find(item => item.id === input.alertId) ?? updated;
}

export async function resolveAuditAlert(input: {
  auditId: string;
  alertId: string;
  actor: string;
  rationale: string;
  evidenceIds: string[];
}): Promise<AuditAlert> {
  const rationale = input.rationale?.trim();
  const evidenceIds = [...new Set((input.evidenceIds ?? []).map(id => String(id).trim()).filter(Boolean))];
  if (!rationale) throw new AlertStateError("A resolution rationale is required.");
  if (!evidenceIds.length) throw new AlertStateError("At least one retained resolution-evidence ID is required.");
  const alerts = await listAuditAlerts(input.auditId);
  const alert = alerts.find(item => item.id === input.alertId);
  if (!alert) throw new AlertStateError("Alert does not exist in this audit.", 404);

  const placeholders = evidenceIds.map(() => "?").join(",");
  const [rows] = await pool().query<any[]>(
    `SELECT record_id AS id
       FROM part21_domain_records
      WHERE audit_id=? AND record_type IN ('evidence','attachment','document','kanban_attachment') AND record_id IN (${placeholders})
     UNION
     SELECT asset_id AS id
       FROM part21_evidence_versions
      WHERE audit_id=? AND asset_id IN (${placeholders})`,
    [input.auditId, ...evidenceIds, input.auditId, ...evidenceIds],
  );
  const found = new Set((rows as any[]).map(row => String(row.id)));
  const missing = evidenceIds.filter(id => !found.has(id));
  if (missing.length) throw new AlertStateError(`Resolution evidence is not retained in this audit: ${missing.join(", ")}. Attach the evidence before recording a resolution.`);

  const updated = resolveAlertState(alert, { actor: input.actor, rationale, evidenceIds, at: new Date().toISOString() });
  if (updated === alert) return alert;
  await persistAlert(updated, "alert.resolved", input.actor, { rationale, evidenceIds });
  return (await listAuditAlerts(input.auditId)).find(item => item.id === input.alertId) ?? updated;
}

export async function getAuditAlertTrace(auditId: string, alertId: string) {
  const alerts = await listAuditAlerts(auditId);
  const alert = alerts.find(item => item.id === alertId);
  if (!alert) throw new AlertStateError("Alert does not exist in this audit.", 404);
  const revisions = await listDomainRecordRevisions("warning", alertId, auditId);
  let events: Array<Record<string, unknown>> = [];
  let eventTraceError: string | null = null;
  try {
    const [rows] = await pool().query<any[]>(
      "SELECT id,event_type,occurred_at,actor,payload FROM part21_assurance_events WHERE audit_id=? AND entity_id=? ORDER BY occurred_at",
      [auditId, alertId],
    );
    events = (rows as any[]).map(row => ({
      id: row.id,
      type: row.event_type,
      occurredAt: new Date(row.occurred_at).toISOString(),
      actor: row.actor,
      payload: parsed(row.payload),
    }));
  } catch (error) {
    eventTraceError = error instanceof Error ? error.message : String(error);
  }
  const { listAlertDeliveries } = await import("./alert-webhook");
  const deliveries = (await listAlertDeliveries(auditId)).filter(delivery => delivery.alertId === alertId);
  return { alert, revisions, events, eventTraceError, deliveries };
}
