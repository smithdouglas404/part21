// The organization's Part 21 program facts for one audit: its Part 21 role and current procedure
// revision (rule R-ORG-01), and the 21.6 postings walk-down (rule R-POST-01). Each change is a new
// revision with who and when; nothing is overwritten.
import crypto from "node:crypto";
import { assertAuditPermission, AssuranceAccessError, type AssurancePrincipal } from "./access-control";
import { getDomainRecordEnvelopeScoped, getDomainRecordScoped, writeDomainRecordWithEvent } from "./domain-store";
import { part21RolesOf } from "../shared/part21-roles";

export const ORGANIZATION_ROLES = ["licensee", "basic_component_supplier", "commercial_grade_dedicator", "other"] as const;
type Posting = { id: string; location: string; checkedAt: string; photoDocumentId: string; regulations: boolean; section206: boolean; procedures: boolean; procedureRevisionPosted: string; by: string; actor: string; recordedAt: string };
type ProgramRecord = { auditId: string; organizationRole?: string; part21Procedure?: string; updatedBy?: string; updatedAt?: string; postings: Posting[] };
const recordId = (auditId: string) => `${auditId}-part21-program`;
const text = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);

function requireProgramEditor(principal: AssurancePrincipal) {
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("A signed-in person records program facts; agents and integrations can't.", 403);
  const roles = part21RolesOf(principal.roleIds);
  if (!principal.isAdmin && !roles.some(r => r === "qa_lead" || r === "responsible_officer" || r === "tenant_admin")) throw new AssuranceAccessError("The QA lead, the Responsible Officer or the tenant administrator records the Part 21 program facts.", 403);
}

/** Program facts with the rule findings a reviewer and the export need. */
export async function getProgram(auditId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const [envelope, audit] = await Promise.all([
    getDomainRecordEnvelopeScoped<ProgramRecord>("part21_program", recordId(auditId), auditId),
    getDomainRecordScoped<any>("audit", auditId, auditId).catch(() => null),
  ]);
  const p: ProgramRecord = envelope?.payload ?? { auditId, postings: [] };
  const organizationRole = p.organizationRole ?? audit?.organizationRole;
  const part21Procedure = p.part21Procedure ?? audit?.part21Procedure;
  return { auditId, revision: envelope?.revision ?? 0, organizationRole: organizationRole ?? null, part21Procedure: part21Procedure ?? null, updatedBy: p.updatedBy ?? null, updatedAt: p.updatedAt ?? null, postings: p.postings, findings: programFindings({ organizationRole, part21Procedure, postings: p.postings }) };
}

export function programFindings(p: { organizationRole?: string | null; part21Procedure?: string | null; postings: Posting[] }) {
  const out: { rule: string; citation: string; severity: "flag"; message: string }[] = [];
  if (!p.organizationRole) out.push({ rule: "R-ORG-01", citation: "10 CFR 21.3", severity: "flag", message: "The organization's Part 21 role (licensee, basic component supplier, dedicating entity) isn't recorded." });
  if (!p.part21Procedure) out.push({ rule: "R-ORG-01", citation: "10 CFR 21.6(a)(1)", severity: "flag", message: "The current Part 21 procedure revision isn't recorded, so posted copies can't be checked against it." });
  if (!p.postings.length) out.push({ rule: "R-POST-01", citation: "10 CFR 21.6(a)", severity: "flag", message: "No posting location has been checked." });
  for (const x of p.postings) {
    const missing = [!x.regulations && "the Part 21 regulations", !x.section206 && "Section 206 of the Energy Reorganization Act", !x.procedures && "the Part 21 procedures"].filter(Boolean);
    if (missing.length) out.push({ rule: "R-POST-01", citation: "10 CFR 21.6(a)", severity: "flag", message: `${x.location}: not posted — ${missing.join(", ")}.` });
    if (p.part21Procedure && x.procedures && x.procedureRevisionPosted.trim().toLowerCase() !== p.part21Procedure.trim().toLowerCase()) out.push({ rule: "R-POST-01", citation: "10 CFR 21.6(a)(1)", severity: "flag", message: `${x.location}: the posted procedure is ${x.procedureRevisionPosted || "unknown revision"}, but the current revision is ${p.part21Procedure}.` });
  }
  return out;
}

async function save(auditId: string, next: ProgramRecord, expected: number, principal: AssurancePrincipal, type: string, payload: Record<string, unknown>) {
  await writeDomainRecordWithEvent(
    { recordType: "part21_program", recordId: recordId(auditId), auditId, payload: next as unknown as Record<string, unknown> },
    { expectedRevision: expected, actor: principal.id },
    { id: `EVT-${crypto.randomUUID()}`, type, actor: principal.actor, auditId, entityId: recordId(auditId), payload }
  );
}

export async function updateProgramProfile(input: { auditId: string; organizationRole?: unknown; part21Procedure?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  requireProgramEditor(principal);
  const envelope = await getDomainRecordEnvelopeScoped<ProgramRecord>("part21_program", recordId(input.auditId), input.auditId);
  const cur: ProgramRecord = envelope?.payload ?? { auditId: input.auditId, postings: [] };
  const role = input.organizationRole === undefined ? cur.organizationRole : String(input.organizationRole);
  if (role && !(ORGANIZATION_ROLES as readonly string[]).includes(role)) throw new AssuranceAccessError(`Organization role must be one of: ${ORGANIZATION_ROLES.join(", ")}.`, 400);
  const procedure = input.part21Procedure === undefined ? cur.part21Procedure : text(input.part21Procedure, 120);
  const next = { ...cur, organizationRole: role || undefined, part21Procedure: procedure || undefined, updatedBy: principal.actor, updatedAt: new Date().toISOString() };
  await save(input.auditId, next, envelope?.revision ?? 0, principal, "part21.program_profile_recorded", { organizationRole: next.organizationRole, part21Procedure: next.part21Procedure, rule: "R-ORG-01" });
  return getProgram(input.auditId, principal);
}

export async function recordPosting(input: { auditId: string; location: unknown; checkedAt: unknown; photoDocumentId: unknown; regulations: unknown; section206: unknown; procedures: unknown; procedureRevisionPosted?: unknown }, principal: AssurancePrincipal) {
  assertAuditPermission(principal, input.auditId, true);
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("A signed-in person records the posting walk-down.", 403);
  const location = text(input.location, 200);
  if (location.length < 3) throw new AssuranceAccessError("Name the location (building, shop, board).", 400);
  const t = Date.parse(String(input.checkedAt ?? ""));
  if (!Number.isFinite(t) || t > Date.now() + 5 * 60000) throw new AssuranceAccessError("Give the date the posting was checked; it can't be in the future.", 400);
  const photo = text(input.photoDocumentId, 120);
  if (!photo || !(await getDomainRecordEnvelopeScoped("document", photo, input.auditId).catch(() => null))) throw new AssuranceAccessError("Attach the walk-down photo (upload it under Documents first). A posting check needs objective evidence. Rule R-POST-01.", 400);
  const envelope = await getDomainRecordEnvelopeScoped<ProgramRecord>("part21_program", recordId(input.auditId), input.auditId);
  const cur: ProgramRecord = envelope?.payload ?? { auditId: input.auditId, postings: [] };
  const posting: Posting = { id: `PST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, location, checkedAt: new Date(t).toISOString(), photoDocumentId: photo, regulations: input.regulations === true, section206: input.section206 === true, procedures: input.procedures === true, procedureRevisionPosted: text(input.procedureRevisionPosted, 120), by: principal.id, actor: principal.actor, recordedAt: new Date().toISOString() };
  await save(input.auditId, { ...cur, postings: [...cur.postings, posting] }, envelope?.revision ?? 0, principal, "part21.posting_checked", { postingId: posting.id, location, rule: "R-POST-01" });
  return getProgram(input.auditId, principal);
}
