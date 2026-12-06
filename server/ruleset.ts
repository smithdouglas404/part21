/**
 * Rule-set versions for Part 21 assessments (cases).
 *
 * A rule set is everything that can change how a case is judged: the governed configuration
 * revisions (method, policy, clock policy and business calendar, regulatory baseline, ontology,
 * authorization policy, audit profile), the eCFR snapshot of Part 21 the app reads, and the
 * version of the rule engine in the code. Its id is a hash of those parts, so the same parts
 * always give the same id.
 *
 * Every case records:
 *   atOpen   the rule set in force when the case was opened (never changes),
 *   inForce  the rule set the case is judged under now,
 *   atClose  the rule set in force when it closed (never changes once set).
 *
 * Closed cases keep their version. Open cases move to a newer version only when a qualified
 * person (administrator, QA lead or responsible officer) reviews the impact analysis and
 * chooses to move them, with a reason. AI agents can run the check and the analysis; they
 * can't move a case.
 */
import crypto from "node:crypto";
import { db } from "./ai-accounts";
import { listControlledConfigurations, type ConfigurationKind } from "./config-store";
import { listSourceSnapshots } from "./regulatory-source";
import { getDomainRecordEnvelopeScoped, listAudits, listDomainRecords, writeDomainRecord } from "./domain-store";
import { appendAssuranceEvent } from "./event-store";
import { AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { part21RolesOf } from "../shared/part21-roles";
import { PART21_GATES } from "../shared/part21-process";

/** Bump when rule logic in the code changes (clocks, gates, completeness rules). */
export const RULE_ENGINE_VERSION = "2026.12.0";
export const RULE_KINDS: ConfigurationKind[] = ["method", "policy", "clock_policy", "regulatory_baseline", "ontology", "authorization_policy", "audit_profile"];
const PART21_SOURCE = "ecfr-part-21";

export type RuleSetComponent = { kind: string; configId: string; version: string; status: string; sha256: string };
export type RuleSetRef = {
  id: string; sha256: string; capturedAt: string; engine: string;
  components: RuleSetComponent[];
  regulation: { snapshotId: string; sourceAsOf: string; latestAmendedOn: string | null } | null;
  appCommit: string | null;
};
export type CaseRuleSet = {
  atOpen: RuleSetRef | null; inForce: RuleSetRef | null; atClose: RuleSetRef | null;
  history: { at: string; by: string; from: string | null; to: string; reason: string }[];
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as any)[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function build(components: RuleSetComponent[], regulation: RuleSetRef["regulation"]): RuleSetRef {
  const sorted = [...components].sort((a, b) => `${a.kind}/${a.configId}`.localeCompare(`${b.kind}/${b.configId}`));
  const sha256 = crypto.createHash("sha256").update(canonical({ engine: RULE_ENGINE_VERSION, components: sorted.map(({ kind, configId, version, sha256 }) => ({ kind, configId, version, sha256 })), regulation: regulation && { snapshotId: regulation.snapshotId } })).digest("hex");
  return { id: `RS-${sha256.slice(0, 10).toUpperCase()}`, sha256, capturedAt: new Date().toISOString(), engine: RULE_ENGINE_VERSION, components: sorted, regulation, appCommit: process.env.RAILWAY_GIT_COMMIT_SHA ?? null };
}

async function latestPart21Snapshot() {
  const snapshots = await listSourceSnapshots(PART21_SOURCE);
  const latest = [...snapshots].sort((a, b) => String(b.sourceAsOf).localeCompare(String(a.sourceAsOf)))[0];
  return latest ? { snapshotId: latest.id, sourceAsOf: latest.sourceAsOf, latestAmendedOn: latest.latestAmendedOn ?? null } : null;
}

type ConfigRow = { kind: string; configId: string; version: string; sourceSha256: string; status: string; updatedAt?: string };
async function ruleRows(): Promise<ConfigRow[]> {
  return (await listControlledConfigurations()).filter((r: any) => RULE_KINDS.includes(r.kind)) as any;
}
const comp = (r: ConfigRow): RuleSetComponent => ({ kind: r.kind, configId: r.configId, version: r.version, status: r.status, sha256: r.sourceSha256 });

/** The rule set in force now: active revisions (the clock policy as the case engine reads it). */
export async function currentRuleSet(): Promise<RuleSetRef> {
  const rows = await ruleRows();
  const chosen = new Map<string, ConfigRow>();
  for (const r of rows) {
    const key = `${r.kind}/${r.configId}`;
    if (r.status === "active") chosen.set(key, r);
    // The case engine reads the newest active-or-draft business calendar (marked not approved for reliance when draft).
    else if (r.kind === "clock_policy" && r.status === "draft" && !rows.some(x => x.kind === r.kind && x.configId === r.configId && x.status === "active")) {
      const prev = chosen.get(key);
      if (!prev || String(r.updatedAt ?? "") > String(prev.updatedAt ?? "")) chosen.set(key, r);
    }
  }
  return remember(build([...chosen.values()].map(comp), await latestPart21Snapshot()));
}

/** What the rule set would be if every pending draft revision were approved. */
export async function proposedRuleSet(): Promise<{ ruleSet: RuleSetRef; drafts: RuleSetComponent[] }> {
  const current = await currentRuleSet();
  const rows = await ruleRows();
  const byKey = new Map(current.components.map(c => [`${c.kind}/${c.configId}`, c]));
  const drafts: RuleSetComponent[] = [];
  for (const r of rows.filter(r => r.status === "draft")) {
    const key = `${r.kind}/${r.configId}`;
    const now = byKey.get(key);
    if (now && now.version === r.version) continue;
    const prevDraft = drafts.find(d => `${d.kind}/${d.configId}` === key);
    if (prevDraft) continue;
    drafts.push(comp(r)); byKey.set(key, comp(r));
  }
  return { ruleSet: build([...byKey.values()], current.regulation), drafts };
}

// ── manifest store ─────────────────────────────────────────────────────────
let ready: Promise<void> | null = null;
function ensure() {
  ready ??= db().query(`CREATE TABLE IF NOT EXISTS part21_rulesets (id VARCHAR(20) PRIMARY KEY, sha256 CHAR(64) NOT NULL, manifest JSON NOT NULL, first_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`).then(() => undefined).catch(e => { ready = null; throw e; });
  return ready;
}
async function remember(ref: RuleSetRef) {
  await ensure();
  await db().query("INSERT IGNORE INTO part21_rulesets (id, sha256, manifest) VALUES (?, ?, ?)", [ref.id, ref.sha256, JSON.stringify(ref)]);
  return ref;
}
export async function listRuleSets() {
  await ensure();
  const [rows] = await db().query<any[]>("SELECT id, sha256, manifest, first_seen FROM part21_rulesets ORDER BY first_seen DESC LIMIT 100");
  return rows.map(r => ({ id: r.id, firstSeen: new Date(r.first_seen).toISOString(), ...(typeof r.manifest === "string" ? JSON.parse(r.manifest) : r.manifest) }));
}

// ── pins on a case ─────────────────────────────────────────────────────────
export async function ruleSetForNewCase(actor: string): Promise<CaseRuleSet> {
  const rs = await currentRuleSet();
  return { atOpen: rs, inForce: rs, atClose: null, history: [{ at: new Date().toISOString(), by: actor, from: null, to: rs.id, reason: "Case opened" }] };
}
/** At closure the in-force version is frozen as the closing version. */
export function freezeAtClose(existing: CaseRuleSet | undefined, current: RuleSetRef, actor: string): CaseRuleSet {
  const base: CaseRuleSet = existing ?? { atOpen: null, inForce: current, atClose: null, history: [{ at: new Date().toISOString(), by: "system", from: null, to: current.id, reason: "Case opened before rule-set versioning; version first recorded at closure" }] };
  const inForce = base.inForce ?? current;
  return { ...base, inForce, atClose: inForce, history: [...base.history, { at: new Date().toISOString(), by: actor, from: inForce.id, to: inForce.id, reason: "Case closed: version frozen" }] };
}
/** The clock-policy revision a case is judged under, if its rule set pins one. */
export function pinnedClockPolicyVersion(ruleSet: CaseRuleSet | undefined): string | undefined {
  return ruleSet?.inForce?.components.find(c => c.kind === "clock_policy" && c.configId === "part21-business-calendar")?.version;
}

// ── what changed upstream ──────────────────────────────────────────────────
export type UpstreamCheck = {
  checkedAt: string;
  regulation: { snapshotAsOf: string | null; snapshotAmendedOn: string | null; changedSections: { section: string; name: string; amendedOn: string; substantive: boolean }[]; error?: string };
  federalRegister: { documents: { title: string; type: string; published: string; url: string; commentsClose: string | null; effective: string | null }[]; error?: string };
};
export async function checkUpstream(fetchImpl: typeof fetch = fetch): Promise<UpstreamCheck> {
  const snap = await latestPart21Snapshot();
  const out: UpstreamCheck = { checkedAt: new Date().toISOString(), regulation: { snapshotAsOf: snap?.sourceAsOf ?? null, snapshotAmendedOn: snap?.latestAmendedOn ?? null, changedSections: [] }, federalRegister: { documents: [] } };
  try {
    const r = await fetchImpl("https://www.ecfr.gov/api/versioner/v1/versions/title-10.json?part=21", { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`eCFR answered ${r.status}`);
    const body: any = await r.json();
    const since = snap?.sourceAsOf ?? "0000-00-00";
    const latest = new Map<string, any>();
    for (const v of body.content_versions ?? []) if (!latest.has(v.identifier) || v.amendment_date > latest.get(v.identifier).amendment_date) latest.set(v.identifier, v);
    out.regulation.changedSections = [...latest.values()].filter(v => v.amendment_date > since).map(v => ({ section: v.identifier, name: String(v.name).replace(/\s+/g, " ").trim(), amendedOn: v.amendment_date, substantive: v.substantive !== false })).sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }));
  } catch (e) { out.regulation.error = `Couldn't reach eCFR to check for amendments (${e instanceof Error ? e.message : e}). Try again later; nothing was changed.`; }
  try {
    const url = "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bcfr%5D%5Btitle%5D=10&conditions%5Bcfr%5D%5Bpart%5D=21&conditions%5Btype%5D%5B%5D=PRORULE&conditions%5Btype%5D%5B%5D=RULE&order=newest&per_page=8&fields%5B%5D=title&fields%5B%5D=type&fields%5B%5D=publication_date&fields%5B%5D=html_url&fields%5B%5D=effective_on&fields%5B%5D=comments_close_on";
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Federal Register answered ${r.status}`);
    const body: any = await r.json();
    out.federalRegister.documents = (body.results ?? []).map((d: any) => ({ title: d.title, type: d.type, published: d.publication_date, url: d.html_url, commentsClose: d.comments_close_on ?? null, effective: d.effective_on ?? null }));
  } catch (e) { out.federalRegister.error = `Couldn't reach the Federal Register (${e instanceof Error ? e.message : e}).`; }
  return out;
}

// ── impact on assessments in progress ──────────────────────────────────────
function diff(from: RuleSetRef | null, to: RuleSetRef) {
  const before = new Map((from?.components ?? []).map(c => [`${c.kind}/${c.configId}`, c]));
  const changes: { kind: string; configId: string; from: string | null; to: string | null }[] = [];
  for (const c of to.components) { const b = before.get(`${c.kind}/${c.configId}`); if (!b || b.version !== c.version || b.sha256 !== c.sha256) changes.push({ kind: c.kind, configId: c.configId, from: b?.version ?? null, to: c.version }); before.delete(`${c.kind}/${c.configId}`); }
  for (const b of before.values()) changes.push({ kind: b.kind, configId: b.configId, from: b.version, to: null });
  const regulationChanged = (from?.regulation?.snapshotId ?? null) !== (to.regulation?.snapshotId ?? null);
  const engineChanged = (from?.engine ?? null) !== to.engine;
  return { changes, regulationChanged, engineChanged };
}

const KIND_EFFECT: Record<string, string> = {
  clock_policy: "Business calendar (working days and holidays): 5-working-day deadlines can move. 60-day, 2-day and 30-day deadlines count calendar days and don't.",
  method: "Audit method: stages, prompts and required evidence for each gate can change.",
  policy: "Policy rules: what blocks a gate and what a reviewer must record can change.",
  regulatory_baseline: "Regulatory baseline: the provisions the app maps to obligations can change.",
  ontology: "Ontology: the kinds of things and links the knowledge graph records can change. Recorded decisions don't.",
  authorization_policy: "Who may do what: roles that may sign a gate can change.",
  audit_profile: "Audit profile: scope questions and defaults for new audits.",
};

export async function impactAnalysis(principal: AssurancePrincipal, target?: RuleSetRef) {
  const proposed = target ? { ruleSet: target, drafts: [] as RuleSetComponent[] } : await proposedRuleSet();
  const current = await currentRuleSet();
  const upstream = await checkUpstream();
  const auditIds = principal.isAdmin ? ((await listAudits()) as any[]).map(a => String(a.auditId ?? a.id)).filter(Boolean) : principal.auditIds;
  const openCases: any[] = [], closedCases: any[] = [];
  const changedSections = new Set(upstream.regulation.changedSections.map(s => s.section));
  for (const auditId of auditIds) {
    const rows = await listDomainRecords<any>("part21_case", auditId);
    for (const row of rows) {
      const rs: CaseRuleSet | undefined = row.ruleSet;
      if (row.closure) { closedCases.push({ auditId, caseId: row.caseId, title: row.title, keeps: rs?.atClose?.id ?? "not recorded (closed before versioning)" }); continue; }
      const from = rs?.inForce ?? null;
      const d = diff(from, proposed.ruleSet);
      const gatesTouched = PART21_GATES.filter(g => changedSections.has(g.section)).map(g => ({ gate: g.id, label: g.label, citation: g.citation }));
      const decided = PART21_GATES.filter(g => Boolean(row[g.id])).map(g => g.id);
      openCases.push({
        auditId, caseId: row.caseId, title: row.title, inForce: from?.id ?? "not recorded (opened before versioning)",
        changes: d.changes.map(c => ({ ...c, effect: KIND_EFFECT[c.kind] ?? "Configuration change." })),
        regulationChanged: d.regulationChanged, engineChanged: d.engineChanged,
        gatesCitingAmendedSections: gatesTouched,
        decisionsAlreadyRecorded: decided,
        note: decided.length ? "Gates already decided keep their recorded decision and evidence. A reviewer should confirm each still holds under the new version." : "No gates decided yet.",
      });
    }
  }
  const watch = await ruleWatchState();
  return {
    watch: { lastCheckedAt: watch.lastCheckedAt, alert: watch.alert, lastError: watch.lastError },
    current: { id: current.id, components: current.components, regulation: current.regulation, engine: current.engine },
    proposed: { id: proposed.ruleSet.id, components: proposed.ruleSet.components, pendingDrafts: proposed.drafts, sameAsCurrent: proposed.ruleSet.id === current.id },
    upstream,
    openCases, closedCases,
    rule: "Closed cases keep the version they closed under. Open cases move only when a qualified person chooses to move them, after the new revisions are approved.",
  };
}

/** A qualified person moves open cases to the rule set in force now. Never closed ones; never an agent. */
export async function moveOpenCases(input: { auditId: string; caseIds: string[]; reason: string }, principal: AssurancePrincipal) {
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("Moving a case to a new rule set needs a signed-in person. Agents can run the check and the analysis, not apply it.", 403);
  const roles = part21RolesOf(principal.roleIds);
  if (!principal.isAdmin && !roles.some(r => r === "qa_lead" || r === "responsible_officer")) throw new AssuranceAccessError("Only an administrator, QA lead or responsible officer can move a case to a new rule set.", 403);
  if (!principal.isAdmin && !principal.auditIds.includes(input.auditId)) throw new AssuranceAccessError("That audit isn't in your scope.", 404);
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 10) throw new AssuranceAccessError("Give the reason for the move (at least a sentence). It is kept on each case.", 400);
  const target = await currentRuleSet();
  const results: { caseId: string; moved: boolean; detail: string }[] = [];
  for (const caseId of input.caseIds) {
    const env = await getDomainRecordEnvelopeScoped("part21_case", caseId, input.auditId);
    if (!env) { results.push({ caseId, moved: false, detail: "Case not found in this audit." }); continue; }
    const facts: any = env.payload;
    if (facts.closure) { results.push({ caseId, moved: false, detail: facts.ruleSet?.atClose?.id ? `Closed: keeps ${facts.ruleSet.atClose.id}.` : "Closed before rule-set versioning: it keeps the rules it was decided under and can't be moved." }); continue; }
    const rs: CaseRuleSet = facts.ruleSet ?? { atOpen: null, inForce: null, atClose: null, history: [] };
    if (rs.inForce?.id === target.id) { results.push({ caseId, moved: false, detail: `Already on ${target.id}.` }); continue; }
    const from = rs.inForce?.id ?? null;
    facts.ruleSet = { ...rs, inForce: target, history: [...rs.history, { at: new Date().toISOString(), by: principal.actor, from, to: target.id, reason }] };
    facts.updatedAt = new Date().toISOString();
    await writeDomainRecord({ recordType: "part21_case", recordId: caseId, auditId: input.auditId, payload: facts }, { expectedRevision: env.revision, actor: principal.actor });
    await appendAssuranceEvent({ type: "part21_case_ruleset_moved", actor: principal.actor, auditId: input.auditId, entityId: caseId, payload: { from, to: target.id, reason } });
    results.push({ caseId, moved: true, detail: `Moved from ${from ?? "unrecorded"} to ${target.id}.` });
  }
  return { target: target.id, results };
}

// ── daily watch ──────────────────────────────────────────────────────────────
// Once a day (and at start-up) the app checks eCFR and the Federal Register. Anything new since the
// last check becomes an alert on Admin → Rule-set updates and in check_rule_updates. Nothing is applied.
export type RuleWatchState = { lastCheckedAt: string | null; seenDocumentUrls: string[]; seenSections: string[]; alert: { raisedAt: string; newDocuments: UpstreamCheck["federalRegister"]["documents"]; newSections: UpstreamCheck["regulation"]["changedSections"] } | null; lastError: string | null };
const WATCH_KEY = "ruleset.watch";
export async function ruleWatchState(): Promise<RuleWatchState> {
  const { getSetting } = await import("./ai-accounts");
  return (await getSetting<RuleWatchState>(WATCH_KEY)) ?? { lastCheckedAt: null, seenDocumentUrls: [], seenSections: [], alert: null, lastError: null };
}
export async function runRuleWatch(actor = "system: daily rule watch") {
  const { setSetting } = await import("./ai-accounts");
  const state = await ruleWatchState();
  const check = await checkUpstream();
  const errors = [check.regulation.error, check.federalRegister.error].filter(Boolean) as string[];
  const firstRun = state.lastCheckedAt === null;
  const newDocuments = check.federalRegister.error ? [] : check.federalRegister.documents.filter(d => !state.seenDocumentUrls.includes(d.url));
  const sectionKey = (s: { section: string; amendedOn: string }) => `${s.section}@${s.amendedOn}`;
  const newSections = check.regulation.error ? [] : check.regulation.changedSections.filter(s => !state.seenSections.includes(sectionKey(s)));
  const next: RuleWatchState = {
    lastCheckedAt: check.checkedAt,
    seenDocumentUrls: [...new Set([...state.seenDocumentUrls, ...check.federalRegister.documents.map(d => d.url)])].slice(-500),
    seenSections: [...new Set([...state.seenSections, ...check.regulation.changedSections.map(sectionKey)])].slice(-500),
    // The first run only learns what already exists; later runs raise what is new.
    alert: !firstRun && (newDocuments.length || newSections.length) ? { raisedAt: check.checkedAt, newDocuments, newSections } : state.alert,
    lastError: errors.length ? errors.join(" ") : null,
  };
  await setSetting(WATCH_KEY, next, actor);
  return next;
}
export async function dismissRuleWatchAlert(actor: string) {
  const { setSetting } = await import("./ai-accounts");
  const state = await ruleWatchState();
  await setSetting(WATCH_KEY, { ...state, alert: null }, actor);
  return { ...state, alert: null };
}
let watchTimer: NodeJS.Timeout | null = null;
export function startRuleWatch() {
  if (watchTimer || !process.env.DATABASE_URL) return;
  const run = () => runRuleWatch().then(s => { if (s.alert) console.log(`[rule-watch] new: ${s.alert.newDocuments.length} Federal Register document(s), ${s.alert.newSections.length} amended section(s)`); if (s.lastError) console.warn(`[rule-watch] ${s.lastError}`); }).catch(error => console.error("[rule-watch] check failed:", error instanceof Error ? error.message : error));
  setTimeout(run, 60_000);
  watchTimer = setInterval(run, 24 * 3_600_000);
  watchTimer.unref();
}
