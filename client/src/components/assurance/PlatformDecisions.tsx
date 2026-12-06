import { useEffect, useState } from "react";
import { Badge, ErrorNotice, Panel } from "./Common";
import { request } from "./api";

/** Shared-configuration approvals (for example a new ontology) for platform administrators. Hidden for everyone else. */
export function PlatformDecisions() {
  const [items, setItems] = useState<any[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState("");
  const [why, setWhy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState("");
  const load = () => fetch("/api/platform/decisions", { credentials: "include", cache: "no-store" }).then(async r => {
    if (r.status === 401 || r.status === 403) { setHidden(true); return; }
    const d = await r.json(); if (!d.ok) throw new Error(d.error); setItems(d.items);
  }).catch(e => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (hidden) return null;
  const decide = async (it: any, decision: string) => {
    setBusy(it.itemId); setError(""); setResult("");
    try {
      const r = await request(`/api/platform/decisions/${encodeURIComponent(it.itemId)}`, { decision, rationale: why[it.itemId] ?? "" });
      const g = r.graph ? ` The knowledge graph was updated for ${r.graph.audits} audit(s).` : "";
      setResult(decision === "approved" ? `Approved. ${r.activation?.activated ?? ""} is now in force${r.activation?.retired?.length ? `, replacing ${r.activation.retired.join(", ")}` : ""}.${g}` : "Decision recorded.");
      await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(""); }
  };
  const open = (items ?? []).filter(i => i.status === "open" || i.status === "in_review" || i.status === "changes_requested");
  const done = (items ?? []).filter(i => !open.includes(i)).slice(0, 5);
  return (
    <Panel title="Platform decisions" subtitle="Changes to shared configuration that every organization uses. Nothing takes effect until a platform administrator approves it here, with a reason.">
      {error && <ErrorNotice error={error} />}
      {result && <p role="status" className="pd-ok">{result}</p>}
      {items && !open.length && <p className="cw-muted">Nothing waiting for a decision.</p>}
      {open.map(it => (
        <div key={it.itemId} className="pd-item">
          <div className="pd-head"><strong>{it.title}</strong> <Badge tone="warn">{it.status.replace("_", " ")}</Badge></div>
          <p>{it.question}</p>
          {it.context?.added && (
            <details><summary>What it adds ({it.context.added.classes.length} classes, {it.context.added.relations.length} relationships)</summary>
              <p className="cw-muted">Classes: {it.context.added.classes.join(", ")}</p>
              <p className="cw-muted">Relationships: {it.context.added.relations.join(", ")}</p>
              <p className="cw-muted">Fingerprint {String(it.context.sha256).slice(0, 16)}…{it.context.replaces ? `; replaces ${it.context.replaces}` : ""}. Nothing is removed.</p>
            </details>
          )}
          <label className="pd-why">Your reason<input value={why[it.itemId] ?? ""} placeholder="for example: reviewed the added Part 21 classes; approve for development" onChange={e => setWhy({ ...why, [it.itemId]: e.target.value })} /></label>
          <div className="pd-actions">
            <button type="button" className="primary-button" disabled={busy === it.itemId} onClick={() => decide(it, "approved")}>{busy === it.itemId ? "Working…" : "Approve and put in force"}</button>
            <button type="button" className="ghost-button" disabled={busy === it.itemId} onClick={() => decide(it, "changes_requested")}>Request changes</button>
            <button type="button" className="ghost-button" disabled={busy === it.itemId} onClick={() => decide(it, "closed")}>Reject</button>
          </div>
        </div>
      ))}
      {done.length > 0 && <details><summary>Recent decisions</summary><ul>{done.map(i => <li key={i.itemId}>{i.title}: {i.status} by {i.decidedBy} ({i.decisionRationale})</li>)}</ul></details>}
    </Panel>
  );
}
