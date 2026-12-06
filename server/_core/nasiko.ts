// Nasiko integration.
//
// Every model call in Part 21 goes through Nasiko the way Nasiko expects an
// agent's work to arrive:
//   1. Part 21 sends the request to Nasiko's orchestrator *as the signed-in
//      person* (each person has their own Nasiko account), naming the Part 21
//      agent. Nasiko records a flow for that person.
//   2. Nasiko dispatches the request to Part 21's A2A endpoint (/a2a) with the
//      flow's W3C `traceparent`.
//   3. Part 21's agent calls Nasiko's LLM router with that `traceparent`, so the
//      call runs on that person's own provider key and is billed to them.
// When a person has no key of their own and the administrator has switched on
// the company key, step 1 is sent as the company service account instead.
// Part 21 also writes each call to its own ledger for chargeback.
//
// Service settings (Railway references to the nasiko service, never provider keys):
//   NASIKO_URL, NASIKO_AGENT_JWT_SECRET, NASIKO_ADMIN_USERNAME, NASIKO_ADMIN_PASSWORD,
//   NASIKO_A2A_CREDENTIAL (what Nasiko must present on /a2a), PART21_PUBLIC_URL.
import crypto from "node:crypto";
import type { Express } from "express";
import { SignJWT } from "jose";
import { getAiAccount, getCompanyFallback, getSetting, markAgentGranted, recordUsage, saveAiAccount, setSetting } from "../ai-accounts";
import { createConnectToken } from "../connect-api";
import { publicBaseUrl } from "./public-url";

const baseUrl = () => (process.env.NASIKO_URL ?? "").replace(/\/$/, "");
const publicUrl = () => publicBaseUrl() ?? "";
const a2aCredential = () => process.env.NASIKO_A2A_CREDENTIAL ?? "";

export function nasikoConfigured() {
  return Boolean(baseUrl() && process.env.NASIKO_AGENT_JWT_SECRET && process.env.NASIKO_ADMIN_USERNAME && process.env.NASIKO_ADMIN_PASSWORD && a2aCredential() && publicUrl());
}

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });

async function readJson(response: Response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return { raw: text.slice(0, 500) }; }
}

// ── Nasiko sessions ─────────────────────────────────────────────────────────
type Session = { token: string; userId: string; expiresAt: number };
const sessions = new Map<string, Session>();

async function login(cacheKey: string, body: Record<string, string>): Promise<Session> {
  const cached = sessions.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached;
  const response = await fetch(`${baseUrl()}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await readJson(response);
  if (!response.ok || !data?.token) throw httpError(`Nasiko sign-in failed (${response.status}).`, 502);
  const session = { token: String(data.token), userId: String(data.user_id), expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000 };
  sessions.set(cacheKey, session);
  return session;
}

const serviceSession = () => login("__service__", { username: process.env.NASIKO_ADMIN_USERNAME!, password: process.env.NASIKO_ADMIN_PASSWORD! });

async function api(session: Session, path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${baseUrl()}${path}`, {
    method: init.method ?? "GET",
    headers: { "content-type": "application/json", authorization: `Bearer ${session.token}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = await readJson(response);
  if (!response.ok) {
    const message = typeof body?.message === "string" ? body.message : typeof body?.error === "string" ? body.error : typeof body?.detail === "string" ? body.detail : `Nasiko request failed (${response.status})`;
    throw httpError(message, response.status >= 500 ? 502 : response.status === 409 ? 409 : 400);
  }
  return body;
}

// ── the Part 21 agent's identity in Nasiko ──────────────────────────────────
type Identity = { agentId: string; ownerId: string };
let identity: Identity | null = null;
let pendingIdentity: Promise<Identity> | null = null;

async function register(): Promise<Identity> {
  const session = await serviceSession();
  const added = await api(session, "/api/agents/external", { method: "POST", body: { url: `${publicUrl()}/.well-known/agent-card.json` } });
  const agentId = String(added?.data?.agent_id ?? "");
  if (!agentId) throw new Error("Nasiko did not return an agent id.");
  // Nasiko presents this credential on every call it makes to /a2a.
  await api(session, `/api/agents/${agentId}/credential`, { method: "PUT", body: { value: a2aCredential() } });
  console.log(`[Nasiko] Part 21 agent ${agentId} registered (${added?.data?.created ? "new" : "existing"}), status ${added?.data?.status}`);
  if (!added?.data?.created) {
    // Nasiko never re-reads a card on its own; sync makes it pick up new skills and descriptions.
    try {
      const synced = await api(session, `/api/agents/${agentId}/sync`, { method: "POST", body: {} });
      const skills = synced?.data?.skills ?? synced?.data?.agent?.skills ?? synced?.data?.card?.skills;
      console.log(`[Nasiko] Part 21 agent card re-read by Nasiko${Array.isArray(skills) ? `: ${skills.length} skills (${skills.map((k: any) => k.id ?? k.name).join(", ")})` : ""}`);
    } catch (error) {
      console.warn(`[Nasiko] agent card sync failed: ${(error as Error).message}`);
    }
  }
  return { agentId, ownerId: session.userId };
}

async function ensureIdentity(): Promise<Identity> {
  if (identity) return identity;
  if (!pendingIdentity) {
    pendingIdentity = register().then(value => (identity = value)).finally(() => { pendingIdentity = null; });
  }
  return pendingIdentity;
}

// ── Part 21's MCP server in Nasiko's MCP gateway ────────────────────────────
// Read-only by design: the gateway's credential is a look-only Part 21 connect
// token, read tools are allowed, and tools that change records are blocked.
const MCP_CONNECTOR_NAME = "part21-assurance-os";
const MCP_TOOL_RULES: { pattern: string; stance: "allow" | "ask" | "block" }[] = [
  { pattern: "*", stance: "ask" },
  ...["get_*", "search_entities", "traverse_regulatory_tree", "trace_product_genealogy", "temporal_findings_query", "compare_temporal_versions", "detect_control_gaps", "check_audit_readiness", "evaluate_supplier_risk", "assess_remediation_impact", "recommend_*", "policy_evaluate", "policy_coverage", "policy_graph", "ontology_resolve", "excel_list_workbooks", "excel_read_range", "excel_describe_workbook", "excel_compare_revision", "field_kanban_list", "part21_*", "check_rule_updates"].map(pattern => ({ pattern, stance: "allow" as const })),
  ...["create_finding", "field_kanban_create", "field_kanban_move", "field_kanban_attach", "policy_compile", "excel_import_*", "excel_approve_import", "run_weekly_source_sync", "agent_intake"].map(pattern => ({ pattern, stance: "block" as const })),
];

type CatalogStatus = { at: string; listed: number; ours: number; missing: string[]; caughtUp: boolean; action: string; connectorId: string };
let lastCatalogStatus: CatalogStatus | null = null;
export function nasikoCatalogStatus() { return lastCatalogStatus; }

async function findPart21Connector(session: any) {
  const listed = await api(session, "/api/mcp/connectors");
  const data = listed?.data;
  const connectors: any[] = Array.isArray(data) ? data : (Object.values(data ?? {}).flatMap(v => (Array.isArray(v) ? v : [])) as any[]);
  return connectors.find(c => c?.name === MCP_CONNECTOR_NAME || c?.slug === MCP_CONNECTOR_NAME);
}

// ── AI Exchange (the skills hub) in Nasiko's MCP gateway ──────────────────
// AI Exchange issues a service key sealed to this server's public key (POST /api/admin/service-keys);
// it arrives as AI_EXCHANGE_SEALED_KEY, so the plain key is never seen by a person or an agent.
// The four AI Exchange tools are read-only, so all of them are allowed.
const AIX_CONNECTOR_NAME = "ai-exchange";
const aiExchangeUrl = () => (process.env.AI_EXCHANGE_MCP_URL ?? "").replace(/\/$/, "");
let integrationKey: { privateKey: crypto.KeyObject; publicDer: string } | null = null;
export async function integrationPublicKey() {
  if (integrationKey) return integrationKey.publicDer;
  let stored = await getSetting<{ privatePem: string; publicDer: string }>("integration.keypair");
  if (!stored) {
    const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 3072, publicExponent: 0x10001 });
    stored = { privatePem: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(), publicDer: pair.publicKey.export({ type: "spki", format: "der" }).toString("base64") };
    await setSetting("integration.keypair", stored, "system:integrations");
  }
  integrationKey = { privateKey: crypto.createPrivateKey(stored.privatePem), publicDer: stored.publicDer };
  return integrationKey.publicDer;
}
async function aiExchangeKey(): Promise<string | null> {
  const sealed = process.env.AI_EXCHANGE_SEALED_KEY;
  if (!sealed) return null;
  await integrationPublicKey();
  try { return crypto.privateDecrypt({ key: integrationKey!.privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(sealed.trim(), "base64url")).toString("utf8"); }
  catch (error: any) { console.warn("[Nasiko] AI_EXCHANGE_SEALED_KEY doesn't open with this server's key:", error.message); return null; }
}
async function findConnector(session: any, name: string) {
  const listed = await api(session, "/api/mcp/connectors");
  const data = listed?.data;
  const connectors: any[] = Array.isArray(data) ? data : (Object.values(data ?? {}).flatMap(v => (Array.isArray(v) ? v : [])) as any[]);
  return connectors.find(c => c?.name === name || c?.slug === name);
}
let aiExchangeStatus: { at: string; connected: boolean; connectorId?: string; tools?: number; note: string } | null = null;
export function nasikoAiExchangeStatus() { return aiExchangeStatus; }
/** Creates (or reuses) the AI Exchange connector and enables it for the agent. Returns its id, or null when not set up. */
async function wireAiExchange(session: any, agentId: string): Promise<string | null> {
  if (!aiExchangeUrl()) { aiExchangeStatus = { at: new Date().toISOString(), connected: false, note: "AI_EXCHANGE_MCP_URL isn't set." }; return null; }
  const key = await aiExchangeKey();
  let connector = await findConnector(session, AIX_CONNECTOR_NAME);
  const wantAuth = key ? "bearer" : "none";
  if (connector && connector.auth_type && connector.auth_type !== wantAuth) {
    // The key arrived (or went) after the connector was made: recreate it with the right sign-in.
    await api(session, `/api/mcp/connectors/${String(connector.connector_id ?? connector.id)}`, { method: "DELETE" });
    connector = null;
  }
  if (!connector) {
    const created = await api(session, "/api/mcp/connectors", { method: "POST", body: { name: AIX_CONNECTOR_NAME, display_name: "AI Exchange", description: "The skills hub: search approved skills, agents, MCP servers and reference documents, and fetch their files.", url: aiExchangeUrl(), transport: "streamable_http", auth_type: wantAuth } });
    connector = created?.data?.connector ?? created?.data;
  }
  const connectorId = String(connector?.connector_id ?? connector?.id ?? "");
  if (!connectorId) throw new Error("Nasiko did not return the AI Exchange connector id.");
  if (key) {
    const fingerprint = crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
    const saved = await getSetting<{ fingerprint: string }>(`nasiko.aix_credential.${connectorId}`);
    if (saved?.fingerprint !== fingerprint) {
      await api(session, `/api/mcp/connectors/${connectorId}/credential`, { method: "POST", body: { value: key } });
      await setSetting(`nasiko.aix_credential.${connectorId}`, { fingerprint }, "system:nasiko");
    }
  }
  await api(session, `/api/mcp/agents/${agentId}/connectors/${connectorId}`, { method: "PUT", body: { enabled: true } });
  return connectorId;
}

/** Creates (or reuses) the Part 21 connector, gives it a read-only credential, enables it for the agent with the tool rules. */
async function wireConnector(session: any, agentId: string, connector: any) {
  if (!connector) {
    const created = await api(session, "/api/mcp/connectors", { method: "POST", body: { name: MCP_CONNECTOR_NAME, display_name: "Part 21 Assurance OS", description: "Part 21 records, findings, evidence, regulatory sources, genealogy, policy and Part 21 knowledge tools (read-only through Nasiko).", url: `${publicUrl()}/mcp`, transport: "streamable_http", auth_type: "bearer" } });
    connector = created?.data?.connector ?? created?.data;
  }
  const connectorId = String(connector?.connector_id ?? connector?.id ?? "");
  if (!connectorId) throw new Error("Nasiko did not return the MCP connector id.");
  const credentialKey = `nasiko.mcp_credential.${connectorId}`;
  if (!(await getSetting<unknown>(credentialKey))) {
    const token = await createConnectToken({ label: "Nasiko MCP gateway (read-only)", actor: "Nasiko MCP gateway", role: "auditor", access: "look_only" });
    await api(session, `/api/mcp/connectors/${connectorId}/credential`, { method: "POST", body: { value: token.token } });
    await setSetting(credentialKey, { tokenId: token.tokenId }, "system:nasiko");
  }
  await api(session, `/api/mcp/agents/${agentId}/connectors/${connectorId}`, { method: "PUT", body: { enabled: true } });
  let aixId: string | null = null;
  try { aixId = await wireAiExchange(session, agentId); }
  catch (error: any) { aiExchangeStatus = { at: new Date().toISOString(), connected: false, note: error.message }; console.warn("[Nasiko] AI Exchange connector:", error.message); }
  const rules = MCP_TOOL_RULES.map(rule => ({ connector_id: connectorId, tool_pattern: rule.pattern, stance: rule.stance }));
  if (aixId) rules.push({ connector_id: aixId, tool_pattern: "*", stance: "allow" });
  await api(session, `/api/mcp/agents/${agentId}/tools`, { method: "PUT", body: { rules } });
  if (aixId) {
    const listed = await api(session, `/api/mcp/agents/${agentId}/connectors/${aixId}/tools`).catch(() => null);
    const tools = listed?.data?.tools?.length ?? 0;
    aiExchangeStatus = { at: new Date().toISOString(), connected: true, connectorId: aixId, tools, note: process.env.AI_EXCHANGE_SEALED_KEY ? "Connected with a service key: every approved item, premium included." : "Connected without a key: free items only." };
    console.log(`[Nasiko] AI Exchange connector ${aixId}: ${tools} tools listed`);
  }
  return connectorId;
}

async function compareCatalog(session: any, agentId: string, connectorId: string) {
  const listed = await api(session, `/api/mcp/agents/${agentId}/connectors/${connectorId}/tools`);
  const tools: any[] = listed?.data?.tools ?? [];
  const { getMcpManifest } = await import("../mcp");
  const ours: string[] = (await getMcpManifest()).tools.map((t: any) => t.name);
  return { listed: tools.length, ours: ours.length, missing: ours.filter(n => !tools.some(t => t.name === n)) };
}

/**
 * Makes Nasiko's tool catalog match the Part 21 MCP server. Nasiko fills a connector's catalog
 * when it is first enabled and afterwards only on a tools/list_changed notice, and has no
 * refresh call. When tools are missing, the Part 21 connector (used by this app alone) is
 * recreated, which gives it a fresh catalog, then we wait until every tool is listed.
 */
export async function refreshNasikoToolCatalog(reason = "startup", force = false): Promise<CatalogStatus> {
  const { agentId } = await ensureIdentity();
  const session = await serviceSession();
  let connector = await findPart21Connector(session);
  let connectorId = await wireConnector(session, agentId, connector);
  let state = await compareCatalog(session, agentId, connectorId);
  let action = "checked";
  if (state.missing.length || force) {
    console.log(`[Nasiko] catalog behind (${state.listed} of ${state.ours}; missing ${state.missing.join(", ") || "none"}); recreating the Part 21 connector to refresh it (${reason})`);
    const old = (await getSetting<any>(`nasiko.mcp_credential.${connectorId}`)) ?? null;
    await api(session, `/api/mcp/connectors/${connectorId}`, { method: "DELETE" });
    if (old?.tokenId) {
      const { revokeConnectToken } = await import("../connect-api");
      await revokeConnectToken(old.tokenId, "system:nasiko").catch(() => undefined);
    }
    connectorId = await wireConnector(session, agentId, null);
    action = "recreated";
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      state = await compareCatalog(session, agentId, connectorId).catch(() => state);
      if (!state.missing.length) break;
    }
  }
  lastCatalogStatus = { at: new Date().toISOString(), ...state, caughtUp: state.missing.length === 0, action, connectorId };
  await setSetting("nasiko.catalog.status", lastCatalogStatus, "system:nasiko").catch(() => undefined);
  console.log(state.missing.length
    ? `[Nasiko] tool catalog NOT caught up: ${state.listed} of ${state.ours} listed; still missing ${state.missing.join(", ")} (connector ${connectorId})`
    : `[Nasiko] tool catalog caught up: ${state.listed} of ${state.ours} tools listed (connector ${connectorId}, ${action})`);
  return lastCatalogStatus;
}

async function ensureMcpConnector(_agentId: string) {
  await refreshNasikoToolCatalog("startup");
}

/** Asks Nasiko to re-read the Part 21 agent card (after skills change). */
export async function resyncNasikoAgentCard(reason: string) {
  if (!nasikoConfigured()) return { ok: false, reason: "Nasiko isn't configured." };
  const { agentId } = await ensureIdentity();
  const session = await serviceSession();
  const synced = await api(session, `/api/agents/${agentId}/sync`, { method: "POST", body: {} });
  const skills = synced?.data?.skills ?? synced?.data?.agent?.skills ?? synced?.data?.card?.skills;
  console.log(`[Nasiko] agent card re-read (${reason})${Array.isArray(skills) ? `: ${skills.length} skills` : ""}`);
  return { ok: true, skills: Array.isArray(skills) ? skills.length : null };
}

function connectInBackground(attempt = 1) {
  if (!nasikoConfigured()) {
    console.warn("[Nasiko] not configured; AI features stay off until the Nasiko service settings are present");
    return;
  }
  setTimeout(() => {
    ensureIdentity().then(({ agentId }) => ensureMcpConnector(agentId)).catch(error => {
      console.warn(`[Nasiko] connect attempt ${attempt} failed: ${error instanceof Error ? error.message : error}`);
      if (attempt < 10) connectInBackground(attempt + 1);
    });
  }, Math.min(5_000 * attempt, 60_000));
}

export function nasikoStatus() {
  return { configured: nasikoConfigured(), connected: Boolean(identity), agentId: identity?.agentId ?? null };
}

async function routerToken(): Promise<string> {
  const { agentId, ownerId } = await ensureIdentity();
  return new SignJWT({ agent_id: agentId, owner_id: ownerId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(new TextEncoder().encode(process.env.NASIKO_AGENT_JWT_SECRET!));
}

// ── per-person Nasiko accounts ──────────────────────────────────────────────
export type Person = { principalId: string; actor: string; email: string | null };

const usernameFor = (person: Person) => {
  const base = (person.email ?? person.actor ?? "user").split("@")[0].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "user";
  return `p21-${base}-${crypto.createHash("sha256").update(person.principalId).digest("hex").slice(0, 6)}`;
};

/** The person's own Nasiko account, created (and given access to the Part 21 agent) on first use. */
export async function ensurePersonAccount(person: Person) {
  let account = await getAiAccount(person.principalId);
  if (!account) {
    const service = await serviceSession();
    const email = person.email ?? `${usernameFor(person)}@part21.invalid`;
    const created = await api(service, "/api/users", { method: "POST", body: { username: usernameFor(person), email, display_name: person.actor, role: "member" } });
    const data = created?.data ?? created;
    if (!data?.access_key || !data?.access_secret || !data?.id) throw new Error("Nasiko did not return the new account's credentials.");
    await saveAiAccount({ principalId: person.principalId, email: person.email, nasikoUserId: String(data.id), accessKey: String(data.access_key), accessSecret: String(data.access_secret) });
    account = await getAiAccount(person.principalId);
    if (!account) throw new Error("The AI account could not be saved.");
  }
  if (!account.agentGranted) {
    const { agentId } = await ensureIdentity();
    const service = await serviceSession();
    try {
      await api(service, `/api/agents/${agentId}/grants/users`, { method: "POST", body: { user_id: account.nasikoUserId } });
    } catch (error) {
      if ((error as any)?.status !== 409) throw error;
    }
    await markAgentGranted(person.principalId);
  }
  return account;
}

const personSession = async (person: Person) => {
  const account = await ensurePersonAccount(person);
  return login(`person:${person.principalId}`, { access_key: account.accessKey, access_secret: account.accessSecret });
};

// ── provider keys and model configs ─────────────────────────────────────────
export const SUPPORTED_PROVIDERS = ["anthropic", "openai", "gemini"] as const;
type ConfigRow = { id: string; name: string; provider: string; model: string | null; api_key_secret_name: string | null; is_default: boolean; updated_at?: string };
type Catalog = Record<string, { model: string; inputPer1M: number | null; outputPer1M: number | null }[]>;

const toConfigs = (body: any): ConfigRow[] => (Array.isArray(body?.data) ? body.data : Array.isArray(body?.data?.items) ? body.data.items : []);

let catalogCache: { at: number; models: Catalog } | null = null;
export async function modelCatalog(): Promise<Catalog> {
  if (catalogCache && Date.now() - catalogCache.at < 6 * 3600_000) return catalogCache.models;
  const catalog = await api(await serviceSession(), "/api/llm-router/providers");
  const groups: any[] = Array.isArray(catalog?.data) ? catalog.data : [];
  const models: Catalog = {};
  for (const provider of SUPPORTED_PROVIDERS) {
    const group = groups.find(g => g.provider === provider || (provider === "gemini" && g.provider === "google"));
    models[provider] = (group?.models ?? [])
      .filter((m: any) => typeof m.model === "string")
      .map((m: any) => ({ model: m.model, inputPer1M: m.input_price_per_1m ?? null, outputPer1M: m.output_price_per_1m ?? null }))
      .sort((a: any, b: any) => a.model.localeCompare(b.model));
  }
  catalogCache = { at: Date.now(), models };
  return models;
}

function priceFor(models: Catalog, model: string | null) {
  if (!model) return null;
  for (const [provider, list] of Object.entries(models)) {
    const hit = list.find(m => m.model === model) ?? list.find(m => model.startsWith(m.model) || m.model.startsWith(model));
    if (hit) return { provider, ...hit };
  }
  return null;
}

async function keysFor(session: Session) {
  const configs = toConfigs(await api(session, "/api/llm-configs"));
  return configs.map(row => ({ id: row.id, name: row.name, provider: row.provider, model: row.model, keySaved: Boolean(row.api_key_secret_name), isDefault: row.is_default, updatedAt: row.updated_at ?? null }));
}

async function saveKey(session: Session, prefix: string, input: { provider: string; apiKey: string; model: string; makeDefault: boolean }) {
  const provider = input.provider as (typeof SUPPORTED_PROVIDERS)[number];
  if (!SUPPORTED_PROVIDERS.includes(provider)) throw httpError("Choose Anthropic, OpenAI or Gemini.", 400);
  const apiKey = input.apiKey.trim();
  if (apiKey.length < 20 || /\s/.test(apiKey)) throw httpError("That does not look like a complete API key.", 400);
  const model = input.model.trim();
  if (!model) throw httpError("Choose a model.", 400);
  const name = `${prefix}-${provider}`;
  const secretName = `PART21_${provider.toUpperCase()}_KEY_${Date.now()}`;
  const existing = (await keysFor(session)).find(c => c.name === name);
  let id = existing?.id ?? "";
  if (existing) {
    await api(session, `/api/llm-configs/${existing.id}`, { method: "PATCH", body: { provider, model, api_key_secret_name: secretName, secret_value: apiKey } });
  } else {
    const created = await api(session, "/api/llm-configs", { method: "POST", body: { name, provider, model, api_key_secret_name: secretName, secret_value: apiKey, is_default: input.makeDefault } });
    id = String(created?.data?.id ?? "");
  }
  if (input.makeDefault && id) await api(session, `/api/llm-configs/${id}/default`, { method: "POST" });
}

const hasUsableKey = (configs: { keySaved: boolean; isDefault: boolean }[]) => configs.some(c => c.isDefault && c.keySaved);

export async function myKeys(person: Person) {
  const [configs, models, fallback] = await Promise.all([keysFor(await personSession(person)), modelCatalog(), getCompanyFallback()]);
  const company = fallback ? hasUsableKey(await keysFor(await serviceSession())) : false;
  return { configs, models, companyKeyAvailable: company };
}
export async function saveMyKey(person: Person, input: { provider: string; apiKey: string; model: string; makeDefault: boolean }) {
  await saveKey(await personSession(person), "mine", input);
  return myKeys(person);
}
export async function makeMyDefault(person: Person, id: string) {
  await api(await personSession(person), `/api/llm-configs/${encodeURIComponent(id)}/default`, { method: "POST" });
  return myKeys(person);
}

export async function companyKeys() {
  const [configs, models, fallback] = await Promise.all([keysFor(await serviceSession()), modelCatalog(), getCompanyFallback()]);
  return { configs, models, fallbackEnabled: fallback };
}
export async function saveCompanyKey(input: { provider: string; apiKey: string; model: string; makeDefault: boolean }) {
  await saveKey(await serviceSession(), "company", input);
  return companyKeys();
}
export async function makeCompanyDefault(id: string) {
  await api(await serviceSession(), `/api/llm-configs/${encodeURIComponent(id)}/default`, { method: "POST" });
  return companyKeys();
}

// ── the round trip: orchestrator → /a2a → router ────────────────────────────
type Pending = { payload: Record<string, unknown>; result?: any; error?: string; resolve?: () => void; createdAt: number };
const pending = new Map<string, Pending>();
setInterval(() => {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [id, item] of pending) if (item.createdAt < cutoff) pending.delete(id);
}, 60_000).unref();

export class AiUnavailableError extends Error {
  status = 409;
  constructor(message: string) { super(message); this.name = "AiUnavailableError"; }
}

/** Runs one chat-completions request through Nasiko on behalf of `person`. */
export async function completeViaNasiko(payload: Record<string, unknown>, person: Person | null, feature: string): Promise<any> {
  if (!nasikoConfigured()) throw new AiUnavailableError("AI is not connected on this server.");
  const { agentId } = await ensureIdentity();

  // Whose account starts the flow decides whose key pays.
  let session: Session;
  let paidBy: "personal" | "company";
  const personal = person ? await personSession(person) : null;
  if (personal && hasUsableKey(await keysFor(personal))) {
    session = personal; paidBy = "personal";
  } else if ((await getCompanyFallback()) && hasUsableKey(await keysFor(await serviceSession()))) {
    session = await serviceSession(); paidBy = "company";
  } else {
    throw new AiUnavailableError("Add your AI key under My AI keys to use AI features.");
  }

  const requestId = crypto.randomUUID();
  const item: Pending = { payload, createdAt: Date.now() };
  const settled = new Promise<void>(resolve => { item.resolve = resolve; });
  pending.set(requestId, item);

  const principalId = person?.principalId ?? "system";
  try {
    const response = await fetch(`${baseUrl()}/api/orchestrator/a2a`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${session.token}`, accept: "text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: requestId,
        method: "message/send",
        params: {
          message: { messageId: crypto.randomUUID(), role: "ROLE_USER", contextId: crypto.randomUUID(), parts: [{ text: `part21-llm-request ${requestId}` }] },
          metadata: { agent_id: agentId },
        },
      }),
    });
    const transcript = await response.text();
    if (!response.ok) throw httpError(`Nasiko refused the request (${response.status}): ${transcript.slice(0, 300)}`, 502);
    await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 2_000))]);
    if (item.error) throw httpError(item.error, 502);
    if (!item.result) throw httpError(`Nasiko did not deliver the request to the Part 21 agent: ${transcript.slice(0, 300)}`, 502);

    const result = item.result;
    const models = await modelCatalog().catch(() => ({}) as Catalog);
    const price = priceFor(models, result?.model ?? null);
    const promptTokens = Number(result?.usage?.prompt_tokens ?? result?.usage?.input_tokens ?? 0);
    const completionTokens = Number(result?.usage?.completion_tokens ?? result?.usage?.output_tokens ?? 0);
    const cost = price && price.inputPer1M != null && price.outputPer1M != null ? (promptTokens * price.inputPer1M + completionTokens * price.outputPer1M) / 1_000_000 : null;
    await recordUsage({ principalId, actor: person?.actor ?? "system", email: person?.email ?? null, feature, provider: price?.provider ?? null, model: result?.model ?? null, promptTokens, completionTokens, costUsd: cost, paidBy, succeeded: true });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordUsage({ principalId, actor: person?.actor ?? "system", email: person?.email ?? null, feature, provider: null, model: null, promptTokens: 0, completionTokens: 0, costUsd: null, paidBy, succeeded: false, error: message });
    throw error;
  } finally {
    pending.delete(requestId);
  }
}

// ── A2A endpoint Nasiko calls, and the agent card ───────────────────────────
function messageText(params: any): string {
  const parts: any[] = params?.message?.parts ?? [];
  return parts.map(p => (typeof p?.text === "string" ? p.text : "")).join(" ");
}

async function runRouterCall(requestId: string, traceparent: string | undefined) {
  const item = pending.get(requestId);
  if (!item) return "unknown request";
  try {
    if (!traceparent) throw new Error("Nasiko did not forward a traceparent.");
    const response = await fetch(`${baseUrl()}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await routerToken()}`, traceparent },
      body: JSON.stringify(item.payload),
    });
    const body = await readJson(response);
    if (!response.ok) {
      const detail = typeof body?.detail === "string" ? body.detail : typeof body?.error?.message === "string" ? body.error.message : typeof body?.error === "string" ? body.error : JSON.stringify(body).slice(0, 300);
      throw new Error(`Model call failed (${response.status}): ${detail}`);
    }
    item.result = body;
    return "completed";
  } catch (error) {
    item.error = error instanceof Error ? error.message : String(error);
    return "failed";
  } finally {
    item.resolve?.();
  }
}

export function registerNasikoRoutes(app: Express) {
  connectInBackground();
  // Public by design: AI Exchange seals this server's service key to it.
  app.get("/.well-known/integration-public-key.json", async (_req, res) => { res.json({ publicKey: await integrationPublicKey(), aiExchange: nasikoAiExchangeStatus() }); });

  const card = async (_req: unknown, res: any) => {
    const url = publicUrl();
    res.setHeader("cache-control", "no-store");
    // Every approved (active) Part 21 skill from the governed registry, with its version and hash.
    let governed: any[] = [];
    try {
      const { getSkillRegistry } = await import("../skill-registry");
      const registry: any = await getSkillRegistry();
      governed = (registry.skills ?? []).map((k: any) => ({
        id: `skill:${k.id}`,
        name: `${k.name ?? k.id} (v${k.version})`,
        description: `${String(k.purpose ?? "").slice(0, 400)} Human gate: ${String(k.humanGate ?? "").slice(0, 200)} Approved ${k.approvedAt ?? "—"} by ${k.approvedBy ?? "—"}; SHA-256 ${String(k.sourceSha256 ?? "").slice(0, 12)}. Guidance via part21_skill_guidance.`,
        tags: ["part21", "skill", ...((k.regulatoryRefs ?? []) as string[]).slice(0, 6)],
      }));
    } catch (error) {
      console.warn(`[Nasiko] agent card: skill registry unavailable: ${(error as Error).message}`);
    }
    res.json({
      name: "part21-assurance-os",
      description: "Part 21 Assurance OS: 10 CFR Part 21 deviation, evaluation and notification workflows. AI answers are grounded in the pinned eCFR text, the checked knowledge base and the audit knowledge graph (typed by the controlled ontology), checked for unsupported citations, record IDs and numbers, recorded as immutable traces, and verified by a person with a Part 21 technical role. Agents never sign off or verify.",
      url: `${url}/a2a`,
      version: "1.4.0",
      protocolVersion: "0.3.0",
      provider: { organization: "Part 21 Assurance OS", url },
      capabilities: { streaming: true, pushNotifications: false },
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      security: [{ bearer: [] }],
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["text/plain"],
      skills: [
        { id: "grounded-assurance-assistant", name: "Grounded assurance assistant", description: "Answers questions over Part 21 records with citations, grounded in the audit knowledge graph and ontology; every answer is traced and goes to human verification.", tags: ["part21", "nuclear", "compliance"] },
        { id: "regulation-reader", name: "Regulation reader", description: "Reads 10 CFR Part 21 back word for word for a typed or spoken section (part21_read_regulation).", tags: ["part21", "regulation", "voice"] },
        { id: "grounding-check", name: "Grounding check", description: "Checks a draft answer's citations and numbers against the quoted regulation before it is given (part21_grounding_check).", tags: ["part21", "traceability"] },
        { id: "rule-update-validator", name: "Rule-update validator", description: "Checks eCFR and the Federal Register for Part 21 changes, lists configuration revisions waiting for approval, and analyses the impact on each open case (check_rule_updates). Closed cases keep their version. Read only: a qualified person approves revisions and moves cases in the app.", tags: ["part21", "versioning", "change-control"] },
        { id: "prep-and-roles", name: "Pre-audit prep, role matrix and Part 21 rules", description: "The 11-item pre-audit checklist, who may do what in a Part 21 case, and the rules pulled from 10 CFR Part 21 that the app enforces, with rule ids and retention minimums (part21_prep_checklist, part21_role_matrix, part21_rules).", tags: ["part21", "rbac", "rules"] },
        ...governed,
      ],
    });
  };
  app.get("/.well-known/agent-card.json", card);
  app.get("/.well-known/agent.json", card);

  app.get("/a2a", (_req, res) => res.json({ ok: true, agent: "part21-assurance-os" }));
  app.post("/a2a", async (req: any, res: any) => {
    const supplied = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const expected = a2aCredential();
    const authorized = Boolean(expected) && supplied.length === expected.length && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
    const rpcId = req.body?.id ?? null;
    if (!authorized) return res.status(401).json({ jsonrpc: "2.0", id: rpcId, error: { code: -32001, message: "Unauthorized" } });

    const method = String(req.body?.method ?? "");
    const text = messageText(req.body?.params);
    const match = /part21-llm-request ([0-9a-f-]{36})/.exec(text);
    const outcome = match ? await runRouterCall(match[1], req.headers.traceparent as string | undefined) : "Part 21 answers AI requests from inside the application.";
    const message = { kind: "message", role: "agent", messageId: crypto.randomUUID(), contextId: req.body?.params?.message?.contextId, parts: [{ kind: "text", text: outcome }] };

    if (/stream/i.test(method)) {
      res.setHeader("content-type", "text/event-stream");
      res.setHeader("cache-control", "no-cache");
      res.write(`data: ${JSON.stringify({ jsonrpc: "2.0", id: rpcId, result: message })}\n\n`);
      return res.end();
    }
    return res.json({ jsonrpc: "2.0", id: rpcId, result: message });
  });
}
