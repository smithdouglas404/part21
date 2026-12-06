import { publicBaseUrl } from "./_core/public-url";
// Case-work MCP tools for orchestrators (Dify, Nasiko agents). They read case state, tell the flow
// whose turn it is, and let an agent capture, check and draft. Every write goes through the same
// functions as the web API, so every Part 21 rule and role check applies; decisions (discovery,
// sign-offs, closure, notice sign-off and sending) need a signed-in person and are refused here.
import { caseWorkView, submitObservation, saveEvaluationDraft, draftNotice, signOff, closeNotReportable, closeReferred, stepNoticeForTools, recordNoticeSent, routedToOfficer } from "./part21-hitl";
import { evaluationCompleteness } from "../shared/part21-completeness";
import { currentPrincipal } from "./access-control";
import { listDomainRecords } from "./domain-store";
import { PART21_CASE_RECORD } from "./part21-case";
import { stageGroup as stageGroupOf } from "./dify-runner";

export const CASE_TOOLS = [
  { name: "part21_list_cases", group: "Part 21 case work", description: "List the Part 21 cases in an audit with their stage and whose turn it is.", example: "{ auditId: 'AUD-030' }" },
  { name: "part21_case_status", group: "Part 21 case work", description: "Where one case stands: stage, the next step (who must do what, in the app), the clocks and any rule blocking progress. Give caseId, or observationId to find the case an observation was screened into.", example: "{ auditId: 'AUD-030', caseId: 'CASE-V-2026-088' }" },
  { name: "part21_submit_observation", group: "Part 21 case work", description: "Capture a raw observation (text or a voice transcript). It is not a discovery date; QA screens it in the app.", example: "{ auditId: 'AUD-030', text: 'Bench supply cal sticker expired; lot RL-2026-088 tested on it.' }" },
  { name: "part21_check_evaluation", group: "Part 21 case work", description: "Run the rule checker on a draft evaluation without saving it: every blocking issue with its rule id and citation.", example: "{ auditId: 'AUD-030', caseId: '…', draft: { … } }" },
  { name: "part21_save_evaluation_draft", group: "Part 21 case work", description: "Save an AI-drafted evaluation as a new revision for engineering to review. Marked AI-drafted; a person still signs.", example: "{ auditId, caseId, draft }" },
  { name: "part21_draft_notice", group: "Part 21 case work", description: "Draft a notice (interim, NRC initial, NRC written, customer, supplier inability) for QA to prepare and the Responsible Officer to sign. Marked AI-assisted.", example: "{ auditId, caseId, kind: 'nrc_initial', text }" },
  { name: "part21_case_action", group: "Part 21 case work", description: "Ask the app to take a decision step (sign-off, closure, notice preparation, signature or sending). The app refuses agents and integrations: a signed-in person does these in the app. Use it to confirm the refusal, never to work around it.", example: "{ auditId, caseId, action: 'close' }" },
] as const;
export const CASE_TOOL_NAMES = new Set<string>(CASE_TOOLS.map(t => t.name));

export const CASE_TOOL_SCHEMAS: Record<string, unknown> = {
  part21_list_cases: { type: "object", properties: { auditId: { type: "string" } }, required: ["auditId"] },
  part21_case_status: { type: "object", properties: { auditId: { type: "string" }, caseId: { type: "string" }, observationId: { type: "string" } }, required: ["auditId"] },
  part21_submit_observation: { type: "object", properties: { auditId: { type: "string" }, text: { type: "string" }, kind: { type: "string", enum: ["text", "voice"] }, lot: { type: "string" } }, required: ["auditId", "text"] },
  part21_check_evaluation: { type: "object", properties: { auditId: { type: "string" }, caseId: { type: "string" }, draft: { type: "object" } }, required: ["auditId", "caseId", "draft"] },
  part21_save_evaluation_draft: { type: "object", properties: { auditId: { type: "string" }, caseId: { type: "string" }, draft: { type: "object" } }, required: ["auditId", "caseId", "draft"] },
  part21_draft_notice: { type: "object", properties: { auditId: { type: "string" }, caseId: { type: "string" }, kind: { type: "string", enum: ["interim", "nrc_initial", "nrc_written", "customer", "supplier_inability"] }, text: { type: "string" }, elements: { type: "object" } }, required: ["auditId", "caseId", "kind", "text"] },
  part21_case_action: { type: "object", properties: { auditId: { type: "string" }, caseId: { type: "string" }, action: { type: "string", enum: ["propose", "coapprove", "approve", "recommend_reportable", "route_reportable", "sign_reportable", "close", "close_referred", "notice_prepare", "notice_sign", "notice_sent"] }, noticeId: { type: "string" }, note: { type: "string" } }, required: ["auditId", "caseId", "action"] },
};

// Where people do the step: this environment's own address (see publicBaseUrl), never another environment's.
const appUrl = () => publicBaseUrl() ?? "the Part 21 app (its web address isn't configured: an administrator adds PART21_PUBLIC_URL in Railway Variables)";
type Step = { stage: string; role: "shop_floor" | "engineering" | "qa_lead" | "responsible_officer" | "none"; action: string; rule?: string };

/** The next step for a case, from its recorded facts only. */
export function nextStep(view: any): Step {
  const f = view.facts ?? {};
  if (view.closed) return { stage: "closed", role: "none", action: "Nothing: the case is closed." };
  const notices: any[] = f.notices ?? [];
  if (f.supplier) {
    if (!f.supplier.notifiedAt) return { stage: "referral_notice", role: "qa_lead", action: "Tell the purchasers or affected licensees within 5 working days, and record who and when.", rule: "R-SUPP-01" };
    return { stage: "referral_close", role: "qa_lead", action: "Close the case as referred to purchasers.", rule: "R-SUPP-01" };
  }
  const issues: any[] = view.completeness?.issues ?? [];
  const blocking = issues.filter(i => i.severity === "block" && !["signoffs", "officer-approval", "discovery-check"].includes(i.id));
  const d = f.evaluationDraft;
  if (!d || !d.outcome || d.outcome === "incomplete" || blocking.length) return { stage: "evaluation", role: "engineering", action: blocking.length ? `Fix the evaluation: ${blocking.map(i => `${i.message} (${i.rule ?? i.citation})`).join(" ")}` : "Write the evaluation: scope, safety function, as-found data, verification, extent, rationale, outcome and completion date.", rule: blocking[0]?.rule };
  if (issues.some(i => i.id === "discovery-check")) return { stage: "discovery_check", role: "qa_lead", action: "Check the discovery date engineering recorded.", rule: "R-DISC-01" };
  const cur = (f.signoffs ?? []).filter((s: any) => s.evaluationRevision === d.revision);
  const has = (a: string) => cur.some((s: any) => s.action === a);
  if (d.outcome === "not_reportable") {
    if (routedToOfficer(f) && !has("approve")) return { stage: "officer_reversal", role: "responsible_officer", action: "Review and approve (or refuse) reversing the routed reportable call, with a note. NRC clocks keep running until then.", rule: "R-RO-03" };
    if (issues.some(i => i.id === "sixty-days" && i.severity === "block")) return { stage: "late_evaluation", role: "qa_lead", action: "Record the late evaluation and its corrective action.", rule: "R-EVAL-03" };
    if (!has("approve")) {
      if (!has("propose")) return { stage: "engineering_propose", role: "engineering", action: "Propose closing as not reportable." };
      if (!has("coapprove")) return { stage: "qa_coapprove", role: "qa_lead", action: "Co-approve the closure (a different person from the engineer)." };
    }
    return { stage: "closure", role: "qa_lead", action: "Close as not reportable." };
  }
  // reportable
  if (!has("recommend_reportable")) return { stage: "engineering_recommend", role: "engineering", action: "Recommend reportable." };
  if (!has("route_reportable")) return { stage: "qa_route", role: "qa_lead", action: "Verify and route to the Responsible Officer (this starts the NRC clocks).", rule: "R-RO-01" };
  if (!has("sign_reportable")) return { stage: "officer_sign", role: "responsible_officer", action: "Sign the reportable determination.", rule: "R-RO-01" };
  if (f.nrcAlreadyNotified) return { stage: "reported", role: "none", action: "Nothing: the NRC already had it in writing (10 CFR 21.21(d)(2)).", rule: "R-NRC-05" };
  for (const [kind, label, rule] of [["nrc_initial", "2-day initial notification", "R-NRC-01"], ["nrc_written", "30-day written report", "R-NRC-02"]] as const) {
    const n = notices.find(x => x.kind === kind);
    if (!n) return { stage: `${kind}_draft`, role: "engineering", action: `Draft the ${label}.`, rule };
    const latest = n.versions[n.versions.length - 1]?.version;
    if (!n.prepared || n.prepared.version !== latest) return { stage: `${kind}_prepare`, role: "qa_lead", action: `Prepare and verify the ${label}.`, rule };
    if (!n.signed) return { stage: `${kind}_sign`, role: "responsible_officer", action: `Sign the ${label}.`, rule };
    if (!n.sent) return { stage: `${kind}_send`, role: "qa_lead", action: `Send the ${label} and record the receipt confirmation.`, rule };
  }
  return { stage: "reported", role: "none", action: "Nothing: the 2-day and 30-day notices are sent." };
}

function summary(view: any, auditId: string) {
  const step = nextStep(view);
  return {
    auditId, caseId: view.caseId, title: view.title, closed: view.closed, revision: view.revision,
    stage: step.stage, group: stageGroupOf(step.stage), nextStep: { ...step, where: `${appUrl()}/  → audit ${auditId} → Case work & sign-off → ${view.caseId}` },
    done: step.role === "none",
    outcome: view.facts?.evaluationDraft?.outcome ?? null,
    clocks: (view.schedule ?? []).filter((s: any) => s.status !== "not_required").map((s: any) => ({ id: s.id, status: s.status, dueAt: s.dueAt, citation: s.citation })),
    blocking: (view.completeness?.issues ?? []).filter((i: any) => i.severity === "block").map((i: any) => ({ id: i.id, rule: i.rule ?? null, message: i.message, citation: i.citation })),
    notices: (view.facts?.notices ?? []).map((n: any) => ({ id: n.id, kind: n.kind, prepared: Boolean(n.prepared), signed: Boolean(n.signed), sent: Boolean(n.sent) })),
  };
}

const str = (v: unknown) => String(v ?? "").trim();
export async function callCaseTool(name: string, args: Record<string, unknown>) {
  const principal = currentPrincipal();
  const auditId = str(args.auditId);
  if (!auditId) throw new Error("auditId is required.");
  switch (name) {
    case "part21_list_cases": {
      const rows = await listDomainRecords<any>(PART21_CASE_RECORD, auditId);
      const out = [];
      for (const r of rows) out.push(summary(await caseWorkView(auditId, r.caseId, principal), auditId));
      return { auditId, cases: out };
    }
    case "part21_case_status": {
      let caseId = str(args.caseId);
      if (!caseId && args.observationId) {
        const obs = (await listDomainRecords<any>("observation", auditId)).find(o => o.id === str(args.observationId));
        if (!obs) throw new Error("Observation not found in this audit.");
        if (!obs.caseId) return { auditId, observationId: obs.id, stage: "awaiting_screening", group: "screening", done: false, nextStep: { stage: "awaiting_screening", role: "qa_lead", action: "Screen the observation into a case: record the documented discovery date and basis.", rule: "R-DISC-01", where: `${appUrl()}/  → audit ${auditId} → Case work & sign-off → Observations` } };
        caseId = obs.caseId;
      }
      if (!caseId) throw new Error("Give caseId or observationId.");
      return summary(await caseWorkView(auditId, caseId, principal), auditId);
    }
    case "part21_submit_observation":
      return submitObservation({ auditId, kind: args.kind ?? "text", text: args.text, transcript: args.kind === "voice" ? args.text : undefined, lot: args.lot }, principal);
    case "part21_check_evaluation": {
      const view: any = await caseWorkView(auditId, str(args.caseId), principal);
      const f = view.facts ?? {};
      const result = evaluationCompleteness({ discoveryAt: f.discovery?.documentedAt, interimIssuedAt: f.interim?.issuedAt, draft: (args.draft ?? {}) as any, lateAcknowledged: Boolean(f.lateAcknowledgement), supplierCannotEvaluate: Boolean(f.supplier), routedToOfficer: routedToOfficer(f) });
      return { caseId: view.caseId, ready: result.issues.filter(i => i.severity === "block" && i.id !== "signoffs").length === 0, issues: result.issues.filter(i => i.id !== "signoffs") };
    }
    case "part21_save_evaluation_draft":
      return summary(await saveEvaluationDraft({ auditId, caseId: str(args.caseId), draft: { ...(args.draft as object ?? {}), aiDrafted: true } }, principal), auditId);
    case "part21_draft_notice":
      return summary(await draftNotice({ auditId, caseId: str(args.caseId), kind: args.kind, text: args.text, elements: args.elements, aiAssisted: true }, principal), auditId);
    case "part21_case_action": {
      const caseId = str(args.caseId), a = str(args.action);
      const sign = ["propose", "coapprove", "approve", "recommend_reportable", "route_reportable", "sign_reportable"];
      if (sign.includes(a)) return summary(await signOff({ auditId, caseId, action: a as any, note: args.note, viaAgent: false }, principal), auditId);
      if (a === "close") return summary(await closeNotReportable({ auditId, caseId, disposition: args.note }, principal), auditId);
      if (a === "close_referred") return summary(await closeReferred({ auditId, caseId, disposition: args.note }, principal), auditId);
      if (a === "notice_prepare" || a === "notice_sign") return summary(await stepNoticeForTools({ auditId, caseId, noticeId: args.noticeId, note: args.note }, principal, a === "notice_sign" ? "sign" : "prepare"), auditId);
      if (a === "notice_sent") return summary(await recordNoticeSent({ auditId, caseId, noticeId: args.noticeId, method: "email", sentAt: new Date().toISOString(), confirmation: str(args.note) }, principal), auditId);
      throw new Error(`Unknown action ${a}.`);
    }
  }
  throw new Error(`Unknown case tool ${name}.`);
}
