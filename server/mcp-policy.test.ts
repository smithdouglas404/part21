import { describe, expect, it } from "vitest";
import { callMcpTool } from "./mcp";

describe("MCP write-tool policy", () => {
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
});
