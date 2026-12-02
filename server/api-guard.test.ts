import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { installApiBoundary, installApiErrorHandler } from "./api-guard";

vi.mock("./domain-store", async importOriginal => {
  const actual = await importOriginal<typeof import("./domain-store")>();
  return { ...actual, listAudits: vi.fn(async () => [{ id: "AUD-001" }, { id: "AUD-002" }]) };
});

const app = express();
app.use(express.json());
installApiBoundary(app);
app.get("/api/domain/audits", (req, res) => res.json({ principal: (req as any).assurancePrincipal?.id, audits: (req as any).assurancePrincipal?.auditIds }));
app.get("/api/alerts", (req, res) => res.json({ alerts: [], auditId: req.query.auditId }));
app.get("/api/admin/status", (_req, res) => res.json({ ok: true }));
app.get("/api/health/services", (_req, res) => res.json({ ok: true }));
app.post("/api/mcp/call", (_req, res) => res.json({ ok: true }));
app.post("/api/approvals/workbooks/:workbookId", (_req, res) => res.json({ ok: true }));
app.post("/api/alerts/:alertId/acknowledge", (_req, res) => res.json({ ok: true }));
app.post("/api/admin/excel/upload", (_req, res) => res.json({ ok: true }));
app.post("/api/reports/finalize", (_req, res) => res.json({ ok: true }));
app.post("/api/ai/warnings/:warningId/acknowledge", (_req, res) => res.json({ ok: true }));
app.use(installApiErrorHandler);

let server: Server;
let baseUrl = "";

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

describe("API boundary", () => {
  it("allows anonymous reads with the explicit read-only principal", async () => {
    const response = await fetch(`${baseUrl}/api/domain/audits`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ principal: "read-only-visitor", audits: ["AUD-001", "AUD-002"] });
  });

  it("allows anonymous operational reads inside the published scope", async () => {
    const response = await fetch(`${baseUrl}/api/alerts?auditId=AUD-001`);
    expect(response.status).toBe(200);
  });

  it("keeps the health endpoint public", async () => {
    const response = await fetch(`${baseUrl}/api/health/services?auditId=AUD-001`);
    expect(response.status).toBe(200);
  });

  it("rejects an anonymous MCP tool write", async () => {
    const response = await fetch(`${baseUrl}/api/mcp/call`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "create_finding", arguments: { auditId: "AUD-001" } }) });
    expect(response.status).toBe(401);
  });

  it("rejects an anonymous workbook approval", async () => {
    const response = await fetch(`${baseUrl}/api/approvals/workbooks/WB-1`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ auditId: "AUD-001" }) });
    expect(response.status).toBe(401);
  });

  it("rejects an anonymous alert acknowledgement", async () => {
    const response = await fetch(`${baseUrl}/api/alerts/A-1/acknowledge`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ auditId: "AUD-001", rationale: "test" }) });
    expect(response.status).toBe(401);
  });

  it("rejects anonymous workbook upload, report finalization, and warning acknowledgement", async () => {
    for (const path of ["/api/admin/excel/upload", "/api/reports/finalize", "/api/ai/warnings/W-1/acknowledge"]) {
      const response = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ auditId: "AUD-001", actor: "forged", rationale: "test" }) });
      expect(response.status, path).toBe(401);
    }
  });

  it("does not grant the anonymous principal administrator access", async () => {
    const response = await fetch(`${baseUrl}/api/admin/status`);
    expect(response.status).toBe(403);
  });
});
