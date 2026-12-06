import { describe, expect, it } from "vitest";
import { resultContent } from "./mcp-protocol";
import { CASE_TOOL_NAMES } from "./part21-case-tools";

describe("case tool results for Dify", () => {
  it("answers case tools in text only, so a flow can branch on the text", () => {
    for (const name of CASE_TOOL_NAMES) {
      const r: any = resultContent({ outcome: "reportable", group: "officer_routing" }, false, name);
      expect(r.structuredContent, name).toBeUndefined();
      expect(r.content[0].text).toContain('"outcome": "reportable"');
    }
  });
  it("keeps structured content for other tools", () => {
    expect((resultContent({ a: 1 }, false, "search_entities") as any).structuredContent).toEqual({ a: 1 });
  });
});
