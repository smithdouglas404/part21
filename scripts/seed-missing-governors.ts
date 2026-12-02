import "dotenv/config";
import { upsertControlledConfiguration } from "../server/config-store";

/**
 * Stage governors for Stages 2, 3 and 4.
 *
 * They are inserted as drafts. This script never approves or activates them.
 * The method map and the stage UI must show that a qualified reviewer still
 * owns activation; a stage cannot claim a governor merely because a row exists.
 */
const governors = [
  {
    id: "p21-stage-02-regulatory-basis",
    name: "Stage 2 — Regulatory basis and obligations governor",
    phase: "scope",
    purpose: "Establish the controlling regulatory basis, the exact Part 21 and Appendix B obligations engaged, and the interpretation record the audit will test before audit design begins.",
    agent: "nuclear-regulatory-basis",
    route: "agentkit.nuclear.stage02_regulatory_basis",
    skillContract: "P21-STAGE-02-REGULATORY-BASIS-01",
    humanGate: "Qualified nuclear quality or legal reviewer approves the regulatory-basis statement and any interpretation.",
    domain: "nuclear-part21",
    definitionStatus: "draft_candidate",
    regulatoryRefs: ["10 CFR 21.1", "10 CFR 21.2", "10 CFR 21.3", "10 CFR 21.21(a)", "10 CFR 21.51"],
    appendixBRefs: ["10 CFR 50 Appendix B I", "10 CFR 50 Appendix B II", "10 CFR 50 Appendix B XVII"],
    requiredEvidence: ["license-or-approval-basis", "applicable-part21-sections", "appendix-b-criteria", "interpretation-record", "regulatory-source-snapshot"],
    questions: [
      { id: "basis-instrument", prompt: "Which license, approval, order, design certification, or procurement instrument creates the obligation?", helper: "Name the controlling instrument and its effective date.", input: "text", required: true, evidenceHint: "Link the controlled source document and snapshot." },
      { id: "basis-sections", prompt: "Which Part 21 sections and Appendix B criteria are engaged, and which are explicitly not applicable?", helper: "Do not cite the whole regulation when only a paragraph is engaged.", input: "text", required: true, evidenceHint: "Store the paragraph-level citation set and the exclusion rationale." },
      { id: "basis-interpretation", prompt: "Is there a qualified interpretation, exemption, or regulatory commitment that changes the obligation?", helper: "An agent may surface the question but may not decide it.", input: "choice", options: ["No interpretation needed", "Interpretation recorded and approved", "Open interpretation—block stage"], required: true, evidenceHint: "Link the interpretation record and approver." },
      { id: "basis-change", prompt: "What regulatory change or source revision would invalidate this basis?", helper: "State the trigger that requires the audit design to be re-baselined.", input: "text", required: true, evidenceHint: "Store the monitoring trigger and owner." },
    ],
    completionSignal: "The controlling instrument, paragraph-level obligations, interpretation status, and change trigger are recorded and approved.",
  },
  {
    id: "p21-stage-03-audit-design",
    name: "Stage 3 — Audit design and independence governor",
    phase: "scope",
    purpose: "Design a defensible audit: scope boundary, sampling logic, criteria, independence, competence, schedule, and escalation path, before evidence is collected.",
    agent: "nuclear-audit-design",
    route: "agentkit.nuclear.stage03_audit_design",
    skillContract: "P21-STAGE-03-AUDIT-DESIGN-01",
    humanGate: "Audit manager approves the design and confirms independence and competence.",
    domain: "nuclear-part21",
    definitionStatus: "draft_candidate",
    regulatoryRefs: ["10 CFR 21.21", "10 CFR 21.31"],
    appendixBRefs: ["10 CFR 50 Appendix B I", "10 CFR 50 Appendix B II", "10 CFR 50 Appendix B III", "10 CFR 50 Appendix B XVIII"],
    requiredEvidence: ["audit-scope-boundary", "sampling-plan", "criteria-set", "independence-attestation", "competence-record", "schedule"],
    questions: [
      { id: "design-boundary", prompt: "What is inside and outside the audit boundary, including facilities, suppliers, products, and time period?", helper: "A boundary that is not written down cannot be tested.", input: "text", required: true, evidenceHint: "Link the boundary record and scope decision." },
      { id: "design-sampling", prompt: "What sampling population and selection method will be used, and why is the sample sufficient?", helper: "State population size, stratification, and selection basis.", input: "text", required: true, evidenceHint: "Store the sampling plan and its rationale." },
      { id: "design-independence", prompt: "Who performs the audit, and what evidence shows independence from the activity being audited?", helper: "Independence is a fact to attest, not a checkbox.", input: "text", required: true, evidenceHint: "Link the independence attestation and reporting line." },
      { id: "design-competence", prompt: "What qualification or experience makes each auditor competent for this scope?", helper: "Identify the named person and the qualification record.", input: "text", required: true, evidenceHint: "Link the person record and qualification evidence." },
    ],
    completionSignal: "Boundary, sampling, criteria, independence, competence, schedule, and escalation path are recorded and approved.",
  },
  {
    id: "p21-stage-04-control-mapping",
    name: "Stage 4 — Control and process mapping governor",
    phase: "evidence",
    purpose: "Map the process, controls, interfaces, and evidence expectations that the audit will test, so a missing control is distinguishable from a missing record.",
    agent: "nuclear-control-mapping",
    route: "agentkit.nuclear.stage04_control_mapping",
    skillContract: "P21-STAGE-04-CONTROL-MAPPING-01",
    humanGate: "Lead auditor approves the control map and evidence expectations.",
    domain: "nuclear-part21",
    definitionStatus: "draft_candidate",
    regulatoryRefs: ["10 CFR 21.21", "10 CFR 21.31", "10 CFR 21.51"],
    appendixBRefs: ["10 CFR 50 Appendix B V", "10 CFR 50 Appendix B VI", "10 CFR 50 Appendix B IX", "10 CFR 50 Appendix B XI", "10 CFR 50 Appendix B XVII"],
    requiredEvidence: ["process-map", "control-objectives", "interface-controls", "evidence-expectations", "control-owner-records"],
    questions: [
      { id: "control-process", prompt: "Which process, subprocess, and hand-off points are in scope, and who owns each step?", helper: "Map the actual process, not the procedure as written.", input: "text", required: true, evidenceHint: "Link the process map and owner records." },
      { id: "control-objectives", prompt: "What control objective does each step serve, and what failure would be detectable?", helper: "State the objective and the detection method.", input: "text", required: true, evidenceHint: "Store the control objective and detection test." },
      { id: "control-interfaces", prompt: "Which supplier, design, document-control, or ERP interfaces create a control dependency?", helper: "Name the interface and the evidence that proves it operated.", input: "text", required: true, evidenceHint: "Link interface records and connector status." },
      { id: "control-evidence", prompt: "What evidence will prove the control operated for each sample, and where is it retained?", helper: "Evidence expectation is defined before sampling, not after.", input: "text", required: true, evidenceHint: "Link the evidence expectation to the retention location." },
    ],
    completionSignal: "Process, control objectives, interfaces, evidence expectations, and owners are recorded and approved.",
  },
];

async function main() {
  const results = [];
  for (const governor of governors) {
    const result = await upsertControlledConfiguration({
      kind: "skill",
      configId: governor.id,
      version: `${governor.skillContract}.draft-1`,
      payload: { ...governor, scope: "10 CFR Part 21 with 10 CFR 50 Appendix B nuclear QA criteria", approvalBasis: "Draft stage governor. Qualified nuclear QA and regulatory review pending; not approved for stage gating." },
      status: "draft",
    });
    results.push({ configId: result.configId, version: result.version, status: result.status, sourceSha256: result.sourceSha256 });
  }
  console.log(JSON.stringify({ source: "mysql-database-controlled-configuration", governors: results, note: "Draft only. A qualified reviewer must approve and activate each governor before a stage can claim it." }, null, 2));
  process.exit(0);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
