import { checklistAsText, PART21_AUDIT_CHECKLIST } from "@shared/part21-audit-checklist";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  GitBranch,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge, Empty, Panel, ResourceState } from "./Common";
import {
  download,
  formatWhen,
  id,
  label,
  record,
  request,
  rows,
  scoped,
  text,
  useAction,
  useResource,
  type Row,
} from "./api";

const OPERATION_TYPES = [
  "audit_program",
  "checklist",
  "evaluation",
  "notification",
  "procurement_review",
  "cgd_package",
  "independent_review",
  "inspection_readiness",
  "design_change",
] as const;

const REVIEWER_ROLES = ["independent_reviewer", "quality", "manager", "legal", "responsible_officer"];
type OperationType = (typeof OPERATION_TYPES)[number];

const LABELS: Record<string, string> = {
  audit_program: "Audit program",
  checklist: "Checklist",
  evaluation: "Deviation evaluation",
  notification: "NRC notification",
  procurement_review: "Procurement review",
  cgd_package: "CGD package",
  independent_review: "Independent review",
  inspection_readiness: "Inspection readiness",
  design_change: "Design change",
};

const NEXT: Record<string, Record<string, string[]>> = {
  audit_program: { draft: ["active", "cancelled"], active: ["completed", "cancelled"] },
  checklist: { draft: ["active", "cancelled"], active: ["completed", "cancelled"] },
  evaluation: { in_progress: ["draft_determination", "blocked"], draft_determination: ["review", "blocked"], review: ["approved", "returned"], returned: ["in_progress", "draft_determination"], blocked: ["in_progress", "cancelled"] },
  notification: { draft: ["element_review", "cancelled"], element_review: ["responsible_officer_review", "returned"], returned: ["draft", "element_review"], responsible_officer_review: ["approved", "returned"], approved: ["submitted"] },
  procurement_review: { draft: ["in_review", "cancelled"], in_review: ["completed", "returned"], returned: ["draft", "in_review"] },
  cgd_package: { draft: ["in_review", "cancelled"], in_review: ["accepted", "rejected", "returned"], returned: ["draft", "in_review"] },
  independent_review: { assigned: ["in_review", "cancelled"], in_review: ["accepted", "accepted_with_comments", "rejected"], accepted_with_comments: ["closed"], rejected: ["closed"] },
  inspection_readiness: { draft: ["in_progress", "cancelled"], in_progress: ["completed", "cancelled"] },
  design_change: { draft: ["screening", "cancelled"], screening: ["part21_impact", "no_impact"], part21_impact: ["evaluation_required", "closed"], no_impact: ["closed"], evaluation_required: ["closed"] },
};

type Field = { key: string; label: string; type?: "text" | "date" | "textarea" | "select"; options?: string[]; required?: boolean; placeholder?: string };

const FIELDS: Record<OperationType, Field[]> = {
  audit_program: [
    { key: "title", label: "Program title", required: true },
    { key: "auditee", label: "Auditee / organization", required: true },
    { key: "scope", label: "Program scope", type: "textarea", required: true },
    { key: "samplingPlan", label: "Sampling plan", type: "textarea", placeholder: "Population, stratification, selection method and rationale." },
    { key: "reportTemplate", label: "Report template reference" },
  ],
  checklist: [
    { key: "programId", label: "Parent audit-program record ID", required: true },
    { key: "title", label: "Checklist title", required: true },
    { key: "lines", label: "Checklist lines", type: "textarea", placeholder: "One per line: clause | question | expected evidence" },
  ],
  evaluation: [
    { key: "caseId", label: "Part 21 case ID", required: true },
    { key: "component", label: "Component / activity", required: true },
    { key: "discoveryDate", label: "Documented discovery date", type: "date", required: true },
    { key: "determination", label: "Determination", type: "select", options: ["pending", "not-a-defect", "deviation-not-reportable", "reportable-defect", "substantial-safety-hazard"] },
    { key: "sshRationale", label: "Substantial-safety-hazard rationale", type: "textarea" },
    { key: "memo", label: "Evaluation memo", type: "textarea" },
    { key: "gates", label: "G1-G10 evaluation gates reviewed", type: "textarea", placeholder: "One gate per line: G1 | reviewer | note" },
  ],
  notification: [
    { key: "evaluationId", label: "Approved evaluation record ID", required: true },
    { key: "elements", label: "21.21(d)(4) element completeness", type: "textarea", placeholder: "One element per line: (d)(4)(i) | source record | complete or missing" },
    { key: "draftText", label: "Draft notification text", type: "textarea" },
    { key: "approvedBy", label: "Responsible officer (named approver)", placeholder: "Person ID or controlled name" },
    { key: "approvalRationale", label: "Responsible-officer approval rationale", type: "textarea" },
    { key: "submissionEvidence", label: "Submission evidence reference" },
    { key: "purchaserNotification", label: "Purchaser notification record" },
  ],
  procurement_review: [
    { key: "poNumber", label: "Purchase order number", required: true },
    { key: "supplier", label: "Supplier" },
    { key: "clauses", label: "PO clause matrix", type: "textarea", placeholder: "One per line: clause | flowed down? | evidence" },
    { key: "flowdownStatus", label: "Flowdown status", type: "select", options: ["pending", "complete", "exception"] },
  ],
  cgd_package: [
    { key: "itemId", label: "Item / basic component ID", required: true },
    { key: "characteristics", label: "Critical characteristics", type: "textarea", placeholder: "One per line: characteristic | acceptance method | evidence" },
    { key: "acceptanceMethods", label: "Acceptance methods and results", type: "textarea" },
  ],
  independent_review: [
    { key: "subjectType", label: "Subject record type", required: true },
    { key: "subjectId", label: "Subject record ID", required: true },
    { key: "reviewerPersonId", label: "Reviewer from the controlled directory", required: true },
    { key: "reviewerRole", label: "Reviewer role", required: true, type: "select", options: REVIEWER_ROLES },
    { key: "dueAt", label: "Review due date", type: "date" },
    { key: "round", label: "Current round", type: "select", options: ["1", "2"] },
    { key: "comments", label: "Reviewer comments", type: "textarea" },
    { key: "verdict", label: "Verdict", type: "select", options: ["pending", "accepted", "accepted-with-comments", "rejected"] },
    { key: "rounds", label: "Two-round disposition log", type: "textarea", placeholder: "One per line: round | reviewer | verdict | comment | at" },
  ],
  inspection_readiness: [
    { key: "title", label: "Workbook title", required: true },
    { key: "procedure", label: "Inspection procedure", placeholder: "NRC IP 36100" },
    { key: "workbook", label: "Inspection-readiness lines", type: "textarea", placeholder: "One per line: question | evidence | owner | status" },
  ],
  design_change: [
    { key: "changeId", label: "Design change ID", required: true },
    { key: "description", label: "Change description", type: "textarea" },
    { key: "screening", label: "Part 21 screening", type: "select", options: ["pending", "no-impact", "part21-impact"] },
    { key: "part21Impact", label: "Impact rationale", type: "textarea" },
  ],
};

function parseLines(value: unknown, keys: string[]) {
  return String(value ?? "")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split("|").map(part => part.trim());
      return Object.fromEntries(keys.map((key, index) => [key, parts[index] ?? ""]));
    });
}

function initialValues(type: OperationType) {
  const values: Record<string, any> = {};
  for (const field of FIELDS[type]) values[field.key] = "";
  if (type === "evaluation") values.determination = "pending";
  if (type === "procurement_review") values.flowdownStatus = "pending";
  if (type === "independent_review") values.verdict = "pending";
  if (type === "design_change") values.screening = "pending";
  return values;
}

function buildPayload(type: OperationType, values: Record<string, any>) {
  const payload: Record<string, any> = {};
  for (const field of FIELDS[type]) {
    const value = values[field.key];
    if (value === "" || value === undefined || value === null) continue;
    if (field.key === "gates") payload.gates = Object.fromEntries(parseLines(value, ["gate", "reviewer", "note"]).map((row: any) => [row.gate || `gate-${Math.random()}`, row]));
    else if (field.key === "elements") payload.elements = Object.fromEntries(parseLines(value, ["element", "source", "status"]).map((row: any) => [row.element || `element-${Math.random()}`, row]));
    else if (field.key === "lines") payload.lines = parseLines(value, ["clause", "question", "evidence"]);
    else if (field.key === "clauses") payload.clauses = parseLines(value, ["clause", "flowedDown", "evidence"]);
    else if (field.key === "characteristics") payload.characteristics = parseLines(value, ["characteristic", "acceptanceMethod", "evidence"]);
    else if (field.key === "workbook") payload.workbook = parseLines(value, ["question", "evidence", "owner", "status"]);
    else if (field.key === "rounds") payload.rounds = parseLines(value, ["round", "reviewer", "verdict", "comment", "at"]);
    else payload[field.key] = value;
  }
  return payload;
}

function OperationForm({
  auditId,
  type,
  editing,
  canWrite,
  onSaved,
  onCancel,
}: {
  auditId: string;
  type: OperationType;
  editing: Row | null;
  canWrite: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const source = editing ? record(editing) : {};
  const [values, setValues] = useState<Record<string, any>>(() => {
    const base = initialValues(type);
    for (const field of FIELDS[type]) {
      const value = source[field.key];
      if (value === undefined) continue;
      base[field.key] = Array.isArray(value)
        ? value.map((row: any) => Object.values(row).join(" | ")).join("\n")
        : typeof value === "object"
          ? Object.values(value).map((row: any) => typeof row === "object" ? Object.values(row).join(" | ") : String(row)).join("\n")
          : value;
    }
    return base;
  });
  const action = useAction();
  const people = useResource("/api/people");
  const reviewerOptions = rows(people.data, "people").filter((person: Row) =>
    person.active !== false &&
    REVIEWER_ROLES.includes(String(person.roleId)) &&
    (!values.reviewerRole || String(person.roleId) === String(values.reviewerRole)));
  const submit = () =>
    action.run(async () => {
      const body = {
        auditId,
        recordType: type,
        recordId: editing ? id(editing) : undefined,
        expectedRevision: editing?.revision,
        ...buildPayload(type, values),
      };
      const result = await request("/api/part21/operations", body);
      onSaved();
      return result;
    });
  return (
    <form
      className="assurance-form assurance-document-form"
      onSubmit={event => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="assurance-form-grid">
        {FIELDS[type].map(field => (
          <label key={field.key} className={field.type === "textarea" ? "form-span" : ""}>
            {field.label}
            {field.required ? " *" : ""}
            {field.key === "reviewerPersonId" && type === "independent_review" ? (
              <select value={values[field.key] ?? ""} onChange={event => setValues(previous => ({ ...previous, [field.key]: event.target.value }))}>
                <option value="">Select an authorized reviewer…</option>
                {reviewerOptions.map((person: Row) => (
                  <option key={id(person)} value={id(person)}>
                    {text(person.name, id(person))} — {text(person.title, text(person.roleId))} ({text(person.roleId)})
                  </option>
                ))}
              </select>
            ) : field.type === "textarea" ? (
              <>
                <textarea
                  rows={field.key === "memo" || field.key === "draftText" ? 6 : field.key === "lines" && values.lines ? 12 : 4}
                  value={values[field.key] ?? ""}
                  placeholder={field.placeholder}
                  onChange={event => setValues(previous => ({ ...previous, [field.key]: event.target.value }))}
                />
                {type === "checklist" && field.key === "lines" && (
                  <button
                    type="button"
                    className="ghost-button checklist-template-button"
                    onClick={() => setValues(previous => ({
                      ...previous,
                      title: previous.title || "Part 21 supplier audit checklist",
                      lines: previous.lines ? `${previous.lines}\n${checklistAsText()}` : checklistAsText(),
                    }))}
                  >
                    Add the Part 21 master checklist ({PART21_AUDIT_CHECKLIST.length} lines, all five audit stages)
                  </button>
                )}
              </>
            ) : field.type === "select" ? (
              <select value={values[field.key] ?? ""} onChange={event => setValues(previous => ({ ...previous, [field.key]: event.target.value }))}>
                <option value="">Select…</option>
                {(field.options ?? []).map(option => <option key={option} value={option}>{option.replaceAll("-", " ")}</option>)}
              </select>
            ) : (
              <input
                type={field.type === "date" ? "date" : "text"}
                value={values[field.key] ?? ""}
                placeholder={field.placeholder}
                onChange={event => setValues(previous => ({ ...previous, [field.key]: event.target.value }))}
              />
            )}
          </label>
        ))}
      </div>
      <p className="form-note">
        Each save writes a revisioned database record and an immutable assurance event. It does not approve the record, decide reportability or send an NRC notification.
        {type === "independent_review" && " The reviewer list is limited to active people whose directory role is authorized to review; the server revalidates the role, active status and segregation of duties."}
      </p>
      {action.error && <div className="inline-error">{action.error}</div>}
      <div className="assurance-inline">
        <button className="primary-button" type="submit" disabled={!canWrite || action.busy} title={!canWrite ? "A make-changes grant for this audit is required." : undefined}>
          {action.busy ? "Saving…" : editing ? "Save new revision" : `Create ${LABELS[type].toLowerCase()}`}
        </button>
        {editing && <button className="ghost-button" type="button" onClick={onCancel}>Cancel edit</button>}
        {!canWrite && <small>Look-only access. The form is visible so the record shape is inspectable, but saving is disabled.</small>}
      </div>
    </form>
  );
}

function TransitionBar({ auditId, type, row, canWrite, onChanged }: { auditId: string; type: string; row: Row; canWrite: boolean; onChanged: () => void }) {
  const status = text(row.status, "unknown");
  const allowed = NEXT[type]?.[status] ?? [];
  const [note, setNote] = useState("");
  const action = useAction();
  if (!allowed.length) return <small>No further transition is allowed from {status.replaceAll("_", " ")}. The record is terminal or awaiting a different role.</small>;
  return (
    <div className="assurance-inline">
      <input value={note} onChange={event => setNote(event.target.value)} placeholder="Transition note (recorded in the event)" />
      {allowed.map(next => (
        <button
          key={next}
          className="ghost-button"
          disabled={!canWrite || action.busy}
          title={!canWrite ? "A make-changes grant for this audit is required." : undefined}
          onClick={() => action.run(async () => {
            const result = await request(`/api/part21/operations/${type}/${id(row)}/transition`, { auditId, action: next, note });
            onChanged();
            return result;
          })}
        >
          {next.replaceAll("_", " ")}
        </button>
      ))}
      {action.error && <span className="inline-error">{action.error}</span>}
    </div>
  );
}

function RecordsTab({ auditId, canWrite, focusType }: { auditId: string; canWrite: boolean; focusType?: string }) {
  const [type, setType] = useState<OperationType>(() => OPERATION_TYPES.includes(focusType as OperationType) ? focusType as OperationType : "evaluation");
  const [editing, setEditing] = useState<Row | null>(null);
  const resource = useResource(scoped("/api/part21/operations", auditId, { type }));
  const list = rows(resource.data?.records?.[type]);
  return (
    <div className="view-stack">
      <Panel title="Part 21 operation records" subtitle={`Audit ${auditId}. Every row is a revisioned database record with an immutable event.`} actions={<button className="ghost-button" onClick={resource.refresh}><RefreshCw size={14} /> Refresh</button>}>
        <div className="assurance-inline">
          {OPERATION_TYPES.map(item => (
            <button key={item} className={type === item ? "primary-button" : "ghost-button"} onClick={() => { setType(item); setEditing(null); }}>
              {LABELS[item]}
            </button>
          ))}
        </div>
        <ResourceState resource={resource} />
        {!resource.loading && !resource.error && (
          <div className="assurance-record-list">
            {list.map(row => (
              <button className="assurance-record-row" key={id(row)} onClick={() => setEditing(row)}>
                <span>
                  <strong>{label(row)}</strong>
                  <small>{id(row)} · updated {formatWhen(row.updatedAt)} · revision {text(row.revision, "?")}</small>
                </span>
                <Badge>{text(row.status).replaceAll("_", " ")}</Badge>
              </button>
            ))}
            {!list.length && <Empty>No {LABELS[type].toLowerCase()} record exists in this audit yet. Create one below; the list will not be filled with a fixture.</Empty>}
          </div>
        )}
      </Panel>
      {type === "independent_review" && (
        <Panel title="Independent reviewer queue" subtitle="The qualified human reviewer is authoritative. Assignment, round history and verdict stay on the persisted record; an AI challenger is only an aid.">
          <div className="assurance-inline">
            <Badge>{list.filter(row => text(row.status) === "assigned").length} assigned</Badge>
            <Badge>{list.filter(row => text(row.status) === "in_review").length} in review</Badge>
            <Badge>{list.filter(row => ["accepted", "accepted_with_comments", "rejected"].includes(text(row.status))).length} dispositioned</Badge>
          </div>
          <div className="assurance-record-list">
            {list.filter(row => !["closed", "cancelled"].includes(text(row.status))).map(row => (
              <button className="assurance-record-row" key={id(row)} onClick={() => setEditing(row)}>
                <span>
                  <strong>{text(record(row).subjectType)} / {text(record(row).subjectId)}</strong>
                  <small>Reviewer {text(record(row).reviewerPersonId)} · role {text(record(row).reviewerRole, "not recorded")} · due {text(record(row).dueAt, "not set")} · round {text(record(row).round, "1")}</small>
                </span>
                <Badge>{text(row.status).replaceAll("_", " ")}</Badge>
              </button>
            ))}
            {!list.some(row => !["closed", "cancelled"].includes(text(row.status))) && <Empty>No review is waiting for a disposition.</Empty>}
          </div>
        </Panel>
      )}
      <Panel title={editing ? `Edit ${label(editing)}` : `New ${LABELS[type].toLowerCase()}`} subtitle={editing ? `${id(editing)} · revision ${text(editing.revision)}. Saving creates the next revision; it does not overwrite history.` : "The form writes only the fields you provide. Required fields are enforced by the server."}>
        <OperationForm key={`${type}-${editing ? id(editing) : "new"}`} auditId={auditId} type={type} editing={editing} canWrite={canWrite} onSaved={() => { setEditing(null); resource.refresh(); }} onCancel={() => setEditing(null)} />
        {editing && (
          <div className="assurance-inline">
            <button className="ghost-button" type="button" onClick={() => { void download(`/api/part21/operations/${type}/${id(editing)}/export?auditId=${encodeURIComponent(auditId)}`, `${id(editing)}-controlled-output`); }}>
              {type === "audit_program" ? "Download audit report" : type === "inspection_readiness" ? "Download inspection workbook" : "Download controlled output"}
            </button>
            <TransitionBar auditId={auditId} type={type} row={editing} canWrite={canWrite} onChanged={() => { setEditing(null); resource.refresh(); }} />
          </div>
        )}
      </Panel>
    </div>
  );
}

function StagesTab({ auditId, canWrite, evidence }: { auditId: string; canWrite: boolean; evidence: Row[] }) {
  const resource = useResource(scoped("/api/part21/stages", auditId));
  const action = useAction();
  const [selected, setSelected] = useState<number | null>(null);
  const [evidenceId, setEvidenceId] = useState("");
  const [decision, setDecision] = useState("accepted");
  const [rationale, setRationale] = useState("");
  const [gateDecision, setGateDecision] = useState("approve");
  const stages = rows(resource.data?.stages);
  const current = stages.find(stage => Number(stage.stage) === selected) ?? null;
  return (
    <div className="view-stack">
      <Panel title="Eleven-stage execution and gating" subtitle="Stage instances bind the actual governor, evidence decisions and human gate. A phase card is not a stage completion record." actions={<button className="ghost-button" onClick={resource.refresh}><RefreshCw size={14} /> Refresh</button>}>
        <div className="assurance-inline">
          <button className="primary-button" disabled={!canWrite || action.busy} title={!canWrite ? "A make-changes grant is required." : undefined} onClick={() => action.run(async () => { const result = await request("/api/part21/stages/initialize", { auditId }); resource.refresh(); return result; })}>
            Initialize missing stage records
          </button>
          <small>{text(resource.data?.counts?.complete, "0")} complete · {text(resource.data?.counts?.gatePending, "0")} gate pending · {text(resource.data?.counts?.total, "11")} total</small>
        </div>
        {action.error && <div className="inline-error">{action.error}</div>}
        <ResourceState resource={resource} />
        {!resource.loading && !resource.error && (
          <div className="assurance-record-list">
            {stages.map(stage => (
              <button className={`assurance-record-row ${selected === Number(stage.stage) ? "active" : ""}`} key={stage.stage} onClick={() => setSelected(Number(stage.stage))}>
                <span>
                  <strong>{stage.stage}. {text(stage.title)}</strong>
                  <small>{text(stage.phase)} · governor {text(stage.governor?.skillId ?? stage.governorSkillId)} · gate {text(stage.humanGate?.gateId)}</small>
                  <small>{text(stage.stageBinding?.resolution ?? stage.workDetail, "No stage binding explanation returned.")}</small>
                </span>
                <Badge>{text(stage.status).replaceAll("_", " ")}</Badge>
              </button>
            ))}
          </div>
        )}
      </Panel>
      {current && (
        <Panel title={`Stage ${current.stage} — ${text(current.title)}`} subtitle={`${text(current.phase)} · governor ${text(current.governor?.skillId ?? current.governorSkillId)} · gate ${text(current.humanGate?.gateId)}`}>
          <div className="assurance-inline">
            <button className="primary-button" disabled={!canWrite || action.busy || ["complete"].includes(String(current.status)) || current.stageBinding?.governorActive === false} title={!canWrite ? "A make-changes grant is required." : current.stageBinding?.governorActive === false ? "The governor is a draft. A qualified reviewer must activate it before this stage can start." : undefined} onClick={() => action.run(async () => { const result = await request(`/api/part21/stages/${current.stage}/start`, { auditId }); resource.refresh(); return result; })}>
              <Play size={14} /> Start stage
            </button>
            <Badge>{text(current.status).replaceAll("_", " ")}</Badge>
            <Badge>{current.stageBinding?.governorActive === false ? "governor draft — start blocked" : "governor active"}</Badge>
          </div>
          <div className="assurance-form-grid">
            <label>
              Evidence record
              <select value={evidenceId} onChange={event => setEvidenceId(event.target.value)}>
                <option value="">Select registered evidence…</option>
                {evidence.map(item => <option key={id(item)} value={id(item)}>{id(item)} · {label(item)}</option>)}
              </select>
            </label>
            <label>
              Evidence decision
              <select value={decision} onChange={event => setDecision(event.target.value)}>
                <option value="accepted">Accepted</option>
                <option value="rejected">Rejected</option>
                <option value="requested">Requested</option>
              </select>
            </label>
            <label className="form-span">
              Evidence rationale
              <textarea rows={2} value={rationale} onChange={event => setRationale(event.target.value)} />
            </label>
          </div>
          <button className="ghost-button" disabled={!canWrite || action.busy || !evidenceId} title={!evidenceId ? "Select a registered evidence record first." : !canWrite ? "A make-changes grant is required." : undefined} onClick={() => action.run(async () => { const result = await request(`/api/part21/stages/${current.stage}/evidence`, { auditId, evidenceId, decision, rationale }); resource.refresh(); return result; })}>
            Record evidence decision
          </button>
          <hr />
          <h4>Human gate {text(current.humanGate?.gateId)}</h4>
          <p>{text(current.humanGate?.decision, "No gate decision text returned.")}</p>
          <div className="assurance-inline">
            <select value={gateDecision} onChange={event => setGateDecision(event.target.value)}>
              <option value="approve">Approve</option>
              <option value="reject">Reject / return</option>
            </select>
            <input value={rationale} onChange={event => setRationale(event.target.value)} placeholder="Gate rationale (required)" />
            <button className="primary-button" disabled={!canWrite || action.busy || !rationale.trim()} title={!rationale.trim() ? "A written gate rationale is required." : !canWrite ? "A make-changes grant is required." : undefined} onClick={() => action.run(async () => { const result = await request(`/api/part21/stages/${current.stage}/gate`, { auditId, decision: gateDecision, rationale }); resource.refresh(); return result; })}>
              Record gate decision
            </button>
          </div>
          {current.gateDecision && <p><strong>Last gate:</strong> {text(current.gateDecision.decision)} by {text(current.gateDecision.decidedBy)} · {formatWhen(current.gateDecision.decidedAt)} · {text(current.gateDecision.rationale)}</p>}
          {action.error && <div className="inline-error">{action.error}</div>}
        </Panel>
      )}
    </div>
  );
}

function DashboardTab({ auditId, onNavigate }: { auditId: string; onNavigate: (view: string) => void }) {
  const resource = useResource(scoped("/api/part21/program-dashboard", auditId));
  const tiles = rows(resource.data?.tiles);
  return (
    <Panel title="Part 21 program dashboard" subtitle="Every tile names its source record type. No readiness percentage is used as a substitute for program compliance." actions={<button className="ghost-button" onClick={resource.refresh}><RefreshCw size={14} /> Refresh</button>}>
      <ResourceState resource={resource} />
      <div className="metric-grid">
        {tiles.map(tile => (
          <button className="metric-card metric-card-action" key={tile.id} onClick={() => {
            if (OPERATION_TYPES.includes(tile.drill as OperationType)) onNavigate("operations-records");
            else if (tile.drill === "findings") onNavigate("audit");
            else if (tile.drill === "evidence") onNavigate("evidence");
            else onNavigate("operations-stages");
          }}>
            <div className="metric-top"><ClipboardList size={16} /><span className="metric-label">{text(tile.label)}</span></div>
            <div className="metric-value-row"><strong>{text(tile.value)}</strong></div>
            <div className="metric-detail">{text(tile.detail)}</div>
            <small>Source: {text(tile.source)}</small>
          </button>
        ))}
      </div>
      {!tiles.length && !resource.loading && <Empty>No dashboard tile was returned. The screen does not invent a tile.</Empty>}
      <p className="form-note">{text(resource.data?.note, "Every value is sourced from a persisted record.")}</p>
    </Panel>
  );
}

function RulesTab({ auditId }: { auditId: string }) {
  const resource = useResource(scoped("/api/part21/rules", auditId));
  const graph = useResource("/api/part21/regulatory-graph");
  const sections = rows(resource.data?.part21?.sections);
  const criteria = rows(resource.data?.appendixB?.criteria);
  const guidance = rows(resource.data?.guidance);
  return (
    <div className="view-stack">
      <Panel title="Part 21 section coverage, 21.1 through 21.62" subtitle={`Exhaustive appendix ${text(resource.data?.part21?.appendixVersion, "unavailable")} · ${text(resource.data?.part21?.appendixStatus, "status unavailable")}. Presence is not interpretation. Audited means a persisted checklist line exists; referenced means the controlled method cites it.`}>
        <ResourceState resource={resource} />
        <div className="assurance-inline">
          <Badge>{text(resource.data?.part21?.audited, "0")} audited</Badge>
          <Badge>{text(resource.data?.part21?.referenced, "0")} referenced</Badge>
          <Badge>{text(resource.data?.part21?.notApplicable, "0")} not applicable</Badge>
          <Badge>{text(resource.data?.part21?.outOfScope, "0")} out of scope</Badge>
          <Badge>{text(resource.data?.part21?.noSection, "0")} no section</Badge>
        </div>
        <div className="assurance-record-list">
          {sections.map(section => (
            <div className="assurance-record-row" key={section.section}>
              <span><strong>{section.section} · {text(section.title, "No heading in snapshot")}</strong><small>{text(section.rationale, section.present ? "In ingested snapshot" : "Not in ingested snapshot")} · cited by stages {Array.isArray(section.citedByStages) && section.citedByStages.length ? section.citedByStages.join(", ") : "none"} · checklist lines {Array.isArray(section.checklistIds) ? section.checklistIds.length : 0}</small></span>
              <Badge>{text(section.status).replaceAll("_", " ")}</Badge>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Appendix B criteria" subtitle="The method cites ten criteria. Criteria outside that set are shown as not covered rather than implied.">
        <div className="assurance-record-list">
          {criteria.map(criterion => (
            <div className="assurance-record-row" key={criterion.criterion}>
              <span><strong>Criterion {criterion.criterion} · {text(criterion.title, "No heading")}</strong><small>Cited by stages {Array.isArray(criterion.citedByStages) && criterion.citedByStages.length ? criterion.citedByStages.join(", ") : "none"}</small></span>
              <Badge>{text(criterion.status).replaceAll("_", " ")}</Badge>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="NRC guidance on implementing Part 21" subtitle="As listed on the NRC page Guidance on Implementation of 10 CFR Part 21 Requirements. Guidance is an acceptable method, not regulation, and is never counted as a Part 21 provision.">
        <div className="assurance-record-list">
          {guidance.map(item => (
            <div className="assurance-record-row" key={item.id}><span><strong><a href={String(item.url)} target="_blank" rel="noreferrer">{item.id} · {item.title}</a></strong><small>{item.revision ? `${item.revision} · ` : ""}{text(item.purpose, "")}{item.endorsement ? ` ${item.endorsement}` : ""} · {item.label}</small></span><Badge>{item.kind}</Badge></div>
          ))}
        </div>
      </Panel>
      <Panel
        title="Paragraph-level regulation graph"
        subtitle={graph.data?.canProject
          ? "The active ontology admits every required class and relation. Paragraph-level projection is enabled; each finding link and regulatory decision remains human-gated."
          : "The active ontology does not yet admit every required class and relation. Projection remains blocked until a qualified reviewer activates a revision."}
      >
        <ResourceState resource={graph} />
        <div className="assurance-inline">
          <Badge>{graph.data?.canProject ? "projection enabled" : "projection blocked"}</Badge>
          <Badge>active {text(graph.data?.activeOntology?.version, "none")}</Badge>
          <Badge>draft {text(graph.data?.draftOntology?.version, "none")}</Badge>
        </div>
        <p>{text(graph.data?.reason ?? graph.data?.note, "The regulatory graph status is unavailable.")}</p>
        <div className="assurance-record-list">
          {rows(graph.data?.requiredClasses).map(item => (
            <div className="assurance-record-row" key={item.id}><span><strong>{item.id}</strong><small>Active: {item.presentInActive ? "present" : "missing"} · Draft: {item.presentInDraft ? "present" : "missing"}</small></span><Badge>{item.presentInActive ? "active" : "draft only"}</Badge></div>
          ))}
          {rows(graph.data?.requiredRelations).map(item => (
            <div className="assurance-record-row" key={item.id}><span><strong>{item.id}</strong><small>Active: {item.presentInActive ? "present" : "missing"} · Draft: {item.presentInDraft ? "present" : "missing"}</small></span><Badge>{item.presentInActive ? "active" : "draft only"}</Badge></div>
          ))}
        </div>
        <p className="form-note">{text(graph.data?.note)}</p>
      </Panel>
    </div>
  );
}

function CitationsTab({ auditId }: { auditId: string }) {
  const resource = useResource(scoped("/api/part21/citations", auditId));
  const data = record(resource.data);
  const skills = rows(data.skills);
  const paragraphs = rows(data.notificationParagraphs);
  const external = rows(data.externalReferences);
  return (
    <div className="view-stack">
      <Panel title="Citation normalization" subtitle="Exact, narrower-than-provision, external and unresolved are different outcomes. Only unresolved blocks verification.">
        <ResourceState resource={resource} />
        <div className="assurance-inline">
          <Badge>{text(data.totals?.references, "0")} references</Badge>
          <Badge>{text(data.totals?.exact, "0")} exact</Badge>
          <Badge>{text(data.totals?.narrower, "0")} narrower</Badge>
          <Badge>{text(data.totals?.external, "0")} external</Badge>
          <Badge>{text(data.totals?.unresolved, "0")} unresolved</Badge>
          <Badge>{text(data.accountedPercent, "0")}% accounted</Badge>
        </div>
        <div className="assurance-record-list">
          {skills.map(skill => (
            <div className="assurance-record-row" key={skill.skillId}>
              <span><strong>{skill.name}</strong><small>{skill.skillId} · exact {skill.totals.exact} · narrower {skill.totals.narrower} · external {skill.totals.external} · unresolved {skill.totals.unresolved}</small></span>
              <Badge>{skill.citationVerified ? "verified" : "unresolved"}</Badge>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Notification and records paragraphs" subtitle="The paragraphs that govern the notification package and the records retention duty.">
        <div className="assurance-record-list">
          {paragraphs.map(paragraph => (
            <div className="assurance-record-row" key={paragraph.requested}>
              <span><strong>{paragraph.requested}</strong><small>{text(paragraph.reason)}</small></span>
              <Badge>{text(paragraph.status).replaceAll("-", " ")}</Badge>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="External rules" subtitle="These are correctly outside Part 21. They are labelled, not silently folded into the Part 21 citation count.">
        <div className="assurance-record-list">
          {external.map(item => (
            <div className="assurance-record-row" key={item.ref}><span><strong>{item.ref} · {item.title}</strong><small>{item.label} · {item.why}</small></span><Badge>{item.kind}</Badge></div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function ClocksTab({ auditId }: { auditId: string }) {
  const resource = useResource(scoped("/api/part21/clock-worker", auditId));
  const process = useResource("/api/part21/process");
  const action = useAction();
  const heartbeats = rows(resource.data?.heartbeats);
  const notices = rows(resource.data?.notices);
  return (
    <div className="view-stack">
      <Panel title="Durable Part 21 clock worker" subtitle="A notice is durable only when a worker writes it against an immutable deadline revision. A date computed on page load is not a clock." actions={<button className="ghost-button" onClick={resource.refresh}><RefreshCw size={14} /> Refresh</button>}>
        <ResourceState resource={resource} />
        <div className="assurance-inline">
          <Badge>{resource.data?.healthy ? "worker healthy" : "worker not healthy"}</Badge>
          <Badge>{text(resource.data?.totals?.notices, "0")} notices</Badge>
          <Badge>{text(process.data?.calendar?.approvalStatus, "calendar status unavailable")}</Badge>
          <Badge>calendar {text(process.data?.calendarPolicy?.version, "not configured")}</Badge>
          <button className="primary-button" disabled={action.busy} onClick={() => action.run(async () => { const result = await request("/api/part21/clock-worker/run", {}); resource.refresh(); return result; })}>Run a pass now</button>
        </div>
        <p className="form-note">{text(process.data?.calendarPolicy?.status === "active" ? "The declared business calendar is active and approved for reliance." : "The declared business calendar is a draft. Working-day deadlines are provisional until the client supplies its site calendar and a qualified reviewer activates the policy.", "The calendar policy status is unavailable.")}</p>
        {action.error && <div className="inline-error">{action.error}</div>}
        <div className="assurance-record-list">
          {heartbeats.map(beat => (
            <div className="assurance-record-row" key={beat.worker_id}><span><strong>{beat.worker_id}</strong><small>Last run {formatWhen(beat.last_run_at)} · {beat.runs} passes · {beat.notices_created} notices · scanned {beat.last_scanned}</small></span><Badge>{beat.last_error ? "error" : "healthy"}</Badge></div>
          ))}
          {!heartbeats.length && !resource.loading && <Empty>No heartbeat exists. The worker has not completed a durable pass.</Empty>}
        </div>
      </Panel>
      <Panel title="Recent durable notices" subtitle="Reminders and overdue notices written by the worker, with the exact deadline revision and policy snapshot.">
        <div className="assurance-record-list">
          {notices.map(notice => (
            <div className="assurance-record-row" key={notice.notice_key}>
              <span><strong>{notice.audit_id} · {notice.case_id} · {notice.branch}</strong><small>{text(record(notice.payload).kind)} · due {formatWhen(notice.due_at)} · observed {formatWhen(notice.observed_at)} · policy {text(record(notice.payload).policyId)} {text(record(notice.payload).policyVersion)}</small></span>
              <Badge>{text(record(notice.payload).kind)}</Badge>
            </div>
          ))}
          {!notices.length && !resource.loading && <Empty>No durable notice exists yet.</Empty>}
        </div>
      </Panel>
    </div>
  );
}

export function Operations({ auditId, canWrite, portfolio, onNavigate }: { auditId: string; canWrite: boolean; portfolio: Row; onNavigate: (view: string) => void }) {
  const [tab, setTab] = useState("dashboard");
  const evidence = useMemo(() => rows(portfolio.evidence), [portfolio]);
  const tabs = [
    { id: "dashboard", label: "Program dashboard", icon: ClipboardList },
    { id: "stages", label: "Stage execution", icon: GitBranch },
    { id: "records", label: "Records", icon: FileCheck2 },
    { id: "rules", label: "Rules reference", icon: ShieldCheck },
    { id: "citations", label: "Citations", icon: CheckCircle2 },
    { id: "clocks", label: "Durable clocks", icon: CalendarClock },
  ];
  return (
    <div className="view-stack">
      <div className="assurance-inline">
        {tabs.map(item => (
          <button key={item.id} className={tab === item.id ? "primary-button" : "ghost-button"} onClick={() => setTab(item.id)}>
            <item.icon size={14} /> {item.label}
          </button>
        ))}
      </div>
      {tab === "dashboard" && <DashboardTab auditId={auditId} onNavigate={view => {
        if (view === "operations-records") { setTab("records"); return; }
        if (view === "operations-stages") { setTab("stages"); return; }
        onNavigate(view);
      }} />}
      {tab === "stages" && <StagesTab auditId={auditId} canWrite={canWrite} evidence={evidence} />}
      {tab === "records" && <RecordsTab auditId={auditId} canWrite={canWrite} />}
      {tab === "rules" && <RulesTab auditId={auditId} />}
      {tab === "citations" && <CitationsTab auditId={auditId} />}
      {tab === "clocks" && <ClocksTab auditId={auditId} />}
      <Panel title="What this workspace will not do" subtitle="The limits are part of the control, not a disclaimer hidden in a footer.">
        <div className="assurance-inline">
          <Badge><AlertTriangle size={12} /> No automatic reportability decision</Badge>
          <Badge><XCircle size={12} /> No NRC transmission</Badge>
          <Badge><ShieldCheck size={12} /> Qualified human gate required</Badge>
        </div>
        <p>Records are written to MySQL with an immutable event. A stage gate requires an eligible role, a written rationale and segregation of duties. A notification package cannot be marked submitted until its 21.21(d)(4) elements are recorded and the responsible officer approves it. The application never converts an agent recommendation into a regulatory conclusion.</p>
      </Panel>
    </div>
  );
}
