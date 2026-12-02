import { describe, expect, it } from "vitest";
import { regulatoryGraphStatus, assertRegulatoryProjectionAllowed, regulationNodeId, provisionNodeId, regulatoryProjectionReadiness } from "./regulatory-graph";
import type { ControlledOntology } from "./ontology-store";

function ontology(relations: any[], classes = ["Finding", "Regulation"]): ControlledOntology {
  return {
    kind: "ontology", configId: "part21-assurance-ontology", version: "test", sourceSha256: "a".repeat(64),
    status: "active", approvedBy: "reviewer", approvedAt: "2026-11-01T00:00:00.000Z",
    payload: { version: "test", classes: classes.map(id => ({ id })), relations },
  } as unknown as ControlledOntology;
}

describe("regulatory graph gate", () => {
  it("reports projection active when the approved ontology admits every required class and relation", () => {
    const readiness = regulatoryProjectionReadiness({
      activeClasses: ["Regulation", "Provision", "Requirement", "Obligation"],
      activeRelations: ["Finding->Provision:cites", "Provision->Regulation:partOf", "Requirement->Provision:derivedFrom", "Obligation->Provision:implements"],
      draftClasses: ["Regulation", "Provision", "Requirement", "Obligation"],
      draftRelations: ["Finding->Provision:cites", "Provision->Regulation:partOf", "Requirement->Provision:derivedFrom", "Obligation->Provision:implements"],
    });
    expect(readiness.canProject).toBe(true);
    expect(readiness.projectionStatus).toBe("active");
    expect(readiness.reason).toBeNull();
    expect(readiness.humanReviewScope).toBe("finding-disposition-and-notification");
  });
  it("names the exact missing active classes and relations when projection is blocked", () => {
    const readiness = regulatoryProjectionReadiness({
      activeClasses: ["Regulation"],
      activeRelations: [],
      draftClasses: ["Regulation", "Provision", "Requirement", "Obligation"],
      draftRelations: ["Finding->Provision:cites"],
    });
    expect(readiness.canProject).toBe(false);
    expect(readiness.projectionStatus).toBe("blocked");
    expect(readiness.reason).toContain("Provision");
    expect(readiness.reason).toContain("Finding->Provision:cites");
    expect(readiness.humanReviewScope).toBe("ontology-activation");
  });
  it("blocks projection when the ontology has no citation relation", () => {
    const status = regulatoryGraphStatus(ontology([{ id: "about", from: "Finding", to: "Product" }]));
    expect(status.regulationClass).toBe(true);
    expect(status.citationRelation).toBeNull();
    expect(status.canProject).toBe(false);
    expect(() => assertRegulatoryProjectionAllowed(ontology([]))).toThrow(/governed ontology revision is required/);
  });
  it("blocks projection when the Regulation class is absent", () => {
    const status = regulatoryGraphStatus(ontology([{ id: "cites", from: "Finding", to: "Regulation" }], ["Finding"]));
    expect(status.regulationClass).toBe(false);
    expect(status.canProject).toBe(false);
  });
  it("permits projection when both class and relation are declared", () => {
    const active = ontology([{ id: "cites", from: "Finding", to: "Regulation" }]);
    expect(regulatoryGraphStatus(active)).toMatchObject({ regulationClass: true, citationRelation: "cites", canProject: true });
    expect(assertRegulatoryProjectionAllowed(active).citationRelation).toBe("cites");
  });
  it("names regulation nodes deterministically", () => {
    expect(regulationNodeId("s21", "10-cfr:part-21:21.21:a:1")).toBe("regulation:s21:10-cfr:part-21:21.21:a:1");
  });
  it("permits paragraph-level projection only when Finding→Provision and Provision→Regulation both exist", () => {
    const paragraph = ontology(
      [
        { id: "cites", from: "Finding", to: "Provision" },
        { id: "partOf", from: "Provision", to: "Regulation" },
      ],
      ["Finding", "Regulation", "Provision"],
    );
    expect(regulatoryGraphStatus(paragraph)).toMatchObject({
      provisionClass: true,
      projectionMode: "provision",
      citationRelation: "cites",
      parentRelation: "partOf",
      canProject: true,
    });
    const missingParent = ontology([{ id: "cites", from: "Finding", to: "Provision" }], ["Finding", "Regulation", "Provision"]);
    expect(regulatoryGraphStatus(missingParent).canProject).toBe(false);
    expect(regulatoryGraphStatus(missingParent).reason).toContain("Provision→Regulation");
  });
  it("names provision nodes deterministically and keeps them distinct from regulation nodes", () => {
    expect(provisionNodeId("s21", "10-cfr:21.21(a)(3)")).toBe("provision:s21:10-cfr:21.21(a)(3)");
    expect(provisionNodeId("s21", "p")).not.toBe(regulationNodeId("s21", "p"));
  });
});
