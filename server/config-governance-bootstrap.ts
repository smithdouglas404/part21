import { configureConfigurationGovernance, getGovernanceRepository } from "./config-governance";
import { getPersonRecord, getRetainedRecord, listAudits, listDomainRecords } from "./domain-store";
import { getExecutableSkillRoutes } from "./agentkit";
import { validatePhaseGuidePayload, validateSkillContractPayload } from "./skill-contract";

/**
 * Configure the controlled-configuration review service once at server startup.
 *
 * The service is intentionally strict: a reviewer must be a named, non-synthetic person with a
 * current audit access grant that references retained qualification evidence. The bootstrap makes
 * the review and activation endpoints operational; it does not qualify anyone or activate a draft.
 */
let configured = false;

export function configurePart21ConfigurationGovernance() {
  if (configured) return;
  const reviewRoles = ["quality", "responsible_officer", "independent_reviewer", "manager"];
  const activationRoles = ["responsible_officer", "quality", "manager"];
  configureConfigurationGovernance({
    repository: getGovernanceRepository(),
    reviewRoles,
    activationRoles,
    pinRoles: ["quality", "responsible_officer", "manager"],
    async authorize(principal, action) {
      if (!principal?.id) throw new Error("Authenticated configuration reviewer required.");
      if (action === "read") return;
      if (principal.access !== "make_changes") throw new Error("Write access is required for configuration governance.");
      if (!principal.isAdmin && !reviewRoles.some(role => principal.roleIds.includes(role))) {
        throw new Error(`Configuration ${action} requires one of: ${reviewRoles.join(", ")}.`);
      }
    },
    async verifyQualification(principal, evidenceId, at) {
      if (!principal.personId) throw new Error("A named person is required for configuration review; the signed-in identity is not bound to a directory person.");
      const person = await getPersonRecord<Record<string, unknown>>(principal.personId);
      if (!person || person.active === false) throw new Error("The configuration reviewer is not active in the controlled directory.");
      if (person.synthetic) throw new Error("A synthetic directory person cannot establish a qualified configuration reviewer. Register the actual person and retained qualification evidence.");
      const evidence = await getRetainedRecord("evidence", evidenceId) ?? await getRetainedRecord("attachment", evidenceId);
      if (!evidence) throw new Error("Qualification evidence does not exist in the retained evidence or attachment register.");
      const grants = await listDomainRecords<any>("access_grant");
      const current = grants.some(grant =>
        grant.active &&
        grant.principalId === principal.id &&
        grant.personId === principal.personId &&
        grant.qualificationEvidenceId === evidenceId &&
        grant.qualifiedUntil &&
        Date.parse(grant.qualifiedUntil) > Date.parse(at));
      if (!current) throw new Error("No current access grant binds this reviewer, this person and this qualification evidence.");
    },
    async verifyApprovalRecord(review, at) {
      const grants = await listDomainRecords<any>("access_grant");
      const grant = grants.find(item =>
        item.active &&
        item.principalId === review.reviewerId &&
        item.personId &&
        item.qualificationEvidenceId === review.qualificationEvidenceId &&
        item.qualifiedUntil &&
        Date.parse(item.qualifiedUntil) > Date.parse(at));
      if (!grant) throw new Error("The persisted approval's reviewer qualification is no longer current.");
      const person = await getPersonRecord<Record<string, unknown>>(grant.personId);
      if (!person || person.active === false || person.synthetic) throw new Error("The persisted approval's reviewer is not an active, non-synthetic person.");
      const evidence = await getRetainedRecord("evidence", review.qualificationEvidenceId) ?? await getRetainedRecord("attachment", review.qualificationEvidenceId);
      if (!evidence) throw new Error("The persisted approval's qualification evidence is no longer retained.");
    },
    async requireAudit(auditId) {
      const audits = await listAudits();
      if (!audits.some((audit: any) => String(audit.id) === auditId)) throw new Error(`Audit ${auditId} does not exist.`);
    },
    async validatePayload(version, acceptanceEvidenceIds) {
      if (!version.payload || typeof version.payload !== "object") throw new Error("Controlled configuration payload must be a JSON object.");
      if (version.kind === "skill") {
        if (version.configId === "audit-phases") validatePhaseGuidePayload(version.payload);
        else validateSkillContractPayload(version.payload, getExecutableSkillRoutes());
      }
      if (!acceptanceEvidenceIds.length) throw new Error("At least one retained acceptance-evidence record is required.");
      for (const id of acceptanceEvidenceIds) {
        const evidence = await getRetainedRecord("evidence", id) ?? await getRetainedRecord("attachment", id);
        if (!evidence) throw new Error(`Acceptance evidence ${id} is not retained in the evidence or attachment register.`);
      }
    },
  });
  configured = true;
}

export function configurationGovernanceConfigured() {
  return configured;
}
