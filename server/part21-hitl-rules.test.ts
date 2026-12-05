import { describe, expect, it } from "vitest";
import { can, closureSignoffState, type Signoff } from "../shared/part21-roles";
import { evaluationCompleteness, type EvaluationDraft } from "../shared/part21-completeness";
import { citationsFromQuery } from "./regulation-reader";

const SHOP = ["user", "shop_floor"], ENG = ["user", "engineering"], QA = ["user", "quality"], RO = ["user", "responsible_officer"], ADMIN = ["admin", "tenant_admin"], OWNER = ["admin"];

describe("RBAC permission matrix", () => {
  const rows: [string, string[], boolean[]][] = [
    // action, [shop, eng, qa, ro, tenant admin]
    ["observation.submit", [], [true, true, true, true, true]],
    ["discovery.record", [], [false, true, true, true, false]],
    ["evaluation.edit", [], [false, true, false, false, false]],
    ["evaluation.comment", [], [false, false, true, true, false]],
    ["closure.propose", [], [false, true, false, false, false]],
    ["closure.coapprove", [], [false, false, true, false, false]],
    ["closure.approve", [], [false, false, false, true, false]],
    ["reportable.recommend", [], [false, true, false, false, false]],
    ["reportable.route", [], [false, false, true, false, false]],
    ["reportable.sign", [], [false, false, false, true, false]],
    ["notice.draft", [], [false, true, false, false, false]],
    ["notice.prepare", [], [false, false, true, false, false]],
    ["notice.signoff", [], [false, false, false, true, false]],
    ["export.package", [], [false, true, true, true, true]],
    ["admin.manage", [], [false, false, false, false, true]],
  ];
  for (const [action, , expected] of rows) {
    it(action, () => {
      expect([SHOP, ENG, QA, RO, ADMIN].map(r => can(r, action as any))).toEqual(expected);
    });
  }
  it("an application administrator gets no technical or safety determination", () => {
    for (const action of ["closure.approve", "closure.coapprove", "reportable.sign", "notice.signoff", "evaluation.edit", "discovery.record"]) expect(can(OWNER, action as any)).toBe(false);
  });
});

describe("separation of duties for a not-reportable closure", () => {
  const s = (action: Signoff["action"], by: string, rev = 2): Signoff => ({ action, by, actor: by, role: "engineering", at: "", note: "", evaluationRevision: rev });
  it("needs a proposal and a co-approval by someone else", () => {
    expect(closureSignoffState([s("propose", "eng")], 2).ready).toBe(false);
    expect(closureSignoffState([s("propose", "eng"), s("coapprove", "qa")], 2).ready).toBe(true);
  });
  it("the proposer can't co-approve their own proposal", () => {
    const state = closureSignoffState([s("propose", "eng"), s("coapprove", "eng")], 2);
    expect(state.ready).toBe(false);
    expect(state.selfCoapproval).toBe(true);
  });
  it("the Responsible Officer's approval is enough on its own", () => {
    expect(closureSignoffState([s("approve", "ro")], 2).ready).toBe(true);
  });
  it("sign-offs on an earlier revision of the evaluation don't count", () => {
    expect(closureSignoffState([s("propose", "eng", 1), s("coapprove", "qa", 1)], 2).ready).toBe(false);
  });
});

// Vanguard Control Systems near-miss case: Lot RL-2026-088, bench supply cal 14 days past due.
const strong: EvaluationDraft = {
  basicComponent: "yes",
  basicComponentBasis: "Relay assemblies supplied as safety-related basic components to Northstar under PO 4500-7781 (quality level Q).",
  part21OnPurchaseOrder: "yes",
  purchaseOrderRefs: "PO 4500-7781",
  safetyFunction: "Coil pick-up energizes the reactor trip relay. Design analysis shows a 2-second margin before any plant safety limit is challenged, and a diverse backup channel operates independently.",
  asFound: "Bench supply as-found +0.15 V against an allowed tolerance of ±0.50 V (calibration lab report CAL-2026-1193).",
  verification: "Every coil in Lot RL-2026-088, including quarantined stock and the 40 shipped relays' verification records, re-checked with a calibrated reference meter: all within 18.0–20.0 V pick-up with margin.",
  extentOfCondition: "Lot RL-2026-088 only: 40 relays shipped to Northstar Nuclear, remainder quarantined in stores.",
  basis: "The bench supply read +0.15 V high, inside its ±0.50 V tolerance, so the pick-up verification was valid. Re-test of every coil against a calibrated meter confirmed 18.0–20.0 V. The trip logic keeps a 2-second margin and a diverse backup channel, so the deviation could not create a substantial safety hazard.",
  outcome: "not_reportable",
  completedAt: "2026-06-12T15:00:00Z",
  evidenceIds: ["DOC-cal", "DOC-retest"],
};

describe("near-miss tests", () => {
  it("Test A: a hand-wavy rationale is challenged with targeted questions", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: { outcome: "not_reportable", basis: "Power supply cal was slightly expired, probably fine, no safety hazard." } });
    expect(r.ready).toBe(false);
    const ids = r.issues.map(i => i.id);
    for (const id of ["as-found", "verification", "scope", "safety-function", "weak-basis", "extent", "evidence"]) expect(ids).toContain(id);
  });
  it("Test B: a strong, traceable rationale passes every check except the sign-offs", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: strong, closureReady: false, closureMissing: ["QA co-approval"] });
    expect(r.issues.map(i => i.id)).toEqual(["signoffs"]);
    expect(evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: strong, closureReady: true }).ready).toBe(true);
  });
  it("Test C clock trap: 65 days with no interim report is flagged even though it's not reportable", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-04-08T14:00:00Z", draft: { ...strong, completedAt: "2026-06-12T15:00:00Z" }, closureReady: true });
    expect(r.late).toBe(true);
    expect(r.daysToEvaluate).toBe(65);
    expect(r.issues.find(i => i.id === "sixty-days")?.severity).toBe("block");
    expect(r.ready).toBe(false);
    const acknowledged = evaluationCompleteness({ discoveryAt: "2026-04-08T14:00:00Z", draft: { ...strong, completedAt: "2026-06-12T15:00:00Z" }, closureReady: true, lateAcknowledged: true });
    expect(acknowledged.issues.find(i => i.id === "sixty-days")?.severity).toBe("flag");
    expect(acknowledged.ready).toBe(true);
  });
  it("Test C scope trap: 'not Part 21 because it was only two weeks expired' needs the basic-component question answered", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: { ...strong, basicComponent: undefined } });
    expect(r.issues.map(i => i.id)).toContain("scope");
  });
  it("Test C record trap: no evidence or reviewer means no closure", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: { ...strong, evidenceIds: [] }, closureReady: false });
    expect(r.issues.map(i => i.id)).toEqual(expect.arrayContaining(["evidence", "signoffs"]));
  });
  it("a raw observation without a recorded discovery can't be evaluated as complete", () => {
    expect(evaluationCompleteness({ discoveryAt: null, draft: strong, closureReady: true }).issues.map(i => i.id)).toContain("discovery");
  });
});

describe("regulation reader understands spoken and written citations", () => {
  it.each([
    ["read 21.21(a)(2)", ["10 CFR 21.21(a)(2)"]],
    ["section twenty one point twenty one a two", ["10 CFR 21.21(a)(2)"]],
    ["21.21 d 3 i", ["10 CFR 21.21(d)(3)(i)"]],
    ["what does 21.6 say", ["10 CFR 21.6"]],
    ["21.51(a)(3) and 21.31", ["10 CFR 21.51(a)(3)", "10 CFR 21.31"]],
  ])("%s", (q, expected) => expect(citationsFromQuery(q)).toEqual(expected));
});

import { checkGrounding } from "./ai-trace";
describe("AI grounding check (hallucination guard)", () => {
  const material = { citations: ["10 CFR 21.21(a)(2)", "10 CFR 21.21(d)(3)(i)"], text: "interim report within 60 days of discovery. F-APEX-003 evidence EVD-12 2 days" };
  it("accepts an answer whose citations, records and numbers all come from the material", () => {
    expect(checkGrounding("Under 10 CFR 21.21(a)(2) an interim report is due within 60 days; see F-APEX-003.", material).status).toBe("grounded");
  });
  it("flags a citation the material didn't contain", () => {
    const r = checkGrounding("10 CFR 21.51(a)(3) says keep records 10 years.", material);
    expect(r.status).toBe("ungrounded");
    expect(r.unsupported).toContain("citation 10 CFR 21.51(a)(3)");
  });
  it("flags an invented record ID", () => {
    expect(checkGrounding("See finding F-INVENTED-9.", material).recordIds[0].supported).toBe(false);
  });
  it("flags a number the material didn't contain", () => {
    const r = checkGrounding("Under 21.21(a)(2) you have 45 days.", material);
    expect(r.status).toBe("partially_grounded");
    expect(r.unsupported).toContain("number 45");
  });
  it("accepts a parent citation when a child paragraph was grounded", () => {
    expect(checkGrounding("10 CFR 21.21(a) covers evaluation.", material).citations[0].supported).toBe(true);
  });
});

describe("AI verification permission", () => {
  it("only technical roles verify AI output; shop floor and admin can't", () => {
    expect([SHOP, ENG, QA, RO, ADMIN, OWNER].map(r => can(r, "ai.verify"))).toEqual([false, true, true, true, false, false]);
  });
});

import { metadataOnly, ownItemsOnly } from "../shared/part21-roles";
import { noticeContentIssues, WRITTEN_REPORT_ELEMENTS } from "../shared/part21-notices";
describe("matrix: what each role sees", () => {
  it("tenant admin alone sees metadata only; with a technical role, full view", () => {
    expect(metadataOnly(["user", "tenant_admin"])).toBe(true);
    expect(metadataOnly(["user", "tenant_admin", "quality"])).toBe(false);
    expect(metadataOnly(["admin"], true)).toBe(false);
  });
  it("shop floor sees only their own items", () => {
    expect(ownItemsOnly(["user", "shop_floor"])).toBe(true);
    expect(ownItemsOnly(["user", "engineering"])).toBe(false);
  });
  it("only a QA lead checks a discovery date engineering recorded", () => {
    expect([SHOP, ENG, QA, RO, ADMIN].map(r => can(r, "discovery.check"))).toEqual([false, false, true, false, false]);
  });
});
describe("notice contents", () => {
  it("the 30-day written report needs all nine 21.21(d)(4) items", () => {
    const text = "Vanguard reports a deviation in relay lot RL-2026-088 supplied to Northstar Nuclear.";
    expect(noticeContentIssues("nrc_written", text, {}).length).toBe(9);
    const all = Object.fromEntries(WRITTEN_REPORT_ELEMENTS.map(e => [e.id, "provided"]));
    expect(noticeContentIssues("nrc_written", text, all)).toEqual([]);
    expect(noticeContentIssues("nrc_initial", text)).toEqual([]);
  });
});
describe("completeness: QA check and clock prompts", () => {
  it("an engineer-recorded discovery blocks closure until QA checks it", () => {
    const r = evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: strong, closureReady: true, discoveryCheckPending: true });
    expect(r.issues.map(i => i.id)).toContain("discovery-check");
    expect(r.ready).toBe(false);
  });
  it("an outcome with no completion date is pushed back", () => {
    expect(evaluationCompleteness({ discoveryAt: "2026-05-04T14:00:00Z", draft: { ...strong, completedAt: undefined } }).issues.map(i => i.id)).toContain("completed-at");
  });
});
