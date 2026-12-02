import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import { authenticateApiRequest, assertAuditPermission, requireAdministrator, requestPrincipal, runAsPrincipal, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { listAudits } from "./domain-store";

const publicPaths = new Set(["/api/health", "/api/platform/config.js", "/api/v1/openapi.json", "/api/v1/studio/merge-status"]);
const publicPrefixes = ["/api/health", "/api/oauth/", "/api/trpc", "/api/v1/connect/"];
const localConnectorPaths = ["/api/v1/part21/", "/api/v1/connect/", "/api/v1/tools/", "/api/v1/field/", "/api/v1/audit/", "/api/v1/agent/"];
const administrationPaths = ["/api/access/", "/api/admin/", "/api/approvals/", "/api/sync/", "/api/ai/config", "/api/ontology/sync", "/api/agents/control", "/api/configuration/drafts", "/api/configuration/review", "/api/configuration/activate", "/api/configuration/retire", "/api/regulatory/ingest", "/api/v1/connect/"];
const operationalPaths = ["/api/domain/portfolio", "/api/kanban", "/api/evidence", "/api/documents", "/api/reports", "/api/alerts", "/api/graph/context", "/api/graph/export", "/api/graph/projection-events", "/api/ai/ask", "/api/ai/warnings", "/api/agent/dialogue", "/api/agentkit/run", "/api/agentkit/activity", "/api/agentkit/simulate", "/api/policy/evaluate", "/api/policy/coverage", "/api/regulatory/trace", "/api/regulatory/impact", "/api/regulatory/coverage", "/api/temporal/cases", "/api/events"];
function pathUnder(path: string, prefix: string) { return path === prefix || path.startsWith(`${prefix.endsWith("/") ? prefix : prefix + "/"}`); }
function isPublicPath(path: string) { return publicPaths.has(path) || publicPrefixes.some(prefix => pathUnder(path, prefix)); }
function isReadMethod(method: string) { return method === "GET" || method === "HEAD" || method === "OPTIONS"; }
function readOnlyPrincipal(auditIds: string[]): AssurancePrincipal {
  return { id: "read-only-visitor", actor: "Read-only visitor (no session)", roleIds: [], isAdmin: false, qualified: false, access: "look_only", auditIds, auditWriteIds: [], qualifiedAuditIds: [] };
}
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
    const credentialPresent = Boolean(String(req.headers.authorization ?? "").trim() || String(req.headers.cookie ?? "").trim());
    // The published demonstration supports anonymous inspection, but never an anonymous write.
    // A safe request receives the explicit read-only principal; every other method must authenticate.
    if (!credentialPresent && isReadMethod(req.method)) {
      void (async () => {
        const principal = readOnlyPrincipal((await listAudits()).map((audit: any) => String(audit.id)));
        (req as Request & { assurancePrincipal?: AssurancePrincipal }).assurancePrincipal = principal;
        enforcePathPolicy(req, principal);
        return runAsPrincipal(principal, () => next());
      })().catch(next);
      return;
    }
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
export function installApiErrorHandler(app: Express) {
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : "Application operation failed";
    const status = error instanceof AssuranceAccessError ? error.status : /not found|not available|does not exist/i.test(message) ? 404 : /required|invalid|missing|scope|mismatch|revision|approval|blocked|immutable/i.test(message) ? 409 : 503;
    res.status(status).json({ ok: false, error: message, databaseGroundingRequired: true, retryable: status === 503 });
  });
}
