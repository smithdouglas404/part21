// The connection between the app and Dify. Two credentials, both handled only by an administrator:
//  - the token Dify presents to the app's MCP server (created here, shown once, pasted into Dify);
//  - the API key of the Dify case flow (created in Dify, pasted here, stored encrypted).
// The Dify integration token has an engineering role and no audits of its own: the app grants it an
// audit when a flow starts there. Like every connector it can read, capture and draft, never decide.
import crypto from "node:crypto";
import { decryptSecret, encryptSecret, getSetting, setSetting } from "./ai-accounts";
import type { AssurancePrincipal } from "./access-control";

const SETTING = "dify.connection";
type DifySetting = { tokenId?: string; tokenCreatedAt?: string; tokenCreatedBy?: string; keyCipher?: string; keySavedAt?: string; keySavedBy?: string; url?: string };

async function setting(): Promise<DifySetting> { return ((await getSetting(SETTING).catch(() => null)) as DifySetting | null) ?? {}; }
export async function difyUrl() { return ((await setting()).url || process.env.DIFY_URL || "").replace(/\/$/, ""); }
export async function difyFlowKey() { const s = await setting(); return s.keyCipher ? decryptSecret(s.keyCipher) : process.env.DIFY_CASE_FLOW_KEY || ""; }
export async function difyTokenPrincipalId() {
  const s = await setting();
  if (!s.tokenId) return null;
  const { getDomainRecord } = await import("./domain-store");
  const token = await getDomainRecord<any>("connect_token", s.tokenId);
  if (!token?.tokenHash || token.revokedAt) return null;
  return `connector:${crypto.createHash("sha256").update(token.tokenHash).digest("hex")}`;
}

/** Dify reaches the MCP server on Railway's private network, so a forked environment's Dify only ever talks to that environment's app. */
export function privateMcpUrl() {
  const host = process.env.RAILWAY_PRIVATE_DOMAIN;
  if (host) return `http://${host}:${process.env.PORT ?? "3000"}/mcp`;
  const pub = process.env.PART21_PUBLIC_URL;
  if (!pub) throw new Error("Set PART21_PUBLIC_URL (or run on Railway's private network) so Dify knows where the MCP server is.");
  return `${pub.replace(/\/$/, "")}/mcp`;
}

export async function difyStatus() {
  const s = await setting();
  const url = await difyUrl();
  const key = await difyFlowKey().catch(() => "");
  let reachable: boolean | null = null, version: string | null = null;
  if (url) {
    try { const r = await fetch(`${url}/console/api/version?current_version=0`, { signal: AbortSignal.timeout(5000) }); reachable = r.ok; version = r.ok ? (await r.json()).version ?? null : null; } catch { reachable = false; }
  }
  let keyWorks: boolean | null = null;
  if (url && key) {
    try { const r = await fetch(`${url}/v1/info`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(5000) }); keyWorks = r.ok; } catch { keyWorks = false; }
  }
  return { url: url || null, reachable, version, mcpUrl: privateMcpUrl(), token: s.tokenId ? { id: s.tokenId, createdAt: s.tokenCreatedAt, createdBy: s.tokenCreatedBy } : null, key: key ? { last4: key.slice(-4), savedAt: s.keySavedAt ?? null, savedBy: s.keySavedBy ?? null, works: keyWorks } : null };
}

/** Creates (or replaces) the token Dify uses. Returned once; the old one stops working. */
export async function createDifyToken(principal: AssurancePrincipal) {
  const s = await setting();
  const { createConnectToken, revokeConnectToken } = await import("./connect-api");
  if (s.tokenId) await (revokeConnectToken as any)(s.tokenId, principal.actor).catch(() => undefined);
  const created = await createConnectToken({ label: "Dify integration", actor: "Dify flow (integration)", role: "engineering", access: "make_changes" });
  await setSetting(SETTING, { ...s, tokenId: created.tokenId, tokenCreatedAt: new Date().toISOString(), tokenCreatedBy: principal.actor }, principal.actor);
  return { token: created.token, tokenId: created.tokenId, shownOnce: true };
}

export async function saveDifyKey(input: { apiKey?: unknown; url?: unknown; removeKey?: unknown }, principal: AssurancePrincipal) {
  const s = await setting();
  const next: DifySetting = { ...s };
  if (typeof input.url === "string" && input.url.trim()) next.url = input.url.trim().replace(/\/$/, "");
  if (input.removeKey === true) { delete next.keyCipher; delete next.keySavedAt; }
  if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    const key = input.apiKey.trim();
    const url = next.url || process.env.DIFY_URL || "";
    if (!url) throw Object.assign(new Error("Dify's address isn't set."), { status: 400 });
    const check = await fetch(`${url.replace(/\/$/, "")}/v1/info`, { headers: { authorization: `Bearer ${key}` } }).catch(() => null);
    if (!check || check.status === 401) throw Object.assign(new Error("Dify didn't accept that key. Copy it from the case flow's API Access page and try again."), { status: 400 });
    next.keyCipher = encryptSecret(key);
    next.keySavedAt = new Date().toISOString();
    next.keySavedBy = principal.actor;
  }
  await setSetting(SETTING, next, principal.actor);
  return difyStatus();
}
