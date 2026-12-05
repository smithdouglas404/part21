// The Part 21 audit export package as JSON, in the structure of part21-audit-export.schema.json
// (Draft 2020-12): package metadata, events, timelines, evaluations, approvals, traceability, and
// integrity and provenance. Built only from recorded facts: anything not recorded is left out or
// says "Not recorded"; nothing is guessed. No ledger: ledger_anchor is null. The package hash is a
// SHA-256 over the canonical JSON with package_sha256 zeroed, byte-compatible with
// verify_export.py (json.dumps(sort_keys=True, separators=(",", ":")), ASCII-escaped).
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { getDomainRecordScoped, listDomainRecordRevisions, listDomainRecords } from "./domain-store";
import { listAssuranceEvents } from "./event-store";
import { caseWorkView } from "./part21-hitl";
import { PART21_CASE_RECORD } from "./part21-case";
import { can, denial } from "../shared/part21-roles";
import { RETENTION_MINIMUM_YEARS } from "../shared/part21-rules";

const ZERO = "0".repeat(64);
const DISCLAIMER = "AI outputs in this package were advisory or draft only; all compliance determinations and sign-offs were performed by authorized, signed-in people. Agents and integrations can't sign, close or decide in this application.";

/** Python json.dumps(obj, sort_keys=True, separators=(",", ":")) with the default ensure_ascii=True. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite numbers can't be exported.");
    if (Number.isInteger(value)) return String(value);
    const r = String(value);
    return /[.eE]/.test(r) ? r : `${r}.0`;
  }
  if (typeof value === "string") {
    let out = '"';
    for (const ch of value) {
      const code = ch.codePointAt(0)!;
      if (ch === '"') out += '\\"';
      else if (ch === "\\") out += "\\\\";
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else if (ch === "\b") out += "\\b";
      else if (ch === "\f") out += "\\f";
      else if (code < 0x20 || code > 0x7e) {
        if (code > 0xffff) {
          const v = code - 0x10000;
          out += `\\u${(0xd800 + (v >> 10)).toString(16).padStart(4, "0")}\\u${(0xdc00 + (v & 0x3ff)).toString(16).padStart(4, "0")}`;
        } else if (code === 0x7f) out += ch;
        else out += `\\u${code.toString(16).padStart(4, "0")}`;
      } else out += ch;
    }
    return out + '"';
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  // Python sorts keys by code point; JavaScript's default sort compares UTF-16 units, which agrees for BMP keys.
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
  return `{${keys.map(k => `${canonicalJson(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}
export function canonicalSha256(pkg: any): string {
  const copy = JSON.parse(JSON.stringify(pkg));
  if (copy.integrity_and_provenance && typeof copy.integrity_and_provenance === "object") copy.integrity_and_provenance.package_sha256 = ZERO;
  return crypto.createHash("sha256").update(canonicalJson(copy), "utf8").digest("hex");
}

const iso = (v: unknown) => (v ? new Date(String(v)).toISOString().replace(/\.\d{3}Z$/, "Z") : null);
const ROLE = (r: unknown) => (["engineering", "qa_lead", "responsible_officer"].includes(String(r)) ? String(r) : "other");
const ORG_ROLES = ["licensee", "basic_component_supplier", "commercial_grade_dedicator", "other"];
const DETERMINATION: Record<string, string> = { reportable: "reportable_defect_or_noncompliance", not_reportable: "not_a_substantial_safety_hazard", incomplete: "pending_evaluation" };
const NOTICE_TARGET: Record<string, string> = { interim: "interim_report", nrc_initial: "initial_nrc_notice", nrc_written: "written_nrc_report", customer: "purchaser_notice", supplier_inability: "purchaser_notice" };
const NOTICE_EVENT: Record<string, string> = { interim: "interim_report_sent", nrc_initial: "initial_nrc_notice_sent", nrc_written: "written_nrc_report_sent", customer: "purchaser_notified", supplier_inability: "inability_to_evaluate_notice_sent" };
const TRANSMISSION_EVENT: Record<string, string> = { "interim-report": "interim_report_sent", "nrc-initial": "initial_nrc_notice_sent", "nrc-written": "written_nrc_report_sent" };

export async function exportCaseJson(auditId: string, caseId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  if (!can(principal.roleIds, "export.package")) throw new AssuranceAccessError(denial("export.package"), 403);
  const view: any = await caseWorkView(auditId, caseId, principal);
  if (view.metadataOnly) throw new AssuranceAccessError("The JSON package carries evaluation content. Your role sees metadata only; use the HTML package.", 403);
  const facts: any = view.facts;
  const [audit, observations, revisions, traces, toolEvents] = await Promise.all([
    getDomainRecordScoped<any>("audit", auditId, auditId).catch(() => null),
    listDomainRecords<any>("observation", auditId).catch(() => []),
    listDomainRecordRevisions<any>(PART21_CASE_RECORD, caseId, auditId),
    listDomainRecords<any>("ai_trace", auditId).catch(() => []),
    listAssuranceEvents({ type: "mcp.tool_called", limit: 500 }).catch(() => []),
  ]);
  const evalId = (rev: number) => `${caseId}-EVAL-v${rev}`;
  const sched = Object.fromEntries((view.schedule as any[]).map(s => [s.id, s]));
  const signedNotice = (kind: string) => (facts.notices ?? []).find((n: any) => n.kind === kind && n.signed);
  const transmitted = (branch: string) => (facts.transmissions ?? []).find((t: any) => t.branch === branch);

  // ── events ─────────────────────────────────────────────────────────────
  const events: any[] = [];
  const push = (e: any) => events.push({ event_id: `${caseId}-EVT-${String(events.length + 1).padStart(3, "0")}`, linked_case_id: caseId, ...e });
  for (const o of observations.filter((x: any) => x.caseId === caseId)) push({ event_type: "raw_observation", recorded_at: iso(o.capturedAt), intake_mode: o.kind === "photo" ? "visual" : o.kind === "voice" ? "voice" : "text", actor_user_id: o.capturedById, summary: o.text || o.transcript || "Observation captured", evidence_refs: [o.id, ...(o.documentIds ?? [])].filter(Boolean).map(String) });
  if (facts.discovery) push({ event_type: "documented_discovery", recorded_at: iso(facts.discovery.documentedAt), intake_mode: "system_event", actor_user_id: facts.discovery.recordedById, summary: facts.discovery.basis, evidence_refs: (facts.discovery.evidence ?? []).map((e: any) => e.id) });
  const firstEval = (revisions as any[]).find(r => r.payload?.evaluationDraft?.revision === 1);
  if (firstEval) push({ event_type: "evaluation_started", recorded_at: iso(firstEval.payload.evaluationDraft.updatedAt ?? firstEval.recordedAt), intake_mode: "text", actor_user_id: firstEval.payload.evaluationDraft.updatedById ?? firstEval.recordedBy, summary: "Engineering evaluation revision 1 saved." });
  const completedAt = facts.evaluation?.completedAt ?? (facts.closure ? facts.evaluationDraft?.completedAt : null);
  if (completedAt) push({ event_type: "evaluation_completed", recorded_at: iso(completedAt), intake_mode: "system_event", summary: `Evaluation completed: ${facts.evaluation?.outcome ?? facts.evaluationDraft?.outcome ?? "outcome not recorded"}.` });
  if (facts.supplier?.notifiedAt) push({ event_type: "inability_to_evaluate_notice_sent", recorded_at: iso(facts.supplier.notifiedAt), intake_mode: "system_event", summary: `Told ${facts.supplier.recipients.join(", ")} under 10 CFR 21.21(b).`, evidence_refs: (facts.supplier.evidence ?? []).map((e: any) => e.id) });
  if (facts.officerReceipt) push({ event_type: "responsible_officer_notified", recorded_at: iso(facts.officerReceipt.receivedAt), intake_mode: "system_event", summary: `Routed to the Responsible Officer${facts.officerReceipt.routedBy ? ` by ${facts.officerReceipt.routedBy}` : ""}.` });
  for (const t of facts.transmissions ?? []) if (TRANSMISSION_EVENT[t.branch]) push({ event_type: TRANSMISSION_EVENT[t.branch], recorded_at: iso(t.transmittedAt), intake_mode: "system_event", summary: `Sent by ${t.method} to ${(t.recipients ?? []).join(", ") || "recipient not named"}${t.confirmation ? `; receipt: ${t.confirmation}` : ""}.`, evidence_refs: [t.artifact?.id, t.receipt?.id].filter(Boolean) });
  const NOTICE_BRANCH: Record<string, string> = { interim: "interim-report", nrc_initial: "nrc-initial", nrc_written: "nrc-written" };
  for (const n of facts.notices ?? []) {
    if (!n.signed || (NOTICE_BRANCH[n.kind] && transmitted(NOTICE_BRANCH[n.kind]))) continue;
    if (n.kind === "supplier_inability" && facts.supplier?.notifiedAt) continue;
    push(n.sent
      ? { event_type: NOTICE_EVENT[n.kind], recorded_at: iso(n.sent.at), intake_mode: "system_event", actor_user_id: n.sent.by, summary: `Notice ${n.id} version ${n.signed.version} sent by ${n.sent.method}; receipt: ${n.sent.confirmation}` }
      : { event_type: NOTICE_EVENT[n.kind], recorded_at: iso(n.signed.at), intake_mode: "system_event", actor_user_id: n.signed.by, summary: `Notice ${n.id} version ${n.signed.version} signed by ${n.signed.actor}. Signature time; a separate transmission record isn't on file.` });
  }
  for (const r of revisions as any[]) push({ event_type: "record_version_created", recorded_at: iso(r.recordedAt), intake_mode: "system_event", actor_user_id: r.recordedBy, summary: `Case record revision ${r.revision}.` });
  events.sort((a, b) => String(a.recorded_at).localeCompare(String(b.recorded_at)));

  // ── timelines ──────────────────────────────────────────────────────────
  const statuses = (view.schedule as any[]).map(s => s.status);
  const evalDue = sched.evaluation?.dueAt ?? null;
  const evalDone = completedAt ? iso(completedAt) : null;
  const interimRequired = Boolean(evalDue) && (!evalDone || Date.parse(evalDone!) > Date.parse(evalDue));
  const clock_status = statuses.some(s => s === "overdue" || s === "missed" || s === "satisfied_late") || view.completeness.late ? "overdue_flag" : facts.closure ? "closed_compliant" : facts.interim?.issuedAt ? "interim_filed" : "on_track";
  const timelines = facts.discovery ? [{
    case_id: caseId,
    discovery_date: iso(facts.discovery.documentedAt),
    evaluation_due_date_60d: iso(evalDue),
    evaluation_completed_date: evalDone,
    interim_report_required: interimRequired,
    interim_report_sent_date: iso(facts.interim?.issuedAt ?? transmitted("interim-report")?.transmittedAt ?? signedNotice("interim")?.signed?.at),
    supplier_inability_to_evaluate_due_5bd: iso(sched["supplier-notification"]?.dueAt),
    supplier_inability_to_evaluate_sent_date: iso(facts.supplier?.notifiedAt),
    responsible_officer_notified_due_5bd: iso(sched["officer-notification"]?.dueAt),
    responsible_officer_notified_date: iso(facts.officerReceipt?.receivedAt),
    initial_nrc_notice_due_2d: iso(sched["nrc-initial"]?.dueAt),
    initial_nrc_notice_sent_date: iso(transmitted("nrc-initial")?.transmittedAt ?? signedNotice("nrc_initial")?.signed?.at),
    written_nrc_report_due_30d: iso(sched["nrc-written"]?.dueAt),
    written_nrc_report_sent_date: iso(transmitted("nrc-written")?.transmittedAt ?? signedNotice("nrc_written")?.signed?.at),
    clock_status,
  }] : [];
  if (timelines[0] && !timelines[0].evaluation_due_date_60d) throw new AssuranceAccessError("The 60-day due date couldn't be computed from the calendar policy, so the package can't be exported.", 409);

  // ── evaluations: every revision is kept ────────────────────────────────
  const evalRetention = facts.records?.recordClass === "evaluation" && Number(facts.records.retentionYears) >= RETENTION_MINIMUM_YEARS.evaluation.years ? Number(facts.records.retentionYears) : RETENTION_MINIMUM_YEARS.evaluation.years;
  const byRevision = new Map<number, any>();
  for (const r of revisions as any[]) { const d = r.payload?.evaluationDraft; if (d?.revision) byRevision.set(d.revision, d); }
  const corrective = [facts.lateAcknowledgement?.correctiveActionRef, ...(facts.notices ?? []).flatMap((n: any) => n.versions.slice(-1).map((v: any) => v.elements?.vii)).filter(Boolean)].filter(Boolean);
  const finalRev = facts.evaluationDraft?.revision;
  const evaluations = [...byRevision.values()].sort((a, b) => a.revision - b.revision).map(d => ({
    evaluation_id: evalId(d.revision),
    case_id: caseId,
    version: d.revision,
    subject_type: d.commercialGradeDedicated === "yes" ? "commercial_grade_item" : "deviation",
    ...(d.basicComponent === "yes" || d.basicComponent === "no" ? { is_basic_component: d.basicComponent === "yes" } : {}),
    safety_function_impact: d.safetyFunction || "Not recorded",
    substantial_safety_hazard_determination: facts.supplier && d.revision === finalRev ? "insufficient_information_to_evaluate" : DETERMINATION[d.outcome] ?? "pending_evaluation",
    rationale: d.basis || "Not recorded",
    objective_evidence_ids: d.evidenceIds ?? [],
    ...(d.revision === finalRev && corrective.length ? { corrective_actions: corrective.map(String) } : {}),
    retention_years: evalRetention,
  }));

  // ── approvals: human sign-offs only ────────────────────────────────────
  const SIGN: Record<string, { target: string; decision: string }> = {
    propose: { target: "non_reportable_closure", decision: "draft_submitted" }, coapprove: { target: "non_reportable_closure", decision: "co_approved" }, approve: { target: "non_reportable_closure", decision: "approved" },
    recommend_reportable: { target: "evaluation", decision: "draft_submitted" }, route_reportable: { target: "evaluation", decision: "co_approved" }, sign_reportable: { target: "evaluation", decision: "approved" },
  };
  const approvals: any[] = [];
  const addApproval = (a: any) => approvals.push({ approval_id: `${caseId}-APPR-${String(approvals.length + 1).padStart(3, "0")}`, human_verified: true, ...a });
  for (const s of facts.signoffs ?? []) addApproval({ target_id: evalId(s.evaluationRevision), target_type: SIGN[s.action].target, approver_user_id: s.by, approver_role: ROLE(s.role), decision: SIGN[s.action].decision, signed_at: iso(s.at), ...(s.note ? { comments: s.note } : {}) });
  for (const n of facts.notices ?? []) {
    if (n.prepared) addApproval({ target_id: n.id, target_type: NOTICE_TARGET[n.kind], approver_user_id: n.prepared.by, approver_role: "qa_lead", decision: "co_approved", signed_at: iso(n.prepared.at), comments: `Prepared and verified version ${n.prepared.version}.${n.prepared.note ? ` ${n.prepared.note}` : ""}` });
    if (n.signed) addApproval({ target_id: n.id, target_type: NOTICE_TARGET[n.kind], approver_user_id: n.signed.by, approver_role: "responsible_officer", decision: "approved", signed_at: iso(n.signed.at), comments: `Signed version ${n.signed.version}.${n.signed.note ? ` ${n.signed.note}` : ""}` });
  }
  if (facts.closure && !facts.closure.referred && finalRev) addApproval({ target_id: evalId(finalRev), target_type: "non_reportable_closure", approver_user_id: facts.closure.reviewerPersonId, approver_role: "other", decision: "approved", signed_at: iso(facts.closure.closedAt), comments: `Case closed: ${facts.closure.disposition}` });

  // ── traceability ───────────────────────────────────────────────────────
  const t = facts.evaluationDraft?.traceability;
  const purchaserYears = facts.records?.recordClass === "purchaser_record" && Number(facts.records.retentionYears) >= RETENTION_MINIMUM_YEARS.purchaser_record.years ? Number(facts.records.retentionYears) : RETENTION_MINIMUM_YEARS.purchaser_record.years;
  const traceability = t && t.partNumber ? [{
    trace_id: `${caseId}-TRC-001`,
    case_id: caseId,
    part_or_service_id: t.partNumber,
    ...(t.customerPo || facts.evaluationDraft?.purchaseOrderRefs ? { customer_po_ref: t.customerPo || facts.evaluationDraft.purchaseOrderRefs } : {}),
    subtier_po_refs: t.subtierPos ?? [],
    lot_or_batch_ids: t.lots ?? [],
    serial_numbers: t.serials ?? [],
    disposition_status: t.disposition || "mixed",
    purchaser_records: (t.purchasers ?? []).map((p: any) => ({ purchaser_name: p.name, ...(p.facility ? { facility_or_plant_name: p.facility } : {}), delivery_date: p.deliveryDate, ...(p.quantity !== undefined ? { quantity_shipped: p.quantity } : {}), retention_years: purchaserYears })),
  }] : [];

  // ── AI and agent provenance ────────────────────────────────────────────
  const caseTraces = (traces as any[]).filter(tr => JSON.stringify(tr).includes(caseId));
  const caseCalls = (toolEvents as any[]).filter(e => e.auditId === auditId && JSON.stringify(e.payload?.arguments ?? {}).includes(caseId));
  const aiDraftRevisions = (revisions as any[]).filter(r => r.payload?.evaluationDraft?.aiDrafted).length;
  const aiNotices = (facts.notices ?? []).flatMap((n: any) => n.versions.filter((v: any) => v.aiAssisted).map((v: any) => ({ n, v })));
  const agent_runs = [
    ...caseTraces.map(tr => ({ run_id: tr.id, agent_or_skill_id: `part21-advisor@${tr.model ?? tr.provider ?? "model-not-recorded"}`, mcp_tools_used: [], executed_at: iso(tr.askedAt), output_classification: "advisory_only" })),
    ...caseCalls.map(e => ({ run_id: e.id, agent_or_skill_id: String(e.actor || "mcp-client"), mcp_tools_used: [String(e.payload?.tool ?? "unknown")], executed_at: iso(e.occurredAt), output_classification: e.payload?.tool === "part21_grounding_check" || e.payload?.tool === "part21_check_evaluation" ? "completeness_check" : "advisory_only" })),
    ...aiNotices.map(({ n, v }: any) => ({ run_id: `${n.id}-v${v.version}`, agent_or_skill_id: "part21-notice-drafter", mcp_tools_used: [], executed_at: iso(v.at), output_classification: "draft_text" })),
  ];

  const program = await (await import("./part21-program")).getProgram(auditId, principal).catch(() => null);
  const recordedRole = program?.organizationRole ?? audit?.organizationRole;
  const organizationRole = ORG_ROLES.includes(String(recordedRole)) ? String(recordedRole) : "other";
  const procedure = program?.part21Procedure ?? audit?.part21Procedure;
  const pkg: any = {
    package_metadata: {
      export_id: `EXP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${caseId}`,
      generated_at: iso(new Date().toISOString()),
      generated_by_user_id: principal.id,
      tenant_id: String(audit?.tenantId ?? auditId),
      organization_name: String(audit?.auditee ?? audit?.title ?? auditId),
      organization_role: organizationRole,
      part21_procedure_version: String(procedure ?? "Not recorded on the audit"),
      audit_scope_notes: [audit?.scope, !recordedRole ? "Organization role isn't recorded on the audit." : null].filter(Boolean).join(" ") || undefined,
    },
    events, timelines, evaluations, approvals, traceability,
    integrity_and_provenance: {
      package_sha256: ZERO,
      ai_assisted_content_present: agent_runs.length > 0 || aiDraftRevisions > 0,
      human_authority_disclaimer: DISCLAIMER,
      agent_runs,
      ledger_anchor: null,
    },
  };
  if (!pkg.package_metadata.audit_scope_notes) delete pkg.package_metadata.audit_scope_notes;
  pkg.integrity_and_provenance.package_sha256 = canonicalSha256(pkg);
  return pkg;
}

/** Every Part 21 case in one audit, as one package in the same schema, with one package hash. */
export async function exportAuditJson(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  if (!can(principal.roleIds, "export.package")) throw new AssuranceAccessError(denial("export.package"), 403);
  const { listPart21Cases } = await import("./part21-case");
  const listed: any = await listPart21Cases(auditId, principal);
  const cases: any[] = Array.isArray(listed) ? listed : listed?.cases ?? [];
  if (!cases.length) throw new AssuranceAccessError("This audit has no Part 21 cases to export.", 404);
  const packages = [];
  for (const c of cases) packages.push(await exportCaseJson(auditId, c.caseId, principal));
  const first = packages[0];
  const pkg: any = {
    package_metadata: {
      ...first.package_metadata,
      export_id: `EXP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${auditId}`,
      generated_at: iso(new Date().toISOString()),
      audit_scope_notes: [`Audit ${auditId}: ${cases.length} Part 21 case${cases.length === 1 ? "" : "s"}.`, first.package_metadata.audit_scope_notes].filter(Boolean).join(" "),
    },
    events: packages.flatMap(p => p.events),
    timelines: packages.flatMap(p => p.timelines),
    evaluations: packages.flatMap(p => p.evaluations),
    approvals: packages.flatMap(p => p.approvals),
    traceability: packages.flatMap(p => p.traceability),
    integrity_and_provenance: {
      package_sha256: ZERO,
      ai_assisted_content_present: packages.some(p => p.integrity_and_provenance.ai_assisted_content_present),
      human_authority_disclaimer: DISCLAIMER,
      agent_runs: packages.flatMap(p => p.integrity_and_provenance.agent_runs),
      ledger_anchor: null,
    },
  };
  pkg.integrity_and_provenance.package_sha256 = canonicalSha256(pkg);
  return pkg;
}
