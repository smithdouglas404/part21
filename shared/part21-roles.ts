// Who may do what in a Part 21 case. This is the permission matrix from the Part 21 RBAC design:
// Shop Floor, Engineering, QA Lead, Responsible Officer / Director, Tenant Admin.
// Rules that hold for every role:
//  - Determinations follow the person's work role. Being an application administrator grants
//    no technical or safety determination (no administrator bypass).
//  - No one deletes or silently overwrites a locked record; every change is a new revision.
//  - A "not a substantial safety hazard" closure needs two different people (separation of duties):
//    Engineering proposes and QA co-approves, or the Responsible Officer approves.
//  - Agents act with the signed-in person's permissions and can never sign off.

export type Part21Role = "shop_floor" | "engineering" | "qa_lead" | "responsible_officer" | "tenant_admin";

export type Part21Action =
  | "observation.submit"
  | "discovery.draft"
  | "discovery.record"
  | "applicability.record"
  | "evaluation.edit"
  | "evaluation.comment"
  | "closure.propose"
  | "closure.coapprove"
  | "closure.approve"
  | "reportable.recommend"
  | "reportable.route"
  | "reportable.sign"
  | "notice.draft"
  | "notice.prepare"
  | "notice.signoff"
  | "records.record"
  | "export.package"
  | "admin.manage"
  | "ai.verify"
  | "discovery.check";

/** The application's role ids for each Part 21 role. QA Lead is the existing quality role. */
export const ROLE_IDS: Record<Part21Role, string[]> = {
  shop_floor: ["shop_floor"],
  engineering: ["engineering"],
  qa_lead: ["quality", "qa_lead"],
  responsible_officer: ["responsible_officer"],
  tenant_admin: ["tenant_admin", "administrator"],
};

export const ROLE_LABELS: Record<Part21Role, string> = {
  shop_floor: "Shop floor / field user",
  engineering: "Design / systems engineer",
  qa_lead: "Quality assurance lead",
  responsible_officer: "Responsible officer / director",
  tenant_admin: "Tenant / compliance admin",
};

export const MATRIX: Record<Part21Action, Part21Role[]> = {
  "observation.submit": ["shop_floor", "engineering", "qa_lead", "responsible_officer", "tenant_admin"],
  "discovery.draft": ["shop_floor", "engineering", "qa_lead", "responsible_officer"],
  "discovery.record": ["engineering", "qa_lead", "responsible_officer"],
  "applicability.record": ["engineering", "qa_lead", "responsible_officer"],
  "evaluation.edit": ["engineering"],
  "evaluation.comment": ["qa_lead", "responsible_officer"],
  "closure.propose": ["engineering"],
  "closure.coapprove": ["qa_lead"],
  "closure.approve": ["responsible_officer"],
  "reportable.recommend": ["engineering"],
  "reportable.route": ["qa_lead"],
  "reportable.sign": ["responsible_officer"],
  "notice.draft": ["engineering"],
  "notice.prepare": ["qa_lead"],
  "notice.signoff": ["responsible_officer"],
  "records.record": ["qa_lead", "responsible_officer"],
  "export.package": ["engineering", "qa_lead", "responsible_officer", "tenant_admin"],
  "admin.manage": ["tenant_admin"],
  // Verifying an AI answer is a technical judgment, so it sits with the people who make them.
  "ai.verify": ["engineering", "qa_lead", "responsible_officer"],
  "discovery.check": ["qa_lead"],
};

export const ACTION_LABELS: Record<Part21Action, string> = {
  "observation.submit": "submit a raw observation",
  "discovery.draft": "draft a possible deviation",
  "discovery.record": "record the discovery date",
  "applicability.record": "record whether Part 21 applies",
  "evaluation.edit": "write the engineering evaluation",
  "evaluation.comment": "comment on the evaluation",
  "closure.propose": "propose a 'not a substantial safety hazard' closure",
  "closure.coapprove": "co-approve a 'not a substantial safety hazard' closure",
  "closure.approve": "approve or override a closure",
  "reportable.recommend": "recommend that a defect is reportable",
  "reportable.route": "verify and route a reportable defect",
  "reportable.sign": "sign a reportable determination",
  "notice.draft": "draft notification text",
  "notice.prepare": "prepare and verify a notification",
  "notice.signoff": "give final sign-off on an NRC or customer notification",
  "records.record": "record retention and retrieval",
  "export.package": "export the audit package",
  "admin.manage": "manage users, roles and settings",
  "ai.verify": "verify, correct or reject an AI answer",
  "discovery.check": "check a discovery date that engineering recorded",
};

export function part21RolesOf(roleIds: readonly string[] | undefined): Part21Role[] {
  const ids = new Set(roleIds ?? []);
  return (Object.keys(ROLE_IDS) as Part21Role[]).filter(role => ROLE_IDS[role].some(id => ids.has(id)));
}

export function can(roleIds: readonly string[] | undefined, action: Part21Action): boolean {
  const roles = part21RolesOf(roleIds);
  return MATRIX[action].some(role => roles.includes(role));
}

export function whoCan(action: Part21Action): string {
  return MATRIX[action].map(role => ROLE_LABELS[role]).join(" or ");
}

export function denial(action: Part21Action) {
  return `Your role can't ${ACTION_LABELS[action]}. That needs: ${whoCan(action)}.`;
}

export type Signoff = { action: "propose" | "coapprove" | "approve" | "recommend_reportable" | "route_reportable" | "sign_reportable"; by: string; actor: string; role: Part21Role; at: string; note: string; evaluationRevision: number };

/** Whether a 'not a substantial safety hazard' closure has the sign-offs it needs. */
export function closureSignoffState(signoffs: Signoff[], evaluationRevision: number) {
  const current = signoffs.filter(s => s.evaluationRevision === evaluationRevision);
  const proposal = current.find(s => s.action === "propose");
  const coapproval = current.find(s => s.action === "coapprove" && (!proposal || s.by !== proposal.by));
  const officer = current.find(s => s.action === "approve");
  const selfCoapproval = proposal ? current.some(s => s.action === "coapprove" && s.by === proposal.by) : false;
  const ready = Boolean(officer) || Boolean(proposal && coapproval);
  return {
    ready,
    proposal: proposal ?? null,
    coapproval: coapproval ?? null,
    officer: officer ?? null,
    selfCoapproval,
    missing: ready ? [] : [
      ...(!officer && !proposal ? ["An engineer's proposal (or the Responsible Officer's approval)"] : []),
      ...(!officer && proposal && !coapproval ? ["QA co-approval by a different person than the engineer who proposed it (or the Responsible Officer's approval)"] : []),
    ],
  };
}


/** A tenant admin with no technical Part 21 role sees metadata and configuration only. */
export function metadataOnly(roleIds: readonly string[] | undefined, isAdmin?: boolean) {
  if (isAdmin) return false;
  const roles = part21RolesOf(roleIds);
  return roles.includes("tenant_admin") && !roles.some(r => r === "engineering" || r === "qa_lead" || r === "responsible_officer");
}
/** Shop floor users (and nobody else) see only their own drafts and uploads. */
export function ownItemsOnly(roleIds: readonly string[] | undefined, isAdmin?: boolean) {
  if (isAdmin) return false;
  const roles = part21RolesOf(roleIds);
  return roles.includes("shop_floor") && !roles.some(r => r === "engineering" || r === "qa_lead" || r === "responsible_officer" || r === "tenant_admin");
}
