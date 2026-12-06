import "../mysql-datetime-compat";
import "dotenv/config";
import { listAuditAlerts, raiseAuditAlerts, acknowledgeAuditAlert, resolveAuditAlert, getAuditAlertTrace } from "../alerts";
import { deliverAlertWebhook, listAlertDeliveries, webhookConfiguration } from "../alert-webhook";
import crypto from "node:crypto";
import express from "express";
import type { Request, Response } from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { invokeLLM } from "./llm";
import { decideProfile, getProfile, listProfiles, roleRoster, submitProfile, userByOpenId } from "../user-profiles";
import { registerNasikoRoutes, myKeys, saveMyKey, makeMyDefault, companyKeys, saveCompanyKey, makeCompanyDefault } from "./nasiko";
import { createAppUser, createInvite, getUserByOpenId, listAppUsers, setCompanyFallback, updateAppUser, usageReport } from "../ai-accounts";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { callMcpTool, getMcpManifest } from "../mcp";
import { buildAuditReadinessReport, exportBitemporalGraph, finalizeAuditReport, getAgentActivity, getAgentKitManifest, reportToCsv, runAuditSkill, simulateCustomAuditExecution, simulateFullAuditExecution } from "../agentkit";
import { approveRoutedFinalReport, listReportApprovalTasks, routeFinalReportApproval } from "../report-approval";
import { listAssurancePeople, shapePeopleDirectory } from "../people";
import { listApprovalRules } from "../approval-rules";
import { appendKanbanCommunication, attachKanbanAsset, createKanbanItem, listKanbanItems, moveKanbanItem, recordKanbanSkillRun } from "../kanban-store";
import { activateCardSkill } from "../kanban-skill";
import { ensureAuditBaseline } from "../audit-baseline";
import { ontologyStorageStatus, syncOntologySnapshot } from "../ontology-store";
import { getReportDraft, registerEvidence } from "../evidence";
import { assessControlledRemediationImpact, getAuditProfiles, getControlledRegulatoryPack, traverseControlledRegulatoryTree } from "../regulatory-runtime";
import { acknowledgeComplianceWarning, answerGroundedQuestion, answerLiveGroundedQuestion, configureAiProvider, getAiStatus, runFindingIntakeDialogue } from "../ai";
import { aiAnswerCacheKey, consumeAiQuota, readAiAnswerCache, writeAiAnswerCache } from "../ai-usage";
import { getEccCatalog, getEmbeddedEccModule } from "../../shared/ecc";
import { decideGovernanceItem, getGovernanceBoard, moveGovernanceItem } from "../governance-store";
import { controlAgent, getAgentRegistry } from "../agent-runtime";
import { getVendoredEccLibrary } from "../ecc-library";
import { renderEmbeddedEccDashboard } from "../ecc-dashboard";
import { buildControlledPolicyGraph, compileControlledDocumentToPolicy, evaluateControlledPolicy, getControlledPolicyCoverage, getControlledPolicyPack } from "../policy-runtime";
import { approveWorkbookImport, compareSnapshots, getExcelAdapterStatus, importWorkbookPayload, listPendingWorkbookApprovals, listSampleWorkbooks, readWorkbookSample } from "../xlsx-adapter";
import { buildAuditWorkbook, ingestAuditWorkbook } from "../audit-workbook";
import { addHitlMessage, assignHitlItem, canDecideHitl, createHitlItem, decideHitlItem, getHitlItem, hitlSummary, listHitlItems } from "../hitl-store";
import { getServiceHealth } from "../service-health";
import { handleMcpJsonRpc, mcpHttpReply } from "../mcp-protocol";
import { eventPageWindow, getEventStoreStatus, listAssuranceEvents } from "../event-store";
import { connectorStatus, runWeeklySourceSync } from "../weekly-sync";
import { checkConnector } from "../connector-registry";
import { callConnectedTool, createConnectToken, listConnectTokens, revokeConnectToken } from "../connect-api";
import { generateSyntheticPart21Decision, getDocumentControlStatus, listControlledDocuments, notarizeDocumentWithHederaDemo, registerControlledDocument, reviewDocumentCybersecurity } from "../document-control";
import { getGroundedGraphContext, getGraphStoreStatus, listAuditGraphProjection, validateGraphOntology } from "../graph-store";
import { getDomainPortfolio, getDomainStoreStatus, getStoreDatabase, listAudits, writeDomainRecordWithEvent } from "../domain-store";
import { getConfigurationStoreStatus, getControlledConfiguration, listControlledConfigurations, listControlledConfigurationPayloads } from "../config-store";
import { getMergedStudioOpenApi, getStudioGatewayStatus, studioProxyMiddleware } from "../studio-gateway";
import { resolveRequestPrincipal, AssuranceAccessError, runAsPrincipal, currentPrincipal, assertAuditPermission, requireAdministrator, revokeAccessGrant } from "../access-control";
import { configurationGovernanceConfigured, configurePart21ConfigurationGovernance } from "../config-governance-bootstrap";
import { installApiBoundary, installCsrfBoundary } from "../api-guard";
import { createNamedPerson, effectivePermissions, permissionGranted, requireAreaPermission, rbacSnapshot, upsertRbacRole } from "../rbac";
import { configureEvidenceRuntime as configureVaultRuntime } from "../evidence-vault";
import { resolveCitations } from "../citation-resolver";
import { findingsCiting, regulatoryGraphStatus, regulatoryProjectionReadiness } from "../regulatory-graph";
import { activateRegulatoryGraphForAudit } from "../regulatory-activation";
import { nuclearPart21Skills } from "../../shared/nuclear-skills";
import { reconcilePart21Supervision, supervisePart21Case, supervisionStatus, temporalIsConfigured } from "../part21-supervision";
import { deleteUserConnector, getMuseSettings, getUserConnectorStatus, museReadiness, setMuseSettings, setUserConnector } from "../muse-settings";
import { createPart21CaseRecord, getPart21Case, listPart21Cases, loadCalendarPolicy, part21ClockBrief, part21ProcessReference, recordPart21Fact } from "../part21-case";
import { getPart21Method } from "../part21-method";
import { getClaudeProvenance, getSkillRegistry } from "../skill-registry";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { decideStageGate, getOperation, initializeStages, listOperations, listStages, programDashboard, recordStageEvidence, requireOperationRecordType, rulesReference, saveOperation, startStage, transitionOperation } from "../part21-operations";
import { clockWorkerStatus, runClockWorkerOnce, startClockWorker } from "../part21-clock-worker";
import { normalizePart21Citations } from "../part21-citation-normalize";
import { generateOperationDocument } from "../part21-outputs";
import { listDomainRecords } from "../domain-store";
import { verifyProcessCitations, verifyProcessModelCoverage } from "../part21-citation-verify";
import { ingestEcfrSource, listSourceSnapshots, getRegulatorySnapshot } from "../regulatory-source";
import { getEvidenceVaultStatus, readEvidenceAsset, verifyEvidenceAsset } from "../evidence-vault";
import { issueAccessGrant, listAccessGrants } from "../access-control";
import { activateConfigurationVersion, getConfigurationDiff, proposeConfigurationVersion, retireConfigurationVersion, reviewConfigurationVersion } from "../config-governance";

import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { publicBaseUrl } from "./public-url";
import { mfaEnabledUserIds, resetMfa } from "./mfa";
import { listRuntimeSettings, updateRuntimeSetting } from "../runtime-settings";

async function respondToConnectedTool(req: Request, res: Response, tool: string) {
  try {
    const body = req.body && typeof req.body === "object" ? { ...req.body } as Record<string, unknown> : {};
    const result = await callConnectedTool(req, tool, body, body.confirm === true);
    if ("status" in result && result.status !== undefined) return res.status(result.status).json(result);
    return res.json(result);
  } catch (error) {
    console.error(`[Connector] ${tool} failed`, error);
    return res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Connector tool unavailable", tool, databaseGroundingRequired: true, retryable: true });
  }
}

function firstForwardedValue(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw ?? "").split(",")[0].trim();
}

function publicOrigin(req: Request) {
  if (typeof process.env.STUDIO_PUBLIC_URL === "string" && process.env.STUDIO_PUBLIC_URL.trim()) return process.env.STUDIO_PUBLIC_URL.trim();
  const forwardedHost = firstForwardedValue(req.headers["x-forwarded-host"]);
  const forwardedProto = firstForwardedValue(req.headers["x-forwarded-proto"]) || req.protocol;
  return `${forwardedProto}://${forwardedHost || req.get("host")}`;
}

async function temporalSupervisorHealth(): Promise<{ reachable: boolean; workerState?: string; lastOutboxSuccessAt?: string | null; lastOutboxError?: string | null }> {
  const host = process.env.TEMPORAL_HEALTH_HOST || "127.0.0.1";
  const port = process.env.TEMPORAL_HEALTH_PORT || "8090";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const response = await fetch(`http://${host}:${port}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return { reachable: false };
    const body = (await response.json()) as any;
    return { reachable: Boolean(body?.ready), workerState: body?.workerState, lastOutboxSuccessAt: body?.lastOutboxSuccessAt ?? null, lastOutboxError: body?.lastOutboxError ?? null };
  } catch { return { reachable: false }; }
}

/**
 * Express 4 does not observe rejected promises. A handler that throws after `await` would leave
 * the request open until the client times out, which is indistinguishable from a hang. Every
 * registered route is wrapped so a rejection becomes an explicit JSON error with a defensible
 * status: 4xx for bad input, 404 for missing records, 503 for unconfigured services, 500 otherwise.
 */
function requireWritePrincipal() {
  const principal = currentPrincipal();
  if (principal.access !== "make_changes" || principal.id === "read-only-visitor") {
    throw new AssuranceAccessError("This operation requires a signed-in identity with make-changes access.", 403);
  }
  return principal;
}

async function requireArea(area: string, action: any) {
  return requireAreaPermission(currentPrincipal(), area, action);
}

async function requireAuditOrReviewWrite(principal: ReturnType<typeof currentPrincipal>) {
  const permissions = await effectivePermissions(principal);
  if (permissionGranted(permissions, "audit", "write") || permissionGranted(permissions, "governance", "decide") || permissionGranted(permissions, "data", "administer")) return;
  throw new AssuranceAccessError("This operation requires audit write access or qualified review authority.", 403);
}

function connectorAdministrationAllowed(req: any) {
  const key = process.env.CONNECT_ADMIN_KEY;
  if (key && req.headers["x-connect-admin-key"] === key) return true;
  try { requireAdministrator(currentPrincipal()); return true; } catch { return false; }
}

function respondWithError(res: any, error: unknown) {
  if (res.headersSent) return;
  const message = error instanceof Error ? error.message : "Request failed";
  const explicit = typeof (error as any)?.status === "number" ? Number((error as any).status) : undefined;
  const missing = /not found|does not exist|no such|does not belong/i.test(message);
  const forbidden = /missing permission|permission required|not authorized|look-only/i.test(message);
  const conflict = /baseline|conflict|already active|already retired/i.test(message);
  const invalid = /\brequired\b|\brequires\b|no default operational identity|unsupported|^Invalid |must be|must not|is not allowed|already exists|cannot|not permitted|not present|Attach originals/i.test(message);
  const unavailable = /not configured|unavailable|not available/i.test(message);
  const status = explicit ?? (forbidden ? 403 : missing ? 404 : conflict ? 409 : invalid ? 400 : unavailable ? 503 : 500);
  if (status >= 500) console.error(`[api] ${message}`);
  res.status(status).json({ ok: false, error: message });
}

const jsonRoute = (handler: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
  try { await handler(req, res); }
  catch (error) { respondWithError(res, error); }
};

async function startServer() {
  const app = express();
  const server = createServer(app);
  configurePart21ConfigurationGovernance();
  // The API boundary compares lower-cased paths, but Express must not route an
  // upper-case alias to a lower-case handler before that boundary can reject it.
  app.set("case sensitive routing", true);
  // Configure body parser with larger size limit for file uploads
  // Evidence is capped at 10 MiB after base64 decoding; 16 MiB admits the encoded form
  // with JSON overhead without allowing arbitrary multi-megabyte request bodies.
  app.use(express.json({ limit: "48mb" }));
  app.use(express.urlencoded({ limit: "16mb", extended: true }));
  installCsrfBoundary(app);
  installApiBoundary(app);
  for (const method of ["get", "post", "put", "patch", "delete"] as const) {
    const register = (app as any)[method].bind(app);
    (app as any)[method] = (path: any, ...handlers: any[]) => register(path, ...handlers.map((handler: any) => {
      if (typeof handler !== "function" || handler.length >= 4) return handler;
      return (req: any, res: any, next: any) => {
        try {
          const result = handler(req, res, next);
          if (result && typeof result.then === "function") result.catch((error: unknown) => respondWithError(res, error));
        } catch (error) { respondWithError(res, error); }
      };
    }));
  }
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  // Every request runs inside a principal context so downstream services (the evidence vault,
  // the Kanban, the graph) can authorize the caller without each route re-deriving identity.
  app.use((req, res, next) => {
    const run = async () => {
      let principal: any;
      try { principal = await principalOrReadOnly(req, ""); }
      catch { return next(); }
      (req as any).assurancePrincipal = principal;
      return runAsPrincipal(principal, () => next());
    };
    run().catch(() => next());
  });

  // The evidence runtime is a hard dependency of the Kanban and the document vault. It is
  // configured once at startup; authorization is evaluated per request against the live
  // principal, so a look-only visitor can read but never write.
  configureVaultRuntime({
    authorize: async (principal: any, auditId: string, action: any) => {
      // The vault receives an actor identifier from record payloads. Resolve it
      // back to the authenticated session principal so a signed-in administrator
      // is not treated as an anonymous record with no audit grants.
      let effective = principal;
      try {
        const session = currentPrincipal();
        if (session && principal?.id === session.id) effective = session;
      } catch {
        // Unauthenticated background work still uses the explicit principal.
      }
      assertAuditPermission(effective, auditId, action !== "read");
    },
    resolvePrincipal: async () => currentPrincipal(),
  });

  app.get("/api/domain/status", async (_req, res) => res.json(await getDomainStoreStatus()));
  app.get("/api/domain/audits", async (_req, res) => {
    const audits = await listAudits();
    // Authorization is resolved from the database on every request, so a grant issued after the
    // browser loaded its session is visible on the next register refresh. Returning the whole
    // register and hiding rows client-side made a stale session look like an empty portfolio.
    const principal = currentPrincipal();
    const visible = principal.isAdmin
      ? audits
      : audits.filter((audit: any) => principal.auditIds.includes(String(audit.id)));
    // The owner's name was copied onto the audit when it was created. Show the account's current
    // name instead, so a renamed person is not shown under an old name.
    const ownerIds = [...new Set(visible.map((audit: any) => audit.ownerPrincipalId || audit.ownerOpenId).filter(Boolean))];
    const names = new Map<string, string>();
    await Promise.all(ownerIds.map(async (openId: any) => {
      const user = await getUserByOpenId(String(openId)).catch(() => null);
      if (user?.name) names.set(String(openId), user.name);
    }));
    const named = visible.map((audit: any) => {
      const current = names.get(String(audit.ownerPrincipalId || audit.ownerOpenId || ""));
      return current ? { ...audit, owner: current } : audit;
    });
    return res.json({ source: "mysql-database", audits: named, authorized: true, total: named.length });
  });
  // Governed audit profiles come from the controlled configuration table, never from fixtures.
  // The launch screen needs this before an audit exists, so it is not audit-scoped.
  app.get("/api/nuclear/profiles", async (_req, res) => {
    try { res.json(await getAuditProfiles()); }
    catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Governed audit profiles are unavailable." }); }
  });
  app.post("/api/domain/audits", async (req, res) => {
    try {
      const principal = currentPrincipal();
      // Creating an audit is an ordinary auditor activity, not an administrative one. A
      // look-only principal may read the register but must not open a new engagement.
      if (principal.access !== "make_changes") throw new AssuranceAccessError("You do not have permission to create an audit at this time. Ask an administrator to review your role assignment.", 403);
      if (principal.writeBlockedReason) throw new AssuranceAccessError(principal.writeBlockedReason, 403);
      // An organization's administrators open audits for it whatever their work role; others need the audit-create permission.
      if (principal.orgRole !== "admin") await requireAreaPermission(principal, "audit", "create");
      const raw = req.body ?? {};
      for (const field of ["title", "scope", "due", "profileId"] as const) {
        if (raw[field] !== undefined && typeof raw[field] !== "string") return res.status(400).json({ error: `${field} must be a string.` });
      }
      const title = String(raw.title ?? "").trim();
      const scope = String(raw.scope ?? "").trim();
      const due = String(raw.due ?? "").trim();
      const profileId = String(raw.profileId ?? "").trim();
      const requestedStandard = String(req.body?.standard ?? "").trim();
      if (!title || !scope || !due || !profileId) return res.status(400).json({ error: "title, scope, due and profileId are required." });
      const industry = String(raw.industry ?? "nuclear").trim();
      if (industry !== "nuclear") return res.status(400).json({ error: "Only nuclear (10 CFR Part 21) audits are available. Other industries are coming soon." });
      const parsedDue = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(`${due}T00:00:00.000Z`) : null;
      if (!parsedDue || Number.isNaN(parsedDue.getTime()) || parsedDue.toISOString().slice(0, 10) !== due) return res.status(400).json({ error: "due must be a real calendar date in ISO form (YYYY-MM-DD)." });
      const { profiles } = await getAuditProfiles();
      const profile = profiles.find(item => item.id === profileId);
      if (!profile) return res.status(400).json({ error: `Unknown governed audit profile ${profileId}.` });
      if (profile.status !== "active") return res.status(409).json({ error: `Audit profile ${profileId} is ${profile.status}; only an active profile may scope a new audit.` });
      const standard = requestedStandard || String((profile as any).standard ?? "").trim();
      if (!standard) return res.status(400).json({ error: "An applicable standard is required; the selected profile does not declare one." });
      const existing = await listAudits();
      const highest = existing.reduce((max: number, audit: any) => {
        const match = /^AUD-(\d+)$/.exec(String(audit.id ?? ""));
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0);
      const formattedDue = new Date(`${due}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const auditId = `AUD-${String(highest + attempt).padStart(3, "0")}`;
        const payload = {
          id: auditId, title, scope, standard, due: formattedDue, dueDate: due, industry: "nuclear", regulation: "10 CFR Part 21",
          status: "Planned", owner: principal.actor, ownerPrincipalId: principal.id, ...(principal.orgId ? { orgId: principal.orgId } : {}), progress: 0, findings: 0, evidence: "0 / 0 linked",
          auditProfileId: profile.id, auditProfileVersion: profile.version, auditProfileTitle: profile.title,
          regulationSets: (profile as any).regulationSets ?? [], requiredProvisionIds: (profile as any).requiredProvisionIds ?? [],
          createdAt: new Date().toISOString(), createdBy: principal.actor,
        };
        try {
          const written = await writeDomainRecordWithEvent(
            { recordType: "audit", recordId: auditId, auditId, payload },
            { expectedRevision: 0, actor: principal.id, createOnly: true },
            { id: `EVT-${crypto.randomUUID()}`, type: "audit.created", actor: principal.id, auditId, entityId: auditId, payload: { title, scope, standard, dueDate: due, auditProfileId: profile.id, auditProfileVersion: profile.version, source: "launch-screen" } },
          );
          // A new audit must not open onto five empty Kanban columns. The baseline is a
          // projection of the governed profile, active phase guide and active skill contracts.
          // A baseline failure must not roll back the audit record; it is returned explicitly.
          let baseline: unknown;
          try {
            baseline = await ensureAuditBaseline(auditId, {
              ...principal,
              auditIds: [...new Set([...(principal.auditIds ?? []), auditId])],
              auditWriteIds: [...new Set([...(principal.auditWriteIds ?? []), auditId])],
            });
          } catch (error) {
            baseline = { ok: false, auditId, error: error instanceof Error ? error.message : "Baseline generation failed." };
          }
          return res.status(201).json({ source: "mysql-database", audit: { ...payload, recordId: auditId, auditId, revision: written.record.revision }, baseline });
        } catch (error) {
          if (attempt === 5) throw error;
        }
      }
      return res.status(409).json({ error: "Audit identifier allocation collided five times; refresh the register and retry." });
    } catch (error) {
      const status = error instanceof AssuranceAccessError ? error.status : 500;
      return res.status(status).json({ error: error instanceof Error ? error.message : "Audit creation failed." });
    }
  });
  app.get("/api/domain/portfolio", async (req, res) => res.json(await getDomainPortfolio(typeof req.query.auditId === "string" ? req.query.auditId : "")));
  app.get("/api/configuration/status", async (_req, res) => res.json(await getConfigurationStoreStatus()));
  app.get("/api/configuration/catalog", async (req, res) => res.json({ source: "mysql-database", configurations: await listControlledConfigurations(typeof req.query.kind === "string" ? req.query.kind as any : undefined) }));
  app.get("/api/configuration/:kind/:configId", async (req, res) => res.json(await getControlledConfiguration(req.params.kind as any, req.params.configId, typeof req.query.version === "string" ? req.query.version : undefined)));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  app.get("/api/mcp/tools", async (_req, res) => {
    res.json(await getMcpManifest());
  });
  app.post("/api/mcp/call", async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const args = req.body?.arguments && typeof req.body.arguments === "object" ? req.body.arguments : {};
    res.json({ tool: name, data: await callMcpTool(name, args) });
  });
  app.get("/api/mcp", (_req, res) => res.json({ name: "part21-assurance-os", endpoint: "/api/mcp", transport: "Streamable HTTP", protocol: "MCP JSON-RPC 2.0" }));
  app.post("/api/mcp", async (req, res) => {
    const reply = await mcpHttpReply(req.body, String(req.headers.accept ?? ""));
    if (reply.status === 202) return res.status(202).end();
    if (reply.sse !== undefined) { res.setHeader("content-type", "text/event-stream"); res.setHeader("cache-control", "no-store"); return res.end(reply.sse); }
    res.type("application/json").json(reply.json);
  });
  app.get("/api/v1/studio/merge-status", (req, res) => res.json(getStudioGatewayStatus(`${req.protocol}://${req.get("host")}`)));
  app.get("/api/v1/openapi.json", async (req, res) => {
    const publicUrl = publicOrigin(req);
    try {
      res.json(await getMergedStudioOpenApi(publicUrl));
    } catch (error) {
      res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Merged Studio OpenAPI unavailable.", gateway: getStudioGatewayStatus(publicUrl) });
    }
  });
  app.post("/api/v1/connect/tokens", async (req, res) => {
    if (!connectorAdministrationAllowed(req)) return res.status(403).json({ error: "Connector administration requires an application administrator or the connector administration key." });
    res.json(await createConnectToken({ label: String(req.body?.label ?? "Meta Muse"), actor: String(req.body?.actor ?? ""), role: String(req.body?.role ?? ""), auditId: req.body?.auditId ? String(req.body.auditId) : undefined, access: req.body?.access === "make_changes" ? "make_changes" : "look_only" }));
  });
  app.get("/api/v1/connect/tokens", async (req, res) => {
    if (!connectorAdministrationAllowed(req)) return res.status(403).json({ error: "Connector administration requires an application administrator or the connector administration key." });
    res.json({ tokens: await listConnectTokens() });
  });
  app.post("/api/v1/connect/tokens/:tokenId/revoke", async (req, res) => {
    if (!connectorAdministrationAllowed(req)) return res.status(403).json({ error: "Connector administration requires an application administrator or the connector administration key." });
    res.json(await revokeConnectToken(req.params.tokenId, String(currentPrincipal()?.actor ?? "Connector administrator")));
  });
  app.post("/api/v1/tools/:tool", async (req, res) => {
    const result = await callConnectedTool(req, req.params.tool, req.body && typeof req.body === "object" ? { ...req.body } : {}, req.body?.confirm === true);
    if ("status" in result && result.status !== undefined) return res.status(result.status).json(result);
    res.json(result);
  });
  // These paths are the stable merge surface advertised by the combined Studio OpenAPI document.
  app.post("/api/v1/part21/field/kanban/list", async (req, res) => respondToConnectedTool(req, res, "field_kanban_list"));
  app.post("/api/v1/part21/field/kanban/create", async (req, res) => respondToConnectedTool(req, res, "field_kanban_create"));
  app.post("/api/v1/part21/field/kanban/move", async (req, res) => respondToConnectedTool(req, res, "field_kanban_move"));
  app.post("/api/v1/part21/field/kanban/attach", async (req, res) => respondToConnectedTool(req, res, "field_kanban_attach"));
  app.post("/api/v1/part21/audit/brief", async (req, res) => respondToConnectedTool(req, res, "check_audit_readiness"));
  app.post("/api/v1/part21/audit/brief-agent", async (req, res) => respondToConnectedTool(req, res, "audit_brief_agent"));
  app.post("/api/v1/part21/agent/dialogue", async (req, res) => respondToConnectedTool(req, res, "agent_intake"));
  app.post("/api/v1/part21/excel/list-workbooks", async (req, res) => respondToConnectedTool(req, res, "excel_list_workbooks"));
  app.post("/api/v1/part21/excel/import", async (req, res) => respondToConnectedTool(req, res, "excel_import_workbook"));
  app.post("/api/v1/part21/excel/compare", async (req, res) => respondToConnectedTool(req, res, "excel_compare_revision"));
  app.post("/api/v1/part21/excel/approve", async (req, res) => respondToConnectedTool(req, res, "excel_approve_import"));
  app.post("/api/v1/part21/tools/:tool", async (req, res) => respondToConnectedTool(req, res, req.params.tool));
  // The published connector contract advertises these paths without the /part21 segment.
  // They must be answered locally before the upstream proxy claims the /api/v1 namespace,
  // otherwise a Muse call reaches the Studio and returns its 404 instead of a Part 21 result.
  const connectorAliases: Array<[string, string]> = [
    ["/api/v1/field/kanban/list", "field_kanban_list"],
    ["/api/v1/field/kanban/create", "field_kanban_create"],
    ["/api/v1/field/kanban/move", "field_kanban_move"],
    ["/api/v1/field/kanban/attach", "field_kanban_attach"],
    ["/api/v1/audit/brief", "check_audit_readiness"],
    ["/api/v1/audit/brief-agent", "audit_brief_agent"],
    ["/api/v1/agent/dialogue", "agent_intake"],
    ["/api/v1/excel/list-workbooks", "excel_list_workbooks"],
    ["/api/v1/excel/import", "excel_import_workbook"],
    ["/api/v1/excel/compare", "excel_compare_revision"],
    ["/api/v1/excel/approve", "excel_approve_revision"],
  ];
  for (const [path, tool] of connectorAliases) {
    app.post(path, async (req, res) => respondToConnectedTool(req, res, tool));
  }

  app.use("/api/v1", studioProxyMiddleware);
  app.get("/mcp", (_req, res) => res.json({ name: "part21-assurance-os", endpoint: "/mcp", transport: "Streamable HTTP", protocol: "MCP JSON-RPC 2.0", instructions: "POST initialize, tools/list, tools/call, resources/list, or resources/read requests to this endpoint." }));
  app.post("/mcp", async (req, res) => {
    const reply = await mcpHttpReply(req.body, String(req.headers.accept ?? ""));
    if (reply.status === 202) return res.status(202).end();
    if (reply.sse !== undefined) { res.setHeader("content-type", "text/event-stream"); res.setHeader("cache-control", "no-store"); return res.end(reply.sse); }
    res.type("application/json").json(reply.json);
  });
  app.get("/api/events/status", async (_req, res) => res.json(await getEventStoreStatus()));
  app.get("/api/events", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
    if (auditId) assertAuditPermission(principal, auditId, false);
    const page = eventPageWindow(req.query.limit, req.query.offset);
    const events = await listAssuranceEvents({
      type: typeof req.query.type === "string" ? req.query.type : undefined,
      entityId: typeof req.query.entityId === "string" ? req.query.entityId : undefined,
      auditId: auditId || undefined,
      auditIds: auditId || principal.isAdmin ? undefined : principal.auditIds,
      ...page,
    });
    const visible = principal.isAdmin ? events : events.filter(event => event.auditId && principal.auditIds.includes(event.auditId));
    res.json(visible);
  }));
  app.get("/api/graph/projection-events", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
    if (auditId) assertAuditPermission(principal, auditId, false);
    const page = eventPageWindow(req.query.limit, req.query.offset);
    const events = await listAssuranceEvents({
      type: "graph_projection_completed",
      auditId: auditId || undefined,
      auditIds: auditId || principal.isAdmin ? undefined : principal.auditIds,
      entityId: typeof req.query.entityId === "string" ? req.query.entityId : undefined,
      ...page,
    });
    const visible = principal.isAdmin ? events : events.filter(event => event.auditId && principal.auditIds.includes(event.auditId));
    res.json(visible);
  }));
  app.post("/api/sync/weekly", async (_req, res) => {
    const principal = requireWritePrincipal();
    requireAdministrator(principal);
    res.json(await runWeeklySourceSync(principal.actor));
  });
  // ── AI keys, people and chargeback (keys live in Nasiko, never in this app) ──
  const aiError = (res: any, error: unknown) => {
    const status = (error as any)?.status;
    res.status(typeof status === "number" ? status : 500).json({ ok: false, error: error instanceof Error ? error.message : "Request failed." });
  };
  const signedInPerson = async () => {
    const principal = requireWritePrincipal();
    const user = await getUserByOpenId(principal.id);
    return { principal, person: { principalId: principal.id, actor: user?.name || principal.actor, email: user?.email ?? null } };
  };
  const monthRange = (req: any) => {
    const now = new Date();
    const from = req.query?.from ? new Date(String(req.query.from)) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const to = req.query?.to ? new Date(String(req.query.to)) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) throw Object.assign(new Error("Choose a valid date range."), { status: 400 });
    return { from, to };
  };
  const keyInput = (req: any) => ({ provider: String(req.body?.provider ?? ""), apiKey: String(req.body?.apiKey ?? ""), model: String(req.body?.model ?? ""), makeDefault: req.body?.makeDefault !== false });

  app.get("/api/me/ai-keys", async (_req, res) => {
    try { const { person } = await signedInPerson(); res.json({ ok: true, ...(await myKeys(person)) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/me/ai-keys", async (req, res) => {
    try { const { person } = await signedInPerson(); res.json({ ok: true, ...(await saveMyKey(person, keyInput(req))) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/me/ai-keys/:id/default", async (req, res) => {
    try { const { person } = await signedInPerson(); res.json({ ok: true, ...(await makeMyDefault(person, req.params.id)) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/me/ai-keys/test", async (_req, res) => {
    try {
      await signedInPerson();
      const started = Date.now();
      const result: any = await invokeLLM({ messages: [{ role: "user", content: "Reply with exactly: Part 21 AI connection OK" }], maxTokens: 20, feature: "connection-test" });
      res.json({ ok: true, reply: result?.choices?.[0]?.message?.content ?? null, model: result?.model ?? null, usage: result?.usage ?? null, ms: Date.now() - started });
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/me/ai-usage", async (req, res) => {
    try { const { principal } = await signedInPerson(); const range = monthRange(req); res.json({ ok: true, ...range, ...(await usageReport({ ...range, principalId: principal.id })) }); } catch (error) { aiError(res, error); }
  });

  app.get("/api/admin/ai-company-key", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); res.json({ ok: true, ...(await companyKeys()) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/ai-company-key", async (req, res) => {
    try { requireAdministrator(requireWritePrincipal()); res.json({ ok: true, ...(await saveCompanyKey(keyInput(req))) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/ai-company-key/:id/default", async (req, res) => {
    try { requireAdministrator(requireWritePrincipal()); res.json({ ok: true, ...(await makeCompanyDefault(req.params.id)) }); } catch (error) { aiError(res, error); }
  });
  // Ontology as OWL/Turtle and the audit graph as RDF triples (bitemporal assertions included).
  app.get("/api/ontology.ttl", async (req, res) => {
    try {
      currentPrincipal();
      const { ontologyToTurtle } = await import("../ontology-rdf");
      const version = typeof req.query.version === "string" && req.query.version ? req.query.version : undefined;
      const ontology = await getControlledConfiguration<any>("ontology", process.env.PART21_ONTOLOGY_CONFIG_ID ?? "part21-assurance-ontology", version);
      const approval = ontology.approvedBy ? `# Approved by ${ontology.approvedBy} at ${ontology.approvedAt}\n` : `# Status ${ontology.status}: no recorded human approval\n`;
      res.type("text/turtle").set("Content-Disposition", `inline; filename="part21-ontology-${ontology.version}.ttl"`).send(approval + ontologyToTurtle({ ...ontology.payload, version: ontology.version }));
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/ontology/proposed.ttl", async (_req, res) => {
    try {
      currentPrincipal();
      const { mergeOntology, ontologyToTurtle } = await import("../ontology-rdf");
      const active = await getControlledConfiguration<any>("ontology", process.env.PART21_ONTOLOGY_CONFIG_ID ?? "part21-assurance-ontology");
      res.type("text/turtle").send(ontologyToTurtle(mergeOntology(active.payload)));
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/ontology/update", async (_req, res) => {
    try {
      currentPrincipal();
      const { validateOntologyDefinition } = await import("../ontology-store");
      const { mergeOntology, loadOntologyAdditions } = await import("../ontology-rdf");
      const configId = process.env.PART21_ONTOLOGY_CONFIG_ID ?? "part21-assurance-ontology";
      const active = await getControlledConfiguration<any>("ontology", configId);
      const additions = loadOntologyAdditions();
      const merged = mergeOntology(active.payload as any, additions);
      validateOntologyDefinition(merged);
      const known = (await listControlledConfigurations("ontology" as any)).filter((r: any) => r.configId === configId);
      res.json({ ok: true, active: { version: active.version, approvedBy: active.approvedBy ?? null, approvedAt: active.approvedAt ?? null, classes: active.payload.classes.length, relations: active.payload.relations.length }, proposed: { version: additions.version, classes: merged.classes.length, relations: merged.relations.length, addedClasses: merged.classes.length - active.payload.classes.length, addedRelations: merged.relations.length - active.payload.relations.length, summary: additions.summary }, existing: known.find((r: any) => r.version === additions.version) ?? null });
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/ontology/propose-update", async (_req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const { proposeOntologyUpdate } = await import("../platform-decisions");
      res.json({ ok: true, ...(await proposeOntologyUpdate(principal.actor)), next: "Approve it in the HITL inbox under Platform decisions." });
    } catch (error) { aiError(res, error); }
  });
  // Platform decisions (shared configuration) are approved by a platform administrator in the HITL inbox.
  app.get("/api/platform/decisions", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); const { listPlatformDecisions } = await import("../platform-decisions"); res.json({ ok: true, items: await listPlatformDecisions() }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/platform/decisions/:id", async (req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const { decidePlatformDecision } = await import("../platform-decisions");
      res.json({ ok: true, ...(await decidePlatformDecision(String(req.params.id), { decision: req.body?.decision, rationale: req.body?.rationale }, principal.actor)) });
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/graph/backfill-cases", async (_req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); const { backfillCaseGraph } = await import("../platform-decisions"); res.json({ ok: true, ...(await backfillCaseGraph(principal.actor)) }); } catch (error) { aiError(res, error); }
  });
  app.get("/api/graph/triples", async (req, res) => {
    try {
      const principal = currentPrincipal();
      const auditId = String(req.query.auditId ?? "").trim();
      if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required." });
      assertAuditPermission(principal, auditId, false);
      const options: any = {};
      if (typeof req.query.asOf === "string" && req.query.asOf) options.asOf = req.query.asOf;
      if (typeof req.query.effectiveAt === "string" && req.query.effectiveAt) options.effectiveAt = req.query.effectiveAt;
      const { graphToNTriples, casesToNTriples } = await import("../ontology-rdf");
      const { listPart21Cases, getPart21Case } = await import("../part21-case");
      // Case triples come from the case records; graph triples from the approved knowledge graph.
      const listed = await listPart21Cases(auditId, principal);
      const cases: any[] = [], schedules = new Map<string, any[]>();
      for (const row of listed) {
        const view: any = await getPart21Case(auditId, row.caseId, principal);
        cases.push(view.facts);
        schedules.set(row.caseId, (view.branches ?? []).filter((b: any) => b.triggerAt).map((b: any) => ({ id: b.id, label: b.label, citation: b.citation, dueAt: b.dueAt, status: b.status })));
      }
      let graph = "";
      try { graph = graphToNTriples(auditId, await listAuditGraphProjection(auditId, options) as any); }
      catch (error) {
        const message = (error as Error)?.message ?? "";
        if (/^Unknown audit/i.test(message)) return res.status(404).json({ ok: false, error: message });
        if (!/human-approved configuration revision/i.test(message)) throw error;
        graph = `# The knowledge graph isn't included: the ontology in force has no recorded human approval. A qualified configuration reviewer approves an ontology revision under Admin → Configuration.\n`;
      }
      const body = graph + casesToNTriples(auditId, cases, schedules);
      res.type(req.query.format === "ttl" ? "text/turtle" : "application/n-triples").set("Content-Disposition", `inline; filename="part21-graph-${auditId}.${req.query.format === "ttl" ? "ttl" : "nt"}"`).send(body);
    } catch (error) { aiError(res, error); }
  });
  // Rule-set versions: what each case is judged under, what changed upstream, and moving open cases.
  app.get("/api/rulesets", async (_req, res) => {
    try { currentPrincipal(); const { currentRuleSet, listRuleSets } = await import("../ruleset"); res.json({ ok: true, current: await currentRuleSet(), known: await listRuleSets() }); } catch (error) { aiError(res, error); }
  });
  app.get("/api/rulesets/updates", async (_req, res) => {
    try { const principal = currentPrincipal(); const { impactAnalysis } = await import("../ruleset"); res.json({ ok: true, ...(await impactAnalysis(principal)) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/rulesets/watch/dismiss", async (_req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); const { dismissRuleWatchAlert } = await import("../ruleset"); res.json({ ok: true, watch: await dismissRuleWatchAlert(principal.actor) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/rulesets/watch/run", async (_req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); const { runRuleWatch } = await import("../ruleset"); res.json({ ok: true, watch: await runRuleWatch(principal.actor) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/rulesets/move", async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      const { moveOpenCases } = await import("../ruleset");
      res.json({ ok: true, ...(await moveOpenCases({ auditId: String(req.body?.auditId ?? ""), caseIds: Array.isArray(req.body?.caseIds) ? req.body.caseIds.map(String) : [], reason: String(req.body?.reason ?? "") }, principal)) });
    } catch (error) { aiError(res, error); }
  });
  // Engineering settings that are not from Part 21 (TokenOps, precedent, evidence storage, orchestration).
  app.get("/api/admin/runtime-settings", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); res.json({ ok: true, ...(await listRuntimeSettings()) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/runtime-settings/:key", async (req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); res.json({ ok: true, ...(await updateRuntimeSetting(String(req.params.key), req.body?.value, req.body?.reason, principal.actor)) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/ai-company-key-fallback", async (req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); await setCompanyFallback(req.body?.enabled === true, principal.actor); res.json({ ok: true, ...(await companyKeys()) }); } catch (error) { aiError(res, error); }
  });

  const usersWithProfiles = async () => {
    const [list, profiles, roster, mfaOn] = await Promise.all([listAppUsers(), listProfiles(), roleRoster(), mfaEnabledUserIds()]);
    const byUser = new Map(profiles.map(p => [p.userId, p]));
    const roleName = new Map(roster.map(r => [r.id, r.name]));
    return list.map(u => {
      const p = byUser.get(u.id) ?? null;
      return { ...u, mfaEnabled: mfaOn.has(u.id), profile: p && { ...p, requestedRoleName: p.requestedRoleId ? roleName.get(p.requestedRoleId) ?? p.requestedRoleId : null, approvedRoleName: p.approvedRoleId ? roleName.get(p.approvedRoleId) ?? p.approvedRoleId : null } };
    });
  };
  app.get("/api/public/roles", async (_req, res) => {
    try { res.json({ ok: true, roles: await roleRoster() }); } catch (error) { aiError(res, error); }
  });
  // Part 21 Advisor (text and voice). Uses the person's own AI key through Nasiko.
  app.post("/api/advisor/chat", express.json({ limit: "200kb" }), async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      const { advisorReply } = await import("../advisor");
      const body = req.body ?? {};
      // Accepts AI SDK UI messages ({ role, parts: [{ type: "text", text }] }) or { role, content }.
      const messages = (Array.isArray(body.messages) ? body.messages : []).map((m: any) => ({
        role: m?.role === "assistant" ? "assistant" : "user",
        content: typeof m?.content === "string" ? m.content : Array.isArray(m?.parts) ? m.parts.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("") : "",
      }));
      const reply = await advisorReply({ messages, auditId: typeof body.auditId === "string" ? body.auditId : undefined, lensId: typeof body.lensId === "string" ? body.lensId : undefined, screen: typeof body.screen === "string" ? body.screen : undefined, caseId: typeof body.caseId === "string" ? body.caseId : undefined, section: typeof body.section === "string" ? body.section : undefined }, principal);
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.setHeader("cache-control", "no-store");
      if (reply.traceId) res.setHeader("x-ai-trace-id", reply.traceId);
      res.setHeader("x-ai-grounding", reply.check.status);
      res.setHeader("access-control-expose-headers", "x-ai-trace-id, x-ai-grounding");
      res.end(reply.text);
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/advisor/voice", async (_req, res) => {
    try { currentPrincipal(); const { voiceStatus } = await import("../advisor"); const s = await voiceStatus(); res.json({ ok: true, enabled: s.enabled, voiceId: s.voiceId }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/advisor/speak", express.json({ limit: "64kb" }), async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      const { speak } = await import("../advisor");
      const audio = await speak(String(req.body?.text ?? ""), principal);
      res.setHeader("content-type", "audio/mpeg");
      res.setHeader("cache-control", "no-store");
      res.end(audio);
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/advisor/transcribe", express.raw({ type: ["audio/*", "video/webm", "application/octet-stream"], limit: "15mb" }), async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      const { transcribe } = await import("../advisor");
      const text = await transcribe(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), String(req.headers["content-type"] ?? "audio/webm"), principal);
      res.json({ ok: true, text });
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/admin/voice", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); const { voiceStatus } = await import("../advisor"); res.json({ ok: true, ...(await voiceStatus()) }); } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/voice", express.json({ limit: "16kb" }), async (req, res) => {
    try { const principal = requireWritePrincipal(); requireAdministrator(principal); const { saveVoiceSetting } = await import("../advisor"); res.json({ ok: true, ...(await saveVoiceSetting(req.body ?? {}, principal.actor)) }); } catch (error) { aiError(res, error); }
  });
  // ── Part 21 human-in-the-loop case work ──────────────────────────────────
  const hitlRoute = (fn: (req: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { res.json(await fn(req)); } catch (error) { aiError(res, error); }
  };
  const auditOf = (req: any) => String(req.query?.auditId ?? req.body?.auditId ?? "").trim();
  app.get("/api/part21/prep", hitlRoute(async req => (await import("../part21-prep")).getPrep(auditOf(req), currentPrincipal())));
  app.post("/api/part21/prep", hitlRoute(async req => (await import("../part21-prep")).updatePrepItem({ ...req.body, auditId: auditOf(req) }, requireWritePrincipal())));
  app.get("/api/part21/observations", hitlRoute(async req => ({ observations: await (await import("../part21-hitl")).listObservations(auditOf(req), currentPrincipal()) })));
  app.post("/api/part21/observations", hitlRoute(async req => (await import("../part21-hitl")).submitObservation({ ...req.body, auditId: auditOf(req) }, requireWritePrincipal())));
  app.post("/api/part21/observations/:id/screen", hitlRoute(async req => (await import("../part21-hitl")).screenObservation({ ...req.body, auditId: auditOf(req), observationId: req.params.id }, requireWritePrincipal())));
  app.get("/api/part21/casework/:caseId", hitlRoute(async req => (await import("../part21-hitl")).caseWorkView(auditOf(req), req.params.caseId, currentPrincipal())));
  app.post("/api/part21/casework/:caseId/evaluation", hitlRoute(async req => (await import("../part21-hitl")).saveEvaluationDraft({ auditId: auditOf(req), caseId: req.params.caseId, draft: req.body?.draft ?? {}, expectedRevision: req.body?.expectedRevision }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/comment", hitlRoute(async req => (await import("../part21-hitl")).commentOnEvaluation({ auditId: auditOf(req), caseId: req.params.caseId, text: req.body?.text }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/late", hitlRoute(async req => (await import("../part21-hitl")).acknowledgeLateEvaluation({ auditId: auditOf(req), caseId: req.params.caseId, note: req.body?.note, correctiveActionRef: req.body?.correctiveActionRef }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/signoff", hitlRoute(async req => (await import("../part21-hitl")).signOff({ auditId: auditOf(req), caseId: req.params.caseId, action: req.body?.action, note: req.body?.note, viaAgent: req.headers["x-agent-call"] === "1" }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/discovery-check", hitlRoute(async req => (await import("../part21-hitl")).confirmDiscovery({ auditId: auditOf(req), caseId: req.params.caseId, note: req.body?.note }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/notice", hitlRoute(async req => (await import("../part21-hitl")).draftNotice({ auditId: auditOf(req), caseId: req.params.caseId, noticeId: req.body?.noticeId, kind: req.body?.kind, text: req.body?.text, elements: req.body?.elements }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/notice/prepare", hitlRoute(async req => (await import("../part21-hitl")).prepareNotice({ auditId: auditOf(req), caseId: req.params.caseId, noticeId: req.body?.noticeId, note: req.body?.note }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/notice/sign", hitlRoute(async req => { if (req.headers["x-agent-call"] === "1") throw Object.assign(new Error("An agent can't sign a notice."), { status: 403 }); return (await import("../part21-hitl")).signNotice({ auditId: auditOf(req), caseId: req.params.caseId, noticeId: req.body?.noticeId, note: req.body?.note }, requireWritePrincipal()); }));
  app.post("/api/part21/casework/:caseId/close", hitlRoute(async req => (await import("../part21-hitl")).closeNotReportable({ auditId: auditOf(req), caseId: req.params.caseId, disposition: req.body?.disposition }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/notice/sent", hitlRoute(async req => (await import("../part21-hitl")).recordNoticeSent({ auditId: auditOf(req), caseId: req.params.caseId, noticeId: req.body?.noticeId, method: req.body?.method, sentAt: req.body?.sentAt, recipients: req.body?.recipients, confirmation: req.body?.confirmation, receiptDocumentId: req.body?.receiptDocumentId }, requireWritePrincipal())));
  app.get("/api/part21/casework/:caseId/flow", hitlRoute(async req => { const auditId = auditOf(req); (await import("../access-control")).assertAuditPermission(currentPrincipal(), auditId, false); const m = await import("../dify-runner"); return { ok: true, configured: await m.difyConfiguredAsync(), flow: await m.caseFlowStatus(auditId, req.params.caseId) }; }));
  app.get("/api/part21/flows", hitlRoute(async req => {
    const auditId = auditOf(req);
    (await import("../access-control")).assertAuditPermission(currentPrincipal(), auditId, false);
    const m = await import("../dify-runner");
    return { ok: true, configured: await m.difyConfiguredAsync(), map: m.FLOW_MAP, links: m.difyLinks(), at: new Date().toISOString(), flows: await m.listCaseFlows([auditId]) };
  }));
  // Integrations health and the self-heal schedule (administrators).
  app.get("/api/admin/health", hitlRoute(async () => {
    requireAdministrator(currentPrincipal());
    const h = await import("../integration-health");
    return { ok: true, report: await h.latestHealth(), schedule: await h.selfHealSchedule(), choices: h.SELF_HEAL_CHOICES };
  }));
  app.post("/api/admin/health/run", hitlRoute(async () => {
    requireAdministrator(currentPrincipal());
    return { ok: true, report: await (await import("../integration-health")).runHealthCheck("run by an administrator") };
  }));
  app.post("/api/admin/selfheal", hitlRoute(async req => {
    const principal = currentPrincipal(); requireAdministrator(principal);
    const h = await import("../integration-health");
    const schedule = await h.saveSelfHealSchedule(req.body ?? {}, principal.actor);
    return { ok: true, schedule: { ...schedule, dueThisHour: h.dueThisHour(schedule) } };
  }));
  // Dify case flow backups (administrators).
  app.get("/api/admin/dify/backups", hitlRoute(async () => {
    requireAdministrator(currentPrincipal());
    return { ok: true, ...(await (await import("../dify-backups")).backupStatus()) };
  }));
  app.post("/api/admin/dify/backups/account", hitlRoute(async req => {
    const principal = currentPrincipal(); requireAdministrator(principal);
    return { ok: true, ...(await (await import("../dify-backups")).saveBackupAccount(req.body ?? {}, principal.actor)) };
  }));
  app.post("/api/admin/dify/backups/run", hitlRoute(async () => {
    const principal = currentPrincipal(); requireAdministrator(principal);
    return { ok: true, ...(await (await import("../dify-backups")).backupNow("backed up by an administrator", principal.actor, true)) };
  }));
  app.post("/api/admin/dify/backups/:id/restore", hitlRoute(async req => {
    const principal = currentPrincipal(); requireAdministrator(principal);
    return { ok: true, ...(await (await import("../dify-backups")).restoreBackup(String(req.params.id), principal.actor)) };
  }));
  app.get("/api/admin/flows", hitlRoute(async () => {
    requireAdministrator(currentPrincipal());
    const m = await import("../dify-runner");
    return { ok: true, configured: await m.difyConfiguredAsync(), map: m.FLOW_MAP, links: m.difyLinks(), at: new Date().toISOString(), flows: await m.listCaseFlows() };
  }));
  app.get("/api/admin/dify", hitlRoute(async () => { requireAdministrator(currentPrincipal()); return { ok: true, ...(await (await import("../dify-settings")).difyStatus()) }; }));
  app.post("/api/admin/dify/token", hitlRoute(async () => { const p = requireWritePrincipal(); requireAdministrator(p); return { ok: true, ...(await (await import("../dify-settings")).createDifyToken(p)) }; }));
  app.post("/api/admin/dify", hitlRoute(async req => { const p = requireWritePrincipal(); requireAdministrator(p); return { ok: true, ...(await (await import("../dify-settings")).saveDifyKey(req.body ?? {}, p)) }; }));
  app.post("/api/admin/dify/attach", hitlRoute(async req => {
    const principal = requireWritePrincipal();
    if (!principal.isAdmin) throw Object.assign(new Error("Administrators only."), { status: 403 });
    const auditId = auditOf(req);
    const m = await import("../dify-runner");
    if (!(await m.difyConfiguredAsync())) throw Object.assign(new Error("Dify isn't connected yet (People & AI → Dify)."), { status: 409 });
    const { listDomainRecords } = await import("../domain-store");
    const { PART21_CASE_RECORD } = await import("../part21-case");
    const cases = (await listDomainRecords<any>(PART21_CASE_RECORD, auditId)).filter(c => !c.closure);
    const started = [];
    for (const c of cases) { const run = await m.startCaseFlow(auditId, { caseId: c.caseId }, `attached by ${principal.actor}`); started.push({ caseId: c.caseId, status: run?.status, waitingFor: run?.waitingFor ?? null, error: run?.error ?? null }); }
    return { ok: true, auditId, started };
  }));
  app.post("/api/part21/casework/:caseId/nrc-already-notified", hitlRoute(async req => (await import("../part21-hitl")).recordNrcAlreadyNotified({ auditId: auditOf(req), caseId: req.params.caseId, documentId: req.body?.documentId, description: req.body?.description }, requireWritePrincipal())));
  app.get("/api/part21/program", hitlRoute(async req => (await import("../part21-program")).getProgram(auditOf(req), currentPrincipal())));
  app.post("/api/part21/program", hitlRoute(async req => (await import("../part21-program")).updateProgramProfile({ auditId: auditOf(req), organizationRole: req.body?.organizationRole, part21Procedure: req.body?.part21Procedure }, requireWritePrincipal())));
  app.post("/api/part21/program/postings", hitlRoute(async req => (await import("../part21-program")).recordPosting({ ...req.body, auditId: auditOf(req) }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/cannot-evaluate", hitlRoute(async req => (await import("../part21-hitl")).declareCannotEvaluate({ auditId: auditOf(req), caseId: req.params.caseId, reason: req.body?.reason }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/purchasers-told", hitlRoute(async req => (await import("../part21-hitl")).recordPurchasersTold({ auditId: auditOf(req), caseId: req.params.caseId, recipients: req.body?.recipients, notifiedAt: req.body?.notifiedAt, evidenceIds: req.body?.evidenceIds }, requireWritePrincipal())));
  app.post("/api/part21/casework/:caseId/close-referred", hitlRoute(async req => (await import("../part21-hitl")).closeReferred({ auditId: auditOf(req), caseId: req.params.caseId, disposition: req.body?.disposition }, requireWritePrincipal())));
  app.get("/api/part21/rules", hitlRoute(async () => (await import("../part21-rule-coverage")).ruleCoverage()));
  app.get("/api/part21/audit-export.json", async (req, res) => {
    try {
      const auditId = auditOf(req);
      const pkg = await (await import("../part21-export-json")).exportAuditJson(auditId, currentPrincipal());
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.setHeader("content-disposition", `attachment; filename="part21-${auditId}-audit-export.json"`);
      res.end(JSON.stringify(pkg, null, 2));
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/part21/casework/:caseId/export.json", async (req, res) => {
    try {
      const pkg = await (await import("../part21-export-json")).exportCaseJson(auditOf(req), req.params.caseId, currentPrincipal());
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.setHeader("content-disposition", `attachment; filename="part21-${req.params.caseId}-audit-export.json"`);
      res.end(JSON.stringify(pkg, null, 2));
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/part21/casework/:caseId/export", async (req, res) => {
    try {
      const html = await (await import("../part21-export")).exportCasePackage(auditOf(req), req.params.caseId, currentPrincipal());
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.setHeader("content-disposition", `attachment; filename="part21-${req.params.caseId}-audit-package.html"`);
      res.end(html);
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/documents/:documentId/tags", hitlRoute(async req => (await import("../document-tags")).retagDocument(auditOf(req), req.params.documentId, req.body?.tags, requireWritePrincipal())));
  // AI traceability and human verification
  app.get("/api/ai/verification", hitlRoute(async req => (await import("../ai-trace")).listAiVerificationQueue(auditOf(req) || null, currentPrincipal())));
  app.post("/api/ai/verification", hitlRoute(async req => (await import("../ai-trace")).verifyAiOutput({ auditId: auditOf(req) || null, targetKind: req.body?.targetKind, targetId: req.body?.targetId, decision: req.body?.decision, note: req.body?.note, correction: req.body?.correction, viaAgent: req.headers["x-agent-call"] === "1" }, requireWritePrincipal())));
  app.get("/api/admin/approvals", hitlRoute(async () => (await import("../approvals")).approvalsOverview(currentPrincipal())));
  app.post("/api/admin/approvals/qualification", hitlRoute(async req => (await import("../approvals")).recordQualification(requireWritePrincipal(), req.body ?? {})));
  app.post("/api/admin/approvals/evidence", hitlRoute(async req => (await import("../approvals")).fileAcceptanceEvidence(requireWritePrincipal(), req.body ?? {})));
  app.post("/api/admin/approvals/decide", hitlRoute(async req => (await import("../approvals")).decideDrafts(requireWritePrincipal(), req.body ?? {})));
  app.get("/api/admin/consoles", hitlRoute(async () => {
    const principal = currentPrincipal();
    if (!principal.isAdmin) throw Object.assign(new Error("Administrators only."), { status: 403 });
    const pub = (v?: string) => (v ? (/^https?:\/\//.test(v) ? v : `https://${v}`).replace(/\/$/, "") : null);
    return { ok: true, dify: pub(process.env.DIFY_PUBLIC_URL), nasiko: pub(process.env.NASIKO_PUBLIC_URL) };
  }));
  app.get("/api/admin/nasiko/catalog", hitlRoute(async () => {
    const principal = currentPrincipal();
    if (!principal.isAdmin) throw Object.assign(new Error("Administrators only."), { status: 403 });
    const n = await import("./nasiko");
    const { getSetting } = await import("../ai-accounts");
    return { ok: true, status: n.nasikoCatalogStatus() ?? (await getSetting("nasiko.catalog.status")), nasiko: n.nasikoStatus() };
  }));
  app.post("/api/admin/nasiko/refresh", hitlRoute(async req => {
    const principal = currentPrincipal();
    if (!principal.isAdmin) throw Object.assign(new Error("Administrators only."), { status: 403 });
    const n = await import("./nasiko");
    const card = await n.resyncNasikoAgentCard(`requested by ${principal.actor}`);
    const catalog = await n.refreshNasikoToolCatalog(`requested by ${principal.actor}`, req.body?.force === true);
    return { ok: true, card, catalog };
  }));
  app.get("/api/ai/tool-calls", hitlRoute(async req => (await import("../ai-trace")).listToolCalls(auditOf(req) || null, currentPrincipal(), Number(req.query.limit ?? 100))));
  app.post("/api/advisor/read", hitlRoute(async req => (await import("../regulation-reader")).readRegulation(String(req.body?.query ?? ""))));

  app.get("/api/demo/stories", async (_req, res) => {
    try { const { listApexStories } = await import("../demo-apex"); res.json({ ok: true, demo: await listApexStories() }); } catch (error) { aiError(res, error); }
  });
  app.get("/api/me/profile", async (_req, res) => {
    try {
      const principal = currentPrincipal();
      const user = await userByOpenId(principal.id);
      if (!user) return res.status(404).json({ ok: false, error: "This sign-in has no Part 21 profile." });
      const [profile, roles] = await Promise.all([getProfile(user.id), roleRoster()]);
      res.json({ ok: true, user: { name: user.name, email: user.email, isAdmin: user.role === "admin" }, profile, roles, complete: Boolean(profile?.requestedRoleId) });
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/me/profile", async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      const profile = await submitProfile(principal.id, req.body ?? {});
      res.json({ ok: true, profile });
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/users/:id/access", async (req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const decision = req.body?.decision === "decline" ? "decline" : "approve";
      await decideProfile(Number(req.params.id), decision, principal.actor, { roleId: req.body?.roleId, note: req.body?.note });
      res.json({ ok: true, users: await usersWithProfiles() });
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/admin/users", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); res.json({ ok: true, users: await usersWithProfiles(), roles: await roleRoster() }); } catch (error) { aiError(res, error); }
  });
  const inviteLink = (req: any, token: string, email: string) => `${publicBaseUrl() ?? `${req.protocol}://${req.get("host")}`}/login.html?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  app.post("/api/admin/users", async (req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const email = String(req.body?.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: "Enter a valid email address." });
      const user = await createAppUser({ email, name: String(req.body?.name ?? ""), role: req.body?.role === "admin" ? "admin" : "user" });
      const token = await createInvite({ id: user.id, email }, principal.actor);
      res.json({ ok: true, user, inviteLink: inviteLink(req, token, email), users: await usersWithProfiles() });
    } catch (error) { aiError(res, error); }
  });
  app.patch("/api/admin/users/:id", async (req, res) => {
    try {
      requireAdministrator(requireWritePrincipal());
      await updateAppUser(Number(req.params.id), { name: typeof req.body?.name === "string" ? req.body.name : undefined, role: req.body?.role });
      res.json({ ok: true, users: await usersWithProfiles() });
    } catch (error) { aiError(res, error); }
  });
  // Lost phone: clears the person's authenticator so they set it up again at next password sign-in.
  app.post("/api/admin/users/:id/reset-mfa", async (req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const user = (await listAppUsers()).find(u => String(u.id) === req.params.id);
      if (!user) return res.status(404).json({ ok: false, error: "No such person." });
      await resetMfa(user.id);
      console.info(`[Auth] two-step verification reset for user ${user.id} by ${principal.actor}`);
      res.json({ ok: true, users: await usersWithProfiles() });
    } catch (error) { aiError(res, error); }
  });
  app.post("/api/admin/users/:id/invite", async (req, res) => {
    try {
      const principal = requireWritePrincipal(); requireAdministrator(principal);
      const user = (await listAppUsers()).find(u => String(u.id) === req.params.id);
      if (!user?.email) return res.status(404).json({ ok: false, error: "That person has no email address on file." });
      const token = await createInvite({ id: user.id, email: user.email }, principal.actor);
      res.json({ ok: true, inviteLink: inviteLink(req, token, user.email) });
    } catch (error) { aiError(res, error); }
  });

  app.get("/api/admin/ai-usage", async (req, res) => {
    try {
      requireAdministrator(currentPrincipal());
      const range = monthRange(req);
      const [report, users] = await Promise.all([usageReport(range), listAppUsers()]);
      const used = new Set(report.byPerson.filter(p => p.calls > 0).map(p => p.principalId));
      res.json({ ok: true, from: range.from, to: range.to, ...report, notUsed: users.filter(u => !used.has(u.openId)).map(u => ({ name: u.name, email: u.email, lastSignedIn: u.lastSignedIn, hasPassword: u.hasPassword })) });
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/admin/ai-usage.csv", async (req, res) => {
    try {
      requireAdministrator(currentPrincipal());
      const range = monthRange(req);
      const report = await usageReport(range);
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [["Person", "Email", "Paid by", "AI calls", "Failed calls", "Input tokens", "Output tokens", "Cost (USD)", "Last used"].map(esc).join(",")];
      for (const p of report.byPerson) lines.push([p.actor, p.email, p.paidBy, p.calls, p.failed, p.promptTokens, p.completionTokens, p.costUsd.toFixed(4), p.lastUsed].map(esc).join(","));
      res.setHeader("content-type", "text/csv; charset=utf-8");
      res.setHeader("content-disposition", `attachment; filename="part21-ai-chargeback-${range.from.toISOString().slice(0, 7)}.csv"`);
      res.send(lines.join("\n"));
    } catch (error) { aiError(res, error); }
  });
  app.get("/api/connectors", async (_req, res) => res.json(await connectorStatus()));
  app.post("/api/connectors/:connectorId/check", async (req, res) => {
    requireAdministrator(currentPrincipal());
    res.json(await checkConnector(req.params.connectorId));
  });
  app.get("/api/approvals/pending", async (_req, res) => {
    requireAdministrator(requireWritePrincipal());
    res.json({ approvalStatus: "pending_human_review", items: await listPendingWorkbookApprovals(), humanGate: "Qualified reviewer must inspect source provenance and revision diff before approval." });
  });
  app.post("/api/approvals/workbooks/:workbookId", async (req, res) => {
    const principal = requireWritePrincipal();
    requireAdministrator(principal);
    const auditId = String(req.body?.auditId ?? "").trim();
    if (auditId) assertAuditPermission(principal, auditId, true);
    const rawRevision = req.body?.expectedRevision;
    const expectedRevision = rawRevision === undefined || rawRevision === null || rawRevision === "" ? undefined : Number(rawRevision);
    if (expectedRevision !== undefined && !Number.isFinite(expectedRevision)) return res.status(400).json({ error: "expectedRevision must be a number." });
    const sourceSha256 = typeof req.body?.sourceSha256 === "string" ? req.body.sourceSha256.trim() : undefined;
    res.json(await approveWorkbookImport(req.params.workbookId, principal.actor, String(req.body?.note ?? "Approved after human review"), { auditId: auditId || undefined, expectedRevision, sourceSha256 }));
  });
  app.get("/api/document-control/status", async (req, res) => {
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId : "";
    res.json(await getDocumentControlStatus(auditId || undefined));
  });
  app.get("/api/documents", async (req, res) => {
    const docs = await listControlledDocuments({ auditId: typeof req.query.auditId === "string" ? req.query.auditId : undefined });
    const { ownItemsOnly } = await import("../../shared/part21-roles");
    let principal: any = null;
    try { principal = currentPrincipal(); } catch { principal = null; }
    // Shop floor sees only the documents they uploaded (RBAC matrix: own drafts).
    res.json({ documents: principal && ownItemsOnly(principal.roleIds, principal.isAdmin) ? docs.filter((d: any) => d.uploadedBy === principal.id) : docs });
  });
  app.post("/api/documents", async (req, res) => {
    const principal = requireWritePrincipal();
    // Adding a document is allowed to anyone who may change documents or evidence, and to anyone
    // who may report a Part 21 observation (shop floor photos). New documents start as
    // pending review; approving or reviewing them still needs document-control rights.
    try { await requireArea("documents", "write"); } catch (error) {
      const { can } = await import("../../shared/part21-roles");
      const evidenceWriter = await requireArea("evidence", "write").then(() => true, () => false);
      if (!evidenceWriter && !can(principal.roleIds, "observation.submit")) throw error;
    }
    res.json(await registerControlledDocument({ ...(req.body ?? {}), actor: principal.id }));
  });
  app.post("/api/documents/:documentId/cybersecurity-review", async (req, res) => {
    const principal = requireWritePrincipal();
    await requireArea("documents", "write");
    res.json(await reviewDocumentCybersecurity(req.params.documentId, { ...(req.body ?? {}), reviewer: principal.id }));
  });
  app.post("/api/documents/:documentId/notarize", async (req, res) => { const principal = requireWritePrincipal(); await requireArea("documents", "write"); res.json(await notarizeDocumentWithHederaDemo(req.params.documentId, principal.actor)); });
  app.post("/api/documents/:documentId/part21-decision", async (req, res) => { const principal = requireWritePrincipal(); await requireArea("documents", "write"); res.json(await generateSyntheticPart21Decision(req.params.documentId, principal.actor)); });
  app.get("/api/admin/excel/status", async (_req, res) => res.json(await getExcelAdapterStatus()));
  app.get("/api/admin/excel/samples", async (_req, res) => res.json(await listSampleWorkbooks()));
  app.get("/api/admin/excel/last", async (_req, res) => res.json(await readWorkbookSample()));
  app.post("/api/admin/excel/upload", async (req, res) => {
    const principal = requireWritePrincipal();
    requireAdministrator(principal);
    const auditId = String(req.body?.auditId ?? "").trim();
    if (auditId) assertAuditPermission(principal, auditId, true);
    res.json(await importWorkbookPayload({ filename: req.body?.filename, base64: req.body?.base64, actor: principal.actor, auditId, source: req.body?.source }));
  });
  app.get("/api/admin/excel/compare", async (_req, res) => res.json({ ...(await getExcelAdapterStatus()), comparison: compareSnapshots(null, (await readWorkbookSample() as any).snapshot ?? null) }));
  app.get("/api/admin/excel/audit-template", async (req, res) => {
    try {
      const auditId = String(req.query.auditId ?? "").trim();
      const principal = await resolveRequestPrincipal(req);
      assertAuditPermission(principal, auditId, false);
      const file = await buildAuditWorkbook({ auditId, stageScope: String(req.query.stage ?? "all"), principal });
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      res.setHeader("X-Workbook-Sheets", file.sheets.join(","));
      res.setHeader("X-Workbook-Checklist-Rows", String(file.checklistRows));
      res.send(file.buffer);
    } catch (error) { respondWithError(res, error); }
  });
  app.post("/api/admin/excel/audit-upload", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, true);
    await requireAuditOrReviewWrite(principal);
    return ingestAuditWorkbook({
      auditId, filename: req.body?.filename, base64: req.body?.base64, stageScope: req.body?.stage,
      actor: principal.actor ?? principal.id, source: req.body?.source ?? "Audit workbook intake",
    });
  }));
  app.get("/api/admin/excel/audit-submissions", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, false);
    const submissions = await listDomainRecords<any>("audit_workbook_submission", auditId);
    return { auditId, source: "mysql-database", submissions };
  }));
  app.get("/api/hitl/items", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, false);
    const [items, summary] = await Promise.all([
      listHitlItems(auditId, { status: typeof req.query.status === "string" ? req.query.status : undefined, assignedRole: typeof req.query.assignedRole === "string" ? req.query.assignedRole : undefined }),
      hitlSummary(auditId),
    ]);
    return { auditId, items, summary, humanGate: "A HITL item is a routed question, not an approval. The named reviewer must record a written disposition." };
  }));
  app.get("/api/hitl/summary", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, false);
    return hitlSummary(auditId);
  }));
  app.post("/api/hitl/items", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, true);
    await requireAuditOrReviewWrite(principal);
    return createHitlItem({
      auditId, sourceType: String(req.body?.sourceType ?? "manual"), sourceId: String(req.body?.sourceId ?? `manual:${principal.id}`),
      title: String(req.body?.title ?? ""), question: String(req.body?.question ?? ""), context: req.body?.context ?? {},
      priority: req.body?.priority, assignedTo: req.body?.assignedTo ?? null, assignedRole: req.body?.assignedRole ?? null,
      createdBy: principal.actor ?? principal.id, responses: req.body?.responses ?? {},
    });
  }));
  app.get("/api/hitl/items/:itemId", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, false);
    const item = await getHitlItem(req.params.itemId, auditId);
    if (!item) throw new AssuranceAccessError("HITL item not found in this audit.", 404);
    return item;
  }));
  app.post("/api/hitl/items/:itemId/messages", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, true);
    await requireAuditOrReviewWrite(principal);
    return addHitlMessage({ itemId: req.params.itemId, auditId, actor: principal.actor ?? principal.id, actorRole: principal.roleIds?.[0] ?? null, body: String(req.body?.body ?? ""), attachments: req.body?.attachments ?? [] });
  }));
  app.post("/api/hitl/items/:itemId/assign", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, true);
    await requireAuditOrReviewWrite(principal);
    return assignHitlItem({ itemId: req.params.itemId, auditId, assignedTo: req.body?.assignedTo ?? null, assignedRole: req.body?.assignedRole ?? null, actor: principal.actor ?? principal.id });
  }));
  app.post("/api/hitl/items/:itemId/decision", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, true);
    await requireAreaPermission(principal, "governance", "decide");
    if (!canDecideHitl(principal)) throw new AssuranceAccessError("This decision requires make-changes authority.", 403);
    const decision = String(req.body?.decision ?? "");
    if (!["approved", "changes_requested", "closed"].includes(decision)) throw new Error("decision must be approved, changes_requested or closed.");
    return decideHitlItem({ itemId: req.params.itemId, auditId, decision: decision as any, rationale: String(req.body?.rationale ?? ""), responses: req.body?.responses, actor: principal.actor ?? principal.id, actorRole: principal.roleIds?.[0] ?? null });
  }));
  app.get("/api/health/services", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    // Detailed health is audit-scoped operational metadata: case ids, staff, evidence
    // counts and graph state. The platform readiness probe uses the separate public
    // /api/health endpoint; this endpoint requires a real principal and audit grant.
    const principal = await getPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(principal, auditId, false);
    return getServiceHealth(auditId, principal);
  }));
  app.get("/api/agentkit/manifest", async (_req, res) => {
    res.json(await getAgentKitManifest());
  });
  app.post("/api/agentkit/run", async (req: any, res: any) => {
    try {
      const principal = currentPrincipal();
      await requireArea("skills", "execute");
      const auditId = String(req.body?.auditId ?? "").trim();
      const skillId = String(req.body?.skillId ?? "").trim();
      if (!auditId || !skillId) throw new Error("auditId and skillId are required for a governed skill run.");
      assertAuditPermission(principal, auditId, true);
      await consumeAiQuota(principal.id, "agentkit.run");
      const result = await runAuditSkill({
        auditId,
        findingId: String(req.body?.findingId ?? "").trim() || undefined,
        skillId,
        skillVersion: String(req.body?.skillVersion ?? "").trim() || undefined,
        answers: req.body?.answers ?? {},
        evidenceBindings: req.body?.evidenceBindings ?? {},
        actor: principal.actor ?? principal.id,
        principal,
      } as any);
      const cardId = String(req.body?.cardId ?? "").trim();
      if (cardId) {
        await recordKanbanSkillRun(cardId, auditId, principal.actor ?? principal.id, {
          traceId: result.traceId,
          skillId,
          skillVersion: result.appliedSkill?.version,
          status: result.status,
          completion: result.completion,
          answers: req.body?.answers ?? {},
          evidenceBindings: req.body?.evidenceBindings ?? {},
          advisories: result.advisories ?? [],
        }, principal as any);
      }
      res.json({ ...result, cardId: cardId || null });
    } catch (error) {
      respondWithError(res, error);
    }
  });
  app.post("/api/agentkit/simulate", async (req, res) => {
    requireWritePrincipal();
    res.json(await simulateFullAuditExecution(typeof req.body?.findingId === "string" ? req.body.findingId : undefined));
  });
  app.post("/api/agentkit/simulate-custom", async (req, res) => {
    requireWritePrincipal();
    res.json(await simulateCustomAuditExecution({
      findingId: String(req.body?.findingId ?? "FIND-CUSTOM-01"), title: String(req.body?.title ?? "Custom audit condition"), productId: String(req.body?.productId ?? "NSS-4820"), supplierId: String(req.body?.supplierId ?? "SUP-044"), controlFamily: String(req.body?.controlFamily ?? "21.51 traceability"), alternateConnector: req.body?.alternateConnector === "document-repository-live" ? "document-repository-live" : "vendor-erp-asterion",
    }));
  });
  app.get("/api/agentkit/activity", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for agent activity." });
    res.json({ agents: await getAgentActivity(typeof req.query.agentId === "string" ? req.query.agentId : undefined, auditId) });
  });
  app.get("/api/agentkit/manifest.json", async (_req, res) => res.json(await getAgentKitManifest()));
  app.get("/api/graph/export", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    const findingId = typeof req.query.findingId === "string" ? req.query.findingId : undefined;
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for graph export." });
    res.json(await exportBitemporalGraph(findingId, auditId));
  });
  app.post("/api/evidence/intake", async (req, res) => {
    // Never trust a body-supplied actor: the persisted custody record must name the caller.
    const principal = requireWritePrincipal();
    await requireAreaPermission(principal, "evidence", "write");
    const result = await registerEvidence({ ...(req.body ?? {}), actor: principal.id }, principal);
    // A rejected intake must not answer HTTP 200 with ok:false; clients and the Muse connector
    // treat 2xx as a persisted custody record.
    if ((result as any)?.ok === false) return res.status(400).json(result);
    res.json(result);
  });
  app.get("/api/reports/draft", jsonRoute(async (req: any, res: any) => {
    const findingId = typeof req.query.findingId === "string" ? req.query.findingId.trim() : "";
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
    if (!findingId || !auditId) return res.status(400).json({ ok: false, error: "findingId and auditId are required for a report draft." });
    const principal = currentPrincipal();
    assertAuditPermission(principal, auditId, false);
    return res.json(await getReportDraft(findingId, auditId, principal));
  }));
  app.post("/api/reports/finalize", async (req, res) => {
    try {
      const principal = requireWritePrincipal();
      await requireArea("reports", "approve");
      const auditId = String(req.body?.auditId ?? "").trim();
      const approvalDecisionId = String(req.body?.approvalDecisionId ?? "").trim();
      if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to finalize an audit report." });
      if (!approvalDecisionId) return res.status(400).json({ ok: false, error: "approvalDecisionId is required. A boolean approval cannot authorize a report or graph write; record the qualified approval decision first." });
      return res.json(await finalizeAuditReport(auditId, principal.actor, String(req.body?.auditorNarrative ?? ""), { approvalDecisionId, principal }));
    } catch (error) {
      if (error instanceof AssuranceAccessError) return respondWithError(res, error);
      res.status(409).json({ ok: false, error: error instanceof Error ? error.message : "Report finalization blocked", authoritativeGraphWrite: false });
    }
  });
  app.get("/api/people", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const directory = await listAssurancePeople(typeof req.query.roleId === "string" ? req.query.roleId : undefined);
    return res.json(shapePeopleDirectory(directory, principal.isAdmin));
  }));
  app.get("/api/approval-rules", async (req, res) => res.json({ source: "mysql-domain-records", rules: await listApprovalRules(typeof req.query.decisionType === "string" ? req.query.decisionType as any : undefined) }));
  /**
   * Express 4 does not forward rejected promises to error middleware, so an async handler that
   * throws would become an unhandled rejection and terminate the process. Every route that can
   * fail at runtime is wrapped here and answers JSON.
   */

  app.get("/api/kanban", jsonRoute(async (req: any, res: any) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to list Kanban items" });
    return res.json(await listKanbanItems(auditId));
  }));
  app.post("/api/kanban/baseline", jsonRoute(async (req: any, res: any) => {
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to generate the audit baseline." });
    await requireArea("kanban", "write");
    return res.json(await ensureAuditBaseline(auditId, currentPrincipal()));
  }));
  app.post("/api/kanban/items", jsonRoute(async (req: any, res: any) => { await requireArea("kanban", "write"); return res.json(await createKanbanItem(req.body ?? {}, currentPrincipal() as any)); }));
  app.post("/api/kanban/items/:itemId/move", jsonRoute(async (req: any, res: any) => {
    await requireArea("kanban", "write");
    const principal = currentPrincipal();
    const auditId = String(req.body?.auditId ?? req.query.auditId ?? "");
    const moved = await moveKanbanItem(req.params.itemId, req.body?.status, principal.actor, auditId, req.body?.expectedRevision === undefined ? undefined : Number(req.body.expectedRevision), req.body?.reason ? String(req.body.reason) : undefined, principal as any);
    let activation: unknown = null;
    let activationError: string | null = null;
    try {
      activation = await activateCardSkill(req.params.itemId, auditId, principal.actor ?? principal.id, principal as any);
    } catch (error) {
      activationError = error instanceof Error ? error.message : String(error);
    }
    return res.json({ ...moved, skillActivation: activation, skillActivationError: activationError });
  }));
  app.post("/api/kanban/items/:itemId/attachments", jsonRoute(async (req: any, res: any) => { await requireArea("kanban", "write"); return res.json(await attachKanbanAsset({ ...(req.body ?? {}), itemId: req.params.itemId }, currentPrincipal() as any)); }));
  app.post("/api/kanban/items/:itemId/communications", jsonRoute(async (req: any, res: any) => { await requireArea("kanban", "write"); const principal = currentPrincipal(); return res.json(await appendKanbanCommunication({ ...(req.body ?? {}), itemId: req.params.itemId, auditId: String(req.body?.auditId ?? ""), conversationId: String(req.body?.conversationId ?? `KANBAN-${req.params.itemId}`), role: req.body?.role === "agent" || req.body?.role === "system" ? req.body.role : "user", actor: principal.actor, text: String(req.body?.text ?? ""), skillIds: Array.isArray(req.body?.skillIds) ? req.body.skillIds.map(String) : [] }, principal as any)); }));
  app.post("/api/reports/:auditId/approval-route", async (req, res) => {
    try {
      const principal = currentPrincipal();
      assertAuditPermission(principal, req.params.auditId, true);
      await requireAreaPermission(principal, "reports", "write");
      res.json(await routeFinalReportApproval(
        req.params.auditId,
        String(req.body?.personaId ?? ""),
        String(principal.actor ?? principal.id),
        String(req.body?.note ?? "Final report requires qualified human disposition."),
        { id: String(req.body?.personId ?? ""), name: String(req.body?.personName ?? ""), email: String(req.body?.personEmail ?? "") },
      ));
    } catch (error) {
      if (error instanceof AssuranceAccessError) return respondWithError(res, error);
      res.status(409).json({ ok: false, error: error instanceof Error ? error.message : "Report routing failed" });
    }
  });
  app.get("/api/reports/approvals", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to list report approvals." });
    assertAuditPermission(currentPrincipal(), auditId, false);
    res.json(await listReportApprovalTasks(auditId));
  });
  app.post("/api/reports/approvals/:approvalId/approve", async (req, res) => {
    try {
      const principal = currentPrincipal();
      const auditId = String(req.body?.auditId ?? "").trim();
      if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to approve a scoped report task." });
      assertAuditPermission(principal, auditId, true);
      res.json(await approveRoutedFinalReport(req.params.approvalId, String(principal.actor ?? principal.id), String(req.body?.note ?? ""), principal.personId, String(req.body?.auditId ?? "")));
    } catch (error) {
      if (error instanceof AssuranceAccessError) return respondWithError(res, error);
      res.status(409).json({ ok: false, error: error instanceof Error ? error.message : "Report approval failed", authoritativeGraphWrite: false });
    }
  });
  app.get("/api/regulatory/pack", async (_req, res) => res.json(await getControlledRegulatoryPack()));
  app.get("/api/regulatory/trace", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId and findingId are required for regulatory trace." });
    res.json(await traverseControlledRegulatoryTree(typeof req.query.findingId === "string" ? req.query.findingId : undefined, auditId));
  });
  app.get("/api/regulatory/impact", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId and findingId are required for regulatory impact." });
    res.json(await assessControlledRemediationImpact(typeof req.query.findingId === "string" ? req.query.findingId : undefined, auditId));
  });
  app.get("/api/ai/status", (_req, res) => res.json(getAiStatus()));
  app.get("/api/graph/store/status", async (_req, res) => res.json(await getGraphStoreStatus()));
  app.get("/api/graph/ontology-validation", async (_req, res) => res.json(await validateGraphOntology()));
  app.get("/api/graph/context", async (req, res) => {
    try {
      const findingId = typeof req.query.findingId === "string" ? req.query.findingId.trim() : "";
      const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
      const options = {
        asOf: typeof req.query.asOf === "string" ? req.query.asOf : undefined,
        effectiveAt: typeof req.query.effectiveAt === "string" ? req.query.effectiveAt : undefined,
      };
      // The regulatory projection is part of the audit graph, not a separate reference page.
      // Activation is idempotent and scoped to persisted audits; an activation failure is returned
      // with the projection so callers can distinguish an empty graph from a broken one.
      let regulatoryActivation: unknown = null;
      if (auditId) {
        try { regulatoryActivation = await activateRegulatoryGraphForAudit(auditId); }
        catch (error) { regulatoryActivation = { error: error instanceof Error ? error.message : "Regulatory graph activation failed." }; }
      }
      if (findingId) {
        const context: any = await getGroundedGraphContext(findingId, auditId, options);
        context.regulatoryActivation = regulatoryActivation;
        return res.json(context);
      }
      const projection: any = await listAuditGraphProjection(auditId, options);
      projection.regulatoryActivation = regulatoryActivation;
      const portfolio = await getDomainPortfolio(auditId);
      projection.pendingPromotion = {
        findings: Array.isArray(portfolio.findings) ? portfolio.findings.length : 0,
        evidence: Array.isArray(portfolio.evidence) ? portfolio.evidence.length : 0,
        controls: Array.isArray(portfolio.controls) ? portfolio.controls.length : 0,
        suppliers: Array.isArray(portfolio.suppliers) ? portfolio.suppliers.length : 0,
        changes: Array.isArray(portfolio.changes) ? portfolio.changes.length : 0,
        note: "These records are persisted in the audit but are not graph nodes until a qualified report approval promotes the audit projection.",
      };
      res.json(projection);
    } catch (error) {
      respondWithError(res, error);
    }
  });
  app.post("/api/ai/ask", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required; the server will not choose an audit for a paid AI question." });
    assertAuditPermission(principal, auditId, false);
    const question = String(req.body?.question ?? "").trim();
    if (!question) return res.status(400).json({ ok: false, error: "question is required." });
    if (question.length > 2000) return res.status(400).json({ ok: false, error: "question exceeds the 2000 character AI input limit." });
    const portfolio = await getDomainPortfolio(auditId);
    const findings = (portfolio.findings as any[]) ?? [];
    const requestedFindingId = String(req.body?.findingId ?? "").trim();
    const findingId = requestedFindingId || String(findings[0]?.id ?? "");
    if (!findingId || !findings.some(finding => String(finding.id) === findingId)) {
      return res.status(404).json({ ok: false, error: "The selected finding does not exist in this authorized audit. No AI answer was generated." });
    }
    if (req.body?.mode === "live") {
      const cacheKey = aiAnswerCacheKey(principal.id, auditId, findingId, question);
      const cached = await readAiAnswerCache(cacheKey);
      if (cached) return res.json({ ...cached, auditId, findingId, cacheHit: true, cacheSource: "mysql-database" });
      await consumeAiQuota(principal.id, "ai.ask");
      try {
        const result = await answerLiveGroundedQuestion(question, auditId, findingId, { principal });
        const liveResult = result as any;
        if (liveResult.llmInvoked === true) {
          await writeAiAnswerCache({
            cacheKey, principalId: principal.id, auditId, findingId,
            payload: {
              answer: liveResult.answer,
              narrative: liveResult.narrative ?? null,
              model: liveResult.model ?? null,
              requestedModel: liveResult.requestedModel ?? null,
              usage: liveResult.usage ?? null,
              provider: liveResult.provider ?? null,
              llmInvoked: true,
              humanReviewRequired: true,
              warning: liveResult.warning ?? null,
              groundedAt: new Date().toISOString(),
            },
          });
        }
        return res.json(result);
      } catch (error) {
        return res.status(502).json({ ok: false, error: error instanceof Error ? error.message : "Live grounded LLM invocation failed", databaseGroundingRequired: true });
      }
    }
    return res.json(await answerGroundedQuestion(question, auditId, findingId, { principal }));
  }));
  app.get("/api/alerts", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ error: "auditId is required" });
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    res.json({ auditId, alerts: await listAuditAlerts(auditId) });
  });
  app.post("/api/alerts/raise", async (req, res) => {
    const principal = requireWritePrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ error: "auditId is required" });
    assertAuditPermission(principal, auditId, true);
    res.json(await raiseAuditAlerts(auditId, req.body?.findingId ? String(req.body.findingId) : null, principal));
  });
  app.post("/api/alerts/:alertId/acknowledge", async (req, res) => {
    const principal = requireWritePrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    const rationale = String(req.body?.rationale ?? "").trim();
    if (!auditId || !rationale) return res.status(400).json({ error: "auditId and rationale are required; the actor is derived from the authenticated session" });
    assertAuditPermission(principal, auditId, true);
    res.json(await acknowledgeAuditAlert({ auditId, alertId: req.params.alertId, actor: principal.actor, rationale }));
  });
  app.post("/api/alerts/:alertId/resolve", async (req, res) => {
    const principal = requireWritePrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    const rationale = String(req.body?.rationale ?? "").trim();
    const evidenceIds = Array.isArray(req.body?.evidenceIds) ? req.body.evidenceIds.map(String) : [];
    if (!auditId || !rationale) return res.status(400).json({ error: "auditId and rationale are required; the actor is derived from the authenticated session" });
    if (!evidenceIds.length) return res.status(400).json({ error: "At least one retained resolution-evidence ID is required. The condition must be cleared by reconciliation before a human resolution can be recorded." });
    assertAuditPermission(principal, auditId, true);
    res.json(await resolveAuditAlert({ auditId, alertId: req.params.alertId, actor: principal.actor, rationale, evidenceIds }));
  });
  app.get("/api/alerts/:alertId/trace", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ error: "auditId is required" });
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    res.json(await getAuditAlertTrace(auditId, req.params.alertId));
  });
  app.get("/api/alerts/webhook/status", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    res.json({ ...webhookConfiguration(), auditId: auditId || null, deliveries: auditId ? await listAlertDeliveries(auditId) : [] });
  });
  app.get("/api/alerts/deliveries", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ error: "auditId is required" });
    res.json({ auditId, deliveries: await listAlertDeliveries(auditId), configuration: webhookConfiguration() });
  });
  app.post("/api/alerts/:alertId/notify", async (req, res) => {
    const principal = requireWritePrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ error: "auditId is required" });
    assertAuditPermission(principal, auditId, true);
    const alerts = await listAuditAlerts(auditId);
    const alert = alerts.find(item => item.id === req.params.alertId);
    if (!alert) return res.status(404).json({ error: "Alert does not exist in this audit." });
    const delivery = await deliverAlertWebhook({ alert, force: Boolean(req.body?.force) });
    res.status(delivery.ok ? 200 : 502).json({ alertId: alert.id, severity: alert.severity, delivery, configuration: webhookConfiguration() });
  });
  app.post("/api/ai/warnings/:warningId/acknowledge", async (req, res) => {
    const principal = requireWritePrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    const rationale = String(req.body?.rationale ?? "").trim();
    if (!auditId || !rationale) return res.status(400).json({ error: "auditId and rationale are required; the actor is derived from the authenticated session" });
    assertAuditPermission(principal, auditId, true);
    res.json(await acknowledgeComplianceWarning({ auditId, warningId: req.params.warningId, traceId: String(req.body?.traceId ?? ""), actor: principal.actor, rationale, principal: principal as any }));
  });
  app.post("/api/ai/config", (req, res) => res.json(configureAiProvider(req.body?.provider === "anthropic" ? "anthropic" : "openai", String(req.body?.key ?? ""))));
  app.get("/api/ecc/catalog", (_req, res) => res.json(getEccCatalog()));
  app.get("/api/ecc/module", (_req, res) => res.json(getEmbeddedEccModule()));
  app.get("/api/ecc/library", (_req, res) => res.json(getVendoredEccLibrary()));
  app.get("/ecc", (_req, res) => res.type("html").send(renderEmbeddedEccDashboard()));
  app.get("/ecc/", (_req, res) => res.type("html").send(renderEmbeddedEccDashboard()));
  app.get("/api/activity", (_req, res) => res.json({ entries: [] }));
  app.get("/api/governance/board", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for the governance board." });
    assertAuditPermission(principal, auditId, false);
    return res.json(await getGovernanceBoard(auditId));
  }));
  app.post("/api/governance/move", jsonRoute(async (req: any, res: any) => {
    const principal = requireWritePrincipal();
    await requireArea("governance", "decide");
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for a governance move." });
    assertAuditPermission(principal, auditId, true);
    const result = await moveGovernanceItem(auditId, String(req.body?.id ?? ""), req.body?.target, principal.actor);
    if ((result as any)?.ok === false) return res.status(400).json(result);
    return res.json(result);
  }));
  app.post("/api/governance/decide", jsonRoute(async (req: any, res: any) => {
    const principal = requireWritePrincipal();
    await requireArea("governance", "decide");
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for a governance decision." });
    assertAuditPermission(principal, auditId, true);
    const result = await decideGovernanceItem(auditId, String(req.body?.id ?? ""), req.body?.action, String(req.body?.note ?? ""), req.body?.deferUntil, principal.actor);
    if ((result as any)?.ok === false) return res.status(400).json(result);
    return res.json(result);
  }));
  app.get("/api/agents/registry", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for the agent registry." });
    assertAuditPermission(principal, auditId, false);
    res.json(await getAgentRegistry(auditId));
  }));
  app.post("/api/agents/control", async (req, res) => { requireAdministrator(currentPrincipal()); res.json(await controlAgent(String(req.body?.agentId ?? ""), req.body?.action, String(req.body?.reason ?? ""))); });
  app.get("/api/policy/part21", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for the controlled policy pack." });
    assertAuditPermission(principal, auditId, false);
    res.json(await getControlledPolicyPack(auditId));
  }));
  app.get("/api/policy/graph", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for the policy graph." });
    assertAuditPermission(principal, auditId, false);
    res.json(await buildControlledPolicyGraph(auditId));
  }));
  app.get("/api/policy/coverage", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for policy coverage." });
    assertAuditPermission(principal, auditId, false);
    res.json(await getControlledPolicyCoverage(auditId));
  }));
  app.post("/api/policy/evaluate", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for policy evaluation." });
    assertAuditPermission(principal, auditId, false);
    res.json(await evaluateControlledPolicy(String(req.body?.findingId ?? ""), String(req.body?.asOf ?? new Date().toISOString().slice(0, 10)), auditId));
  }));
  app.post("/api/policy/compile", jsonRoute(async (req: any, res: any) => {
    requireAdministrator(requireWritePrincipal());
    const requested = String(req.body?.documentId ?? "").trim();
    let snapshot = requested ? await getRegulatorySnapshot(requested).catch(() => null) : null;
    if (!snapshot) snapshot = (await listSourceSnapshots(requested || "ecfr-part-21"))[0] ?? null;
    if (!snapshot) return res.status(404).json({ ok: false, error: `No controlled regulatory source snapshot is available for ${requested || "ecfr-part-21"}. Ingest the official source before compiling policy.` });
    res.json(await compileControlledDocumentToPolicy(snapshot.id));
  }));
  app.get("/api/ontology/storage", async (_req, res) => {
    res.json(await ontologyStorageStatus());
  });
  app.post("/api/ontology/sync", async (_req, res) => {
    res.json(await syncOntologySnapshot());
  });
  app.get("/api/reports/audit-readiness", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for an audit-readiness report." });
    assertAuditPermission(principal, auditId, false);
    res.json(await buildAuditReadinessReport(auditId));
  }));
  app.get("/api/reports/audit-readiness.csv", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    const auditId = typeof req.query.auditId === "string" ? req.query.auditId.trim() : "";
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for an audit-readiness report." });
    assertAuditPermission(principal, auditId, false);
    const report = await buildAuditReadinessReport(auditId);
    res.setHeader("Content-Disposition", `attachment; filename=part21-${report.audit.id.toLowerCase()}-readiness.csv`);
    res.type("text/csv").send(reportToCsv(report));
  }));

  async function withPrincipal(req: Request, res: Response, work: (getPrincipal: () => Promise<Awaited<ReturnType<typeof resolveRequestPrincipal>>>) => Promise<unknown>) {
    try {
      const getPrincipal = () => resolveRequestPrincipal(req);
      res.json(await work(getPrincipal));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Part 21 operation failed";
      const status = error instanceof AssuranceAccessError ? error.status : /not found|does not exist|unknown/i.test(message) ? 404 : /required|invalid|must|cannot|closed|rewritten|already exists|outside/i.test(message) ? 409 : 503;
      res.status(status).json({ ok: false, error: message, databaseGroundingRequired: true });
    }
  }
  async function principalOrReadOnly(req: Request, _auditId: string) {
    // Retained as a named boundary for the existing route table, but there is no anonymous
    // fallback. Every operational read resolves a real session or connector identity.
    return resolveRequestPrincipal(req);
  }
  const calendarFrom = (req: Request) => ({
    timezone: typeof req.query.timezone === "string" ? req.query.timezone : undefined,
    holidays: typeof req.query.holidays === "string" ? req.query.holidays.split(",").map(value => value.trim()).filter(Boolean) : undefined,
    triggerDay: req.query.triggerDay === "include" ? "include" as const : undefined,
  });
  app.get("/api/session", async (req, res) => {
    try {
      const principal = await resolveRequestPrincipal(req);
      const permissions = await effectivePermissions(principal);
      res.json({ authenticated: true, principal: { ...principal, permissions }, permissions, auditIds: principal.auditIds ?? [] });
    } catch (error) {
      return respondWithError(res, error);
    }
  });
  app.get("/api/nuclear/status", async (req, res) => {
    try {
      const auditId = typeof req.query.auditId === "string" ? req.query.auditId : "";
      if (auditId) assertAuditPermission(currentPrincipal(), auditId, false);
      const part21 = await listSourceSnapshots("ecfr-part-21");
      const snapshot = part21[0] ?? null;
      const verification = snapshot ? verifyProcessCitations(await getRegulatorySnapshot(snapshot.id)) : null;
      const cases = auditId ? await listDomainRecords<any>("part21_case", auditId).catch(() => []) : [];
      const calendarPolicy = await loadCalendarPolicy().catch(() => null);
      const caseIds = [...new Set(cases.map((record: any) => String(record.caseId ?? record.recordId ?? record.payload?.caseId ?? "")).filter(Boolean))];
      if (caseIds.length) await reconcilePart21Supervision().catch(() => undefined);
      const supervision = await Promise.all(caseIds.map(async caseId => ({ caseId, ...(await supervisionStatus(caseId)) })));
      const bound = supervision.filter(item => item.bound);
      const running = bound.filter(item => item.running === true);
      const temporalConfigured = await temporalIsConfigured();
      const temporalHealth = await temporalSupervisorHealth();
      const blockers: string[] = [];
      if (!temporalConfigured) blockers.push("Temporal service configuration is absent in this environment.");
      else if (!temporalHealth.reachable) blockers.push("The Temporal worker health endpoint is not ready.");
      if (!caseIds.length) blockers.push("No Part 21 case is recorded for this audit.");
      else if (bound.length < caseIds.length) blockers.push("One or more recorded cases are not bound to a Temporal workflow.");
      else if (running.length < bound.length) blockers.push("One or more bound Temporal workflows are not running.");
      if (calendarPolicy?.calendar.approvalStatus !== "approved-governed") blockers.push("The active clock policy is not approved for reliance.");
      const handoffReady = temporalConfigured && temporalHealth.reachable && caseIds.length > 0 && bound.length === caseIds.length && running.length === bound.length && blockers.length === 0;
      res.json({
        auditId: auditId || null,
        source: "mysql-database",
        regulatorySource: snapshot ? { ingested: true, snapshotId: snapshot.id, sourceAsOf: snapshot.sourceAsOf, latestAmendedOn: snapshot.latestAmendedOn, providerUpToDateAsOf: snapshot.providerUpToDateAsOf, provisions: snapshot.provisions.length, citationsVerified: verification?.verified ?? 0, citationsMismatched: verification?.mismatched ?? 0 } : { ingested: false, note: "No official source snapshot has been ingested; citations must not be presented as current law." },
        temporal: {
          installed: true,
          workflow: "Part21CaseWorkflow",
          timers: ["60 calendar days — evaluation and interim report", "30 days — written notification", "2 days — initial notification"],
          serviceConfigured: temporalConfigured,
          running: temporalHealth.reachable,
          handoff: { ready: handoffReady, blockers, cases: supervision },
          note: handoffReady
            ? "The recorded case is bound to a running Temporal workflow. The 60-day evaluation and 2-day/30-day notification clocks are supervised; the database remains the system of record."
            : "No clock is silently started or extended. The listed blockers are the actual database and Temporal readiness checks.",
        },
        evidenceVault: {
          originalBytes: "mysql",
          chain: "mysql-event-chain",
          integrity: "sha256-immutable-event-chain",
          note: "Original bytes and SHA-256 hashes are stored in MySQL with an immutable assurance event chain. The database-backed chain is the approved evidence-preservation mechanism for this deployment; no external Object Lock or immudb dependency is used.",
        },
        part21Cases: {
          auditScoped: cases.length,
          bound: bound.length,
          running: running.length,
          clockModel: handoffReady ? "Temporal-supervised statutory clocks" : "event-triggered branches computed from recorded facts",
          calendarApproval: calendarPolicy?.calendar.approvalStatus ?? "unavailable",
        },
        humanReviewRequired: true,
      });
    } catch (error) { return respondWithError(res, error); }
  });
  app.get("/api/settings/muse", async (req, res) => withPrincipal(req, res, async () => { const principal = await principalOrReadOnly(req, ""); return museReadiness(principal.id); }));
  app.put("/api/settings/muse", async (req, res) => withPrincipal(req, res, async () => { const principal = await principalOrReadOnly(req, ""); if (!principal.isAdmin || principal.id === "read-only-visitor") throw new Error("Administrator identity is required to change Muse sharing."); return setMuseSettings(req.body ?? {}, principal.actor); }));
  app.get("/api/me/muse", async (req, res) => withPrincipal(req, res, async () => { const principal = await principalOrReadOnly(req, ""); return getUserConnectorStatus(principal.id); }));
  app.put("/api/me/muse", async (req, res) => withPrincipal(req, res, async () => { const principal = await principalOrReadOnly(req, ""); if (principal.id === "read-only-visitor") throw new Error("Sign in to connect your own Muse connector."); return setUserConnector(principal.id, req.body ?? {}); }));
  app.delete("/api/me/muse", async (req, res) => withPrincipal(req, res, async () => { const principal = await principalOrReadOnly(req, ""); if (principal.id === "read-only-visitor") throw new Error("Sign in to remove a Muse connector."); return deleteUserConnector(principal.id); }));
  app.get("/api/part21/cases/:caseId/supervision", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    const principal = await principalOrReadOnly(req, auditId);
    assertAuditPermission(principal, auditId, false);
    await getPart21Case(auditId, req.params.caseId, principal, calendarFrom(req));
    return supervisionStatus(req.params.caseId);
  }));
  app.get("/api/nuclear/skills", async (_req, res) => {
    try {
      const active = (await listControlledConfigurationPayloads<any>("skill")).map(row => ({ kind: row.kind, configId: row.configId, version: row.version, status: row.status, approvedBy: row.approvedBy, approvedAt: row.approvedAt, payload: row.payload }));
      res.json({ source: "mysql-database", scope: "10 CFR Part 21 with 10 CFR 50 Appendix B nuclear QA criteria", count: active.length, domains: { part21: active.filter(r => (r.payload as any)?.domain === "nuclear-part21").length, appendixB: active.filter(r => (r.payload as any)?.domain === "nuclear-appendix-b").length, method: active.filter(r => (r.payload as any)?.domain === "nuclear-qa-method").length }, skills: active });
    } catch (error) { res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Skill library unavailable" }); }
  });
  app.get("/api/skills/registry", async (_req, res) => {
    try { res.json(await getSkillRegistry()); }
    catch (error) { res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Skill registry unavailable" }); }
  });
  app.get("/api/skills/provenance", async (_req, res) => {
    try { res.json(getClaudeProvenance()); }
    catch (error) { res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Claude provenance unavailable" }); }
  });
  app.get("/api/skills/claude-export", async (_req, res) => {
    const file = resolve(process.cwd(), "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.skill");
    if (!existsSync(file)) return res.status(503).json({ ok: false, error: "Claude export has not been generated. Run pnpm export:claude." });
    res.download(file, "nuclear-part21-audit.skill");
  });
  app.get("/api/skills/claude-export.zip", async (_req, res) => {
    const file = resolve(process.cwd(), "docs/skills/nuclear-part21-audit/export/nuclear-part21-audit.zip");
    if (!existsSync(file)) return res.status(503).json({ ok: false, error: "Claude export has not been generated. Run pnpm export:claude." });
    res.download(file, "nuclear-part21-audit.zip");
  });
  app.get("/api/part21/agent-brief", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) throw new Error("auditId is required for the agent clock brief.");
    const principal = await getPrincipal();
    assertAuditPermission(principal, auditId, false);
    return part21ClockBrief(auditId, calendarFrom(req), principal);
  }));
  app.get("/api/part21/process", async (req, res) => res.json(await part21ProcessReference(calendarFrom(req))));
  app.get("/api/part21/method", async (req, res) => {
    try {
      const auditId = String(req.query.auditId ?? "").trim();
      if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to load the Part 21 method map." });
      const principal = currentPrincipal();
      assertAuditPermission(principal, auditId, false);
      res.json(await getPart21Method(auditId, principal));
    } catch (error) { return respondWithError(res, error); }
  });
  app.get("/api/part21/operations", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    const type = req.query.type ? requireOperationRecordType(req.query.type) : undefined;
    return listOperations(auditId, type);
  }));
  app.get("/api/part21/operations/:type/:id", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    return getOperation(auditId, requireOperationRecordType(req.params.type), req.params.id);
  }));
  app.get("/api/part21/operations/:type/:id/export", async (req, res) => {
    try {
      const auditId = String(req.query.auditId ?? "").trim();
      const principal = await principalOrReadOnly(req, auditId);
      assertAuditPermission(principal as any, auditId, false);
      const type = requireOperationRecordType(req.params.type);
      const file = await generateOperationDocument(auditId, type, req.params.id);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      res.send(file.buffer);
    } catch (error) { return respondWithError(res, error); }
  });
  app.post("/api/part21/operations", async (req, res) => withPrincipal(req, res, async getPrincipal => saveOperation(req.body ?? {}, await getPrincipal())));
  app.post("/api/part21/operations/:type/:id/transition", async (req, res) => withPrincipal(req, res, async getPrincipal => transitionOperation({ ...(req.body ?? {}), recordType: req.params.type, recordId: req.params.id }, await getPrincipal())));
  app.get("/api/part21/stages", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    return listStages(auditId);
  }));
  app.post("/api/part21/stages/initialize", async (req, res) => withPrincipal(req, res, async getPrincipal => initializeStages(String(req.body?.auditId ?? ""), await getPrincipal())));
  app.post("/api/part21/stages/:stage/start", async (req, res) => withPrincipal(req, res, async getPrincipal => startStage(String(req.body?.auditId ?? ""), Number(req.params.stage), await getPrincipal())));
  app.post("/api/part21/stages/:stage/evidence", async (req, res) => withPrincipal(req, res, async getPrincipal => recordStageEvidence({ ...(req.body ?? {}), auditId: String(req.body?.auditId ?? ""), stage: Number(req.params.stage) }, await getPrincipal())));
  app.post("/api/part21/stages/:stage/gate", async (req, res) => withPrincipal(req, res, async getPrincipal => decideStageGate({ ...(req.body ?? {}), auditId: String(req.body?.auditId ?? ""), stage: Number(req.params.stage) }, await getPrincipal())));
  app.get("/api/part21/program-dashboard", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    return programDashboard(auditId);
  }));
  app.get("/api/part21/rules", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (auditId) assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    return rulesReference(auditId);
  }));
  app.get("/api/part21/citations", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (auditId) assertAuditPermission(await principalOrReadOnly(req, auditId), auditId, false);
    return normalizePart21Citations(auditId);
  }));
  app.get("/api/part21/regulatory-graph", async (_req, res) => {
    try {
      const [headers, snapshots] = await Promise.all([listControlledConfigurations("ontology"), listSourceSnapshots()]);
      const active = headers.find(row => row.status === "active") ?? null;
      const draft = headers.filter(row => row.status === "draft").sort((a, b) => String(a.version).localeCompare(String(b.version))).at(-1) ?? null;
      const draftConfig = draft ? await getControlledConfiguration("ontology", draft.configId, draft.version) : null;
      const classes = ((draftConfig?.payload as any)?.classes ?? []).map((item: any) => String(item.id));
      const relations = ((draftConfig?.payload as any)?.relations ?? []).map((item: any) => `${item.from}->${item.to}:${item.id}`);
      const activeConfig = active ? await getControlledConfiguration("ontology", active.configId, active.version) : null;
      const activeClasses = ((activeConfig?.payload as any)?.classes ?? []).map((item: any) => String(item.id));
      const activeRelations = ((activeConfig?.payload as any)?.relations ?? []).map((item: any) => `${item.from}->${item.to}:${item.id}`);
      const readiness = regulatoryProjectionReadiness({ activeClasses, activeRelations, draftClasses: classes, draftRelations: relations });
      res.json({
        source: "mysql-database-controlled-configuration+ingested-ecfr-snapshots",
        activeOntology: active ? { configId: active.configId, version: active.version, status: active.status, classes: activeClasses.length, relations: activeRelations.length } : null,
        draftOntology: draft ? { configId: draft.configId, version: draft.version, status: draft.status, classes: classes.length, relations: relations.length, sourceSha256: draft.sourceSha256 } : null,
        ...readiness,
        provisions: snapshots.map(snapshot => ({ sourceId: snapshot.sourceId, snapshotId: snapshot.id, sourceAsOf: snapshot.sourceAsOf, count: (snapshot.provisions ?? []).length })),
      });
    } catch (error) {
      res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Regulatory graph readiness unavailable." });
    }
  });
  app.get("/api/part21/regulatory-graph/provisions", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) throw new Error("auditId is required for the audit-scoped regulatory graph.");
    const principal = await principalOrReadOnly(req, auditId);
    assertAuditPermission(principal, auditId, false);
    const projection = await listAuditGraphProjection(auditId);
    const regulatoryNodes = projection.nodes.filter((node: any) => ["regulation", "provision"].includes(String(node.type).toLowerCase()));
    const regulatoryEdges = projection.edges.filter((edge: any) => ["cites", "partOf", "derivedFrom"].includes(String(edge.relation)));
    const findingsFor2161 = await findingsCiting({ execute: (sql: string, values?: any[]) => getStoreDatabase().query(sql, values) }, { citation: "10 CFR 21.61", auditId });
    return {
      source: "mysql-database",
      auditId,
      counts: { regulationNodes: regulatoryNodes.filter((node: any) => String(node.type).toLowerCase() === "regulation").length, provisionNodes: regulatoryNodes.filter((node: any) => String(node.type).toLowerCase() === "provision").length, regulatoryEdges: regulatoryEdges.length },
      nodes: regulatoryNodes.slice(0, 40),
      edges: regulatoryEdges.slice(0, 60),
      findingsCiting21_61: findingsFor2161,
      traversalProof: projection.traversalProof,
      ontologyVersion: projection.ontologyVersion,
    };
  }));
  app.post("/api/part21/regulatory-graph/activate", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const principal = await getPrincipal();
    await requireAuditOrReviewWrite(principal);
    const auditId = String(req.body?.auditId ?? "").trim();
    if (!auditId) throw new Error("auditId is required for regulatory graph activation.");
    assertAuditPermission(principal, auditId, true);
    return activateRegulatoryGraphForAudit(auditId, { force: true });
  }));
  app.get("/api/part21/clock-worker", async (req, res) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for clock-worker status." });
    assertAuditPermission(currentPrincipal(), auditId, false);
    return res.json(await clockWorkerStatus(auditId));
  });
  app.post("/api/part21/clock-worker/run", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    requireAdministrator(await getPrincipal());
    return runClockWorkerOnce("manual");
  }));
  app.get("/api/part21/cases", async (req, res) => withPrincipal(req, res, async () => {
    const auditId = String(req.query.auditId ?? "").trim();
    const principal = await principalOrReadOnly(req, auditId);
    assertAuditPermission(principal, auditId, false);
    return listPart21Cases(auditId, principal);
  }));
  app.get("/api/part21/cases/:caseId", async (req, res) => withPrincipal(req, res, async () => { const auditId = String(req.query.auditId ?? ""); const principal = await principalOrReadOnly(req, auditId); const view = await getPart21Case(auditId, req.params.caseId, principal, calendarFrom(req));
      let supervision: any = null;
      if (process.env.PART21_AUTO_SUPERVISE === "true" && await temporalIsConfigured()) {
        try { supervision = await supervisePart21Case(view as any, principal as any, "Part 21 baseline recorded at supervision: Mon-Fri working calendar with US federal holidays, 60/30/2-day statutory durations."); }
        catch (error) { supervision = { bound: false, error: error instanceof Error ? error.message : "Supervision unavailable" }; }
      }
      return { ...view, supervision }; }));
  app.post("/api/part21/cases", async (req, res) => withPrincipal(req, res, async getPrincipal => createPart21CaseRecord(req.body ?? {}, await getPrincipal())));
  app.post("/api/part21/cases/:caseId/supervise", async (req, res) => withPrincipal(req, res, async getPrincipal => {
    const auditId = String(req.body?.auditId ?? req.query.auditId ?? "");
    const principal = await getPrincipal();
    const view = await getPart21Case(auditId, req.params.caseId, principal, calendarFrom(req));
    return supervisePart21Case(view as any, principal as any, String(req.body?.note ?? "Part 21 baseline recorded at supervision: Mon-Fri working calendar with US federal holidays, 60/30/2-day statutory durations."));
  }));
  app.post("/api/part21/cases/:caseId/facts", async (req, res) => withPrincipal(req, res, async getPrincipal => recordPart21Fact({ ...(req.body ?? {}), auditId: String(req.body?.auditId ?? req.query.auditId ?? ""), caseId: req.params.caseId }, await getPrincipal())));
  app.get("/api/regulatory/coverage", async (_req, res) => {
    const snapshots = [...(await listSourceSnapshots("ecfr-part-21")), ...(await listSourceSnapshots("ecfr-part-50-appendix-b"))];
    const skills = nuclearPart21Skills.map(skill => ({
      skillId: skill.id,
      name: skill.name,
      domain: (skill as any).domain ?? null,
      coverage: resolveCitations((skill as any).regulatoryRefs ?? [], snapshots, (skill as any).externalRefs ?? []),
    }));
    const totals = skills.reduce((acc, item) => ({
      references: acc.references + item.coverage.total,
      resolved: acc.resolved + item.coverage.resolved,
      external: acc.external + item.coverage.notApplicable,
      unresolved: acc.unresolved + item.coverage.unresolved + item.coverage.ambiguous,
    }), { references: 0, resolved: 0, external: 0, unresolved: 0 });
    res.json({
      snapshots: snapshots.map(snapshot => ({ id: snapshot.id, sourceId: snapshot.sourceId, sourceAsOf: snapshot.sourceAsOf, provisions: snapshot.provisions.length })),
      totals,
      accountedPercent: totals.references ? Math.round(((totals.resolved + totals.external) / totals.references) * 100) : 0,
      skills,
      humanReviewRequired: true,
    });
  });

  app.get("/api/regulatory/graph-status", async (_req, res) => {
    const [rows] = await (await import("../db-pool")).query(
      "SELECT * FROM part21_controlled_configuration WHERE kind='ontology' AND status='active'",
    );
    const row = (rows as any[])[0];
    if (!row) return res.status(503).json({ ok: false, error: "No active ontology is configured." });
    const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    const ontology: any = { kind: "ontology", configId: row.config_id, version: row.version, status: row.status, payload };
    const [drafts] = await (await import("../db-pool")).query(
      "SELECT version, status FROM part21_controlled_configuration WHERE kind='ontology' AND config_id=? AND status='draft'",
      [row.config_id],
    );
    res.json({ ...regulatoryGraphStatus(ontology), stagedRevisions: drafts, humanReviewRequired: true });
  });

  app.get("/api/regulatory/snapshots", async (_req, res) => {
    try {
      const part21 = await listSourceSnapshots("ecfr-part-21");
      const appendixB = await listSourceSnapshots("ecfr-part-50-appendix-b");
      res.json({ source: "ecfr-rest-api", snapshots: [...part21, ...appendixB].map(snapshot => ({ id: snapshot.id, sourceId: snapshot.sourceId, regulationSet: snapshot.regulationSet, sourceAsOf: snapshot.sourceAsOf, latestAmendedOn: snapshot.latestAmendedOn, providerUpToDateAsOf: snapshot.providerUpToDateAsOf, retrievedAt: snapshot.retrievedAt, provisions: snapshot.provisions.length, originals: snapshot.originals.length, legalStatus: snapshot.legalStatus })) });
    } catch (error) { res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Regulatory snapshots unavailable" }); }
  });
  app.get("/api/regulatory/verification", async (req, res) => {
    try {
      const requested = typeof req.query.snapshotId === "string" ? req.query.snapshotId : "";
      const snapshot = requested ? await getRegulatorySnapshot(requested) : (await listSourceSnapshots("ecfr-part-21"))[0];
      if (!snapshot) return res.status(404).json({ ok: false, error: "No ingested Part 21 snapshot is available. Ingest the official eCFR source before displaying citations as current." });
      res.json({ ...verifyProcessCitations(snapshot), modelCoverage: verifyProcessModelCoverage(snapshot) });
    } catch (error) { res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Citation verification unavailable" }); }
  });
  app.post("/api/regulatory/ingest", jsonRoute(async (req: any, res: any) => {
    const principal = currentPrincipal();
    if (!principal.isAdmin) return res.status(403).json({ ok: false, error: "Only an administrator may ingest a controlled eCFR source snapshot." });
    const body = req.body ?? {};
    const sourceId = String(body.sourceId ?? "").trim();
    const regulationSet = String(body.regulationSet ?? "10-cfr-part-21");
    const sourceAsOf = String(body.sourceAsOf ?? "").trim();
    if (!sourceId) return res.status(400).json({ ok: false, error: "sourceId is required" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceAsOf)) return res.status(400).json({ ok: false, error: "sourceAsOf must be an ISO date (YYYY-MM-DD)" });
    const result = await ingestEcfrSource({ sourceId, regulationSet: regulationSet as any, sourceAsOf });
    return res.json(result);
  }));

  app.get("/api/evidence/vault/status", jsonRoute(async (req: any, res: any) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for evidence vault status" });
    return res.json(await getEvidenceVaultStatus(auditId, currentPrincipal() as any));
  }));
  app.get("/api/evidence/records", jsonRoute(async (req: any, res: any) => {
    await requireArea("evidence", "read");
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required for the evidence register" });
    const records = await listDomainRecords<any>("evidence", auditId);
    return res.json({ auditId, evidence: records, source: "mysql-database", count: records.length });
  }));

  app.get("/api/evidence/assets/:assetId/download", jsonRoute(async (req: any, res: any) => {
    const auditId = String(req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to download evidence" });
    const revision = req.query.revision === undefined ? undefined : Number(req.query.revision);
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 1)) return res.status(400).json({ ok: false, error: "revision must be a positive integer" });
    const { metadataOnly } = await import("../../shared/part21-roles");
    const downloader = currentPrincipal();
    if (metadataOnly(downloader.roleIds, downloader.isAdmin)) return res.status(403).json({ ok: false, error: "A tenant admin manages settings and exports, not record contents. Ask QA or the Responsible Officer." });
    const result = await readEvidenceAsset(req.params.assetId, auditId, downloader as any, revision);
    for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, String(value));
    return res.send(Buffer.from(result.bytes));
  }));

  app.post("/api/evidence/assets/:assetId/verify", jsonRoute(async (req: any, res: any) => {
    const auditId = String(req.body?.auditId ?? req.query.auditId ?? "").trim();
    if (!auditId) return res.status(400).json({ ok: false, error: "auditId is required to verify evidence" });
    const revision = req.body?.revision === undefined ? undefined : Number(req.body.revision);
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 1)) return res.status(400).json({ ok: false, error: "revision must be a positive integer" });
    return res.json(await verifyEvidenceAsset(req.params.assetId, auditId, currentPrincipal() as any, revision));
  }));

  app.get("/api/access/grants", jsonRoute(async (_req: any, res: any) => res.json({ source: "mysql-database", grants: await listAccessGrants(currentPrincipal()) })));
  app.post("/api/access/grants", jsonRoute(async (req: any, res: any) => {
    requireAdministrator(currentPrincipal());
    const body = req.body ?? {};
    const principalId = String(body.principalId ?? "").trim();
    const auditId = String(body.auditId ?? "").trim();
    if (!principalId || !auditId) return res.status(400).json({ ok: false, error: "principalId and auditId are required" });
    if (!Array.isArray(body.roleIds) || !body.roleIds.length) return res.status(400).json({ ok: false, error: "roleIds must list at least one governed role" });
    const grant = await issueAccessGrant({
      principalId,
      auditId,
      roleIds: body.roleIds.map(String),
      access: body.access === "look_only" ? "look_only" : "make_changes",
      personId: body.personId ? String(body.personId) : undefined,
      qualificationEvidenceId: body.qualificationEvidenceId ? String(body.qualificationEvidenceId) : undefined,
      qualifiedUntil: body.qualifiedUntil ? String(body.qualifiedUntil) : undefined,
    } as any, currentPrincipal());
    return res.json(grant);
  }));

  app.get("/api/admin/rbac", jsonRoute(async (_req: any, res: any) => res.json(await rbacSnapshot(currentPrincipal()))));
  app.post("/api/admin/rbac/roles", jsonRoute(async (req: any, res: any) => res.json(await upsertRbacRole(req.body ?? {}, currentPrincipal()))));
  app.post("/api/people", jsonRoute(async (req: any, res: any) => res.json(await createNamedPerson(req.body ?? {}, currentPrincipal()))));
  app.post("/api/access/grants/:grantId/revoke", jsonRoute(async (req: any, res: any) => res.json(await revokeAccessGrant(req.params.grantId, String(req.body?.reason ?? ""), currentPrincipal()))));
  app.get("/api/configuration/drafts", jsonRoute(async (req: any, res: any) => {
    const kind = typeof req.query.kind === "string" ? req.query.kind : undefined;
    // Read the persisted controlled catalog directly. The governance service adds review,
    // separation-of-duties and qualification gates on writes; listing drafts needs only the rows.
    const rows = await listControlledConfigurations(kind as any);
    const drafts = rows.filter((row: any) => row.status === "draft");
    return res.json({
      source: "mysql-database-controlled-configuration",
      drafts,
      governanceReviewConfigured: configurationGovernanceConfigured(),
      reviewerRequirement: "A named, non-synthetic person with a current audit access grant that references retained qualification evidence.",
    });
  }));
  app.get("/api/configuration/diff", jsonRoute(async (req: any, res: any) => {
    const kind = String(req.query.kind ?? "").trim();
    const configId = String(req.query.configId ?? "").trim();
    const beforeVersion = String(req.query.beforeVersion ?? "").trim();
    const afterVersion = String(req.query.afterVersion ?? "").trim();
    if (!kind || !configId || !beforeVersion || !afterVersion) {
      return res.status(400).json({ ok: false, error: "kind, configId, beforeVersion and afterVersion are required." });
    }
    return res.json(await getConfigurationDiff(currentPrincipal() as any, { kind: kind as any, configId, beforeVersion, afterVersion }));
  }));

  app.post("/api/configuration/drafts", jsonRoute(async (req: any, res: any) => {
    requireAdministrator(currentPrincipal());
    const body = req.body ?? {};
    const kind = String(body.kind ?? "").trim();
    const configId = String(body.configId ?? "").trim();
    const version = String(body.version ?? "").trim();
    if (!kind || !configId || !version) return res.status(400).json({ ok: false, error: "kind, configId and version are required" });
    if (body.payload === undefined) return res.status(400).json({ ok: false, error: "payload is required" });
    return res.json(await proposeConfigurationVersion(currentPrincipal() as any, { kind: kind as any, configId, version, payload: body.payload }));
  }));

  app.post("/api/admin/skills/propose-release", jsonRoute(async (_req: any, res: any) => {
    requireAdministrator(requireWritePrincipal());
    const { proposeSkillRelease, proposeCalendarDraft, withdrawUnreviewedReleaseDrafts } = await import("../skill-release");
    const withdrawn = _req.body?.replace === true ? await withdrawUnreviewedReleaseDrafts() : [];
    return res.json({ withdrawn, skills: await proposeSkillRelease(), calendar: await proposeCalendarDraft() });
  }));
  app.post("/api/configuration/:operation(review|activate|retire)", jsonRoute(async (req: any, res: any) => {
    // The governance service re-authorizes the principal, verifies the named qualification and
    // evidence, and enforces separation of duties. A qualified responsible officer or quality
    // reviewer must not be blocked merely because they are not an application administrator.
    const principal = currentPrincipal() as any;
    const body = req.body ?? {};
    const kind = String(body.kind ?? "").trim();
    const configId = String(body.configId ?? "").trim();
    const version = String(body.version ?? "").trim();
    if (!kind || !configId || !version) return res.status(400).json({ ok: false, error: "kind, configId and version are required" });
    const operation = req.params.operation;
    if (operation === "review") {
      const missing = ["expectedSha256", "action", "disposition", "rationale", "acceptanceEvidenceIds"].filter(key => body[key] === undefined || (Array.isArray(body[key]) && !body[key].length));
      if (missing.length) return res.status(400).json({ ok: false, error: `Configuration review requires ${missing.join(", ")}. A reviewer must cite retained acceptance evidence and the exact draft digest.`, required: missing });
      const reviewed = await reviewConfigurationVersion(principal, { kind: kind as any, configId, version, expectedSha256: String(body.expectedSha256), action: body.action, disposition: body.disposition, rationale: String(body.rationale), acceptanceEvidenceIds: body.acceptanceEvidenceIds.map(String) });
      return res.json(reviewed);
    }
    // A skill that is activated or retired changes what Nasiko should advertise and serve.
    if (kind === "skill") res.on("finish", () => { if (res.statusCode < 300) void import("./nasiko").then(n => n.resyncNasikoAgentCard(`skill ${configId} ${version} ${operation}d`)).catch(error => console.warn("[Nasiko] card resync after skill change failed", (error as Error).message)); });
    if (operation === "activate") {
      if (!body.approvalId) return res.status(400).json({ ok: false, error: "Activation requires the recorded approvalId from a completed review." });
      return res.json(await activateConfigurationVersion(principal, { kind: kind as any, configId, version, approvalId: String(body.approvalId), expectedSha256: body.expectedSha256 ? String(body.expectedSha256) : undefined, expectedActiveVersion: body.expectedActiveVersion ? String(body.expectedActiveVersion) : null } as any));
    }
    return res.json(await retireConfigurationVersion(principal, { kind: kind as any, configId, version, approvalId: body.approvalId ? String(body.approvalId) : undefined, rationale: String(body.rationale ?? "") } as any));
  }));

  app.post("/api/agent/dialogue", jsonRoute(async (req: any, res: any) => {
    const body = req.body ?? {};
    const auditId = String(body.auditId ?? "").trim();
    if (typeof body.message !== "string") return res.status(400).json({ ok: false, error: "message must be a string" });
    const message = body.message.trim();
    if (!auditId || !message) return res.status(400).json({ ok: false, error: "auditId and message are required" });
    if (message.length > 8000) return res.status(400).json({ ok: false, error: "message exceeds the 8000 character intake limit" });
    if (body.expectedRevision !== undefined && (!Number.isInteger(Number(body.expectedRevision)) || Number(body.expectedRevision) < 0)) return res.status(400).json({ ok: false, error: "expectedRevision must be a non-negative integer" });
    const principal = currentPrincipal();
    assertAuditPermission(principal, auditId, true);
    await consumeAiQuota(principal.id, "agent.dialogue");
    const result = await runFindingIntakeDialogue({
      auditId,
      message,
      findingId: body.findingId ? String(body.findingId) : undefined,
      itemId: body.itemId ? String(body.itemId) : undefined,
      conversationId: body.conversationId ? String(body.conversationId) : undefined,
      expectedRevision: body.expectedRevision === undefined ? undefined : Number(body.expectedRevision),
      finalize: body.finalize === true,
      draftTitle: body.draftTitle ? String(body.draftTitle) : undefined,
      draftDescription: body.draftDescription ? String(body.draftDescription) : undefined,
      approvalDecisionId: body.approvalDecisionId ? String(body.approvalDecisionId) : undefined,
      principal,
    } as any);
    return res.json(result);
  }));

  registerOAuthRoutes(app);
  registerNasikoRoutes(app);
  (await import("../tenancy-routes")).registerTenancyRoutes(app);
  (await import("../identity-routes")).registerIdentityRoutes(app);
  (await import("../ruleset")).startRuleWatch();
  if (process.env.DATABASE_URL) void import("../platform-decisions").then(m => m.proposeOntologyUpdate("Release 2026.12 (proposed automatically)")).then(r => console.log(`[ontology] update ${r.version}: ${r.status}${(r as any).itemId ? ` (${(r as any).itemId})` : ""}`)).catch(error => console.error("[ontology] couldn't propose the update:", error instanceof Error ? error.message : error));
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Last-resort API error middleware: never answer an API request with an HTML stack trace.
  app.use((error: any, req: any, res: any, _next: any) => {
    if (res.headersSent) return;
    const parseFailure = error?.type === "entity.parse.failed" || (error instanceof SyntaxError && typeof (error as any)?.status === "number");
    const message = parseFailure ? "Malformed JSON request body" : error instanceof Error ? error.message : "Unexpected server error";
    const status = parseFailure ? 400 : typeof error?.status === "number" ? error.status : 500;
    if (status >= 500) console.error(`[api] ${req.method} ${req.originalUrl} failed: ${message}`);
    if (error?.code === "SETUP_REQUIRED" && typeof error.toJSON === "function") return res.status(status).json(error.toJSON());
    res.status(status).json({ ok: false, error: message });
  });
  // An unknown API path must never fall through to the SPA shell, in development or production.
  app.use(["/api", "/mcp"], (req, res) => {
    res.status(404).json({
      ok: false,
      error: `Unknown API route: ${req.method} ${req.originalUrl.split("?")[0]}`,
      hint: "Check the path against /api/v1/openapi.json; this server answers JSON for every /api route.",
    });
  });
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  let triedIpv4 = false;
  server.on("error", (error: NodeJS.ErrnoException) => {
    // Hosts without IPv6 (some test machines) fall back to IPv4 only.
    if ((error.code === "EAFNOSUPPORT" || error.code === "EADDRNOTAVAIL") && !triedIpv4) { triedIpv4 = true; server.listen(port, "0.0.0.0"); return; }
    console.error("Server failed:", error.message); process.exit(1);
  });
  // "::" listens on IPv4 and IPv6: Railway's private network is IPv6, and Dify calls the MCP server
  // there (with its token), so each environment's Dify talks to that environment's app.
  server.listen(port, "::", () => {
    console.log(`Server listening on port ${port}`);
    void import("../dify-runner").then(m => m.startFlowSweeper()).catch(error => console.warn("[dify] sweeper not started", error instanceof Error ? error.message : error));
    void import("../integration-health").then(m => m.startHealthMonitor()).catch(error => console.warn("[health] monitor not started", error instanceof Error ? error.message : error));
    void import("../dify-backups").then(m => m.startBackupSchedule()).catch(error => console.warn("[dify-backup] schedule not started", error instanceof Error ? error.message : error));
    const reconcile = () => reconcilePart21Supervision()
      .then(result => { if (result.checked) console.log(`[Part21] supervision reconciliation: ${result.rebound} rebound of ${result.checked} checked`); })
      .catch(error => console.error("[Part21] supervision reconciliation failed:", error instanceof Error ? error.message : error));
    void reconcile();
    setTimeout(() => { void reconcile(); }, 8_000).unref?.();
    // Demonstration audit and regulatory corrections to sample records (both idempotent).
    setTimeout(() => {
      import("../demo-apex")
        .then(async ({ ensureApexDemo, correctSampleRecords }) => {
          const demo = await ensureApexDemo();
          if (demo.created) {
            console.log(`[demo] Apex Valve & Pump demo audit created as ${demo.auditId}`);
            await activateRegulatoryGraphForAudit(String(demo.auditId)).catch(error => console.warn("[demo] graph activation:", error instanceof Error ? error.message : error));
          }
          if (await (await import("../demo-apex")).ensureApexProgramFacts()) console.log("[demo] Apex program facts and postings added");
          const vanguard = await (await import("../demo-vanguard")).ensureVanguardDemo();
          if (vanguard.created) {
            console.log(`[demo] Vanguard Control Systems demo audit created as ${vanguard.auditId}`);
            await activateRegulatoryGraphForAudit(String(vanguard.auditId)).catch(error => console.warn("[demo] graph activation:", error instanceof Error ? error.message : error));
          }
          if (await (await import("../demo-vanguard")).ensureVanguardReportedCaseClosed()) console.log("[demo] Vanguard reported case closed");
          const fixed = await correctSampleRecords();
          if (fixed.length) console.log(`[corrections] corrected ${fixed.join(", ")}`);
        })
        .catch(error => console.error("[demo] setup failed:", error instanceof Error ? error.message : error));
    }, 5_000).unref?.();
  });
  startClockWorker();
}

// A single failing request must not terminate the assurance service. Log it, keep serving,
// and let the JSON error middleware answer the caller.
process.on("unhandledRejection", reason => {
  console.error("[process] unhandled rejection:", reason instanceof Error ? reason.message : reason);
});
process.on("uncaughtException", error => {
  console.error("[process] uncaught exception:", error instanceof Error ? error.message : error);
});

startServer().catch(error => { console.error(error); process.exit(1); });
