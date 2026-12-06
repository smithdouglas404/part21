/**
 * The ontology and the knowledge graph as RDF.
 *
 * - The ontology is written as OWL in Turtle: classes (with rdfs:subClassOf), object properties
 *   (domain, range, whether they are temporal) and datatype properties.
 * - An audit's graph is written as triples (N-Triples or Turtle). Every relationship appears twice:
 *   as a plain triple (subject, predicate, object) for ordinary queries, and as an assertion record
 *   carrying its valid time and recorded time, so the bitemporal history survives the export.
 *   The export takes the same asOf / effectiveAt arguments as the graph screen.
 *
 * IRIs are URNs (urn:part21-assurance:...), not web addresses, so they never point at a particular
 * installation and stay stable when the app moves.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { OntologyDefinition } from "./ontology-store";

export const ONT = "urn:part21-assurance:ontology#";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const RDFS = "http://www.w3.org/2000/01/rdf-schema#";
const OWL = "http://www.w3.org/2002/07/owl#";
const XSD = "http://www.w3.org/2001/XMLSchema#";

type ClassDef = { id: string; label?: string; description?: string; subClassOf?: string; properties?: { name: string; type: string; required?: boolean }[] };
type RelDef = { id: string; from: string; to: string; label?: string; temporal?: boolean; inverse?: string };
export type FullOntology = OntologyDefinition & { classes: ClassDef[]; relations: RelDef[]; source?: string; summary?: string };

/** All bundled ontology additions, oldest first, combined: version and summary come from the newest. */
export function loadOntologyAdditions(): { version: string; summary: string; classes: ClassDef[]; relations: RelDef[] } {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = [path.resolve(here, "../content"), path.resolve(here, "content"), path.resolve(process.cwd(), "content")].find(d => fs.existsSync(d) && fs.readdirSync(d).some(f => /^part21-ontology-additions\.v[\d.]+\.json$/.test(f)));
  if (!dir) throw new Error("The ontology additions (content/part21-ontology-additions.v*.json) aren't in this build. Rebuild with the content folder.");
  const num = (f: string) => f.match(/v([\d.]+)\.json$/)![1].split(".").map(Number);
  const files = fs.readdirSync(dir).filter(f => /^part21-ontology-additions\.v[\d.]+\.json$/.test(f)).sort((a, b) => { const x = num(a), y = num(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; });
  const parts = files.map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const last = parts[parts.length - 1];
  return { version: last.version, summary: last.summary, classes: parts.flatMap(p => p.classes), relations: parts.flatMap(p => p.relations) };
}

export function mergeOntology(active: FullOntology, additions = loadOntologyAdditions()): FullOntology {
  const classIds = new Set(active.classes.map(c => c.id.toLowerCase()));
  const relationIds = new Set(active.relations.map(r => r.id));
  return {
    ...active,
    version: additions.version,
    summary: additions.summary,
    classes: [...active.classes, ...additions.classes.filter(c => !classIds.has(c.id.toLowerCase()))],
    relations: [...active.relations, ...additions.relations.filter(r => !relationIds.has(r.id))],
  };
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
const local = (s: string) => encodeURIComponent(s).replace(/[!'()*.~-]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const xsdFor = (t: string) => t === "date" ? `${XSD}dateTime` : t === "number" ? `${XSD}decimal` : t === "boolean" ? `${XSD}boolean` : `${XSD}string`;

export function ontologyToTurtle(o: FullOntology): string {
  const out: string[] = [
    `@prefix p21: <${ONT}> .`, `@prefix rdf: <${RDF}> .`, `@prefix rdfs: <${RDFS}> .`, `@prefix owl: <${OWL}> .`, `@prefix xsd: <${XSD}> .`, "",
    `<urn:part21-assurance:ontology> a owl:Ontology ;`,
    `  owl:versionInfo "${esc(String(o.version ?? ""))}" ;`,
    `  rdfs:comment "${esc(String((o as any).summary ?? (o as any).source ?? "Part 21 assurance ontology"))}" .`, "",
    `p21:temporal a owl:AnnotationProperty ; rdfs:comment "true when the relationship has valid-time history (bitemporal graph)" .`,
    `p21:validFrom a owl:DatatypeProperty ; rdfs:range xsd:dateTime .`,
    `p21:validTo a owl:DatatypeProperty ; rdfs:range xsd:dateTime .`,
    `p21:recordedAt a owl:DatatypeProperty ; rdfs:range xsd:dateTime .`,
    `p21:Assertion a owl:Class ; rdfs:comment "A relationship with its valid time and recorded time." .`, "",
  ];
  const datatypeProps = new Map<string, Set<string>>();
  for (const c of o.classes) {
    const lines = [`p21:${local(c.id)} a owl:Class`];
    if (c.label) lines.push(`rdfs:label "${esc(c.label)}"`);
    if (c.description) lines.push(`rdfs:comment "${esc(c.description)}"`);
    if (c.subClassOf) lines.push(`rdfs:subClassOf p21:${local(c.subClassOf)}`);
    out.push(`${lines.join(" ;\n  ")} .`);
    for (const p of c.properties ?? []) {
      if (!datatypeProps.has(p.name)) datatypeProps.set(p.name, new Set());
      datatypeProps.get(p.name)!.add(`${c.id}|${p.type}`);
    }
  }
  out.push("");
  for (const r of o.relations) {
    out.push(`p21:${local(r.id)} a owl:ObjectProperty ;\n  rdfs:label "${esc(r.label ?? r.id)}" ;\n  rdfs:domain p21:${local(r.from)} ;\n  rdfs:range p21:${local(r.to)} ;\n  p21:temporal ${r.temporal ? "true" : "false"}${r.inverse ? ` ;\n  owl:inverseOf p21:${local(r.inverse)}` : ""} .`);
  }
  out.push("");
  for (const [name, uses] of datatypeProps) {
    const types = [...new Set([...uses].map(u => u.split("|")[1]))];
    out.push(`p21:prop_${local(name)} a owl:DatatypeProperty ; rdfs:label "${esc(name)}"${types.length === 1 ? ` ; rdfs:range <${xsdFor(types[0])}>` : ""} .`);
  }
  return out.join("\n") + "\n";
}

type Node = { id: string; type: string; label?: string; payload?: Record<string, unknown> };
type Edge = { id: string; from: string; to: string; relation: string; payload?: Record<string, unknown> };
type Event = { id: string; entityId: string; validFrom: string; validTo: string | null; recordedAt: string; operation?: string };

function literal(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return `"${value}"^^<${XSD}boolean>`;
  if (typeof value === "number" && Number.isFinite(value)) return `"${value}"^^<${XSD}decimal>`;
  if (typeof value === "string") return /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) ? `"${value}"^^<${XSD}dateTime>` : `"${esc(value)}"`;
  return null;
}

/** N-Triples lines for an audit's graph projection (already scoped and time-filtered by the graph store). */
export function graphToNTriples(auditId: string, projection: { nodes: Node[]; edges: Edge[]; temporalEvents?: Event[]; asOf: string; effectiveAt: string; ontologyVersion?: string }): string {
  const base = `urn:part21-assurance:audit:${local(auditId)}:`;
  const iri = (id: string) => `<${base}${local(id)}>`;
  const lines: string[] = [];
  const t = (s: string, p: string, o: string) => lines.push(`${s} <${p}> ${o} .`);
  const graphIri = `<${base}graph>`;
  t(graphIri, `${RDF}type`, `<${ONT}GraphExport>`);
  t(graphIri, `${ONT}asOf`, `"${projection.asOf}"^^<${XSD}dateTime>`);
  t(graphIri, `${ONT}effectiveAt`, `"${projection.effectiveAt}"^^<${XSD}dateTime>`);
  if (projection.ontologyVersion) t(graphIri, `${ONT}ontologyVersion`, `"${esc(projection.ontologyVersion)}"`);
  for (const n of projection.nodes) {
    const s = iri(n.id);
    t(s, `${RDF}type`, `<${ONT}${local(n.type)}>`);
    if (n.label) t(s, `${RDFS}label`, `"${esc(n.label)}"`);
    for (const [k, v] of Object.entries(n.payload ?? {})) { const lit = literal(v); if (lit && k.length < 60) t(s, `${ONT}prop_${local(k)}`, lit); }
  }
  const eventsBy = new Map<string, Event[]>();
  for (const e of projection.temporalEvents ?? []) eventsBy.set(e.entityId, [...(eventsBy.get(e.entityId) ?? []), e]);
  for (const e of projection.edges) {
    t(iri(e.from), `${ONT}${local(e.relation)}`, iri(e.to));
    const a = iri(`assertion/${e.id}`);
    t(a, `${RDF}type`, `<${ONT}Assertion>`);
    t(a, `${RDF}subject`, iri(e.from)); t(a, `${RDF}predicate`, `<${ONT}${local(e.relation)}>`); t(a, `${RDF}object`, iri(e.to));
    const p = e.payload ?? {};
    const ev = (eventsBy.get(e.id) ?? [])[0];
    const validFrom = (p.validFrom ?? p.effectiveFrom ?? ev?.validFrom) as string | undefined;
    const validTo = (p.validTo ?? p.effectiveTo ?? ev?.validTo) as string | undefined | null;
    const recordedAt = (ev?.recordedAt ?? p.recordedAt) as string | undefined;
    if (validFrom) t(a, `${ONT}validFrom`, `"${esc(String(validFrom))}"^^<${XSD}dateTime>`);
    if (validTo) t(a, `${ONT}validTo`, `"${esc(String(validTo))}"^^<${XSD}dateTime>`);
    if (recordedAt) t(a, `${ONT}recordedAt`, `"${esc(String(recordedAt))}"^^<${XSD}dateTime>`);
  }
  for (const ev of projection.temporalEvents ?? []) {
    const s = iri(`event/${ev.id}`);
    t(s, `${RDF}type`, `<${ONT}TemporalEvent>`);
    t(s, `${ONT}eventAbout`, iri(ev.entityId));
    if (ev.operation) t(s, `${ONT}operation`, `"${esc(ev.operation)}"`);
    t(s, `${ONT}validFrom`, `"${ev.validFrom}"^^<${XSD}dateTime>`);
    if (ev.validTo) t(s, `${ONT}validTo`, `"${ev.validTo}"^^<${XSD}dateTime>`);
    t(s, `${ONT}recordedAt`, `"${ev.recordedAt}"^^<${XSD}dateTime>`);
  }
  return lines.join("\n") + "\n";
}

/**
 * Part 21 cases as triples, typed by the ontology 0.2.0 classes: the case, its evaluation and
 * determination, interim report, notifications, statutory deadlines (with their citations) and the
 * rule sets it was opened, judged and closed under. Built from the case records themselves, so it
 * works whether or not the knowledge graph has been populated.
 */
export function casesToNTriples(auditId: string, cases: any[], schedules: Map<string, { id: string; label: string; citation?: string; dueAt: string | null; status: string }[]>): string {
  const base = `urn:part21-assurance:audit:${local(auditId)}:`;
  const iri = (id: string) => `<${base}${local(id)}>`;
  const P = (p: string) => `<${ONT}${p}>`;
  const lines: string[] = [];
  const t = (s: string, p: string, o: string) => lines.push(`${s} ${p} ${o} .`);
  const lit = (v: unknown) => literal(v) ?? `"${esc(String(v))}"`;
  const type = `<${RDF}type>`;
  for (const c of cases) {
    const cs = iri(`case/${c.caseId}`);
    t(cs, type, P("Part21Case"));
    t(cs, `<${RDFS}label>`, lit(c.title ?? c.caseId));
    t(cs, P("prop_identifier"), lit(c.caseId));
    if (c.discovery?.documentedAt) t(cs, P("prop_openedAt"), lit(c.discovery.documentedAt));
    if (c.closure?.closedAt) t(cs, P("prop_closedAt"), lit(c.closure.closedAt));
    t(cs, P("prop_status"), lit(c.closure ? "closed" : "open"));
    if (c.findingId) t(cs, P("raisedFrom"), iri(c.findingId));
    const dev = iri(`deviation/${c.caseId}`);
    t(cs, P("concernsDeviation"), dev); t(dev, type, P("Deviation"));
    if (c.discovery?.documentedAt) t(dev, P("prop_documentedAt"), lit(c.discovery.documentedAt));
    if (c.evaluation) {
      const ev = iri(`evaluation/${c.caseId}`);
      t(cs, P("evaluatedIn"), ev); t(ev, type, P("Evaluation"));
      if (c.evaluation.completedAt) t(ev, P("prop_completedAt"), lit(c.evaluation.completedAt));
      if (c.evaluation.outcome) t(ev, P("prop_outcome"), lit(c.evaluation.outcome));
      if (c.evaluation.decisionId) {
        const d = iri(`determination/${c.evaluation.decisionId}`);
        t(cs, P("decidedBy"), d); t(d, type, P("Determination")); t(d, P("prop_outcome"), lit(c.evaluation.outcome));
        if (c.evaluation.reviewerPersonId) t(d, P("signedBy"), iri(`person/${c.evaluation.reviewerPersonId}`));
        if (c.evaluation.outcome === "reportable") { const df = iri(`defect/${c.caseId}`); t(d, P("identifiesDefect"), df); t(df, type, P("Defect")); }
      }
    }
    if (c.interim?.issuedAt) { const ir = iri(`interim/${c.caseId}`); t(cs, P("hasInterimReport"), ir); t(ir, type, P("InterimReport")); t(ir, P("prop_issuedAt"), lit(c.interim.issuedAt)); }
    for (const [i, tr] of (c.transmissions ?? []).entries()) {
      const n = iri(`notification/${c.caseId}/${i}`);
      t(cs, P("reportedTo"), n); t(n, type, P("NrcNotification")); t(n, P("prop_notificationType"), lit(tr.branch)); t(n, P("prop_transmittedAt"), lit(tr.transmittedAt));
    }
    if (c.supplier?.notifiedAt) { const pn = iri(`purchaser-notice/${c.caseId}`); t(cs, P("notifiedPurchaser"), pn); t(pn, type, P("PurchaserNotification")); t(pn, P("prop_notifiedAt"), lit(c.supplier.notifiedAt)); }
    for (const d of schedules.get(c.caseId) ?? []) {
      const dl = iri(`deadline/${c.caseId}/${d.id}`);
      t(cs, P("hasDeadline"), dl); t(dl, type, P("Deadline")); t(dl, `<${RDFS}label>`, lit(d.label)); t(dl, P("prop_status"), lit(d.status));
      if (d.citation) t(dl, P("prop_citation"), lit(d.citation));
      if (d.dueAt) t(dl, P("prop_dueAt"), lit(d.dueAt));
    }
    for (const [rel, ref] of [["openedUnder", c.ruleSet?.atOpen], ["judgedUnder", c.ruleSet?.inForce], ["closedUnder", c.ruleSet?.atClose]] as const) {
      if (!ref?.id) continue;
      const rs = `<urn:part21-assurance:ruleset:${local(ref.id)}>`;
      t(cs, P(rel), rs); t(rs, type, P("RuleSetVersion")); t(rs, P("prop_sha256"), lit(ref.sha256)); t(rs, P("prop_engine"), lit(ref.engine));
      if (ref.regulation?.snapshotId) { const sn = `<urn:part21-assurance:ecfr-snapshot:${local(ref.regulation.snapshotId)}>`; t(rs, P("includesSnapshot"), sn); t(sn, type, P("RegulatorySnapshot")); t(sn, P("prop_sourceAsOf"), lit(ref.regulation.sourceAsOf)); }
    }
  }
  return lines.join("\n") + (lines.length ? "\n" : "");
}
