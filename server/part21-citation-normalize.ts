import { listSourceSnapshots } from "./regulatory-source";
import { nuclearPart21Skills } from "../shared/nuclear-skills";

/**
 * Citation normalization for the skill library.
 *
 * A skill citation is a claim about a paragraph. This module resolves each
 * claim against the ingested eCFR snapshot and reports one of four outcomes:
 * exact, narrower-than-provision (the cited paragraph is not separately
 * published, so the closest published ancestor is named), external (a rule
 * outside Part 21 that the skill correctly invokes), or unresolved.
 *
 * Nothing here manufactures a provision. An unresolved claim stays unresolved
 * and blocks the skill from being presented as citation-verified.
 */

export const EXTERNAL_REFERENCES = [
  { ref: "10 CFR 50.55(e)", canonical: "10 CFR 50.55(e)", kind: "external", title: "Conditions of construction permits, early site permits, combined licenses, and manufacturing licenses; reporting of defects and noncompliance", source: "10 CFR Part 50", label: "External rule, not Part 21", why: "The licensee reporting interface that sits beside Part 21 supplier notifications." },
  { ref: "10 CFR 50.72", canonical: "10 CFR 50.72", kind: "external", title: "Immediate notification requirements for operating nuclear power reactors", source: "10 CFR Part 50", label: "External rule, not Part 21", why: "A separate immediate-notification clock; it must not be confused with the Part 21 two-day notification." },
  { ref: "10 CFR 50.73", canonical: "10 CFR 50.73", kind: "external", title: "Licensee event report system", source: "10 CFR Part 50", label: "External rule, not Part 21", why: "A separate licensee event report obligation." },
  { ref: "10 CFR 53.605", canonical: "10 CFR 53.605", kind: "external", title: "Reporting requirements for nuclear power reactors", source: "10 CFR Part 53", label: "External rule, not Part 21", why: "Part 53 reporting interface for advanced reactors; not a Part 21 paragraph." },
  { ref: "10 CFR 50.7", canonical: "10 CFR 50.7", kind: "external", title: "Employee protection", source: "10 CFR Part 50", label: "External rule, not Part 21", why: "Employee protection is a Part 50 obligation, not a Part 21 paragraph." },
  { ref: "RG 1.164", canonical: "RG 1.164", kind: "guidance", title: "An approach for commercial-grade dedication", source: "NRC Regulatory Guide", label: "Guidance, not regulation", why: "Guidance describes an acceptable approach; it does not create a Part 21 duty." },
  { ref: "RG 1.234", canonical: "RG 1.234", kind: "guidance", title: "Guidance for evaluating deviations and reporting defects", source: "NRC Regulatory Guide", label: "Guidance, not regulation", why: "Guidance supports an evaluation; it is not a provision of Part 21." },
] as const;

export const NOTIFICATION_AND_RECORDS_PARAGRAPHS = [
  "10 CFR 21.2(c)",
  "10 CFR 21.21(d)(1)",
  "10 CFR 21.21(d)(2)",
  "10 CFR 21.21(d)(3)",
  "10 CFR 21.21(d)(4)",
  "10 CFR 21.51(a)(1)",
  "10 CFR 21.51(a)(2)",
  "10 CFR 21.51(a)(3)",
  "10 CFR 21.51(a)(4)",
  "10 CFR 21.51(b)",
] as const;

type Provision = { id?: string; citation?: string; heading?: string; kind?: string; text?: string; parentId?: string };

function clean(value: unknown) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*§\s*/g, " ")
    .replace(/^10\s*CFR\s+/i, "10 CFR ")
    .replace(/\s+\(/g, "(")
    .trim();
}

function exactKey(value: string) {
  return clean(value).toLowerCase();
}

function ancestorCandidates(citation: string) {
  const candidates: string[] = [];
  let value = citation;
  // Peel trailing parentheticals one at a time: (d)(4)(ix) -> (d)(4) -> (d) -> section.
  while (/\([^()]+\)\s*$/.test(value)) {
    value = value.replace(/\([^()]+\)\s*$/, "").trim();
    candidates.push(value);
  }
  return candidates;
}

export function normalizeCitation(raw: string, provisions: Provision[]) {
  let requested = clean(raw);
  if (!requested) return { requested: raw, status: "unresolved" as const, reason: "Empty citation." };
  // The skill pack uses the short form "10 CFR 50 Appendix B I"; the ingested
  // snapshot publishes "10 CFR Part 50 Appendix B, Criterion I".
  const freeTextPart21 = requested.match(/^(10 CFR 21\.\d+)\s+(definitions?|scope|purpose)\b/i);
  if (freeTextPart21) requested = freeTextPart21[1];
  const appendix = requested.match(/^10 CFR (?:Part )?50 Appendix B,?\s*(?:Criterion\s*)?([IVX]+)$/i);
  if (appendix) requested = `10 CFR Part 50 Appendix B, Criterion ${appendix[1].toUpperCase()}`;
  const external = EXTERNAL_REFERENCES.find(item => exactKey(item.ref) === exactKey(requested));
  if (external) return { requested, status: "external" as const, canonical: external.ref, external, reason: "External rule; labelled as external, not counted as a Part 21 provision." };

  const byCitation = new Map<string, Provision>();
  const byId = new Map<string, Provision>();
  for (const provision of provisions) {
    if (provision.citation) byCitation.set(exactKey(provision.citation), provision);
    if (provision.id) byId.set(exactKey(provision.id), provision);
  }
  const exact = byCitation.get(exactKey(requested)) ?? byId.get(exactKey(requested));
  if (exact) return { requested, status: "exact" as const, canonical: clean(exact.citation ?? exact.id ?? requested), provisionId: exact.id ?? null, heading: exact.heading ?? null, text: exact.text ?? null, reason: "Exact paragraph present in the ingested snapshot." };

  for (const candidate of ancestorCandidates(requested)) {
    const ancestor = byCitation.get(exactKey(candidate));
    if (ancestor) {
      return {
        requested,
        status: "narrower-than-provision" as const,
        canonical: clean(ancestor.citation ?? ancestor.id ?? candidate),
        provisionId: ancestor.id ?? null,
        heading: ancestor.heading ?? null,
        text: ancestor.text ?? null,
        reason: `The snapshot does not publish ${requested} as a separate provision; the closest published ancestor is ${clean(ancestor.citation ?? candidate)}.`,
      };
    }
  }
  return { requested, status: "unresolved" as const, reason: "No exact provision or published ancestor exists in the ingested snapshot. Do not present this citation as verified." };
}

export async function normalizePart21Citations(auditId: string) {
  const snapshots = [...(await listSourceSnapshots("ecfr-part-21")), ...(await listSourceSnapshots("ecfr-part-50-appendix-b"))];
  const part21 = snapshots.find(snapshot => String(snapshot.sourceId).includes("part-21")) ?? snapshots[0];
  const appendixB = snapshots.find(snapshot => String(snapshot.sourceId).includes("appendix-b"));
  const part21Provisions = ((part21?.provisions ?? []) as Provision[]);
  const appendixProvisions = ((appendixB?.provisions ?? []) as Provision[]);

  const skills = nuclearPart21Skills.map(skill => {
    const externalRefs = ((skill as any).externalRefs ?? []).map((item: any) => typeof item === "string" ? item : String(item?.reference ?? "")).filter(Boolean);
    const resolveRef = (ref: string) => normalizeCitation(String(ref), /appendix\s*b/i.test(String(ref)) ? appendixProvisions : part21Provisions);
    const refs = [...new Set([...(skill as any).regulatoryRefs ?? [], ...externalRefs])].map(resolveRef);
    const appendixRefs = [
      ...((skill as any).appendixBRefs ?? []),
      ...((skill as any).appendixBCriteria ?? []).map((criterion: string) => `10 CFR 50 Appendix B ${criterion}`),
    ].map(resolveRef);
    const all = [...refs, ...appendixRefs];
    return {
      skillId: skill.id,
      name: skill.name,
      domain: (skill as any).domain ?? null,
      references: all,
      totals: {
        total: all.length,
        exact: all.filter(item => item.status === "exact").length,
        narrower: all.filter(item => item.status === "narrower-than-provision").length,
        external: all.filter(item => item.status === "external").length,
        unresolved: all.filter(item => item.status === "unresolved").length,
      },
      citationVerified: all.length > 0 && all.every(item => item.status !== "unresolved"),
    };
  });

  const notificationParagraphs = NOTIFICATION_AND_RECORDS_PARAGRAPHS.map(ref => normalizeCitation(ref, part21Provisions));
  const externalInUse = EXTERNAL_REFERENCES.map(item => ({ ...item, presentInSkills: skills.some(skill => skill.references.some(ref => ref.status === "external" && exactKey(String(ref.requested)) === exactKey(item.ref))) }));
  const totals = skills.reduce((acc, skill) => ({
    references: acc.references + skill.totals.total,
    exact: acc.exact + skill.totals.exact,
    narrower: acc.narrower + skill.totals.narrower,
    external: acc.external + skill.totals.external,
    unresolved: acc.unresolved + skill.totals.unresolved,
  }), { references: 0, exact: 0, narrower: 0, external: 0, unresolved: 0 });

  return {
    source: "ingested-ecfr-snapshots+shared-skill-library",
    auditId,
    snapshots: snapshots.map(snapshot => ({ id: snapshot.id, sourceId: snapshot.sourceId, sourceAsOf: snapshot.sourceAsOf, provisions: (snapshot.provisions ?? []).length })),
    totals,
    accountedPercent: totals.references ? Math.round(((totals.exact + totals.narrower + totals.external) / totals.references) * 100) : 0,
    skills,
    notificationParagraphs,
    externalReferences: externalInUse,
    note: "A narrower citation is mapped to its published ancestor and is not counted as an exact paragraph. External rules are labelled, never counted as Part 21 provisions. Unresolved citations block citation verification.",
    humanReviewRequired: true,
  };
}
