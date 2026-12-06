import { useEffect, useState } from "react";
import { FileUp, RefreshCw } from "lucide-react";
import { Configuration } from "./Controlled";
import { AuditWorkbookPanel } from "./AuditWorkbook";
import { ServiceHealthBoard } from "./ServiceHealth";
import { EngineeringSettings } from "./EngineeringSettings";
import { OntologyUpdate, RuleSetUpdates } from "./RuleSetUpdates";
import { PlatformDecisions } from "./PlatformDecisions";
import {
  Badge,
  Empty,
  EndpointPanel,
  ErrorNotice,
  HumanDetail,
  Json,
  JsonOperation,
  Panel,
  RecordList,
  ResourceState,
} from "./Common";
import {
  download,
  fileBase64,
  id,
  label,
  payload,
  request,
  rows,
  scoped,
  text,
  useAction,
  useConfigurations,
  useResource,
  type Principal,
  type Row,
} from "./api";

export function Identity({ principal }: { principal: Principal }) {
  return (
    <Panel
      title="Authenticated identity & permissions"
      subtitle="Lens selection changes presentation only. Permissions, audit membership and qualification come from the server."
    >
      <HumanDetail
        value={{
          ...principal,
          principalId: principal.id,
          summary: `${principal.actor} is signed in with ${principal.roleIds?.length ? principal.roleIds.join(", ") : "no assigned role"}. Access is ${principal.access === "make_changes" ? "make changes" : "look only"}. Nuclear qualification is ${principal.qualified ? "recorded" : "not recorded for this principal"}; administrator status does not grant it.`,
        }}
      />
    </Panel>
  );
}
function AccessSetup({ principal }: { principal: Principal }) {
  const people = useResource("/api/people");
  const audits = useResource("/api/domain/audits");
  const grants = useResource("/api/access/grants");
  const [form, setForm] = useState({
    principalId: "",
    auditId: "",
    roleIds: "",
    access: "look_only",
    personId: "",
    qualificationEvidenceId: "",
    qualifiedUntil: "",
  });
  const action = useAction();
  const directory = rows(people.data, "people")
    .map(payload)
    .filter(p => p.active !== false);
  return (
    <Panel
      title="Actual directory & audit scope setup"
      subtitle={`Administrator ${principal.actor} may configure access, but cannot manufacture a nuclear qualification or upgrade a read-only connector token.`}
    >
      <ResourceState resource={grants} />
      {grants.data && (
        <Json value={grants.data} title="Existing actual audit grants" />
      )}
      <JsonOperation
        title="Register an actual database person"
        path="/api/people"
        initial={{
          name: "",
          title: "",
          roleId: "",
          email: "",
          organization: "",
          principalId: "",
        }}
        description="Register the actual human and their authenticated principal binding. This is a directory entry, not evidence of nuclear qualification. Synthetic directory rows are excluded from approval selection."
        onDone={people.refresh}
      />
      <ResourceState resource={people} />
      <ResourceState resource={audits} />
      <div className="assurance-form assurance-document-form">
        <label>
          Authenticated principal ID
          <input
            value={form.principalId}
            onChange={e => setForm({ ...form, principalId: e.target.value })}
            placeholder="Exact session/connector principal ID—not a display name"
          />
        </label>
        <label>
          Actual audit
          <select
            value={form.auditId}
            onChange={e => setForm({ ...form, auditId: e.target.value })}
          >
            <option value="">Select an existing audit</option>
            {rows(audits.data, "audits").map(a => (
              <option key={id(a)} value={id(a)}>
                {id(a)} · {label(a)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Granted role IDs (comma separated)
          <input
            value={form.roleIds}
            onChange={e => setForm({ ...form, roleIds: e.target.value })}
          />
        </label>
        <label>
          Audit access
          <select
            value={form.access}
            onChange={e => setForm({ ...form, access: e.target.value })}
          >
            <option value="look_only">Look only</option>
            <option value="make_changes">
              Make changes (cannot elevate connector token)
            </option>
          </select>
        </label>
        <label>
          Actual person (optional unless qualifying)
          <select
            value={form.personId}
            onChange={e => setForm({ ...form, personId: e.target.value })}
          >
            <option value="">No qualification person</option>
            {directory.map(p => (
              <option key={id(p)} value={id(p)}>
                {label(p)} · {text(p.title, "Role title not recorded")}
                {p.synthetic ? " · demonstration" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Existing retained qualification evidence ID
          <input
            value={form.qualificationEvidenceId}
            onChange={e =>
              setForm({ ...form, qualificationEvidenceId: e.target.value })
            }
            placeholder="Only an actual retained qualification record"
          />
        </label>
        <label>
          Actual qualification expiry
          <input
            type="datetime-local"
            value={form.qualifiedUntil}
            onChange={e => setForm({ ...form, qualifiedUntil: e.target.value })}
          />
        </label>
        <button
          className="primary-button"
          disabled={
            action.busy ||
            !form.principalId.trim() ||
            !form.auditId ||
            !form.roleIds.trim() ||
            Boolean(
              form.qualificationEvidenceId &&
                (!form.personId || !form.qualifiedUntil)
            )
          }
          onClick={() =>
            action.run(async () => {
              const result = await request("/api/access/grants", {
                principalId: form.principalId.trim(),
                auditId: form.auditId,
                roleIds: form.roleIds
                  .split(",")
                  .map(s => s.trim())
                  .filter(Boolean),
                access: form.access,
                ...(form.personId ? { personId: form.personId } : {}),
                ...(form.qualificationEvidenceId
                  ? {
                      qualificationEvidenceId:
                        form.qualificationEvidenceId.trim(),
                      qualifiedUntil: new Date(
                        form.qualifiedUntil
                      ).toISOString(),
                    }
                  : {}),
              });
              grants.refresh();
              return result;
            })
          }
        >
          Issue reviewed audit access grant
        </button>
      </div>
      <ErrorNotice error={action.error} />
      {action.result && (
        <Json
          value={action.result}
          title="Actual persisted grant / issuance event"
          open
        />
      )}
      <small>
        Refresh the authenticated session after scope or qualification changes.
        No automatic escalation or nuclear qualification is performed.
      </small>
    </Panel>
  );
}
export function AdapterOperations({
  auditId,
  isAdmin,
}: {
  auditId?: string;
  isAdmin: boolean;
}) {
  const manifest = useResource("/api/mcp/tools");
  const connectorConfig = useConfigurations("connector");
  const [tool, setTool] = useState("");
  const [args, setArgs] = useState("{}");
  const action = useAction();
  const tools = rows(manifest.data, "tools");
  const selected = tools.find(t => t.name === tool);
  return (
    <div className="view-stack">
      <Panel
        title="MCP tools & actual adapter contracts"
        subtitle="Tool discovery is not proof of a live enterprise connection. Complete status/provenance is inspectable."
      >
        <ResourceState resource={manifest} />
        {manifest.data && (
          <Json
            value={manifest.data}
            title="Exact MCP tool manifest and input schemas"
          />
        )}
        <ResourceState resource={connectorConfig} />
        {connectorConfig.data.length
          ? connectorConfig.data.map((entry, index) => (
              <Json
                value={entry}
                key={id(entry) || index}
                title={`${label(entry)} · ${text(entry.status)} · ${text(entry.version)}`}
              />
            ))
          : !connectorConfig.loading &&
            !connectorConfig.error && (
              <Empty>No active connector configuration.</Empty>
            )}
        <MuseAccess isAdmin={isAdmin} />
        {isAdmin && (
          <div className="assurance-form">
            <label>
              Actual discovered tool
              <select value={tool} onChange={e => setTool(e.target.value)}>
                <option value="">Select a returned tool</option>
                {tools.map(t => (
                  <option value={t.name} key={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <Json value={selected} title="Selected exact tool contract" />
            )}
            <label>
              Explicit arguments JSON
              <textarea
                value={args}
                onChange={e => setArgs(e.target.value)}
                rows={6}
              />
            </label>
            <button
              className="primary-button"
              disabled={action.busy || !auditId || !tool}
              onClick={() =>
                action.run(async () => {
                  const input = JSON.parse(args);
                  if (
                    !input ||
                    Array.isArray(input) ||
                    typeof input !== "object"
                  )
                    throw new Error("Tool arguments must be a JSON object.");
                  for (const field of [
                    "actor",
                    "createdBy",
                    "reviewer",
                    "approvedBy",
                  ])
                    if (field in input)
                      throw new Error(
                        "Do not supply an acting identity; it must be server-derived."
                      );
                  return request("/api/mcp/call", {
                    auditId,
                    name: tool,
                    arguments: { ...input, auditId },
                  });
                })
              }
            >
              Execute selected tool in current audit
            </button>
            {!auditId && (
              <Empty>Select an audit before operational MCP calls.</Empty>
            )}
            <ErrorNotice error={action.error} />
            {action.result && (
              <Json
                value={action.result}
                title="Actual tool result, source IDs and execution proof"
                open
              />
            )}
          </div>
        )}
      </Panel>
      <EndpointPanel title="Embedded ECC module" path="/api/ecc/module" />
      <EndpointPanel
        title="Vendored ECC source inventory"
        path="/api/ecc/library"
        subtitle="Vendored source inventory is not execution status."
      />
    </div>
  );
}
function WorkbookOperations({ auditId }: { auditId?: string }) {
  const status = useResource(
    auditId
      ? scoped("/api/admin/excel/status", auditId)
      : "/api/admin/excel/status"
  );
  const samples = useResource("/api/admin/excel/samples");
  const compare = useResource(
    auditId ? scoped("/api/admin/excel/compare", auditId) : null
  );
  const pending = useResource(
    auditId ? scoped("/api/approvals/pending", auditId) : null
  );
  const action = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const templates = rows(samples.data, "samples", "templates");
  return (
    <Panel
      title="Workbook input adapter"
      subtitle="Workbooks are input sources, not the authoritative system of record. Synthetic templates, if returned, are explicitly sample files."
    >
      <ResourceState resource={status} />
      {status.data && (
        <Json
          value={status.data}
          title="Actual workbook adapter / local-directory status"
          open
        />
      )}
      <ResourceState resource={samples} />
      <div className="assurance-inline">
        {templates.map((sample, index) => {
          const href = String(sample.href ?? sample.downloadUrl ?? "");
          const safe = href.startsWith("/") && !href.startsWith("//");
          return (
            <button
              className="ghost-button"
              key={id(sample) || index}
              disabled={action.busy || !safe}
              onClick={() =>
                action.run(() =>
                  download(href, String(sample.name ?? "workbook.xlsx")).then(
                    () => ({ downloaded: sample, sampleOnly: true })
                  )
                )
              }
            >
              {label(sample)} · sample/template
            </button>
          );
        })}
      </div>
      <div className="assurance-form assurance-query-form">
        <label>
          Actual workbook
          <input
            type="file"
            accept=".xlsx,.xlsm,.xltx,.xls"
            disabled={action.busy || !auditId}
            onChange={e => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <label>
          Actual workbook provenance / source
          <input value={source} onChange={e => setSource(e.target.value)} />
        </label>
        <button
          className="primary-button"
          disabled={action.busy || !auditId || !file || !source.trim()}
          onClick={() =>
            action.run(async () => {
              if (!file) throw new Error("Choose a workbook.");
              const result = await request("/api/admin/excel/upload", {
                auditId,
                filename: file.name,
                source,
                base64: await fileBase64(file),
              });
              status.refresh();
              compare.refresh();
              pending.refresh();
              setFile(null);
              return result;
            })
          }
        >
          <FileUp size={13} />
          Import actual workbook revision
        </button>
      </div>
      {!auditId && (
        <Empty>
          Select an audit before workbook intake, comparison or approval.
        </Empty>
      )}
      <ErrorNotice error={action.error} />
      {action.result && (
        <Json
          value={action.result}
          title="Actual workbook revision hash, changed rows and approval status"
          open
        />
      )}
      <ResourceState resource={compare} />
      {compare.data && (
        <Json value={compare.data} title="Actual revision comparison" />
      )}
      <ResourceState resource={pending} />
      {pending.data && (
        <>
          <RecordList
            data={rows(pending.data, "items", "approvals")}
            onInspect={setSelected}
            empty="No pending workbook imports."
          />
          <Json value={pending.data} title="Exact workbook approval queue" />
        </>
      )}
      {selected && auditId && (
        <div>
          <Json value={selected} open />
          <JsonOperation
            title="Approve inspected actual workbook revision"
            path={`/api/approvals/workbooks/${encodeURIComponent(String(selected.workbookId ?? selected.id ?? ""))}`}
            auditId={auditId}
            initial={{
              note: "",
              expectedRevision:
                selected.recordRevision ??
                (selected.snapshot as Row | undefined)?.revision ??
                selected.revision,
              sourceSha256:
                selected.sha256 ??
                (selected.snapshot as Row | undefined)?.sha256,
            }}
            description="Server requires administrator authority, a matching audit scope, and the inspected source hash/revision. Approval is not evidence of automatic graph promotion."
            onDone={pending.refresh}
          />
        </div>
      )}
    </Panel>
  );
}
function ConnectorStatus() {
  const resource = useResource("/api/connectors");
  const connectors = rows(resource.data?.connectors);
  const action = useAction();
  return (
    <Panel title="Source connectors" subtitle="Only a connector that is actually connected can supply operational data. A configure-later adapter is shown as pending, not simulated.">
      <ResourceState resource={resource} />
      <div className="assurance-record-list">
        {connectors.map(connector => (
          <div className="assurance-record-row" key={text(connector.id)}>
            <span><strong>{text(connector.label)}</strong><small>{text(connector.id)} · {connector.requiredForAudit ? "required for audit" : "optional client adapter"} · {text(resource.data?.note)}</small></span>
            <div className="assurance-inline">
              <Badge>{text(connector.status).replaceAll("_", " ")}</Badge>
              <button
                className="ghost-button"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    const result = await request(
                      `/api/connectors/${encodeURIComponent(String(connector.id))}/check`,
                      {}
                    );
                    resource.refresh();
                    return result;
                  })
                }
              >
                Check health
              </button>
            </div>
          </div>
        ))}
        {!connectors.length && !resource.loading && <Empty>No connector registry entry was returned.</Empty>}
      </div>
      <ErrorNotice error={action.error} />
      {action.result && (
        <p className="audit-workbook-note">{text(action.result.detail)}</p>
      )}
    </Panel>
  );
}
function WeeklySync({ auditId }: { auditId?: string }) {
  const action = useAction();
  return (
    <Panel
      title="Weekly source synchronization"
      subtitle="Run the existing synchronization once now. This does not create or claim an unattended schedule."
    >
      <button
        className="primary-button"
        disabled={action.busy || !auditId}
        onClick={() =>
          action.run(() => request("/api/sync/weekly", { auditId }))
        }
      >
        <RefreshCw size={13} />
        {action.busy
          ? "Checking actual sources…"
          : "Run existing weekly sync now"}
      </button>
      {!auditId && <Empty>Select an audit before synchronization.</Empty>}
      <ErrorNotice error={action.error} />
      {action.result && (
        <Json
          value={action.result}
          title="Complete synchronization result: changed / unchanged / unconfigured / failed"
          open
        />
      )}
    </Panel>
  );
}
export function Admin({
  principal,
  auditId,
  onOpenHitl,
}: {
  principal: Principal;
  auditId?: string;
  onOpenHitl?: () => void;
}) {
  if (!principal.isAdmin)
    return (
      <>
        <Identity principal={principal} />
        <Empty>
          Administrator permission is required. A persona lens cannot grant it.
        </Empty>
      </>
    );
  return (
    <div className="view-stack">
      <Identity principal={principal} />
      <ServiceHealthBoard auditId={auditId} />
      <AccessSetup principal={principal} />
      <Configuration isAdmin />
      <PlatformDecisions />
      <RuleSetUpdates />
      <OntologyUpdate auditId={auditId} />
      <EngineeringSettings />
      <EndpointPanel
        title="Nuclear integration readiness"
        path={
          auditId
            ? scoped("/api/nuclear/status", auditId)
            : "/api/nuclear/status"
        }
      />
      <EndpointPanel
        title="Existing LLM service status"
        path="/api/ai/status"
        subtitle="Existing LLM retained. No Ollama dispatch or alternate provider is introduced."
      />
      <ConnectorStatus />
      <WeeklySync auditId={auditId} />
      <AdapterOperations auditId={auditId} isAdmin />
      <AuditWorkbookPanel auditId={auditId} onOpenHitl={onOpenHitl} />
    </div>
  );
}

/**
 * Muse access. Three independent states, all off by default:
 * admin's own connector, app-wide sharing, and a person's own connector.
 */
export function MuseAccess({ isAdmin }: { isAdmin: boolean }) {
  const [state, setState] = useState<any>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");

  const load = async () => {
    try {
      const response = await fetch("/api/settings/muse", { credentials: "include" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
      setState(body);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Muse settings unavailable");
    }
  };
  useEffect(() => { void load(); }, []);

  const send = async (path: string, method: string, body?: unknown) => {
    setBusy(true); setNote("");
    try {
      const response = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      setNote("Saved. Nothing is shared until you turn it on.");
      setToken("");
      await load();
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "Save failed");
    } finally { setBusy(false); }
  };

  const settings = state?.settings;
  const effective = state?.effective;
  return (
    <Panel title="Muse access" subtitle="Off by default. Your connector is never used for another person unless you enable app-wide sharing.">
      {error && <Empty>{error}</Empty>}
      {settings && (
        <div className="assurance-form">
          <label>
            <input type="checkbox" disabled={!isAdmin || busy} checked={Boolean(settings.adminSharedEnabled)} onChange={e => void send("/api/settings/muse", "PUT", { adminSharedEnabled: e.target.checked })} />
            {" "}Use my Muse connector for my own sessions
          </label>
          <label>
            <input type="checkbox" disabled={!isAdmin || busy} checked={Boolean(settings.appWideEnabled)} onChange={e => void send("/api/settings/muse", "PUT", { appWideEnabled: e.target.checked })} />
            {" "}Let everyone use my connector app-wide
          </label>
          <p className="assurance-hint">
            Effective for you: <strong>{effective?.source ?? "none"}</strong> — {effective?.reason}
            {state?.adminConnectorConfigured === false && " The built-in grounded agent is active; a personal Muse connector is optional."}
            {state?.encryptionConfigured === false && " Personal connector storage is unavailable in this deployment; the built-in grounded agent remains active."}
          </p>
          <label>
            Your own connector label
            <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Optional label" />
          </label>
          <label>
            Base URL
            <input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://studio.example.com/api/v1" />
          </label>
          <label>
            Bearer token
            <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="Stored encrypted; never returned" />
          </label>
          <div className="assurance-actions">
            <button className="primary-button" disabled={busy || !baseUrl || !token} onClick={() => void send("/api/me/muse", "PUT", { label, baseUrl, token })}>Connect my Muse</button>
            <button className="ghost-button" disabled={busy || !state?.you?.configured} onClick={() => void send("/api/me/muse", "DELETE")}>Remove mine</button>
          </div>
          <p className="assurance-hint">
            Yours: {state?.you?.configured ? `${state.you.label} · ending ${state.you.last4}` : "optional — built-in grounded agent in use"}
          </p>
          {note && <p className="assurance-hint">{note}</p>}
        </div>
      )}
    </Panel>
  );
}
