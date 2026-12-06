/**
 * Dify case flow backups, and a check that the published flow is still the one the app defines.
 *
 * Dify exports and imports apps only through a signed-in account (its console API), not with the case
 * flow key, so an administrator saves a dedicated Dify account here (password stored encrypted). The
 * app then exports the case flow daily and whenever it changes, keeps the last 5 copies, and can
 * restore one: it imports the copy over the same Dify app and publishes it.
 */
import crypto from "node:crypto";
import zlib from "node:zlib";
import { decryptSecret, encryptSecret, getSetting, setSetting } from "./ai-accounts";
// @ts-ignore: plain ES module shared with the browser sync script
import { buildCaseFlow } from "../scripts/dify/case-flow.mjs";

const ACCOUNT = "dify.backup.account";
const BACKUPS = "dify.backups";
const KEEP = 5;
type Account = { email: string; passwordCipher: string; savedAt: string; savedBy: string; lastLoginOk?: boolean; lastLoginAt?: string; lastError?: string };
export type Backup = { id: string; at: string; reason: string; by: string; sha256: string; bytes: number; yaml: string };

const appId = () => process.env.DIFY_FLOW_APP_ID ?? "";
async function base() { return (await import("./dify-settings")).difyUrl(); }
async function account() { return getSetting<Account>(ACCOUNT).catch(() => null); }

export async function saveBackupAccount(input: { email?: unknown; password?: unknown; remove?: unknown }, actor: string) {
  if (input.remove) { await setSetting(ACCOUNT, null, actor); return { saved: false }; }
  const email = String(input.email ?? "").trim();
  const password = String(input.password ?? "");
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw Object.assign(new Error("Enter the Dify account's email."), { status: 400 });
  if (!password) throw Object.assign(new Error("Enter the Dify account's password."), { status: 400 });
  const next: Account = { email, passwordCipher: encryptSecret(password), savedAt: new Date().toISOString(), savedBy: actor };
  await setSetting(ACCOUNT, next, actor);
  session = null;
  const probe = await consoleCall("GET", `/console/api/apps/${appId()}`).then(() => ({ ok: true as const }), (error: Error) => ({ ok: false as const, error: error.message }));
  if (!probe.ok) throw Object.assign(new Error(`Saved, but Dify refused it: ${probe.error}`), { status: 400 });
  return { saved: true, email };
}

// ---- Dify console session ----
let session: { cookie: string; csrf: string; at: number } | null = null;
function cookiesFrom(res: Response) {
  const raw = (res.headers as any).getSetCookie?.() as string[] | undefined ?? [res.headers.get("set-cookie") ?? ""];
  const jar: Record<string, string> = {};
  for (const line of raw) for (const part of line.split(/,(?=\s*[\w-]+=)/)) { const [kv] = part.split(";"); const i = kv.indexOf("="); if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
  return jar;
}
async function login() {
  const a = await account();
  if (!a) throw Object.assign(new Error("No Dify account is saved for backups."), { status: 409 });
  const url = await base();
  const password = decryptSecret(a.passwordCipher);
  // Newer Dify sends the password base64-encoded; try the plain form, then that.
  let last = "";
  for (const pw of [password, Buffer.from(password).toString("base64")]) {
    const res = await fetch(`${url}/console/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: a.email, password: pw, remember_me: true }), signal: AbortSignal.timeout(15_000) });
    const jar = cookiesFrom(res);
    const body = await res.text();
    const token = jar.access_token ?? jar["__Host-access_token"];
    if (res.ok && token) {
      session = { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), csrf: jar.csrf_token ?? jar["__Host-csrf_token"] ?? "", at: Date.now() };
      await setSetting(ACCOUNT, { ...a, lastLoginOk: true, lastLoginAt: new Date().toISOString(), lastError: undefined }, "dify backups");
      return session;
    }
    last = `${res.status} ${body.slice(0, 160)}`;
  }
  await setSetting(ACCOUNT, { ...a, lastLoginOk: false, lastLoginAt: new Date().toISOString(), lastError: last }, "dify backups");
  throw new Error(`Dify sign-in failed: ${last}`);
}
async function consoleCall(method: string, path: string, body?: unknown): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!session || Date.now() - session.at > 30 * 60_000) await login();
    const res = await fetch(`${await base()}${path}`, { method, headers: { cookie: session!.cookie, "X-CSRF-Token": session!.csrf, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    if (res.status === 401 && attempt === 0) { session = null; continue; }
    const text = await res.text();
    if (!res.ok) throw new Error(`Dify ${method} ${path.split("?")[0]}: ${res.status} ${text.slice(0, 200)}`);
    try { return JSON.parse(text); } catch { return text; }
  }
}

// ---- Backups ----
export async function listBackups(): Promise<Backup[]> { return (await getSetting<Backup[]>(BACKUPS).catch(() => null)) ?? []; }
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Reads one file out of a zip (Dify 1.20 exports an app package: app.yaml plus a manifest). */
export function readZipEntry(zip: Buffer, name: string): string | null {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Dify's export isn't a readable zip.");
  const count = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) break;
    const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20);
    const nameLen = zip.readUInt16LE(at + 28), extraLen = zip.readUInt16LE(at + 30), commentLen = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const entry = zip.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    if (entry === name || entry.endsWith(`/${name}`)) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      return (method === 8 ? zlib.inflateRawSync(data) : data).toString("utf8");
    }
    at += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

async function exportYaml(): Promise<string> {
  if (!appId()) throw new Error("DIFY_FLOW_APP_ID isn't set.");
  if (!session || Date.now() - session.at > 30 * 60_000) await login();
  const res = await fetch(`${await base()}/console/api/apps/${appId()}/export?include_secret=false`, { headers: { cookie: session!.cookie, "X-CSRF-Token": session!.csrf }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Dify export: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  let yaml: string | null;
  if ((res.headers.get("content-type") ?? "").includes("json")) yaml = JSON.parse(buf.toString("utf8"))?.data ?? null;
  else yaml = readZipEntry(buf, "app.yaml");
  if (!yaml) throw new Error("Dify's export had no app.yaml.");
  return yaml;
}

/** Back up the case flow. Skips when nothing changed since the last copy, unless forced. */
export async function backupNow(reason: string, by: string, force = false) {
  const yaml = await exportYaml();
  const backups = await listBackups();
  const digest = sha(yaml);
  if (!force && backups[0]?.sha256 === digest) return { saved: false, unchanged: true, latest: backups[0] ? strip(backups[0]) : null };
  const b: Backup = { id: `DFB-${Date.now().toString(36)}`, at: new Date().toISOString(), reason, by, sha256: digest, bytes: Buffer.byteLength(yaml), yaml };
  await setSetting(BACKUPS, [b, ...backups].slice(0, KEEP), by);
  console.log(`[dify-backup] saved ${b.id} (${reason})`);
  return { saved: true, backup: strip(b) };
}
const strip = ({ yaml: _y, ...rest }: Backup) => rest;
export async function backupSummaries() { return (await listBackups()).map(strip); }

/** Restore a copy over the case flow app, then publish it. Backs up what is there first. */
export async function restoreBackup(id: string, by: string) {
  const b = (await listBackups()).find(x => x.id === id);
  if (!b) throw Object.assign(new Error("That backup no longer exists."), { status: 404 });
  await backupNow(`before restoring ${id}`, by, false).catch(error => console.warn("[dify-backup] pre-restore backup failed", (error as Error).message));
  let imported = await consoleCall("POST", "/console/api/apps/imports", { mode: "yaml-content", yaml_content: b.yaml, app_id: appId() });
  if (imported?.status === "pending" && imported?.id) imported = await consoleCall("POST", `/console/api/apps/imports/${imported.id}/confirm`);
  if (!imported || !["completed", "completed-with-warnings"].includes(imported.status)) throw new Error(`Dify didn't accept the import: ${JSON.stringify(imported).slice(0, 200)}`);
  await consoleCall("POST", `/console/api/apps/${appId()}/workflows/publish`, { marked_name: `Restored ${b.id}`, marked_comment: `Restored from the backup taken ${b.at} (${b.reason})` });
  console.log(`[dify-backup] restored ${id} by ${by}`);
  return { restored: id, at: new Date().toISOString(), status: imported.status };
}

/** Hourly: back up when the flow changed in Dify; daily: back up regardless of change. */
export async function backupTick() {
  if (!(await account()) || !appId()) return;
  const backups = await listBackups();
  const lastAt = backups[0] ? Date.parse(backups[0].at) : 0;
  const daily = Date.now() - lastAt > 24 * 3600_000;
  await backupNow(daily ? "daily" : "changed in Dify", "backup schedule", daily).catch(error => console.warn("[dify-backup] backup failed", (error as Error).message));
}
export function startBackupSchedule() {
  setTimeout(() => void backupTick(), 2 * 60_000).unref?.();
  setInterval(() => void backupTick(), 60 * 60_000).unref?.();
}

// ---- Drift and Dify's tool list ----
function fingerprint(graph: any) {
  const nodes = (graph?.nodes ?? []).map((n: any) => [n.id, n.data?.type, n.data?.tool_name ?? "", JSON.stringify((n.data?.cases ?? []).map((c: any) => [c.case_id, c.logical_operator, (c.conditions ?? []).map((x: any) => [x.variable_selector, x.comparison_operator, x.value])]))].join("|")).sort();
  const edges = (graph?.edges ?? []).map((e: any) => `${e.source}:${e.sourceHandle}>${e.target}`).sort();
  return sha(JSON.stringify({ nodes, edges }));
}
export async function flowDriftCheck(): Promise<{ ok: boolean | null; detail: string; repaired?: string }> {
  if (!(await account())) return { ok: null, detail: "Add the Dify account for backups (People & AI → Dify) so the app can compare the published flow and keep backups." };
  const published = await consoleCall("GET", `/console/api/apps/${appId()}/workflows/publish`);
  const want = fingerprint(buildCaseFlow().graph);
  const got = fingerprint(published?.graph);
  // Dify's own tool list for the app's MCP server: refresh it when the app has tools Dify hasn't listed.
  let repaired: string | undefined;
  const providers: any[] = await consoleCall("GET", "/console/api/workspaces/current/tool-providers?type=mcp");
  const part21 = providers.find(p => p.server_identifier === "part21" || p.name === "Part 21 Assurance OS");
  const { getMcpManifest } = await import("./mcp");
  const ours = ((await getMcpManifest()).tools as any[]).length;
  let toolsNote = "Dify has no Part 21 MCP server.";
  if (part21) {
    let listed = (part21.tools ?? []).length;
    if (listed < ours) {
      await consoleCall("GET", `/console/api/workspaces/current/tool-provider/mcp/update/${part21.id}`).catch(() => undefined);
      const again: any = await consoleCall("GET", `/console/api/workspaces/current/tool-provider/mcp/tools/${part21.id}`).catch(() => null);
      const now = (again?.tools ?? []).length;
      if (now > listed) repaired = `Dify's tool list was refreshed (${listed} → ${now}).`;
      listed = now || listed;
    }
    toolsNote = `Dify lists ${listed} of the app's ${ours} tools.`;
    if (listed < ours) return { ok: false, detail: `${toolsNote} Refresh it in Dify (Integrations → MCP → Part 21 → Update).`, repaired };
  } else return { ok: false, detail: toolsNote };
  if (got !== want) return { ok: false, detail: `The published case flow differs from the app's definition (published ${published?.updated_at ? new Date(Number(published.updated_at) * 1000).toISOString() : "at an unknown time"}). If that wasn't intended, restore a backup under People & AI → Dify. ${toolsNote}`, repaired };
  return { ok: true, detail: `The published flow matches the app's definition. ${toolsNote}`, repaired };
}

export async function backupStatus() {
  const a = await account();
  return { account: a ? { email: a.email, savedAt: a.savedAt, savedBy: a.savedBy, lastLoginOk: a.lastLoginOk ?? null, lastLoginAt: a.lastLoginAt ?? null, lastError: a.lastError ?? null } : null, keep: KEEP, backups: await backupSummaries(), appId: appId() || null };
}
