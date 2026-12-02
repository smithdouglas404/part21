import "dotenv/config";
import { listOperations, saveOperation, transitionOperation } from "../server/part21-operations";

/**
 * Demonstration records for the operations workspace.
 *
 * They are synthetic, labelled as synthetic, and written through the same
 * revisioned service as a user-created record. They are not fixtures, not
 * in-memory fallbacks and not regulatory conclusions.
 */
const auditId = "AUD-026";
const principal: any = {
  id: "P-002",
  actor: "Morgan Chen",
  roleIds: ["quality", "quality_approver"],
  isAdmin: true,
  qualified: true,
  access: "make_changes",
  auditIds: [auditId],
  auditWriteIds: [auditId],
  qualifiedAuditIds: [auditId],
};

const common = { dataClass: "synthetic-demonstration", synthetic: true, auditId };

async function createOnce(type: any, payload: Record<string, unknown>) {
  const existing = await listOperations(auditId, type);
  const rows = existing.records[type] ?? [];
  if (rows.length) return { type, skipped: true, existing: rows.length };
  const result = await saveOperation({ ...common, ...payload, recordType: type }, principal);
  return { type, skipped: false, id: (result.record as any).id };
}

async function main() {
  const results: any[] = [];
  const auditProgram = await createOnce("audit_program", {
    title: "Synthetic demonstration — NSS-4820 supplier audit program",
    auditee: "Asterion Precision Components",
    scope: "Part 21 applicability, procurement flowdown, commercial-grade dedication, heat-lot genealogy and supplier change control for the NSS-4820 assembly.",
    samplingPlan: "Stratified sample across three purchase orders and two heat lots; every sampled unit must resolve to a certificate of conformance and a receiving-inspection record.",
    reportTemplate: "A10 program audit report template",
    status: "active",
  });
  results.push(auditProgram);
  results.push(await createOnce("checklist", {
    title: "Synthetic demonstration — Appendix B and Part 21 checklist",
    programId: auditProgram.id ?? "AP-AUD-026",
    lines: [
      { id: "CHK-1", clause: "10 CFR 21.21(a)", question: "Is the discovery and evaluation basis recorded with a named owner?", evidence: "Discovery record and evaluation memo" },
      { id: "CHK-2", clause: "10 CFR 21.51", question: "Are records legible, identifiable and retained for the required period?", evidence: "Records index and retention schedule" },
      { id: "CHK-3", clause: "Criterion VII", question: "Are purchased items accepted against documented critical characteristics?", evidence: "Receiving inspection and CGD package" },
    ],
    status: "active",
  }));
  results.push(await createOnce("evaluation", {
    title: "Synthetic demonstration — NSS-4820 heat-lot deviation evaluation",
    caseId: "SIM-REAL-00109",
    component: "NSS-4820 / heat 7B-441",
    discoveryDate: "2026-11-18",
    determination: "reportable-defect",
    sshRationale: "The heat-lot certificate cannot be resolved to the receiving inspection record, so the material identity that supports the pressure-boundary conclusion is not demonstrated. The evaluation treats the condition as a potential substantial safety hazard until a qualified reviewer decides otherwise.",
    memo: "The supplier certificate for heat 7B-441 lists a chemistry result that does not match the receiving record retained by the site. The mismatch was identified during a genealogy walk from the NSS-4820 assembly to its purchased components. The evaluator confirmed that the certificate is authentic but could not establish which heat lot was actually installed. Because the material identity is a critical characteristic for the pressure-boundary function, the condition is escalated for a reportability decision. This memorandum records the evaluation basis; it is not the reportability decision.",
    gates: Object.fromEntries(["G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10"].map((gate, index) => [gate, { status: index < 8 ? "complete" : "open", reviewer: index < 8 ? "M. Chen" : null, note: index < 8 ? "Basis reviewed against the source record." : "Awaiting qualified review." }])),
    status: "in_progress",
  }));
  const evaluation = (await listOperations(auditId, "evaluation")).records.evaluation?.[0];
  if (evaluation) {
    const current = String(evaluation.status);
    if (current === "in_progress") await transitionOperation({ auditId, recordType: "evaluation", recordId: evaluation.id, action: "draft_determination", note: "Evaluation basis drafted from the source records." }, principal);
    if (current === "in_progress" || current === "draft_determination") await transitionOperation({ auditId, recordType: "evaluation", recordId: evaluation.id, action: "review", note: "Routed to the qualified reviewer." }, principal);
    const afterReview = (await listOperations(auditId, "evaluation")).records.evaluation?.[0];
    if (afterReview && String(afterReview.status) === "review") await transitionOperation({ auditId, recordType: "evaluation", recordId: afterReview.id, action: "approved", note: "Qualified reviewer approved the evaluation basis for the demonstration." }, principal);
  }
  const approvedEvaluation = (await listOperations(auditId, "evaluation")).records.evaluation?.[0];
  results.push(await createOnce("notification", {
    title: "Synthetic demonstration — NRC notification package for NSS-4820",
    evaluationId: approvedEvaluation?.id ?? "EVAL-AUD-026",
    elements: {
      "(d)(4)(i)": { source: "NSS-4820 assembly record", status: "complete" },
      "(d)(4)(ii)": { source: "Heat-lot certificate 7B-441", status: "complete" },
      "(d)(4)(iii)": { source: "Receiving inspection record", status: "complete" },
      "(d)(4)(iv)": { source: "Supplier change notice", status: "complete" },
      "(d)(4)(v)": { source: "Affected purchaser list", status: "complete" },
      "(d)(4)(vi)": { source: "Corrective action plan", status: "complete" },
      "(d)(4)(vii)": { source: "Advice to purchasers", status: "complete" },
      "(d)(4)(viii)": { source: "Responsible officer review", status: "complete" },
      "(d)(4)(ix)": { source: "Early site permit transfer check", status: "not-applicable" },
    },
    draftText: "Asterion Precision Components is providing notification of a defect in the NSS-4820 assembly. The heat-lot identity for heat 7B-441 cannot be resolved to the receiving inspection record. Purchasers should quarantine affected units and contact the supplier quality organization for disposition instructions.",
    submissionEvidence: "Not submitted. Demonstration package only.",
    purchaserNotification: "Draft purchaser notice prepared; not sent.",
    status: "draft",
  }));
  results.push(await createOnce("procurement_review", {
    title: "Synthetic demonstration — PO clause flowdown review",
    poNumber: "PO-4820-117",
    supplier: "Asterion Precision Components",
    clauses: [
      { clause: "10 CFR 21.21 notification", flowedDown: "yes", evidence: "PO attachment A" },
      { clause: "Appendix B VII procurement control", flowedDown: "yes", evidence: "Supplier quality plan" },
      { clause: "Certificate of conformance", flowedDown: "yes", evidence: "Receiving record" },
    ],
    flowdownStatus: "complete",
    status: "in_review",
  }));
  results.push(await createOnce("cgd_package", {
    title: "Synthetic demonstration — NSS-4820 CGD package",
    itemId: "NSS-4820",
    characteristics: [
      { characteristic: "Heat-lot chemistry", acceptanceMethod: "Certificate review and independent test", evidence: "Lab report 7B-441" },
      { characteristic: "Pressure-boundary material identity", acceptanceMethod: "Genealogy trace and receiving inspection", evidence: "Receiving record RI-441" },
    ],
    acceptanceMethods: "Certificate review, independent chemistry test, dimensional inspection and genealogy trace.",
    status: "in_review",
  }));
  results.push(await createOnce("independent_review", {
    title: "Synthetic demonstration — independent review of the NSS-4820 evaluation",
    subjectType: "evaluation",
    subjectId: approvedEvaluation?.id ?? "EVAL-AUD-026",
    reviewerPersonId: "P-004",
    comments: "The evaluation basis is traceable to the certificate and receiving record. The reviewer notes that the reportability decision remains with the responsible officer and is not made by this review.",
    verdict: "accepted-with-comments",
    status: "in_review",
  }));
  results.push(await createOnce("inspection_readiness", {
    title: "Synthetic demonstration — IP 36100 inspection readiness workbook",
    procedure: "NRC IP 36100",
    workbook: [
      { question: "Is the Part 21 program procedure current and approved?", evidence: "Procedure index", owner: "M. Chen", status: "ready" },
      { question: "Can every notification be traced to an evaluation and an approval?", evidence: "Notification register", owner: "P. Shah", status: "gap" },
    ],
    status: "in_progress",
  }));
  results.push(await createOnce("design_change", {
    title: "Synthetic demonstration — design change DC-4820-14",
    changeId: "DC-4820-14",
    description: "Supplier changed the heat treatment sub-tier without notifying the prime. The change affects the pressure-boundary material specification.",
    screening: "part21-impact",
    part21Impact: "The change may affect a basic component's safety function and must be evaluated under the supplier change-control and Part 21 screening procedure.",
    status: "screening",
  }));
  console.log(JSON.stringify({ source: "mysql-domain-records", auditId, results, note: "Synthetic demonstration records, written through the revisioned service and labelled dataClass=synthetic-demonstration." }, null, 2));
  process.exit(0);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
