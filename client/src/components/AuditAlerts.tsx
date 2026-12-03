import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { request } from "@/components/assurance/api";

/**
 * Visible surface for the alert engine. Alerts are derived from persisted audit records. The panel
 * distinguishes an engine-cleared condition from a human resolution: a person cannot resolve an
 * active condition by assertion, and every resolution must cite retained evidence.
 */

type AlertStatus = "open" | "acknowledged" | "cleared" | "resolved";
type AlertHistory = {
  at: string;
  action: string;
  from: AlertStatus | null;
  to: AlertStatus;
  actor: string;
  rationale?: string;
  evidenceIds?: string[];
  note?: string;
};
type Alert = {
  id: string;
  code: string;
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  narrative: string;
  status: AlertStatus;
  findingId: string | null;
  sourceIds?: string[];
  raisedAt: string;
  firstRaisedAt?: string;
  lastObservedAt?: string;
  conditionState?: "present" | "absent";
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  rationale?: string;
  clearedAt?: string;
  clearedBy?: string;
  clearReason?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionRationale?: string;
  resolutionEvidenceIds?: string[];
  reopenCount?: number;
  reopenedAt?: string;
  history?: AlertHistory[];
  recordRevision?: number;
  updatedAt?: string;
};
type AlertTrace = {
  alert: Alert;
  revisions: Array<Record<string, any>>;
  events: Array<Record<string, any>>;
  eventTraceError: string | null;
  deliveries: Array<Record<string, any>>;
};

const severityStyle: Record<Alert["severity"], string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-500 text-white",
  medium: "bg-amber-400 text-black",
  low: "bg-slate-500 text-white",
};

const statusStyle: Record<AlertStatus, string> = {
  open: "bg-red-100 text-red-700",
  acknowledged: "bg-amber-100 text-amber-800",
  cleared: "bg-sky-100 text-sky-800",
  resolved: "bg-emerald-100 text-emerald-800",
};

const statusLabel: Record<AlertStatus, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  cleared: "Cleared by engine",
  resolved: "Resolved",
};

const severityRank: Record<Alert["severity"], number> = { critical: 0, high: 1, medium: 2, low: 3 };

function when(value?: string | null) {
  if (!value) return "not recorded";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function parseEvidenceIds(value: string) {
  return [...new Set(value.split(/[\s,;]+/).map(item => item.trim()).filter(Boolean))];
}

export default function AuditAlerts({ auditId, canWrite = true, inline = false }: { auditId: string; canWrite?: boolean; inline?: boolean }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [open, setOpen] = useState(inline);
  const [busy, setBusy] = useState<string | null>(null);
  const [rationale, setRationale] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState<AlertStatus | "all">("open");
  const [trace, setTrace] = useState<Record<string, AlertTrace>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hook, setHook] = useState<{ configured: boolean; host: string | null; delivered: number; lastError: string | null }>({ configured: false, host: null, delivered: 0, lastError: null });

  const load = useCallback(async () => {
    if (!auditId) return;
    try {
      const [alertBody, hookBody] = await Promise.all([
        request(`/api/alerts?auditId=${encodeURIComponent(auditId)}`),
        request(`/api/alerts/webhook/status?auditId=${encodeURIComponent(auditId)}`).catch(() => null),
      ]);
      setAlerts(Array.isArray(alertBody?.alerts) ? alertBody.alerts : []);
      if (hookBody) {
        const deliveries = Array.isArray(hookBody.deliveries) ? hookBody.deliveries : [];
        setHook({
          configured: Boolean(hookBody.configured),
          host: hookBody.host ?? null,
          delivered: deliveries.filter((item: any) => item.ok && item.statusCode).length,
          lastError: deliveries.find((item: any) => !item.ok)?.error ?? null,
        });
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load alerts");
    }
  }, [auditId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const reconcile = async () => {
    if (!canWrite) return;
    setBusy("reconcile");
    setNotice(null);
    try {
      const body = await request("/api/alerts/raise", { auditId });
      setAlerts(Array.isArray(body?.alerts) ? body.alerts : []);
      setNotice(
        `Re-evaluated persisted audit state: ${body?.inserted ?? 0} new, ${body?.refreshed ?? 0} refreshed, ${body?.cleared ?? 0} cleared, ${body?.reopened ?? 0} reopened.`,
      );
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Re-evaluation failed");
    } finally {
      setBusy(null);
    }
  };

  const acknowledge = async (alert: Alert) => {
    if (!canWrite) return;
    const text = (rationale[alert.id] ?? "").trim();
    if (!text) {
      setError("A rationale is required before acknowledging an alert. Acknowledgement records that you have seen it; it does not resolve the condition.");
      return;
    }
    setBusy(alert.id);
    setNotice(null);
    try {
      await request(`/api/alerts/${encodeURIComponent(alert.id)}/acknowledge`, { auditId, rationale: text });
      setRationale(previous => ({ ...previous, [alert.id]: "" }));
      await load();
      setNotice("Acknowledgement recorded. The condition remains active until the underlying record is corrected and re-evaluation clears it.");
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Acknowledgement failed");
    } finally {
      setBusy(null);
    }
  };

  const resolve = async (alert: Alert) => {
    if (!canWrite) return;
    const text = (rationale[alert.id] ?? "").trim();
    const evidenceIds = parseEvidenceIds(evidence[alert.id] ?? "");
    if (!text) {
      setError("A resolution rationale is required.");
      return;
    }
    if (!evidenceIds.length) {
      setError("At least one retained evidence ID is required before a resolution can be recorded.");
      return;
    }
    setBusy(alert.id);
    setNotice(null);
    try {
      await request(`/api/alerts/${encodeURIComponent(alert.id)}/resolve`, { auditId, rationale: text, evidenceIds });
      setRationale(previous => ({ ...previous, [alert.id]: "" }));
      setEvidence(previous => ({ ...previous, [alert.id]: "" }));
      await load();
      setNotice("Resolution recorded with retained evidence. The engine-cleared observation and the human decision now both appear in the alert trace.");
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Resolution failed");
    } finally {
      setBusy(null);
    }
  };

  const loadTrace = async (alert: Alert) => {
    setBusy(`trace-${alert.id}`);
    try {
      const body = await request(`/api/alerts/${encodeURIComponent(alert.id)}/trace?auditId=${encodeURIComponent(auditId)}`);
      setTrace(previous => ({ ...previous, [alert.id]: body as AlertTrace }));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load alert trace");
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => ({
    open: alerts.filter(alert => alert.status === "open").length,
    acknowledged: alerts.filter(alert => alert.status === "acknowledged").length,
    cleared: alerts.filter(alert => alert.status === "cleared").length,
    resolved: alerts.filter(alert => alert.status === "resolved").length,
    all: alerts.length,
  }), [alerts]);

  const openAlerts = alerts.filter(alert => alert.status === "open");
  const urgentAlerts = openAlerts.filter(alert => alert.severity === "critical" || alert.severity === "high");
  const urgent = urgentAlerts.length > 0;
  const highest = openAlerts.find(alert => alert.severity === "critical") ?? urgentAlerts[0];
  const visible = (filter === "all" ? alerts : alerts.filter(alert => alert.status === filter))
    .slice()
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || Date.parse(b.raisedAt) - Date.parse(a.raisedAt));

  return (
    <>
      {urgent && !open && !inline && (
        <button
          onClick={() => setOpen(true)}
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-3 border-b-2 border-red-300 bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-lg transition hover:bg-red-700"
          aria-label="Open urgent audit alerts"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
          </span>
          <AlertTriangle size={15} />
          {urgentAlerts.length} open {urgentAlerts.length === 1 ? "alert requires" : "alerts require"} attention in {auditId}
          {highest ? ` — ${highest.title}` : ""}
          <span className="rounded bg-white/20 px-2 py-0.5 text-xs uppercase tracking-wide">Review</span>
        </button>
      )}
      <div className={inline ? "audit-alert-inline" : "fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3"}>
        {open && (
          <div className={inline ? "audit-alert-inline-panel" : "w-[min(36rem,calc(100vw-2rem))] max-h-[82vh] overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-2xl"}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle size={15} /> Audit alert center
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{counts.open} open</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Open means the condition is present. Acknowledged means a person has seen it. Cleared means the engine no longer derives it. Resolved means a person recorded a disposition with retained evidence after it cleared.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="ghost-button text-xs"
                  disabled={!canWrite || busy === "reconcile"}
                  onClick={() => void reconcile()}
                  title={canWrite ? "Re-read persisted findings, evidence and changes; clear stale alerts and reopen recurring ones." : "Your access is look-only."}
                >
                  <RotateCcw size={13} className={busy === "reconcile" ? "animate-spin" : undefined} />
                  {busy === "reconcile" ? "Re-evaluating…" : "Re-evaluate"}
                </button>
                <button className="ghost-button" onClick={() => void load()} aria-label="Refresh alerts"><RefreshCw size={13} /></button>
                {!inline && <button className="ghost-button" onClick={() => setOpen(false)} aria-label="Close alerts"><X size={13} /></button>}
              </div>
            </div>

            {!canWrite && (
              <p className="mb-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                Your access is look-only. You can inspect alerts and traces, but acknowledgement and resolution require make-changes access on this audit.
              </p>
            )}
            {error && <p className="mb-2 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
            {notice && <p className="mb-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{notice}</p>}
            <p className="mb-2 text-[11px] text-muted-foreground">
              Notifications: {hook.configured ? `signed webhook to ${hook.host}` : "in-app alert stream active; external signed webhook optional"} · {hook.delivered} delivered
              {hook.lastError ? ` · last failure: ${hook.lastError}` : ""}
            </p>

            <div className="mb-3 flex flex-wrap gap-1">
              {(["open", "acknowledged", "cleared", "resolved", "all"] as const).map(key => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${filter === key ? "bg-slate-900 text-white" : "bg-muted text-muted-foreground hover:bg-slate-200"}`}
                >
                  {key === "all" ? "All" : statusLabel[key]} · {counts[key]}
                </button>
              ))}
            </div>

            {!alerts.length && (
              <p className="text-sm text-muted-foreground">
                No alerts have been raised for this audit. The engine evaluates findings, evidence, changes and precedent coverage. Use Re-evaluate after a record changes.
              </p>
            )}
            {alerts.length > 0 && !visible.length && (
              <p className="text-sm text-muted-foreground">No alerts in this status. Use All to inspect the lifecycle history.</p>
            )}

            <div className="space-y-3">
              {visible.map(alert => {
                const isExpanded = expanded === alert.id;
                const traceData = trace[alert.id];
                const history = Array.isArray(alert.history) ? alert.history : [];
                return (
                  <div key={alert.id} className={`rounded-lg border p-3 ${alert.status === "open" ? "border-red-200" : alert.status === "acknowledged" ? "border-amber-200" : "border-border"}`}>
                    <button className="w-full text-left" onClick={() => setExpanded(isExpanded ? null : alert.id)}>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityStyle[alert.severity]}`}>{alert.severity}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusStyle[alert.status]}`}>{statusLabel[alert.status]}</span>
                        <span className="text-xs text-muted-foreground">{alert.code}{alert.findingId ? ` · ${alert.findingId}` : ""}</span>
                        <span className="ml-auto text-muted-foreground">{isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span>
                      </div>
                      <p className="text-sm font-medium">{alert.title}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Raised {when(alert.firstRaisedAt ?? alert.raisedAt)} · last observed {when(alert.lastObservedAt)}
                        {alert.reopenCount ? ` · reopened ${alert.reopenCount}×` : ""}
                        {alert.recordRevision !== undefined ? ` · domain revision ${alert.recordRevision}` : ""}
                      </p>
                    </button>

                    {isExpanded && (
                      <div className="mt-3 border-t border-border pt-3">
                        <div className="space-y-2">
                          {alert.narrative.split(/\n\n+/).filter(Boolean).map((paragraph, index) => (
                            <p key={index} className="text-xs leading-relaxed text-muted-foreground">{paragraph}</p>
                          ))}
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded bg-muted/60 p-2">
                            <span className="block text-muted-foreground">Condition</span>
                            <strong>{alert.conditionState === "absent" ? "No longer derived" : "Present in current records"}</strong>
                          </div>
                          <div className="rounded bg-muted/60 p-2">
                            <span className="block text-muted-foreground">Source records</span>
                            <strong className="break-all">{Array.isArray(alert.sourceIds) && alert.sourceIds.length ? alert.sourceIds.join(", ") : "not recorded"}</strong>
                          </div>
                        </div>

                        {alert.status === "open" && (
                          <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2">
                            <p className="text-[11px] leading-relaxed text-amber-900">
                              Acknowledge records that you have seen the alert. It does not resolve the condition. Correct the underlying finding, evidence or change, then re-evaluate.
                            </p>
                            <textarea
                              className="mt-2 w-full rounded border border-amber-300 bg-white px-2 py-1 text-xs text-slate-900"
                              rows={2}
                              placeholder="Rationale for acknowledgement (required)"
                              value={rationale[alert.id] ?? ""}
                              disabled={!canWrite}
                              onChange={event => setRationale(previous => ({ ...previous, [alert.id]: event.target.value }))}
                            />
                            <button className="ghost-button mt-2 text-xs" disabled={!canWrite || busy === alert.id} onClick={() => void acknowledge(alert)}>
                              <Check size={12} /> {busy === alert.id ? "Saving…" : "Acknowledge with rationale"}
                            </button>
                          </div>
                        )}

                        {alert.status === "acknowledged" && (
                          <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-900">
                            <p className="flex items-center gap-1 font-medium"><Check size={12} /> Acknowledged by {alert.acknowledgedBy ?? "unknown"} on {when(alert.acknowledgedAt)}</p>
                            {alert.rationale && <p className="mt-1">{alert.rationale}</p>}
                            <p className="mt-1">The condition remains active. A resolution cannot be recorded until re-evaluation clears it.</p>
                          </div>
                        )}

                        {alert.status === "cleared" && (
                          <div className="mt-3 rounded border border-sky-200 bg-sky-50 p-2">
                            <p className="flex items-center gap-1 text-[11px] font-medium text-sky-900"><ShieldCheck size={12} /> Engine-cleared on {when(alert.clearedAt)}</p>
                            <p className="mt-1 text-[11px] leading-relaxed text-sky-900">{alert.clearReason}</p>
                            <p className="mt-2 text-[11px] leading-relaxed text-sky-900">
                              A human disposition is still required. Record the rationale and at least one retained evidence ID. The server verifies that the evidence exists in this audit before accepting the resolution.
                            </p>
                            <textarea
                              className="mt-2 w-full rounded border border-sky-300 bg-white px-2 py-1 text-xs text-slate-900"
                              rows={2}
                              placeholder="Resolution rationale (required)"
                              value={rationale[alert.id] ?? ""}
                              disabled={!canWrite}
                              onChange={event => setRationale(previous => ({ ...previous, [alert.id]: event.target.value }))}
                            />
                            <input
                              className="mt-2 w-full rounded border border-sky-300 bg-white px-2 py-1 text-xs text-slate-900"
                              placeholder="Retained evidence IDs, comma-separated (for example EV-803)"
                              value={evidence[alert.id] ?? ""}
                              disabled={!canWrite}
                              onChange={event => setEvidence(previous => ({ ...previous, [alert.id]: event.target.value }))}
                            />
                            <button className="ghost-button mt-2 text-xs" disabled={!canWrite || busy === alert.id} onClick={() => void resolve(alert)}>
                              <FileCheck2 size={12} /> {busy === alert.id ? "Recording…" : "Record resolution with evidence"}
                            </button>
                          </div>
                        )}

                        {alert.status === "resolved" && (
                          <div className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-[11px] leading-relaxed text-emerald-900">
                            <p className="flex items-center gap-1 font-medium"><FileCheck2 size={12} /> Resolved by {alert.resolvedBy ?? "unknown"} on {when(alert.resolvedAt)}</p>
                            <p className="mt-1">{alert.resolutionRationale}</p>
                            <p className="mt-1">Evidence: {alert.resolutionEvidenceIds?.join(", ") || "not recorded"}</p>
                          </div>
                        )}

                        <div className="mt-3">
                          <div className="mb-1 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-[11px] font-medium"><History size={12} /> Lifecycle history</span>
                            <button className="ghost-button text-[11px]" disabled={busy === `trace-${alert.id}`} onClick={() => void loadTrace(alert)}>
                              {busy === `trace-${alert.id}` ? "Loading…" : traceData ? "Refresh trace" : "Load audit trace"}
                            </button>
                          </div>
                          {history.length ? (
                            <ol className="space-y-1">
                              {history.map((entry, index) => (
                                <li key={`${entry.at}-${index}`} className="rounded bg-muted/60 px-2 py-1 text-[11px]">
                                  <strong>{entry.action}</strong> · {when(entry.at)} · {entry.actor}
                                  {entry.from || entry.to ? ` · ${entry.from ?? "none"} → ${entry.to}` : ""}
                                  {entry.rationale ? <span className="block text-muted-foreground">{entry.rationale}</span> : null}
                                  {entry.evidenceIds?.length ? <span className="block text-muted-foreground">Evidence: {entry.evidenceIds.join(", ")}</span> : null}
                                  {entry.note ? <span className="block text-muted-foreground">{entry.note}</span> : null}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">No lifecycle history was returned for this alert.</p>
                          )}
                          {traceData && (
                            <div className="mt-2 rounded border border-border p-2 text-[11px]">
                              <p className="font-medium">Audit trace</p>
                              <p className="mt-1 text-muted-foreground">
                                {traceData.revisions.length} domain revision(s) · {traceData.events.length} assurance event(s) · {traceData.deliveries.length} delivery attempt(s)
                              </p>
                              {traceData.eventTraceError && <p className="mt-1 text-red-600">{traceData.eventTraceError}</p>}
                              {traceData.events.slice(-6).map((event, index) => (
                                <p key={`${event.id ?? index}`} className="mt-1 text-muted-foreground">
                                  {String(event.type ?? "event")} · {when(String(event.occurredAt ?? ""))} · {String(event.actor ?? "unknown")}
                                </p>
                              ))}
                              <details className="mt-1">
                                <summary className="cursor-pointer text-muted-foreground">Revision and event payloads</summary>
                                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-950 p-2 text-[10px] text-slate-200">
                                  {JSON.stringify({ revisions: traceData.revisions, events: traceData.events, deliveries: traceData.deliveries }, null, 2)}
                                </pre>
                              </details>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!inline && <button
          onClick={() => setOpen(value => !value)}
          className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition ${urgent ? "animate-pulse bg-red-600 text-white ring-4 ring-red-300" : "bg-slate-800 text-white"}`}
          aria-label="Audit alerts"
        >
          <Bell size={22} />
          {counts.open > 0 && (
            <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1 text-xs font-bold text-red-600 ring-2 ring-red-600">
              {counts.open}
            </span>
          )}
        </button>}
      </div>
    </>
  );
}
