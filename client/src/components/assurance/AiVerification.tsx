import { useState } from "react";
import { request, scoped, useAction, useResource } from "./api";
import { ErrorNotice } from "./Common";
import { RichText } from "./RichText";
import "./casework.css";

type Item = {
  targetKind: "ai_trace" | "agent_run";
  id: string;
  kind: string;
  at: string;
  by: string;
  question: string;
  answer: string;
  model: string | null;
  state: string;
  check: { status: string; summary: string; unsupported: string[]; citations: { cited: string; supported: boolean }[] } | null;
  grounding: any;
  verifications: { id: string; decision: string; note: string; correction?: string; actor: string; at: string }[];
};

const STATE_LABEL: Record<string, string> = { awaiting_verification: "Awaiting verification", verified: "Verified", corrected: "Corrected", rejected: "Rejected" };

function Grounding({ item }: { item: Item }) {
  const g = item.grounding ?? {};
  const graph = g.graph ?? {};
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  return (
    <details className="aiv-grounding">
      <summary>What the AI was grounded on</summary>
      <dl>
        {g.regulation && <><dt>Regulation text (eCFR snapshot)</dt><dd>{g.regulation.length ? g.regulation.map((r: any) => r.citation).join(", ") : "None"}</dd></>}
        {g.knowledgeTopics && <><dt>Checked knowledge entries</dt><dd>{g.knowledgeTopics.length ? g.knowledgeTopics.join(", ") : "None"}</dd></>}
        <dt>Knowledge graph</dt>
        <dd>
          {graph.available === false ? graph.reason : `${typeof graph.nodes === "number" ? graph.nodes : nodes.length} nodes, ${typeof graph.edges === "number" ? graph.edges : edges.length} edges · ontology ${graph.ontologyVersion ?? "version not recorded"}`}
        </dd>
        {nodes.length > 0 && (
          <><dt>Nodes used</dt><dd className="aiv-nodes">{nodes.slice(0, 20).map((n: any) => <span key={n.id} className={n.inOntology ? "" : "off"} title={n.inOntology ? `${n.type} (in ontology)` : `${n.type} is not an ontology class`}>{n.type}: {n.label || n.id}</span>)}</dd></>
        )}
        {edges.length > 0 && <><dt>Relationships used</dt><dd>{edges.slice(0, 12).map((e: any) => `${e.from} —${e.relation}→ ${e.to}`).join("; ")}</dd></>}
        {g.packetSha256 && <><dt>Grounding packet fingerprint</dt><dd className="aiv-hash">SHA-256 {g.packetSha256}</dd></>}
        {g.sourceIds && <><dt>Source records</dt><dd>{g.sourceIds.join(", ") || "None"}</dd></>}
        {g.humanGate && <><dt>Human gate</dt><dd>{g.humanGate.gate}</dd></>}
      </dl>
    </details>
  );
}

/** Every AI answer and agent recommendation in this audit, with its grounding and the human verification that follows. */
function ToolCalls({ auditId }: { auditId: string }) {
  const calls = useResource<{ calls: any[] }>(scoped("/api/ai/tool-calls", auditId, { limit: 50 }));
  const list = calls.data?.calls ?? [];
  return (
    <section className="cw-panel">
      <h4>Tool and MCP calls</h4>
      <p className="cw-muted">Every tool an agent called through the MCP server: who, when, the inputs, a fingerprint and excerpt of what came back, how long it took, whether it failed, and the data versions it read.</p>
      {calls.error && <p className="cw-muted">{calls.error.message}</p>}
      {!list.length && !calls.error && <p className="cw-muted">{calls.loading ? "Loading…" : "No tool calls recorded yet."}</p>}
      {list.length > 0 && (
        <table className="cw-table">
          <thead><tr><th>When</th><th>Tool</th><th>Who</th><th>Status</th><th>Time</th><th>Inputs</th><th>Data versions</th><th>Output</th></tr></thead>
          <tbody>
            {list.map(c => (
              <tr key={c.id}>
                <td>{new Date(c.at).toLocaleString()}</td><td><code>{c.tool}</code></td><td>{c.actor}</td><td>{c.status}{c.error ? `: ${c.error}` : ""}</td><td>{c.durationMs ?? "—"} ms</td>
                <td><code className="aiv-hash">{c.arguments ? JSON.stringify(c.arguments).slice(0, 140) : "—"}</code></td>
                <td>{c.versions ? Object.entries(c.versions).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}: ${Array.isArray(v) ? (v as unknown[]).join(", ") : v}`).join("; ") : "—"}</td>
                <td>{c.outputSha256 ? <span className="aiv-hash" title={c.outputExcerpt}>{c.outputChars} chars · SHA-256 {String(c.outputSha256).slice(0, 12)}…{c.partial ? " (excerpt kept)" : ""}</span> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AiVerification({ auditId, canWrite }: { auditId: string; canWrite: boolean }) {
  const queue = useResource<{ items: Item[]; awaiting: number; canVerify: boolean }>(scoped("/api/ai/verification", auditId));
  const [filter, setFilter] = useState("awaiting_verification");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ decision: "verified", note: "", correction: "" });
  const act = useAction();
  const data = queue.data;
  const items = (data?.items ?? []).filter(i => filter === "all" || i.state === filter);
  return (
    <div className="aiv">
      <div className="prep-head">
        <div>
          <h3>AI verification</h3>
          <p className="cw-muted">Every AI answer is recorded with the regulation text, knowledge-graph nodes and ontology version it was grounded on, and an automatic check of its citations, record IDs and numbers. A person with a Part 21 technical role then verifies, corrects or rejects it. The AI output itself is never edited.</p>
        </div>
        {data && <div className="prep-progress"><strong>{data.awaiting} awaiting verification</strong></div>}
      </div>
      <div className="prep-filters">
        {["awaiting_verification", "verified", "corrected", "rejected", "all"].map(f => (
          <button key={f} type="button" className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>{STATE_LABEL[f] ?? "All"}</button>
        ))}
      </div>
      {queue.error && <ErrorNotice error={queue.error} />}
      {(queue.data as any)?.metadataOnly && <p className="cw-warn">You're seeing metadata only. Questions and answers are visible to engineering, QA and the Responsible Officer.</p>}
      {!items.length && <p className="cw-muted">{queue.loading ? "Loading…" : "Nothing here."}</p>}
      {items.map(item => (
        <article key={`${item.targetKind}:${item.id}`} className={`aiv-item ${item.state}`}>
          <header>
            <span className={`aiv-state ${item.state}`}>{STATE_LABEL[item.state] ?? item.state}</span>
            <span>{item.kind === "advisor_answer" ? "Advisor answer" : "Agent recommendation"} · {item.by} · {item.at ? new Date(item.at).toLocaleString() : ""}{item.model ? ` · ${item.model}` : ""}</span>
            <code>{item.id}</code>
          </header>
          <p className="aiv-q"><strong>Asked:</strong> {item.question}</p>
          <div className="aiv-a">{item.answer ? <RichText text={item.answer} /> : "(no text recorded)"}</div>
          {item.check && <p className={`aiv-check ${item.check.status}`}>{item.check.summary}</p>}
          <Grounding item={item} />
          {item.verifications.map(v => (
            <div key={v.id} className={`aiv-ver ${v.decision}`}>
              <strong>{STATE_LABEL[v.decision]}</strong> by {v.actor}, {new Date(v.at).toLocaleString()}: {v.note}
              {v.correction && <p className="aiv-correction"><strong>Corrected answer:</strong> {v.correction}</p>}
            </div>
          ))}
          {data?.canVerify && canWrite && (open === item.id ? (
            <div className="aiv-form">
              <div className="prep-filters">
                {["verified", "corrected", "rejected"].map(d => <button key={d} type="button" className={form.decision === d ? "active" : ""} onClick={() => setForm(f => ({ ...f, decision: d }))}>{d === "verified" ? "Verify" : d === "corrected" ? "Correct" : "Reject"}</button>)}
              </div>
              <textarea rows={2} placeholder="What you checked against the source" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              {form.decision === "corrected" && <textarea rows={3} placeholder="The corrected answer" value={form.correction} onChange={e => setForm(f => ({ ...f, correction: e.target.value }))} />}
              <ErrorNotice error={act.error} />
              <div className="cw-actions">
                <button type="button" className="primary-button" disabled={act.busy} onClick={() => void act.run(async () => { await request("/api/ai/verification", { auditId, targetKind: item.targetKind, targetId: item.id, ...form }); setOpen(null); setForm({ decision: "verified", note: "", correction: "" }); await queue.refresh(); return true; })}>Record decision</button>
                <button type="button" className="ghost-button" onClick={() => setOpen(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" className="ghost-button" onClick={() => setOpen(item.id)}>{item.verifications.length ? "Add another review" : "Review this answer"}</button>
          ))}
        </article>
      ))}
      <ToolCalls auditId={auditId} />
    </div>
  );
}
