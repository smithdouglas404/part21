// Part 21 notices: who drafts, prepares and signs, and the required contents of the written report.
export type NoticeKind = "interim" | "nrc_initial" | "nrc_written" | "customer" | "supplier_inability";

export const NOTICE_KINDS: Record<NoticeKind, { label: string; citation: string; due: string }> = {
  interim: { label: "Interim report to the NRC", citation: "10 CFR 21.21(a)(2)", due: "Within 60 days of discovery, if the evaluation can't be completed" },
  nrc_initial: { label: "Initial notification to the NRC", citation: "10 CFR 21.21(d)(3)(i)", due: "Within 2 days after the director or Responsible Officer receives the information" },
  nrc_written: { label: "Written notification to the NRC", citation: "10 CFR 21.21(d)(3)(ii)", due: "Within 30 days after the director or Responsible Officer receives the information" },
  customer: { label: "Notice to purchasers or licensees", citation: "10 CFR 21.21(b)", due: "As the evaluation requires" },
  supplier_inability: { label: "Supplier can't evaluate: notice to purchasers or affected licensees", citation: "10 CFR 21.21(b)", due: "Within 5 working days of determining it can't perform the evaluation" },
};

/** 10 CFR 21.21(d)(4)(i)–(ix), quoted in short form from the pinned eCFR text. */
export const WRITTEN_REPORT_ELEMENTS: { id: string; citation: string; label: string }[] = [
  { id: "i", citation: "10 CFR 21.21(d)(4)(i)", label: "Name and address of the individual or individuals informing the Commission" },
  { id: "ii", citation: "10 CFR 21.21(d)(4)(ii)", label: "Identification of the facility, activity or basic component that fails to comply or contains a defect" },
  { id: "iii", citation: "10 CFR 21.21(d)(4)(iii)", label: "Identification of the firm constructing the facility or supplying the basic component" },
  { id: "iv", citation: "10 CFR 21.21(d)(4)(iv)", label: "Nature of the defect or failure to comply and the safety hazard it creates or could create" },
  { id: "v", citation: "10 CFR 21.21(d)(4)(v)", label: "Date on which the information of the defect or failure to comply was obtained" },
  { id: "vi", citation: "10 CFR 21.21(d)(4)(vi)", label: "Number and location of the components in use at, supplied for, or being supplied for facilities or activities" },
  { id: "vii", citation: "10 CFR 21.21(d)(4)(vii)", label: "Corrective action, who is responsible, and how long it will take" },
  { id: "viii", citation: "10 CFR 21.21(d)(4)(viii)", label: "Advice given or to be given to purchasers or licensees" },
  { id: "ix", citation: "10 CFR 21.21(d)(4)(ix)", label: "For an early site permit, the entities to whom it was transferred (write 'Not applicable' and why if none)" },
];

export function noticeContentIssues(kind: NoticeKind, text: string, elements: Record<string, string> = {}) {
  const issues: string[] = [];
  if (String(text ?? "").trim().length < 40) issues.push("The notice text is too short to send.");
  if (kind === "nrc_written")
    for (const el of WRITTEN_REPORT_ELEMENTS) if (String(elements[el.id] ?? "").trim().length < 3) issues.push(`Missing ${el.citation}: ${el.label}.`);
  return issues;
}
