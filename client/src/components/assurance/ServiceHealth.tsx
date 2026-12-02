import { CheckCircle2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { Badge, Empty, ErrorNotice, Panel, ResourceState } from "./Common";
import { scoped, text, useResource } from "./api";

type Check = {
  id: string;
  label: string;
  group: string;
  required: boolean;
  status: "green" | "red";
  detail: string;
  latencyMs: number;
};

function Summary({ data }: { data: any }) {
  const summary = data?.summary ?? {};
  return (
    <div className="service-health-summary">
      <div>
        <strong>{summary.green ?? 0}</strong>
        <span>green</span>
      </div>
      <div className={summary.red ? "is-red" : ""}>
        <strong>{summary.red ?? 0}</strong>
        <span>required red</span>
      </div>
      <div>
        <strong>{summary.required ?? 0}</strong>
        <span>required checks</span>
      </div>
      <Badge>{data?.ready ? "audit execution ready" : "blocked"}</Badge>
    </div>
  );
}

export function ServiceHealthBanner({
  auditId,
  onOpenBoard,
}: {
  auditId: string;
  onOpenBoard?: () => void;
}) {
  const health = useResource(scoped("/api/health/services", auditId));
  if (!auditId) return null;
  if (health.loading)
    return (
      <div className="service-health-banner is-loading">
        <RefreshCw size={16} className="spin" />
        <div>
          <strong>Checking audit dependencies</strong>
          <span>
            Verifying MySQL, the governed skill registry, Temporal, the graph,
            evidence, document control, the HITL inbox and the live model before
            the workspace is trusted.
          </span>
        </div>
      </div>
    );
  if (health.error)
    return (
      <div className="service-health-banner is-red">
        <XCircle size={18} />
        <div>
          <strong>Service health could not be verified</strong>
          <span>
            {health.error.message}. Treat audit execution as blocked until the
            dependency check succeeds.
          </span>
        </div>
        <button className="ghost-button" onClick={health.refresh}>
          Retry check
        </button>
      </div>
    );
  const data = health.data;
  if (!data) return null;
  if (data.ready)
    return (
      <div className="service-health-banner is-green">
        <CheckCircle2 size={18} />
        <div>
          <strong>{data.banner?.title ?? "Audit execution ready"}</strong>
          <span>
            {data.summary?.green ?? 0}/{data.summary?.required ?? 0} required
            services green. {data.banner?.message}
          </span>
        </div>
        {onOpenBoard && (
          <button className="ghost-button" onClick={onOpenBoard}>
            Open health board
          </button>
        )}
      </div>
    );
  return (
    <div className="service-health-banner is-red">
      <XCircle size={18} />
      <div>
        <strong>{data.banner?.title ?? "Audit execution is blocked"}</strong>
        <span>{data.banner?.message}</span>
        <ul>
          {(data.requiredFailures ?? []).map((failure: any) => (
            <li key={failure.id}>
              <strong>{failure.label}:</strong> {failure.detail}
            </li>
          ))}
        </ul>
      </div>
      <div className="service-health-banner-actions">
        <button className="ghost-button" onClick={health.refresh}>
          Recheck
        </button>
        {onOpenBoard && (
          <button className="ghost-button" onClick={onOpenBoard}>
            Open health board
          </button>
        )}
      </div>
    </div>
  );
}

export function ServiceHealthBoard({ auditId }: { auditId?: string }) {
  const health = useResource(
    auditId ? scoped("/api/health/services", auditId) : null
  );
  const checks: Check[] = health.data?.checks ?? [];
  const groups = [...new Set(checks.map(check => check.group))];
  return (
    <Panel
      title="Service health — audit execution readiness"
      subtitle="Every required dependency is checked live against this audit. A red required check blocks audit execution; optional checks are shown but do not change the overall state."
    >
      {!auditId && <Empty>Select an audit to evaluate service health.</Empty>}
      <ResourceState resource={health} />
      {health.data && (
        <>
          <Summary data={health.data} />
          <div className="service-health-meta">
            <span>
              Generated {text(health.data.generatedAt)} · audit{" "}
              {text(health.data.auditId)}
            </span>
            <button className="ghost-button" onClick={health.refresh}>
              <RefreshCw size={13} />
              Recheck all services
            </button>
          </div>
          <div className="service-health-groups">
            {groups.map(group => (
              <section key={group}>
                <h3>{group}</h3>
                <div className="service-health-grid">
                  {checks
                    .filter(check => check.group === group)
                    .map(check => (
                      <article
                        key={check.id}
                        className={`service-health-tile is-${check.status}`}
                      >
                        <div className="service-health-tile-top">
                          {check.status === "green" ? (
                            <CheckCircle2 size={16} />
                          ) : (
                            <XCircle size={16} />
                          )}
                          <strong>{check.label}</strong>
                          <Badge>
                            {check.required ? "required" : "optional"}
                          </Badge>
                        </div>
                        <p>{check.detail}</p>
                        <small>
                          {check.latencyMs} ms · {check.id}
                        </small>
                      </article>
                    ))}
                </div>
              </section>
            ))}
          </div>
          <div className="service-health-gate">
            <ShieldCheck size={16} />
            <span>{health.data.humanGate}</span>
          </div>
        </>
      )}
      <ErrorNotice error={health.error} />
    </Panel>
  );
}
