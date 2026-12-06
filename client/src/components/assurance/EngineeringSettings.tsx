import { useEffect, useState } from "react";
import { Badge, ErrorNotice, Panel } from "./Common";
import { request } from "./api";

type Setting = { key: string; group: string; label: string; unit: string; initial: number; min: number; max: number; why: string; belongsIn: string; value: number; source: string; lastChange: { by: string; at: string; reason: string; from: number; to: number } | null };

/** Engineering settings: numbers that are not from 10 CFR Part 21 and never decide compliance. */
export function EngineeringSettings() {
  const [data, setData] = useState<{ settings: Setting[]; history: any[] } | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Record<string, { value: string; reason: string }>>({});
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState("");
  const load = () => request("/api/admin/runtime-settings").then(setData).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const save = async (s: Setting) => {
    const draft = edit[s.key]; if (!draft) return;
    setBusy(s.key); setError(""); setSaved("");
    try {
      setData(await request(`/api/admin/runtime-settings/${encodeURIComponent(s.key)}`, { value: Number(draft.value), reason: draft.reason }));
      setEdit(({ [s.key]: _, ...rest }) => rest); setSaved(`${s.label} saved.`);
    } catch (e: any) { setError(e.message); } finally { setBusy(""); }
  };
  const groups = [...new Set((data?.settings ?? []).map(s => s.group))];
  return (
    <Panel title="Engineering settings" subtitle="Numbers that are not from 10 CFR Part 21 and never decide whether something is a defect, reportable or late. Each change needs a reason and is kept in the history.">
      {error && <ErrorNotice error={error} />}
      {saved && <p className="eng-saved" role="status">{saved}</p>}
      {!data && !error && <p>Loading…</p>}
      {groups.map(group => (
        <section key={group} className="eng-group">
          <h4>{group}</h4>
          {data!.settings.filter(s => s.group === group).map(s => {
            const draft = edit[s.key];
            return (
              <div key={s.key} className="eng-row">
                <div className="eng-what">
                  <strong>{s.label}</strong>
                  <span>{s.why}</span>
                  <small>Belongs in: {s.belongsIn}</small>
                  {s.lastChange && <small>Last changed by {s.lastChange.by} on {new Date(s.lastChange.at).toLocaleDateString()}: “{s.lastChange.reason}”</small>}
                </div>
                <div className="eng-value">
                  {draft ? (
                    <>
                      <label>New value ({s.min}–{s.max} {s.unit})<input type="number" min={s.min} max={s.max} value={draft.value} onChange={e => setEdit({ ...edit, [s.key]: { ...draft, value: e.target.value } })} /></label>
                      <label>Why<input value={draft.reason} placeholder="Reason for the change" onChange={e => setEdit({ ...edit, [s.key]: { ...draft, reason: e.target.value } })} /></label>
                      <div className="eng-actions">
                        <button type="button" disabled={busy === s.key} onClick={() => save(s)}>{busy === s.key ? "Saving…" : "Save"}</button>
                        <button type="button" className="ghost" onClick={() => setEdit(({ [s.key]: _, ...rest }) => rest)}>Cancel</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="eng-number">{s.value} <em>{s.unit}</em></span>
                      <Badge>{s.source}</Badge>
                      <button type="button" className="ghost" onClick={() => setEdit({ ...edit, [s.key]: { value: String(s.value), reason: "" } })}>Change</button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </Panel>
  );
}
