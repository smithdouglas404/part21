// Rule-based completeness checks for a Part 21 evaluation. No AI: the same record always gets
// the same result. It flags what a qualified reviewer will need; it never decides reportability.

export type EvaluationDraft = {
  basicComponent?: "yes" | "no" | "unknown";
  basicComponentBasis?: string;
  part21OnPurchaseOrder?: "yes" | "no" | "unknown";
  purchaseOrderRefs?: string;
  safetyFunction?: string;
  asFound?: string;
  verification?: string;
  extentOfCondition?: string;
  basis?: string;
  outcome?: "reportable" | "not_reportable" | "incomplete";
  completedAt?: string;
  evidenceIds?: string[];
};

export type CompletenessIssue = { id: string; severity: "block" | "flag"; message: string; ask: string; citation: string };

const HEDGES = /\b(probably|likely fine|should be (fine|ok|okay)|seems?|i think|we think|no issue|not an issue|minor|slightly|negligible|insignificant|fine)\b/i;
const NUMBER = /\d/;
const DAY = 86400000;

export function evaluationCompleteness(input: {
  discoveryAt?: string | null;
  interimIssuedAt?: string | null;
  draft: EvaluationDraft;
  closureReady?: boolean;
  closureMissing?: string[];
  lateAcknowledged?: boolean;
  /** Engineering recorded the discovery and QA hasn't checked it yet (RBAC matrix: "Yes, with QA check"). */
  discoveryCheckPending?: boolean;
}): { ready: boolean; issues: CompletenessIssue[]; daysToEvaluate: number | null; late: boolean } {
  const d = input.draft ?? {};
  const issues: CompletenessIssue[] = [];
  const add = (issue: CompletenessIssue) => issues.push(issue);

  if (!input.discoveryAt) add({ id: "discovery", severity: "block", message: "No discovery date is recorded.", ask: "When was the documentation first identifying this deviation completed? A raw note or photo is not a discovery date.", citation: "10 CFR 21.3 (Discovery)" });

  if (input.discoveryAt && input.discoveryCheckPending) add({ id: "discovery-check", severity: "block", message: "QA hasn't checked the discovery date that engineering recorded.", ask: "A QA lead confirms the discovery date and basis before the case can close.", citation: "10 CFR 21.21(a); QA program" });

  if (d.basicComponent !== "yes" && d.basicComponent !== "no") add({ id: "scope", severity: "block", message: "It isn't recorded whether the item is a basic component with a safety function.", ask: "Is the item a basic component, and what safety function does it perform? Part 21 scope turns on this, not on how small the deviation looks.", citation: "10 CFR 21.3 (Basic component)" });
  else if (!d.basicComponentBasis || d.basicComponentBasis.trim().length < 20) add({ id: "scope-basis", severity: "block", message: "The basic-component answer has no stated basis.", ask: "What document shows the item's safety classification (Q-list, purchase order quality level, design basis)?", citation: "10 CFR 21.3 (Basic component)" });

  if (d.part21OnPurchaseOrder !== "yes" && d.part21OnPurchaseOrder !== "no") add({ id: "flowdown", severity: "flag", message: "It isn't recorded whether the purchase order invokes Part 21.", ask: "Does the customer's purchase order state that 10 CFR Part 21 applies? List the PO numbers.", citation: "10 CFR 21.31" });

  if (!d.safetyFunction || d.safetyFunction.trim().length < 80) add({ id: "safety-function", severity: "block", message: "The safety-function analysis is missing or too thin.", ask: "What safety function could be affected, and what happens to it under design-basis conditions if the deviation were left uncorrected?", citation: "10 CFR 21.3 (Substantial safety hazard)" });

  if (!d.asFound || !NUMBER.test(d.asFound)) add({ id: "as-found", severity: "block", message: "No measured as-found data is recorded.", ask: "What was actually measured (for example, the as-found calibration error against its tolerance)?", citation: "10 CFR 21.21(a)(1)" });

  if (!d.verification || d.verification.trim().length < 40) add({ id: "verification", severity: "block", message: "No verification of the affected items is described.", ask: "Were the affected items re-tested or quarantined, against what reference, with what result?", citation: "10 CFR 21.21(a)(1)" });

  if (!d.extentOfCondition || d.extentOfCondition.trim().length < 20) add({ id: "extent", severity: "block", message: "The affected population isn't defined.", ask: "Which lots, serial numbers and shipments are affected, and which customers or plants received them?", citation: "10 CFR 21.21(d)(4)(vi); 21.51(a)(3)" });

  if (!d.evidenceIds?.length) add({ id: "evidence", severity: "block", message: "No objective evidence is linked.", ask: "Link the test reports, calibration records or analyses that support the conclusion.", citation: "10 CFR 21.51(a)(1)" });

  const basis = (d.basis ?? "").trim();
  if (!basis) add({ id: "basis", severity: "block", message: "There is no written rationale.", ask: "State why the deviation could or could not create a substantial safety hazard, pointing to the evidence.", citation: "10 CFR 21.3 (Evaluation)" });
  else if (basis.length < 150 || (HEDGES.test(basis) && !NUMBER.test(basis))) add({ id: "weak-basis", severity: "block", message: "The rationale reads as an opinion rather than a demonstrated conclusion.", ask: "Replace hedges such as 'probably fine' with the measured values, the re-test results and the safety-function margin that show it.", citation: "10 CFR 21.3 (Evaluation)" });

  let daysToEvaluate: number | null = null;
  let late = false;
  if (input.discoveryAt) {
    const start = Date.parse(input.discoveryAt.slice(0, 10));
    const end = d.completedAt ? Date.parse(d.completedAt.slice(0, 10)) : Date.now();
    daysToEvaluate = Math.round((end - start) / DAY);
    const interimOnTime = input.interimIssuedAt ? Date.parse(input.interimIssuedAt.slice(0, 10)) - start <= 60 * DAY : false;
    if (d.outcome && d.outcome !== "incomplete" && !d.completedAt) add({ id: "completed-at", severity: "block", message: "There's no evaluation completion date.", ask: "When was the evaluation completed? The 60-day limit is measured to this date.", citation: "10 CFR 21.21(a)(1)" });
    if (!d.completedAt && daysToEvaluate <= 60) {
      const due = new Date(start + 60 * DAY).toISOString().slice(0, 10);
      add({ id: "clock", severity: "flag", message: `The 60-day evaluation clock is running: ${60 - daysToEvaluate} days left (due ${due}).`, ask: input.interimIssuedAt ? "An interim report is on file." : "If the evaluation can't finish by then, an interim report is due within the 60 days.", citation: "10 CFR 21.21(a)(1)–(2)" });
    }
    if (daysToEvaluate > 60 && !interimOnTime) {
      late = true;
      add({ id: "sixty-days", severity: input.lateAcknowledged ? "flag" : "block", message: `${d.completedAt ? "The evaluation took" : "The evaluation has been open"} ${daysToEvaluate} days with no interim report within 60 days.`, ask: input.lateAcknowledged ? "Recorded as a late evaluation with corrective action." : "This breach stands even if the outcome is not reportable. Record it, with the corrective action, before closing.", citation: "10 CFR 21.21(a)(1)–(2)" });
    }
  }

  if (d.outcome === "not_reportable" && input.closureReady === false) add({ id: "signoffs", severity: "block", message: "The closure doesn't have the required sign-offs.", ask: (input.closureMissing ?? []).join(" ") || "An engineer proposes and QA co-approves, or the Responsible Officer approves.", citation: "Separation of duties (QA program)" });

  return { ready: !issues.some(issue => issue.severity === "block"), issues, daysToEvaluate, late };
}
