/**
 * Engineering settings that are NOT from 10 CFR Part 21 and never decide compliance.
 *
 * Each has a documented starting value, a range, the reason it exists and where it belongs.
 * An administrator can change it on the Admin screen; every change needs a reason and is kept
 * in an append-only history (who, when, old value, new value, why).
 *
 * Part 21 clocks and gates are not here: they come from the regulation and the case engine.
 */
import { getSetting, setSetting } from "./ai-accounts";

export type RuntimeSettingKey =
  | "tokenops.answer_max_tokens" | "tokenops.reask_min_words" | "tokenops.advisor_max_tokens"
  | "tokenops.regulation_excerpts" | "tokenops.regulation_excerpt_chars"
  | "precedent.min_score"
  | "evidence.max_file_mb" | "evidence.max_audit_mb" | "evidence.max_person_daily_mb" | "evidence.max_person_daily_files"
  | "orchestration.max_restarts" | "orchestration.stale_minutes";

export type RuntimeSettingDefinition = {
  key: RuntimeSettingKey; group: "TokenOps" | "Precedent" | "Evidence storage" | "Orchestration";
  label: string; unit: string; initial: number; min: number; max: number;
  why: string; belongsIn: string;
};

export const runtimeSettingCatalog: RuntimeSettingDefinition[] = [
  { key: "tokenops.answer_max_tokens", group: "TokenOps", label: "Longest AI answer", unit: "tokens", initial: 1200, min: 200, max: 8000, why: "Caps the cost of one grounded answer.", belongsIn: "App (per-call cap). Nasiko tracks the resulting spend per agent in its FinOps view." },
  { key: "tokenops.reask_min_words", group: "TokenOps", label: "Ask again when an answer is shorter than", unit: "words", initial: 120, min: 0, max: 1000, why: "A thin narrative is asked for once more, which costs a second call. 0 turns the second call off.", belongsIn: "App (writing rule, not a compliance rule)." },
  { key: "tokenops.advisor_max_tokens", group: "TokenOps", label: "Longest voice-advisor answer", unit: "tokens", initial: 700, min: 100, max: 4000, why: "Spoken answers are kept short.", belongsIn: "App (per-call cap)." },
  { key: "tokenops.regulation_excerpts", group: "TokenOps", label: "Regulation excerpts per question", unit: "excerpts", initial: 4, min: 1, max: 20, why: "How many eCFR provisions go into one prompt.", belongsIn: "App (prompt size)." },
  { key: "tokenops.regulation_excerpt_chars", group: "TokenOps", label: "Length of each regulation excerpt", unit: "characters", initial: 700, min: 200, max: 6000, why: "Longer excerpts cost more tokens per question.", belongsIn: "App (prompt size)." },
  { key: "precedent.min_score", group: "Precedent", label: "Similarity needed to show an earlier finding", unit: "points", initial: 2, min: 1, max: 10, why: "A shared title word scores 2, same severity or owner 1 each. The score is shown next to every match.", belongsIn: "App (display rule; a person judges relevance)." },
  { key: "evidence.max_file_mb", group: "Evidence storage", label: "Largest evidence file", unit: "MB", initial: 10, min: 1, max: 200, why: "Storage safety.", belongsIn: "App (per tenant)." },
  { key: "evidence.max_audit_mb", group: "Evidence storage", label: "Evidence per audit", unit: "MB", initial: 250, min: 10, max: 20000, why: "Storage safety.", belongsIn: "App (per tenant)." },
  { key: "evidence.max_person_daily_mb", group: "Evidence storage", label: "Uploads per person per day", unit: "MB", initial: 50, min: 5, max: 5000, why: "Abuse and runaway-script protection.", belongsIn: "App (per tenant)." },
  { key: "evidence.max_person_daily_files", group: "Evidence storage", label: "Files per person per day", unit: "files", initial: 100, min: 10, max: 10000, why: "Abuse and runaway-script protection.", belongsIn: "App (per tenant)." },
  { key: "orchestration.max_restarts", group: "Orchestration", label: "Restarts of a stuck Dify flow", unit: "restarts", initial: 5, min: 0, max: 20, why: "The app restarts a failed or stale Dify flow this many times, then a person must look.", belongsIn: "App's Dify runner. Dify itself doesn't restart flows, so it can't live in Dify." },
  { key: "orchestration.stale_minutes", group: "Orchestration", label: "A Dify flow counts as stuck after", unit: "minutes", initial: 10, min: 2, max: 240, why: "How long a running flow may go quiet before it is restarted.", belongsIn: "App's Dify runner." },
];

const byKey = new Map(runtimeSettingCatalog.map(d => [d.key, d]));
const PREFIX = "runtime.";
const HISTORY = "runtime.history";
const cache = new Map<string, { value: number; at: number }>();
const TTL_MS = 30_000;

export type RuntimeSettingChange = { key: RuntimeSettingKey; from: number; to: number; by: string; at: string; reason: string };

export async function getRuntimeSetting(key: RuntimeSettingKey): Promise<number> {
  const def = byKey.get(key);
  if (!def) throw new Error(`Unknown setting ${key}.`);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  // Unit tests run without a database, so nothing could have been changed there. Anywhere else a
  // missing database is an error, not a reason to use the starting value.
  if (!process.env.DATABASE_URL && process.env.VITEST) return def.initial;
  const stored = await getSetting<number>(PREFIX + key);
  const value = typeof stored === "number" && Number.isFinite(stored) ? stored : def.initial;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function listRuntimeSettings() {
  const history = (await getSetting<RuntimeSettingChange[]>(HISTORY)) ?? [];
  const settings = await Promise.all(runtimeSettingCatalog.map(async def => {
    const stored = await getSetting<number>(PREFIX + def.key);
    const changed = typeof stored === "number";
    const last = [...history].reverse().find(h => h.key === def.key) ?? null;
    return { ...def, value: changed ? stored : def.initial, source: changed ? "set by an administrator" : "starting value (not yet reviewed)", lastChange: last };
  }));
  return { settings, history: history.slice(-50).reverse() };
}

export async function updateRuntimeSetting(key: string, raw: unknown, reason: unknown, actor: string) {
  const def = byKey.get(key as RuntimeSettingKey);
  if (!def) throw Object.assign(new Error(`Unknown setting ${key}.`), { status: 404 });
  const value = Number(raw);
  if (!Number.isInteger(value) || value < def.min || value > def.max) throw Object.assign(new Error(`${def.label} must be a whole number from ${def.min} to ${def.max} ${def.unit}.`), { status: 400 });
  const why = String(reason ?? "").trim();
  if (why.length < 5) throw Object.assign(new Error("Say why you're changing it (at least a few words); the reason is kept with the change."), { status: 400 });
  const from = await getRuntimeSetting(def.key);
  await setSetting(PREFIX + def.key, value, actor);
  const history = (await getSetting<RuntimeSettingChange[]>(HISTORY)) ?? [];
  history.push({ key: def.key, from, to: value, by: actor, at: new Date().toISOString(), reason: why.slice(0, 500) });
  await setSetting(HISTORY, history.slice(-1000), actor);
  cache.delete(def.key);
  return listRuntimeSettings();
}

export const mb = (n: number) => n * 1024 * 1024;
