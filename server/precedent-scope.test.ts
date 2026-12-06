import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => { process.env.DATABASE_URL ??= "mysql://unit-test@localhost/unit"; return { query: vi.fn() }; });
vi.mock("./runtime-settings", () => ({ getRuntimeSetting: async () => 2 }));

vi.mock("mysql2/promise", () => ({ createPool: () => ({ query: db.query }) }));

import { buildPrecedentPacket, precedentAuditScope } from "./precedent";

const principal = (auditIds: string[], isAdmin = false) => ({
  id: "test-principal",
  actor: "Test Principal",
  auditIds,
  auditWriteIds: auditIds,
  access: "make_changes" as const,
  isAdmin,
  roleIds: [],
  qualified: false,
});

const findingRow = (auditId: string, findingId: string) => ({
  audit_id: auditId,
  record_id: findingId,
  payload: JSON.stringify({ title: "Receiving inspection cannot resolve the heat-lot chain", severity: "Major", status: "Open", owner: "M. Lee", age: 8 }),
  created_at: "2026-11-01T00:00:00.000Z",
});

const auditRow = (auditId: string, title: string) => ({
  audit_id: auditId,
  payload: JSON.stringify({ title }),
});

function mockRows(findings: unknown[], audits: unknown[]) {
  db.query.mockReset();
  db.query.mockImplementation((sql: string) => {
    if (String(sql).includes("record_type = 'finding'")) return Promise.resolve([findings, []]);
    if (String(sql).includes("record_type = 'audit'")) return Promise.resolve([audits, []]);
    return Promise.resolve([[], []]);
  });
}

describe("precedent audit scope", () => {
  it("gives an administrator the portfolio and gives a scoped principal only its grants", () => {
    expect(precedentAuditScope(principal([], true))).toEqual({ auditIds: null, clause: "", params: [] });
    expect(precedentAuditScope(principal(["AUD-026", "AUD-027"]))).toEqual({
      auditIds: ["AUD-026", "AUD-027"],
      clause: " AND audit_id IN (?,?)",
      params: ["AUD-026", "AUD-027"],
    });
    expect(precedentAuditScope(principal([]))).toEqual({ auditIds: [], clause: "", params: [] });
  });

  it("pushes the caller's audit grants into both precedent queries", async () => {
    mockRows([findingRow("AUD-026", "F-026")], [auditRow("AUD-026", "Current audit")]);

    await buildPrecedentPacket({ auditId: "AUD-026", findingId: "F-026", principal: principal(["AUD-026", "AUD-027"]) });

    const findingQuery = db.query.mock.calls.find(call => String(call[0]).includes("record_type = 'finding'"));
    const auditQuery = db.query.mock.calls.find(call => String(call[0]).includes("record_type = 'audit'"));
    expect(findingQuery).toBeTruthy();
    expect(auditQuery).toBeTruthy();
    expect(String(findingQuery![0])).toContain("audit_id IN (?,?)");
    expect(findingQuery![1]).toEqual(["AUD-026", "AUD-027"]);
    expect(String(auditQuery![0])).toContain("audit_id IN (?,?)");
    expect(auditQuery![1]).toEqual(["AUD-026", "AUD-027"]);
  });

  it("never returns a row from an audit outside the caller's grants even if the query returns it", async () => {
    mockRows(
      [findingRow("AUD-026", "F-026"), findingRow("AUD-027", "F-027"), findingRow("AUD-999", "F-999")],
      [auditRow("AUD-026", "Current audit"), auditRow("AUD-027", "Authorized prior audit"), auditRow("AUD-999", "Foreign audit")],
    );

    const packet = await buildPrecedentPacket({ auditId: "AUD-026", findingId: "F-026", principal: principal(["AUD-026", "AUD-027"]) });

    expect(packet.scope.visibility).toBe("authorized-audits");
    expect(packet.scope.authorizedAuditCount).toBe(2);
    expect(packet.comparableFindings.map(row => row.auditId)).toEqual(["AUD-027"]);
    expect(packet.relatedAudits.map(row => row.auditId)).toEqual(["AUD-027"]);
    expect(JSON.stringify(packet)).not.toContain("AUD-999");
    expect(JSON.stringify(packet)).not.toContain("Foreign audit");
  });

  it("returns an access-boundary packet without querying when the principal has no audit grants", async () => {
    db.query.mockReset();

    const packet = await buildPrecedentPacket({ auditId: "AUD-026", findingId: "F-026", question: "heat lot", principal: principal([]) });

    expect(db.query).not.toHaveBeenCalled();
    expect(packet.scope.visibility).toBe("no-authorized-audits");
    expect(packet.comparableFindings).toEqual([]);
    expect(packet.relatedAudits).toEqual([]);
    expect(packet.coverageStatement).toContain("No other audit is within your authorized scope");
  });

  it("lets an administrator see the full portfolio without an IN clause", async () => {
    mockRows([findingRow("AUD-026", "F-026"), findingRow("AUD-999", "F-999")], [auditRow("AUD-026", "Current audit"), auditRow("AUD-999", "Foreign audit")]);

    const packet = await buildPrecedentPacket({ auditId: "AUD-026", findingId: "F-026", principal: principal([], true) });

    const findingQuery = db.query.mock.calls.find(call => String(call[0]).includes("record_type = 'finding'"));
    expect(String(findingQuery![0])).not.toContain("audit_id IN");
    expect(packet.scope.visibility).toBe("all-audits");
    expect(packet.comparableFindings.map(row => row.auditId)).toEqual(["AUD-999"]);
  });
});
