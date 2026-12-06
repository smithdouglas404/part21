// Self-hosted sign-in for Part 21 Assurance OS.
//
// Identities stay in the application's own `users` table (existing rows keep
// their openId, role and audit grants). Passwords live in `user_credentials`,
// hashed with scrypt. No external identity provider is involved.
//
// First-time password setup (and resets) require PART21_SETUP_CODE, an
// operator secret set on the hosting service. Without it, setup is disabled.
import { selfSignupEnabled } from "../user-profiles";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import express, { type Express, type Request, type Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { users } from "../../drizzle/schema";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { consumeInvite } from "../ai-accounts";
import { sdk } from "./sdk";
import { publicBaseUrl } from "./public-url";
import { beginEnrolment, completeEnrolment, mfaEnabled, readChallenge, signChallenge, verifySignInCode } from "./mfa";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const MIN_PASSWORD = 12;
let tableReady: Promise<void> | null = null;

function ensureCredentialTable() {
  if (!tableReady) {
    tableReady = (async () => {
      const conn = await db.getDb();
      await conn.execute(sql`CREATE TABLE IF NOT EXISTS user_credentials (
        userId INT NOT NULL PRIMARY KEY,
        passwordHash VARCHAR(255) NOT NULL,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`);
    })().catch(error => { tableReady = null; throw error; });
  }
  return tableReady;
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string) {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Small in-memory throttle: 10 attempts per IP per 15 minutes.
const attempts = new Map<string, { count: number; resetAt: number }>();
function throttled(req: Request) {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

async function findUserByEmail(email: string) {
  const conn = await db.getDb();
  const rows = await conn.select().from(users).where(sql`LOWER(${users.email}) = ${email}`).limit(1);
  return rows[0];
}

async function getHash(userId: number) {
  const conn = await db.getDb();
  const [rows] = (await conn.execute(sql`SELECT passwordHash FROM user_credentials WHERE userId = ${userId}`)) as any;
  return (rows?.[0]?.passwordHash as string | undefined) ?? undefined;
}

class SignInRefused extends Error { status = 403; }
// Location, VPN and session length come from the administrator's access policy (server/identity.ts).
async function sessionLength(req: Request, openId: string) {
  const { clientIp, signInGate } = await import("../identity");
  const gate = await signInGate(openId, clientIp(req as any));
  if (!gate.ok) throw new SignInRefused(gate.reason);
  return gate.sessionMs ?? ONE_YEAR_MS;
}
async function issueSession(req: Request, res: Response, user: { openId: string; name: string | null }, loginMethod = "password") {
  const ms = await sessionLength(req, user.openId);
  await db.upsertUser({ openId: user.openId, loginMethod, lastSignedIn: new Date() });
  const token = await sdk.createSessionToken(user.openId, { name: user.name ?? "", expiresInMs: ms });
  res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: ms });
}

function readCredentials(req: Request) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  return { email, password };
}

// ── Clerk sign-in (email code, password, Google and other providers) ────────
// Verified with Clerk's public signing keys; no Clerk secret is needed. The
// instance adds email, name and email_verified claims to its session tokens.
function clerkFrontendApi(): string | null {
  const key = process.env.CLERK_PUBLISHABLE_KEY ?? "";
  const encoded = key.split("_")[2];
  if (!encoded) return null;
  try { return Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, ""); } catch { return null; }
}
let clerkJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
async function verifyClerkToken(token: string) {
  const fapi = clerkFrontendApi();
  if (!fapi) throw new Error("Clerk is not configured.");
  clerkJwks ??= createRemoteJWKSet(new URL(`https://${fapi}/.well-known/jwks.json`));
  const { payload } = await jwtVerify(token, clerkJwks, { issuer: `https://${fapi}` });
  const allowed = publicBaseUrl() ?? "";
  if (payload.azp && allowed && payload.azp !== allowed) throw new Error("Token was issued for a different site.");
  return payload as { email?: string; name?: string; email_verified?: boolean | string };
}


// Two-step verification is required for every password sign-in. The password alone never issues a session.
async function secondStep(user: { id: number; email: string | null }) {
  if (await mfaEnabled(user.id)) return { ok: true, mfa: "verify", challenge: await signChallenge(user.id, "verify") };
  const setup = await beginEnrolment(user.id, user.email ?? `user-${user.id}`);
  return { ok: true, mfa: "enroll", challenge: await signChallenge(user.id, "enroll"), secret: setup.secret, otpauthUrl: setup.otpauthUrl, qrSvg: setup.qrSvg };
}
async function userById(id: number) {
  const conn = await db.getDb();
  const rows = await conn.select().from(users).where(sql`${users.id} = ${id}`).limit(1);
  return rows[0];
}

export function registerOAuthRoutes(app: Express) {
  const json = express.json({ limit: "16kb" });

  app.post("/api/auth/login", json, async (req, res) => {
    try {
      if (throttled(req)) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 15 minutes." });
      const { email, password } = readCredentials(req);
      if (!email || !password) return res.status(400).json({ ok: false, error: "Email and password are required." });
      await ensureCredentialTable();
      const user = await findUserByEmail(email);
      const hash = user ? await getHash(user.id) : undefined;
      if (!user || !hash || !(await verifyPassword(password, hash))) {
        return res.status(401).json({ ok: false, error: "Email or password is incorrect, or no password has been set for this account." });
      }
      return res.json(await secondStep(user));
    } catch (error) {
      console.error("[Auth] login failed", error instanceof Error ? error.message : error);
      return res.status(500).json({ ok: false, error: "Sign-in failed." });
    }
  });


  app.post("/api/auth/clerk", json, async (req, res) => {
    try {
      if (throttled(req)) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 15 minutes." });
      const token = typeof req.body?.token === "string" ? req.body.token : "";
      if (!token) return res.status(400).json({ ok: false, error: "Missing sign-in token." });
      const claims = await verifyClerkToken(token).catch(error => { throw Object.assign(new Error(`Sign-in could not be verified: ${error instanceof Error ? error.message : error}`), { status: 401 }); });
      const email = String(claims.email ?? "").trim().toLowerCase();
      if (!email || String(claims.email_verified) !== "true") return res.status(403).json({ ok: false, error: "Your email address must be verified before you can sign in." });
      // Clerk requires an authenticator app for this instance. Refuse a session that skipped the second factor.
      const fva = (claims as any).fva;
      if (Array.isArray(fva) && Number(fva[1]) < 0) return res.status(403).json({ ok: false, error: "Two-step verification is required. Sign out, sign in again and set up an authenticator app when Clerk asks." });
      await ensureCredentialTable();
      const conn = await db.getDb();
      let user = await findUserByEmail(email);
      if (!user) {
        const [countRows] = (await conn.execute(sql`SELECT COUNT(*) AS n FROM users`)) as any;
        const firstUser = Number(countRows?.[0]?.n ?? 0) === 0;
        // Anyone with a verified email may register; the role they ask for grants nothing
        // until an administrator approves it. Set PART21_SELF_SIGNUP=off to require invitations.
        if (!firstUser && !selfSignupEnabled()) {
          return res.status(403).json({ ok: false, error: `${email} has not been added to Part 21. Ask an administrator to add you under People & AI.` });
        }
        await conn.insert(users).values({ openId: `local_${randomBytes(12).toString("hex")}`, email, name: claims.name || email.split("@")[0], loginMethod: "clerk", role: firstUser ? "admin" : "user" });
        user = await findUserByEmail(email);
      }
      if (!user) return res.status(500).json({ ok: false, error: "Account could not be created." });
      await issueSession(req, res, user, "clerk");
      return res.json({ ok: true });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      console.error("[Auth] Clerk sign-in failed", error instanceof Error ? error.message : error);
      return res.status(status).json({ ok: false, error: status === 500 ? "Sign-in failed." : (error as Error).message });
    }
  });

  // Sets (or resets) a password for an existing user. When the user table is
  // empty, the first setup creates that account as the administrator.
  app.post("/api/auth/setup", json, async (req, res) => {
    try {
      if (throttled(req)) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 15 minutes." });
      const { email, password } = readCredentials(req);
      const inviteToken = typeof req.body?.inviteToken === "string" ? req.body.inviteToken.trim() : "";
      let invitedUserId: number | null = null;
      if (inviteToken) {
        if (password.length < MIN_PASSWORD) return res.status(400).json({ ok: false, error: `Password must be at least ${MIN_PASSWORD} characters.` });
        const invite = await consumeInvite(inviteToken, email);
        if (!invite) return res.status(403).json({ ok: false, error: "This invitation link is invalid, already used, or expired. Ask an administrator for a new one." });
        invitedUserId = invite.userId;
      } else {
        const configured = process.env.PART21_SETUP_CODE ?? "";
        const code = typeof req.body?.setupCode === "string" ? req.body.setupCode.trim() : "";
        if (!configured) return res.status(403).json({ ok: false, error: "Password setup is disabled on this server." });
        if (!code || !safeEqual(code, configured)) return res.status(403).json({ ok: false, error: "Setup code is incorrect." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: "Enter a valid email address." });
      if (password.length < MIN_PASSWORD) return res.status(400).json({ ok: false, error: `Password must be at least ${MIN_PASSWORD} characters.` });
      await ensureCredentialTable();
      const conn = await db.getDb();
      let user = await findUserByEmail(email);
      if (invitedUserId !== null && user?.id !== invitedUserId) return res.status(403).json({ ok: false, error: "This invitation is for a different account." });
      if (!user) {
        const [countRows] = (await conn.execute(sql`SELECT COUNT(*) AS n FROM users`)) as any;
        if (Number(countRows?.[0]?.n ?? 0) > 0) {
          return res.status(404).json({ ok: false, error: "No account uses that email. An administrator must add you first." });
        }
        await conn.insert(users).values({ openId: `local_${randomBytes(12).toString("hex")}`, email, name: email.split("@")[0], loginMethod: "password", role: "admin" });
        user = await findUserByEmail(email);
      }
      if (!user) return res.status(500).json({ ok: false, error: "Account could not be created." });
      const hash = await hashPassword(password);
      await conn.execute(sql`INSERT INTO user_credentials (userId, passwordHash) VALUES (${user.id}, ${hash}) ON DUPLICATE KEY UPDATE passwordHash = VALUES(passwordHash)`);
      return res.json(await secondStep(user));
    } catch (error) {
      console.error("[Auth] setup failed", error instanceof Error ? error.message : error);
      return res.status(500).json({ ok: false, error: "Password setup failed." });
    }
  });

  app.post("/api/auth/mfa/verify", json, async (req, res) => {
    try {
      if (throttled(req)) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 15 minutes." });
      const challenge = await readChallenge(req.body?.challenge);
      if (!challenge || challenge.stage !== "verify") return res.status(401).json({ ok: false, error: "Your sign-in timed out. Enter your email and password again." });
      if (!(await verifySignInCode(challenge.userId, String(req.body?.code ?? "")))) return res.status(401).json({ ok: false, error: "That code didn't work. Enter the newest 6-digit code from your authenticator app, or one of your recovery codes." });
      const user = await userById(challenge.userId);
      if (!user) return res.status(401).json({ ok: false, error: "Account not found." });
      await issueSession(req, res, user);
      return res.json({ ok: true });
    } catch (error) {
      if (error instanceof SignInRefused) return res.status(403).json({ ok: false, error: error.message });
      console.error("[Auth] MFA verify failed", error instanceof Error ? error.message : error);
      return res.status(500).json({ ok: false, error: "Sign-in failed." });
    }
  });

  app.post("/api/auth/mfa/enroll", json, async (req, res) => {
    try {
      if (throttled(req)) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 15 minutes." });
      const challenge = await readChallenge(req.body?.challenge);
      if (!challenge || challenge.stage !== "enroll") return res.status(401).json({ ok: false, error: "Setup timed out. Enter your email and password again to get a new code." });
      const { recoveryCodes } = await completeEnrolment(challenge.userId, String(req.body?.code ?? ""));
      const user = await userById(challenge.userId);
      if (!user) return res.status(401).json({ ok: false, error: "Account not found." });
      await issueSession(req, res, user);
      return res.json({ ok: true, recoveryCodes });
    } catch (error) {
      if (error instanceof SignInRefused) return res.status(403).json({ ok: false, error: error.message });
      const status = (error as any)?.status ?? 500;
      if (status === 500) console.error("[Auth] MFA enrol failed", error instanceof Error ? error.message : error);
      return res.status(status).json({ ok: false, error: status === 500 ? "Two-step setup failed." : (error as Error).message });
    }
  });
}
