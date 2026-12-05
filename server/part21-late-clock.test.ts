import { describe, expect, it } from "vitest";
import { computePart21Schedule, defaultCalendar, type Part21CaseFacts } from "./part21-case";

const base: Part21CaseFacts = { caseId: "C", auditId: "A", title: "t", transmissions: [], holds: [], createdBy: "x", createdAt: "2025-08-04T14:00:00Z", updatedAt: "2025-08-04T14:00:00Z" };
const discovery = { documentedAt: "2025-08-04T14:00:00.000Z", basis: "b", decisionId: "d", reviewerPersonId: "p", evidence: [] };
const row = (facts: Part21CaseFacts, id: string) => computePart21Schedule(facts, defaultCalendar(), "2026-10-15T00:00:00Z").find(r => r.id === id)!;

describe("late and missed Part 21 steps are never shown as satisfied", () => {
  it("an evaluation finished on day 68 is satisfied late, and the missing interim report is missed", () => {
    const facts = { ...base, discovery, evaluation: { completedAt: "2025-10-11T15:00:00.000Z", outcome: "not_reportable" as const, basis: "b", decisionId: "d", reviewerPersonId: "p", evidence: [] } };
    expect(row(facts, "evaluation").status).toBe("satisfied_late");
    expect(row(facts, "evaluation").explanation).toMatch(/^Completed 8 days after the deadline/);
    expect(row(facts, "nrc-initial").status).toBe("not_required");
    expect(row(facts, "nrc-written").status).toBe("not_required");
    expect(row(facts, "interim-report").status).toBe("missed");
  });
  it("an evaluation finished within 60 days makes the interim report not required", () => {
    const facts = { ...base, discovery, evaluation: { completedAt: "2025-09-20T15:00:00.000Z", outcome: "not_reportable" as const, basis: "b", decisionId: "d", reviewerPersonId: "p", evidence: [] } };
    expect(row(facts, "evaluation").status).toBe("satisfied");
    expect(row(facts, "interim-report").status).toBe("not_required");
  });
  it("an interim report sent on time satisfies the interim branch", () => {
    const facts = { ...base, discovery, interim: { issuedAt: "2025-09-30T15:00:00.000Z", expectedCompletionAt: "2025-10-20T00:00:00.000Z", decisionId: "d", evidence: [] } };
    expect(row(facts, "interim-report").status).toBe("satisfied");
  });
});

describe("calendar coverage", () => {
  const cal = { ...defaultCalendar(), validFrom: "2026-01-01", validThrough: "2027-12-31" };
  it("calendar-day deadlines are computed outside the declared holiday coverage", () => {
    const facts = { ...base, discovery };
    const r = computePart21Schedule(facts, cal, "2026-10-15T00:00:00Z").find(x => x.id === "evaluation")!;
    expect(r.dueAt).toBe("2025-10-03T14:00:00.000Z");
  });
  it("working-day deadlines still refuse to compute outside coverage", () => {
    const facts = { ...base, discovery, evaluation: { completedAt: "2025-09-01T15:00:00.000Z", outcome: "reportable" as const, basis: "b", decisionId: "d", reviewerPersonId: "p", evidence: [] } };
    const r = computePart21Schedule(facts, cal, "2026-10-15T00:00:00Z").find(x => x.id === "officer-notification")!;
    expect(r.status).toBe("unknown");
  });
});
