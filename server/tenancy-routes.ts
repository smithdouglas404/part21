import type { Express } from "express";
import { currentPrincipal, requireAdministrator, type AssurancePrincipal } from "./access-control";
import { getUserByOpenId } from "./ai-accounts";
import { clientIp, countryOf, diditConfigured, getIdentityCheck, entitlementFor } from "./identity";
import { publicBaseUrl } from "./_core/public-url";
import {
  acceptInvitation, agreementReady, currentAgreement, inviteToOrg, latestAgreement, membershipOf, orgMembers, organization,
  pendingInvitationsFor, removeMember, revokeInvitation, setMemberRole, signAgreement, signedCopy,
} from "./tenancy";

const fail = (res: any, error: any) => {
  if (error?.code === "SETUP_REQUIRED" && typeof error.toJSON === "function") return res.status(503).json(error.toJSON());
  const status = typeof error?.status === "number" ? error.status : 500;
  if (status >= 500) console.error("[tenancy]", error instanceof Error ? error.message : error);
  res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong. Try again in a minute." : error?.message });
};
function person(): AssurancePrincipal {
  const p = currentPrincipal();
  if (p.id.startsWith("connector:")) throw Object.assign(new Error("Organizations belong to signed-in people, not integration tokens."), { status: 403 });
  return p;
}
async function requireOrgAdmin(p: AssurancePrincipal) {
  const m = await membershipOf(p.id);
  if (!m) throw Object.assign(new Error("You aren't in an organization yet."), { status: 404 });
  if (m.role !== "admin") throw Object.assign(new Error("Only an administrator of your organization can do this."), { status: 403 });
  return m;
}
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function onboarding(p: AssurancePrincipal, orgId: string) {
  const [signed, check, members] = await Promise.all([latestAgreement(orgId), getIdentityCheck(p.id), orgMembers(orgId)]);
  let aiKeys: boolean | null = null;
  try {
    const { myKeys } = await import("./_core/nasiko");
    const user = await getUserByOpenId(p.id);
    const keys: any = await Promise.race([myKeys({ principalId: p.id, actor: p.actor, email: user?.email ?? null }), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 6000))]);
    aiKeys = Array.isArray(keys?.configs) && keys.configs.length > 0;
  } catch { aiKeys = null; }
  const { listAudits } = await import("./domain-store");
  const audits = ((await listAudits()) as any[]).filter(a => a.orgId === orgId);
  const steps = [
    { id: "agreement", title: "Sign the Beta agreement", done: Boolean(signed && signed.sha256 === currentAgreement().sha256), where: "/beta/agreement.html", detail: signed ? `Signed by ${signed.signerName} on ${new Date(signed.signedAt!).toLocaleDateString("en-US")}` : null },
    diditConfigured()
      ? { id: "identity", title: "Verify your identity", done: check?.status === "Approved", where: "/me/plan.html", detail: check ? `Status: ${check.status}` : "Photo ID and a short selfie, about two minutes" }
      : { id: "identity", title: "Verify your identity", done: false, later: true, where: "/me/plan.html", detail: "Identity checks open when our U.S. verification region goes live. Nothing to do yet." },
    { id: "ai-keys", title: "Add your AI provider key", done: aiKeys === true, unknown: aiKeys === null, where: "/me/ai-keys.html", detail: aiKeys === null ? "Couldn't check the AI gateway just now" : "AI features run on your own key; every call's cost is recorded" },
    { id: "people", title: "Invite your team", done: members.members.length > 1 || members.invitations.length > 0, where: "/org/setup.html#people", detail: `${members.members.length} member(s), ${members.invitations.length} open invitation(s)` },
    { id: "first-audit", title: "Open your first audit", done: audits.length > 0, where: "/", detail: audits.length ? `${audits.length} audit(s)` : "From the audit list, choose New audit" },
  ];
  return { steps, complete: steps.every(s => s.done || (s as any).later) };
}

export function registerTenancyRoutes(app: Express) {
  app.get("/public/differentiators.json", async (_req, res) => {
    try {
      const fs = await import("node:fs"); const path = await import("node:path");
      const file = [path.resolve(process.cwd(), "content/differentiators.v1.json")].find(f => fs.existsSync(f));
      if (!file) throw new Error("content/differentiators.v1.json is missing from this build.");
      res.set("Cache-Control", "no-store").type("application/json").send(fs.readFileSync(file, "utf8"));
    } catch (error) { fail(res, error); }
  });
  app.get("/public/beta-agreement.json", (_req, res) => {
    try { res.set("Cache-Control", "no-store").json({ ok: true, agreement: currentAgreement() }); } catch (error) { fail(res, error); }
  });

  app.post("/api/beta/sign", async (req, res) => {
    try {
      const p = person();
      const user = await getUserByOpenId(p.id);
      const ip = clientIp(req as any);
      res.json({ ok: true, ...(await signAgreement({ principalId: p.id, email: user?.email ?? null, ip, country: countryOf(ip), userAgent: String(req.headers["user-agent"] ?? ""), body: req.body })) });
    } catch (error) { fail(res, error); }
  });
  // Old personal Beta start: the Beta now starts by signing the agreement for an organization.
  app.post("/api/me/beta", (_req, res) => res.status(410).json({ ok: false, error: "Beta now starts by signing the Beta agreement for your organization.", next: "/beta/agreement.html" }));

  app.get("/api/beta/signed/:id", async (req, res) => {
    try {
      const p = person();
      const copy = await signedCopy(String(req.params.id), p.id, p.isAdmin);
      if (!copy) return res.status(404).json({ ok: false, error: "Signed agreement not found." });
      const ack = new Map((copy.acknowledgements as any[]).map(a => [a.id, a.at]));
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(copy.text.title)} · signed copy</title>
<style>body{font:15px/1.55 Georgia,"Times New Roman",serif;color:#111;max-width:760px;margin:32px auto;padding:0 20px}h1{font-size:24px}h2{font-size:17px;margin-top:26px}.ack{font:13px/1.4 system-ui,sans-serif;color:#1d4d2c;background:#eef7f0;border-left:3px solid #2e7d4f;padding:6px 10px;margin-top:8px}.sig{margin-top:32px;border-top:2px solid #111;padding-top:12px;font-family:system-ui,sans-serif;font-size:14px}.meta{color:#555;font:12px system-ui,sans-serif}@media print{.noprint{display:none}}</style></head><body>
<p class="noprint"><button onclick="print()">Print or save as PDF</button></p>
<h1>${esc(copy.text.title)}</h1><p class="meta">Version ${esc(copy.version)} · text fingerprint (SHA-256) ${esc(copy.sha256)}</p><p>${esc(copy.text.intro)}</p>
${(copy.text.sections as any[]).map(s => `<h2>${esc(s.title)}</h2>${s.body.map((b: string) => `<p>${esc(b)}</p>`).join("")}<div class="ack">Confirmed: “${esc(s.confirm)}” at ${esc(ack.get(s.id) ?? "")}</div>`).join("")}
<div class="sig"><strong>Signed electronically for ${esc(copy.orgName)} (${esc(copy.orgId)})</strong><br>By ${esc(copy.signerName)}, ${esc(copy.signerTitle)}${copy.signerEmail ? ` (${esc(copy.signerEmail)})` : ""}<br>On ${esc(copy.signedAt)} UTC from ${esc(copy.country ?? "unknown country")}, network address ${esc(copy.ip ?? "not recorded")}<br>Agreement record ${esc(copy.id)}</div></body></html>`;
      res.type("html").set("Cache-Control", "no-store").send(html);
    } catch (error) { fail(res, error); }
  });

  app.get("/api/org", async (req, res) => {
    try {
      const p = person();
      const m = await membershipOf(p.id);
      const [pending, entitlement] = await Promise.all([pendingInvitationsFor(p.id), entitlementFor(p.id, clientIp(req as any))]);
      if (!m) return res.json({ ok: true, you: p.id, membership: null, pendingInvitations: pending, entitlement, agreementReady: agreementReady() });
      const [org, signed, people, steps] = await Promise.all([organization(m.orgId), latestAgreement(m.orgId), orgMembers(m.orgId), onboarding(p, m.orgId)]);
      res.json({ ok: true, you: p.id, membership: m, organization: org, agreement: signed, agreementCurrent: Boolean(signed && signed.sha256 === currentAgreement().sha256), people: m.role === "admin" ? people : { members: people.members, invitations: [] }, onboarding: steps, entitlement, pendingInvitations: [] });
    } catch (error) { fail(res, error); }
  });
  app.post("/api/org/invite", async (req, res) => {
    try {
      const p = person(); const m = await requireOrgAdmin(p);
      const r = await inviteToOrg({ orgId: m.orgId, email: req.body?.email, name: req.body?.name, role: req.body?.role, invitedBy: p.actor });
      const base = publicBaseUrl() ?? `${req.protocol}://${req.get("host")}`;
      res.json({ ok: true, invitation: { id: r.invitationId, email: r.email, role: r.role, newAccount: r.newAccount }, link: r.passwordLinkToken ? `${base}/login.html?invite=${encodeURIComponent(r.passwordLinkToken)}&email=${encodeURIComponent(r.email)}` : `${base}/org/setup.html`, ...(await orgMembers(m.orgId)) });
    } catch (error) { fail(res, error); }
  });
  app.post("/api/org/members/:id/role", async (req, res) => {
    try { const p = person(); const m = await requireOrgAdmin(p); await setMemberRole(m.orgId, String(req.params.id), req.body?.role, p.actor); res.json({ ok: true, ...(await orgMembers(m.orgId)) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/org/members/:id/remove", async (req, res) => {
    try { const p = person(); const m = await requireOrgAdmin(p); await removeMember(m.orgId, String(req.params.id), p.actor); res.json({ ok: true, ...(await orgMembers(m.orgId)) }); } catch (error) { fail(res, error); }
  });
  // Work roles inside the organization: its administrators approve them (the platform administrator no longer has to).
  app.get("/api/org/roles", async (_req, res) => {
    try { person(); const { roleRoster } = await import("./user-profiles"); res.json({ ok: true, roles: (await roleRoster()).map(r => ({ id: r.id, name: r.name, description: r.description })) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/org/members/:id/work-role", async (req, res) => {
    try {
      const p = person(); const m = await requireOrgAdmin(p);
      const target = String(req.params.id);
      const tm = await membershipOf(target);
      if (!tm || tm.orgId !== m.orgId) throw Object.assign(new Error("That person isn't in your organization."), { status: 404 });
      const { userByOpenId, decideProfile } = await import("./user-profiles");
      const user = await userByOpenId(target);
      if (!user) throw Object.assign(new Error("That person's account wasn't found."), { status: 404 });
      await decideProfile(user.id, req.body?.decision === "decline" ? "decline" : "approve", `${p.actor} (administrator of ${m.orgName})`, { roleId: req.body?.roleId, note: req.body?.note });
      const { forgetEntitlement } = await import("./identity"); forgetEntitlement(target);
      res.json({ ok: true, ...(await orgMembers(m.orgId)) });
    } catch (error) { fail(res, error); }
  });
  app.post("/api/org/invitations/:id/revoke", async (req, res) => {
    try { const p = person(); const m = await requireOrgAdmin(p); await revokeInvitation(m.orgId, String(req.params.id)); res.json({ ok: true, ...(await orgMembers(m.orgId)) }); } catch (error) { fail(res, error); }
  });
  app.post("/api/org/invitations/:id/accept", async (req, res) => {
    try { const p = person(); res.json({ ok: true, membership: await acceptInvitation(p.id, String(req.params.id)) }); } catch (error) { fail(res, error); }
  });

  // Platform administrator: every organization at a glance.
  app.get("/api/admin/organizations", async (_req, res) => {
    try {
      requireAdministrator(currentPrincipal());
      const { db } = await import("./ai-accounts"); const { ensureTenancyTables } = await import("./tenancy"); await ensureTenancyTables();
      const [rows] = await db().query<any[]>(`SELECT o.id, o.name, o.plan, o.beta_ends_at, o.created_at, (SELECT COUNT(*) FROM part21_org_members m WHERE m.org_id = o.id) AS members,
        (SELECT MAX(signed_at) FROM part21_agreements a WHERE a.org_id = o.id) AS last_signed FROM part21_organizations o ORDER BY o.created_at DESC LIMIT 500`);
      res.json({ ok: true, organizations: rows.map(r => ({ id: r.id, name: r.name, plan: r.plan, betaEndsAt: r.beta_ends_at, createdAt: r.created_at, members: Number(r.members), lastSigned: r.last_signed })) });
    } catch (error) { fail(res, error); }
  });
}
