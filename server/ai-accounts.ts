import "./mysql-datetime-compat";
// Per-person AI accounts, the AI usage ledger, user invitations and the
// company-key setting. Provider keys are NOT stored here: they live in each
// person's own Nasiko secret store. This module stores only each person's
// Nasiko machine login (encrypted) and the cost ledger used for chargeback.
import crypto from "node:crypto";
import { createPool, type Pool } from "mysql2/promise";

let pool: Pool | null = null;
export function db(): Pool {
  if (!pool) pool = createPool({ uri: process.env.DATABASE_URL!, connectionLimit: 4, waitForConnections: true });
  return pool;
}

let ready: Promise<void> | null = null;
export function ensureAiTables() {
  if (!ready) {
    ready = (async () => {
      await db().query(`CREATE TABLE IF NOT EXISTS part21_app_settings (
        setting_key VARCHAR(80) PRIMARY KEY, value JSON NOT NULL,
        updated_by VARCHAR(180) NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
      await db().query(`CREATE TABLE IF NOT EXISTS part21_ai_accounts (
        principal_id VARCHAR(180) PRIMARY KEY,
        email VARCHAR(320) NULL,
        nasiko_user_id VARCHAR(64) NOT NULL,
        access_key VARCHAR(200) NOT NULL,
        secret_cipher TEXT NOT NULL,
        agent_granted TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
      await db().query(`CREATE TABLE IF NOT EXISTS part21_ai_cost_ledger (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        principal_id VARCHAR(180) NOT NULL,
        actor VARCHAR(320) NULL,
        email VARCHAR(320) NULL,
        feature VARCHAR(120) NOT NULL,
        provider VARCHAR(40) NULL,
        model VARCHAR(200) NULL,
        prompt_tokens INT NOT NULL DEFAULT 0,
        completion_tokens INT NOT NULL DEFAULT 0,
        cost_usd DECIMAL(14,6) NULL,
        paid_by VARCHAR(16) NOT NULL,
        succeeded TINYINT(1) NOT NULL DEFAULT 1,
        error VARCHAR(500) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cost_principal (principal_id, created_at),
        INDEX idx_cost_created (created_at))`);
      await db().query(`CREATE TABLE IF NOT EXISTS part21_user_invites (
        token_hash CHAR(64) PRIMARY KEY,
        user_id INT NOT NULL,
        email VARCHAR(320) NOT NULL,
        created_by VARCHAR(180) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        used_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
    })().catch(error => { ready = null; throw error; });
  }
  return ready;
}

// ── encryption of stored Nasiko logins ──────────────────────────────────────
function secretsKey(): Buffer {
  const raw = process.env.PART21_SECRETS_KEY ?? "";
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("PART21_SECRETS_KEY must be 32 bytes, base64-encoded.");
  return key;
}
export function encryptSecret(plain: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secretsKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}
export function decryptSecret(payload: string) {
  const [iv, tag, body] = payload.split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", secretsKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
}

// ── accounts ────────────────────────────────────────────────────────────────
export type AiAccount = { principalId: string; email: string | null; nasikoUserId: string; accessKey: string; accessSecret: string; agentGranted: boolean };

export async function getAiAccount(principalId: string): Promise<AiAccount | null> {
  await ensureAiTables();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_ai_accounts WHERE principal_id = ?", [principalId]);
  const row = rows[0];
  if (!row) return null;
  return { principalId, email: row.email, nasikoUserId: row.nasiko_user_id, accessKey: row.access_key, accessSecret: decryptSecret(row.secret_cipher), agentGranted: Boolean(row.agent_granted) };
}

export async function saveAiAccount(account: Omit<AiAccount, "agentGranted"> & { agentGranted?: boolean }) {
  await ensureAiTables();
  await db().query(
    `INSERT INTO part21_ai_accounts (principal_id, email, nasiko_user_id, access_key, secret_cipher, agent_granted)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE email = VALUES(email), nasiko_user_id = VALUES(nasiko_user_id), access_key = VALUES(access_key), secret_cipher = VALUES(secret_cipher), agent_granted = VALUES(agent_granted)`,
    [account.principalId, account.email, account.nasikoUserId, account.accessKey, encryptSecret(account.accessSecret), account.agentGranted ? 1 : 0],
  );
}

export async function markAgentGranted(principalId: string) {
  await db().query("UPDATE part21_ai_accounts SET agent_granted = 1 WHERE principal_id = ?", [principalId]);
}

// ── users (Part 21's own users table) ───────────────────────────────────────
export type AppUser = { id: number; openId: string; email: string | null; name: string | null; role: string; lastSignedIn: string | null; hasPassword: boolean };

export async function getUserByOpenId(openId: string): Promise<AppUser | null> {
  const [rows] = await db().query<any[]>("SELECT id, openId, email, name, role, lastSignedIn FROM users WHERE openId = ? LIMIT 1", [openId]);
  return rows[0] ? { ...rows[0], hasPassword: false } : null;
}

export async function listAppUsers(): Promise<AppUser[]> {
  await ensureAiTables();
  const [rows] = await db().query<any[]>(
    `SELECT u.id, u.openId, u.email, u.name, u.role, u.lastSignedIn, (c.userId IS NOT NULL) AS hasPassword
       FROM users u LEFT JOIN user_credentials c ON c.userId = u.id ORDER BY u.name, u.email`,
  ).catch(async () => db().query<any[]>("SELECT id, openId, email, name, role, lastSignedIn, 0 AS hasPassword FROM users ORDER BY name, email"));
  return rows.map(r => ({ id: r.id, openId: r.openId, email: r.email, name: r.name, role: r.role, lastSignedIn: r.lastSignedIn ? new Date(r.lastSignedIn).toISOString() : null, hasPassword: Boolean(r.hasPassword) }));
}

export async function createAppUser(input: { email: string; name: string; role: "user" | "admin" }): Promise<AppUser> {
  const email = input.email.trim().toLowerCase();
  const [existing] = await db().query<any[]>("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (existing[0]) throw Object.assign(new Error("A person with that email already exists."), { status: 409 });
  const openId = `local_${crypto.randomBytes(12).toString("hex")}`;
  await db().query("INSERT INTO users (openId, name, email, loginMethod, role) VALUES (?, ?, ?, 'password', ?)", [openId, input.name.trim() || email.split("@")[0], email, input.role]);
  const user = await getUserByOpenId(openId);
  if (!user) throw new Error("The person could not be created.");
  return user;
}

export async function updateAppUser(id: number, input: { name?: string; role?: "user" | "admin" }) {
  const sets: string[] = []; const values: unknown[] = [];
  if (typeof input.name === "string") {
    const name = input.name.trim();
    if (!name || name.length > 120) throw Object.assign(new Error("Enter a name of 1 to 120 characters."), { status: 400 });
    sets.push("name = ?"); values.push(name);
  }
  if (input.role === "user" || input.role === "admin") {
    if (input.role === "user") {
      const [admins] = await db().query<any[]>("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND id <> ?", [id]);
      if (Number(admins[0]?.n ?? 0) === 0) throw Object.assign(new Error("At least one administrator must remain."), { status: 400 });
    }
    sets.push("role = ?"); values.push(input.role);
  }
  if (!sets.length) throw Object.assign(new Error("Nothing to change."), { status: 400 });
  values.push(id);
  const [result] = await db().query<any>(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, values);
  if (!result?.affectedRows) throw Object.assign(new Error("That person was not found."), { status: 404 });
}

// ── invitations ─────────────────────────────────────────────────────────────
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export async function createInvite(user: { id: number; email: string }, createdBy: string, days = 7) {
  await ensureAiTables();
  const token = crypto.randomBytes(24).toString("base64url");
  await db().query("UPDATE part21_user_invites SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [user.id]);
  await db().query("INSERT INTO part21_user_invites (token_hash, user_id, email, created_by, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))", [hashToken(token), user.id, user.email, createdBy, days]);
  return token;
}

/** Returns the invited user and marks the invite used, or null when invalid/expired/used. */
export async function consumeInvite(token: string, email: string): Promise<{ userId: number } | null> {
  await ensureAiTables();
  const [rows] = await db().query<any[]>("SELECT user_id, email FROM part21_user_invites WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()", [hashToken(token)]);
  const row = rows[0];
  if (!row || String(row.email).toLowerCase() !== email.toLowerCase()) return null;
  await db().query("UPDATE part21_user_invites SET used_at = NOW() WHERE token_hash = ?", [hashToken(token)]);
  return { userId: Number(row.user_id) };
}

// ── simple settings ────────────────────────────────────────────────────────
export async function getSetting<T>(key: string): Promise<T | null> {
  await ensureAiTables();
  const [rows] = await db().query<any[]>("SELECT value FROM part21_app_settings WHERE setting_key = ?", [key]);
  if (!rows[0]) return null;
  const raw = rows[0].value;
  if (typeof raw !== "string") return raw as T;
  // A JSON column comes back already decoded, so a stored string arrives as plain text.
  try { return JSON.parse(raw) as T; } catch { return raw as unknown as T; }
}
export async function setSetting(key: string, value: unknown, actor: string) {
  await ensureAiTables();
  await db().query("INSERT INTO part21_app_settings (setting_key, value, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)", [key, JSON.stringify(value), actor]);
}

// ── company key setting ─────────────────────────────────────────────────────
const COMPANY_FALLBACK = "ai.company_key_fallback";
export async function getCompanyFallback(): Promise<boolean> {
  await ensureAiTables();
  const [rows] = await db().query<any[]>("SELECT value FROM part21_app_settings WHERE setting_key = ?", [COMPANY_FALLBACK]);
  if (!rows[0]) return false;
  const value = typeof rows[0].value === "string" ? JSON.parse(rows[0].value) : rows[0].value;
  return value === true;
}
export async function setCompanyFallback(enabled: boolean, actor: string) {
  await ensureAiTables();
  await db().query("INSERT INTO part21_app_settings (setting_key, value, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)", [COMPANY_FALLBACK, JSON.stringify(Boolean(enabled)), actor]);
}

// ── usage ledger ────────────────────────────────────────────────────────────
export type UsageRecord = { principalId: string; actor: string | null; email: string | null; feature: string; provider: string | null; model: string | null; promptTokens: number; completionTokens: number; costUsd: number | null; paidBy: "personal" | "company"; succeeded: boolean; error?: string | null };

export async function recordUsage(record: UsageRecord) {
  try {
    await ensureAiTables();
    await db().query(
      `INSERT INTO part21_ai_cost_ledger (principal_id, actor, email, feature, provider, model, prompt_tokens, completion_tokens, cost_usd, paid_by, succeeded, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [record.principalId, record.actor, record.email, record.feature.slice(0, 120), record.provider, record.model, record.promptTokens, record.completionTokens, record.costUsd, record.paidBy, record.succeeded ? 1 : 0, record.error ? record.error.slice(0, 500) : null],
    );
  } catch (error) {
    console.warn("[AI usage] could not record usage:", error instanceof Error ? error.message : error);
  }
}

export async function usageReport(input: { from: Date; to: Date; principalId?: string }) {
  await ensureAiTables();
  const params: unknown[] = [input.from, input.to];
  const scope = input.principalId ? " AND principal_id = ?" : "";
  if (input.principalId) params.push(input.principalId);
  const [byPerson] = await db().query<any[]>(
    `SELECT principal_id, MAX(actor) AS actor, MAX(email) AS email, paid_by,
            COUNT(*) AS calls, SUM(succeeded = 0) AS failed,
            SUM(prompt_tokens) AS prompt_tokens, SUM(completion_tokens) AS completion_tokens,
            SUM(COALESCE(cost_usd, 0)) AS cost_usd, MAX(created_at) AS last_used
       FROM part21_ai_cost_ledger WHERE created_at >= ? AND created_at < ?${scope}
      GROUP BY principal_id, paid_by ORDER BY cost_usd DESC`, params);
  const [byModel] = await db().query<any[]>(
    `SELECT COALESCE(provider, '') AS provider, COALESCE(model, '') AS model, COUNT(*) AS calls,
            SUM(prompt_tokens) AS prompt_tokens, SUM(completion_tokens) AS completion_tokens, SUM(COALESCE(cost_usd, 0)) AS cost_usd
       FROM part21_ai_cost_ledger WHERE created_at >= ? AND created_at < ?${scope} AND succeeded = 1
      GROUP BY provider, model ORDER BY cost_usd DESC`, params);
  const [byFeature] = await db().query<any[]>(
    `SELECT feature, COUNT(*) AS calls, SUM(COALESCE(cost_usd, 0)) AS cost_usd
       FROM part21_ai_cost_ledger WHERE created_at >= ? AND created_at < ?${scope} AND succeeded = 1
      GROUP BY feature ORDER BY cost_usd DESC`, params);
  const [recent] = await db().query<any[]>(
    `SELECT created_at, principal_id, actor, email, feature, provider, model, prompt_tokens, completion_tokens, cost_usd, paid_by, succeeded, error
       FROM part21_ai_cost_ledger WHERE created_at >= ? AND created_at < ?${scope} ORDER BY created_at DESC LIMIT 500`, params);
  const num = (v: unknown) => Number(v ?? 0);
  return {
    byPerson: byPerson.map(r => ({ principalId: r.principal_id, actor: r.actor, email: r.email, paidBy: r.paid_by, calls: num(r.calls), failed: num(r.failed), promptTokens: num(r.prompt_tokens), completionTokens: num(r.completion_tokens), costUsd: num(r.cost_usd), lastUsed: r.last_used ? new Date(r.last_used).toISOString() : null })),
    byModel: byModel.map(r => ({ provider: r.provider || null, model: r.model || null, calls: num(r.calls), promptTokens: num(r.prompt_tokens), completionTokens: num(r.completion_tokens), costUsd: num(r.cost_usd) })),
    byFeature: byFeature.map(r => ({ feature: r.feature, calls: num(r.calls), costUsd: num(r.cost_usd) })),
    recent: recent.map(r => ({ at: new Date(r.created_at).toISOString(), principalId: r.principal_id, actor: r.actor, email: r.email, feature: r.feature, provider: r.provider, model: r.model, promptTokens: num(r.prompt_tokens), completionTokens: num(r.completion_tokens), costUsd: r.cost_usd == null ? null : num(r.cost_usd), paidBy: r.paid_by, succeeded: Boolean(r.succeeded), error: r.error })),
  };
}
