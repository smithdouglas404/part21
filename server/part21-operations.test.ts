import { describe, expect, it } from "vitest";
import { assertNotificationApprover, assertReviewerAuthorization, isOperationRecordType, OPERATION_RECORD_TYPES, OPERATION_TRANSITIONS, requireOperationRecordType } from "./part21-operations";
import { normalizeCitation } from "./part21-citation-normalize";

describe("Part 21 operation records", () => {
  it("includes the six required record types plus the cross-cutting stage records", () => {
    for (const type of ["audit_program", "checklist", "evaluation", "notification", "procurement_review", "cgd_package", "independent_review", "stage_instance", "stage_gate", "inspection_readiness", "design_change"]) {
      expect(OPERATION_RECORD_TYPES).toContain(type);
      expect(isOperationRecordType(type)).toBe(true);
    }
    expect(isOperationRecordType("finding")).toBe(false);
    expect(() => requireOperationRecordType("not-a-record")).toThrow("Unknown Part 21 operation record type");
  });

  it("does not let an approved evaluation or a submitted notification be reopened by a normal transition", () => {
    expect(OPERATION_TRANSITIONS.evaluation.approved).toEqual([]);
    expect(OPERATION_TRANSITIONS.notification.submitted).toEqual([]);
    expect(OPERATION_TRANSITIONS.stage_instance.complete).toEqual([]);
  });

  it("requires a responsible-officer review before a notification can be submitted", () => {
    expect(OPERATION_TRANSITIONS.notification.draft).toContain("element_review");
    expect(OPERATION_TRANSITIONS.notification.element_review).toContain("responsible_officer_review");
    expect(OPERATION_TRANSITIONS.notification.responsible_officer_review).toContain("approved");
    expect(OPERATION_TRANSITIONS.notification.approved).toContain("submitted");
    expect(OPERATION_TRANSITIONS.notification.draft).not.toContain("submitted");
  });

  it("keeps stage gating terminal after a gate decision and allows a returned stage to resume", () => {
    expect(OPERATION_TRANSITIONS.stage_gate.pending.sort()).toEqual(["approve", "reject"]);
    expect(OPERATION_TRANSITIONS.stage_gate.approve).toEqual([]);
    expect(OPERATION_TRANSITIONS.stage_instance.gate_pending).toContain("returned");
    expect(OPERATION_TRANSITIONS.stage_instance.returned).toContain("in_progress");
  });

  it("requires the assigned reviewer to hold the requested reviewer role", () => {
    expect(() => assertReviewerAuthorization({ reviewerRole: "independent_reviewer", personRole: "independent_reviewer", reviewerPrincipalId: "P-018", principalId: "P-002" })).not.toThrow();
    expect(() => assertReviewerAuthorization({ reviewerRole: "supplier", personRole: "supplier", reviewerPrincipalId: "P-004", principalId: "P-002" })).toThrow("Reviewer role must be one of");
    expect(() => assertReviewerAuthorization({ reviewerRole: "independent_reviewer", personRole: "supplier", reviewerPrincipalId: "P-004", principalId: "P-002" })).toThrow("not the requested reviewer role");
  });

  it("enforces reviewer segregation from the principal and the subject owner", () => {
    expect(() => assertReviewerAuthorization({ reviewerRole: "quality", personRole: "quality", reviewerPrincipalId: "P-002", principalId: "P-002" })).toThrow("Segregation of duties");
    expect(() => assertReviewerAuthorization({ reviewerRole: "quality", personRole: "quality", reviewerPrincipalId: "P-007", principalId: "P-002", subjectOwnerIds: ["P-007"] })).toThrow("creator, owner or assignee");
  });

  it("rejects a notification approver who is inactive or not in an authorized role", () => {
    expect(() => assertNotificationApprover({ approvedBy: "P-019", principalId: "P-019", isAdmin: false, approver: { active: true, roleId: "responsible_officer" } })).not.toThrow();
    expect(() => assertNotificationApprover({ approvedBy: "P-004", principalId: "P-002", isAdmin: true, approver: { active: true, roleId: "supplier" } })).toThrow("not authorized to approve");
    expect(() => assertNotificationApprover({ approvedBy: "P-019", principalId: "P-019", isAdmin: false, approver: { active: false, roleId: "responsible_officer" } })).toThrow("not active");
    expect(() => assertNotificationApprover({ approvedBy: "P-019", principalId: "P-002", isAdmin: false, approver: { active: true, roleId: "responsible_officer" } })).toThrow("signed-in principal");
  });
});

describe("Part 21 citation normalization", () => {
  const provisions = [
    { id: "10-cfr:21.21", citation: "10 CFR 21.21", heading: "§ 21.21", kind: "section", text: "Notification of defects and noncompliance." },
    { id: "10-cfr:21.21(d)", citation: "10 CFR 21.21(d)", heading: "(d)", kind: "paragraph", text: "Notification." },
    { id: "10-cfr:21.21(d)(4)", citation: "10 CFR 21.21(d)(4)", heading: "(d)(4)", kind: "paragraph", text: "Contents of the notification." },
  ];

  it("resolves an exact paragraph", () => {
    expect(normalizeCitation("10 CFR 21.21(d)(4)", provisions)).toMatchObject({ status: "exact", canonical: "10 CFR 21.21(d)(4)" });
  });

  it("maps a narrower unpublished paragraph to its published ancestor instead of calling it verified", () => {
    const result = normalizeCitation("10 CFR 21.21(d)(4)(ix)", provisions);
    expect(result.status).toBe("narrower-than-provision");
    expect(result.canonical).toBe("10 CFR 21.21(d)(4)");
  });

  it("labels an external rule as external, not as a Part 21 provision", () => {
    const result = normalizeCitation("10 CFR 50.73", provisions);
    expect(result.status).toBe("external");
    expect(result.external?.label).toContain("not Part 21");
  });

  it("normalizes the short Appendix B criterion form", () => {
    const appendix = [{ id: "appendix-b:VII", citation: "10 CFR Part 50 Appendix B, Criterion VII", heading: "VII. Control of Purchased Material", kind: "criterion", text: "Procurement controls." }];
    expect(normalizeCitation("10 CFR 50 Appendix B VII", appendix)).toMatchObject({ status: "exact", canonical: "10 CFR Part 50 Appendix B, Criterion VII" });
  });

  it("does not invent a provision when no exact or ancestor provision exists", () => {
    expect(normalizeCitation("10 CFR 22.99(z)(99)", provisions).status).toBe("unresolved");
  });
});
