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
