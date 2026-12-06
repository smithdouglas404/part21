import { useEffect, useState } from "react";
import { Badge, ErrorNotice, Panel } from "./Common";
import { request } from "./api";

/** Checks Part 21 sources and pending revisions, shows the effect on open cases, and lets a qualified person move them. */
export function RuleSetUpdates() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<any>(null);
  const check = async () => {
    setBusy(true); setError(""); setResult(null);
    try { setData(await request("/api/rulesets/updates")); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const move = async () => {
    const byAudit = new Map<string, string[]>();
    for (const c of data?.openCases ?? []) if (picked[`${c.auditId}/${c.caseId}`]) byAudit.set(c.auditId, [...(byAudit.get(c.auditId) ?? []), c.caseId]);
    if (!byAudit.size) return setError("Pick at least one open case to move.");
    setBusy(true); setError("");
    try {
      const all: any[] = [];
      for (const [auditId, caseIds] of byAudit) all.push(...(await request("/api/rulesets/move", { auditId, caseIds, reason })).results);
      setResult(all); setPicked({}); await check();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const up = data?.upstream;
  return (
    <Panel title="Rule-set updates" subtitle="Checks eCFR and the Federal Register for Part 21 changes and lists configuration revisions waiting for approval. Shows what each would change for cases in progress. Closed cases always keep the version they closed under.">
      <button type="button" className="primary-button" disabled={busy} onClick={check}>{busy ? "Checking…" : data ? "Check again" : "Check for updates"}</button>
      {error && <ErrorNotice error={error} />}
      {data && (
        <div className="rs-body">
          {data.watch?.alert && (
            <div className="rs-alert" role="status">
              <strong>New since the daily check on {new Date(data.watch.alert.raisedAt).toLocaleDateString()}:</strong>
              <ul>
                {data.watch.alert.newSections.map((s: any) => <li key={s.section + s.amendedOn}>{s.name}, amended {s.amendedOn}</li>)}
                {data.watch.alert.newDocuments.map((d: any) => <li key={d.url}><a href={d.url} target="_blank" rel="noreferrer">{d.title}</a> ({d.type}, {d.published})</li>)}
              </ul>
              <button type="button" className="ghost-button" onClick={async () => { await request("/api/rulesets/watch/dismiss", {}); await check(); }}>Mark as reviewed</button>
            </div>
          )}
          <p className="cw-muted">The app checks eCFR and the Federal Register every day{data.watch?.lastCheckedAt ? `; last checked ${new Date(data.watch.lastCheckedAt).toLocaleString()}` : ""}.{data.watch?.lastError ? ` Last problem: ${data.watch.lastError}` : ""}</p>
          <p>In force now: <strong>{data.current.id}</strong> (rule engine {data.current.engine}{data.current.regulation ? `, eCFR as of ${data.current.regulation.sourceAsOf}` : ", no eCFR snapshot ingested"}).</p>
          <h4>Regulation</h4>
          {up.regulation.error ? <p className="rs-warn">{up.regulation.error}</p> : up.regulation.changedSections.length ? (
            <ul>{up.regulation.changedSections.map((s: any) => <li key={s.section}>{s.name}, amended {s.amendedOn}{s.substantive ? "" : " (not substantive)"}. Ingest a new eCFR snapshot and have it reviewed before relying on it.</li>)}</ul>
          ) : <p>No Part 21 section has been amended since the eCFR snapshot the app uses.</p>}
          <h4>Federal Register: latest rules and proposed rules touching 10 CFR Part 21</h4>
          {up.federalRegister.error ? <p className="rs-warn">{up.federalRegister.error}</p> : (
            <ul>{up.federalRegister.documents.map((d: any) => <li key={d.url}><a href={d.url} target="_blank" rel="noreferrer">{d.title}</a> · {d.type}, published {d.published}{d.commentsClose ? `, comments closed ${d.commentsClose}` : ""}{d.effective ? `, effective ${d.effective}` : ""}</li>)}</ul>
          )}
          <h4>Configuration revisions waiting for approval</h4>
          {data.proposed.pendingDrafts.length ? (
            <ul>{data.proposed.pendingDrafts.map((d: any) => <li key={`${d.kind}/${d.configId}`}>{d.kind} · {d.configId} → {d.version}. Approve or reject it under Configuration.</li>)}</ul>
          ) : <p>None.</p>}
          <h4>Cases in progress ({data.openCases.length})</h4>
          {data.openCases.length === 0 ? <p>No open cases.</p> : (
            <div className="rs-cases">
              {data.openCases.map((c: any) => {
                const key = `${c.auditId}/${c.caseId}`;
                const current = c.inForce === data.current.id;
                return (
                  <label key={key} className="rs-case">
                    <input type="checkbox" disabled={current} checked={Boolean(picked[key])} onChange={e => setPicked({ ...picked, [key]: e.target.checked })} />
                    <span>
                      <strong>{c.title}</strong> <span className="cw-muted">{c.caseId} · audit {c.auditId}</span><br />
                      Judged under {c.inForce} {current ? <Badge>up to date</Badge> : <Badge tone="warn">can move to {data.current.id}</Badge>}
                      {c.changes.length > 0 && <ul>{c.changes.map((ch: any) => <li key={`${ch.kind}/${ch.configId}`}>{ch.configId}: {ch.from ?? "none"} → {ch.to ?? "removed"}. {ch.effect}</li>)}</ul>}
                      {c.regulationChanged && <span className="rs-warn">The eCFR snapshot differs. </span>}
                      {c.gatesCitingAmendedSections.length > 0 && <span className="rs-warn">Gates citing amended sections: {c.gatesCitingAmendedSections.map((g: any) => g.label).join(", ")}. </span>}
                      <span className="cw-muted">{c.note}</span>
                    </span>
                  </label>
                );
              })}
              <label className="rs-reason">Why you're moving them<input value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: approved 2026 business calendar; impact reviewed, no deadline moves" /></label>
              <button type="button" className="primary-button" disabled={busy} onClick={move}>Move selected cases to {data.current.id}</button>
              <p className="cw-muted">Moving needs an administrator, QA lead or responsible officer. Approve pending revisions first: cases move to the version in force now, never to an unapproved draft.</p>
            </div>
          )}
          {result && <ul>{result.map((r: any) => <li key={r.caseId}>{r.caseId}: {r.detail}</li>)}</ul>}
          <h4>Closed cases ({data.closedCases.length})</h4>
          <p className="cw-muted">These keep their version and aren't affected.</p>
        </div>
      )}
    </Panel>
  );
}

/** The ontology revision: what it adds, a Turtle download, and proposing it for review. */
export function OntologyUpdate({ auditId }: { auditId?: string }) {
  const [info, setInfo] = useState<any>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => request("/api/ontology/update").then(setInfo).catch(e => setError(e.message));
  useEffect(() => { void load(); }, []);
  const propose = async () => {
    setBusy(true); setError("");
    try { const r = await request("/api/admin/ontology/propose-update", {}); setNote(`Draft ${r.draft.version} created. ${r.next}`); await load(); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Panel title="Ontology and RDF" subtitle="The classes and relationships the knowledge graph uses, as OWL/Turtle, and each audit's graph as RDF triples with valid time and recorded time.">
      {error && <ErrorNotice error={error} />}
      {info && (
        <>
          <p>In force: version <strong>{info.active.version}</strong>, {info.active.classes} classes, {info.active.relations} relationships. {info.active.approvedBy ? `Approved by ${info.active.approvedBy}.` : "It has no recorded human approval, so the knowledge graph refuses to use it. A qualified reviewer must approve a revision (the update below, for example) under Configuration."}</p>
          <p>Update available: version <strong>{info.proposed.version}</strong> adds {info.proposed.addedClasses} classes and {info.proposed.addedRelations} relationships and removes none. {info.proposed.summary}</p>
          {info.existing ? <p>Draft {info.existing.version} is {info.existing.status}{info.existing.approvedBy ? `, approved by ${info.existing.approvedBy}` : ", waiting for a qualified reviewer under Configuration"}.</p>
            : <button type="button" className="primary-button" disabled={busy} onClick={propose}>Propose version {info.proposed.version} for review</button>}
        </>
      )}
      {note && <p role="status">{note}</p>}
      <p>
        <a href="/api/ontology.ttl" target="_blank" rel="noreferrer">Download the ontology in force (Turtle)</a>{" · "}
        <a href="/api/ontology/proposed.ttl" target="_blank" rel="noreferrer">Download the proposed ontology (Turtle)</a>
        {auditId && <>{" · "}<a href={`/api/graph/triples?auditId=${encodeURIComponent(auditId)}`} target="_blank" rel="noreferrer">This audit's graph as N-Triples</a></>}
      </p>
    </Panel>
  );
}
