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

type Issue = { id: string; severity: "block" | "flag"; message: string; ask: string; citation: string };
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
        </div>
        {may("export.package") && <a className="ghost-button" href={`/api/part21/casework/${encodeURIComponent(caseId)}/export?auditId=${encodeURIComponent(auditId)}`}>Export audit package</a>}
      </div>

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
            <label>Outcome
              <select value={draft.outcome ?? ""} disabled={!may("evaluation.edit")} onChange={e => set("outcome", e.target.value || undefined)}>
                <option value="">Not decided</option><option value="not_reportable">Not reportable</option><option value="reportable">Reportable</option><option value="incomplete">Can't complete</option>
              </select>
            </label>
            <label>Evaluation completed
              <input type="datetime-local" value={draft.completedAt ? String(draft.completedAt).slice(0, 16) : ""} disabled={!may("evaluation.edit")} onChange={e => set("completedAt", e.target.value ? new Date(e.target.value).toISOString() : undefined)} />
            </label>
          </div>
          {FIELDS.map(f => (
            <label key={f.key} className="cw-label">{f.label}
              <textarea rows={f.rows ?? 2} value={draft[f.key] ?? ""} placeholder={f.hint} disabled={!may("evaluation.edit")} onChange={e => set(f.key, e.target.value)} />
            </label>
          ))}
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
                <small>{i.citation}</small>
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
        <h4>Part 21 cases</h4>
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
