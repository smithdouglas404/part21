import { useState } from "react";
import { ArrowUpRight, Plus, ShieldCheck, UserCog } from "lucide-react";
import { Badge, Empty, ErrorNotice, ResourceState } from "./Common";
import { industries } from "@shared/industries";
import {
  id,
  label,
  payload,
  request,
  rows,
  text,
  useAction,
  useResource,
  type Principal,
  type Row,
} from "./api";

export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <span />
        <span />
        <span />
      </div>
      <div>
        <strong>PART 21</strong>
        <small>ASSURANCE OS</small>
      </div>
    </div>
  );
}
export function AuditCreation({
  onCreated,
}: {
  onCreated: (audit: Row) => void;
}) {
  const profiles = useResource("/api/nuclear/profiles");
  const industryOptions = industries(window.__APP_CONFIG__?.otherIndustriesDate);
  const [form, setForm] = useState({
    industry: "nuclear",
    title: "",
    scope: "",
    standard: "",
    due: "",
    profileId: "",
  });
  const action = useAction();
  const options = rows(profiles.data, "profiles");
  return (
    <div className="create-audit-form assurance-form">
      <fieldset className="industry-picker form-span">
        <legend>Industry</legend>
        {industryOptions.map(option => (
          <label key={option.id} className={`industry-option ${form.industry === option.id ? "active" : ""} ${option.available ? "" : "disabled"}`}>
            <input
              type="radio"
              name="industry"
              value={option.id}
              checked={form.industry === option.id}
              disabled={!option.available}
              onChange={() => setForm({ ...form, industry: option.id })}
            />
            <span>
              <strong>
                {option.name}
                {!option.available && <span className="industry-soon">Coming soon</span>}
              </strong>
              <small>{option.regulation}</small>
              <em>{option.note}</em>
            </span>
          </label>
        ))}
        <p className="industry-disclosure">
          This application covers 10 CFR Part 21 only. Its terms (basic component,
          dedication, substantial safety hazard) are defined in 10 CFR 21.3 for
          NRC-regulated work and don't apply to other industries' rules.
        </p>
      </fieldset>
      <ResourceState resource={profiles} />
      <label>
        Governed audit profile
        <select
          value={form.profileId}
          onChange={e => {
            const selected = options.find(p => id(p) === e.target.value);
            const profile = payload(selected);
            setForm({
              ...form,
              profileId: e.target.value,
              standard:
                typeof profile.standard === "string"
                  ? profile.standard
                  : form.standard,
            });
          }}
        >
          <option value="">Select a persisted profile</option>
          {options.map(p => (
            <option key={id(p)} value={id(p)}>
              {label(p)} · {text(p.status ?? payload(p).status)}
            </option>
          ))}
        </select>
      </label>
      {!profiles.loading && !profiles.error && !options.length && (
        <Empty>
          No governed profiles configured. Audit creation is blocked until a
          profile is available.
        </Empty>
      )}
      <label>
        Audit title
        <input
          value={form.title}
          onChange={e => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <label>
        Scope
        <textarea
          value={form.scope}
          onChange={e => setForm({ ...form, scope: e.target.value })}
          rows={3}
        />
      </label>
      <label>
        Applicable standard
        <input
          value={form.standard}
          onChange={e => setForm({ ...form, standard: e.target.value })}
          placeholder="As governed by the selected profile"
        />
      </label>
      <label>
        Target due date
        <input
          type="date"
          value={form.due}
          onChange={e => setForm({ ...form, due: e.target.value })}
        />
      </label>
      <p>
        Audit target dates do not start or reset regulatory evaluation clocks.
        The authenticated principal owns this request.
      </p>
      <ErrorNotice error={action.error} />
      <button
        className="primary-button"
        disabled={
          action.busy ||
          !form.title.trim() ||
          !form.scope.trim() ||
          !form.profileId ||
          !form.due ||
          !form.standard.trim()
        }
        onClick={() =>
          action.run(async () => {
            const result = await request("/api/domain/audits", form);
            const audit = payload(result.audit ?? result.record ?? result);
            const createdId = id(audit) || String(result.auditId ?? "");
            if (!createdId)
              throw new Error(
                "Creation returned no persisted audit ID. Refresh the audit register before retrying."
              );
            onCreated({ ...audit, id: createdId });
            return result;
          })
        }
      >
        {action.busy ? "Creating…" : "Create persisted audit"}
      </button>
    </div>
  );
}
export function Launch({
  principal,
  roster,
  myRoleId,
  isAdmin,
  audits,
  personas,
  selectedAudit,
  selectedLens,
  onAudit,
  onLens,
  onEnter,
  onCreated,
  refreshAudits,
}: {
  principal: Principal;
  roster: { id: string; name: string; example: { name: string; title: string } | null }[];
  myRoleId: string | null;
  isAdmin: boolean;
  audits: ReturnType<typeof useResource>;
  personas: {
    data: Row[];
    loading: boolean;
    error: Error | null;
    refresh: () => void;
  };
  selectedAudit: string;
  selectedLens: string;
  onAudit: (id: string) => void;
  onLens: (id: string) => void;
  onEnter: () => void;
  onCreated: (audit: Row) => void;
  refreshAudits: () => void;
}) {
  const [create, setCreate] = useState(false);
  // The register is already scoped by the server, so the screen reflects grants immediately
  // instead of re-filtering against a session snapshot captured at sign-in.
  const auditRows = rows(audits.data, "audits");
  const lens = personas.data.find(p => id(p) === selectedLens);
  const selected = payload(auditRows.find(row => id(row) === selectedAudit)) as Record<string, any>;
  const demoStories = selected?.demo ? ((selected.roleStories ?? {}) as Record<string, string>) : null;
  const openAudit = (auditId: string) => {
    if (!lens) return;
    onAudit(auditId);
    onEnter();
  };
  return (
    <div className="launch-shell">
      <div className="launch-topbar">
        <Brand />
        <span className="tiny-label">
          Signed in as {principal.actor}
          {myRoleId ? `, ${roster.find(r => r.id === myRoleId)?.name ?? myRoleId}` : ""}
        </span>
      </div>
      <main className="launch-content">
        <section className="launch-hero">
          <div>
            <div className="eyebrow">AUTHENTICATED ASSURANCE WORKSPACE</div>
            <h1>Start with the decision you need to make.</h1>
            <p>
              Choose whose view to work in, then open an audit. A view changes
              what is emphasised for that role. What you can see and change
              still follows your own approved role.
            </p>
          </div>
          <div className="launch-hero-orbit">
            <div className="orbit-core">
              <ShieldCheck size={30} />
            </div>
          </div>
        </section>
        <section className="launch-grid">
          <div className="launch-panel">
            <div className="launch-panel-head">
              <div>
                <span className="tiny-label">01 · ROLE VIEW</span>
                <h2>Choose a role view</h2>
                <p>
                  Each role is shown with the person who performs it. Yours is
                  marked.
                </p>
              </div>
            </div>
            <ResourceState resource={personas} />
            <div className="launch-personas">
              {personas.data.map(envelope => {
                const p = payload(envelope);
                const holder = roster.find(r => r.id === id(envelope));
                return (
                  <button
                    key={id(envelope)}
                    className={`launch-persona ${id(envelope) === selectedLens ? "active" : ""}`}
                    onClick={() => onLens(id(envelope))}
                  >
                    <span className="launch-persona-icon">
                      <UserCog size={17} />
                    </span>
                    <span>
                      <strong>
                        {label(p)}
                        {id(envelope) === myRoleId && <span className="launch-you">Your role</span>}
                      </strong>
                      <span className="launch-holder">
                        {id(envelope) === myRoleId
                          ? principal.actor
                          : holder?.example
                            ? `${holder.example.name}, ${holder.example.title}`
                            : text(p.title, "")}
                      </span>
                      <em>{text(p.description, "")}</em>
                      {demoStories?.[id(envelope)] && (
                        <span className="launch-demo-story">In the Apex demo: {demoStories[id(envelope)]}</span>
                      )}
                      {isAdmin && (
                        <small>
                          Configuration {text(envelope.configId)} · {text(envelope.version)}
                        </small>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {!personas.loading && !personas.error && !personas.data.length && (
              <Empty>
                No role views are set up yet. An administrator must activate at
                least one before audits can be opened.
              </Empty>
            )}
          </div>
          <div className="launch-panel">
            <div className="launch-panel-head">
              <div>
                <span className="tiny-label">02 · AUDIT CONTEXT</span>
                <h2>Resume or create an audit</h2>
                <p>
                  Select a card, then Open — or double-click to enter. Only
                  authorized database audits are selectable.
                </p>
              </div>
              <button
                className="ghost-button"
                onClick={() => setCreate(!create)}
              >
                <Plus size={13} />
                New audit
              </button>
            </div>
            {create && (
              <AuditCreation
                onCreated={audit => {
                  onCreated(audit);
                  setCreate(false);
                }}
              />
            )}
            <ResourceState resource={audits} />
            <div className="launch-audit-list">
              {auditRows.map(envelope => {
                const audit = payload(envelope);
                return (
                  <article
                    key={id(envelope)}
                    className={`launch-audit-card ${id(envelope) === selectedAudit ? "active" : ""}`}
                    onClick={() => onAudit(id(envelope))}
                    onDoubleClick={() => openAudit(id(envelope))}
                    onKeyDown={event => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openAudit(id(envelope));
                      }
                    }}
                    tabIndex={0}
                    aria-current={
                      id(envelope) === selectedAudit ? "true" : undefined
                    }
                    aria-label={`${id(envelope)} ${label(audit)}`}
                  >
                    <div className="launch-audit-top">
                      <span>
                        {id(envelope)}
                        {audit.demo === true && <span className="launch-demo-tag">Demo</span>}
                      </span>
                      <Badge>{text(audit.status)}</Badge>
                    </div>
                    <strong>{label(audit)}</strong>
                    <p>
                      {text(audit.standard, "Standard not recorded")} ·{" "}
                      {text(audit.scope, "Scope not recorded")}
                    </p>
                    <div className="launch-audit-meta">
                      <span>Due {text(audit.due)}</span>
                      <span>Owner {text(audit.owner, "Not recorded")}</span>
                      <button
                        type="button"
                        className="launch-audit-open"
                        disabled={!lens}
                        title={
                          lens
                            ? `Open ${id(envelope)}`
                            : "Choose a role view first"
                        }
                        onClick={event => {
                          event.stopPropagation();
                          openAudit(id(envelope));
                        }}
                        onDoubleClick={event => event.stopPropagation()}
                      >
                        Open
                        <ArrowUpRight size={12} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            {!audits.loading && !audits.error && !auditRows.length && (
              <Empty>
                No authorized audits exist. Create an audit above or request
                access from an administrator.
              </Empty>
            )}
            <button
              className="text-button"
              onClick={refreshAudits}
              disabled={audits.loading}
            >
              {audits.loading
                ? "Refreshing audit register…"
                : "Refresh audit register"}
            </button>
          </div>
        </section>
        <div className="launch-footer">
          Human review required · engineering workspace, not a compliance
          certification
        </div>
      </main>
    </div>
  );
}
