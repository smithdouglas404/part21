import fs from "node:fs";
import path from "node:path";
import { getStoreDatabase } from "./domain-store";

/**
 * External connector registry.
 *
 * Connector definitions are external configuration, loaded once into MySQL and read from the
 * database thereafter. The application never invents supplier, ERP, document-control or HR
 * state: an unconfigured adapter stays `configure_later`, and a configured adapter is only
 * `connected` after its own health endpoint answers.
 */
export type ConnectorKind = "local-directory" | "rest" | "sap" | "salesforce" | "document-control" | "configuration-management" | "hr";
export type ConnectorRecord = {
  id: string;
  label: string;
  kind: ConnectorKind;
  status: string;
  endpoint: string | null;
  healthPath: string;
  authMode: "none" | "bearer" | "basic";
  credentialEnv: string | null;
  config: Record<string, unknown>;
  lastCheckedAt: string | null;
  lastError: string | null;
  requiredForAudit: boolean;
};

let ready = false;
async function db() { return getStoreDatabase(); }
function configPath() { return process.env.PART21_CONNECTOR_CONFIG || path.resolve(process.cwd(), "config", "connectors.json"); }
function readDefinitions(): Array<Partial<ConnectorRecord> & { id: string; label: string; kind: ConnectorKind }> {
  const file = configPath();
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(parsed?.connectors)) throw new Error("Connector configuration must contain a connectors array.");
  return parsed.connectors;
}
function iso(value: unknown) { return value instanceof Date ? value.toISOString() : value ? new Date(String(value)).toISOString() : null; }
function parse(value: unknown) { return typeof value === "string" ? JSON.parse(value) : value ?? {}; }
function map(row: any): ConnectorRecord {
  return {
    id: String(row.connector_id), label: String(row.label), kind: String(row.kind) as ConnectorKind,
    status: String(row.status), endpoint: row.endpoint ?? null, healthPath: String(row.health_path ?? "/health"),
    authMode: String(row.auth_mode ?? "none") as ConnectorRecord["authMode"], credentialEnv: row.credential_env ?? null,
    config: parse(row.config) as Record<string, unknown>, lastCheckedAt: iso(row.last_checked_at), lastError: row.last_error ?? null,
    requiredForAudit: row.required_for_audit === 1 || row.required_for_audit === true,
  };
}

export async function ensureConnectorRegistry() {
  if (ready) return;
  const database = await db();
  await database.query(`CREATE TABLE IF NOT EXISTS part21_connectors (
    connector_id VARCHAR(80) PRIMARY KEY,
    label VARCHAR(180) NOT NULL,
    kind VARCHAR(60) NOT NULL,
    status VARCHAR(40) NOT NULL,
    endpoint VARCHAR(500) NULL,
    health_path VARCHAR(180) NOT NULL DEFAULT '/health',
    auth_mode VARCHAR(20) NOT NULL DEFAULT 'none',
    credential_env VARCHAR(120) NULL,
    config JSON NOT NULL,
    last_checked_at DATETIME(3) NULL,
    last_error TEXT NULL,
    required_for_audit TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    INDEX idx_connector_status (status)
  ) ENGINE=InnoDB`);
  const [countRows] = await database.query("SELECT COUNT(*) AS count FROM part21_connectors");
  if (Number((countRows as any[])[0]?.count ?? 0) === 0) {
    const definitions = readDefinitions();
    const now = new Date().toISOString();
    for (const definition of definitions) {
      await database.query(
        "INSERT INTO part21_connectors (connector_id,label,kind,status,endpoint,health_path,auth_mode,credential_env,config,required_for_audit,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        [definition.id, definition.label, definition.kind, definition.status ?? (definition.endpoint ? "configured_unverified" : "configure_later"),
          definition.endpoint ?? null, definition.healthPath ?? "/health", definition.authMode ?? "none", definition.credentialEnv ?? null,
          JSON.stringify(definition.config ?? {}), definition.requiredForAudit ? 1 : 0, now, now],
      );
    }
  }
  ready = true;
}

export async function listConnectors(): Promise<ConnectorRecord[]> {
  await ensureConnectorRegistry();
  const [rows] = await (await db()).query("SELECT * FROM part21_connectors ORDER BY required_for_audit DESC, label");
  return (rows as any[]).map(map);
}

export async function connectorStatus() {
  const connectors = await listConnectors();
  return {
    source: "mysql-database",
    connectors,
    connectedCount: connectors.filter(connector => connector.status === "connected").length,
    pendingCount: connectors.filter(connector => connector.status !== "connected" && connector.requiredForAudit).length,
    optionalPendingCount: connectors.filter(connector => connector.status !== "connected" && !connector.requiredForAudit).length,
    note: "An adapter marked configure_later has no endpoint or credentials. A configured adapter is only connected after its own health endpoint answers; the application does not infer external state.",
  };
}

function credentialFor(connector: ConnectorRecord) {
  if (!connector.credentialEnv) return "";
  return String(process.env[connector.credentialEnv] ?? "").trim();
}

export async function checkConnector(connectorId: string) {
  await ensureConnectorRegistry();
  const database = await db();
  const [rows] = await database.query("SELECT * FROM part21_connectors WHERE connector_id=?", [connectorId]);
  const connector = (rows as any[])[0] ? map((rows as any[])[0]) : null;
  if (!connector) throw new Error("Connector not found.");
  if (connector.kind === "local-directory") {
    await database.query("UPDATE part21_connectors SET status='connected',last_checked_at=?,last_error=NULL,updated_at=? WHERE connector_id=?",
      [new Date().toISOString(), new Date().toISOString(), connectorId]);
    return { ok: true, connector: { ...connector, status: "connected" }, detail: "The local XLSX parser and MCP transport are available in-process." };
  }
  if (!connector.endpoint) {
    await database.query("UPDATE part21_connectors SET status='configure_later',last_checked_at=?,last_error=?,updated_at=? WHERE connector_id=?",
      [new Date().toISOString(), "No endpoint is configured. Provide the client endpoint and credential reference.", new Date().toISOString(), connectorId]);
    return { ok: false, connector: { ...connector, status: "configure_later" }, detail: "No endpoint is configured; the adapter remains configure_later." };
  }
  const credential = credentialFor(connector);
  if (connector.authMode !== "none" && !credential) {
    await database.query("UPDATE part21_connectors SET status='credential_missing',last_checked_at=?,last_error=?,updated_at=? WHERE connector_id=?",
      [new Date().toISOString(), `Credential environment variable ${connector.credentialEnv ?? "(not named)"} is empty.`, new Date().toISOString(), connectorId]);
    return { ok: false, connector: { ...connector, status: "credential_missing" }, detail: `Credential ${connector.credentialEnv ?? ""} is not present.` };
  }
  const url = `${connector.endpoint.replace(/\/$/, "")}${connector.healthPath.startsWith("/") ? connector.healthPath : `/${connector.healthPath}`}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (connector.authMode === "bearer") headers.Authorization = `Bearer ${credential}`;
  if (connector.authMode === "basic") headers.Authorization = `Basic ${Buffer.from(credential).toString("base64")}`;
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timer);
    const body = await response.text();
    const ok = response.ok;
    const status = ok ? "connected" : "unhealthy";
    await database.query("UPDATE part21_connectors SET status=?,last_checked_at=?,last_error=?,updated_at=? WHERE connector_id=?",
      [status, new Date().toISOString(), ok ? null : `HTTP ${response.status}: ${body.slice(0, 300)}`, new Date().toISOString(), connectorId]);
    return { ok, connector: { ...connector, status }, detail: ok ? `Health endpoint answered HTTP ${response.status}.` : `Health endpoint answered HTTP ${response.status}.`, latencyMs: Date.now() - started };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await database.query("UPDATE part21_connectors SET status='unreachable',last_checked_at=?,last_error=?,updated_at=? WHERE connector_id=?",
      [new Date().toISOString(), message.slice(0, 1000), new Date().toISOString(), connectorId]);
    return { ok: false, connector: { ...connector, status: "unreachable" }, detail: message, latencyMs: Date.now() - started };
  }
}

export async function connectorHealth() {
  await ensureConnectorRegistry();
  const connectors = await listConnectors();
  const required = connectors.filter(connector => connector.requiredForAudit);
  return {
    total: connectors.length,
    connected: connectors.filter(connector => connector.status === "connected").length,
    required: required.length,
    requiredReady: required.every(connector => connector.status === "connected"),
    connectors: connectors.map(connector => ({ id: connector.id, label: connector.label, status: connector.status, requiredForAudit: connector.requiredForAudit })),
  };
}
