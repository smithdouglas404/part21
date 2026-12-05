import { useMemo, useState } from "react";
import { request, scoped, useAction, useResource } from "./api";
import { ErrorNotice } from "./Common";
import "./casework.css";

type Item = { id: string; category: string; label: string; details: string[]; citation: string };
type ItemState = { done: boolean; note: string; owner: string; by: string; at: string };

/** Pre-audit preparation for one audit, saved to the database for everyone working the audit. */
export function PrepChecklist({ auditId, canWrite }: { auditId: string; canWrite: boolean }) {
  const prep = useResource<{ categories: string[]; checklist: Item[]; state: Record<string, ItemState>; revision: number; done: number; total: number }>(scoped("/api/part21/prep", auditId));
  const [filter, setFilter] = useState("All");
  const [drafts, setDrafts] = useState<Record<string, { note?: string; owner?: string }>>({});
  const action = useAction();
  const data = prep.data;
  const pct = data ? Math.round((data.done / Math.max(1, data.total)) * 100) : 0;
  const categories = useMemo(() => (data ? ["All", ...data.categories] : ["All"]), [data]);
  const save = (itemId: string, patch: Partial<ItemState>) =>
    action.run(async () => {
      await request("/api/part21/prep", { auditId, itemId, expectedRevision: data?.revision, ...patch });
      await prep.refresh();
      return true;
    });

  if (!data) return <p className="cw-muted">{prep.error ? prep.error.message : "Loading the preparation checklist…"}</p>;
  return (
    <div className="prep">
      <div className="prep-head">
        <div>
          <h3>Before the audit starts</h3>
          <p className="cw-muted">Gather the documents and check the records an auditor will ask for. Everyone on this audit sees the same list; each change is saved with who made it.</p>
        </div>
        <div className="prep-progress" aria-label={`${data.done} of ${data.total} done`}>
          <strong>{data.done} of {data.total} done</strong>
          <span className="prep-bar"><span style={{ width: `${pct}%` }} /></span>
        </div>
      </div>
      <div className="prep-filters" role="tablist">
        {categories.map(c => (
          <button key={c} type="button" role="tab" aria-selected={filter === c} className={filter === c ? "active" : ""} onClick={() => setFilter(c)}>{c}</button>
        ))}
      </div>
      <ErrorNotice error={action.error} />
      <ProgramFacts auditId={auditId} canWrite={canWrite} />
      {data.categories.filter(c => filter === "All" || filter === c).map(category => (
        <section key={category} className="prep-category">
          <h4>{category}</h4>
          {data.checklist.filter(item => item.category === category).map(item => {
            const state = data.state[item.id];
            const draft = drafts[item.id] ?? {};
            return (
              <div key={item.id} className={`prep-item ${state?.done ? "done" : ""}`}>
                <input id={`prep-${item.id}`} type="checkbox" checked={Boolean(state?.done)} disabled={!canWrite || action.busy} onChange={e => void save(item.id, { done: e.target.checked })} />
                <div className="prep-body">
                  <label htmlFor={`prep-${item.id}`}>{item.label}</label>
                  <ul>{item.details.map(d => <li key={d}>{d}</li>)}</ul>
                  <span className="cw-cite">{item.citation}</span>
                  <div className="prep-fields">
                    <input placeholder="Owner" value={draft.owner ?? state?.owner ?? ""} disabled={!canWrite} onChange={e => setDrafts(p => ({ ...p, [item.id]: { ...p[item.id], owner: e.target.value } }))} onBlur={() => draft.owner !== undefined && draft.owner !== (state?.owner ?? "") && void save(item.id, { owner: draft.owner })} aria-label={`Owner for ${item.label}`} />
                    <input placeholder="File location or note" value={draft.note ?? state?.note ?? ""} disabled={!canWrite} onChange={e => setDrafts(p => ({ ...p, [item.id]: { ...p[item.id], note: e.target.value } }))} onBlur={() => draft.note !== undefined && draft.note !== (state?.note ?? "") && void save(item.id, { note: draft.note })} aria-label={`Note for ${item.label}`} />
                  </div>
                  {state?.by && <small className="cw-muted">Last changed by {state.by}, {new Date(state.at).toLocaleString()}</small>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

const ROLE_LABEL: Record<string, string> = { licensee: "Licensee", basic_component_supplier: "Basic component supplier", commercial_grade_dedicator: "Dedicating entity (commercial grade)", other: "Other" };

/** Rule R-ORG-01 (role and procedure revision) and R-POST-01 (21.6 postings walk-down). */
function ProgramFacts({ auditId, canWrite }: { auditId: string; canWrite: boolean }) {
  const program = useResource<any>(scoped("/api/part21/program", auditId));
  const docs = useResource<{ documents: any[] }>(scoped("/api/documents", auditId));
  const act = useAction();
  const [profile, setProfile] = useState<{ organizationRole?: string; part21Procedure?: string }>({});
  const [post, setPost] = useState({ location: "", checkedAt: "", photoDocumentId: "", regulations: false, section206: false, procedures: false, procedureRevisionPosted: "" });
  const p = program.data;
  if (!p) return null;
  const run = (path: string, body: object) => act.run(async () => { await request(path, { auditId, ...body }); await program.refresh(); return true; });
  const role = profile.organizationRole ?? p.organizationRole ?? "";
  const proc = profile.part21Procedure ?? p.part21Procedure ?? "";
  return (
    <section className="prep-category">
      <h4>Part 21 program facts</h4>
      <div className="cw-choices">
        <label>Organization's Part 21 role
          <select value={role} disabled={!canWrite} onChange={e => setProfile(x => ({ ...x, organizationRole: e.target.value }))}>
            <option value="">Not recorded</option>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Current Part 21 procedure revision
          <input value={proc} disabled={!canWrite} placeholder="QP-21-04 Rev 7" onChange={e => setProfile(x => ({ ...x, part21Procedure: e.target.value }))} />
        </label>
      </div>
      {canWrite && <button type="button" className="ghost-button" disabled={act.busy || (role === (p.organizationRole ?? "") && proc === (p.part21Procedure ?? ""))} onClick={() => void run("/api/part21/program", { organizationRole: role, part21Procedure: proc })}>Save program facts</button>}
      {p.updatedBy && <small className="cw-muted"> Last changed by {p.updatedBy}, {new Date(p.updatedAt).toLocaleString()}</small>}

      <h4>Postings walk-down (10 CFR 21.6)</h4>
      {p.postings.length ? (
        <table className="cw-table">
          <thead><tr><th>Location</th><th>Checked</th><th>Regulations</th><th>Section 206</th><th>Procedures</th><th>Revision posted</th><th>By</th></tr></thead>
          <tbody>{p.postings.map((x: any) => <tr key={x.id}><td>{x.location}</td><td>{new Date(x.checkedAt).toLocaleDateString()}</td><td>{x.regulations ? "Yes" : "No"}</td><td>{x.section206 ? "Yes" : "No"}</td><td>{x.procedures ? "Yes" : "No"}</td><td>{x.procedureRevisionPosted || "—"}</td><td>{x.actor}</td></tr>)}</tbody>
        </table>
      ) : <p className="cw-muted">No locations checked yet.</p>}
      {canWrite && (
        <div className="cw-late">
          <div className="cw-row">
            <input placeholder="Location (building, shop, board)" value={post.location} onChange={e => setPost({ ...post, location: e.target.value })} />
            <input type="date" value={post.checkedAt} onChange={e => setPost({ ...post, checkedAt: e.target.value })} aria-label="Date checked" />
          </div>
          <select value={post.photoDocumentId} onChange={e => setPost({ ...post, photoDocumentId: e.target.value })} aria-label="Walk-down photo">
            <option value="">Walk-down photo (from Documents)…</option>
            {(docs.data?.documents ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
          <div className="cw-row">
            <label><input type="checkbox" checked={post.regulations} onChange={e => setPost({ ...post, regulations: e.target.checked })} /> Part 21 regulations</label>
            <label><input type="checkbox" checked={post.section206} onChange={e => setPost({ ...post, section206: e.target.checked })} /> Section 206</label>
            <label><input type="checkbox" checked={post.procedures} onChange={e => setPost({ ...post, procedures: e.target.checked })} /> Part 21 procedures</label>
          </div>
          {post.procedures && <input placeholder="Procedure revision on the board" value={post.procedureRevisionPosted} onChange={e => setPost({ ...post, procedureRevisionPosted: e.target.value })} />}
          <button type="button" className="ghost-button" disabled={act.busy || post.location.trim().length < 3 || !post.checkedAt || !post.photoDocumentId} onClick={() => void run("/api/part21/program/postings", { ...post, checkedAt: new Date(`${post.checkedAt}T12:00:00`).toISOString() }).then(ok => ok && setPost({ location: "", checkedAt: "", photoDocumentId: "", regulations: false, section206: false, procedures: false, procedureRevisionPosted: "" }))}>Record this location</button>
        </div>
      )}
      {p.findings.length > 0 && <ul className="cw-issues">{p.findings.map((f: any, i: number) => <li key={i} className="flag"><strong>{f.message}</strong><small>{f.citation} · rule {f.rule}</small></li>)}</ul>}
      <ErrorNotice error={act.error} />
    </section>
  );
}
