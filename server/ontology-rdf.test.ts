import { describe, expect, it } from "vitest";
import { Parser } from "n3";
import { part21Ontology } from "../shared/ontology";
import { validateOntologyDefinition } from "./ontology-store";
import { graphToNTriples, loadOntologyAdditions, mergeOntology, ontologyToTurtle } from "./ontology-rdf";

describe("ontology v0.2.0", () => {
  const merged = mergeOntology(part21Ontology as any);
  it("keeps every existing class and relation and adds the Part 21 concepts", () => {
    validateOntologyDefinition(merged);
    for (const c of part21Ontology.classes) expect(merged.classes.some(x => x.id === c.id)).toBe(true);
    for (const r of part21Ontology.relations) expect(merged.relations.some(x => x.id === r.id)).toBe(true);
    for (const id of ["Part21Case", "Deviation", "Defect", "BasicComponent", "CommercialGradeItem", "Dedication", "DedicatingEntity", "NrcNotification", "RuleSetVersion"]) expect(merged.classes.some(x => x.id === id)).toBe(true);
    expect(merged.version).toBe(loadOntologyAdditions().version);
  });
  it("cites 10 CFR 21.3 for the definitions the proposed rule revises", () => {
    for (const id of ["BasicComponent", "CommercialGradeItem", "DedicatingEntity"]) {
      const c: any = merged.classes.find(x => x.id === id);
      expect(c.description).toMatch(/21\.3/);
      expect(c.properties.some((p: any) => p.name === "definitionVersion")).toBe(true);
    }
  });
  it("writes valid Turtle with subclasses and temporal flags", () => {
    const quads = new Parser().parse(ontologyToTurtle(merged));
    expect(quads.some(q => q.predicate.value.endsWith("#subClassOf") && q.subject.value.endsWith("BasicComponent") && q.object.value.endsWith("Product"))).toBe(true);
    expect(quads.some(q => q.subject.value.endsWith("judgedUnder") && q.predicate.value.endsWith("temporal") && q.object.value === "true")).toBe(true);
  });
  it("exports a graph as N-Triples with bitemporal assertions", () => {
    const nt = graphToNTriples("AUD 1", {
      asOf: "2026-12-06T00:00:00.000Z", effectiveAt: "2026-12-06T00:00:00.000Z", ontologyVersion: "0.2.0",
      nodes: [{ id: "F-1", type: "Finding", label: 'Weld "porosity"', payload: { severity: "High" } }, { id: "P-1", type: "Product", label: "Valve", payload: {} }],
      edges: [{ id: "E-1", from: "F-1", to: "P-1", relation: "about", payload: { validFrom: "2026-01-01T00:00:00.000Z" } }],
      temporalEvents: [{ id: "EV-1", entityId: "E-1", validFrom: "2026-01-01T00:00:00.000Z", validTo: null, recordedAt: "2026-01-02T00:00:00.000Z", operation: "linked" }],
    });
    const quads = new Parser({ format: "N-Triples" }).parse(nt);
    expect(quads.some(q => q.predicate.value.endsWith("#about"))).toBe(true);
    expect(quads.some(q => q.predicate.value.endsWith("#recordedAt"))).toBe(true);
    expect(quads.some(q => q.subject.value.includes("AUD%201"))).toBe(true);
  });
});
