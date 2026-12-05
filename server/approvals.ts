// The approvals window: pending governed drafts (skills, the business calendar and other controlled
// configuration), the signed-in reviewer's qualification, and approve-and-activate in one step.
// Every rule of the governance service still applies: a named, non-synthetic person with current
// qualification evidence, retained acceptance evidence, and no approving of one's own draft.
import crypto from "node:crypto";
import { AssuranceAccessError, issueAccessGrant, type AssurancePrincipal } from "./access-control";
import { getGovernanceRepository, getConfigurationDiff, reviewConfigurationVersion, activateConfigurationVersion } from "./config-governance";
import { getPersonRecord, listAudits, listDomainRecords, upsertDomainRecord } from "./domain-store";
import { registerEvidence } from "./evidence";
import { getExecutableSkillRoutes } from "./agentkit";
import { validatePhaseGuidePayload, validateSkillContractPayload } from "./skill-contract";

/** The same payload checks activation runs, so a draft that would be refused is shown before anyone approves it. */
function precheck(kind: string, configId: string, payload: unknown): string | null {
  try {
    if (!payload || typeof payload !== "object") return "The payload isn't a JSON object.";
    if (kind === "skill") {
      if (configId === "audit-phases") validatePhaseGuidePayload(payload as any);
      else validateSkillContractPayload(payload as any, getExecutableSkillRoutes());
    }
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

const REVIEW_ROLES = ["quality", "responsible_officer", "independent_reviewer", "manager"];

function requireAdminOrReviewer(principal: AssurancePrincipal) {
  if (!principal.isAdmin && !REVIEW_ROLES.some(r => principal.roleIds.includes(r))) throw new AssuranceAccessError("Approvals are for qualified reviewers and administrators.", 403);
}

async function reviewerStatus(principal: AssurancePrincipal) {
  const grants = (await listDomainRecords<any>("access_grant")).filter(g => g.active && g.principalId === principal.id && g.personId && g.qualificationEvidenceId);
  const current = grants.filter(g => g.qualifiedUntil && Date.parse(g.qualifiedUntil) > Date.now());
  const personId = current[0]?.personId ?? null;
  const person = personId ? await getPersonRecord<any>(personId) : null;
  const blockers: string[] = [];
  if (!REVIEW_ROLES.some(r => principal.roleIds.includes(r))) blockers.push(`Your approved work role must be one of: quality assurance lead, Responsible Officer, independent reviewer or manager.`);
  if (principal.access !== "make_changes") blockers.push("You have look-only access.");
  if (!current.length) blockers.push("No current reviewer qualification is on record for you. Add your qualification record below.");
  if (person?.synthetic) blockers.push("Your directory entry is a demonstration persona; a real person is required.");
  return {
    name: principal.actor,
    roles: principal.roleIds,
    personId,
    qualified: Boolean(current.length && person && !person.synthetic),
    qualifiedUntil: current[0]?.qualifiedUntil ?? null,
    qualificationEvidenceId: current[0]?.qualificationEvidenceId ?? null,
    blockers,
  };
}

export async function approvalsOverview(principal: AssurancePrincipal) {
  requireAdminOrReviewer(principal);
  const versions = await getGovernanceRepository().listVersions();
  const drafts = versions.filter(v => v.status === "draft");
  const pending = [];
  for (const d of drafts) {
    const active = versions.find(v => v.kind === d.kind && v.configId === d.configId && v.status === "active") ?? null;
    let changes: unknown[] = [];
    if (active) {
      try {
        changes = (await getConfigurationDiff(principal as any, { kind: d.kind, configId: d.configId, beforeVersion: active.version, afterVersion: d.version })).changes as unknown[];
      } catch { changes = []; }
    }
    const payload: any = d.payload ?? {};
    pending.push({
      kind: d.kind,
      configId: d.configId,
      version: d.version,
      title: payload.name ?? payload.title ?? d.configId,
      sourceSha256: d.sourceSha256,
      createdBy: d.createdBy ?? null,
      createdAt: d.createdAt ?? null,
      activeVersion: active?.version ?? null,
      changes: (changes as any[]).slice(0, 40),
      youWroteIt: d.createdBy === principal.id,
      problem: precheck(d.kind, d.configId, d.payload),
      inRelease: d.createdBy === "system:skill-release",
    });
  }
  const audits = (await listAudits() as any[]).map(a => ({ id: String(a.id), title: String(a.title ?? a.id), demo: a.demo === true }));
  return { ok: true, you: await reviewerStatus(principal), pending, audits };
}

/** Files a document as governance evidence on an audit and returns its evidence ID. */
async function fileEvidence(principal: AssurancePrincipal, input: { auditId: unknown; name: unknown; mimeType: unknown; base64: unknown; tags: string[] }) {
  const auditId = String(input.auditId ?? "").trim();
  if (!auditId) throw new AssuranceAccessError("Choose the audit that keeps this record.", 400);
  const name = String(input.name ?? "").trim();
  if (!name || !input.base64) throw new AssuranceAccessError("Attach the document.", 400);
  const result: any = await registerEvidence({ auditId, actor: principal.id, scope: "audit-governance", name, mimeType: String(input.mimeType ?? "application/octet-stream"), contentBase64: String(input.base64), tags: input.tags } as any, principal as any);
  if (result?.ok === false) throw new AssuranceAccessError(result.error ?? "The document couldn't be stored.", 400);
  const id = result?.evidence?.id ?? result?.record?.id ?? result?.id;
  if (!id) throw new AssuranceAccessError("The evidence register didn't return an ID.", 500);
  return String(id);
}

/** Records the signed-in person's reviewer qualification: their document, their directory entry and a qualification grant. */
export async function recordQualification(principal: AssurancePrincipal, input: { auditId: unknown; name: unknown; mimeType: unknown; base64: unknown; qualifiedUntil: unknown; basis: unknown }) {
  requireAdminOrReviewer(principal);
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("A signed-in person records their own qualification.", 403);
  const until = String(input.qualifiedUntil ?? "");
  if (!Number.isFinite(Date.parse(until)) || Date.parse(until) <= Date.now()) throw new AssuranceAccessError("Give a future qualification expiry date.", 400);
  const basis = String(input.basis ?? "").trim();
  if (basis.length < 10) throw new AssuranceAccessError("Say what the document shows (training, certification or appointment).", 400);
  const evidenceId = await fileEvidence(principal, { ...input, tags: ["reviewer-qualification"] });
  const personId = `P-${crypto.createHash("sha256").update(principal.id).digest("hex").slice(0, 10).toUpperCase()}`;
  if (!(await getPersonRecord(personId))) {
    await upsertDomainRecord({ recordType: "person", recordId: personId, payload: { id: personId, name: principal.actor, active: true, synthetic: false, principalId: principal.id, qualificationBasis: basis, registeredBy: principal.id, registeredAt: new Date().toISOString() } });
  }
  const role = REVIEW_ROLES.find(r => principal.roleIds.includes(r)) ?? "quality";
  const grantor = { ...principal, isAdmin: true } as AssurancePrincipal;
  if (!principal.isAdmin) throw new AssuranceAccessError("An administrator records reviewer qualifications.", 403);
  const { grant } = await issueAccessGrant({ principalId: principal.id, auditId: String(input.auditId), roleIds: [role], access: "make_changes", personId, qualificationEvidenceId: evidenceId, qualifiedUntil: new Date(until).toISOString() } as any, grantor);
  return { ok: true, evidenceId, personId, grantId: grant.id, note: "Recorded by an administrator for themselves; the qualification document is retained as evidence." };
}

export async function fileAcceptanceEvidence(principal: AssurancePrincipal, input: { auditId: unknown; name: unknown; mimeType: unknown; base64: unknown }) {
  requireAdminOrReviewer(principal);
  return { ok: true, evidenceId: await fileEvidence(principal, { ...input, tags: ["configuration-acceptance-evidence"] }) };
}

/** Approve (review + activate) or reject each selected draft. */
export async function decideDrafts(principal: AssurancePrincipal, input: { items: unknown; decision: unknown; rationale: unknown; acceptanceEvidenceIds: unknown }) {
  requireAdminOrReviewer(principal);
  if (principal.id.startsWith("connector:")) throw new AssuranceAccessError("A signed-in person approves configuration.", 403);
  const items = Array.isArray(input.items) ? (input.items as any[]) : [];
  if (!items.length) throw new AssuranceAccessError("Select at least one draft.", 400);
  const decision = input.decision === "reject" ? "rejected" : input.decision === "approve" ? "approved" : null;
  if (!decision) throw new AssuranceAccessError("Choose approve or reject.", 400);
  const rationale = String(input.rationale ?? "").trim();
  if (rationale.length < 20) throw new AssuranceAccessError("Write your review rationale (at least 20 characters).", 400);
  const evidence = Array.isArray(input.acceptanceEvidenceIds) ? (input.acceptanceEvidenceIds as unknown[]).map(String).filter(Boolean) : [];
  if (!evidence.length) throw new AssuranceAccessError("Attach or choose the acceptance evidence you reviewed.", 400);
  const versions = await getGovernanceRepository().listVersions();
  const results = [];
  for (const item of items) {
    const kind = String(item.kind), configId = String(item.configId), version = String(item.version);
    try {
      const review = await reviewConfigurationVersion(principal as any, { kind: kind as any, configId, version, expectedSha256: String(item.expectedSha256), action: "activate", disposition: decision, rationale, acceptanceEvidenceIds: evidence });
      let activated = false;
      if (decision === "approved") {
        const active = versions.find(v => v.kind === kind && v.configId === configId && v.status === "active");
        await activateConfigurationVersion(principal as any, { kind: kind as any, configId, version, approvalId: review.id, expectedSha256: String(item.expectedSha256), expectedActiveVersion: active?.version ?? null });
        activated = true;
      }
      results.push({ kind, configId, version, ok: true, reviewId: review.id, activated });
    } catch (error) {
      results.push({ kind, configId, version, ok: false, error: (error as Error).message });
    }
  }
  if (results.some(r => r.ok && (r as any).activated && r.kind === "skill")) {
    const { resyncNasikoAgentCard } = await import("./_core/nasiko");
    await resyncNasikoAgentCard(`${results.filter(r => r.ok && r.kind === "skill").length} skill(s) approved by ${principal.actor}`).catch(error => console.warn("[Nasiko] card resync after approvals failed", (error as Error).message));
  }
  return { ok: true, allSucceeded: results.every(r => r.ok), results };
}
