import type { AuditSkill } from "./skills";

/**
 * Parent skill for the eleven-stage Part 21 method. The stage governors own the
 * stage interviews; this contract owns the method as a whole: how the stages are
 * sequenced, which evidence proves a stage is complete, and which human gate
 * closes the method. It is deliberately not a substitute for a stage governor.
 */
export const part21MethodSkill: AuditSkill = {
  id: "part21-audit-method",
  name: "Part 21 audit method governor",
  phase: "scope",
  purpose:
    "Govern the eleven-stage Part 21 audit method end to end. The parent method skill confirms that the audit is sequenced against the controlled method, that each stage has an active governor, that stage evidence is retained, and that the final method decision is routed to a qualified human instead of being inferred from a completed checklist.",
  agent: "agentkit",
  route: "agentkit.method.part21_audit_method",
  skillContract: "P21-METHOD-GOVERNOR-01",
  humanGate:
    "The accountable quality reviewer confirms method completion, unresolved stage conditions and the final audit disposition. The agent may assemble the method record but may not close the method.",
  questions: [
    {
      id: "method-scope",
      prompt:
        "Which audit, licensee or supplier entity, and Part 21 activity does this method run cover?",
      helper:
        "State the audit ID and the regulated activity. A method run without an explicit audit scope cannot bind stage evidence or a human decision.",
      input: "text",
      required: true,
      evidenceHint: "Approved audit charter and scope decision from stage 1.",
    },
    {
      id: "method-stage-sequence",
      prompt:
        "Which of the eleven method stages are in scope, and which stages are deliberately excluded with a recorded basis?",
      helper:
        "Name each stage and its governor. An excluded stage needs a documented basis; it is not silently skipped.",
      input: "checklist",
      options: [
        "1 applicability and scope",
        "2 regulatory basis and obligations",
        "3 audit design and independence",
        "4 control and process mapping",
        "5 evidence acquisition and sufficiency",
        "6 traceability and genealogy",
        "7 supplier and external change",
        "8 records integrity and retention",
        "9 nonconformance and findings",
        "10 reportability and clocks",
        "11 corrective action, report and closure",
      ],
      required: true,
      evidenceHint:
        "Controlled method pack and the audit-specific stage instance records.",
    },
    {
      id: "method-evidence-sufficiency",
      prompt:
        "For each completed stage, which retained evidence record proves the stage output and its human gate?",
      helper:
        "Cite evidence IDs, not summaries. A stage with an answered interview but no retained evidence remains incomplete.",
      input: "text",
      required: true,
      evidenceHint:
        "Stage evidence bindings, gate decisions and the evidence register.",
    },
    {
      id: "method-open-conditions",
      prompt:
        "Which stage conditions, citation gaps, clock conditions or corrective actions remain open, and who owns each one?",
      helper:
        "List each open condition with its owner, due date and the stage that raised it. Do not convert an open condition into a pass.",
      input: "text",
      required: true,
      evidenceHint:
        "Open findings, unresolved citations, clock exceptions and corrective-action records.",
    },
  ],
  completionSignal:
    "Every in-scope stage has an active governor, a recorded stage decision, retained evidence and a satisfied human gate; every excluded stage has a recorded basis; and the accountable reviewer has signed the method disposition.",
  regulatoryRefs: [
    "10 CFR 21.21",
    "10 CFR 21.31",
    "10 CFR 21.41",
    "10 CFR 50 Appendix B",
  ],
  externalRefs: [
    {
      reference: "NRC Inspection Procedure 36100",
      basis:
        "Inspection practice reference for Part 21 program inspection; it is not a substitute for the regulation or the organization's QA program.",
    },
    {
      reference: "RG 1.234 Rev 1 / NEI 14-09 Rev 1",
      basis:
        "Industry guidance where the organization has committed to it; verify the current revision and commitment basis.",
    },
  ],
  domain: "nuclear-overlay",
  requiredEvidence: [
    "approved-audit-charter",
    "controlled-method-pack",
    "stage-instance-records",
    "stage-evidence-bindings",
    "human-gate-decisions",
    "final-method-disposition",
  ],
  delegatesTo: [
    "part21-applicability",
    "p21-stage-02-regulatory-basis",
    "p21-stage-03-audit-design",
    "p21-stage-04-control-mapping",
    "evidence-intake",
    "trace-chain",
    "supplier-evaluation-transfer",
    "appendix-b-records-audit",
    "finding-challenge",
    "part21-notification",
    "readiness-close",
  ],
  clockPolicy: [
    {
      id: "part21-method-review",
      trigger: "method stage decision submitted",
      duration: "5 working days",
      deadlineBasis: "working_days",
    },
  ],
};
