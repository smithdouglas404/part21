import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import { authenticateApiRequest, assertAuditPermission, requireAdministrator, requestPrincipal, AssuranceAccessError, type AssurancePrincipal } from "./access-control";

const publicPaths = new Set(["/api/health", "/api/platform/config.js", "/api/v1/openapi.json", "/api/v1/studio/merge-status"]);
const publicPrefixes = ["/api/health", "/api/oauth/", "/api/trpc", "/api/v1/connect/"];
const localConnectorPaths = ["/api/v1/part21/", "/api/v1/connect/", "/api/v1/tools/", "/api/v1/field/", "/api/v1/audit/", "/api/v1/agent/"];
const administrationPaths = ["/api/access/", "/api/admin/", "/api/approvals/", "/api/sync/", "/api/ai/config", "/api/ontology/sync", "/api/agents/control", "/api/configuration/drafts", "/api/configuration/review", "/api/configuration/activate", "/api/configuration/retire", "/api/regulatory/ingest", "/api/v1/connect/"];
const operationalPaths = ["/api/domain/portfolio", "/api/kanban", "/api/evidence", "/api/documents", "/api/reports", "/api/alerts", "/api/graph/context", "/api/graph/export", "/api/graph/projection-events", "/api/ai/ask", "/api/ai/warnings", "/api/agent/dialogue", "/api/agentkit/run", "/api/agentkit/activity", "/api/agentkit/simulate", "/api/policy/evaluate", "/api/policy/coverage", "/api/regulatory/trace", "/api/regulatory/impact", "/api/regulatory/coverage", "/api/temporal/cases", "/api/events"];
function pathUnder(path: string, prefix: string) { return path === prefix || path.startsWith(`${prefix.endsWith("/") ? prefix : prefix + "/"}`); }
function isPublicPath(path: string) { return publicPaths.has(path) || publicPrefixes.some(prefix => pathUnder(path, prefix)); }
function isReadMethod(method: string) { return method === "GET" || method === "HEAD" || method === "OPTIONS"; }
export function auditIdFromRequest(req: Request): string {
  const fromPath = req.params.auditId;
  const value = fromPath ?? req.body?.auditId ?? req.query.auditId;
  return typeof value === "string" ? value.trim() : "";
}
export function guardRoute(handler: RequestHandler): RequestHandler {
  return (req, res, next) => { Promise.resolve(handler(req, res, next)).catch(next); };
}
export function installApiBoundary(app: Express) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path;
    const isMcp = path === "/mcp" || path === "/api/mcp" || path.startsWith("/api/mcp/");
    if ((!path.startsWith("/api/") && !isMcp) || isPublicPath(path)) return next();
    // Socra's original operations keep Socra's original authentication. Only local Part 21 operations use this boundary.
    if (path.startsWith("/api/v1/") && !localConnectorPaths.some(prefix => path.startsWith(prefix))) return next();
    // Every local API request is authenticated. There is no anonymous inspection principal:
    // the audit register, findings, evidence metadata, people directory and reports are all
    // scoped records, and an unauthenticated caller has no legitimate audit scope.
    authenticateApiRequest(req, res, error => {
      if (error) return next(error);
      try {
        const principal = requestPrincipal(req);
        enforcePathPolicy(req, principal);
        return next();
      } catch (failure) { return next(failure); }
    });
  });
}
function enforcePathPolicy(req: Request, principal: AssurancePrincipal) {
  const path = req.path;
  if (administrationPaths.some(prefix => pathUnder(path, prefix))) requireAdministrator(principal);
  if (operationalPaths.some(prefix => pathUnder(path, prefix)) && path !== "/api/evidence/vault/status") {
    const auditId = auditIdFromRequest(req);
    // Some operational reads (for example the policy evaluator) are finding-scoped rather
    // than audit-scoped. When an auditId is present, enforce it; otherwise the route's own
    // validation and the authenticated principal remain in force.
    if (auditId) assertAuditPermission(principal, auditId, !isReadMethod(req.method));
  }
}
function requestHost(req: Request) {
  const forwarded = String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim();
  return (forwarded || String(req.get("host") ?? "")).toLowerCase();
}
function sameHost(value: string, host: string) {
  try { return new URL(value).host.toLowerCase() === host; } catch { return false; }
}
/**
 * Cookie-authenticated mutations need a same-origin proof. SameSite=None is required for
 * the embedded Preview, so the cookie alone cannot distinguish a same-origin request from
 * a cross-site form post. Bearer and connector-admin requests are not browser-ambient and
 * therefore cannot be driven by a malicious page; they carry their own credential.
 */
export function installCsrfBoundary(app: Express) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isReadMethod(req.method)) return next();
    if (req.path.startsWith("/api/oauth/")) return next();
    if (String(req.headers.authorization ?? "").trim() || String(req.headers["x-connect-admin-key"] ?? "").trim()) return next();
    const host = requestHost(req);
    const source = String(req.headers.origin ?? req.headers.referer ?? "");
    if (host && source && sameHost(source, host)) return next();
    return res.status(403).json({ ok: false, error: "A same-origin request is required for this cookie-authenticated change. Sign in through the application and retry from the application origin." });
  });
}
export function installApiErrorHandler(app: Express) {
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : "Application operation failed";
    const status = error instanceof AssuranceAccessError ? error.status : /not found|not available|does not exist/i.test(message) ? 404 : /required|invalid|missing|scope|mismatch|revision|approval|blocked|immutable/i.test(message) ? 409 : 503;
    res.status(status).json({ ok: false, error: message, databaseGroundingRequired: true, retryable: status === 503 });
  });
}
