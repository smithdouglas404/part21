// Part 21 knowledge tools for the MCP server and the Part 21 Advisor. Read-only. They quote
// the regulation verbatim from the ingested eCFR snapshot and explain it; they never decide
// reportability, start or stop a clock, or write a record.
import { regulatoryExcerptsFor } from "./regulatory-context";
import { findKnowledge, PART21_KNOWLEDGE } from "../shared/part21-knowledge";
import { PART21_AUDIT_CHECKLIST, PART21_AUDIT_STAGES } from "../shared/part21-audit-checklist";
import { PART21_BRANCHES, PART21_GATES } from "../shared/part21-process";
import { nuclearPart21Skills } from "../shared/nuclear-skills";
import { computePart21Schedule, loadCalendarPolicy, type Part21CaseFacts } from "./part21-case";

const NOTICE = "Guidance only, quoted from the regulation. A qualified person makes every Part 21 determination.";

export const KNOWLEDGE_TOOLS = [
  { name: "part21_regulation_lookup", group: "Part 21 knowledge", description: "Quote 10 CFR Part 21 (or Part 50 Appendix B) text verbatim from the pinned eCFR snapshot for one or more citations, e.g. '10 CFR 21.21(a)(3)'.", example: "{ citations: ['10 CFR 21.21(a)(2)'] }" },
  { name: "part21_explain", group: "Part 21 knowledge", description: "Explain a Part 21 topic in plain English (deadlines, postings, flow-down, retention, dedication, defects, who it applies to) with citations and the quoted regulation text.", example: "{ question: 'How long do we keep evaluation records?' }" },
  { name: "part21_deadlines", group: "Part 21 knowledge", description: "Work out the six Part 21 deadlines from recorded dates using the organization's approved business calendar, showing which were met, late or missed. Advice only.", example: "{ discoveryAt: '2025-08-04T14:00:00Z', evaluationCompletedAt: '2025-10-11T15:00:00Z', outcome: 'not_reportable' }" },
  { name: "part21_deviation_walkthrough", group: "Part 21 knowledge", description: "Walk through the questions a qualified evaluator must answer for a deviation, gate by gate, with the governing citation for each. Never returns a reportability decision.", example: "{ summary: 'Valve stems below hardness spec, lot shipped' }" },
  { name: "part21_audit_checklist", group: "Part 21 knowledge", description: "Return the master Part 21 audit checklist, optionally for one audit stage (1-5), each line with its citation.", example: "{ stage: 3 }" },
  { name: "part21_skill_guidance", group: "Part 21 knowledge", description: "Return a Part 21 skill's purpose, questions, required evidence and citations, by id or by keyword.", example: "{ query: 'postings' }" },
] as const;

export const KNOWLEDGE_TOOL_NAMES = new Set<string>(KNOWLEDGE_TOOLS.map(tool => tool.name));

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string" && value.trim()) return value.split(/[;\n]/).map(part => part.trim()).filter(Boolean);
  return [];
}
function instant(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value);
  const parsed = Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(text) ? text : `${text}${text.length <= 10 ? "T12:00:00" : ""}Z`);
  if (!Number.isFinite(parsed)) throw new Error(`${label} is not a date.`);
  return new Date(parsed).toISOString();
}

export async function callKnowledgeTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case "part21_regulation_lookup": {
      const citations = asList(args.citations ?? args.citation);
      if (!citations.length) throw new Error("Give at least one citation, for example '10 CFR 21.21(a)(1)'.");
      return { excerpts: await regulatoryExcerptsFor(citations, 6), notice: NOTICE };
    }
    case "part21_explain": {
      const question = String(args.question ?? args.topic ?? "");
      const entries = question ? findKnowledge(question, 3) : [];
      const matched = entries.length ? entries : [];
      const citations = [...new Set(matched.flatMap(entry => entry.citations))].slice(0, 6);
      return {
        question,
        answers: matched.map(entry => ({ topic: entry.topic, answer: entry.answer, citations: entry.citations, practice: entry.practice === true })),
        regulationText: citations.length ? await regulatoryExcerptsFor(citations, 6) : [],
        topics: matched.length ? undefined : PART21_KNOWLEDGE.map(entry => entry.topic),
        notice: NOTICE,
      };
    }
    case "part21_deadlines": {
      const discoveryAt = instant(args.discoveryAt ?? args.discovery, "discoveryAt");
      if (!discoveryAt) throw new Error("discoveryAt (the date the documentation first identifying the deviation was completed) is required.");
      const outcome = (["reportable", "not_reportable", "incomplete"].includes(String(args.outcome)) ? String(args.outcome) : "incomplete") as "reportable" | "not_reportable" | "incomplete";
      const evaluationCompletedAt = instant(args.evaluationCompletedAt, "evaluationCompletedAt");
      const interimIssuedAt = instant(args.interimIssuedAt, "interimIssuedAt");
      const officerReceivedAt = instant(args.officerReceivedAt, "officerReceivedAt");
      const supplierDeterminedAt = instant(args.supplierDeterminedAt, "supplierDeterminedAt");
      const supplierNotifiedAt = instant(args.supplierNotifiedAt, "supplierNotifiedAt");
      const initialSentAt = instant(args.initialNotificationAt, "initialNotificationAt");
      const writtenSentAt = instant(args.writtenNotificationAt, "writtenNotificationAt");
      const at = new Date().toISOString();
      const facts: Part21CaseFacts = {
        caseId: "what-if", auditId: "what-if", title: "Deadline calculation", transmissions: [], holds: [], createdBy: "advisor", createdAt: at, updatedAt: at,
        discovery: { documentedAt: discoveryAt, basis: "", decisionId: "", reviewerPersonId: "", evidence: [] },
        ...(evaluationCompletedAt ? { evaluation: { completedAt: evaluationCompletedAt, outcome, basis: "", decisionId: "", reviewerPersonId: "", evidence: [] } } : {}),
        ...(interimIssuedAt ? { interim: { issuedAt: interimIssuedAt, expectedCompletionAt: interimIssuedAt, decisionId: "", evidence: [] } } : {}),
        ...(officerReceivedAt ? { officerReceipt: { receivedAt: officerReceivedAt, officerPersonId: "", decisionId: "", evidence: [] } } : {}),
        ...(supplierDeterminedAt ? { supplier: { determinedAt: supplierDeterminedAt, notifiedAt: supplierNotifiedAt, recipients: [], evidence: [] } } : {}),
      };
      if (initialSentAt) facts.transmissions.push({ branch: "nrc-initial", transmittedAt: initialSentAt, method: "", recipients: [], artifact: { id: "", kind: "evidence" }, recordedBy: "" });
      if (writtenSentAt) facts.transmissions.push({ branch: "nrc-written", transmittedAt: writtenSentAt, method: "", recipients: [], artifact: { id: "", kind: "evidence" }, recordedBy: "" });
      const { calendar, policy } = await loadCalendarPolicy();
      return {
        schedule: computePart21Schedule(facts, calendar, String(args.asOf ? instant(args.asOf, "asOf") : at)),
        calendar: { timezone: calendar.timezone, holidays: calendar.holidays.length, approval: calendar.approvalStatus, policyVersion: policy?.version ?? null },
        notice: `${NOTICE} Working days use the organization's business calendar${calendar.approvalStatus === "approved-governed" ? "" : ", which is not yet approved for reliance"}.`,
      };
    }
    case "part21_deviation_walkthrough": {
      return {
        summary: String(args.summary ?? ""),
        gates: PART21_GATES.map(gate => ({ gate: gate.label, question: gate.question, citation: gate.citation, decidedBy: gate.decisionKind === "qualified-decision" ? "A qualified person" : "A recorded fact", requiredEvidence: gate.requiredEvidence, mustNot: gate.prohibits })),
        deadlines: PART21_BRANCHES.map(branch => ({ step: branch.label, starts: branch.triggerFact, duration: `${branch.duration.amount} ${branch.duration.unit.replace("-", " ")}`, citation: branch.citation, obligation: branch.obligation })),
        notice: `${NOTICE} The advisor can help gather facts and draft wording; it can't record or decide reportability.`,
      };
    }
    case "part21_audit_checklist": {
      const stage = Number(args.stage);
      const lines = Number.isInteger(stage) && stage >= 1 && stage <= 5 ? PART21_AUDIT_CHECKLIST.filter(line => line.stage === stage) : PART21_AUDIT_CHECKLIST;
      return { stages: PART21_AUDIT_STAGES, lines, notice: "Lines marked Practice are audit method, not Part 21 text." };
    }
    case "part21_skill_guidance": {
      const query = String(args.skillId ?? args.query ?? "").toLowerCase();
      const skills = nuclearPart21Skills.filter(skill => !query || skill.id === query || [skill.id, skill.name, skill.purpose].join(" ").toLowerCase().includes(query)).slice(0, 4);
      return {
        skills: skills.map(skill => ({ id: skill.id, name: skill.name, purpose: skill.purpose, questions: skill.questions.map(q => ({ prompt: q.prompt, helper: q.helper, options: q.options })), requiredEvidence: skill.requiredEvidence, citations: skill.regulatoryRefs, humanGate: skill.humanGate })),
        available: skills.length ? undefined : nuclearPart21Skills.map(skill => ({ id: skill.id, name: skill.name })),
      };
    }
    default:
      throw new Error(`Unknown Part 21 knowledge tool ${name}.`);
  }
}
