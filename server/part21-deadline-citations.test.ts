import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PART21_BRANCHES, PART21_GATES } from "../shared/part21-process";

// eCFR 10 CFR Part 21, point-in-time 2026-11-09 (public domain), converted to text.
const regulation = readFileSync(resolve(__dirname, "../docs/fixtures/ecfr-10cfr21-2026-11-09.txt"), "utf8").replace(/\s+/g, " ");

// Each deadline must cite the paragraph whose words state that deadline. A paragraph merely
// existing is not enough: 21.21(c) exists but is about dedicating entities.
const EXPECTED: Record<string, { citation: string; words: string }> = {
  evaluation: { citation: "10 CFR 21.21(a)(1)", words: "in all cases within 60 days of discovery" },
  "interim-report": { citation: "10 CFR 21.21(a)(2)", words: "This interim report must be submitted in writing within 60 days of discovery" },
  "officer-notification": { citation: "10 CFR 21.21(a)(3)", words: "within the 5 working days after completion of the evaluation" },
  "supplier-notification": { citation: "10 CFR 21.21(b)", words: "inform the purchasers or affected licensees within five working days of this determination" },
  "nrc-initial": { citation: "10 CFR 21.21(d)(3)(i)", words: "within two days following receipt of information by the director or responsible corporate officer" },
  "nrc-written": { citation: "10 CFR 21.21(d)(3)(ii)", words: "within 30 days following receipt of information by the director or responsible corporate officer" },
};

describe("Part 21 deadline citations", () => {
  it("covers all six deadlines", () => {
    expect(PART21_BRANCHES.map(b => b.id).sort()).toEqual(Object.keys(EXPECTED).sort());
  });
  for (const [id, expected] of Object.entries(EXPECTED)) {
    it(`${id} cites the paragraph that states it`, () => {
      const branch = PART21_BRANCHES.find(b => b.id === id)!;
      expect(branch.citation).toBe(expected.citation);
      expect(regulation).toContain(expected.words);
    });
  }
  it("durations match the rule", () => {
    const d = Object.fromEntries(PART21_BRANCHES.map(b => [b.id, `${b.duration.amount} ${b.duration.unit}`]));
    expect(d).toEqual({
      evaluation: "60 calendar-days",
      "interim-report": "60 calendar-days",
      "officer-notification": "5 working-days",
      "supplier-notification": "5 working-days",
      "nrc-initial": "2 calendar-days",
      "nrc-written": "30 calendar-days",
    });
  });
  it("no gate or deadline cites 21.21(c) for anything but dedication", () => {
    for (const row of [...PART21_BRANCHES, ...PART21_GATES]) expect(row.citation).not.toMatch(/21\.21\(c\)/);
  });
  it("the NRC contact numbers in the obligations match the rule", () => {
    const initial = PART21_BRANCHES.find(b => b.id === "nrc-initial")!.obligation;
    for (const number of ["301-816-5151", "301-816-5100"]) {
      expect(initial).toContain(number);
      expect(regulation).toContain(`(${number.slice(0, 3)}) ${number.slice(4)}`);
    }
  });
});
