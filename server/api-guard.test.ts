import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// No connector tokens are stored and no Studio bridge is configured, so an unknown bearer token is refused (401),
// rather than failing for want of a database (503).
vi.mock("./domain-store", async (original) => ({ ...(await original<typeof import("./domain-store")>()), listDomainRecords: vi.fn(async () => []) }));
import express from "express";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { auditIdFromRequest, enforcePathPolicy, installApiBoundary, installApiErrorHandler, installCsrfBoundary } from "./api-guard";
import type { AssurancePrincipal } from "./access-control";

const app = express();
app.set("case sensitive routing", true);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
installCsrfBoundary(app);
installApiBoundary(app);
app.get("/api/domain/audits", (req, res) => res.json({ principal: (req as any).assurancePrincipal?.id, audits: (req as any).assurancePrincipal?.auditIds }));
app.get("/api/alerts", (req, res) => res.json({ alerts: [], auditId: req.query.auditId }));
app.get("/api/admin/status", (_req, res) => res.json({ ok: true }));
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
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
function sameOriginHeaders(extra: Record<string, string> = {}) {
  return { "content-type": "application/json", origin: baseUrl, ...extra };
}
async function post(path: string, body: unknown, headers: Record<string, string> = sameOriginHeaders()) {
  return fetch(`${baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

describe("API boundary", () => {
  it("rejects anonymous reads of the audit register", async () => {
    const response = await fetch(`${baseUrl}/api/domain/audits`);
    expect(response.status).toBe(401);
  });

  it("rejects an upper-case alias of a protected API route", async () => {
    const response = await fetch(`${baseUrl}/API/DOMAIN/AUDITS`);
    expect(response.status).toBe(401);
  });

  it("rejects an upper-case alias of the event log", async () => {
    const response = await fetch(`${baseUrl}/API/EVENTS`);
    expect(response.status).toBe(401);
  });

  it("rejects an upper-case alias of the paid AI route", async () => {
    const response = await fetch(`${baseUrl}/API/AI/ASK`, { method: "POST", headers: sameOriginHeaders(), body: JSON.stringify({ question: "test" }) });
    expect(response.status).toBe(401);
  });

  it("rejects anonymous operational reads", async () => {
    const response = await fetch(`${baseUrl}/api/alerts?auditId=AUD-001`);
    expect(response.status).toBe(401);
  });

  it("keeps only the readiness probe public and protects detailed health", async () => {
    const readiness = await fetch(`${baseUrl}/api/health`);
    expect(readiness.status).toBe(200);
    expect(await readiness.json()).toEqual({ status: "ok" });
    const detailed = await fetch(`${baseUrl}/api/health/services?auditId=AUD-001`);
    expect(detailed.status).toBe(401);
  });

  it("rejects an anonymous MCP tool write", async () => {
    const response = await post("/api/mcp/call", { name: "create_finding", arguments: { auditId: "AUD-001" } });
    expect(response.status).toBe(401);
  });

  it("rejects an anonymous workbook approval", async () => {
    const response = await post("/api/approvals/workbooks/WB-1", { auditId: "AUD-001" });
    expect(response.status).toBe(401);
  });

  it("rejects an anonymous alert acknowledgement", async () => {
    const response = await post("/api/alerts/A-1/acknowledge", { auditId: "AUD-001", rationale: "test" });
    expect(response.status).toBe(401);
  });

  it("rejects anonymous workbook upload, report finalization, and warning acknowledgement", async () => {
    for (const path of ["/api/admin/excel/upload", "/api/reports/finalize", "/api/ai/warnings/W-1/acknowledge"]) {
      const response = await post(path, { auditId: "AUD-001", actor: "forged", rationale: "test" });
      expect(response.status, path).toBe(401);
    }
  });

  it("does not grant the anonymous principal administrator access", async () => {
    const response = await fetch(`${baseUrl}/api/admin/status`);
    expect(response.status).toBe(401);
  });
});

describe("operational audit scope", () => {
  const principal: AssurancePrincipal = {
    id: "scoped-auditor",
    actor: "Scoped Auditor",
    roleIds: ["auditor"],
    auditIds: ["AUD-026"],
    auditWriteIds: ["AUD-026"],
    access: "make_changes",
    isAdmin: false,
    qualified: false,
  };
  const request = (path: string, auditId?: string, method = "GET") => ({
    path,
    method,
    params: {},
    query: auditId ? { auditId } : {},
    body: auditId ? { auditId } : {},
  } as any);

  it("requires an explicit audit for audit-owned Part 21 routes", () => {
    expect(() => enforcePathPolicy(request("/api/part21/method"), principal)).toThrow("explicit auditId");
  });

  it("rejects a cross-audit Part 21 method read", () => {
    expect(() => enforcePathPolicy(request("/api/part21/method", "AUD-002"), principal)).toThrow("audit scope");
  });

  it("requires an explicit audit for clock-worker status", () => {
    expect(() => enforcePathPolicy(request("/api/part21/clock-worker"), principal)).toThrow("explicit auditId");
  });

  it("allows clock-worker status only inside the granted audit", () => {
    expect(() => enforcePathPolicy(request("/api/part21/clock-worker", "AUD-026"), principal)).not.toThrow();
    expect(() => enforcePathPolicy(request("/api/part21/clock-worker", "AUD-002"), principal)).toThrow("audit scope");
  });

  it("rejects a cross-audit governance board read", () => {
    expect(() => enforcePathPolicy(request("/api/governance/board", "AUD-002"), principal)).toThrow("audit scope");
  });

  it("rejects a cross-audit governance decision", () => {
    expect(() => enforcePathPolicy(request("/api/governance/decide", "AUD-002", "POST"), principal)).toThrow("audit scope");
  });

  it("allows the same route inside the granted audit", () => {
    expect(() => enforcePathPolicy(request("/api/part21/method", "AUD-026"), principal)).not.toThrow();
  });

  it("authorizes the query audit for a GET even when the body names another audit", () => {
    const ambiguous = { path: "/api/part21/method", method: "GET", params: {}, query: { auditId: "AUD-026" }, body: { auditId: "AUD-027" } } as any;
    expect(auditIdFromRequest(ambiguous)).toBe("AUD-026");
    expect(() => enforcePathPolicy(ambiguous, principal)).not.toThrow();
  });

  it("rejects conflicting query and body audit identifiers on a mutation", () => {
    const conflicting = { path: "/api/part21/method", method: "POST", params: {}, query: { auditId: "AUD-026" }, body: { auditId: "AUD-027" } } as any;
    expect(() => auditIdFromRequest(conflicting)).toThrow("Conflicting auditId");
  });

  it("rejects a query audit identifier parsed as an array", () => {
    const arrayScope = { path: "/api/part21/method", method: "GET", params: {}, query: { auditId: ["AUD-027"] }, body: {} } as any;
    expect(() => auditIdFromRequest(arrayScope)).toThrow("single string");
    expect(() => enforcePathPolicy(arrayScope, principal)).toThrow("single string");
  });

  it("rejects a body audit identifier parsed as an array", () => {
    const arrayScope = { path: "/api/part21/method", method: "POST", params: {}, query: {}, body: { auditId: ["AUD-027"] } } as any;
    expect(() => auditIdFromRequest(arrayScope)).toThrow("single string");
  });

  it("rejects an array audit identifier at the HTTP boundary", async () => {
    const response = await fetch(`${baseUrl}/api/alerts?auditId[]=AUD-002`);
    expect(response.status).toBe(400);
  });

  it("rejects a GET that carries a request body", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${baseUrl}/api/alerts?auditId=AUD-001`, { method: "GET", headers: { "content-type": "application/json", "content-length": "19" } }, response => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end(JSON.stringify({ auditId: "AUD-002" }));
    });
    expect(status).toBe(400);
  });

  it("rejects a chunked GET body without a content-length header", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${baseUrl}/api/alerts?auditId=AUD-001`, { method: "GET", headers: { "content-type": "application/json", "transfer-encoding": "chunked" } }, response => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
      req.on("error", reject);
      req.write(JSON.stringify({ auditId: "AUD-002" }));
      req.end();
    });
    expect(status).toBe(400);
  });

  it("allows administrator-only controls without an audit identifier", () => {
    const admin = { ...principal, isAdmin: true, access: "make_changes" as const };
    expect(() => enforcePathPolicy(request("/api/agents/control", undefined, "POST"), admin)).not.toThrow();
    expect(() => enforcePathPolicy(request("/api/policy/compile", undefined, "POST"), admin)).not.toThrow();
  });

  it("still rejects administrator-only controls for non-administrators", () => {
    expect(() => enforcePathPolicy(request("/api/agents/control", undefined, "POST"), principal)).toThrow("do not have permission");
    expect(() => enforcePathPolicy(request("/api/policy/compile", undefined, "POST"), principal)).toThrow("do not have permission");
  });

  it("lets a qualified non-administrator reach configuration review", () => {
    expect(() => enforcePathPolicy(request("/api/configuration/review", undefined, "POST"), principal)).not.toThrow();
    expect(() => enforcePathPolicy(request("/api/configuration/activate", undefined, "POST"), principal)).not.toThrow();
    expect(() => enforcePathPolicy(request("/api/configuration/retire", undefined, "POST"), principal)).not.toThrow();
  });

  it("still reserves configuration drafting for administrators", () => {
    expect(() => enforcePathPolicy(request("/api/configuration/drafts", undefined, "POST"), principal)).toThrow("do not have permission");
  });
});

describe("CSRF boundary", () => {
  it("rejects a cross-origin cookie-authenticated mutation", async () => {
    const response = await post("/api/approvals/workbooks/WB-1", { auditId: "AUD-001" }, { "content-type": "application/json", origin: "https://attacker.example" });
    expect(response.status).toBe(403);
  });

  it("rejects a mutation with no origin or referer", async () => {
    const response = await post("/api/approvals/workbooks/WB-1", { auditId: "AUD-001" }, { "content-type": "application/json" });
    expect(response.status).toBe(403);
  });

  it("allows a bearer request to reach authentication without an origin", async () => {
    const response = await post("/api/mcp/call", { name: "get_findings", arguments: { auditId: "AUD-001" } }, { "content-type": "application/json", authorization: "Bearer invalid-token" });
    expect(response.status).toBe(401);
  });
});
