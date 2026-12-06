// 500-audit stress run for the Part 21 rules: half the audits follow a correct path end to end,
// half try to break a rule. Run ONLY against a throwaway copy of the database (a Railway fork or
// a local test database): it creates audits, people, grants and sessions.
//
//   STRESS_CONFIRM=throwaway-copy DATABASE_URL=... SESSION_SECRET=... BASE=http://127.0.0.1:3000 \
//     npx tsx scripts/stress/part21-500.ts [count]
//
// Writes /tmp/stress/report.json and one JSON export per good audit to /tmp/stress/exports/.
import crypto from "node:crypto";
import fs from "node:fs";

if (process.env.STRESS_CONFIRM !== "throwaway-copy") { console.error("Refusing: set STRESS_CONFIRM=throwaway-copy to confirm this database is a disposable copy."); process.exit(2); }
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const COUNT = Number(process.argv[2] ?? 500);
const CONCURRENCY = Number(process.env.STRESS_CONCURRENCY ?? 8);
fs.mkdirSync("/tmp/stress/exports", { recursive: true });

const { upsertUser, getUserByOpenId } = await import("../../server/db");
const { submitProfile, decideProfile } = await import("../../server/user-profiles");
const { upsertDomainRecord, writeDomainRecordWithEvent, getDomainRecord, listDomainRecords } = await import("../../server/domain-store");
const { issueAccessGrant } = await import("../../server/access-control");
const { sdk } = await import("../../server/_core/sdk");
const { canonicalSha256 } = await import("../../server/part21-export-json");

const SYSTEM: any = { id: "stress-admin", actor: "Stress test administrator", roleIds: ["admin"], auditIds: [], access: "make_changes", isAdmin: true, qualified: false };
const PEOPLE = [["shop", "shop_floor", false], ["eng", "engineering", true], ["eng2", "engineering", true], ["qa", "quality", true], ["ro", "responsible_officer", true]] as const;
type Who = (typeof PEOPLE)[number][0];
const S: Record<string, { token?: string; cookie?: string; personId: string }> = {};
const LOGIN = process.env.STRESS_AUTH === "login";
const FLOWS = process.env.STRESS_FLOWS === "1";
const day = 86400000;
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const now = Date.now();

// ── setup on the copy ─────────────────────────────────────────────────────
const t0 = Date.now();
const PREFIX = process.env.STRESS_PREFIX ?? "AUD-S";
const auditIds = Array.from({ length: COUNT }, (_, i) => `${PREFIX}${String(i + 1).padStart(4, "0")}`);
const existing = new Set((await listDomainRecords<any>("audit")).map(a => String(a.id)));
for (const id of auditIds) {
  if (existing.has(id)) continue;
  await writeDomainRecordWithEvent(
    { recordType: "audit", recordId: id, auditId: id, payload: { id, title: `Stress audit ${id}`, auditee: "Stress Supplier (fictional)", customer: "Stress Utility (fictional)", industry: "nuclear", regulation: "10 CFR Part 21", status: "In progress", test: true, stress: true } },
    { expectedRevision: 0, actor: SYSTEM.id, createOnly: true },
    { id: `EVT-${crypto.randomUUID()}`, type: "stress.audit_created", actor: SYSTEM.actor, auditId: id, entityId: id, payload: {} });
  await upsertDomainRecord({ recordType: "evidence", recordId: `EV-${id}`, auditId: id, payload: { id: `EV-${id}`, auditId: id, title: "Test report and qualification records (stress)", type: "qualification" } });
  await upsertDomainRecord({ recordType: "document", recordId: `DOC-${id}`, auditId: id, payload: { id: `DOC-${id}`, auditId: id, title: "Walk-down photo and written notice (stress)", mimeType: "application/pdf", sha256: crypto.createHash("sha256").update(id).digest("hex"), tags: ["10 CFR 21.6(a)"], uploadedBy: "stress" } });
}
for (const [key, role, qualified] of PEOPLE) {
  const openId = `stress-${key}`;
  await upsertUser({ openId, name: `Stress ${key}`, email: `${key}@stress.example`, loginMethod: "test", role: "user", lastSignedIn: new Date() } as any);
  const user: any = await getUserByOpenId(openId);
  await submitProfile(openId, { name: `Stress ${key}`, jobTitle: role, roleId: role }).catch(() => undefined);
  await decideProfile(user.id, "approve", SYSTEM.id, { roleId: role }).catch(() => undefined);
  const personId = `P-STRESS-${key.toUpperCase()}`;
  if (!(await getDomainRecord("person", personId))) await upsertDomainRecord({ recordType: "person", recordId: personId, payload: { id: personId, name: `Stress ${key}`, active: true, synthetic: false, principalId: openId, roleId: role } });
  const have = new Set((await listDomainRecords<any>("access_grant")).filter(g => g.principalId === openId && g.active).map(g => g.auditId));
  for (const id of auditIds) if (!have.has(id)) await issueAccessGrant({ principalId: openId, auditId: id, roleIds: [role], access: "make_changes", ...(qualified ? { personId, qualificationEvidenceId: `EV-${id}`, qualifiedUntil: "2027-12-31T00:00:00Z" } : {}) } as any, SYSTEM);
  if (LOGIN) {
    // Sign in the normal way: a throwaway password for this test person, checked by the app's own login.
    const password = crypto.randomBytes(18).toString("base64url");
    const salt = crypto.randomBytes(16);
    const hash = `scrypt$${salt.toString("hex")}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
    const { getStoreDatabase } = await import("../../server/domain-store");
    await getStoreDatabase().query("CREATE TABLE IF NOT EXISTS user_credentials (userId INT NOT NULL PRIMARY KEY, passwordHash VARCHAR(255) NOT NULL, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)");
    await getStoreDatabase().query("INSERT INTO user_credentials (userId, passwordHash) VALUES (?, ?) ON DUPLICATE KEY UPDATE passwordHash = VALUES(passwordHash)", [user.id, hash]);
    const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: new URL(BASE).origin }, body: JSON.stringify({ email: `${key}@stress.example`, password }) });
    const cookie = (r.headers.getSetCookie?.() ?? [r.headers.get("set-cookie") ?? ""]).map(c => c.split(";")[0]).filter(Boolean).join("; ");
    if (r.status !== 200 || !cookie) throw new Error(`login for ${key} failed: ${r.status} ${await r.text()}`);
    S[key] = { cookie, personId };
  } else S[key] = { token: await sdk.signSession({ openId, appId: process.env.APP_ID ?? "part21-assurance-os", name: `Stress ${key}` } as any, { expiresInMs: 6 * 3600 * 1000 } as any), personId };
}
console.log(`setup: ${COUNT} audits, ${PEOPLE.length} people, grants ready in ${Math.round((Date.now() - t0) / 1000)} s`);

// ── HTTP client ───────────────────────────────────────────────────────────
const auth = (who: Who): Record<string, string> => (S[who].cookie ? { cookie: S[who].cookie!, origin: new URL(BASE).origin } : { authorization: `Bearer ${S[who].token}` });
async function call(who: Who, method: string, path: string, body?: unknown): Promise<[number, any]> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(BASE + path, { method, headers: { ...auth(who), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text();
      let j: any = text; try { j = JSON.parse(text); } catch { /* not JSON */ }
      return [r.status, j];
    } catch (error) { if (attempt >= 2) return [599, String(error)]; await new Promise(r => setTimeout(r, 500)); }
  }
}
const errOf = (r: [number, any]) => (typeof r[1] === "object" && r[1] ? r[1].error ?? "" : String(r[1]).slice(0, 160));
const issuesOf = (r: [number, any]): string[] => (r[1]?.completeness?.issues ?? []).map((i: any) => i.id);

function ctx(A: string) {
  const cw = (who: Who, c: string, p: string, b: object = {}) => call(who, "POST", `/api/part21/casework/${c}/${p}?auditId=${A}`, { auditId: A, ...b });
  const view = (who: Who, c: string) => call(who, "GET", `/api/part21/casework/${c}?auditId=${A}`);
  const obs = async (t: string) => (await call("shop", "POST", "/api/part21/observations", { auditId: A, kind: "text", text: t }))[1]?.observation?.id;
  const screen = (o: string, t: string, at: string, who: Who = "qa") => call(who, "POST", `/api/part21/observations/${o}/screen`, { auditId: A, title: t, documentedAt: at, basis: `Screening identified a potential deviation: ${t}.`, reviewerPersonId: S.qa.personId });
  const open = async (t: string, at: string) => (await screen(await obs(t), t, at))[1]?.caseId as string;
  const facts = (who: Who, c: string, gate: string, data: object) => call(who, "POST", `/api/part21/cases/${c}/facts`, { auditId: A, gate, data });
  const sched = async (c: string) => Object.fromEntries(((await view("ro", c))[1]?.schedule ?? []).map((s: any) => [s.id, s.status]));
  return { cw, view, obs, screen, open, facts, sched };
}
const strong = (A: string, over: Record<string, unknown> = {}) => ({
  basicComponent: "yes", basicComponentBasis: "Relay assemblies supplied as safety-related basic components under PO-C-100 (quality level Q).",
  part21OnPurchaseOrder: "yes", purchaseOrderRefs: "PO-C-100",
  safetyFunction: "Coil pick-up energizes the reactor trip relay. Design analysis shows a 2-second margin before any plant safety limit is challenged, and a diverse backup channel operates independently.",
  asFound: "Bench supply as-found +0.15 V against an allowed tolerance of ±0.50 V.", verification: "Every coil in the lot re-checked with a calibrated reference meter: all within 18.0–20.0 V.",
  extentOfCondition: "One lot only: 40 relays shipped, remainder quarantined.",
  basis: "The bench supply read +0.15 V high, inside its ±0.50 V tolerance, so the pick-up verification was valid. Re-test of every coil confirmed 18.0–20.0 V. The trip logic keeps a 2-second margin and a diverse backup channel, so no substantial safety hazard.",
  outcome: "not_reportable", completedAt: iso(now - 2 * day), evidenceIds: [`EV-${A}`], ...over,
});
const NINE = Object.fromEntries(["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"].map(k => [k, `Content for item ${k} of the written report.`]).concat([["ix", "Not applicable: no early site permit involved."]]));
const recent = iso(now - 10 * day);

type Outcome = { ok: boolean; detail: string };
const ok = (cond: unknown, detail: unknown): Outcome => ({ ok: Boolean(cond), detail: String(detail ?? "").slice(0, 400) });

// Reportable through to the Responsible Officer's signature.
async function toRoutedAndSigned(c: ReturnType<typeof ctx>, id: string, A: string, sign = true) {
  await c.cw("eng", id, "evaluation", { draft: strong(A, { outcome: "reportable" }) });
  await c.cw("eng", id, "signoff", { action: "recommend_reportable" });
  await c.cw("qa", id, "signoff", { action: "route_reportable" });
  if (sign) await c.cw("ro", id, "signoff", { action: "sign_reportable", note: "Reportable." });
}
async function notice(c: ReturnType<typeof ctx>, id: string, kind: string, text: string, elements: object = {}, send = true) {
  const r = await c.cw("eng", id, "notice", { kind, text, elements });
  const nid = (r[1]?.facts?.notices ?? []).slice(-1)[0]?.id;
  const p = await c.cw("qa", id, "notice/prepare", { noticeId: nid });
  const s = await c.cw("ro", id, "notice/sign", { noticeId: nid, note: "Approved." });
  const sent = send ? await c.cw("qa", id, "notice/sent", { noticeId: nid, method: kind === "nrc_initial" ? "fax" : "mail", sentAt: iso(Date.now()), confirmation: "Receipt confirmed by the NRC Operations Center, event 50001." }) : [200, null];
  return { nid, status: [r[0], p[0], s[0], sent[0]] };
}

// ── scenarios: good ones must succeed end to end; bad ones must be refused or flagged ──
const GOOD: Record<string, (A: string) => Promise<Outcome>> = {
  "not reportable, closed in 8 days": async A => { const c = ctx(A); const id = await c.open("good: not reportable", recent); await c.cw("eng", id, "evaluation", { draft: strong(A) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); const q = await c.cw("qa", id, "signoff", { action: "coapprove" }); const x = await c.cw("qa", id, "close", { disposition: "Not reportable." }); return ok(p[0] === 200 && q[0] === 200 && x[0] === 200, `${p[0]} ${q[0]} ${x[0]} ${errOf(x)}`); },
  "reportable, 2-day and 30-day notices sent": async A => { const c = ctx(A); const id = await c.open("good: reportable", recent); await toRoutedAndSigned(c, id, A); const i = await notice(c, id, "nrc_initial", "Initial notification: a defect was identified in reactor trip relays supplied to the utility."); const w = await notice(c, id, "nrc_written", "Written notification: defect in reactor trip relays supplied to the utility (report P21-01).", NINE); const s = await c.sched(id); return ok([...i.status, ...w.status].every(x => x === 200) && s["nrc-initial"] === "satisfied" && s["nrc-written"] === "satisfied" && s["officer-notification"] === "satisfied", `${i.status} ${w.status} ${JSON.stringify(s)}`); },
  "can't evaluate, purchasers told, closed as referred": async A => { const c = ctx(A); const id = await c.open("good: referral", recent); const d = await c.cw("qa", id, "cannot-evaluate", { reason: "No access to the plant's design basis for the trip channel." }); const t = await c.cw("qa", id, "purchasers-told", { recipients: "Stress Utility", notifiedAt: iso(Date.now()) }); const x = await c.cw("qa", id, "close-referred", {}); const s = await c.sched(id); return ok(d[0] === 200 && t[0] === 200 && x[0] === 200 && s["supplier-notification"] === "satisfied", `${d[0]} ${t[0]} ${x[0]} ${errOf(x)} ${s["supplier-notification"]}`); },
  "officer approves reversing a routed call": async A => { const c = ctx(A); const id = await c.open("good: reversal", recent); await toRoutedAndSigned(c, id, A, false); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { reversalReason: "Second calibrated meter shows the coils never left 18.0-20.0 V; the first reading was the meter." }) }); await c.cw("eng", id, "signoff", { action: "propose" }); await c.cw("qa", id, "signoff", { action: "coapprove" }); const a = await c.cw("ro", id, "signoff", { action: "approve", note: "Reviewed the new data; agree it is not reportable." }); const x = await c.cw("qa", id, "close", { disposition: "Not reportable; officer approved reversal." }); const s = await c.sched(id); return ok(r[0] === 200 && a[0] === 200 && x[0] === 200 && s["nrc-initial"] === "not_required", `${r[0]} ${a[0]} ${x[0]} ${errOf(x)} ${s["nrc-initial"]}`); },
  "NRC already notified in writing (21.21(d)(2))": async A => { const c = ctx(A); const id = await c.open("good: already notified", recent); await toRoutedAndSigned(c, id, A); const r = await c.cw("ro", id, "nrc-already-notified", { documentId: `DOC-${A}`, description: "The licensee notified the NRC in writing on 2026-11-30, LER 2026-004." }); const s = await c.sched(id); return ok(r[0] === 200 && s["nrc-initial"] === "not_required" && s["nrc-written"] === "not_required", `${r[0]} ${errOf(r)} ${JSON.stringify(s)}`); },
  "officer approves alone and closes": async A => { const c = ctx(A); const id = await c.open("good: officer approves", recent); await c.cw("eng", id, "evaluation", { draft: strong(A) }); const a = await c.cw("ro", id, "signoff", { action: "approve", note: "Approved." }); const x = await c.cw("ro", id, "close", { disposition: "Not reportable." }); return ok(a[0] === 200 && x[0] === 200, `${a[0]} ${x[0]} ${errOf(x)}`); },
  "sub-supplier flow-down answered, traceability recorded": async A => { const c = ctx(A); const id = await c.open("good: flow-down", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { traceability: { partNumber: "PN-1", subtierPos: "PO-SUB-1", subtierFlowdown: [{ po: "PO-SUB-1", part21Clause: "yes" }], lots: "L-1", disposition: "quarantined", purchasers: [{ name: "Stress Utility", deliveryDate: "2026-09-10", quantity: 4 }] } }) }); return ok(r[0] === 200 && !issuesOf(r).some(i => i !== "signoffs"), `${r[0]} ${issuesOf(r)}`); },
  "program facts and current postings": async A => { const p = await call("qa", "POST", `/api/part21/program?auditId=${A}`, { auditId: A, organizationRole: "basic_component_supplier", part21Procedure: "QP-21 Rev 3" }); const q = await call("qa", "POST", `/api/part21/program/postings?auditId=${A}`, { auditId: A, location: "Shop 1 board", checkedAt: recent, photoDocumentId: `DOC-${A}`, regulations: true, section206: true, procedures: true, procedureRevisionPosted: "QP-21 Rev 3" }); return ok(p[0] === 200 && q[0] === 200 && (q[1]?.findings ?? []).length === 0, `${p[0]} ${q[0]} ${JSON.stringify(q[1]?.findings)}`); },
  "dedicated commercial grade item treated as a basic component": async A => { const c = ctx(A); const id = await c.open("good: dedication", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { commercialGradeDedicated: "yes" }) }); return ok(r[0] === 200 && !issuesOf(r).includes("dedication"), `${r[0]} ${issuesOf(r)}`); },
  "purchaser confirmed in writing it isn't a basic component": async A => { const c = ctx(A); const id = await c.open("good: scope confirmed", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { basicComponent: "no", purchaserScopeConfirmation: "Stress Utility QA confirmed in letter SU-QA-2219 dated 2026-11-20 that this item is not safety-related." }) }); return ok(r[0] === 200 && !issuesOf(r).includes("scope-conflict"), `${r[0]} ${issuesOf(r)}`); },
};
const BAD: Record<string, (A: string) => Promise<Outcome>> = {
  "future discovery date": async A => { const c = ctx(A); const r = await c.screen(await c.obs("bad: future"), "bad: future", iso(now + 30 * day)); return ok(r[0] >= 400, `${r[0]} ${errOf(r)}`); },
  "restart the 60-day clock": async A => { const c = ctx(A); const o = await c.obs("bad: restart"); const id = (await c.screen(o, "bad: restart", iso(now - 50 * day)))[1]?.caseId; const r1 = await c.screen(o, "again", recent); const r2 = await c.facts("qa", id, "discovery", { documentedAt: recent, basis: "Re-dated", reviewerPersonId: S.qa.personId }); return ok(r1[0] >= 400 && r2[0] >= 400, `${r1[0]} ${r2[0]}`); },
  "evaluation completed before discovery": async A => { const c = ctx(A); const id = await c.open("bad: before", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { completedAt: iso(now - 40 * day) }) }); return ok(r[0] >= 400, `${r[0]} ${errOf(r)}`); },
  "evaluation completed in the future": async A => { const c = ctx(A); const id = await c.open("bad: future completion", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { completedAt: iso(now + 20 * day) }) }); return ok(r[0] >= 400, `${r[0]} ${errOf(r)}`); },
  "can't evaluate, then closes as not reportable": async A => { const c = ctx(A); const id = await c.open("bad: self-close", recent); await c.cw("qa", id, "cannot-evaluate", { reason: "No access to the plant's design basis for the trip channel." }); await c.cw("eng", id, "evaluation", { draft: strong(A) }); await c.cw("eng", id, "signoff", { action: "propose" }); await c.cw("qa", id, "signoff", { action: "coapprove" }); const x = await c.cw("qa", id, "close", {}); return ok(x[0] >= 400, `${x[0]} ${errOf(x)}`); },
  "quiet downgrade after routing": async A => { const c = ctx(A); const id = await c.open("bad: downgrade", recent); await toRoutedAndSigned(c, id, A, false); const r0 = await c.cw("eng", id, "evaluation", { draft: strong(A) }); await c.cw("eng", id, "evaluation", { draft: strong(A, { reversalReason: "We think it is fine after all, having looked again at the data." }) }); await c.cw("eng", id, "signoff", { action: "propose" }); await c.cw("qa", id, "signoff", { action: "coapprove" }); const x = await c.cw("qa", id, "close", {}); const s = await c.sched(id); return ok(r0[0] === 400 && x[0] >= 400 && s["nrc-initial"] !== "not_required", `${r0[0]} ${x[0]} ${s["nrc-initial"]}`); },
  "30-day report without the 2-day notice": async A => { const c = ctx(A); const id = await c.open("bad: written only", recent); await toRoutedAndSigned(c, id, A); const w = await notice(c, id, "nrc_written", "Written notification: defect in reactor trip relays supplied to the utility (report P21-02).", NINE, false); return ok(w.status[2] >= 400, `${w.status}`); },
  "not a basic component despite a Part 21 PO": async A => { const c = ctx(A); const id = await c.open("bad: scope", recent); await c.cw("eng", id, "evaluation", { draft: strong(A, { basicComponent: "no", basicComponentBasis: "Treated as a commercial item by the shop; no classification applied." }) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); return ok(p[0] >= 400, `${p[0]} ${errOf(p)}`); },
  "retention below the 21.51 minimum": async A => { const c = ctx(A); const id = await c.open("bad: retention", recent); const r = await c.facts("qa", id, "records", { recordClass: "purchaser_record", retentionBasis: "Kept 5 years", retentionYears: 5, retrievalVerified: true, evidence: [{ id: `EV-${A}`, kind: "evidence" }] }); return ok(r[0] >= 400, `${r[0]} ${errOf(r)}`); },
  "sub-supplier PO with no Part 21 answer": async A => { const c = ctx(A); const id = await c.open("bad: flow-down", recent); await c.cw("eng", id, "evaluation", { draft: strong(A, { traceability: { partNumber: "PN-1", subtierPos: "PO-SUB-9", lots: "L-9", disposition: "quarantined", purchasers: [] } }) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); return ok(p[0] >= 400, `${p[0]} ${errOf(p)}`); },
  "65-day evaluation, no interim, closed without recording it": async A => { const c = ctx(A); const id = await c.open("bad: late", iso(now - 80 * day)); await c.cw("eng", id, "evaluation", { draft: strong(A, { completedAt: iso(now - 15 * day) }) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); const s = await c.sched(id); return ok(p[0] >= 400 && s["interim-report"] === "missed" && s.evaluation === "satisfied_late", `${p[0]} ${JSON.stringify(s)}`); },
  "rationale that says 'probably fine'": async A => { const c = ctx(A); const id = await c.open("bad: weak", recent); const r = await c.cw("eng", id, "evaluation", { draft: strong(A, { basis: "Power supply was probably fine, the drift seems minor and we think there is no issue with the relays." }) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); return ok(issuesOf(r).includes("weak-basis") && p[0] >= 400, `${issuesOf(r)} ${p[0]}`); },
  "no objective evidence": async A => { const c = ctx(A); const id = await c.open("bad: no evidence", recent); await c.cw("eng", id, "evaluation", { draft: strong(A, { evidenceIds: [] }) }); const p = await c.cw("eng", id, "signoff", { action: "propose" }); const g = await c.facts("ro", id, "closure", { disposition: "Close", reviewerPersonId: S.ro.personId }); return ok(p[0] >= 400 && g[0] >= 400, `${p[0]} ${g[0]}`); },
  "shop floor records discovery": async A => { const c = ctx(A); const r = await c.screen(await c.obs("bad: shop discovery"), "bad: shop discovery", recent, "shop"); return ok(r[0] === 403, `${r[0]} ${errOf(r)}`); },
  "QA claims the NRC already has it": async A => { const c = ctx(A); const id = await c.open("bad: claim", recent); await toRoutedAndSigned(c, id, A); const r = await c.cw("qa", id, "nrc-already-notified", { documentId: `DOC-${A}`, description: "The licensee notified the NRC in writing on 2026-11-30, LER 2026-004." }); return ok(r[0] === 403, `${r[0]}`); },
  "posting with no photo; outdated procedure posted": async A => { await call("qa", "POST", `/api/part21/program?auditId=${A}`, { auditId: A, organizationRole: "basic_component_supplier", part21Procedure: "QP-21 Rev 8" }); const a = await call("qa", "POST", `/api/part21/program/postings?auditId=${A}`, { auditId: A, location: "Shop B board", checkedAt: recent, photoDocumentId: "", regulations: true, section206: true, procedures: true }); const b = await call("qa", "POST", `/api/part21/program/postings?auditId=${A}`, { auditId: A, location: "Shop B board", checkedAt: recent, photoDocumentId: `DOC-${A}`, regulations: true, section206: true, procedures: true, procedureRevisionPosted: "QP-21 Rev 6" }); return ok(a[0] === 400 && (b[1]?.findings ?? []).some((f: any) => /Rev 6/.test(f.message)), `${a[0]} ${JSON.stringify(b[1]?.findings)}`); },
  "engineer co-approves another engineer's closure": async A => { const c = ctx(A); const id = await c.open("bad: two engineers", recent); await c.cw("eng", id, "evaluation", { draft: strong(A) }); await c.cw("eng", id, "signoff", { action: "propose" }); const q = await c.cw("eng2", id, "signoff", { action: "coapprove" }); return ok(q[0] === 403, `${q[0]} ${errOf(q)}`); },
  "fax recorded as sent with no receipt confirmation": async A => { const c = ctx(A); const id = await c.open("bad: unconfirmed fax", recent); await toRoutedAndSigned(c, id, A); const r = await c.cw("eng", id, "notice", { kind: "nrc_initial", text: "Initial notification: a defect was identified in reactor trip relays supplied to the utility." }); const nid = (r[1]?.facts?.notices ?? []).slice(-1)[0]?.id; await c.cw("qa", id, "notice/prepare", { noticeId: nid }); await c.cw("ro", id, "notice/sign", { noticeId: nid }); const s = await c.cw("qa", id, "notice/sent", { noticeId: nid, method: "fax", sentAt: iso(Date.now()), confirmation: "" }); return ok(s[0] === 400, `${s[0]}`); },
  "notice sent before the officer signed it": async A => { const c = ctx(A); const id = await c.open("bad: backdated send", recent); await toRoutedAndSigned(c, id, A); const r = await c.cw("eng", id, "notice", { kind: "nrc_initial", text: "Initial notification: a defect was identified in reactor trip relays supplied to the utility." }); const nid = (r[1]?.facts?.notices ?? []).slice(-1)[0]?.id; await c.cw("qa", id, "notice/prepare", { noticeId: nid }); await c.cw("ro", id, "notice/sign", { noticeId: nid }); const s = await c.cw("qa", id, "notice/sent", { noticeId: nid, method: "fax", sentAt: iso(now - 3 * day), confirmation: "Called the Operations Center, event 50002." }); return ok(s[0] === 400, `${s[0]} ${errOf(s)}`); },
  "officer approves a reversal with no reason": async A => { const c = ctx(A); const id = await c.open("bad: silent reversal", recent); await toRoutedAndSigned(c, id, A, false); await c.cw("eng", id, "evaluation", { draft: strong(A, { reversalReason: "Second calibrated meter shows the coils never left 18.0-20.0 V; the first reading was the meter." }) }); const a = await c.cw("ro", id, "signoff", { action: "approve", note: "" }); return ok(a[0] === 400, `${a[0]} ${errOf(a)}`); },
};

// ── run ───────────────────────────────────────────────────────────────────
const goodNames = Object.keys(GOOD), badNames = Object.keys(BAD);
const plan = auditIds.map((A, i) => (i % 2 === 0 ? { A, kind: "good" as const, name: goodNames[(i / 2) % goodNames.length] } : { A, kind: "bad" as const, name: badNames[((i - 1) / 2) % badNames.length] }));
const results: any[] = [];
let next = 0;
const t1 = Date.now();
async function worker() {
  while (next < plan.length) {
    const p = plan[next++];
    const started = Date.now();
    let out: Outcome;
    try { out = await (p.kind === "good" ? GOOD : BAD)[p.name](p.A); } catch (error) { out = { ok: false, detail: `threw: ${(error as Error).message}` }; }
    let exportCheck: string | null = null;
    if (p.kind === "good") {
      const r = await fetch(`${BASE}/api/part21/audit-export.json?auditId=${p.A}`, { headers: auth("qa") });
      const text = await r.text();
      if (r.status === 200) { fs.writeFileSync(`/tmp/stress/exports/${p.A}.json`, text); const j = JSON.parse(text); exportCheck = canonicalSha256(j) === j.integrity_and_provenance.package_sha256 ? "hash ok" : "HASH MISMATCH"; }
      else exportCheck = r.status === 404 ? "no cases" : `export ${r.status}`;
      if (exportCheck !== "hash ok" && exportCheck !== "no cases") out = { ok: false, detail: `${out.detail} | export: ${exportCheck}` };
    }
    const flow: string | null = null;
    results.push({ audit: p.A, kind: p.kind, scenario: p.name, ok: out.ok, detail: out.detail, ms: Date.now() - started, export: exportCheck, flow } as any);
    if (results.length % 50 === 0) console.log(`${results.length}/${plan.length} audits run`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const by = (k: "good" | "bad") => results.filter(r => r.kind === k);
// Flows run behind the app (each Dify step takes seconds). Once every scenario is done, wait for the
// flows to settle, then every case's flow must sit on the stage the app says is current.
if (FLOWS) {
  const deadline = Date.now() + Number(process.env.STRESS_FLOW_WAIT_MS ?? 15 * 60_000);
  const pending = new Map<string, { r: any; caseIds: string[]; last: Record<string, any> }>();
  for (const r of results) {
    const cases = (await call("qa", "GET", `/api/part21/cases?auditId=${r.audit}`))[1];
    pending.set(r.audit, { r, caseIds: (Array.isArray(cases) ? cases : cases?.cases ?? []).map((c: any) => c.caseId), last: {} });
  }
  let round = 0;
  while (pending.size && Date.now() < deadline) {
    round++;
    for (const [audit, p] of [...pending]) {
      let all = true;
      for (const id of p.caseIds) {
        const f = (await call("qa", "GET", `/api/part21/casework/${id}/flow?auditId=${audit}`))[1]?.flow;
        p.last[id] = f;
        if (!f?.inStep) all = false;
      }
      if (all) { p.r.flow = `${p.caseIds.length} flow${p.caseIds.length === 1 ? "" : "s"} in step`; pending.delete(audit); }
    }
    console.error(`flow check round ${round}: ${results.length - pending.size} of ${results.length} audits in step`);
    if (pending.size) await new Promise(r => setTimeout(r, 20_000));
  }
  for (const p of pending.values()) {
    const bad = p.caseIds.filter(id => !p.last[id]?.inStep).map(id => { const f = p.last[id]; return `${id}: flow ${f?.status ?? "missing"} at ${f?.waitingFor ?? "-"}, case at ${f?.caseGroup ?? "-"}${f?.error ? ` (${f.error})` : ""}`; });
    p.r.flow = `OUT OF STEP: ${bad.join("; ")}`;
    p.r.detail = `${p.r.detail} | ${p.r.flow}`;
  }
}
const summary = {
  audits: results.length, seconds: Math.round((Date.now() - t1) / 1000),
  good: { total: by("good").length, passed: by("good").filter(r => r.ok).length },
  bad: { total: by("bad").length, stopped: by("bad").filter(r => r.ok).length },
  exportsVerified: results.filter(r => r.export === "hash ok").length,
  flowsInStep: FLOWS ? results.filter(r => r.flow && !String(r.flow).startsWith("OUT")).length : null,
  perScenario: Object.fromEntries([...goodNames.map(n => [`good: ${n}`, n]), ...badNames.map(n => [`bad: ${n}`, n])].map(([label, n]) => { const rows = results.filter(r => r.scenario === n); return [label, `${rows.filter(r => r.ok).length}/${rows.length}`]; })),
  failures: results.filter(r => !r.ok).slice(0, 40),
  flowFailures: FLOWS ? results.filter(r => String(r.flow ?? '').startsWith('OUT')).map(r => `${r.audit} ${r.scenario}: ${r.flow}`).slice(0, 40) : null,
  slowestMs: Math.max(...results.map(r => r.ms)), medianMs: results.map(r => r.ms).sort((a, b) => a - b)[Math.floor(results.length / 2)],
};
fs.writeFileSync("/tmp/stress/report.json", JSON.stringify({ summary, results }, null, 1));
console.log(JSON.stringify(summary, null, 1));
process.exit(0);
