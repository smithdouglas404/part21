// Two-step verification for Part 21 password accounts (an authenticator app, RFC 6238 TOTP).
//
// Required for every password sign-in: after the password is accepted the person must
// enter a 6-digit code (or a one-time recovery code). People signing in through Clerk get
// the same requirement from Clerk itself (authenticator app + backup codes, required).
//
// The secret is stored encrypted with PART21_SECRETS_KEY. Recovery codes are stored hashed.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import QRCode from "qrcode";
import { sql } from "drizzle-orm";
import * as db from "../db";
import { decryptSecret, encryptSecret } from "../ai-accounts";
import { ENV } from "./env";

const ISSUER = "Part 21 Assurance OS";
const STEP = 30;
const DIGITS = 6;
const CHALLENGE_MINUTES = 10;

// ── TOTP (RFC 6238 with HMAC-SHA1, the setting every authenticator app supports) ──
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(buf: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text: string) {
  const clean = text.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("Invalid base32 secret.");
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function totp(secretB32: string, atMs = Date.now()) {
  const counter = Math.floor(atMs / 1000 / STEP);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secretB32)).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 10 ** DIGITS).toString();
  return code.padStart(DIGITS, "0");
}
/** Returns the time step the code belongs to (current or one either side, for clock drift), or null. */
export function matchTotp(secretB32: string, code: string, atMs = Date.now()): number | null {
  const given = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return null;
  const now = Math.floor(atMs / 1000 / STEP);
  for (const step of [now - 1, now, now + 1]) {
    if (timingSafeEqual(Buffer.from(totp(secretB32, step * STEP * 1000)), Buffer.from(given))) return step;
  }
  return null;
}
export const verifyTotp = (secretB32: string, code: string, atMs = Date.now()) => matchTotp(secretB32, code, atMs) !== null;

// ── storage ──────────────────────────────────────────────────────────────────
let ready: Promise<void> | null = null;
function ensureTable() {
  ready ??= (async () => {
    const conn = await db.getDb();
    await conn.execute(sql`CREATE TABLE IF NOT EXISTS user_mfa (
      userId INT NOT NULL PRIMARY KEY,
      secretCipher TEXT NOT NULL,
      enabledAt TIMESTAMP NULL,
      recoveryHashes JSON NULL,
      lastStep BIGINT NULL,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
  })().catch(error => { ready = null; throw error; });
  return ready;
}
type MfaRow = { userId: number; secretCipher: string; enabledAt: Date | null; recoveryHashes: string[] | string | null; lastStep: number | null };
async function getRow(userId: number): Promise<MfaRow | null> {
  await ensureTable();
  const conn = await db.getDb();
  const [rows] = (await conn.execute(sql`SELECT * FROM user_mfa WHERE userId = ${userId}`)) as any;
  return rows?.[0] ?? null;
}
const hashCode = (code: string) => createHash("sha256").update(code.replace(/[\s-]/g, "").toUpperCase()).digest("hex");
const hashes = (row: MfaRow): string[] => Array.isArray(row.recoveryHashes) ? row.recoveryHashes : row.recoveryHashes ? JSON.parse(row.recoveryHashes) : [];

export async function mfaEnabled(userId: number) {
  const row = await getRow(userId);
  return Boolean(row?.enabledAt);
}

/** Starts (or restarts) enrolment: a new secret that becomes active only after a correct code. */
export async function beginEnrolment(userId: number, email: string) {
  await ensureTable();
  const secret = base32Encode(randomBytes(20));
  const conn = await db.getDb();
  await conn.execute(sql`INSERT INTO user_mfa (userId, secretCipher, enabledAt, recoveryHashes) VALUES (${userId}, ${encryptSecret(secret)}, NULL, NULL)
    ON DUPLICATE KEY UPDATE secretCipher = IF(enabledAt IS NULL, VALUES(secretCipher), secretCipher)`);
  const row = await getRow(userId);
  if (row?.enabledAt) throw Object.assign(new Error("Two-step verification is already set up for this account."), { status: 409 });
  const otpauthUrl = `otpauth://totp/${encodeURIComponent(`${ISSUER}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;
  const qrSvg = await QRCode.toString(otpauthUrl, { type: "svg", margin: 1, width: 200, errorCorrectionLevel: "M" });
  return { secret, otpauthUrl, qrSvg };
}

/** Confirms the first code, turns verification on and returns recovery codes (shown once). */
export async function completeEnrolment(userId: number, code: string) {
  const row = await getRow(userId);
  if (!row) throw Object.assign(new Error("Start two-step setup again: sign in with your password."), { status: 400 });
  if (row.enabledAt) throw Object.assign(new Error("Two-step verification is already set up."), { status: 409 });
  const secret = decryptSecret(row.secretCipher);
  if (!verifyTotp(secret, code)) throw Object.assign(new Error("That code didn't match. Check the time on your phone is set automatically and enter the newest 6-digit code."), { status: 401 });
  const recovery = Array.from({ length: 8 }, () => randomBytes(5).toString("hex").toUpperCase().replace(/(.{5})/, "$1-"));
  const conn = await db.getDb();
  await conn.execute(sql`UPDATE user_mfa SET enabledAt = UTC_TIMESTAMP(), recoveryHashes = ${JSON.stringify(recovery.map(hashCode))}, lastStep = ${Math.floor(Date.now() / 1000 / STEP)} WHERE userId = ${userId}`);
  return { recoveryCodes: recovery };
}

/** Checks a code at sign-in. A code can't be reused; a recovery code works once. */
export async function verifySignInCode(userId: number, code: string) {
  const row = await getRow(userId);
  if (!row?.enabledAt) return false;
  const given = String(code ?? "").trim();
  const conn = await db.getDb();
  if (/^\d{6}$/.test(given.replace(/\s/g, ""))) {
    const step = matchTotp(decryptSecret(row.secretCipher), given);
    // A code can be used once: refuse any step at or before the last accepted one.
    if (step === null || (row.lastStep != null && step <= Number(row.lastStep))) return false;
    await conn.execute(sql`UPDATE user_mfa SET lastStep = ${step} WHERE userId = ${userId}`);
    return true;
  }
  const list = hashes(row);
  const h = hashCode(given);
  if (!list.includes(h)) return false;
  await conn.execute(sql`UPDATE user_mfa SET recoveryHashes = ${JSON.stringify(list.filter(x => x !== h))} WHERE userId = ${userId}`);
  return true;
}

/** Administrator reset (lost phone): the person sets it up again at next sign-in. */
export async function resetMfa(userId: number) {
  await ensureTable();
  const conn = await db.getDb();
  await conn.execute(sql`DELETE FROM user_mfa WHERE userId = ${userId}`);
}

// ── the short-lived challenge between "password accepted" and "code accepted" ──
// It is not a session: it carries no appId, so the session check rejects it.
const key = () => new TextEncoder().encode(`mfa:${ENV.cookieSecret}`);
export async function signChallenge(userId: number, stage: "verify" | "enroll") {
  return new SignJWT({ uid: userId, stage, purpose: "part21-mfa" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(`${CHALLENGE_MINUTES}m`)
    .sign(key());
}
export async function readChallenge(token: string) {
  try {
    const { payload } = await jwtVerify(String(token ?? ""), key(), { algorithms: ["HS256"] });
    if (payload.purpose !== "part21-mfa" || typeof payload.uid !== "number") return null;
    return { userId: payload.uid, stage: payload.stage as "verify" | "enroll" };
  } catch { return null; }
}

/** Which people have finished two-step setup (for the People admin list). */
export async function mfaEnabledUserIds(): Promise<Set<number>> {
  await ensureTable();
  const conn = await db.getDb();
  const [rows] = (await conn.execute(sql`SELECT userId FROM user_mfa WHERE enabledAt IS NOT NULL`)) as any;
  return new Set((rows ?? []).map((r: any) => Number(r.userId)));
}
