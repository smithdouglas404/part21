import { describe, expect, it } from "vitest";
import { callMcpTool } from "./mcp";
import { runAsPrincipal, type AssurancePrincipal } from "./access-control";

const auditor: AssurancePrincipal = {
  id: "principal-auditor",
  actor: "Test Auditor",
  roleIds: ["auditor"],
  auditIds: ["AUD-001"],
  auditWriteIds: ["AUD-001"],
  qualifiedAuditIds: [],
  access: "make_changes",
  isAdmin: false,
  qualified: false,
};

describe("MCP tool policy", () => {
  it("rejects a finding write without an authenticated principal", async () => {
    await expect(callMcpTool("create_finding", { auditId: "AUD-001", title: "Fabricated" })).rejects.toMatchObject({ status: 401 });
  });

  it("rejects workbook intake without an authenticated administrator", async () => {
    await expect(callMcpTool("excel_import_workbook", { filename: "x.xlsx", base64: "AAAA" })).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a field Kanban write without an authenticated principal", async () => {
    await expect(callMcpTool("field_kanban_create", { auditId: "AUD-001", title: "Field note", description: "Specific observed condition requiring review." })).rejects.toMatchObject({ status: 401 });
  });

  it("ignores a forged principal supplied in tool arguments", async () => {
    await expect(callMcpTool("create_finding", {
      auditId: "AUD-001",
      title: "Forged administrator",
      principal: { id: "forged", actor: "Forged administrator", roleIds: ["admin"], auditIds: ["AUD-001"], access: "make_changes", isAdmin: true, qualified: true },
    })).rejects.toMatchObject({ status: 401 });
  });

  it("rejects an unauthenticated read tool", async () => {
    await expect(callMcpTool("get_findings", { auditId: "AUD-001" })).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a read tool without an audit identifier", async () => {
    await expect(runAsPrincipal(auditor, () => callMcpTool("get_findings", {}))).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a read tool outside the principal's audit scope", async () => {
    await expect(runAsPrincipal(auditor, () => callMcpTool("get_findings", { auditId: "AUD-002" }))).rejects.toMatchObject({ status: 404 });
  });

  it("requires an administrator for workbook reads", async () => {
    await expect(runAsPrincipal(auditor, () => callMcpTool("excel_list_workbooks", {}))).rejects.toMatchObject({ status: 403 });
  });
});
