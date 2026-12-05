import { describe, expect, it, vi } from "vitest";

vi.mock("./graph-store", () => ({
  listAuditGraphProjection: async () => ({
    source: "mysql-database", ontologyVersion: "1.2.0", asOf: "2026-12-05T00:00:00Z",
    nodes: [
      { id: "n-f1", type: "Finding", label: "F-APEX-001 Postings incomplete", sourceRecordId: "F-APEX-001" },
      { id: "n-r1", type: "Requirement", label: "10 CFR 21.6 Posting requirements", sourceRecordId: "REQ-21.6" },
      { id: "n-e1", type: "Evidence", label: "Photo of shop notice board", sourceRecordId: "EVD-7" },
      { id: "n-s1", type: "Supplier", label: "Unrelated supplier", sourceRecordId: "SUP-9" },
      { id: "n-x1", type: "Gadget", label: "Not in the ontology, postings", sourceRecordId: "X-1" },
    ],
    edges: [
      { id: "e1", from: "n-f1", to: "n-r1", relation: "cites" },
      { id: "e2", from: "n-e1", to: "n-f1", relation: "supports" },
    ],
  }),
}));
vi.mock("./config-store", () => ({
  getControlledConfiguration: async () => ({ version: "1.2.0", payload: { classes: [{ id: "Finding" }, { id: "Requirement" }, { id: "Evidence" }, { id: "Supplier" }] } }),
}));

import { graphGrounding } from "./ai-trace";

describe("knowledge-graph grounding for AI answers", () => {
  it("picks the nodes the question is about, plus one hop, with a traversal proof", async () => {
    const g = await graphGrounding("AUD-1", "What did F-APEX-001 find about postings?", ["10 CFR 21.6"]);
    expect(g.available).toBe(true);
    const ids = g.nodes.map(n => n.id);
    expect(ids).toEqual(expect.arrayContaining(["n-f1", "n-r1", "n-e1"]));
    expect(ids).not.toContain("n-s1");
    expect(g.edges.map(e => e.id).sort()).toEqual(["e1", "e2"]);
    expect(g.traversalProof?.seedNodeIds).toContain("n-f1");
    expect(g.ontologyVersion).toBe("1.2.0");
  });
  it("marks a node whose type isn't an ontology class", async () => {
    const g = await graphGrounding("AUD-1", "postings", ["10 CFR 21.6"]);
    expect(g.nodes.find(n => n.id === "n-x1")?.inOntology).toBe(false);
    expect(g.nodes.find(n => n.id === "n-r1")?.inOntology).toBe(true);
  });
  it("says plainly when no audit is open", async () => {
    const g = await graphGrounding(undefined, "anything", []);
    expect(g.available).toBe(false);
    expect(g.reason).toMatch(/No audit open/);
  });
});
