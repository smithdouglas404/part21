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
