import { getRuntimeSetting } from "./runtime-settings";
// Runs Part 21 case flows in Dify. Dify holds the visual flow (which stage comes next, which skill or
// agent runs, who is waited for); the app holds the records and enforces every Part 21 rule.
// People only work in the app: when a case changes, the app tells the waiting Dify run that the stage
// it was waiting for is done, and the run moves on and checks the case status through MCP.
//
// Connection settings (Dify's address, the flow's API key, the token Dify uses) live in dify-settings.ts,
// set by an administrator under People & AI → Dify.
import crypto from "node:crypto";
import { getDomainRecordEnvelopeScoped, writeDomainRecordWithEvent, listDomainRecords } from "./domain-store";
import type { AssurancePrincipal } from "./access-control";

const USER = "part21-app";
const SYSTEM: AssurancePrincipal = { id: "system:dify-runner", actor: "Dify flow runner", roleIds: ["admin"], auditIds: [], access: "make_changes", isAdmin: true, qualified: false };
let cfg = { url: "", key: "", at: 0 };
async function refreshConfig() {
  if (Date.now() - cfg.at < 30_000) return cfg;
  const s = await import("./dify-settings");
  cfg = { url: await s.difyUrl(), key: await s.difyFlowKey().catch(() => ""), at: Date.now() };
  return cfg;
}
const base = () => cfg.url;
const key = () => cfg.key;
// Dify's API serves a limited number of connections at once, and a flow step holds one while the
// stream runs. Every call goes through this gate (a few at a time) with a time limit, and a dropped
// connection is retried a couple of times before the run is marked failed.
const MAX_CONCURRENT = Math.max(1, Number(process.env.DIFY_MAX_CONCURRENT ?? 4));
let active = 0;
const waiters: (() => void)[] = [];
async function gate<T>(work: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>(resolve => waiters.push(resolve));
  active++;
  try { return await work(); } finally { active--; waiters.shift()?.(); }
}
const TRANSIENT = /fetch failed|timed? ?out|aborted|ECONN|socket|EPIPE|network|terminated|UND_ERR/i;
export const isTransient = (message?: string) => Boolean(message && TRANSIENT.test(message));
/** A flow is repaired at most this many times; after that it waits for a person (shown on the flows pages). */
/** A run left "running" for 10 minutes was cut off (a restart or a lost connection). */
// Restart count and the stuck-flow time are administrator settings (Admin → Engineering settings).
const isStale = (r: { status: string; updatedAt: string }, staleMinutes: number) => r.status === "running" && Date.now() - Date.parse(r.updatedAt) > staleMinutes * 60_000;
async function difyFetch(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await fetch(`${base()}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) }); }
    catch (error) { last = error; if (!isTransient((error as Error).message) && (error as Error).name !== "TimeoutError") throw error; await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); }
  }
  throw last;
}
const authJson = () => ({ authorization: `Bearer ${key()}`, "content-type": "application/json" });

export async function difyConfiguredAsync() { await refreshConfig(); return Boolean(cfg.url && cfg.key); }
export const difyConfigured = () => Boolean(cfg.url && cfg.key);

/** Stage groups the flow waits on, one Human Input node ("wait_<group>") each. */
export function stageGroup(stage: string): string {
  if (stage === "awaiting_screening") return "screening";
  if (stage === "evaluation" || stage === "discovery_check") return "evaluation";
  if (["engineering_propose", "qa_coapprove", "closure", "late_evaluation"].includes(stage)) return "qa_review";
  if (stage === "officer_reversal") return "officer_routing";
  if (["engineering_recommend", "qa_route", "officer_sign"].includes(stage)) return "officer_routing";
  if (stage.startsWith("nrc_initial")) return "nrc_initial";
  if (stage.startsWith("nrc_written")) return "nrc_written";
  if (stage.startsWith("referral")) return "referral";
  return "done";
}

type DifyRun = { restarts?: number; id: string; auditId: string; caseId?: string; observationId?: string; runId?: string; status: "running" | "waiting" | "finished" | "failed"; waitingFor?: string; formToken?: string; nodeId?: string; startedAt: string; updatedAt: string; log: { at: string; event: string; detail?: string }[]; outputs?: unknown; error?: string };
const RECORD = "dify_case_run";

async function loadRun(auditId: string, id: string) { return getDomainRecordEnvelopeScoped<DifyRun>(RECORD, id, auditId); }
async function saveRun(run: DifyRun, expected: number, event: string) {
  run.updatedAt = new Date().toISOString();
  run.log = [...run.log, { at: run.updatedAt, event, ...(run.waitingFor ? { detail: run.waitingFor } : {}) }].slice(-60);
  await writeDomainRecordWithEvent(
    { recordType: RECORD, recordId: run.id, auditId: run.auditId, payload: run as unknown as Record<string, unknown> },
    { expectedRevision: expected, actor: SYSTEM.id },
    { id: `EVT-${crypto.randomUUID()}`, type: `dify.${event}`, actor: SYSTEM.actor, auditId: run.auditId, entityId: run.id, payload: { runId: run.runId, waitingFor: run.waitingFor ?? null, status: run.status } }
  );
}

/** Reads a Dify event stream until the run pauses for a person or ends. */
async function readStream(res: Response, run: DifyRun) {
  if (!res.ok || !res.body) throw new Error(`Dify answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let paused = false;
  run.formToken = undefined;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith("data:")) continue;
        let event: any;
        try { event = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (event.workflow_run_id && !run.runId) run.runId = event.workflow_run_id;
        if (event.event === "human_input_required") {
          run.formToken = event.data?.form_token ?? undefined;
          run.nodeId = event.data?.node_id;
          run.waitingFor = String(event.data?.node_id ?? "").replace(/^wait_/, "").replace(/__.*$/, "") || event.data?.node_title;
          run.status = "waiting";
        }
        if (event.event === "workflow_paused") paused = true;
        if (event.event === "workflow_finished") {
          run.status = event.data?.status === "succeeded" ? "finished" : "failed";
          run.outputs = event.data?.outputs;
          run.error = event.data?.error ?? undefined;
          run.waitingFor = undefined;
          run.formToken = undefined;
        }
        if (event.event === "error") { run.status = "failed"; run.error = String(event.message ?? "Dify error"); }
      }
      if (paused || run.status === "finished" || run.status === "failed") break;
    }
  } finally { await reader.cancel().catch(() => undefined); }
  if (run.status === "waiting" && !run.formToken) { run.status = "failed"; run.error = "The flow paused without a form token for the app."; }
}

/** Grants Dify's integration token the audit, with an engineering role (reads, captures, drafts; never decides). */
async function ensureDifyGrant(auditId: string) {
  const principalId = await (await import("./dify-settings")).difyTokenPrincipalId();
  if (!principalId) throw new Error("Dify's token hasn't been created yet (People & AI → Dify).");
  const grants = await listDomainRecords<any>("access_grant");
  if (grants.some(g => g.active && g.principalId === principalId && g.auditId === auditId)) return;
  const { issueAccessGrant } = await import("./access-control");
  await issueAccessGrant({ principalId, auditId, roleIds: ["engineering"], access: "make_changes" } as any, SYSTEM);
}

const queues = new Map<string, Promise<unknown>>();
function serial<T>(id: string, work: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => undefined).then(work);
  // The stored copy is only for ordering; its rejection is handled by the caller of next.
  const tracked: Promise<unknown> = next.catch(() => undefined).finally(() => { if (queues.get(id) === tracked) queues.delete(id); });
  queues.set(id, tracked);
  return next;
}

/** Starts the case flow for a new observation (NCR) or an existing case. */
export async function startCaseFlow(auditId: string, ref: { caseId?: string; observationId?: string }, reason: string) {
  if (!(await difyConfiguredAsync())) return null;
  const id = ref.caseId ?? `obs-${ref.observationId}`;
  return serial(id, () => startUnlocked(auditId, ref, reason));
}

async function startUnlocked(auditId: string, ref: { caseId?: string; observationId?: string }, reason: string) {
  const id = ref.caseId ?? `obs-${ref.observationId}`;
  {
    const existing = await loadRun(auditId, id);
    if (existing && ["running", "waiting"].includes(existing.payload.status)) return existing.payload;
    await ensureDifyGrant(auditId);
    const now = new Date().toISOString();
    const run: DifyRun = { id, auditId, caseId: ref.caseId, observationId: ref.observationId, status: "running", startedAt: now, updatedAt: now, log: [{ at: now, event: "start_requested", detail: reason }] };
    try {
      await gate(async () => {
        const res = await difyFetch("/v1/workflows/run", { method: "POST", headers: authJson(), body: JSON.stringify({ inputs: { auditId, caseId: ref.caseId ?? "", observationId: ref.observationId ?? "" }, response_mode: "streaming", user: USER }) }, 180_000);
        await readStream(res, run);
      });
    } catch (error) { run.status = "failed"; run.error = (error as Error).message; }
    await saveRun(run, existing?.revision ?? 0, run.status === "waiting" ? "waiting" : run.status);
    if (run.status === "waiting" && run.caseId) await advanceUnlocked(auditId, id);
    return run;
  }
}

/** After a case changes: release every wait step whose stage is finished, then follow the flow to its next wait. */
export async function advanceCaseFlow(auditId: string, caseId: string) {
  if (!(await difyConfiguredAsync())) return null;
  return serial(caseId, () => advanceUnlocked(auditId, caseId)).catch(error => { console.warn("[dify] advance failed", caseId, (error as Error).message); return null; });
}

async function currentGroup(auditId: string, caseId: string) {
  const { caseWorkView } = await import("./part21-hitl");
  const { nextStep } = await import("./part21-case-tools");
  return stageGroup(nextStep(await caseWorkView(auditId, caseId, SYSTEM)).stage);
}

async function advanceUnlocked(auditId: string, caseId: string) {
  for (let step = 0; step < 10; step++) {
    const envelope = await loadRun(auditId, caseId);
    if (!envelope) return null;
    const run = { ...envelope.payload };
    const [maxRestarts, staleMinutes] = await Promise.all([getRuntimeSetting("orchestration.max_restarts"), getRuntimeSetting("orchestration.stale_minutes")]);
    const restartable = (run.restarts ?? 0) < maxRestarts && ((run.status === "finished" && (await currentGroup(auditId, caseId)) !== "done") || run.status === "failed" || isStale(run, staleMinutes));
    if (restartable) {
      // The flow ended on a branch that no longer fits the case (a decision changed later): run it again.
      const restarts = (run.restarts ?? 0) + 1;
      await saveRun({ ...run, status: "failed", error: "Restarted: the case changed after the flow chose its path." }, envelope.revision, "superseded");
      const fresh = await loadRun(auditId, caseId);
      const next: DifyRun = { id: caseId, auditId, caseId, status: "running", restarts, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), log: [] };
      try {
        await gate(async () => {
          const res = await difyFetch("/v1/workflows/run", { method: "POST", headers: authJson(), body: JSON.stringify({ inputs: { auditId, caseId, observationId: "" }, response_mode: "streaming", user: USER }) }, 180_000);
          await readStream(res, next);
        });
      } catch (error) { next.status = "failed"; next.error = (error as Error).message; }
      await saveRun(next, fresh!.revision, "restarted");
      continue;
    }
    if (run.status !== "waiting" || !run.formToken || !run.runId) return run;
    const group = await currentGroup(auditId, caseId);
    if (group === run.waitingFor) return run; // still that stage's turn
    const released = run.waitingFor;
    try {
      await gate(async () => {
        const submit = await difyFetch(`/v1/form/human_input/${encodeURIComponent(run.formToken!)}`, { method: "POST", headers: authJson(), body: JSON.stringify({ action: "continue", inputs: {}, user: USER }) }, 30_000);
        if (!submit.ok) {
          const body = await submit.text().catch(() => "");
          // Already released (by an earlier call that lost its answer): carry on reading the run.
          if (!(submit.status === 412 && body.includes("human_input_form_submitted"))) throw new Error(`Resuming the flow failed: ${submit.status} ${body.slice(0, 200)}`);
        }
        run.status = "running";
        const events = await difyFetch(`/v1/workflow/${encodeURIComponent(run.runId!)}/events?user=${USER}&include_state_snapshot=false`, { headers: { authorization: `Bearer ${key()}` } }, 180_000);
        await readStream(events, run);
      });
    } catch (error) {
      if ((run.status as string) !== "running") { run.error = (error as Error).message; if (isTransient(run.error)) return run; run.status = "failed"; await saveRun(run, envelope.revision, "failed"); return run; }
      run.status = "failed"; run.error = (error as Error).message;
    }
    await saveRun(run, envelope.revision, (run.status as string) === "waiting" ? `released_${released}` : run.status);
  }
  return null;
}

/** When QA screens an observation into a case, the observation's run becomes the case's run. */
export async function linkObservationRun(auditId: string, observationId: string, caseId: string) {
  if (!(await difyConfiguredAsync())) return;
  const obsId = `obs-${observationId}`;
  // Wait for the observation's flow to finish starting before moving it to the case.
  await (queues.get(obsId) ?? Promise.resolve()).catch(() => undefined);
  await serial(caseId, async () => {
    const envelope = await loadRun(auditId, obsId);
    if (!envelope || !["running", "waiting"].includes(envelope.payload.status)) {
      // No flow for the observation (Dify connected later, or it failed): start one for the case.
      if (!(await loadRun(auditId, caseId))) await startUnlocked(auditId, { caseId }, "case opened");
      return;
    }
    const existing = await loadRun(auditId, caseId);
    if (existing) return;
    const run: DifyRun = { ...envelope.payload, id: caseId, caseId };
    await saveRun(run, 0, "linked_to_case");
    const closed: DifyRun = { ...envelope.payload, status: "finished", formToken: undefined, waitingFor: undefined };
    await saveRun(closed, envelope.revision, "moved_to_case");
    await advanceUnlocked(auditId, caseId);
  });
}

export async function caseFlowStatus(auditId: string, caseId: string) {
  await refreshConfig();
  const envelope = await loadRun(auditId, caseId);
  if (!envelope) return null;
  const { formToken: _hidden, ...rest } = envelope.payload;
  const caseGroup = await currentGroup(auditId, caseId).catch(() => null);
  return { ...rest, caseGroup, inStep: rest.status === "finished" ? caseGroup === "done" : rest.status === "waiting" ? rest.waitingFor === caseGroup : false, difyUrl: (process.env.DIFY_PUBLIC_URL ?? "").replace(/\/$/, "") || null, difyLogsUrl: process.env.DIFY_PUBLIC_URL && process.env.DIFY_FLOW_APP_ID ? `${process.env.DIFY_PUBLIC_URL.replace(/\/$/, "")}/app/${process.env.DIFY_FLOW_APP_ID}/logs` : null };
}

/** The stages a case flow can pass through, in order, with the three branches after evaluation. */
export const FLOW_MAP = {
  common: ["screening", "evaluation"],
  branches: [
    { id: "closed", label: "Not reportable", steps: ["qa_review"] },
    { id: "reportable", label: "Reportable", steps: ["officer_routing", "nrc_initial", "nrc_written"] },
    { id: "referral", label: "21.21(b) referral", steps: ["referral"] },
  ],
} as const;

type FlowRow = {
  auditId: string; caseId: string; title: string | null; status: string; waitingFor: string | null; caseGroup: string | null; inStep: boolean;
  visited: string[]; branch: string | null; runId: string | null; startedAt: string; updatedAt: string; error: string | null; restarts: number;
  recent: { at: string; event: string; detail?: string }[];
};

const clip = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);

/** Every case flow for the given audits (all audits when none are given), newest change first. */
export async function listCaseFlows(auditIds?: string[]): Promise<FlowRow[]> {
  await refreshConfig();
  const { PART21_CASE_RECORD } = await import("./part21-case");
  const { listAudits } = await import("./domain-store");
  const scopes: string[] = auditIds ?? (await listAudits() as any[]).map(a => a.auditId ?? a.id ?? a.recordId).filter(Boolean);
  const rows: FlowRow[] = [];
  for (const scope of scopes) {
    const all = await listDomainRecords<DifyRun>(RECORD, scope);
    // Observations not yet screened have a flow too: it waits for QA screening, then moves to the case.
    const waitingObs = all.filter(r => !r.caseId && r.observationId && (r.status === "waiting" || r.status === "running"));
    if (waitingObs.length) {
      const obs = new Map((await listDomainRecords<any>("observation", scope)).map(o => [o.id, o]));
      for (const r of waitingObs) {
        const o = obs.get(r.observationId!);
        if (o?.status === "screened") continue;
        rows.push({
          auditId: r.auditId, caseId: `Observation ${r.observationId}`, title: o ? `Reported: ${clip(String(o.text ?? ""), 140)}` : null, status: r.status,
          waitingFor: r.status === "waiting" ? r.waitingFor ?? null : null, caseGroup: "screening", inStep: r.status === "running" || r.waitingFor === "screening",
          visited: r.waitingFor ? [r.waitingFor] : [], branch: null, runId: r.runId ?? null, startedAt: r.startedAt, updatedAt: r.updatedAt, error: r.error ?? null, restarts: r.restarts ?? 0,
          recent: (r.log ?? []).slice(-6).reverse(),
        });
      }
    }
    const runs = all.filter(r => r.caseId);
    if (!runs.length) continue;
    const titles = new Map<string, string>();
    const audits = [...new Set(runs.map(r => r.auditId))];
    for (const a of audits) for (const c of await listDomainRecords<any>(PART21_CASE_RECORD, a)) titles.set(`${a}/${c.caseId}`, c.title ?? null);
    for (const r of runs) {
      const caseGroup = await currentGroup(r.auditId, r.caseId!).catch(() => null);
      const visited = [...new Set([...(r.log ?? []).map(l => l.detail).filter((d): d is string => Boolean(d)), ...(r.waitingFor ? [r.waitingFor] : [])])];
      const branch = FLOW_MAP.branches.find(b => b.steps.some(s => visited.includes(s) || s === caseGroup))?.id ?? null;
      rows.push({
        auditId: r.auditId, caseId: r.caseId!, title: titles.get(`${r.auditId}/${r.caseId}`) ?? null, status: r.status,
        waitingFor: r.status === "waiting" ? r.waitingFor ?? null : null, caseGroup,
        inStep: r.status === "finished" ? caseGroup === "done" : r.status === "waiting" ? r.waitingFor === caseGroup : false,
        visited, branch, runId: r.runId ?? null, startedAt: r.startedAt, updatedAt: r.updatedAt, error: r.error ?? null, restarts: r.restarts ?? 0,
        recent: (r.log ?? []).slice(-6).reverse(),
      });
    }
  }
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function difyLinks() {
  const pub = (process.env.DIFY_PUBLIC_URL ?? "").replace(/\/$/, "");
  return { dify: pub || null, logs: pub && process.env.DIFY_FLOW_APP_ID ? `${pub}/app/${process.env.DIFY_FLOW_APP_ID}/logs` : null, editor: pub && process.env.DIFY_FLOW_APP_ID ? `${pub}/app/${process.env.DIFY_FLOW_APP_ID}/workflow` : null };
}

/**
 * Every minute, put any flow that no longer matches its case back in step: a case can change by a
 * path that didn't wake its flow, or while the flow was busy. Waiting flows on another stage are
 * released; finished flows whose case is still open are restarted (advanceUnlocked does both).
 */
let sweeping = false;
export async function sweepFlowsOnce(): Promise<{ checked: number; nudged: number }> {
  if (sweeping || !(await difyConfiguredAsync())) return { checked: 0, nudged: 0 };
  sweeping = true;
  let checked = 0, nudged = 0;
  const work: (() => Promise<unknown>)[] = [];
  try {
    const { listAudits } = await import("./domain-store");
    const [maxRestarts, staleMinutes] = await Promise.all([getRuntimeSetting("orchestration.max_restarts"), getRuntimeSetting("orchestration.stale_minutes")]);
    for (const a of (await listAudits()) as any[]) {
      const auditId = a.auditId ?? a.id;
      if (!auditId) continue;
      const runs = await listDomainRecords<DifyRun>(RECORD, auditId);
      for (const r of runs) {
        if (!r.caseId || (r.status === "running" && !isStale(r, staleMinutes))) continue;
        if ((r.restarts ?? 0) >= maxRestarts && r.status !== "waiting") continue;
        checked++;
        const group = await currentGroup(auditId, r.caseId).catch(() => null);
        if (!group) continue;
        const inStep = r.status === "finished" ? group === "done" : r.status === "waiting" ? r.waitingFor === group : false;
        if (inStep) continue;
        nudged++;
        work.push(() => advanceCaseFlow(auditId, r.caseId!));
      }
      // An open case with no flow at all (its start or link was lost): start one.
      const { PART21_CASE_RECORD } = await import("./part21-case");
      const withRun = new Set(runs.map(r => r.caseId).filter(Boolean));
      for (const c of await listDomainRecords<any>(PART21_CASE_RECORD, auditId)) {
        if (c.closure || withRun.has(c.caseId)) continue;
        checked++; nudged++;
        work.push(() => startCaseFlow(auditId, { caseId: c.caseId }, "flow missing: started by the sweep"));
      }
    }
    // Several flows at once; the Dify gate still limits how many calls reach Dify together.
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT * 2, work.length) }, async () => {
      while (next < work.length) { const job = work[next++]; await job().catch(error => console.warn("[dify] sweep item failed", (error as Error).message)); }
    }));
  } finally { sweeping = false; }
  if (nudged) console.info(`[dify] sweep: ${nudged} of ${checked} flows put back in step`);
  return { checked, nudged };
}
export function startFlowSweeper(everyMs = 60_000) {
  const t = setInterval(() => { void sweepFlowsOnce().catch(error => console.warn("[dify] sweep failed", (error as Error).message)); }, everyMs);
  t.unref?.();
}
