// Nasiko connection: every model call in Part 21 goes through the self-hosted
// Nasiko LLM router. Provider keys (Anthropic, OpenAI, Gemini, ...) are entered
// by an administrator in Nasiko and stored encrypted there; this application
// never holds a provider key. Nasiko attributes tokens and cost to this agent.
//
// Service settings (Railway references to the nasiko service, not provider keys):
//   NASIKO_URL               internal base URL of the Nasiko server
//   NASIKO_AGENT_JWT_SECRET  Nasiko's AGENT_JWT_SECRET, used to sign router tokens
//   NASIKO_ADMIN_USERNAME / NASIKO_ADMIN_PASSWORD  service login used once to
//                            register this app as an external agent
//   PART21_PUBLIC_URL        this app's public URL (where Nasiko reads the agent card)
import type { Express } from "express";
import { SignJWT } from "jose";

type Identity = { agentId: string; ownerId: string };
let identity: Identity | null = null;
let pending: Promise<Identity> | null = null;

const baseUrl = () => (process.env.NASIKO_URL ?? "").replace(/\/$/, "");
const publicUrl = () => (process.env.PART21_PUBLIC_URL ?? "").replace(/\/$/, "");

export function nasikoConfigured() {
  return Boolean(baseUrl() && process.env.NASIKO_AGENT_JWT_SECRET && process.env.NASIKO_ADMIN_USERNAME && process.env.NASIKO_ADMIN_PASSWORD && publicUrl());
}

export function nasikoRouterBase() {
  return `${baseUrl()}/v1`;
}

async function readJson(response: Response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return { raw: text.slice(0, 500) }; }
}

async function register(): Promise<Identity> {
  const login = await fetch(`${baseUrl()}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: process.env.NASIKO_ADMIN_USERNAME, password: process.env.NASIKO_ADMIN_PASSWORD }),
  });
  const session = await readJson(login);
  if (!login.ok || !session?.token || !session?.user_id) {
    throw new Error(`Nasiko login failed (${login.status})`);
  }
  const added = await fetch(`${baseUrl()}/api/agents/external`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${session.token}` },
    body: JSON.stringify({ url: `${publicUrl()}/.well-known/agent-card.json` }),
  });
  const body = await readJson(added);
  const agentId = body?.data?.agent_id;
  if (!added.ok || !agentId) {
    throw new Error(`Nasiko agent registration failed (${added.status}): ${JSON.stringify(body).slice(0, 300)}`);
  }
  console.log(`[Nasiko] registered as agent ${agentId} (${body?.data?.created ? "new" : "existing"})`);
  return { agentId: String(agentId), ownerId: String(session.user_id) };
}

async function ensureIdentity(): Promise<Identity> {
  if (identity) return identity;
  if (!pending) {
    pending = register()
      .then(value => (identity = value))
      .finally(() => { pending = null; });
  }
  return pending;
}

/** A short-lived router token naming this app as the calling agent. */
export async function nasikoRouterToken(): Promise<string> {
  if (!nasikoConfigured()) {
    throw new Error("AI is not connected: the Nasiko service settings are missing on this server.");
  }
  const { agentId, ownerId } = await ensureIdentity();
  const secret = new TextEncoder().encode(process.env.NASIKO_AGENT_JWT_SECRET!);
  return new SignJWT({ agent_id: agentId, owner_id: ownerId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);
}

/** Registers with Nasiko soon after boot (retrying), so the link is live before the first AI call. */
function connectInBackground(attempt = 1) {
  if (!nasikoConfigured()) {
    console.warn("[Nasiko] not configured; AI features stay off until the Nasiko service settings are present");
    return;
  }
  setTimeout(() => {
    ensureIdentity().catch(error => {
      console.warn(`[Nasiko] connect attempt ${attempt} failed: ${error instanceof Error ? error.message : error}`);
      if (attempt < 10) connectInBackground(attempt + 1);
    });
  }, Math.min(5_000 * attempt, 60_000));
}

export function nasikoStatus() {
  return { configured: nasikoConfigured(), connected: Boolean(identity), agentId: identity?.agentId ?? null };
}

/** The A2A agent card Nasiko reads when registering this application. */
export function registerNasikoRoutes(app: Express) {
  connectInBackground();
  const card = (_req: unknown, res: any) => {
    const url = publicUrl();
    res.setHeader("cache-control", "no-store");
    res.json({
      name: "part21-assurance-os",
      description: "Part 21 Assurance OS: 10 CFR Part 21 deviation, evaluation and notification workflows with grounded AI assistance.",
      url: `${url}/a2a`,
      version: "1.0.0",
      protocolVersion: "0.3.0",
      provider: { organization: "Part 21 Assurance OS", url },
      capabilities: { streaming: false, pushNotifications: false },
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["text/plain"],
      skills: [
        { id: "grounded-assurance-assistant", name: "Grounded assurance assistant", description: "Answers questions over Part 21 records with citations.", tags: ["part21", "nuclear", "compliance"] },
      ],
    });
  };
  app.get("/.well-known/agent-card.json", card);
  app.get("/.well-known/agent.json", card);
}

// ── Administrator "AI providers" support ────────────────────────────────────
// Keys are passed straight through to Nasiko's encrypted secret store and are
// never written to this application's database, logs or responses.

export const SUPPORTED_PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

let adminToken: { token: string; expiresAt: number } | null = null;

async function adminSessionToken(): Promise<string> {
  if (adminToken && adminToken.expiresAt > Date.now() + 60_000) return adminToken.token;
  const login = await fetch(`${baseUrl()}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: process.env.NASIKO_ADMIN_USERNAME, password: process.env.NASIKO_ADMIN_PASSWORD }),
  });
  const session = await readJson(login);
  if (!login.ok || !session?.token) throw new Error(`Nasiko login failed (${login.status})`);
  adminToken = { token: session.token, expiresAt: Date.now() + Number(session.expires_in ?? 3600) * 1000 };
  return session.token;
}

async function nasikoApi(path: string, init: { method?: string; body?: unknown } = {}) {
  if (!nasikoConfigured()) throw Object.assign(new Error("Nasiko is not connected on this server."), { status: 503 });
  const token = await adminSessionToken();
  const response = await fetch(`${baseUrl()}${path}`, {
    method: init.method ?? "GET",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = await readJson(response);
  if (!response.ok) {
    const message = typeof body?.message === "string" ? body.message : typeof body?.error === "string" ? body.error : `Nasiko request failed (${response.status})`;
    throw Object.assign(new Error(message), { status: response.status >= 500 ? 502 : 400 });
  }
  return body;
}

type ConfigRow = { id: string; name: string; provider: string; model: string | null; api_key_secret_name: string | null; is_default: boolean; updated_at?: string };

export async function listAiProviders() {
  const [configs, catalog] = await Promise.all([nasikoApi("/api/llm-configs"), nasikoApi("/api/llm-router/providers")]);
  const rows: ConfigRow[] = Array.isArray(configs?.data) ? configs.data : Array.isArray(configs?.data?.items) ? configs.data.items : [];
  const groups: any[] = Array.isArray(catalog?.data) ? catalog.data : [];
  const models: Record<string, { model: string; inputPer1M: number | null; outputPer1M: number | null }[]> = {};
  for (const provider of SUPPORTED_PROVIDERS) {
    const group = groups.find(g => g.provider === provider || (provider === "gemini" && g.provider === "google"));
    models[provider] = (group?.models ?? [])
      .filter((m: any) => typeof m.model === "string")
      .map((m: any) => ({ model: m.model, inputPer1M: m.input_price_per_1m ?? null, outputPer1M: m.output_price_per_1m ?? null }))
      .sort((a: any, b: any) => a.model.localeCompare(b.model));
  }
  return {
    connected: nasikoStatus().connected,
    configs: rows.map(row => ({ id: row.id, name: row.name, provider: row.provider, model: row.model, keySaved: Boolean(row.api_key_secret_name), isDefault: row.is_default, updatedAt: row.updated_at ?? null })),
    models,
  };
}

export async function saveAiProviderKey(input: { provider: string; apiKey: string; model: string; makeDefault: boolean }) {
  const provider = input.provider as SupportedProvider;
  if (!SUPPORTED_PROVIDERS.includes(provider)) throw Object.assign(new Error("Choose Anthropic, OpenAI or Gemini."), { status: 400 });
  const apiKey = input.apiKey.trim();
  if (apiKey.length < 20 || /\s/.test(apiKey)) throw Object.assign(new Error("That does not look like a complete API key."), { status: 400 });
  const model = input.model.trim();
  if (!model) throw Object.assign(new Error("Choose a model."), { status: 400 });
  const name = `part21-${provider}`;
  // A fresh secret name on every save replaces the key without relying on in-place secret updates.
  const secretName = `PART21_${provider.toUpperCase()}_KEY_${Date.now()}`;
  const existing = (await listAiProviders()).configs.find(c => c.name === name);
  let id: string;
  if (existing) {
    await nasikoApi(`/api/llm-configs/${existing.id}`, { method: "PATCH", body: { provider, model, api_key_secret_name: secretName, secret_value: apiKey } });
    id = existing.id;
  } else {
    const created = await nasikoApi("/api/llm-configs", { method: "POST", body: { name, provider, model, api_key_secret_name: secretName, secret_value: apiKey, is_default: input.makeDefault } });
    id = String(created?.data?.id ?? "");
  }
  if (input.makeDefault && id) await nasikoApi(`/api/llm-configs/${id}/default`, { method: "POST" });
  return listAiProviders();
}

export async function makeAiProviderDefault(id: string) {
  await nasikoApi(`/api/llm-configs/${encodeURIComponent(id)}/default`, { method: "POST" });
  return listAiProviders();
}
