/**
 * Plans, Beta, identity verification (KYC with Didit) and where people may work from.
 *
 * Plans
 *   free          email verified + two-step sign-in. Demo audits only: no real records.
 *   professional  "Coming soon". KYC + two-step sign-in. Real records.
 *   enterprise    "Coming soon". KYC for every user + two-step sign-in + administrator access policy.
 *   beta          open now: everything in Enterprise for 30 days, then the account moves to Free
 *                 (real records become read-only; nothing is deleted).
 *
 * KYC is asked for in stages: anyone can join Beta with a verified email and two-step sign-in and
 * explore the demo audits. The Didit check (photo ID, live selfie matched to the ID, device and IP
 * analysis, AML screening, as configured in the Didit workflow) is required before the first real
 * step: opening an audit, adding evidence, opening a case or signing anything.
 *
 * Nothing from the ID itself is stored here: only the Didit session id, the decision, the
 * document country, the network country and VPN flag, the AML result and the dates. The images
 * stay with Didit.
 *
 * Location: every request's country comes from a local copy of the DB-IP country database
 * (CC BY 4.0, read on the server, nothing sent anywhere). Didit's IP analysis adds VPN, Tor and
 * data-centre detection at verification time and, when the policy asks for it, at sign-in.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Reader, type CountryResponse } from "maxmind";
import { db, getSetting, setSetting } from "./ai-accounts";
import { publicBaseUrl, SetupError } from "./_core/public-url";

export type Plan = "free" | "beta" | "professional" | "enterprise";
export const BETA_DAYS = 30;
export const BETA_TERMS_VERSION = "beta-2026-12";
export const PLAN_CATALOG = [
  { id: "free", name: "Free", available: false, comingSoon: true, summary: "Learn the Part 21 method on the demonstration audits.", identity: "Verified email and two-step sign-in", features: ["Demonstration audits (read and explore)", "Part 21 reference, clocks and rules", "Regulation reader and advisor on the demo data"] },
  { id: "professional", name: "Professional", available: false, comingSoon: true, summary: "For one person or a small supplier doing real Part 21 work.", identity: "Identity verification (photo ID and live selfie) and two-step sign-in", features: ["Real audits, cases, evidence and sign-offs", "Statutory clocks and NRC notice drafting", "Identity checks held in the U.S.", "Your own AI keys with per-call cost", "Rule-set versions per case"] },
  { id: "enterprise", name: "Enterprise", available: false, comingSoon: true, summary: "For licensees and larger suppliers with many people.", identity: "Identity verification for every user, company verification, two-step sign-in, single sign-on", features: ["Everything in Professional", "Access policy: countries, VPN blocking, re-verification, session length", "Your own tenant: a dedicated deployment in the region you choose, or inside your own network", "Roles, separation of duties and qualified reviewers", "Governed skills hub, Nasiko and Dify packaging"] },
] as const;

/** Security and data-location commitments shown wherever people sign up. */
export const TRUST_POINTS = [
  { title: "Two-step sign-in for everyone", body: "Every sign-in needs a code from an authenticator app, on every plan." },
  { title: "A verified person behind every decision", body: "Before anyone works on real Part 21 records, they verify their identity with a photo ID and a live selfie, and are screened against sanctions lists. A sign-off names a checked person, not just an email address." },
  { title: "Identity data stays in the U.S.", body: "Identity checks run in a U.S. data region with our verification provider, kept apart from every other application. We keep only the result and the date; the ID images stay with the provider." },
  { title: "Control where people work from", body: "Administrators can allow or block countries, block VPNs and hosting networks, set how often people re-verify and how long a sign-in lasts." },
  { title: "Your own tenant when you need it", body: "Enterprise customers can run a dedicated deployment in their chosen region, with other regions added as customers need them, or run the packaged container inside their own network." },
] as const;


/** DATETIME columns hold UTC (written with UTC_TIMESTAMP()); mysql2 reads them as local time, so undo that. */
export function utcIso(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds(), v.getMilliseconds())).toISOString();
  const t = String(v); return new Date(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : `${t.replace(" ", "T")}Z`).toISOString();
}

// ── storage ──────────────────────────────────────────────────────────────────
let ready: Promise<void> | null = null;
export function ensureIdentityTables() {
  ready ??= (async () => {
    await db().query(`CREATE TABLE IF NOT EXISTS part21_subscriptions (
      principal_id VARCHAR(180) PRIMARY KEY, plan VARCHAR(20) NOT NULL,
      beta_started_at DATETIME NULL, beta_ends_at DATETIME NULL, beta_terms_version VARCHAR(40) NULL,
      set_by VARCHAR(180) NOT NULL, note VARCHAR(500) NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
    await db().query(`CREATE TABLE IF NOT EXISTS part21_identity_checks (
      principal_id VARCHAR(180) PRIMARY KEY, provider VARCHAR(20) NOT NULL, session_id VARCHAR(120) NULL,
      status VARCHAR(30) NOT NULL, decided_at DATETIME NULL, expires_at DATETIME NULL,
      document_country VARCHAR(8) NULL, ip_country VARCHAR(8) NULL, vpn_or_tor TINYINT NULL, data_center TINYINT NULL,
      aml_status VARCHAR(30) NULL, workflow_id VARCHAR(80) NULL, warnings JSON NULL,
      started_at DATETIME NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_identity_session (session_id))`);
    await db().query(`CREATE TABLE IF NOT EXISTS part21_access_events (
      id BIGINT AUTO_INCREMENT PRIMARY KEY, principal_id VARCHAR(180) NOT NULL, at DATETIME NOT NULL,
      kind VARCHAR(40) NOT NULL, country VARCHAR(8) NULL, detail VARCHAR(500) NULL, INDEX idx_access_events_principal (principal_id, at))`);
  })().catch(e => { ready = null; throw e; });
  return ready;
}

// ── administrator access policy ──────────────────────────────────────────────
export type AccessPolicy = {
  enforcement: "off" | "on";
  allowedCountries: string[];          // ISO 3166-1 alpha-2; empty = any country not blocked
  blockedCountries: string[];
  blockVpn: boolean;                   // VPN, Tor and data-centre networks
  onViolation: "block" | "flag";
  reverifyMonths: number;              // 0 = never
  sessionHours: number;                // how long a sign-in lasts
};
const POLICY_KEY = "identity.access_policy";
export const POLICY_START: AccessPolicy = { enforcement: "off", allowedCountries: [], blockedCountries: [], blockVpn: false, onViolation: "block", reverifyMonths: 12, sessionHours: 12 };
export async function getAccessPolicy(): Promise<AccessPolicy & { set: boolean }> {
  const stored = await getSetting<Partial<AccessPolicy>>(POLICY_KEY);
  return { ...POLICY_START, ...(stored ?? {}), set: Boolean(stored) };
}
const iso2 = (list: unknown) => (Array.isArray(list) ? list : String(list ?? "").split(/[\s,]+/)).map(c => String(c).trim().toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c));
export async function saveAccessPolicy(input: Partial<AccessPolicy>, actor: string) {
  const current = await getAccessPolicy();
  const next: AccessPolicy = {
    enforcement: input.enforcement === "on" ? "on" : input.enforcement === "off" ? "off" : current.enforcement,
    allowedCountries: input.allowedCountries !== undefined ? iso2(input.allowedCountries) : current.allowedCountries,
    blockedCountries: input.blockedCountries !== undefined ? iso2(input.blockedCountries) : current.blockedCountries,
    blockVpn: input.blockVpn !== undefined ? input.blockVpn === true : current.blockVpn,
    onViolation: input.onViolation === "flag" ? "flag" : input.onViolation === "block" ? "block" : current.onViolation,
    reverifyMonths: input.reverifyMonths !== undefined ? Math.max(0, Math.min(60, Math.round(Number(input.reverifyMonths) || 0))) : current.reverifyMonths,
    sessionHours: input.sessionHours !== undefined ? Math.max(1, Math.min(24 * 30, Math.round(Number(input.sessionHours) || 12))) : current.sessionHours,
  };
  if (next.enforcement === "on" && !diditConfigured()) throw new SetupError("DIDIT_API_KEY", "Identity checks can't be required until Didit is connected.", [
    "1. In the Didit console, open the Part 21 Assurance OS application and create an API key.",
    "2. In Railway, open the part21-app service → Variables and add DIDIT_API_KEY and DIDIT_KYC_WORKFLOW_ID.",
    "3. Redeploy, then turn enforcement on here.",
  ]);
  if (next.blockVpn && !diditConfigured()) throw new SetupError("DIDIT_API_KEY", "VPN blocking uses Didit's IP analysis, which isn't connected.", ["Add DIDIT_API_KEY in Railway Variables, redeploy, then turn VPN blocking on."]);
  await setSetting(POLICY_KEY, next, actor);
  entitlementCache.clear();
  return next;
}

// ── where a request comes from (local DB-IP country database) ───────────────
let reader: Reader<CountryResponse> | null = null;
function geoReader() {
  if (reader) return reader;
  const require = createRequire(import.meta.url);
  const dir = path.dirname(require.resolve("@ip-location-db/dbip-country-mmdb/package.json"));
  reader = new Reader<CountryResponse>(fs.readFileSync(path.join(dir, "dbip-country.mmdb")));
  return reader;
}
export function countryOf(ip: string | null): string | null {
  if (!ip) return null;
  try { const r: any = geoReader().get(ip.replace(/^::ffff:/, "")); return r?.country?.iso_code ?? r?.country_code ?? null; } catch { return null; }
}
/** Railway's edge puts the visitor's address in X-Real-IP. Elsewhere, the socket address. */
export function clientIp(req: { headers: Record<string, any>; socket?: { remoteAddress?: string } }): string | null {
  const real = String(req.headers["x-real-ip"] ?? "").trim();
  if (real) return real;
  return req.socket?.remoteAddress ?? null;
}
export function countryAllowed(policy: AccessPolicy, country: string | null): { ok: boolean; reason?: string } {
  if (!policy.allowedCountries.length && !policy.blockedCountries.length) return { ok: true };
  if (!country) return { ok: false, reason: "Your location couldn't be determined, and this workspace only allows certain countries." };
  if (policy.blockedCountries.includes(country)) return { ok: false, reason: `Access from ${country} isn't allowed by your administrator's policy.` };
  if (policy.allowedCountries.length && !policy.allowedCountries.includes(country)) return { ok: false, reason: `Access from ${country} isn't allowed by your administrator's policy.` };
  return { ok: true };
}

// ── Didit ────────────────────────────────────────────────────────────────────
const DIDIT_API = "https://verification.didit.me";
export function diditConfigured() { return Boolean(process.env.DIDIT_API_KEY && process.env.DIDIT_KYC_WORKFLOW_ID); }
function requireDidit() {
  if (diditConfigured()) return { key: process.env.DIDIT_API_KEY!, workflowId: process.env.DIDIT_KYC_WORKFLOW_ID! };
  throw new SetupError("DIDIT_API_KEY", "Identity verification isn't connected yet.", [
    "1. In Railway, open the part21-app service → Variables.",
    "2. Add DIDIT_API_KEY (from the Didit console, Part 21 Assurance OS application) and DIDIT_KYC_WORKFLOW_ID (the KYC workflow's id).",
    "3. Redeploy the service.",
  ]);
}
async function didit(pathname: string, init: RequestInit = {}) {
  const { key } = requireDidit();
  const r = await fetch(`${DIDIT_API}${pathname}`, { ...init, headers: { "x-api-key": key, "content-type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  let body: any; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw Object.assign(new Error(`Didit answered ${r.status}: ${body?.detail ?? body?.error ?? body?.message ?? text.slice(0, 200)}`), { status: r.status === 429 ? 429 : 502 });
  return body;
}

export type IdentityCheck = { status: string; sessionId: string | null; decidedAt: string | null; expiresAt: string | null; documentCountry: string | null; ipCountry: string | null; vpnOrTor: boolean | null; dataCenter: boolean | null; amlStatus: string | null; warnings: string[] };
function rowToCheck(r: any): IdentityCheck | null {
  if (!r) return null;
  return { status: r.status, sessionId: r.session_id, decidedAt: utcIso(r.decided_at), expiresAt: utcIso(r.expires_at), documentCountry: r.document_country, ipCountry: r.ip_country, vpnOrTor: r.vpn_or_tor == null ? null : Boolean(r.vpn_or_tor), dataCenter: r.data_center == null ? null : Boolean(r.data_center), amlStatus: r.aml_status, warnings: typeof r.warnings === "string" ? JSON.parse(r.warnings) : r.warnings ?? [] };
}
export async function getIdentityCheck(principalId: string) {
  await ensureIdentityTables();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_identity_checks WHERE principal_id = ?", [principalId]);
  return rowToCheck(rows[0]);
}

export async function startIdentityCheck(principalId: string) {
  const { workflowId } = requireDidit();
  await ensureIdentityTables();
  const existing = await getIdentityCheck(principalId);
  if (existing?.status === "Approved" && (!existing.expiresAt || Date.parse(existing.expiresAt) > Date.now())) return { alreadyVerified: true, check: existing };
  const base = publicBaseUrl();
  const session = await didit("/v3/session/", { method: "POST", body: JSON.stringify({ workflow_id: workflowId, vendor_data: principalId, ...(base ? { callback: `${base}/me/plan.html?verified=1` } : {}) }) });
  if (!session?.session_id || !session?.url) throw Object.assign(new Error("Didit didn't return a verification link."), { status: 502 });
  await db().query(`INSERT INTO part21_identity_checks (principal_id, provider, session_id, status, workflow_id, started_at) VALUES (?, 'didit', ?, 'Not Started', ?, UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE session_id = VALUES(session_id), status = IF(status = 'Approved', status, 'Not Started'), workflow_id = VALUES(workflow_id), started_at = UTC_TIMESTAMP()`, [principalId, session.session_id, workflowId]);
  await logAccess(principalId, "kyc_started", null, `Didit session ${session.session_id}`);
  return { alreadyVerified: false, url: String(session.url), sessionId: String(session.session_id) };
}

/** Reads the decision from Didit (never from a webhook body) and records only what we need. */
export function summariseDecision(d: any) {
  const status = String(d?.status ?? "Unknown");
  const idv = Array.isArray(d?.id_verifications) ? d.id_verifications[0] : d?.id_verification;
  const ip = Array.isArray(d?.ip_analyses) ? d.ip_analyses[0] : d?.ip_analysis;
  const aml = Array.isArray(d?.aml_screenings) ? d.aml_screenings[0] : d?.aml;
  const warnings: string[] = [];
  for (const part of [idv, ip, aml, ...(Array.isArray(d?.liveness_checks) ? d.liveness_checks : []), ...(Array.isArray(d?.face_matches) ? d.face_matches : [])]) {
    for (const w of part?.warnings ?? []) if (w?.risk) warnings.push(String(w.risk));
  }
  return {
    status,
    documentCountry: idv?.issuing_state ?? idv?.document_country_code ?? idv?.issuing_country_code ?? null,
    ipCountry: ip?.ip_country_code ?? null,
    vpnOrTor: typeof ip?.is_vpn_or_tor === "boolean" ? ip.is_vpn_or_tor : null,
    dataCenter: typeof ip?.is_data_center === "boolean" ? ip.is_data_center : null,
    amlStatus: aml?.status ?? null,
    warnings: [...new Set(warnings)].slice(0, 30),
  };
}
export async function refreshIdentityCheck(principalId: string) {
  const current = await getIdentityCheck(principalId);
  if (!current?.sessionId) return current;
  const decision = await didit(`/v3/session/${encodeURIComponent(current.sessionId)}/decision/`);
  if (decision?.vendor_data && decision.vendor_data !== principalId) throw Object.assign(new Error("That verification belongs to another account."), { status: 403 });
  return recordDecision(principalId, current.sessionId, decision);
}
async function recordDecision(principalId: string, sessionId: string, decision: any) {
  const s = summariseDecision(decision);
  const policy = await getAccessPolicy();
  const approved = s.status === "Approved";
  const months = policy.reverifyMonths;
  await db().query(`UPDATE part21_identity_checks SET status = ?, decided_at = IF(? IN ('Approved','Declined'), UTC_TIMESTAMP(), decided_at),
    expires_at = ${approved && months > 0 ? "DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MONTH)" : approved ? "NULL" : "expires_at"},
    document_country = ?, ip_country = ?, vpn_or_tor = ?, data_center = ?, aml_status = ?, warnings = ? WHERE principal_id = ? AND session_id = ?`,
    [s.status, s.status, ...(approved && months > 0 ? [months] : []), s.documentCountry, s.ipCountry, s.vpnOrTor == null ? null : Number(s.vpnOrTor), s.dataCenter == null ? null : Number(s.dataCenter), s.amlStatus, JSON.stringify(s.warnings), principalId, sessionId]);
  await logAccess(principalId, `kyc_${s.status.toLowerCase().replace(/\s+/g, "_")}`, s.ipCountry, s.warnings.slice(0, 5).join(", ") || null);
  entitlementCache.delete(principalId);
  return getIdentityCheck(principalId);
}
/** Webhook: the body only tells us which session changed; the decision is fetched from Didit. */
export async function handleDiditWebhook(body: any) {
  const sessionId = String(body?.session_id ?? "").trim();
  if (!sessionId) return { ok: false, reason: "no session_id" };
  await ensureIdentityTables();
  const [rows] = await db().query<any[]>("SELECT principal_id FROM part21_identity_checks WHERE session_id = ?", [sessionId]);
  if (!rows[0]) return { ok: true, ignored: "unknown session" };
  const decision = await didit(`/v3/session/${encodeURIComponent(sessionId)}/decision/`);
  if (decision?.vendor_data && decision.vendor_data !== rows[0].principal_id) return { ok: false, reason: "vendor mismatch" };
  await recordDecision(rows[0].principal_id, sessionId, decision);
  return { ok: true };
}

/** Didit IP risk for one address: VPN, Tor and data-centre networks. Used at sign-in when the policy blocks VPNs. */
export async function ipRisk(ip: string) {
  const r = await didit("/v3/ip/risk/", { method: "POST", body: JSON.stringify({ ip_address: ip }) });
  const flags = r?.ip_analysis ?? r?.ip ?? r;
  return { country: flags?.ip_country_code ?? flags?.country_code ?? null, vpnOrTor: Boolean(flags?.is_vpn_or_tor ?? flags?.is_vpn ?? false), dataCenter: Boolean(flags?.is_data_center ?? false) };
}

// ── plans and Beta ───────────────────────────────────────────────────────────
export type Subscription = { plan: Plan; betaStartedAt: string | null; betaEndsAt: string | null; betaTermsVersion: string | null; setBy: string | null; note: string | null };
export async function getSubscription(principalId: string): Promise<Subscription> {
  await ensureIdentityTables();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_subscriptions WHERE principal_id = ?", [principalId]);
  const r = rows[0];
  if (!r) return { plan: "free", betaStartedAt: null, betaEndsAt: null, betaTermsVersion: null, setBy: null, note: null };
  return { plan: r.plan, betaStartedAt: utcIso(r.beta_started_at), betaEndsAt: utcIso(r.beta_ends_at), betaTermsVersion: r.beta_terms_version, setBy: r.set_by, note: r.note };
}
export function effectivePlan(sub: Subscription, now = Date.now()): { plan: Plan; betaDaysLeft: number | null; betaEnded: boolean } {
  if (sub.plan === "beta") {
    const end = sub.betaEndsAt ? Date.parse(sub.betaEndsAt) : 0;
    if (end > now) return { plan: "beta", betaDaysLeft: Math.ceil((end - now) / 86_400_000), betaEnded: false };
    return { plan: "free", betaDaysLeft: 0, betaEnded: true };
  }
  return { plan: sub.plan, betaDaysLeft: null, betaEnded: false };
}
export async function startBeta(principalId: string, acceptedTerms: unknown) {
  if (acceptedTerms !== BETA_TERMS_VERSION) throw Object.assign(new Error("Read and accept the Beta terms to start."), { status: 400 });
  const sub = await getSubscription(principalId);
  if (sub.betaStartedAt) throw Object.assign(new Error(sub.plan === "beta" && effectivePlan(sub).plan === "beta" ? "Your Beta is already running." : "Beta can be used once per account. Your Beta has ended; contact us to talk about Professional or Enterprise."), { status: 409 });
  if (sub.plan === "professional" || sub.plan === "enterprise") throw Object.assign(new Error(`You already have ${sub.plan === "enterprise" ? "Enterprise" : "Professional"}.`), { status: 409 });
  await db().query(`INSERT INTO part21_subscriptions (principal_id, plan, beta_started_at, beta_ends_at, beta_terms_version, set_by) VALUES (?, 'beta', UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${BETA_DAYS} DAY), ?, 'self')
    ON DUPLICATE KEY UPDATE plan = 'beta', beta_started_at = UTC_TIMESTAMP(), beta_ends_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${BETA_DAYS} DAY), beta_terms_version = VALUES(beta_terms_version), set_by = 'self'`, [principalId, BETA_TERMS_VERSION]);
  await logAccess(principalId, "beta_started", null, `terms ${BETA_TERMS_VERSION}`);
  entitlementCache.delete(principalId);
  return getSubscription(principalId);
}
/** Administrator sets a plan directly (pilots, paying customers before checkout exists). */
export async function setPlan(principalId: string, plan: unknown, note: unknown, actor: string) {
  if (!["free", "professional", "enterprise", "beta"].includes(String(plan))) throw Object.assign(new Error("Plan must be free, beta, professional or enterprise."), { status: 400 });
  const why = String(note ?? "").trim();
  if (why.length < 5) throw Object.assign(new Error("Say why (a few words); it is kept with the change."), { status: 400 });
  await ensureIdentityTables();
  if (plan === "beta") {
    await db().query(`INSERT INTO part21_subscriptions (principal_id, plan, beta_started_at, beta_ends_at, beta_terms_version, set_by, note) VALUES (?, 'beta', UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${BETA_DAYS} DAY), NULL, ?, ?)
      ON DUPLICATE KEY UPDATE plan='beta', beta_started_at=UTC_TIMESTAMP(), beta_ends_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${BETA_DAYS} DAY), set_by=VALUES(set_by), note=VALUES(note)`, [principalId, actor, why.slice(0, 500)]);
  } else {
    await db().query(`INSERT INTO part21_subscriptions (principal_id, plan, set_by, note) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE plan = VALUES(plan), set_by = VALUES(set_by), note = VALUES(note)`, [principalId, plan, actor, why.slice(0, 500)]);
  }
  await logAccess(principalId, "plan_set", null, `${plan} by ${actor}: ${why.slice(0, 200)}`);
  entitlementCache.delete(principalId);
  return getSubscription(principalId);
}

export async function logAccess(principalId: string, kind: string, country: string | null, detail: string | null) {
  await ensureIdentityTables();
  await db().query("INSERT INTO part21_access_events (principal_id, at, kind, country, detail) VALUES (?, UTC_TIMESTAMP(), ?, ?, ?)", [principalId, kind, country, detail?.slice(0, 500) ?? null]);
}

// ── what a person may do now ─────────────────────────────────────────────────
export type Entitlement = {
  plan: Plan; betaDaysLeft: number | null; betaEnded: boolean;
  enforcement: "off" | "on";
  identity: { verified: boolean; status: string; expiresAt: string | null; needed: boolean };
  location: { country: string | null; allowed: boolean; reason?: string };
  realWork: boolean;           // may create or change real (non-demo) records
  blockedEntirely: boolean;    // the policy refuses this sign-in altogether
  reasons: string[];           // what stands in the way, in plain words, with the next step
};
const entitlementCache = new Map<string, { at: number; ip: string | null; value: Entitlement }>();
const TTL = 15_000;

export function decide(input: { plan: ReturnType<typeof effectivePlan>; check: IdentityCheck | null; policy: AccessPolicy; country: string | null }): Entitlement {
  const { plan, check, policy, country } = input;
  const verified = Boolean(check && check.status === "Approved" && (!check.expiresAt || Date.parse(check.expiresAt) > Date.now()));
  const location = countryAllowed(policy, country);
  const reasons: string[] = [];
  const paid = plan.plan !== "free";
  if (!paid) reasons.push(plan.betaEnded ? "Your 30-day Beta has ended, so your account is on Free: demo audits only. Your real records are kept, read-only." : "You're on Free: demo audits only. Start Beta under Plan & identity to work on real records.");
  if (paid && !verified) reasons.push(check?.status === "Approved" ? "Your identity check has expired. Verify again under Plan & identity." : check && ["In Review", "In Progress", "Not Started"].includes(check.status) ? `Your identity check is ${check.status.toLowerCase()}. You can work on real records once it is approved.` : check?.status === "Declined" ? "Your identity check was declined. Contact your administrator." : "Verify your identity under Plan & identity before working on real records. It takes about two minutes: a photo of your ID and a short selfie.");
  const policyOn = policy.enforcement === "on";
  if (policyOn && !location.ok && location.reason) reasons.push(location.reason);
  const blockedEntirely = policyOn && !location.ok && policy.onViolation === "block";
  const realWork = !policyOn || (paid && verified && (location.ok || policy.onViolation === "flag"));
  return {
    plan: plan.plan, betaDaysLeft: plan.betaDaysLeft, betaEnded: plan.betaEnded, enforcement: policy.enforcement,
    identity: { verified, status: check?.status ?? "Not started", expiresAt: check?.expiresAt ?? null, needed: paid && !verified },
    location: { country, allowed: location.ok, ...(location.reason ? { reason: location.reason } : {}) },
    realWork, blockedEntirely, reasons,
  };
}

export async function entitlementFor(principalId: string, ip: string | null): Promise<Entitlement> {
  const hit = entitlementCache.get(principalId);
  if (hit && hit.ip === ip && Date.now() - hit.at < TTL) return hit.value;
  const [sub, check, policy] = await Promise.all([getSubscription(principalId), getIdentityCheck(principalId), getAccessPolicy()]);
  const value = decide({ plan: effectivePlan(sub), check, policy, country: countryOf(ip) });
  entitlementCache.set(principalId, { at: Date.now(), ip, value });
  return value;
}

export async function identityOverview() {
  await ensureIdentityTables();
  const [rows] = await db().query<any[]>(`SELECT u.openId, u.name, u.email, s.plan, s.beta_ends_at, s.set_by, k.status AS kyc_status, k.decided_at, k.expires_at, k.document_country, k.ip_country, k.vpn_or_tor, k.aml_status
    FROM users u LEFT JOIN part21_subscriptions s ON s.principal_id = u.openId LEFT JOIN part21_identity_checks k ON k.principal_id = u.openId ORDER BY u.name, u.email LIMIT 1000`);
  const [events] = await db().query<any[]>("SELECT principal_id, at, kind, country, detail FROM part21_access_events ORDER BY id DESC LIMIT 100");
  return {
    people: rows.map(r => ({ principalId: r.openId, name: r.name, email: r.email, plan: effectivePlan({ plan: r.plan ?? "free", betaStartedAt: null, betaEndsAt: utcIso(r.beta_ends_at), betaTermsVersion: null, setBy: null, note: null }), planSetBy: r.set_by ?? null, identity: r.kyc_status ? { status: r.kyc_status, decidedAt: utcIso(r.decided_at), expiresAt: utcIso(r.expires_at), documentCountry: r.document_country, ipCountry: r.ip_country, vpnOrTor: r.vpn_or_tor == null ? null : Boolean(r.vpn_or_tor), amlStatus: r.aml_status } : null })),
    events: events.map(e => ({ principalId: e.principal_id, at: utcIso(e.at), kind: e.kind, country: e.country, detail: e.detail })),
  };
}

/** Checked at every sign-in: location, VPN (when the policy asks) and how long the session lasts. */
export async function signInGate(principalId: string, ip: string | null): Promise<{ ok: true; sessionMs: number | null } | { ok: false; reason: string }> {
  const policy = await getAccessPolicy();
  const country = countryOf(ip);
  await logAccess(principalId, "sign_in", country, ip ? `ip ${ip.replace(/\d+$/, "x")}` : null).catch(() => undefined);
  const sessionMs = policy.set ? policy.sessionHours * 3_600_000 : null;
  if (policy.enforcement !== "on") return { ok: true, sessionMs };
  const where = countryAllowed(policy, country);
  if (!where.ok) {
    await logAccess(principalId, policy.onViolation === "block" ? "sign_in_blocked" : "sign_in_flagged", country, where.reason ?? null);
    if (policy.onViolation === "block") return { ok: false, reason: where.reason ?? "Sign-in from your location isn't allowed." };
  }
  if (policy.blockVpn && ip) {
    const risk = await ipRisk(ip).catch(error => { throw Object.assign(new Error(`Your network couldn't be checked (${error.message}). Try again in a minute.`), { status: 503 }); });
    if (risk.vpnOrTor || risk.dataCenter) {
      await logAccess(principalId, policy.onViolation === "block" ? "sign_in_blocked" : "sign_in_flagged", risk.country ?? country, risk.vpnOrTor ? "VPN or Tor" : "data-centre network");
      if (policy.onViolation === "block") return { ok: false, reason: "Your administrator doesn't allow sign-in through a VPN, Tor or a hosting network. Turn the VPN off and sign in again." };
    }
  }
  return { ok: true, sessionMs };
}
