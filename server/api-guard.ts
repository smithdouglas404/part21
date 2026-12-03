import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import { authenticateApiRequest, assertAuditPermission, requireAdministrator, requestPrincipal, AssuranceAccessError, type AssurancePrincipal } from "./access-control";

const publicPaths = new Set(["/api/health", "/api/platform/config.js", "/api/v1/openapi.json", "/api/v1/studio/merge-status"]);
const publicPrefixes = ["/api/oauth/", "/api/trpc", "/api/v1/connect/"];
const localConnectorPaths = ["/api/v1/part21/", "/api/v1/connect/", "/api/v1/tools/", "/api/v1/field/", "/api/v1/audit/", "/api/v1/agent/"];
// Configuration review, activation and retirement are not administrator-only. The governance
// service authorizes a named qualified reviewer and enforces separation of duties; requiring
// application-administrator rights here would make the qualified non-admin reviewer unreachable.
const administrationPaths = ["/api/access/", "/api/admin/", "/api/approvals/", "/api/sync/", "/api/ai/config", "/api/ontology/sync", "/api/agents/control", "/api/policy/compile", "/api/configuration/drafts", "/api/regulatory/ingest", "/api/part21/clock-worker/run", "/api/v1/connect/"];
const operationalPaths = ["/api/domain/portfolio", "/api/kanban", "/api/evidence", "/api/documents", "/api/reports", "/api/alerts", "/api/graph/context", "/api/graph/export", "/api/graph/projection-events", "/api/ai/ask", "/api/ai/warnings", "/api/agent/dialogue", "/api/agentkit/run", "/api/agentkit/activity", "/api/agentkit/simulate", "/api/policy", "/api/part21", "/api/governance", "/api/nuclear", "/api/agents", "/api/regulatory/trace", "/api/regulatory/impact", "/api/regulatory/coverage", "/api/temporal/cases", "/api/events"];
const auditRequiredPrefixes = ["/api/part21", "/api/governance", "/api/nuclear", "/api/agents", "/api/policy", "/api/ai/ask", "/api/agent/dialogue", "/api/agentkit/run"];
// Global reference/status reads that carry no audit-owned records. When an auditId is
// supplied, enforcePathPolicy still checks it before the handler runs.
const globalOperationalPaths = ["/api/nuclear/profiles", "/api/nuclear/skills", "/api/nuclear/status", "/api/part21/process", "/api/part21/regulatory-graph", "/api/part21/rules", "/api/part21/citations", "/api/events", "/api/events/status", "/api/graph/projection-events"];
function normalized(path: string) { return path.toLowerCase(); }
function pathUnder(path: string, prefix: string) { const p = normalized(path); const q = normalized(prefix); return p === q || p.startsWith(`${q.endsWith("/") ? q : q + "/"}`); }
function isPublicPath(path: string) { const p = normalized(path); return publicPaths.has(p) || publicPrefixes.some(prefix => pathUnder(p, prefix)); }
function isReadMethod(method: string) { return method === "GET" || method === "HEAD" || method === "OPTIONS"; }
/**
 * Express's extended query parser turns `?auditId[]=AUD-002` into an array. A
 * string-only check would then authorize an empty scope while the handler's
 * String(...) call produced AUD-002. Reject every non-string audit identifier.
 */
function scalarAuditId(value: unknown, source: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  throw new AssuranceAccessError(`auditId must be a single string; ${source} supplied an array or object instead.`, 400);
}
export function auditIdFromRequest(req: Request): string {
  const fromPath = scalarAuditId(req.params.auditId, "the path");
  if (fromPath) return fromPath;
  const fromQuery = scalarAuditId(req.query.auditId, "the query");
  // A read must never take its scope from a request body. The handlers read the query,
  // so the boundary must authorize that exact value rather than a body-supplied alias.
  if (isReadMethod(req.method)) return fromQuery;
  const fromBody = scalarAuditId(req.body?.auditId, "the body");
  if (fromQuery && fromBody && fromQuery !== fromBody) throw new AssuranceAccessError("Conflicting auditId values in the query and body; the request is ambiguous.", 400);
  return fromBody || fromQuery;
}
export function guardRoute(handler: RequestHandler): RequestHandler {
  return (req, res, next) => { Promise.resolve(handler(req, res, next)).catch(next); };
}
export function installApiBoundary(app: Express) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = normalized(req.path);
    const isMcp = path === "/mcp" || path === "/api/mcp" || path.startsWith("/api/mcp/");
    if ((!path.startsWith("/api/") && !isMcp) || isPublicPath(path)) return next();
    // GET and HEAD are read-only by contract. Accepting a body on them creates two
    // possible audit scopes (the query the handler reads, the body a proxy may inspect).
    const carriesBody = Number(req.headers["content-length"] ?? 0) > 0 || Boolean(String(req.headers["transfer-encoding"] ?? "").trim());
    if (isReadMethod(req.method) && carriesBody) {
      return res.status(400).json({ ok: false, error: "GET and HEAD requests must not carry a request body." });
    }
    // Socra's original operations keep Socra's original authentication. Only local Part 21 operations use this boundary.
    if (path.startsWith("/api/v1/") && !localConnectorPaths.some(prefix => path.startsWith(prefix))) return next();
    // Fail closed on a non-scalar audit identifier before any handler can stringify it.
    try { scalarAuditId(req.query.auditId, "the query"); scalarAuditId(req.body?.auditId, "the body"); }
    catch (failure) { return next(failure); }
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
export function enforcePathPolicy(req: Request, principal: AssurancePrincipal) {
  const path = normalized(req.path);
  const administration = administrationPaths.some(prefix => pathUnder(path, prefix));
  if (administration) requireAdministrator(principal);
  if (operationalPaths.some(prefix => pathUnder(path, prefix)) && path !== "/api/evidence/vault/status") {
    // Administrator-only operations are global controls, not audit-owned records.
    // They have already passed requireAdministrator and do not carry an auditId.
    if (administration) return;
    const auditId = auditIdFromRequest(req);
    const globalRead = !auditId && globalOperationalPaths.some(prefix => pathUnder(path, prefix));
    if (globalRead) return;
    // Audit-owned routes must name their audit. A missing auditId is not permission to
    // return an unscoped cross-audit collection; the handler may still return 400.
    if (!auditId && auditRequiredPrefixes.some(prefix => pathUnder(path, prefix))) throw new AssuranceAccessError("An explicit auditId is required for this operational route.", 400);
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
    if (normalized(req.path).startsWith("/api/oauth/")) return next();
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
