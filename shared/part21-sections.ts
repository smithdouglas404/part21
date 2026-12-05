// Tags a document can carry: the Part 21 sections and paragraphs, and the audit checklist lines.
import { PART21_AUDIT_CHECKLIST, PART21_AUDIT_STAGES } from "./part21-audit-checklist";

export type SectionTag = { tag: string; label: string; group: string };

export const REGULATION_TAGS: SectionTag[] = [
  ["21.3", "Definitions (basic component, defect, discovery, dedication…)"],
  ["21.6(a)", "Postings: rule, Section 206, procedures"],
  ["21.6(b)", "Posting notice alternative"],
  ["21.7", "Exemptions (commercial grade item suppliers)"],
  ["21.21(a)(1)", "Evaluate within 60 days of discovery"],
  ["21.21(a)(2)", "Interim report within 60 days"],
  ["21.21(a)(3)", "Inform director / responsible officer within 5 working days"],
  ["21.21(b)", "Supplier can't evaluate: tell purchaser within 5 working days"],
  ["21.21(c)", "Dedicating entity responsibilities"],
  ["21.21(d)(1)", "Duty to notify the NRC"],
  ["21.21(d)(2)", "NRC already notified in writing"],
  ["21.21(d)(3)(i)", "Initial NRC notification within 2 days"],
  ["21.21(d)(3)(ii)", "Written NRC notification within 30 days"],
  ["21.21(d)(4)", "Written notification contents"],
  ["21.21(d)(5)", "Designee for notification"],
  ["21.31", "Procurement documents invoke Part 21"],
  ["21.41", "NRC inspections"],
  ["21.51(a)(1)", "Keep evaluations 5 years"],
  ["21.51(a)(2)", "Keep supplier notifications 5 years"],
  ["21.51(a)(3)", "Keep purchaser records 10 years"],
  ["21.51(b)", "Records available for inspection"],
].map(([tag, label]) => ({ tag: `10 CFR ${tag}`, label, group: "10 CFR Part 21" }));

export const CHECKLIST_TAGS: SectionTag[] = PART21_AUDIT_CHECKLIST.map(line => ({
  tag: `checklist:${line.id}`,
  label: `${line.id} ${line.question.length > 90 ? `${line.question.slice(0, 88)}…` : line.question}`,
  group: `Audit stage ${line.stage}: ${PART21_AUDIT_STAGES[line.stage]}`,
}));

export const ALL_SECTION_TAGS: SectionTag[] = [...REGULATION_TAGS, ...CHECKLIST_TAGS];

export function tagLabel(tag: string) {
  return ALL_SECTION_TAGS.find(t => t.tag === tag)?.label ?? tag;
}
