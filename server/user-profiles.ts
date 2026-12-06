// Each signed-in person's profile: the name they go by, the job they perform and the
// role they asked for. A role someone picks for themselves is only a request. It grants
// nothing until an administrator approves it (administrators' own choices apply at once).
// The approved role is added to the person's principal on every request.
import { db } from "./ai-accounts";

export type ProfileStatus = "pending" | "approved" | "declined";
export type UserProfile = {
  userId: number;
  jobTitle: string;
  requestedRoleId: string | null;
  approvedRoleId: string | null;
  status: ProfileStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  updatedAt: string | null;
};

let ready: Promise<void> | null = null;
export function ensureProfileTable() {
  if (!ready) {
    ready = db()
      .query(`CREATE TABLE IF NOT EXISTS part21_user_profiles (
        user_id INT PRIMARY KEY,
        job_title VARCHAR(160) NOT NULL DEFAULT '',
        requested_role_id VARCHAR(80) NULL,
        approved_role_id VARCHAR(80) NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'pending',
        note VARCHAR(400) NULL,
        decided_by VARCHAR(180) NULL,
        decided_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`)
      .then(() => undefined)
      .catch(error => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null);
function toProfile(row: any): UserProfile {
  return {
    userId: Number(row.user_id),
    jobTitle: row.job_title ?? "",
    requestedRoleId: row.requested_role_id ?? null,
    approvedRoleId: row.approved_role_id ?? null,
    status: (row.status ?? "pending") as ProfileStatus,
    decidedBy: row.decided_by ?? null,
    decidedAt: iso(row.decided_at),
    note: row.note ?? null,
    updatedAt: iso(row.updated_at),
  };
}

export async function getProfile(userId: number): Promise<UserProfile | null> {
  await ensureProfileTable();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_user_profiles WHERE user_id = ?", [userId]);
  return rows[0] ? toProfile(rows[0]) : null;
}

export async function listProfiles(): Promise<UserProfile[]> {
  await ensureProfileTable();
  const [rows] = await db().query<any[]>("SELECT * FROM part21_user_profiles");
  return rows.map(toProfile);
}

// The principal is rebuilt on every request, so the approved role is cached briefly.
const roleCache = new Map<string, { roleId: string | null; at: number }>();
const ROLE_CACHE_MS = 15_000;
export async function approvedRoleFor(openId: string): Promise<string | null> {
  const cached = roleCache.get(openId);
  if (cached && Date.now() - cached.at < ROLE_CACHE_MS) return cached.roleId;
  await ensureProfileTable();
  const [rows] = await db().query<any[]>(
    `SELECT p.approved_role_id FROM part21_user_profiles p JOIN users u ON u.id = p.user_id
      WHERE u.openId = ? AND p.status = 'approved' LIMIT 1`,
    [openId]
  );
  const roleId = rows[0]?.approved_role_id ?? null;
  roleCache.set(openId, { roleId, at: Date.now() });
  return roleId;
}
function forgetRole(openId: string) {
  roleCache.delete(openId);
}

type AppUserRow = { id: number; openId: string; name: string | null; email: string | null; role: string };
async function userById(userId: number): Promise<AppUserRow | null> {
  const [rows] = await db().query<any[]>("SELECT id, openId, name, email, role FROM users WHERE id = ? LIMIT 1", [userId]);
  return rows[0] ?? null;
}
export async function userByOpenId(openId: string): Promise<AppUserRow | null> {
  const [rows] = await db().query<any[]>("SELECT id, openId, name, email, role FROM users WHERE openId = ? LIMIT 1", [openId]);
  return rows[0] ?? null;
}

/** Roles a person may ask for, each with an example (fictional) person who holds it. */
export async function roleRoster() {
  const { listRbacRoles } = await import("./rbac");
  const { listDomainRecords } = await import("./domain-store");
  const [roles, people] = await Promise.all([listRbacRoles(), listDomainRecords<any>("person")]);
  const examples = people
    .filter(person => person.active !== false && person.synthetic === true)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return roles
    .filter(role => role.id !== "administrator" && !role.permissions.includes("*"))
    .map(role => {
      const example = examples.find(person => person.roleId === role.id);
      return {
        id: role.id,
        name: role.name,
        description: role.description,
        example: example ? { name: String(example.name), title: String(example.title ?? "") } : null,
      };
    });
}

/** Keeps the person's directory entry (used across audits and the RBAC screens) in step. */
async function syncDirectoryPerson(user: AppUserRow, jobTitle: string, roleId: string, actor: string) {
  const { listDomainRecords } = await import("./domain-store");
  const { saveAdministrativeRecord } = await import("./rbac");
  const people = await listDomainRecords<any>("person");
  const existing = people.find(person => person.principalId === user.openId);
  const name = user.name || String(user.email ?? "").split("@")[0];
  if (existing) {
    await saveAdministrativeRecord(
      "person",
      existing.id,
      {
        ...existing,
        name,
        title: jobTitle || existing.title,
        roleId,
        email: user.email ?? existing.email,
        createdBy: existing.createdBy === "Frank" ? name : existing.createdBy,
        updatedBy: actor,
        updatedAt: new Date().toISOString(),
      },
      actor
    );
    return existing.id as string;
  }
  const highest = people.reduce((max, person) => {
    const numeric = Number(String(person.id).replace(/^P-/, ""));
    return Number.isFinite(numeric) ? Math.max(max, numeric) : max;
  }, 0);
  const personId = `P-${String(highest + 1).padStart(3, "0")}`;
  await saveAdministrativeRecord(
    "person",
    personId,
    {
      id: personId,
      name,
      title: jobTitle,
      roleId,
      email: user.email ?? "",
      organization: process.env.PART21_ORGANIZATION_NAME ?? "",
      active: true,
      synthetic: false,
      principalId: user.openId,
      createdBy: actor,
      createdAt: new Date().toISOString(),
    },
    actor
  );
  return personId;
}

async function assertRequestableRole(roleId: string) {
  const roster = await roleRoster();
  if (!roster.some(role => role.id === roleId))
    throw Object.assign(new Error("Choose one of the listed roles."), { status: 400 });
}

/** The person fills in their name, job title and the role they perform. */
export async function submitProfile(openId: string, input: { name?: unknown; jobTitle?: unknown; roleId?: unknown }) {
  await ensureProfileTable();
  const user = await userByOpenId(openId);
  if (!user) throw Object.assign(new Error("Your account was not found. Sign in again."), { status: 401 });
  const name = String(input.name ?? "").trim();
  const jobTitle = String(input.jobTitle ?? "").trim();
  const roleId = String(input.roleId ?? "").trim();
  if (!name || name.length > 120) throw Object.assign(new Error("Enter your full name (up to 120 characters)."), { status: 400 });
  if (jobTitle.length > 160) throw Object.assign(new Error("Keep your job title under 160 characters."), { status: 400 });
  await assertRequestableRole(roleId);
  await db().query("UPDATE users SET name = ? WHERE id = ?", [name, user.id]);
  user.name = name;
  const current = await getProfile(user.id);
  const isAdmin = user.role === "admin";
  // A change of role by a non-administrator goes back to the administrator for approval;
  // the role already approved stays in force until then.
  const unchangedApproved = current?.status === "approved" && current.approvedRoleId === roleId;
  const status: ProfileStatus = isAdmin || unchangedApproved ? "approved" : current?.status === "approved" ? "approved" : "pending";
  const approvedRoleId = isAdmin ? roleId : current?.approvedRoleId ?? null;
  await db().query(
    `INSERT INTO part21_user_profiles (user_id, job_title, requested_role_id, approved_role_id, status, decided_by, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE job_title = VALUES(job_title), requested_role_id = VALUES(requested_role_id),
       approved_role_id = VALUES(approved_role_id), status = VALUES(status),
       decided_by = COALESCE(VALUES(decided_by), decided_by), decided_at = COALESCE(VALUES(decided_at), decided_at)`,
    [user.id, jobTitle, roleId, approvedRoleId, status, isAdmin ? name : null, isAdmin ? new Date() : null]
  );
  forgetRole(openId);
  if (isAdmin) await syncDirectoryPerson(user, jobTitle, roleId, name);
  else if (status === "approved" && approvedRoleId) await syncDirectoryPerson(user, jobTitle, approvedRoleId, name);
  return getProfile(user.id);
}

/** An administrator approves (optionally with a different role) or declines a request. */
export async function decideProfile(userId: number, decision: "approve" | "decline", actor: string, input: { roleId?: unknown; note?: unknown } = {}) {
  await ensureProfileTable();
  const user = await userById(userId);
  if (!user) throw Object.assign(new Error("That person was not found."), { status: 404 });
  const profile = await getProfile(userId);
  const note = String(input.note ?? "").trim().slice(0, 400) || null;
  if (decision === "decline") {
    await db().query(
      `INSERT INTO part21_user_profiles (user_id, status, note, decided_by, decided_at) VALUES (?, 'declined', ?, ?, NOW())
       ON DUPLICATE KEY UPDATE status = 'declined', approved_role_id = NULL, note = VALUES(note), decided_by = VALUES(decided_by), decided_at = NOW()`,
      [userId, note, actor]
    );
    forgetRole(user.openId);
    return getProfile(userId);
  }
  const roleId = String(input.roleId ?? profile?.requestedRoleId ?? "").trim();
  await assertRequestableRole(roleId);
  await db().query(
    `INSERT INTO part21_user_profiles (user_id, requested_role_id, approved_role_id, status, note, decided_by, decided_at)
     VALUES (?, ?, ?, 'approved', ?, ?, NOW())
     ON DUPLICATE KEY UPDATE approved_role_id = VALUES(approved_role_id), status = 'approved', note = VALUES(note),
       decided_by = VALUES(decided_by), decided_at = NOW()`,
    [userId, roleId, roleId, note, actor]
  );
  forgetRole(user.openId);
  await syncDirectoryPerson(user, profile?.jobTitle ?? "", roleId, actor);
  return getProfile(userId);
}

/** Self sign-up through Clerk is on unless PART21_SELF_SIGNUP is "off". */
export function selfSignupEnabled() {
  return String(process.env.PART21_SELF_SIGNUP ?? "request").toLowerCase() !== "off";
}
