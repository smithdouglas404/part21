import { describe, expect, it } from "vitest";
import { PART21_RULES, completionChronologyIssue, futureDateIssue, retentionIssue } from "../shared/part21-rules";
import { evaluationCompleteness } from "../shared/part21-completeness";

const now = Date.parse("2026-12-05T12:00:00Z");
const strong = {
  basicComponent: "yes" as const, basicComponentBasis: "Relay assemblies supplied as safety-related basic components under PO 4500-7781.",
  part21OnPurchaseOrder: "yes" as const, purchaseOrderRefs: "PO 4500-7781",
  safetyFunction: "Coil pick-up energizes the reactor trip relay. Design analysis shows a 2-second margin and a diverse backup channel.",
  asFound: "+0.15 V against ±0.50 V", verification: "Every coil re-checked with a calibrated reference meter, all within 18.0–20.0 V.",
  extentOfCondition: "Lot RL-2026-088 only: 40 relays shipped.", evidenceIds: ["DOC-1"],
  basis: "The bench supply read +0.15 V high, inside its ±0.50 V tolerance, so the pick-up verification was valid. Re-test of every coil confirmed 18.0–20.0 V, so no substantial safety hazard.",
  outcome: "not_reportable" as const, completedAt: "2026-11-20T15:00:00Z",
};
const ids = (r: ReturnType<typeof evaluationCompleteness>) => r.issues.map(i => i.id);

describe("Part 21 rules catalog", () => {
  it("every rule cites 10 CFR Part 21 and has a unique id", () => {
    expect(new Set(PART21_RULES.map(r => r.id)).size).toBe(PART21_RULES.length);
    for (const r of PART21_RULES) expect(r.citation).toMatch(/10 CFR 21\./);
  });
});

describe("dates (R-DISC-01, R-EVAL-02)", () => {
  it("refuses dates in the future and allows the past", () => {
    expect(futureDateIssue("2027-01-01T00:00:00Z", "Discovery", now)).toMatch(/future/);
    expect(futureDateIssue("2026-12-01T00:00:00Z", "Discovery", now)).toBeNull();
  });
  it("refuses completion before discovery or in the future", () => {
    expect(completionChronologyIssue("2026-11-10T00:00:00Z", "2026-11-01T00:00:00Z", now)).toMatch(/before the deviation was discovered/);
    expect(completionChronologyIssue("2026-11-10T00:00:00Z", "2026-12-20T00:00:00Z", now)).toMatch(/future/);
    expect(completionChronologyIssue("2026-11-10T00:00:00Z", "2026-11-10T18:00:00Z", now)).toBeNull();
  });
});

describe("retention (21.51(a))", () => {
  it("enforces 5, 5, 10 and 15 year minimums", () => {
    expect(retentionIssue("evaluation", 4)).toMatch(/at least 5/);
    expect(retentionIssue("evaluation", 5)).toBeNull();
    expect(retentionIssue("purchaser_notification", 3)).toMatch(/at least 5/);
    expect(retentionIssue("purchaser_record", 9)).toMatch(/at least 10/);
    expect(retentionIssue("design_purchaser_record", 10)).toMatch(/at least 15/);
    expect(retentionIssue("whatever", 50)).toMatch(/Record class/);
  });
});

describe("evaluation checker", () => {
  it("blocks 'not a basic component' against a Part 21 PO unless the purchaser confirmed in writing (R-SCOPE-02)", () => {
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: { ...strong, basicComponent: "no" } }))).toContain("scope-conflict");
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: { ...strong, basicComponent: "no", purchaserScopeConfirmation: "Northstar QA confirmed in letter NS-QA-2219 dated 2026-11-20 that it is not safety-related." } }))).not.toContain("scope-conflict");
  });
  it("a dedicated commercial grade item is a basic component (R-SCOPE-03)", () => {
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: { ...strong, basicComponent: "no", commercialGradeDedicated: "yes", part21OnPurchaseOrder: "no" } }))).toContain("dedication");
  });
  it("a supplier that can't evaluate can't close as not reportable (R-SUPP-01)", () => {
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: strong, supplierCannotEvaluate: true }))).toContain("supplier-inability");
  });
  it("a routed reportable call needs the officer to reverse it (R-RO-02)", () => {
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: strong, routedToOfficer: true }))).toContain("officer-approval");
    expect(ids(evaluationCompleteness({ discoveryAt: "2026-11-10T00:00:00Z", draft: strong, routedToOfficer: true, officerApproved: true }))).not.toContain("officer-approval");
  });
});

import { nuclearPart21Skills } from "../shared/nuclear-skills";
import { ISSUE_RULE } from "../shared/part21-completeness";
describe("skills carry the rules", () => {
  it("every rule the app enforces is taught by at least one shipped skill", () => {
    const cited = new Set(nuclearPart21Skills.flatMap(s => s.enforcedRules ?? []));
    const missing = PART21_RULES.filter(r => r.enforcement !== "guide" && !cited.has(r.id)).map(r => r.id);
    expect(missing).toEqual([]);
  });
  it("skills cite only rules that exist and are enforced", () => {
    for (const s of nuclearPart21Skills) for (const id of s.enforcedRules ?? []) {
      const rule = PART21_RULES.find(r => r.id === id);
      expect(rule, `${s.id} cites ${id}`).toBeTruthy();
      expect(rule!.enforcement).not.toBe("guide");
    }
  });
  it("every checker result points at a catalog rule", () => {
    for (const [issue, rule] of Object.entries(ISSUE_RULE)) expect(PART21_RULES.some(r => r.id === rule), issue).toBe(true);
  });
});
