// Master Part 21 audit checklist, organized by the five stages of an on-site supplier audit.
// Every line cites the paragraph that requires it, or is labelled "Practice" where it is audit
// method rather than Part 21 text. Checked against eCFR 10 CFR Part 21 (2026-11-09).
// See docs/part21-traceability.md.

export type ChecklistLine = { id: string; stage: 1 | 2 | 3 | 4 | 5; clause: string; question: string; evidence: string };

export const PART21_AUDIT_STAGES: Record<number, string> = {
  1: "Opening and shop-floor walk-through",
  2: "Procedures and purchase-order flow-down",
  3: "Sampling real nonconformances and the clock",
  4: "Engineering logic, traceability and records",
  5: "Closing meeting, findings and corrective action",
};

export const PART21_AUDIT_CHECKLIST: ChecklistLine[] = [
  { id: "S1-01", stage: 1, clause: "10 CFR 21.6(a)(1)-(2)", question: "Are current copies of the Part 21 regulations, Section 206 of the Energy Reorganization Act and the Part 21 procedures posted in a conspicuous position on every U.S. premises where Part 21 work is done?", evidence: "Walk-down photos with location, date and document revision" },
  { id: "S1-02", stage: 1, clause: "10 CFR 21.6(b)", question: "Where a notice replaces the regulations or procedures, is Section 206 still posted, and does the notice describe them, name the individual to whom reports may be made and say where they can be examined?", evidence: "Notice text and location" },
  { id: "S1-03", stage: 1, clause: "10 CFR 21.6(a)(1)", question: "Are the posted documents the current revisions?", evidence: "Posted revision compared with the controlled current revision" },
  { id: "S1-04", stage: 1, clause: "Practice (tests 21.6)", question: "Ask workers: suppose a part doesn't match the drawing or a test fails — what do you do first, and who can you report it to?", evidence: "Interview notes: role, location, answer" },
  { id: "S2-01", stage: 2, clause: "10 CFR 21.21(a)", question: "Has the organization adopted written procedures to evaluate deviations and failures to comply?", evidence: "Part 21 procedure number, revision and approval; QA manual section" },
  { id: "S2-02", stage: 2, clause: "10 CFR 21.3", question: "Does the procedure use the rule's definitions of basic component, deviation, defect, discovery, evaluation, responsible officer and substantial safety hazard?", evidence: "Definition-by-definition comparison" },
  { id: "S2-03", stage: 2, clause: "10 CFR 21.31", question: "Do sampled customer purchase orders for basic components state that 10 CFR Part 21 applies?", evidence: "Customer PO numbers and clause text" },
  { id: "S2-04", stage: 2, clause: "10 CFR 21.31", question: "Do the organization's own purchase orders to sub-suppliers for basic components or related services state that Part 21 applies?", evidence: "Sub-tier PO numbers and clause text" },
  { id: "S2-05", stage: 2, clause: "10 CFR 21.31", question: "Do commercial terms or acknowledgements leave the Part 21 clause intact?", evidence: "Terms and conditions reviewed" },
  { id: "S2-06", stage: 2, clause: "10 CFR 21.21(c); 21.3 Dedication", question: "If the organization dedicates commercial grade items, does it accept Part 21 responsibility for them and keep auditable dedication records?", evidence: "Dedication procedure and sample packages" },
  { id: "S3-01", stage: 3, clause: "Practice", question: "Which nonconformance reports from the past one to two years were sampled, and on what basis?", evidence: "Sample list with record IDs" },
  { id: "S3-02", stage: 3, clause: "10 CFR 21.3 Discovery", question: "For each sample, when was the documentation first identifying the deviation completed, and was that used as the discovery date?", evidence: "Discovery record and date" },
  { id: "S3-03", stage: 3, clause: "10 CFR 21.21(a)(1)", question: "Was each evaluation completed within 60 calendar days of discovery?", evidence: "Computed day count per sample" },
  { id: "S3-04", stage: 3, clause: "10 CFR 21.21(a)(2)", question: "Where an evaluation was not complete at 60 days, was a written interim report submitted within the 60 days stating when it would be completed?", evidence: "Interim report and transmittal date" },
  { id: "S3-05", stage: 3, clause: "10 CFR 21.21(a)(3)", question: "Where a defect or failure to comply was confirmed, was a director or responsible officer informed within 5 working days after the evaluation was complete?", evidence: "Routing record and dates; working-day count" },
  { id: "S3-06", stage: 3, clause: "10 CFR 21.21(d)(3)(i)", question: "Was the initial notification made to the NRC Operations Center within 2 days of the officer receiving the information, by fax (with receipt verified by phone) or telephone?", evidence: "Fax confirmation, call log, event number" },
  { id: "S3-07", stage: 3, clause: "10 CFR 21.21(d)(3)(ii)", question: "Was the written notification sent within 30 days of the officer receiving the information?", evidence: "Letter date compared with officer receipt" },
  { id: "S3-08", stage: 3, clause: "10 CFR 21.21(d)(4)", question: "Does the written notification include every known element (i)–(ix)?", evidence: "Element-by-element check" },
  { id: "S3-09", stage: 3, clause: "10 CFR 21.21(b)", question: "Where the organization could not evaluate, did it inform the purchaser or affected licensee within 5 working days of that determination?", evidence: "Transmittal and dates" },
  { id: "S4-01", stage: 4, clause: "10 CFR 21.3 Evaluation; Substantial safety hazard", question: "For each 'not reportable' conclusion, does the signed engineering rationale show it could not create a substantial safety hazard if left uncorrected?", evidence: "Calculation or rationale, approval and reviewer" },
  { id: "S4-02", stage: 4, clause: "10 CFR 21.21(d)(4)(vi); 21.51(a)(3)", question: "Can the organization show which heat lot, which units and which plants received the affected component?", evidence: "Live traceability query and result" },
  { id: "S4-03", stage: 4, clause: "10 CFR 21.51(a)(1)", question: "Are evaluations of all deviations and failures to comply retained at least 5 years after the evaluation date?", evidence: "Retention schedule and retrieval test" },
  { id: "S4-04", stage: 4, clause: "10 CFR 21.51(a)(2)", question: "Are notifications sent to purchasers and affected licensees retained at least 5 years?", evidence: "Retention schedule and retrieval test" },
  { id: "S4-05", stage: 4, clause: "10 CFR 21.51(a)(3)", question: "Are records of purchasers of basic components retained 10 years after delivery?", evidence: "Records-system query" },
  { id: "S4-06", stage: 4, clause: "10 CFR 21.41; 21.51(b)", question: "Are these records available for NRC inspection without delay?", evidence: "Retrieval time test" },
  { id: "S5-01", stage: 5, clause: "Practice (Appendix B XVIII)", question: "Was a closing meeting held, with each finding and observation tied to a specific rule or procedure?", evidence: "Exit meeting record and attendance" },
  { id: "S5-02", stage: 5, clause: "10 CFR 50 Appendix B Criterion XVI", question: "For each finding, did the organization commit to fix it, check extent of condition and prevent recurrence?", evidence: "Corrective action plan with owners and dates" },
];

/** The lines in the "clause | question | expected evidence" format the checklist form uses. */
export function checklistAsText(lines: ChecklistLine[] = PART21_AUDIT_CHECKLIST) {
  return lines.map(line => `${line.clause} | ${line.id} ${line.question} | ${line.evidence}`).join("\n");
}
