/**
 * Organizations (tenants) on shared infrastructure, and the Beta agreement.
 *
 * One application and one database. Every organization is a logical tenant: its audits carry its
 * organization id, and the access layer (server/access-control.ts) only lets a person see audits of
 * their own organization (plus the shared, read-only demo audits). Everything that hangs off an audit
 * (cases, evidence, findings, the knowledge graph's nodes, edges and history, rule-set pins) is already
 * scoped by audit, so it is scoped by organization too. All organizations share one ontology; each has
 * its own slice of the knowledge graph.
 *
 * Roles inside an organization: "admin" (several allowed) and "member". The application's platform
 * administrator is separate and is not an organization role.
 *
 * Starting the Beta: a person reads the Beta agreement section by section, confirms each section,
 * names the organization and signs. That creates the organization with them as its first admin and
 * starts its 30-day Beta.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createAppUser, createInvite, db, getUserByOpenId } from "./ai-accounts";
import { SetupError } from "./_core/public-url";
import { BETA_DAYS, PLANS, forgetEntitlement, logAccess } from "./identity";
import { utcIso } from "./utc";

// ── the agreement ────────────────────────────────────────────────────────────
type AgreementSection = { id: string; title: string; body: string[]; confirm: string };
type AgreementSource = { id: string; version: string; status: string; title: string; intro: string; sections: AgreementSection[] };
let source: AgreementSource | null = null;
function agreementSource(): AgreementSource {
  if (source) return source;
  for (const candidate of [path.resolve(process.cwd(), "content/beta-agreement.v1.json"), path.resolve(path.dirname(new URL(import.meta.url).pathname), "../content/beta-agreement.v1.json")]) {
    if (fs.existsSync(candidate)) { source = JSON.parse(fs.readFileSync(candidate, "utf8")); return source!; }
  }
  throw new Error("The Beta agreement file content/beta-agreement.v1.json is missing from this build.");
}
function parties() {
  return {
    provider: (process.env.PART21_PROVIDER_LEGAL_NAME ?? "").trim(),
    noticeEmail: (process.env.PART21_LEGAL_NOTICE_EMAIL ?? "").trim(),
    governingLaw: (process.env.PART21_GOVERNING_LAW ?? "").trim(),
    venue: (process.env.PART21_LEGAL_VENUE ?? "").trim(),
  };
}
export function agreementReady() { const p = parties(); return Boolean(p.provider && p.noticeEmail && p.governingLaw && p.venue); }
function fill(text: string) {
  const p = parties();
  const values: Record<string, string> = {
    provider: p.provider || "[provider legal name not set]", noticeEmail: p.noticeEmail || "[notice email not set]",
    governingLaw: p.governingLaw || "[governing law not set]", venue: p.venue || "[venue not set]",
    betaDays: String(PLANS.beta.days), deletionDays: String(PLANS.beta.deletionDaysAfterEnd), liabilityCap: PLANS.beta.liabilityCap,
  };
  return text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => { if (!(key in values)) throw new Error(`Agreement placeholder {{${key}}} has no value.`); return values[key]; });
}
/** The agreement exactly as shown, and the fingerprint of that text. A signature binds to this fingerprint. */
export function currentAgreement() {
  const src = agreementSource();
  const rendered = { id: src.id, version: src.version, status: src.status, title: src.title, intro: fill(src.intro), sections: src.sections.map(s => ({ id: s.id, title: s.title, body: s.body.map(fill), confirm: s.confirm })) };
  const sha256 = crypto.createHash("sha256").update(JSON.stringify(rendered)).digest("hex");
  return { ...rendered, sha256, ready: agreementReady() };
}

// ── storage ──────────────────────────────────────────────────────────────────
let ready: Promise<void> | null = null;
export function ensureTenancyTables() {
  ready ??= (async () => {
    await db().query(`CREATE TABLE IF NOT EXISTS part21_organizations (
      id VARCHAR(40) PRIMARY KEY, name VARCHAR(200) NOT NULL, created_by VARCHAR(180) NOT NULL, created_at DATETIME NOT NULL,
      plan VARCHAR(20) NOT NULL DEFAULT 'free', beta_started_at DATETIME NULL, beta_ends_at DATETIME NULL)`);
    await db().query(`CREATE TABLE IF NOT EXISTS part21_org_members (
      principal_id VARCHAR(180) PRIMARY KEY, org_id VARCHAR(40) NOT NULL, role VARCHAR(20) NOT NULL, added_by VARCHAR(180) NOT NULL, added_at DATETIME NOT NULL,
      INDEX idx_org_members_org (org_id))`);
    await db().query(`CREATE TABLE IF NOT EXISTS part21_org_invitations (
      id VARCHAR(40) PRIMARY KEY, org_id VARCHAR(40) NOT NULL, email VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL, invited_by VARCHAR(180) NOT NULL,
      created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, accepted_at DATETIME NULL, revoked_at DATETIME NULL, INDEX idx_org_inv_email (email))`);
    await db().query(`CREATE TABLE IF NOT EXISTS part21_agreements (
      id VARCHAR(40) PRIMARY KEY, org_id VARCHAR(40) NOT NULL, principal_id VARCHAR(180) NOT NULL, agreement_id VARCHAR(80) NOT NULL, version VARCHAR(20) NOT NULL, sha256 CHAR(64) NOT NULL,
      signer_name VARCHAR(200) NOT NULL, signer_title VARCHAR(200) NOT NULL, signer_email VARCHAR(255) NULL, org_name VARCHAR(200) NOT NULL,
      signed_at DATETIME NOT NULL, ip VARCHAR(80) NULL, country VARCHAR(8) NULL, user_agent VARCHAR(400) NULL, acknowledgements JSON NOT NULL, text_snapshot JSON NOT NULL,
      INDEX idx_agreements_org (org_id))`);
  })().catch(e => { ready = null; throw e; });
  return ready;
}

export type Membership = { orgId: string; orgName: string; role: "admin" | "member" };
export async function membershipOf(principalId: string): Promise<Membership | null> {
  await ensureTenancyTables();
  const [rows] = await db().query<any[]>("SELECT m.org_id, m.role, o.name FROM part21_org_members m JOIN part21_organizations o ON o.id = m.org_id WHERE m.principal_id = ?", [principalId]);
  return rows[0] ? { orgId: rows[0].org_id, orgName: rows[0].name, role: rows[0].role } : null;
}
export async function organization(orgId: string) {
  await ensureTenancyTables();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_organizations WHERE id = ?", [orgId]);
  const r = rows[0];
  return r ? { id: r.id, name: r.name, createdBy: r.created_by, createdAt: utcIso(r.created_at), plan: r.plan as string, betaStartedAt: utcIso(r.beta_started_at), betaEndsAt: utcIso(r.beta_ends_at) } : null;
}
export async function latestAgreement(orgId: string) {
  await ensureTenancyTables();
  const [rows] = await db().query<any[]>("SELECT id, version, sha256, signer_name, signer_title, org_name, signed_at, principal_id FROM part21_agreements WHERE org_id = ? ORDER BY signed_at DESC LIMIT 1", [orgId]);
  const r = rows[0];
  return r ? { id: r.id, version: r.version, sha256: r.sha256, signerName: r.signer_name, signerTitle: r.signer_title, orgName: r.org_name, signedAt: utcIso(r.signed_at), principalId: r.principal_id } : null;
}

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Signs the Beta agreement. A person not yet in an organization creates one (and becomes its first
 * admin) and starts its Beta. An admin of an existing organization re-signs a new version.
 */
export async function signAgreement(input: { principalId: string; email: string | null; ip: string | null; country: string | null; userAgent: string | null; body: any }) {
  if (!agreementReady()) throw new SetupError("PART21_PROVIDER_LEGAL_NAME", "The Beta agreement can't be signed until the provider's legal details are set.", [
    "1. In Railway, open the part21-app service → Variables.",
    "2. Add PART21_PROVIDER_LEGAL_NAME (your company's legal name), PART21_LEGAL_NOTICE_EMAIL (where legal notices go), PART21_GOVERNING_LAW (a state, for example: Georgia) and PART21_LEGAL_VENUE (for example: Fulton County, Georgia).",
    "3. Redeploy. Have counsel approve the agreement text first.",
  ]);
  await ensureTenancyTables();
  const agreement = currentAgreement();
  const b = input.body ?? {};
  if (b.version !== agreement.version || b.sha256 !== agreement.sha256) throw Object.assign(new Error("The agreement changed while you were reading it. Reload the page and read the current version."), { status: 409 });
  const acks: { id: string; at: string }[] = Array.isArray(b.acknowledgements) ? b.acknowledgements.map((a: any) => ({ id: String(a?.id ?? ""), at: String(a?.at ?? "") })) : [];
  const missing = agreement.sections.filter(s => !acks.some(a => a.id === s.id && !Number.isNaN(Date.parse(a.at))));
  if (missing.length) throw Object.assign(new Error(`Confirm every section before signing. Not confirmed: ${missing.map(s => s.title).join("; ")}.`), { status: 400 });
  const signerName = clean(b.signerName, 200), signerTitle = clean(b.signerTitle, 200);
  if (signerName.length < 3 || !/\s/.test(signerName)) throw Object.assign(new Error("Type your full name (first and last) as your signature."), { status: 400 });
  if (signerTitle.length < 2) throw Object.assign(new Error("Enter your job title."), { status: 400 });
  const existing = await membershipOf(input.principalId);
  let orgId: string, orgName: string;
  if (existing) {
    if (existing.role !== "admin") throw Object.assign(new Error("Only an administrator of your organization can sign for it."), { status: 403 });
    orgId = existing.orgId; orgName = existing.orgName;
  } else {
    orgName = clean(b.orgName, 200);
    if (orgName.length < 2) throw Object.assign(new Error("Enter your organization's legal name."), { status: 400 });
    orgId = `ORG-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  }
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    if (!existing) {
      const [already] = await conn.query<any[]>("SELECT org_id FROM part21_org_members WHERE principal_id = ? FOR UPDATE", [input.principalId]);
      if (already[0]) throw Object.assign(new Error("You already belong to an organization."), { status: 409 });
      await conn.query(`INSERT INTO part21_organizations (id, name, created_by, created_at, plan, beta_started_at, beta_ends_at) VALUES (?, ?, ?, UTC_TIMESTAMP(), 'beta', UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${BETA_DAYS} DAY))`, [orgId, orgName, input.principalId]);
      await conn.query("INSERT INTO part21_org_members (principal_id, org_id, role, added_by, added_at) VALUES (?, ?, 'admin', 'self: signed the Beta agreement', UTC_TIMESTAMP())", [input.principalId, orgId]);
    }
    const id = `AGR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    await conn.query(`INSERT INTO part21_agreements (id, org_id, principal_id, agreement_id, version, sha256, signer_name, signer_title, signer_email, org_name, signed_at, ip, country, user_agent, acknowledgements, text_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?, ?, ?)`,
      [id, orgId, input.principalId, agreement.id, agreement.version, agreement.sha256, signerName, signerTitle, input.email, orgName, input.ip, input.country, (input.userAgent ?? "").slice(0, 400), JSON.stringify(acks), JSON.stringify({ title: agreement.title, intro: agreement.intro, sections: agreement.sections })]);
    await conn.commit();
    forgetEntitlement();
    let founderRole: string | null = null;
    if (!existing) founderRole = await approveFounderRole(input.principalId, signerTitle, orgName).catch(error => { console.warn(`[tenancy] founder role for ${orgId}:`, error.message); return `Your work role couldn't be approved automatically (${error.message}). Open My name & role in the app and choose one; as an administrator you can approve it on the organization page.`; });
    await logAccess(input.principalId, "agreement_signed", input.country, `${agreement.id} v${agreement.version} for ${orgName} (${orgId})`);
    return { agreementId: id, orgId, orgName, startedBeta: !existing, founderRoleNote: founderRole };
  } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
}

export async function signedCopy(agreementId: string, principalId: string, isPlatformAdmin: boolean) {
  await ensureTenancyTables();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_agreements WHERE id = ?", [agreementId]);
  const r = rows[0];
  if (!r) return null;
  const member = await membershipOf(principalId);
  if (!isPlatformAdmin && member?.orgId !== r.org_id) return null;
  const parse = (v: any) => typeof v === "string" ? JSON.parse(v) : v;
  return { id: r.id, orgId: r.org_id, orgName: r.org_name, version: r.version, sha256: r.sha256, signerName: r.signer_name, signerTitle: r.signer_title, signerEmail: r.signer_email, signedAt: utcIso(r.signed_at), ip: r.ip, country: r.country, acknowledgements: parse(r.acknowledgements), text: parse(r.text_snapshot) };
}

// ── members and invitations ──────────────────────────────────────────────────
export async function orgMembers(orgId: string) {
  await ensureTenancyTables();
  const { ensureProfileTable } = await import("./user-profiles");
  await ensureProfileTable();
  const [rows] = await db().query<any[]>(`SELECT m.principal_id, m.role, m.added_at, u.name, u.email, u.lastSignedIn, p.status AS profile_status, p.requested_role_id, p.approved_role_id, p.job_title
    FROM part21_org_members m LEFT JOIN users u ON u.openId = m.principal_id LEFT JOIN part21_user_profiles p ON p.user_id = u.id WHERE m.org_id = ? ORDER BY m.role, u.name`, [orgId]);
  const [invites] = await db().query<any[]>("SELECT id, email, role, invited_by, created_at, expires_at FROM part21_org_invitations WHERE org_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY created_at DESC", [orgId]);
  return {
    members: rows.map(r => ({ principalId: r.principal_id, name: r.name, email: r.email, role: r.role, addedAt: utcIso(r.added_at), lastSignedIn: r.lastSignedIn ? new Date(r.lastSignedIn).toISOString() : null, workRole: { status: r.profile_status ?? "not submitted", requested: r.requested_role_id ?? null, approved: r.approved_role_id ?? null, jobTitle: r.job_title ?? null } })),
    invitations: invites.map(i => ({ id: i.id, email: i.email, role: i.role, invitedBy: i.invited_by, createdAt: utcIso(i.created_at), expiresAt: utcIso(i.expires_at) })),
  };
}

/**
 * An organization admin invites someone by email. A new person gets an account and a one-time
 * password-setup link and joins on first sign-in; an existing person must accept the invitation,
 * so nobody can be pulled into an organization without agreeing.
 */
export async function inviteToOrg(input: { orgId: string; email: unknown; name: unknown; role: unknown; invitedBy: string }) {
  await ensureTenancyTables();
  const email = clean(input.email, 255).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
  const role = input.role === "admin" ? "admin" : "member";
  const [userRows] = await db().query<any[]>("SELECT id, openId, email FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
  let passwordLinkToken: string | null = null;
  if (userRows[0]) {
    const other = await membershipOf(userRows[0].openId);
    if (other) throw Object.assign(new Error(other.orgId === input.orgId ? "That person is already in your organization." : "That person already belongs to another organization. They must leave it first."), { status: 409 });
  } else {
    const user = await createAppUser({ email, name: clean(input.name, 120) || email.split("@")[0], role: "user" });
    passwordLinkToken = await createInvite({ id: user.id, email }, input.invitedBy);
  }
  await db().query("UPDATE part21_org_invitations SET revoked_at = UTC_TIMESTAMP() WHERE org_id = ? AND email = ? AND accepted_at IS NULL AND revoked_at IS NULL", [input.orgId, email]);
  const id = `INV-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
  await db().query("INSERT INTO part21_org_invitations (id, org_id, email, role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 14 DAY))", [id, input.orgId, email, role, input.invitedBy]);
  if (passwordLinkToken) {
    // A brand-new account was made for this organization, so it joins straight away.
    const [u] = await db().query<any[]>("SELECT openId FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
    await db().query("INSERT INTO part21_org_members (principal_id, org_id, role, added_by, added_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())", [u[0].openId, input.orgId, role, `invitation ${id}`]);
    await db().query("UPDATE part21_org_invitations SET accepted_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
    forgetEntitlement(u[0].openId);
  }
  return { invitationId: id, email, role, newAccount: Boolean(passwordLinkToken), passwordLinkToken };
}

export async function pendingInvitationsFor(principalId: string) {
  await ensureTenancyTables();
  const user = await getUserByOpenId(principalId);
  if (!user?.email) return [];
  const [rows] = await db().query<any[]>("SELECT i.id, i.org_id, i.role, o.name FROM part21_org_invitations i JOIN part21_organizations o ON o.id = i.org_id WHERE LOWER(i.email) = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > UTC_TIMESTAMP()", [user.email.toLowerCase()]);
  return rows.map(r => ({ id: r.id, orgId: r.org_id, orgName: r.name, role: r.role }));
}
export async function acceptInvitation(principalId: string, invitationId: string) {
  const invite = (await pendingInvitationsFor(principalId)).find(i => i.id === invitationId);
  if (!invite) throw Object.assign(new Error("That invitation isn't valid for your account, has expired or was withdrawn."), { status: 404 });
  if (await membershipOf(principalId)) throw Object.assign(new Error("You already belong to an organization."), { status: 409 });
  await db().query("INSERT INTO part21_org_members (principal_id, org_id, role, added_by, added_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())", [principalId, invite.orgId, invite.role, `invitation ${invite.id}`]);
  await db().query("UPDATE part21_org_invitations SET accepted_at = UTC_TIMESTAMP() WHERE id = ?", [invite.id]);
  forgetEntitlement(principalId);
  await logAccess(principalId, "joined_org", null, `${invite.orgName} (${invite.orgId}) as ${invite.role}`);
  return membershipOf(principalId);
}
export async function setMemberRole(orgId: string, target: string, role: unknown, actor: string) {
  const r = role === "admin" ? "admin" : role === "member" ? "member" : null;
  if (!r) throw Object.assign(new Error("Role must be admin or member."), { status: 400 });
  const m = await membershipOf(target);
  if (!m || m.orgId !== orgId) throw Object.assign(new Error("That person isn't in your organization."), { status: 404 });
  if (r === "member" && m.role === "admin") await requireAnotherAdmin(orgId, target);
  await db().query("UPDATE part21_org_members SET role = ? WHERE principal_id = ? AND org_id = ?", [r, target, orgId]);
  forgetEntitlement(target);
  await logAccess(target, "org_role_changed", null, `${r} by ${actor}`);
}
export async function removeMember(orgId: string, target: string, actor: string) {
  const m = await membershipOf(target);
  if (!m || m.orgId !== orgId) throw Object.assign(new Error("That person isn't in your organization."), { status: 404 });
  if (m.role === "admin") await requireAnotherAdmin(orgId, target);
  await db().query("DELETE FROM part21_org_members WHERE principal_id = ? AND org_id = ?", [target, orgId]);
  forgetEntitlement(target);
  await logAccess(target, "removed_from_org", null, `by ${actor}`);
}
async function requireAnotherAdmin(orgId: string, except: string) {
  const [rows] = await db().query<any[]>("SELECT COUNT(*) AS n FROM part21_org_members WHERE org_id = ? AND role = 'admin' AND principal_id <> ?", [orgId, except]);
  if (Number(rows[0]?.n ?? 0) < 1) throw Object.assign(new Error("An organization needs at least one administrator. Make someone else an administrator first."), { status: 409 });
}
export async function revokeInvitation(orgId: string, invitationId: string) {
  const [r] = await db().query<any>("UPDATE part21_org_invitations SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND org_id = ? AND accepted_at IS NULL", [invitationId, orgId]);
  if (!r?.affectedRows) throw Object.assign(new Error("No open invitation with that id."), { status: 404 });
}

/**
 * The person who starts an organization's Beta runs it: their requested work role is approved, or,
 * if they haven't asked for one yet, the Assurance manager role (create and run audits).
 */
async function approveFounderRole(principalId: string, jobTitle: string, orgName: string): Promise<string | null> {
  const { userByOpenId, getProfile, decideProfile, submitProfile } = await import("./user-profiles");
  const user = await userByOpenId(principalId);
  if (!user) return null;
  const profile = await getProfile(user.id);
  if (profile?.status === "approved") return null;
  const roleId = profile?.requestedRoleId ?? "manager";
  if (!profile) await submitProfile(principalId, { name: user.name ?? undefined, jobTitle, roleId });
  await decideProfile(user.id, "approve", `Beta agreement signed for ${orgName}`, { roleId, note: "Organization founder" });
  return null;
}
