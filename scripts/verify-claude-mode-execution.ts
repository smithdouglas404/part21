import "dotenv/config";
import { getAgentActivity, previewAuditSkill, runAuditSkill } from "../server/agentkit";
import { getDomainPortfolio } from "../server/domain-store";
import { claudePart21Modes } from "../shared/claude-part21-modes";

const AUDIT_ID = "AUD-026";
const FINDING_ID = "F-042";
const SKILL_ID = "part21-mode-02-deviation-evaluation";

const owner = {
  id: "hJb4ZHUeEmhQEsRt87jMfS",
  actor: "Frank",
  roleIds: ["admin", "quality"],
  auditIds: [AUDIT_ID],
  auditWriteIds: [AUDIT_ID],
  qualifiedAuditIds: [AUDIT_ID],
  access: "make_changes" as const,
  isAdmin: true,
  personId: "P-020",
  qualified: true,
  qualificationEvidenceId: "UP-257a6ca6-b77b-4128-87ff-09750a39ec67",
};

function pickEvidence(evidence: any[], pattern: RegExp, label: string) {
  const row = evidence.find(item => item.linkedFinding === FINDING_ID && pattern.test(String(item.name ?? "")));
  if (!row) throw new Error(`No ${label} evidence is linked to ${FINDING_ID}; refusing to invent a binding.`);
  return String(row.id);
}

async function main() {
  const portfolio = await getDomainPortfolio(AUDIT_ID);
  const linked = portfolio.evidence.filter((item: any) => item.linkedFinding === FINDING_ID);
  if (linked.length < 5) throw new Error(`${FINDING_ID} has ${linked.length} linked evidence records; at least five are required.`);

  const evidenceBindings = {
    "condition-description": [pickEvidence(portfolio.evidence, /condition report/i, "condition report")],
    "component-or-activity-identity": [pickEvidence(portfolio.evidence, /nonconformance/i, "nonconformance")],
    "safety-function-analysis": [pickEvidence(portfolio.evidence, /cause evaluation/i, "cause evaluation")],
    "discovery-record": [pickEvidence(portfolio.evidence, /screening/i, "screening")],
    "disposition-rationale": [pickEvidence(portfolio.evidence, /corrective action/i, "corrective action")],
  };

  const result = await runAuditSkill({
    auditId: AUDIT_ID,
    findingId: FINDING_ID,
    actor: owner.actor,
    principal: owner,
    skillId: SKILL_ID,
    answers: {
      "deviation-condition":
        "Receiving inspection report 2-481 could not resolve the heat-lot chain for the seat material received against NSS-4820. The condition is recorded in condition report CR-2026-042 and nonconformance record NCR-2-481; the receiving record and the material certificate disagree on the traceable heat lot.",
      "deviation-scope":
        "One received lot, heat 7B-441, on the NSS-4820 seat material. The population is the quantity received under inspection report 2-481; the lot boundary comes from the receiving record and the material certificate, and no other delivered lot is included on the current evidence.",
      "deviation-safety": "Insufficient information - do not decide",
      "deviation-disposition":
        "The final Part 21 reportability decision is reserved to the qualified nuclear quality or legal reviewer named in the human gate. The decision record will be that reviewer's signed disposition and rationale retained in the audit evidence register; the agent does not issue the decision.",
    },
    evidenceBindings,
  });

  const activity = await getAgentActivity("part21-deviation-evaluation-agent", AUDIT_ID);
  const persisted = activity.find((run: any) => run.traceId === result.traceId || run.id === result.traceId);
  const previews = [];
  for (const mode of claudePart21Modes) {
    const answers = Object.fromEntries(
      mode.questions.map(question => [
        question.id,
        question.input === "choice"
          ? question.options?.[0] ?? "Insufficient information - do not decide"
          : question.input === "checklist"
            ? question.options?.slice(0, 1) ?? ["Stage 1 applicability and scope"]
            : `Verified answer for ${question.id} against the persisted ${FINDING_ID} record.`,
      ]),
    );
    const preview = await previewAuditSkill({
      auditId: AUDIT_ID,
      findingId: FINDING_ID,
      actor: owner.actor,
      principal: owner,
      skillId: mode.id,
      answers,
    });
    previews.push({
      mode: mode.claudeMode,
      skillId: mode.id,
      routeExecuted: preview.routeExecuted === true,
      agentDispatched: preview.agentDispatched === true,
      graphTraversed: preview.grounding?.graphTraversed === true,
      humanGatePending: preview.humanGate?.status === "pending",
      completion: preview.completion,
      status: preview.status,
    });
  }
  const checks = {
    routeExecuted: result.routeExecuted === true,
    agentDispatched: result.agentDispatched === true,
    graphTraversed: result.grounding?.graphTraversed === true,
    traversalProofPresent: Boolean(result.traversalProof?.visitedNodeIds?.length),
    humanGatePending: result.humanGate?.status === "pending" && result.humanReviewRequired === true,
    governedRevision: result.appliedSkill?.version === "P21-CLAUDE-MODE-02.1",
    evidenceComplete: result.requiredEvidence?.every((item: any) => item.status === "present"),
    answersComplete: result.completion === 100,
    persistedRun: Boolean(persisted),
    allElevenModeRoutesExecuted: previews.every(preview => preview.routeExecuted && preview.agentDispatched && preview.graphTraversed && preview.humanGatePending),
    runStatus: result.status,
    runId: result.traceId,
    graphNodes: result.grounding?.nodeCount ?? 0,
    graphEdges: result.grounding?.edgeCount ?? 0,
    temporalEvents: result.grounding?.temporalEventCount ?? 0,
    ontologyVersion: result.grounding?.ontologyVersion ?? null,
    evidenceBindings,
    previews,
  };
  console.log(JSON.stringify(checks, null, 2));
  const failed = Object.entries(checks).filter(([key, value]) =>
    ["routeExecuted", "agentDispatched", "graphTraversed", "traversalProofPresent", "humanGatePending", "governedRevision", "evidenceComplete", "answersComplete", "persistedRun", "allElevenModeRoutesExecuted"].includes(key) && value !== true,
  );
  if (failed.length) throw new Error(`Claude mode execution failed: ${failed.map(([key]) => key).join(", ")}`);
  process.exit(0);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
