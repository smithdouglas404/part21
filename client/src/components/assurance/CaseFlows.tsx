import { useEffect, useState } from "react";
import { scoped, useResource } from "./api";
import "./caseflows.css";

// Read-only view of this audit's case flows: where each case is and the path it has taken.
// The flows run in Dify; every decision is still made in Case work & sign-off.

const LABEL: Record<string, string> = {
  screening: "QA screening",
  evaluation: "Engineering evaluation",
  qa_review: "QA review & closure",
  officer_routing: "Responsible Officer",
  nrc_initial: "2-day NRC notice",
  nrc_written: "30-day NRC report",
  referral: "Referral to purchasers",
  done: "Done",
};
const COMMON = ["screening", "evaluation"];
const BRANCHES = [
  { id: "closed", label: "Not reportable", steps: ["qa_review"] },
  { id: "reportable", label: "Reportable", steps: ["officer_routing", "nrc_initial", "nrc_written"] },
  { id: "referral", label: "21.21(b) referral", steps: ["referral"] },
];
type Flow = {
  auditId: string; caseId: string; title: string | null; status: string; waitingFor: string | null; caseGroup: string | null; inStep: boolean;
  visited: string[]; branch: string | null; runId: string | null; startedAt: string; updatedAt: string; error: string | null;
};
type Data = { configured: boolean; at: string; flows: Flow[]; links: { logs: string | null } };

function stateOf(f: Flow, step: string, inTakenOrOpen: boolean) {
  if (!inTakenOrOpen) return "skipped";
  if (f.status === "waiting" && f.waitingFor === step) return "current";
  if (f.visited.includes(step)) return "done";
  if (f.status === "finished") return "skipped";
  return "next";
}
const SAID: Record<string, string> = { current: "waiting here", done: "done", next: "not reached yet", skipped: "not taken" };

function Step({ name, state }: { name: string; state: string }) {
  return (
    <li className={`cf-step ${state}`}>
      <span className="cf-mark" aria-hidden="true" />
      {LABEL[name] ?? name}
      <span className="cf-sr"> ({SAID[state]})</span>
    </li>
  );
}

function status(f: Flow) {
  if (f.status === "failed") return { cls: "bad", text: `Flow stopped${f.error ? `: ${f.error}` : ""}` };
  if (f.status === "running") return { cls: "busy", text: "Moving to the next step…" };
  if (!f.inStep) return { cls: "bad", text: `Out of step: flow at ${LABEL[f.waitingFor ?? ""] ?? "the end"}, case at ${LABEL[f.caseGroup ?? ""] ?? "an unknown stage"}` };
  if (f.status === "finished") return { cls: "ok", text: "Finished" };
  return { cls: "ok", text: `Waiting for ${LABEL[f.waitingFor ?? ""] ?? f.waitingFor}` };
}

function FlowCard({ f, logs }: { f: Flow; logs: string | null }) {
  const s = status(f);
  return (
    <li className={`cf-card${s.cls === "bad" ? " attention" : ""}`}>
      <div className="cf-head">
        <div>
          <p className="cf-id">{f.caseId}</p>
          <h4>{f.title ?? f.caseId}</h4>
        </div>
        <p className={`cf-state ${s.cls}`}>{s.text}</p>
      </div>
      <div className="cf-path">
        <ol className="cf-lane" aria-label="Before the outcome is decided">
          {COMMON.map(step => <Step key={step} name={step} state={stateOf(f, step, true)} />)}
        </ol>
        <div className="cf-branches">
          {BRANCHES.map(b => {
            const taken = f.branch === b.id, decided = Boolean(f.branch);
            return (
              <div key={b.id} className={`cf-branch${taken ? " taken" : decided ? " untaken" : ""}`}>
                <p>{b.label}{decided && !taken ? " · not taken" : ""}</p>
                <ol className="cf-lane" aria-label={b.label}>
                  {b.steps.map(step => <Step key={step} name={step} state={stateOf(f, step, taken || !decided)} />)}
                  <Step name="done" state={taken && f.status === "finished" ? "done" : decided && !taken ? "skipped" : "next"} />
                </ol>
              </div>
            );
          })}
        </div>
      </div>
      <p className="cf-foot">
        Last change {new Date(f.updatedAt).toLocaleString()}
        {logs && f.runId && <> · <a href={logs} target="_blank" rel="noreferrer">see the run in Dify</a></>}
      </p>
    </li>
  );
}

export function CaseFlows({ auditId }: { auditId: string }) {
  const res = useResource<Data>(scoped("/api/part21/flows", auditId));
  const [, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void res.refresh(); }, 5000);
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [auditId]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = res.data;
  const age = d ? Math.round((Date.now() - Date.parse(d.at)) / 1000) : null;
  return (
    <div className="caseflows">
      <div className="cf-top">
        <div>
          <h3>Case flows</h3>
          <p className="cw-muted">Where each case in this audit is, and the path it has taken. The flows run in Dify; decisions are made in Case work &amp; sign-off. This page is read-only and updates by itself.</p>
        </div>
        {d && <p className="cf-live" aria-live="polite"><span className="cf-dot" />{age !== null && age < 15 ? "Live" : "Not updating"}</p>}
      </div>
      {res.error && !d && <p className="cw-warn">{res.error.message}</p>}
      {!d && !res.error && <p className="cw-muted">Loading the flows…</p>}
      {d && !d.configured && <p className="cw-muted">Case flows aren't switched on for this installation yet.</p>}
      {d && d.configured && !d.flows.length && <p className="cw-muted">No case flows in this audit yet. A flow starts when someone reports an observation or a case is opened.</p>}
      {d && d.flows.length > 0 && (
        <ol className="cf-list">
          {d.flows.map(f => <FlowCard key={f.caseId} f={f} logs={d.links.logs} />)}
        </ol>
      )}
    </div>
  );
}
