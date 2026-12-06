import { useEffect, useState } from "react";
import { request, scoped, useAction, useResource } from "./api";
import { ErrorNotice } from "./Common";
import { setAdvisorFocus } from "./advisorContext";
import { NOTICE_KINDS, WRITTEN_REPORT_ELEMENTS, noticeContentIssues, type NoticeKind } from "@shared/part21-notices";
import "./casework.css";

const when = (value: unknown) => {
  const t = Date.parse(String(value ?? ""));
  return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : String(value ?? "");
};

type Issue = { id: string; severity: "block" | "flag"; message: string; ask: string; citation: string; rule?: string };
type View = {
  caseId: string; title: string; revision: number; closed: boolean;
  facts: any;
  schedule: { label?: string; citation?: string; status: string; localDue?: string; dueAt?: string; explanation?: string }[];
  completeness: { ready: boolean; issues: Issue[]; daysToEvaluate: number | null; late: boolean };
  history: { change?: string; revision: number; at: string; by: string; evaluationRevision: number | null; outcome: string | null; signoffs: number; basis?: string | null; pushback?: { id: string; severity: string; message: string }[] | null }[];
  metadataOnly?: boolean;
  you: { roles: string[]; allowed: string[]; actor: string };
};

const FIELDS: { key: string; label: string; hint: string; rows?: number }[] = [
  { key: "basicComponentBasis", label: "Why is (or isn't) this a basic component?", hint: "Name the PO, quality level and how the item is used. 10 CFR 21.3", rows: 2 },
  { key: "purchaseOrderRefs", label: "Purchase orders that invoke Part 21", hint: "10 CFR 21.31", rows: 1 },
  { key: "safetyFunction", label: "Safety function and margin", hint: "What the item does, and the analysed margin or diverse backup", rows: 3 },
  { key: "asFound", label: "As-found condition, with numbers", hint: "For example +0.15 V against ±0.50 V tolerance, with the report number", rows: 2 },
  { key: "verification", label: "Verification performed", hint: "What was re-tested, how, and the results", rows: 3 },
  { key: "extentOfCondition", label: "Extent of condition", hint: "Lots, serial numbers, customers, quarantined stock", rows: 2 },
  { key: "basis", label: "Technical basis for the conclusion", hint: "Tie the numbers to the conclusion. Hedges like 'probably fine' will be challenged.", rows: 5 },
];

const SIGN: Record<string, { action: string; label: string; needs: string }> = {
  "closure.propose": { action: "propose", label: "Propose closure (not reportable)", needs: "engineering" },
  "closure.coapprove": { action: "coapprove", label: "Co-approve closure", needs: "QA lead" },
  "closure.approve": { action: "approve", label: "Approve closure", needs: "Responsible Officer" },
  "reportable.recommend": { action: "recommend_reportable", label: "Recommend: reportable", needs: "engineering" },
  "reportable.route": { action: "route_reportable", label: "Route to the Responsible Officer", needs: "QA lead" },
  "reportable.sign": { action: "sign_reportable", label: "Sign: reportable (starts NRC clocks)", needs: "Responsible Officer" },
};

/** The clock is met when the notice is sent, not when it is signed. */
function SendRecord({ kind, busy, onSave }: { kind: string; busy: boolean; onSave: (body: object) => void }) {
  const nrc = ["interim", "nrc_initial", "nrc_written"].includes(kind);
  const [f, setF] = useState({ method: kind === "nrc_initial" ? "fax" : "email", sentAt: "", recipients: "", confirmation: "" });
  return (
    <div className="cw-late">
      <p className="cw-muted">Signed, not yet recorded as sent. The deadline is met when it goes out.{kind === "nrc_initial" ? " For a fax, call the NRC Operations Center to confirm it arrived (10 CFR 21.21(d)(3)(i))." : ""}</p>
      <div className="cw-row">
        <select value={f.method} onChange={e => setF({ ...f, method: e.target.value })} aria-label="How it was sent">
          <option value="fax">Fax</option><option value="phone">Phone</option><option value="email">Email</option><option value="mail">Mail</option><option value="portal">Portal</option>
        </select>
        <input type="datetime-local" value={f.sentAt} onChange={e => setF({ ...f, sentAt: e.target.value })} aria-label="When it was sent" />
      </div>
      {!nrc && <input value={f.recipients} onChange={e => setF({ ...f, recipients: e.target.value })} placeholder="Sent to (purchasers or licensees, separated by ;)" />}
      <input value={f.confirmation} onChange={e => setF({ ...f, confirmation: e.target.value })} placeholder={nrc ? "Receipt confirmed by (NRC Operations Center officer, event number)" : "Receipt confirmed by"} />
      <button type="button" className="ghost-button" disabled={busy || !f.sentAt || f.confirmation.trim().length < 10} onClick={() => onSave({ ...f, sentAt: new Date(f.sentAt).toISOString() })}>Record that it was sent</button>
    </div>
  );
}

function Notices({ auditId, caseId, notices, allowed, canWrite, closed, onDone }: { auditId: string; caseId: string; notices: any[]; allowed: string[]; canWrite: boolean; closed: boolean; onDone: () => Promise<unknown> }) {
  const [kind, setKind] = useState<NoticeKind>("nrc_initial");
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [elements, setElements] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const act = useAction();
  const may = (a: string) => canWrite && allowed.includes(a);
  const post = (path: string, body: object) => act.run(async () => { await request(`/api/part21/casework/${encodeURIComponent(caseId)}/${path}`, { auditId, ...body }); await onDone(); return true; });
  const startEdit = (n?: any) => {
    const latest = n?.versions?.[n.versions.length - 1];
    setEditing(n?.id ?? "new");
    if (n) setKind(n.kind);
    setText(latest?.text ?? "");
    setElements(latest?.elements ?? {});
  };
  const issues = noticeContentIssues(kind, text, elements);
  return (
    <section className="cw-panel">
      <h4>Notices</h4>
      <p className="cw-muted">Engineering drafts the text, QA prepares and verifies it, and the Responsible Officer gives final sign-off. Each change is a new version; earlier versions stay on record.</p>
      {notices.map(n => {
        const latest = n.versions[n.versions.length - 1];
        const k = NOTICE_KINDS[n.kind as NoticeKind];
        const status = n.signed ? `Signed by ${n.signed.actor}, ${new Date(n.signed.at).toLocaleString()}` : n.prepared && n.prepared.version === latest?.version ? `Prepared by ${n.prepared.actor}; waiting for Responsible Officer sign-off` : `Draft version ${latest?.version ?? 0}; waiting for QA`;
        return (
          <div key={n.id} className="cw-notice">
            <div className="cw-notice-head"><strong>{k?.label ?? n.kind}</strong><span className="cw-cite">{k?.citation}</span><span className="cw-muted">{status}</span></div>
            {latest && <p className="cw-notice-text">{latest.text}</p>}
            {latest && Object.keys(latest.elements ?? {}).length > 0 && (
              <dl className="cw-elements">{WRITTEN_REPORT_ELEMENTS.map(el => <div key={el.id}><dt>{el.citation}</dt><dd>{latest.elements[el.id] || "—"}</dd></div>)}</dl>
            )}
            <small className="cw-muted">{n.versions.length} version{n.versions.length === 1 ? "" : "s"} · last by {latest?.actor}</small>
            {n.sent && <p className="cw-muted">Sent by {n.sent.method} {new Date(n.sent.at).toLocaleString()} ({n.sent.actor}). Receipt: {n.sent.confirmation}</p>}
            {n.signed && !n.sent && (may("notice.prepare") || may("notice.signoff")) && <SendRecord kind={n.kind} busy={act.busy} onSave={body => void post("notice/sent", { noticeId: n.id, ...body })} />}
            {!n.signed && !closed && (
              <div className="cw-actions">
                {may("notice.draft") && <button type="button" className="ghost-button" onClick={() => startEdit(n)}>Write a new version</button>}
                {may("notice.prepare") && <button type="button" className="ghost-button" disabled={act.busy} onClick={() => void post("notice/prepare", { noticeId: n.id, note })}>Prepare and verify</button>}
                {may("notice.signoff") && <button type="button" className="primary-button" disabled={act.busy} onClick={() => void post("notice/sign", { noticeId: n.id, note })}>Final sign-off</button>}
              </div>
            )}
          </div>
        );
      })}
      {!notices.length && <p className="cw-muted">No notices yet.</p>}
      {(may("notice.prepare") || may("notice.signoff")) && notices.some(n => !n.signed) && <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note with your preparation or sign-off" />}
      {may("notice.draft") && !closed && editing === null && <button type="button" className="ghost-button" onClick={() => startEdit()}>Draft a notice</button>}
      {editing !== null && (
        <div className="cw-notice-form">
          {editing === "new" && (
            <label className="cw-label">Kind of notice
              <select value={kind} onChange={e => setKind(e.target.value as NoticeKind)}>
                {Object.entries(NOTICE_KINDS).map(([id, k]) => <option key={id} value={id}>{k.label} ({k.citation})</option>)}
              </select>
            </label>
          )}
          <p className="cw-muted">{NOTICE_KINDS[kind].due}.</p>
          <label className="cw-label">Notice text<textarea rows={6} value={text} onChange={e => setText(e.target.value)} /></label>
          {kind === "nrc_written" && WRITTEN_REPORT_ELEMENTS.map(el => (
            <label key={el.id} className="cw-label">{el.citation}: {el.label}<textarea rows={2} value={elements[el.id] ?? ""} onChange={e => setElements(x => ({ ...x, [el.id]: e.target.value }))} /></label>
          ))}
          {issues.length > 0 && <ul className="cw-issues">{issues.map(i => <li key={i} className="flag"><span>{i}</span></li>)}</ul>}
          <ErrorNotice error={act.error} />
          <div className="cw-actions">
            <button type="button" className="primary-button" disabled={act.busy} onClick={() => void post("notice", { noticeId: editing === "new" ? undefined : editing, kind, text, elements }).then(ok => ok && setEditing(null))}>Save version</button>
            <button type="button" className="ghost-button" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}
      {editing === null && <ErrorNotice error={act.error} />}
    </section>
  );
}

const csvList = (a: unknown) => (Array.isArray(a) ? a : String(a ?? "").split(/[,;\n]+/)).map(x => String(x).trim()).filter(Boolean);
/** Affected items: what 21.21(d)(4)(vi) asks for and the purchaser record kept 10 years under 21.51(a)(3). */
function Traceability({ value, disabled, onChange }: { value: any; disabled: boolean; onChange: (t: any) => void }) {
  const t = value ?? { partNumber: "", customerPo: "", subtierPos: [], lots: [], serials: [], disposition: "", purchasers: [] };
  const set = (k: string, v: unknown) => onChange({ ...t, [k]: v });
  const csv = (a: unknown) => (Array.isArray(a) ? a.join(", ") : String(a ?? ""));
  const purchasers: any[] = t.purchasers ?? [];
  const setP = (i: number, k: string, v: unknown) => set("purchasers", purchasers.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  return (
    <fieldset className="cw-trace">
      <legend>Affected items (10 CFR 21.21(d)(4)(vi); purchaser records kept 10 years, 21.51(a)(3))</legend>
      <div className="cw-choices">
        <label>Part or service<input value={t.partNumber ?? ""} disabled={disabled} onChange={e => set("partNumber", e.target.value)} placeholder="PN-RLY-400-SAF" /></label>
        <label>Customer PO<input value={t.customerPo ?? ""} disabled={disabled} onChange={e => set("customerPo", e.target.value)} /></label>
        <label>Sub-supplier POs<input value={csv(t.subtierPos)} disabled={disabled} onChange={e => set("subtierPos", e.target.value)} placeholder="Comma-separated" /></label>
        <label>Lots or batches<input value={csv(t.lots)} disabled={disabled} onChange={e => set("lots", e.target.value)} placeholder="Comma-separated" /></label>
        <label>Serial numbers<input value={csv(t.serials)} disabled={disabled} onChange={e => set("serials", e.target.value)} placeholder="Comma-separated" /></label>
        <label>Disposition
          <select value={t.disposition ?? ""} disabled={disabled} onChange={e => set("disposition", e.target.value)}>
            <option value="">Not recorded</option><option value="quarantined">Quarantined</option><option value="reworked_and_verified">Reworked and verified</option><option value="shipped_to_customer">Shipped to customer</option><option value="scrapped">Scrapped</option><option value="mixed">Mixed</option>
          </select>
        </label>
      </div>
      {csvList(t.subtierPos).map(po => {
        const fd: any[] = t.subtierFlowdown ?? [];
        const row = fd.find(f => f.po === po) ?? { po, part21Clause: "", reason: "" };
        const setFd = (k: string, v: string) => set("subtierFlowdown", [...fd.filter(f => f.po !== po), { ...row, [k]: v }]);
        return (
          <div key={po} className="cw-row">
            <span className="cw-muted">{po} invokes Part 21?</span>
            <select value={row.part21Clause} disabled={disabled} onChange={e => setFd("part21Clause", e.target.value)} aria-label={`${po} invokes Part 21`}>
              <option value="">Not answered</option><option value="yes">Yes</option><option value="no">No</option>
            </select>
            {row.part21Clause === "no" && <input value={row.reason} disabled={disabled} placeholder="Why not (rule R-PROC-02, 10 CFR 21.31)" onChange={e => setFd("reason", e.target.value)} />}
          </div>
        );
      })}
      {purchasers.map((p, i) => (
        <div key={i} className="cw-purchaser">
          <input value={p.name ?? ""} disabled={disabled} onChange={e => setP(i, "name", e.target.value)} placeholder="Purchaser" />
          <input value={p.facility ?? ""} disabled={disabled} onChange={e => setP(i, "facility", e.target.value)} placeholder="Plant or facility" />
          <input type="date" value={p.deliveryDate ?? ""} disabled={disabled} onChange={e => setP(i, "deliveryDate", e.target.value)} aria-label="Delivery date" />
          <input type="number" min={0} value={p.quantity ?? ""} disabled={disabled} onChange={e => setP(i, "quantity", e.target.value)} placeholder="Qty" aria-label="Quantity shipped" />
          {!disabled && <button type="button" className="ghost-button" onClick={() => set("purchasers", purchasers.filter((_, j) => j !== i))}>Remove</button>}
        </div>
      ))}
      {!disabled && <button type="button" className="ghost-button" onClick={() => set("purchasers", [...purchasers, { name: "", facility: "", deliveryDate: "", quantity: "" }])}>Add a purchaser</button>}
    </fieldset>
  );
}

/** 10 CFR 21.21(d)(2): the NRC already has it in writing (rule R-NRC-05). Only the Responsible Officer records this. */
function AlreadyNotified({ auditId, caseId, v, may, docs, onDone }: { auditId: string; caseId: string; v: any; may: (a: string) => boolean; docs: any[]; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState({ documentId: "", description: "" });
  const act = useAction();
  const a = v.facts.nrcAlreadyNotified;
  const routed = (v.facts.signoffs ?? []).some((x: any) => x.action === "route_reportable");
  if (a) return <section className="cw-panel"><h4>NRC already notified in writing (10 CFR 21.21(d)(2))</h4><p>Recorded by {a.actor}, {when(a.at)}: {a.description}</p></section>;
  if (!routed || v.closed || !may("reportable.sign")) return null;
  return (
    <section className="cw-panel">
      <h4>NRC already notified in writing? (10 CFR 21.21(d)(2))</h4>
      <p className="cw-muted">If you know the NRC has already been told in writing about this defect (for example by the licensee or another supplier), notification isn't required. Link that written notice; the NRC clocks then stop.</p>
      <select value={f.documentId} onChange={e => setF({ ...f, documentId: e.target.value })} aria-label="Written notice the NRC received">
        <option value="">The written notice (from Documents)…</option>
        {docs.map((d: any) => <option key={d.id} value={d.id}>{d.title}</option>)}
      </select>
      <textarea rows={2} placeholder="Who notified the NRC, when, and the reference" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
      <button type="button" className="ghost-button" disabled={act.busy || !f.documentId || f.description.trim().length < 30} onClick={() => void act.run(async () => { await request(`/api/part21/casework/${encodeURIComponent(caseId)}/nrc-already-notified`, { auditId, ...f }); await onDone(); return true; })}>Record it</button>
      <ErrorNotice error={act.error} />
    </section>
  );
}

/** 10 CFR 21.21(b): the organization can't perform the evaluation, so purchasers evaluate it. */
function CannotEvaluate({ auditId, caseId, v, may, onDone }: { auditId: string; caseId: string; v: any; may: (a: string) => boolean; onDone: () => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  const [told, setTold] = useState({ recipients: "", notifiedAt: "" });
  const act = useAction();
  const s = v.facts.supplier;
  const post = (path: string, body: object) => act.run(async () => { await request(`/api/part21/casework/${encodeURIComponent(caseId)}/${path}`, { auditId, ...body }); await onDone(); return true; });
  if (!s && (v.closed || !may("notice.prepare"))) return null;
  const clock = v.schedule.find((r: any) => r.id === "supplier-notification");
  return (
    <section className="cw-panel">
      <h4>Can't evaluate it here (10 CFR 21.21(b))</h4>
      {!s ? (
        <>
          <p className="cw-muted">If your organization doesn't have what it needs to decide whether this is a defect, tell the purchasers or affected licensees within 5 working days so they can evaluate it. You then close the case as referred, not as "not reportable".</p>
          <textarea rows={2} placeholder="Why it can't be evaluated here (for example, no access to the plant's design basis)" value={reason} onChange={e => setReason(e.target.value)} />
          <button type="button" className="ghost-button" disabled={act.busy || reason.trim().length < 20} onClick={() => void post("cannot-evaluate", { reason })}>Record that we can't evaluate it</button>
        </>
      ) : (
        <>
          <p>Recorded {when(s.determinedAt)}{s.recordedBy ? ` by ${s.recordedBy}` : ""}{s.reason ? `: ${s.reason}` : "."}</p>
          {clock && <p className={clock.status === "overdue" || clock.status === "satisfied_late" ? "cw-warn" : "cw-muted"}>Purchasers must be told by {when(clock.localDue ?? clock.dueAt)} ({String(clock.status).replace(/_/g, " ")}).</p>}
          {s.notifiedAt ? <p>Told {s.recipients.join(", ")} on {when(s.notifiedAt)}.</p> : may("notice.prepare") && !v.closed && (
            <div className="cw-late">
              <textarea rows={2} placeholder="Purchasers or affected licensees told, one per line" value={told.recipients} onChange={e => setTold(t => ({ ...t, recipients: e.target.value }))} />
              <input type="datetime-local" value={told.notifiedAt} onChange={e => setTold(t => ({ ...t, notifiedAt: e.target.value }))} />
              <button type="button" className="ghost-button" disabled={act.busy || !told.recipients.trim() || !told.notifiedAt} onClick={() => void post("purchasers-told", { recipients: told.recipients, notifiedAt: new Date(told.notifiedAt).toISOString() })}>Record who was told</button>
            </div>
          )}
          {s.notifiedAt && !v.closed && (may("closure.coapprove") || may("closure.approve")) && <button type="button" className="primary-button" disabled={act.busy} onClick={() => void post("close-referred", {})}>Close as referred to purchasers</button>}
        </>
      )}
      <ErrorNotice error={act.error} />
    </section>
  );
}

const FLOW_LABEL: Record<string, string> = { screening: "QA screening the observation", evaluation: "Engineering evaluation", qa_review: "QA review and closure", officer_routing: "Routing to the Responsible Officer", nrc_initial: "2-day initial NRC notification", nrc_written: "30-day written NRC report", referral: "Referral to purchasers (21.21(b))" };
/** Where this case is in its Dify flow. The flow runs in Dify; the rules and records stay here. */
function CaseFlow({ auditId, caseId, revision }: { auditId: string; caseId: string; revision: number }) {
  const flow = useResource<{ configured: boolean; flow: any }>(scoped(`/api/part21/casework/${encodeURIComponent(caseId)}/flow`, auditId));
  useEffect(() => { const t = setTimeout(() => void flow.refresh(), 1500); return () => clearTimeout(t); }, [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = flow.data?.flow;
  if (!flow.data?.configured || !f) return null;
  const text = f.status === "waiting" ? `Waiting for: ${FLOW_LABEL[f.waitingFor] ?? f.waitingFor}` : f.status === "finished" ? "Flow finished" : f.status === "failed" ? `Flow stopped: ${f.error ?? "unknown error"}` : "Flow running";
  return (
    <p className={`cw-flow ${f.status}`}>
      <strong>Dify flow</strong> · {text}
      {f.runId && f.difyLogsUrl && <> · <a href={f.difyLogsUrl} target="_blank" rel="noreferrer">see the run in Dify</a></>}
    </p>
  );
}

function CaseDetail({ auditId, caseId, canWrite }: { auditId: string; caseId: string; canWrite: boolean }) {
  const view = useResource<View>(scoped(`/api/part21/casework/${encodeURIComponent(caseId)}`, auditId));
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [comment, setComment] = useState("");
  const [note, setNote] = useState("");
  const [late, setLate] = useState({ note: "", correctiveActionRef: "" });
  const act = useAction();
  const docs = useResource<{ documents: any[] }>(scoped("/api/documents", auditId));
  const docList = docs.data?.documents ?? [];
  const v = view.data;
  useEffect(() => { if (v) setDraft({ ...(v.facts.evaluationDraft ?? {}) }); }, [v?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (v) setAdvisorFocus({ caseId, caseTitle: v.title, section: "Evaluation" }); return () => setAdvisorFocus({}); }, [v?.title, caseId]); // eslint-disable-line react-hooks/exhaustive-deps
  const focusSection = (section: string) => v && setAdvisorFocus({ caseId, caseTitle: v.title, section });
  if (!v) return <p className="cw-muted">{view.error ? view.error.message : "Loading the case…"}</p>;
  const may = (a: string) => canWrite && v.you.allowed.includes(a);
  const run = (path: string, body: unknown) => act.run(async () => { await request(`/api/part21/casework/${encodeURIComponent(caseId)}/${path}`, { auditId, ...(body as object) }); await view.refresh(); return true; });
  const blocks = v.completeness.issues.filter(i => i.severity === "block");
  const draftOutcome = v.facts.evaluationDraft?.outcome;
  const currentRev = v.facts.evaluationDraft?.revision;
  const done = new Set((v.facts.signoffs ?? []).filter((x: any) => x.evaluationRevision === currentRev).map((x: any) => x.action));
  // Show only the sign-offs that fit this evaluation's outcome and haven't been given yet.
  const relevant = (action: string) => !done.has(action) && (["propose", "coapprove", "approve"].includes(action) ? draftOutcome === "not_reportable" : draftOutcome === "reportable");
  const set = (key: string, value: unknown) => setDraft(d => ({ ...d, [key]: value }));
  return (
    <div className="cw-case">
      <div className="cw-case-head">
        <div>
          <h3>{v.title}</h3>
          <p className="cw-muted">{v.caseId} · record revision {v.revision} · your roles: {v.you.roles.join(", ") || "none for Part 21"}</p>
          <p className="cw-muted" title="The rule set is the approved configuration, eCFR snapshot and rule-engine version a case is judged under. Closed cases keep the version they closed under.">
            Rule set: opened under {v.facts?.ruleSet?.atOpen?.id ?? "not recorded (opened before versioning)"}
            {v.facts?.ruleSet?.inForce && v.facts.ruleSet.inForce.id !== v.facts.ruleSet.atOpen?.id ? `, now judged under ${v.facts.ruleSet.inForce.id}` : ""}
            {v.facts?.ruleSet?.atClose ? `, closed under ${v.facts.ruleSet.atClose.id}` : v.closed ? ", closed before versioning" : ""}
          </p>
        </div>
        {may("export.package") && (
          <div className="cw-row">
            <a className="ghost-button" href={`/api/part21/casework/${encodeURIComponent(caseId)}/export?auditId=${encodeURIComponent(auditId)}`}>Export audit package</a>
            {!v.metadataOnly && <a className="ghost-button" title="Machine-readable package with a SHA-256 an auditor can check with verify_export.py" href={`/api/part21/casework/${encodeURIComponent(caseId)}/export.json?auditId=${encodeURIComponent(auditId)}`}>Export JSON</a>}
          </div>
        )}
      </div>

      <CaseFlow auditId={auditId} caseId={caseId} revision={v.revision} />

      <section className="cw-clocks">
        {v.schedule.filter(s => s.status !== "not_required").map((s, i) => (
          <div key={i} className={`cw-clock ${s.status}`}>
            <strong>{s.label}</strong>
            <span>{s.status.replace(/_/g, " ")}{s.localDue || s.dueAt ? ` · due ${when(s.localDue ?? s.dueAt)}` : ""}</span>
            <small>{s.citation}</small>
          </div>
        ))}
      </section>

      {v.metadataOnly && <p className="cw-warn">You're seeing metadata only. Evaluation text, comments and notices are visible to engineering, QA and the Responsible Officer.</p>}
      {!v.metadataOnly && v.facts.discovery && (
        <section className="cw-panel cw-discovery" onMouseEnter={() => focusSection("Screening and discovery")}>
          <h4>Discovery</h4>
          <p>Documented {new Date(v.facts.discovery.documentedAt).toLocaleString()} by {v.facts.discovery.recordedBy ?? "—"}. {v.facts.discovery.basis}</p>
          {v.facts.discoveryCheck ? <p className="cw-muted">Checked by {v.facts.discoveryCheck.actor}, {new Date(v.facts.discoveryCheck.at).toLocaleString()}: {v.facts.discoveryCheck.note}</p>
            : v.completeness.issues.some(i => i.id === "discovery-check") ? (
              v.you.allowed.includes("discovery.check") ? (
                <div className="cw-row"><input value={comment} onChange={e => setComment(e.target.value)} placeholder="What you checked: the screening record, date and basis" /><button type="button" className="ghost-button" disabled={act.busy || comment.trim().length < 10} onClick={() => void run("discovery-check", { note: comment }).then(() => setComment(""))}>Confirm discovery date</button></div>
              ) : <p className="cw-warn">Waiting for a QA lead to check the discovery date.</p>
            ) : null}
        </section>
      )}

      <div className="cw-grid">
        <section className="cw-panel" onFocusCapture={() => focusSection("Evaluation")} onMouseEnter={() => focusSection("Evaluation")}>
          <h4>Engineering evaluation {v.facts.evaluationDraft ? `(revision ${v.facts.evaluationDraft.revision})` : ""}</h4>
          {!may("evaluation.edit") && <p className="cw-muted">Only engineering writes the evaluation. You can read it{may("evaluation.comment") ? " and comment" : ""}.</p>}
          <div className="cw-choices">
            <label>Basic component?
              <select value={draft.basicComponent ?? ""} disabled={!may("evaluation.edit")} onChange={e => set("basicComponent", e.target.value || undefined)}>
                <option value="">Not answered</option><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Unknown</option>
              </select>
            </label>
            <label>Part 21 on the PO?
              <select value={draft.part21OnPurchaseOrder ?? ""} disabled={!may("evaluation.edit")} onChange={e => set("part21OnPurchaseOrder", e.target.value || undefined)}>
                <option value="">Not answered</option><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Unknown</option>
              </select>
            </label>
            <label>Dedicated commercial grade item?
              <select value={draft.commercialGradeDedicated ?? ""} disabled={!may("evaluation.edit")} onChange={e => set("commercialGradeDedicated", e.target.value || undefined)}>
                <option value="">Not answered</option><option value="no">No</option><option value="yes">Yes</option>
              </select>
            </label>
            <label>Outcome
              <select value={draft.outcome ?? ""} disabled={!may("evaluation.edit")} onChange={e => set("outcome", e.target.value || undefined)}>
                <option value="">Not decided</option><option value="not_reportable">Not reportable</option><option value="reportable">Reportable</option><option value="incomplete">Can't complete</option>
              </select>
            </label>
            <label>Evaluation completed
              <input type="datetime-local" max={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} value={draft.completedAt ? String(draft.completedAt).slice(0, 16) : ""} disabled={!may("evaluation.edit")} onChange={e => set("completedAt", e.target.value ? new Date(e.target.value).toISOString() : undefined)} />
            </label>
          </div>
          {draft.outcome === "not_reportable" && (v.facts.signoffs ?? []).some((x: any) => x.action === "route_reportable") && !v.facts.reversal && (
            <label className="cw-label cw-warnbox">Why the routed reportable call is being reversed (the Responsible Officer is alerted and must approve; NRC clocks keep running until then)
              <textarea rows={2} value={draft.reversalReason ?? ""} placeholder="What new evidence or analysis changes the call. Rule R-RO-03, 10 CFR 21.21(a)(3)" disabled={!may("evaluation.edit")} onChange={e => set("reversalReason", e.target.value)} />
            </label>
          )}
          {v.facts.reversal && <p className="cw-warn">Reversal approved by {v.facts.reversal.actor}, {when(v.facts.reversal.approvedAt)}: {v.facts.reversal.note}</p>}
          {draft.basicComponent === "no" && draft.part21OnPurchaseOrder === "yes" && (
            <label className="cw-label">Purchaser's written confirmation that it isn't a basic component
              <textarea rows={2} value={draft.purchaserScopeConfirmation ?? ""} placeholder="Who confirmed, when, and the letter or email reference. The PO says Part 21 applies, so 'no' needs this. 10 CFR 21.3, 21.31" disabled={!may("evaluation.edit")} onChange={e => set("purchaserScopeConfirmation", e.target.value)} />
            </label>
          )}
          {FIELDS.map(f => (
            <label key={f.key} className="cw-label">{f.label}
              <textarea rows={f.rows ?? 2} value={draft[f.key] ?? ""} placeholder={f.hint} disabled={!may("evaluation.edit")} onChange={e => set(f.key, e.target.value)} />
            </label>
          ))}
          <Traceability value={draft.traceability} disabled={!may("evaluation.edit")} onChange={t => set("traceability", t)} />
          <fieldset className="cw-evidence">
            <legend>Objective evidence for this evaluation</legend>
            {docList.length === 0 && <p className="cw-muted">No documents in this audit yet. Add them under Documents by section.</p>}
            {docList.map((doc: any) => {
              const on = (draft.evidenceIds ?? []).includes(doc.id);
              return (
                <label key={doc.id} className={on ? "on" : ""}>
                  <input type="checkbox" checked={on} disabled={!may("evaluation.edit")} onChange={() => set("evidenceIds", on ? (draft.evidenceIds ?? []).filter((x: string) => x !== doc.id) : [...(draft.evidenceIds ?? []), doc.id])} />
                  <span>{doc.title}</span>
                  <small>{(doc.tags ?? []).filter((t: string) => t.startsWith("10 CFR")).join(", ")}</small>
                </label>
              );
            })}
          </fieldset>
          {may("evaluation.edit") && <button type="button" className="primary-button" disabled={act.busy} onClick={() => void run("evaluation", { draft, expectedRevision: v.revision })}>Save as a new revision</button>}
        </section>

        <section className="cw-panel" onFocusCapture={() => focusSection("Completeness and sign-off")} onMouseEnter={() => focusSection("Completeness and sign-off")}>
          <h4>{v.completeness.ready ? "Ready for sign-off" : `Not ready: ${blocks.length} thing${blocks.length === 1 ? "" : "s"} to fix`}</h4>
          {v.completeness.daysToEvaluate !== null && <p className={v.completeness.late ? "cw-warn" : "cw-muted"}>{v.completeness.daysToEvaluate} days from discovery to evaluation{v.completeness.late ? " — past the 60-day limit" : ""}.</p>}
          <ul className="cw-issues">
            {v.completeness.issues.map(i => (
              <li key={i.id} className={i.severity}>
                <strong>{i.message}</strong>
                <span>{i.ask}</span>
                <small>{i.citation}{i.rule ? ` · rule ${i.rule}` : ""}</small>
              </li>
            ))}
            {!v.completeness.issues.length && <li className="ok"><strong>Every check passes.</strong></li>}
          </ul>
          {v.completeness.late && (may("closure.coapprove") || may("closure.approve")) && !v.facts.lateAcknowledgement && (
            <div className="cw-late">
              <p>The evaluation took longer than 60 days without an interim report. Record it and the corrective action before closing.</p>
              <input placeholder="Corrective action number" value={late.correctiveActionRef} onChange={e => setLate(l => ({ ...l, correctiveActionRef: e.target.value }))} />
              <textarea rows={2} placeholder="What happened and what changes" value={late.note} onChange={e => setLate(l => ({ ...l, note: e.target.value }))} />
              <button type="button" className="ghost-button" disabled={act.busy} onClick={() => void run("late", late)}>Record late evaluation</button>
            </div>
          )}

          <h4>Sign-offs</h4>
          <ul className="cw-signoffs">
            {(v.facts.signoffs ?? []).map((s: any, i: number) => (
              <li key={i}>{s.action.replace(/_/g, " ")} by {s.actor} ({s.role}) on revision {s.evaluationRevision}, {new Date(s.at).toLocaleString()}{s.evaluationRevision !== v.facts.evaluationDraft?.revision ? " — earlier revision, doesn't count" : ""}</li>
            ))}
            {!(v.facts.signoffs ?? []).length && <li className="cw-muted">None yet.</li>}
          </ul>
          <textarea rows={2} placeholder="Note with your sign-off" value={note} onChange={e => setNote(e.target.value)} disabled={!canWrite} />
          <div className="cw-actions">
            {Object.entries(SIGN).filter(([a, s]) => may(a) && relevant(s.action)).map(([a, s]) => (
              <button key={a} type="button" className="ghost-button" disabled={act.busy || v.closed || blocks.some(i => i.id !== "signoffs")} title={blocks.some(i => i.id !== "signoffs") ? "Fix the items listed above first" : undefined} onClick={() => void run("signoff", { action: s.action, note })}>{s.label}</button>
            ))}
            {(may("closure.coapprove") || may("closure.approve")) && draftOutcome === "not_reportable" && <button type="button" className="primary-button" disabled={act.busy || v.closed || !v.completeness.ready} onClick={() => void run("close", { disposition: note })}>Close as not reportable</button>}
          </div>
          {!Object.keys(SIGN).some(a => may(a)) && <p className="cw-muted">Your role doesn't sign this case. No one approves their own work, and agents never sign.</p>}
          <ErrorNotice error={act.error} />

          <h4>Comments</h4>
          <ul className="cw-comments">
            {(v.facts.evaluationComments ?? []).map((c: any) => <li key={c.id}><strong>{c.actor}</strong> ({c.role}, on revision {c.evaluationRevision}): {c.text}</li>)}
          </ul>
          {may("evaluation.comment") && (
            <div className="cw-row">
              <input value={comment} onChange={e => setComment(e.target.value)} placeholder="Ask a question or challenge the basis" />
              <button type="button" className="ghost-button" disabled={act.busy || !comment.trim()} onClick={() => void run("comment", { text: comment }).then(() => setComment(""))}>Comment</button>
            </div>
          )}
        </section>
      </div>

      {!v.metadataOnly && <CannotEvaluate auditId={auditId} caseId={caseId} v={v} may={may} onDone={view.refresh} />}
      {!v.metadataOnly && <AlreadyNotified auditId={auditId} caseId={caseId} v={v} may={may} docs={docList} onDone={view.refresh} />}

      {!v.metadataOnly && <Notices auditId={auditId} caseId={caseId} notices={v.facts.notices ?? []} allowed={v.you.allowed} canWrite={canWrite} closed={v.closed} onDone={view.refresh} />}

      <section className="cw-panel">
        <h4>History (nothing is overwritten)</h4>
        <table className="cw-table">
          <thead><tr><th>Revision</th><th>When</th><th>By</th><th>Evaluation rev.</th><th>Outcome</th><th>Sign-offs</th><th>What happened</th><th>Basis and pushback at that revision</th></tr></thead>
          <tbody>
            {v.history.map((h, i) => {
              const prev = v.history[i - 1];
              const newDraft = h.evaluationRevision && h.evaluationRevision !== prev?.evaluationRevision;
              return (
                <tr key={h.revision}>
                  <td>{h.revision}</td><td>{new Date(h.at).toLocaleString()}</td><td>{h.by}</td><td>{h.evaluationRevision ?? "—"}</td><td>{h.outcome ?? "—"}</td><td>{h.signoffs}</td><td>{h.change ?? "—"}</td>
                  <td>{newDraft ? (<><div className="cw-hist-basis">{h.basis || "—"}</div>{(h.pushback ?? []).length ? <ul className="cw-hist-push">{(h.pushback ?? []).map(p => <li key={p.id} className={p.severity}>{p.message}</li>)}</ul> : <span className="cw-muted">No pushback</span>}</>) : <span className="cw-muted">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Observations({ auditId, canWrite, onScreened }: { auditId: string; canWrite: boolean; onScreened: (caseId: string) => void }) {
  const list = useResource<{ observations: any[] }>(scoped("/api/part21/observations", auditId));
  const [screening, setScreening] = useState<any | null>(null);
  const [form, setForm] = useState({ title: "", documentedAt: "", basis: "", reviewerPersonId: "" });
  const act = useAction();
  const items = list.data?.observations ?? [];
  return (
    <section className="cw-panel">
      <h4>Observations waiting for screening</h4>
      <p className="cw-muted">Raw reports from the floor. None of these starts a clock; discovery is recorded when someone screens one and documents a potential deviation.</p>
      {!items.length && <p className="cw-muted">No observations yet. Anyone can report one from the Advisor.</p>}
      <ul className="cw-obs">
        {items.map(o => (
          <li key={o.id}>
            <div><strong>{o.id}</strong> · {o.kind} · {o.capturedBy} · {new Date(o.capturedAt).toLocaleString()} {o.lot ? `· ${o.lot}` : ""}</div>
            <p>{o.text || "(photo only)"}</p>
            {o.status === "screened" ? <span className="cw-muted">Screened into {o.caseId}</span> : canWrite && <button type="button" className="text-button" onClick={() => { setScreening(o); setForm(f => ({ ...f, title: o.text?.slice(0, 80) ?? "" })); }}>Screen this</button>}
          </li>
        ))}
      </ul>
      {screening && (
        <div className="cw-modal" role="dialog" aria-label="Screen observation">
          <div className="cw-modal-body">
            <h3>Screen {screening.id}</h3>
            <p className="cw-muted">Recording discovery starts the 60-day evaluation clock (10 CFR 21.21(a)). Use the date the potential deviation was documented.</p>
            <label className="cw-label">Case title<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
            <label className="cw-label">Discovery documented at<input type="datetime-local" value={form.documentedAt} onChange={e => setForm({ ...form, documentedAt: e.target.value })} /></label>
            <label className="cw-label">Why this is a potential deviation<textarea rows={3} value={form.basis} onChange={e => setForm({ ...form, basis: e.target.value })} /></label>
            <label className="cw-label">Reviewer person ID<input value={form.reviewerPersonId} onChange={e => setForm({ ...form, reviewerPersonId: e.target.value })} /></label>
            <ErrorNotice error={act.error} />
            <div className="cw-actions">
              <button type="button" className="primary-button" disabled={act.busy} onClick={() => void act.run(async () => { const r: any = await request(`/api/part21/observations/${encodeURIComponent(screening.id)}/screen`, { auditId, ...form, documentedAt: form.documentedAt ? new Date(form.documentedAt).toISOString() : "" }); setScreening(null); await list.refresh(); if (r?.caseId) onScreened(r.caseId); return true; })}>Record discovery and open a case</button>
              <button type="button" className="ghost-button" onClick={() => setScreening(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function CaseWork({ auditId, canWrite }: { auditId: string; canWrite: boolean }) {
  const cases = useResource<any[]>(scoped("/api/part21/cases", auditId));
  const [selected, setSelected] = useState<string | null>(null);
  const list = Array.isArray(cases.data) ? cases.data : ((cases.data as any)?.cases ?? []);
  return (
    <div className="casework">
      <Observations auditId={auditId} canWrite={canWrite} onScreened={id => { setSelected(id); void cases.refresh(); }} />
      <section className="cw-panel">
        <div className="cw-case-head"><h4>Part 21 cases</h4>{list.length > 0 && <a className="ghost-button" title="Every case in this audit as one machine-readable package, with a SHA-256 an auditor can check with verify_export.py" href={`/api/part21/audit-export.json?auditId=${encodeURIComponent(auditId)}`}>Export the whole audit (JSON)</a>}</div>
        <div className="cw-caselist">
          {list.map((c: any) => (
            <button key={c.caseId} type="button" className={`cw-casebtn ${selected === c.caseId ? "active" : ""} ${c.clockStatus ?? ""}`} onClick={() => setSelected(c.caseId)}>
              <strong>{c.title}</strong>
              <span>{c.caseId}</span>
            </button>
          ))}
          {!list.length && <p className="cw-muted">{cases.loading ? "Loading…" : "No cases in this audit."}</p>}
        </div>
      </section>
      {selected && <CaseDetail key={selected} auditId={auditId} caseId={selected} canWrite={canWrite} />}
    </div>
  );
}
