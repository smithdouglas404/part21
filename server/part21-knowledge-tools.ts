// Part 21 knowledge tools for the MCP server and the Part 21 Advisor. Read-only. They quote
// the regulation verbatim from the ingested eCFR snapshot and explain it; they never decide
// reportability, start or stop a clock, or write a record.
import { regulatoryExcerptsFor } from "./regulatory-context";
import { findKnowledge, PART21_KNOWLEDGE } from "../shared/part21-knowledge";
import { PART21_AUDIT_CHECKLIST, PART21_AUDIT_STAGES } from "../shared/part21-audit-checklist";
import { PART21_BRANCHES, PART21_GATES } from "../shared/part21-process";
import { computePart21Schedule, loadCalendarPolicy, type Part21CaseFacts } from "./part21-case";

const NOTICE = "Guidance only, quoted from the regulation. A qualified person makes every Part 21 determination.";

export const KNOWLEDGE_TOOLS = [
  { name: "part21_regulation_lookup", group: "Part 21 knowledge", description: "Quote 10 CFR Part 21 (or Part 50 Appendix B) text verbatim from the pinned eCFR snapshot for one or more citations, e.g. '10 CFR 21.21(a)(3)'.", example: "{ citations: ['10 CFR 21.21(a)(2)'] }" },
  { name: "part21_explain", group: "Part 21 knowledge", description: "Explain a Part 21 topic in plain English (deadlines, postings, flow-down, retention, dedication, defects, who it applies to) with citations and the quoted regulation text.", example: "{ question: 'How long do we keep evaluation records?' }" },
  { name: "part21_deadlines", group: "Part 21 knowledge", description: "Work out the six Part 21 deadlines from recorded dates using the organization's approved business calendar, showing which were met, late or missed. Advice only.", example: "{ discoveryAt: '2025-08-04T14:00:00Z', evaluationCompletedAt: '2025-10-11T15:00:00Z', outcome: 'not_reportable' }" },
  { name: "part21_deviation_walkthrough", group: "Part 21 knowledge", description: "Walk through the questions a qualified evaluator must answer for a deviation, gate by gate, with the governing citation for each. Never returns a reportability decision.", example: "{ summary: 'Valve stems below hardness spec, lot shipped' }" },
  { name: "part21_audit_checklist", group: "Part 21 knowledge", description: "Return the master Part 21 audit checklist, optionally for one audit stage (1-5), each line with its citation.", example: "{ stage: 3 }" },
  { name: "part21_skill_guidance", group: "Part 21 knowledge", description: "Return a Part 21 skill's purpose, questions, required evidence and citations, by id or by keyword. Uses the approved (active) skill version in the database, with its version and approval; falls back to the built-in text and says so.", example: "{ query: 'postings' }" },
  { name: "part21_read_regulation", group: "Part 21 knowledge", description: "Read the regulation back word for word for a spoken or typed request, e.g. 'twenty one point twenty one a two' or 'postings'. No AI wording.", example: "{ query: '21.21(a)(2)' }" },
  { name: "part21_grounding_check", group: "Part 21 knowledge", description: "Before answering, check a draft answer: every citation and number in it must appear in the quoted regulation text for the citations you grounded on. Returns grounded, partially_grounded or ungrounded with what to fix.", example: "{ answer: 'Under 10 CFR 21.21(a)(2) an interim report is due within 60 days.', citations: ['10 CFR 21.21(a)(2)'] }" },
  { name: "part21_prep_checklist", group: "Part 21 knowledge", description: "The 11-item pre-audit preparation checklist in four categories, each with its citation.", example: "{}" },
  { name: "part21_rules", group: "Part 21 knowledge", description: "The rules pulled from the text of 10 CFR Part 21 that the app enforces, each with its id (R-…), citation, whether it blocks, flags or guides, and where. Also the 21.51(a) retention minimums. Use it to explain why an action was refused.", example: "{ citation: '21.21(b)' }" },
  { name: "part21_role_matrix", group: "Part 21 knowledge", description: "Who may do what in a Part 21 case (shop floor, engineering, QA lead, Responsible Officer, tenant admin). Agents can't sign off or verify AI output.", example: "{ action: 'closure.approve' }" },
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
    case "part21_read_regulation": {
      const { readRegulation } = await import("./regulation-reader");
      return { ...(await readRegulation(String(args.query ?? args.citation ?? ""))), notice: NOTICE };
    }
    case "part21_grounding_check": {
      const { checkGrounding } = await import("./ai-trace");
      const citations = asList(args.citations ?? args.citation);
      const excerpts = citations.length ? await regulatoryExcerptsFor(citations, 6, 4000) : [];
      const quoted = excerpts.filter(e => e.status === "quoted");
      const check = checkGrounding(String(args.answer ?? ""), { citations: quoted.map(e => e.citation), text: quoted.map(e => e.text).join(" ") + " " + String(args.context ?? "") });
      return { ...check, groundedOn: quoted.map(e => e.citation), notFound: excerpts.filter(e => e.status !== "quoted").map(e => e.citation), notice: "A person still verifies every AI answer." };
    }
    case "part21_prep_checklist": {
      const { PART21_PREP_CHECKLIST } = await import("../shared/part21-prep-checklist");
      return { checklist: PART21_PREP_CHECKLIST, notice: NOTICE };
    }
    case "part21_rules": {
      const { PART21_RULES, RETENTION_MINIMUM_YEARS } = await import("../shared/part21-rules");
      const q = String(args.citation ?? args.id ?? args.query ?? "").toLowerCase().replace(/^10 cfr\s*/, "");
      const rules = PART21_RULES.filter(r => !q || r.id.toLowerCase() === q || r.citation.toLowerCase().includes(q) || r.rule.toLowerCase().includes(q));
      return { source: "10 CFR Part 21 (pinned eCFR text, as amended 91 FR 15775, Mar. 30, 2026)", rules, retentionMinimumYears: RETENTION_MINIMUM_YEARS, note: "block = the app refuses the action; flag = shown to the reviewer and auditor; guide = an audit checklist question because the evidence is outside the app." };
    }
    case "part21_role_matrix": {
      const { MATRIX, ACTION_LABELS } = await import("../shared/part21-roles");
      const action = String(args.action ?? "");
      const rows = Object.entries(MATRIX ?? {}).filter(([a]) => !action || a === action).map(([a, roles]) => ({ action: a, meaning: (ACTION_LABELS as Record<string, string>)[a] ?? a, roles }));
      return { matrix: rows, guardrails: ["No one approves their own work.", "History is never overwritten; every edit is a new revision.", "Agents never sign off and never verify AI output.", "An administrator manages users but makes no Part 21 determination."] };
    }
    case "part21_skill_guidance": {
      // Only governed skills: the approved (active) version from the database, never built-in text.
      const query = String(args.skillId ?? args.query ?? "").toLowerCase();
      const { createAgentServices } = await import("./agent-runtime");
      const rows = await createAgentServices().skills(true);
      const matches = (row: any) => !query || row.configId === query || [row.configId, row.payload?.name, row.payload?.purpose].join(" ").toLowerCase().includes(query);
      const active = rows.filter((row: any) => row.status === "active" && matches(row)).slice(0, 4);
      const pending = rows.filter((row: any) => row.status === "draft" && matches(row)).map((row: any) => ({ id: row.configId, version: row.version, status: "draft awaiting qualified approval" }));
      return {
        source: "governed skill registry (database)",
        rules: await (async () => { const { PART21_RULES } = await import("../shared/part21-rules"); const ids = new Set(active.flatMap((row: any) => row.payload?.enforcedRules ?? [])); return PART21_RULES.filter(r => ids.has(r.id)); })(),
        skills: active.map((row: any) => ({ enforcedRules: row.payload?.enforcedRules ?? [], id: row.configId, version: row.version, approvedBy: row.approvedBy ?? null, approvedAt: row.approvedAt ?? null, sourceSha256: row.sourceSha256, name: row.payload?.name, purpose: row.payload?.purpose, questions: (row.payload?.questions ?? []).map((q: any) => ({ prompt: q.prompt, helper: q.helper, options: q.options })), requiredEvidence: row.payload?.requiredEvidence ?? [], citations: row.payload?.regulatoryRefs ?? [], humanGate: row.payload?.humanGate })),
        pending,
        ...(active.length ? {} : { message: "No approved skill matches. Drafts listed under 'pending' take effect once a qualified reviewer approves them." }),
      };
    }
    default:
      throw new Error(`Unknown Part 21 knowledge tool ${name}.`);
  }
}
