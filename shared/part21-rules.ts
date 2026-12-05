// Rules pulled from the text of 10 CFR Part 21 (pinned eCFR snapshot, as amended 91 FR 15775,
// Mar. 30, 2026). Each rule says what the regulation requires, how the app enforces it, and where.
// "block" stops the action; "flag" shows it to the reviewer and the auditor; "guide" is a question
// in the audit checklist or a skill, because the evidence is outside the app (a posting on a wall).
// No AI: the same record always gets the same answer.

export type RuleEnforcement = "block" | "flag" | "guide";
export type Part21Rule = { id: string; citation: string; rule: string; enforcement: RuleEnforcement; where: string; checks?: string[] };

export const PART21_RULES: Part21Rule[] = [
  { id: "R-DISC-01", citation: "10 CFR 21.3 (Discovery)", rule: "Discovery is the completion of the documentation first identifying the deviation. A voice note or photo is not discovery, and discovery can't be dated in the future.", enforcement: "block", where: "Screening an observation into a case" },
  { id: "R-DISC-02", citation: "10 CFR 21.21(a)(1)", rule: "The 60-day clock runs from discovery and can't be restarted: no second case from the same observation, no rewriting the discovery date.", enforcement: "block", where: "Screening; gate API" },
  { id: "R-EVAL-01", citation: "10 CFR 21.21(a)(1)", rule: "The evaluation must be completed within 60 days of discovery.", enforcement: "block", where: "Evaluation checker; closure" },
  { id: "R-EVAL-02", citation: "10 CFR 21.21(a)(1)", rule: "An evaluation can't be completed before discovery or on a date that hasn't happened yet.", enforcement: "block", where: "Saving the evaluation; gate API" },
  { id: "R-EVAL-03", citation: "10 CFR 21.21(a)(2)", rule: "If the evaluation can't finish in 60 days, a written interim report saying what is being evaluated and when it will finish must reach the NRC within the 60 days. A late interim report doesn't cure the breach.", enforcement: "block", where: "Evaluation checker; schedule" },
  { id: "R-SCOPE-01", citation: "10 CFR 21.3 (Basic component)", rule: "Whether the item is a basic component, and on what basis, must be answered before the case can close.", enforcement: "block", where: "Evaluation checker" },
  { id: "R-SCOPE-02", citation: "10 CFR 21.3; 21.31", rule: "If the customer's purchase order says Part 21 applies, 'not a basic component' needs the purchaser's written confirmation.", enforcement: "block", where: "Evaluation checker" },
  { id: "R-SCOPE-03", citation: "10 CFR 21.3 (Basic component, Dedication); 21.21(c)", rule: "A commercial grade item that has been dedicated is a basic component; the dedicating entity evaluates and reports for it.", enforcement: "block", where: "Evaluation checker" },
  { id: "R-SUPP-01", citation: "10 CFR 21.21(b)", rule: "A supplier that can't evaluate must tell the purchasers or affected licensees within 5 working days of that determination. It can't close the case as not reportable itself; it closes as referred once they are told.", enforcement: "block", where: "Closure; schedule" },
  { id: "R-RO-01", citation: "10 CFR 21.21(a)(3)", rule: "The director or Responsible Officer must be informed within 5 working days after the evaluation is completed. The officer is informed when QA routes it, not when the officer chooses to sign.", enforcement: "block", where: "Routing to the Responsible Officer; schedule" },
  { id: "R-RO-02", citation: "10 CFR 21.21(a)(3); 21.61", rule: "Once a reportable defect has been routed to the Responsible Officer, only the Responsible Officer can approve closing it as not reportable.", enforcement: "block", where: "Sign-offs; closure" },
  { id: "R-RO-03", citation: "10 CFR 21.21(a)(3); 21.21(d)(3)", rule: "Reversing a routed reportable call needs a written reason, alerts the Responsible Officer, and the NRC clocks keep running until the officer approves the reversal.", enforcement: "block", where: "Saving the evaluation; schedule; closure" },
  { id: "R-NRC-01", citation: "10 CFR 21.21(d)(3)(i)", rule: "Initial notification to the NRC Operations Center within 2 days after the officer receives the information.", enforcement: "block", where: "Schedule; notices" },
  { id: "R-NRC-02", citation: "10 CFR 21.21(d)(3)(ii)", rule: "Written notification within 30 days after the officer receives the information. It doesn't replace the 2-day initial notification.", enforcement: "block", where: "Signing the written notice" },
  { id: "R-NRC-03", citation: "10 CFR 21.21(d)(4)(i)-(ix)", rule: "The written report covers the nine required items, to the extent known.", enforcement: "block", where: "Preparing and signing the written notice" },
  { id: "R-NRC-04", citation: "10 CFR 21.21(d)(5)", rule: "The officer may authorize someone to send the notification but stays responsible: the officer signs.", enforcement: "block", where: "Signing notices" },
  { id: "R-NRC-05", citation: "10 CFR 21.21(d)(2)", rule: "NRC notification (and the evaluation) is not required when the director or Responsible Officer has actual knowledge that the NRC was already notified in writing. Only the officer records this, with the written notice as evidence.", enforcement: "block", where: "Notices; schedule" },
  { id: "R-REC-01", citation: "10 CFR 21.51(a)(1)", rule: "Evaluations are kept at least 5 years after the date of the evaluation.", enforcement: "block", where: "Records gate; export" },
  { id: "R-REC-02", citation: "10 CFR 21.51(a)(2)", rule: "Notifications sent to purchasers and affected licensees are kept at least 5 years.", enforcement: "block", where: "Records gate" },
  { id: "R-REC-03", citation: "10 CFR 21.51(a)(3)", rule: "Suppliers keep a record of the purchasers of basic components for 10 years after delivery.", enforcement: "block", where: "Records gate; export" },
  { id: "R-REC-04", citation: "10 CFR 21.51(a)(4)-(5)", rule: "Design certification and design approval holders keep purchaser records for 15 years after delivery.", enforcement: "block", where: "Records gate" },
  { id: "R-REC-05", citation: "10 CFR 21.51(b); 21.41", rule: "Records, including advice given to purchasers, are available for NRC inspection.", enforcement: "flag", where: "Audit export package" },
  { id: "R-POST-01", citation: "10 CFR 21.6(a)", rule: "The regulations, Section 206 of the Energy Reorganization Act and the Part 21 procedures are posted conspicuously where workers can see them, and kept current: each location is recorded with a photo, the date checked, and the procedure revision posted, which must match the audit's current procedure revision.", enforcement: "flag", where: "Postings record on the audit" },
  { id: "R-PROC-01", citation: "10 CFR 21.31", rule: "Every procurement document for a basic component issued on or after January 6, 1978 states, when applicable, that Part 21 applies.", enforcement: "flag", where: "Evaluation checker flags a missing answer" },
  { id: "R-PROC-02", citation: "10 CFR 21.31", rule: "For a basic component, each sub-supplier purchase order recorded on the case must say whether it invokes Part 21; one that doesn't needs a recorded reason (for example, a commercial grade item dedicated in-house).", enforcement: "block", where: "Evaluation checker" },
  { id: "R-ORG-01", citation: "10 CFR 21.3; 21.51", rule: "The audit records the organization's Part 21 role (licensee, basic component supplier, dedicating entity) and its current Part 21 procedure revision, so exports and posting checks have a basis.", enforcement: "flag", where: "Audit settings; export" },
  { id: "R-AI-01", citation: "10 CFR 21.21(d)(5); QA program", rule: "Determinations and signatures are made by named, signed-in people. Agents and AI can draft and check, never decide.", enforcement: "block", where: "Every sign-off, closure and notice" },
];

/** 10 CFR 21.51(a) minimum retention, in years, by record class. */
export const RETENTION_MINIMUM_YEARS: Record<string, { years: number; citation: string; label: string }> = {
  evaluation: { years: 5, citation: "10 CFR 21.51(a)(1)", label: "Evaluation of a deviation or failure to comply (from the date of the evaluation)" },
  purchaser_notification: { years: 5, citation: "10 CFR 21.51(a)(2)", label: "Notification sent to purchasers or affected licensees (from the date of the notification)" },
  purchaser_record: { years: 10, citation: "10 CFR 21.51(a)(3)", label: "Record of purchasers of a basic component (from delivery)" },
  design_purchaser_record: { years: 15, citation: "10 CFR 21.51(a)(4)-(5)", label: "Record of purchasers of a certified or approved design (from delivery)" },
};

const DAY = 86400000;
/** Small allowance for clock differences between a browser and the server. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

export function retentionIssue(recordClass: string, years: unknown): string | null {
  const min = RETENTION_MINIMUM_YEARS[recordClass];
  if (!min) return `Record class must be one of: ${Object.keys(RETENTION_MINIMUM_YEARS).join(", ")}.`;
  const n = Number(years);
  if (!Number.isFinite(n)) return `Give the retention period in years (${min.citation} requires at least ${min.years}).`;
  if (n < min.years) return `${min.citation} requires at least ${min.years} years for this record; ${n} was given (rule R-REC).`;
  return null;
}

/** A date that has to have happened already (discovery, completion, receipt, transmission). */
export function futureDateIssue(at: string | null | undefined, what: string, now = Date.now()): string | null {
  if (!at) return null;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return `${what} isn't a valid date.`;
  return t > now + CLOCK_SKEW_MS ? `${what} can't be in the future (${at.slice(0, 10)}).` : null;
}

/** R-EVAL-02: the evaluation can't be completed before discovery or in the future. */
export function completionChronologyIssue(discoveryAt: string | null | undefined, completedAt: string | null | undefined, now = Date.now()): string | null {
  if (!completedAt) return null;
  const future = futureDateIssue(completedAt, "The evaluation's completion date", now);
  if (future) return `${future} Rule R-EVAL-02, 10 CFR 21.21(a)(1).`;
  if (discoveryAt && Date.parse(completedAt.slice(0, 10)) < Date.parse(discoveryAt.slice(0, 10))) return `The evaluation can't be completed (${completedAt.slice(0, 10)}) before the deviation was discovered (${discoveryAt.slice(0, 10)}). Rule R-EVAL-02, 10 CFR 21.21(a)(1).`;
  return null;
}

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / DAY);
