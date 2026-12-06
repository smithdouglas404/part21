import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => { process.env.DATABASE_URL ??= "mysql://unit-test@localhost/unit"; return { query: vi.fn() }; });

vi.mock("mysql2/promise", () => ({ createPool: () => ({ query: db.query }) }));

import { DEFAULT_EVENT_PAGE_SIZE, MAX_EVENT_OFFSET, MAX_EVENT_PAGE_SIZE, eventPageWindow, listAssuranceEvents } from "./event-store";

describe("assurance event pagination", () => {
  it("defaults to a bounded page", () => {
    expect(eventPageWindow(undefined, undefined)).toEqual({ limit: DEFAULT_EVENT_PAGE_SIZE, offset: 0 });
  });

  it("accepts a normal page window", () => {
    expect(eventPageWindow("100", "25")).toEqual({ limit: 100, offset: 25 });
  });

  it("clamps an oversized limit to the maximum", () => {
    expect(eventPageWindow("999999", "0")).toEqual({ limit: MAX_EVENT_PAGE_SIZE, offset: 0 });
  });

  it("rejects a non-positive limit by falling back to the bounded default", () => {
    expect(eventPageWindow("0", "-4")).toEqual({ limit: DEFAULT_EVENT_PAGE_SIZE, offset: 0 });
  });

  it("rejects non-numeric values without producing NaN", () => {
    expect(eventPageWindow("all", "later")).toEqual({ limit: DEFAULT_EVENT_PAGE_SIZE, offset: 0 });
  });

  it("caps a deep offset", () => {
    expect(eventPageWindow("10", "999999999")).toEqual({ limit: 10, offset: MAX_EVENT_OFFSET });
  });

  it("pushes the principal's audit scope and the page limit into SQL", async () => {
    db.query.mockReset();
    db.query.mockResolvedValue([[], []]);

    await listAssuranceEvents({ auditIds: ["AUD-026"], limit: 999999 });

    const select = db.query.mock.calls.find(call => String(call[0]).includes("FROM part21_assurance_events"));
    expect(select).toBeTruthy();
    expect(String(select![0])).toContain("audit_id IN (?)");
    expect(String(select![0])).toContain("LIMIT ? OFFSET ?");
    expect(select![1]).toEqual(["AUD-026", MAX_EVENT_PAGE_SIZE, 0]);
  });

  it("returns an empty page without querying when the principal has no audit grants", async () => {
    db.query.mockReset();
    db.query.mockResolvedValue([[], []]);

    await expect(listAssuranceEvents({ auditIds: [] })).resolves.toEqual([]);
    expect(db.query.mock.calls.some(call => String(call[0]).includes("FROM part21_assurance_events"))).toBe(false);
  });
});
