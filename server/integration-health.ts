/**
 * Integrations health: is everything that works with the app in step with it?
 *
 * The app is the only source of truth. Nasiko holds the agent card and the tool list it read from us,
 * and Dify holds where each case flow is. Both are derived, so this check compares them with the app
 * and, where a repair is safe and mechanical, makes it (Nasiko's tool list is refreshed; flows are put
 * back in step). What it can't repair is listed for an administrator and for the scheduled
 * self-heal run. It runs every 10 minutes and writes one "[health]" line to the log.
 */
import { getSetting, setSetting } from "./ai-accounts";

export type HealthCheck = { id: string; label: string; ok: boolean | null; detail: string; repaired?: string };
export type HealthReport = { at: string; ok: boolean; checks: HealthCheck[]; problems: string[]; selfHeal: SelfHealSchedule & { dueThisHour: boolean } };
export type SelfHealSchedule = { enabled: boolean; everyHours: number; updatedAt?: string; updatedBy?: string };

const LATEST = "health.latest";
const SCHEDULE = "selfheal.schedule";
// The scheduled task wakes at 00:51, 06:51, 12:51 and 18:51 UTC, so the choices are multiples of 6 hours.
export const SELF_HEAL_CHOICES = [6, 12, 24];

export async function selfHealSchedule(): Promise<SelfHealSchedule> {
  const s = (await getSetting<SelfHealSchedule & { paused?: boolean }>(SCHEDULE).catch(() => null)) ?? null;
  // Off unless an administrator has switched it on.
  return { enabled: s?.enabled === true, everyHours: SELF_HEAL_CHOICES.includes(Number(s?.everyHours)) ? Number(s!.everyHours) : 6, updatedAt: s?.updatedAt, updatedBy: s?.updatedBy };
}
export async function saveSelfHealSchedule(input: { enabled?: unknown; everyHours?: unknown }, actor: string) {
  const current = await selfHealSchedule();
  const everyHours = input.everyHours === undefined ? current.everyHours : Number(input.everyHours);
  if (!SELF_HEAL_CHOICES.includes(everyHours)) throw Object.assign(new Error(`Choose one of: every ${SELF_HEAL_CHOICES.join(", ")} hours.`), { status: 400 });
  const next: SelfHealSchedule = { enabled: input.enabled === undefined ? current.enabled : input.enabled === true, everyHours, updatedAt: new Date().toISOString(), updatedBy: actor };
  await setSetting(SCHEDULE, next, actor);
  return next;
}
/** The self-heal run wakes every 6 hours; it acts in the hours that are a multiple of the chosen interval (UTC). */
export function dueThisHour(s: SelfHealSchedule, now = new Date()) { return s.enabled && now.getUTCHours() % s.everyHours === 0; }

async function check(id: string, label: string, run: () => Promise<Omit<HealthCheck, "id" | "label">>): Promise<HealthCheck> {
  try { return { id, label, ...(await run()) }; }
  catch (error) { return { id, label, ok: false, detail: `The check itself failed: ${(error as Error).message}` }; }
}

let running: Promise<HealthReport> | null = null;
export function runHealthCheck(reason = "scheduled"): Promise<HealthReport> {
  running ??= runUnlocked(reason).finally(() => { running = null; });
  return running;
}

async function runUnlocked(reason: string): Promise<HealthReport> {
  const checks: HealthCheck[] = [];

  // The app's own tools, which Nasiko and Dify must both see.
  const { getMcpManifest } = await import("./mcp");
  const ours: string[] = ((await getMcpManifest()).tools as any[]).map(t => t.name);
  checks.push({ id: "app-tools", label: "The app's tools", ok: ours.length > 0, detail: `${ours.length} tools offered over MCP.` });

  checks.push(await check("nasiko", "Nasiko sees every tool", async () => {
    const n = await import("./_core/nasiko");
    if (!n.nasikoConfigured()) return { ok: null, detail: "Nasiko isn't configured for this installation." };
    const s = await n.refreshNasikoToolCatalog(`health check (${reason})`);
    const repaired = s.action && !/checked/i.test(s.action) ? `Nasiko's tool list was refreshed (${s.action}).` : undefined;
    return { ok: s.caughtUp, detail: s.caughtUp ? `${s.listed} of ${s.ours} tools listed.` : `Nasiko lists ${s.listed} of ${s.ours}; missing ${s.missing.slice(0, 8).join(", ")}${s.missing.length > 8 ? "…" : ""}.`, repaired };
  }));

  checks.push(await check("dify", "Dify is reachable and the flow key works", async () => {
    const { difyStatus } = await import("./dify-settings");
    const d = await difyStatus();
    if (!d.url) return { ok: null, detail: "Dify isn't connected." };
    if (!d.reachable) return { ok: false, detail: `Dify at ${d.url} doesn't answer.` };
    if (!d.key) return { ok: false, detail: `Dify ${d.version ?? ""} answers, but no case flow key is saved.` };
    if (!d.key.works) return { ok: false, detail: `Dify ${d.version ?? ""} answers, but it refuses the case flow key ending ${d.key.last4}.` };
    if (!d.token) return { ok: false, detail: "Dify has no token to call the app." };
    return { ok: true, detail: `Dify ${d.version} answers; the case flow key ending ${d.key.last4} works.` };
  }));

  checks.push(await check("dify-flow", "The published case flow matches the app's definition", async () => {
    const b = await import("./dify-backups");
    return b.flowDriftCheck();
  }));

  checks.push(await check("flows", "Every open case's flow is in step", async () => {
    const r = await import("./dify-runner");
    if (!(await r.difyConfiguredAsync())) return { ok: null, detail: "Case flows aren't switched on." };
    const sweep = await r.sweepFlowsOnce();
    const flows = await r.listCaseFlows();
    const out = flows.filter(f => !f.inStep && f.status !== "running");
    const repaired = sweep.nudged ? `${sweep.nudged} flow${sweep.nudged === 1 ? "" : "s"} put back in step.` : undefined;
    return { ok: out.length === 0, detail: out.length ? `${out.length} of ${flows.length} out of step: ${out.slice(0, 5).map(f => `${f.auditId}/${f.caseId} (flow ${f.status}${f.waitingFor ? ` at ${f.waitingFor}` : ""}, case at ${f.caseGroup ?? "?"})`).join("; ")}${out.length > 5 ? "…" : ""}` : `${flows.length} flows, all in step.`, repaired };
  }));

  const schedule = await selfHealSchedule();
  const problems = checks.filter(c => c.ok === false).map(c => `${c.label}: ${c.detail}`);
  const report: HealthReport = { at: new Date().toISOString(), ok: problems.length === 0, checks, problems, selfHeal: { ...schedule, dueThisHour: dueThisHour(schedule) } };
  await setSetting(LATEST, report, "health check");
  // One line the scheduled self-heal run reads from the service logs.
  console.log(`[health] ${JSON.stringify({ at: report.at, ok: report.ok, problems: report.problems, repaired: checks.filter(c => c.repaired).map(c => c.repaired), selfHeal: report.selfHeal })}`);
  return report;
}

export async function latestHealth(): Promise<HealthReport | null> { return getSetting<HealthReport>(LATEST).catch(() => null); }

export function startHealthMonitor(everyMs = 10 * 60_000) {
  const tick = () => void runHealthCheck().catch(error => console.warn("[health] check failed", (error as Error).message));
  setTimeout(tick, 60_000).unref?.();
  setInterval(tick, everyMs).unref?.();
}
