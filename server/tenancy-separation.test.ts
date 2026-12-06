import { describe, expect, it, vi, beforeEach } from "vitest";
vi.mock("./_core/sdk", () => ({ sdk: {} }));
vi.mock("./domain-store", () => ({ getDomainRecord: vi.fn(), listDomainRecords: vi.fn(), upsertDomainRecord: vi.fn() }));
vi.mock("./event-store", () => ({ appendAssuranceEvent: vi.fn() }));
vi.mock("./identity", () => ({ clientIp: () => null, entitlementFor: async () => ({ realWork: true, blockedEntirely: false, reasons: [] }) }));
const members: Record<string, { orgId: string; orgName: string; role: "admin" | "member" }> = {
  "alice": { orgId: "ORG-A", orgName: "A", role: "admin" },
  "amy": { orgId: "ORG-A", orgName: "A", role: "member" },
  "bob": { orgId: "ORG-B", orgName: "B", role: "admin" },
};
vi.mock("./tenancy", () => ({ membershipOf: async (id: string) => members[id] ?? null }));
import { assertAuditPermission, resolveRequestPrincipal } from "./access-control";

const audits = [
  { id: "AUD-A1", orgId: "ORG-A", ownerPrincipalId: "alice" },
  { id: "AUD-A2", orgId: "ORG-A", ownerPrincipalId: "amy" },
  { id: "AUD-B1", orgId: "ORG-B", ownerPrincipalId: "bob" },
  { id: "AUD-DEMO", demo: true },
];
async function as(openId: string, role = "user", grants: any[] = []) {
  const { sdk } = await import("./_core/sdk");
  const { listDomainRecords } = await import("./domain-store");
  (sdk as any).authenticateRequest = vi.fn(async () => ({ openId, name: openId, role, isCron: false }));
  (listDomainRecords as any).mockImplementation(async (t: string) => t === "audit" ? audits : t === "access_grant" ? grants : []);
  return resolveRequestPrincipal({ headers: { cookie: "session=test" } } as any);
}

describe("organizations keep their data apart", () => {
  beforeEach(() => vi.clearAllMocks());
  it("a member sees their own organization's audits and the demo, never another organization's", async () => {
    const p = await as("amy");
    expect(p.auditIds).toEqual(expect.arrayContaining(["AUD-A1", "AUD-A2", "AUD-DEMO"]));
    expect(p.auditIds).not.toContain("AUD-B1");
    expect(() => assertAuditPermission(p, "AUD-B1")).toThrow("audit scope");
  });
  it("a member writes only audits they own or were granted; an organization admin writes all of the organization's", async () => {
    const amy = await as("amy");
    expect(amy.auditWriteIds).toContain("AUD-A2");
    expect(amy.auditWriteIds).not.toContain("AUD-A1");
    const alice = await as("alice");
    expect(alice.auditWriteIds).toEqual(expect.arrayContaining(["AUD-A1", "AUD-A2"]));
    expect(alice.auditWriteIds).not.toContain("AUD-B1");
    expect(alice.orgRole).toBe("admin");
  });
  it("an old grant to another organization's audit is ignored", async () => {
    const p = await as("bob", "user", [{ active: true, principalId: "bob", auditId: "AUD-A1", roleIds: ["auditor"], access: "make_changes" }]);
    expect(p.auditIds).not.toContain("AUD-A1");
    expect(p.auditWriteIds).not.toContain("AUD-A1");
  });
  it("someone in no organization sees only what they own, were granted, and the demo", async () => {
    const p = await as("carol");
    expect(p.auditIds).toEqual(["AUD-DEMO"]);
    expect(p.orgId).toBeUndefined();
  });
  it("the demo audit is never writable by an organization", async () => {
    const p = await as("alice");
    expect(p.auditWriteIds).not.toContain("AUD-DEMO");
  });
});
