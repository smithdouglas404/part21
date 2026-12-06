import express, { type Express } from "express";
import { currentPrincipal, requireAdministrator } from "./access-control";
import { getUserByOpenId } from "./ai-accounts";
import {
  BETA_DAYS, BETA_TERMS_VERSION, PLAN_CATALOG, TRUST_POINTS, clientIp, diditConfigured, effectivePlan, entitlementFor, getAccessPolicy, getIdentityCheck,
  getSubscription, handleDiditWebhook, identityOverview, refreshIdentityCheck, saveAccessPolicy, setPlan, startBeta, startIdentityCheck,
} from "./identity";

const fail = (res: any, error: any) => {
  if (error?.code === "SETUP_REQUIRED" && typeof error.toJSON === "function") return res.status(503).json(error.toJSON());
  const status = typeof error?.status === "number" ? error.status : 500;
  if (status >= 500) console.error("[identity]", error instanceof Error ? error.message : error);
  res.status(status).json({ ok: false, error: status >= 500 && !String(error?.message ?? "").startsWith("Didit") ? "Something went wrong. Try again in a minute." : error?.message });
};
/** Only signed-in people (not integration tokens) have a plan and an identity check. */
function person() {
  const principal = currentPrincipal();
  if (principal.id.startsWith("connector:")) throw Object.assign(new Error("Plans and identity checks belong to signed-in people, not integration tokens."), { status: 403 });
  return principal;
}

export function registerIdentityRoutes(app: Express) {
  // Public: the plan list for the pricing page.
  app.get("/public/plans.json", (_req, res) => res.set("Cache-Control", "no-store").json({ plans: PLAN_CATALOG, trust: TRUST_POINTS, beta: { days: BETA_DAYS, termsVersion: BETA_TERMS_VERSION, available: true } }));

  // Didit tells us a session changed. We don't trust the body: the decision is fetched from Didit with our key.
  app.post("/webhooks/didit", express.json({ limit: "512kb" }), async (req, res) => {
    try { res.json(await handleDiditWebhook(req.body)); }
    catch (error) { console.error("[identity] Didit webhook:", (error as Error).message); res.status(202).json({ ok: false }); }
  });

  app.get("/api/me/plan", async (req, res) => {
    try {
      const p = person();
      const [sub, check, entitlement, policy] = await Promise.all([getSubscription(p.id), getIdentityCheck(p.id), entitlementFor(p.id, clientIp(req as any)), getAccessPolicy()]);
      res.json({ ok: true, catalog: PLAN_CATALOG, trust: TRUST_POINTS, beta: { days: BETA_DAYS, termsVersion: BETA_TERMS_VERSION }, subscription: sub, effective: effectivePlan(sub), identity: check, entitlement, identityProviderConnected: diditConfigured(), policy: { enforcement: policy.enforcement, reverifyMonths: policy.reverifyMonths } });
    } catch (error) { fail(res, error); }
  });
  app.post("/api/me/beta", async (req, res) => {
    try { const p = person(); res.json({ ok: true, subscription: await startBeta(p.id, req.body?.acceptedTerms) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/me/identity/start", async (_req, res) => {
    try { const p = person(); res.json({ ok: true, ...(await startIdentityCheck(p.id)) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/me/identity/refresh", async (_req, res) => {
    try { const p = person(); res.json({ ok: true, identity: await refreshIdentityCheck(p.id) }); } catch (error) { fail(res, error); }
  });

  app.get("/api/admin/identity", async (_req, res) => {
    try { requireAdministrator(currentPrincipal()); res.json({ ok: true, policy: await getAccessPolicy(), identityProviderConnected: diditConfigured(), ...(await identityOverview()) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/admin/identity/policy", async (req, res) => {
    try { const p = currentPrincipal(); requireAdministrator(p); res.json({ ok: true, policy: await saveAccessPolicy(req.body ?? {}, p.actor) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/admin/identity/plan", async (req, res) => {
    try {
      const p = currentPrincipal(); requireAdministrator(p);
      const target = String(req.body?.principalId ?? "");
      if (!(await getUserByOpenId(target))) return res.status(404).json({ ok: false, error: "No such person." });
      res.json({ ok: true, subscription: await setPlan(target, req.body?.plan, req.body?.note, p.actor) });
    } catch (error) { fail(res, error); }
  });
}
