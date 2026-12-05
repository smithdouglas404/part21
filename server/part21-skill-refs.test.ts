import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { nuclearPart21Skills } from "../shared/nuclear-skills";
import { PART21_AUDIT_CHECKLIST } from "../shared/part21-audit-checklist";
import { PART21_KNOWLEDGE } from "../shared/part21-knowledge";

const text = readFileSync(resolve(__dirname, "../docs/fixtures/ecfr-10cfr21-2026-11-09.txt"), "utf8");
function section(id: string) {
  const start = text.indexOf(`§ ${id} `);
  if (start < 0) return null;
  const next = text.indexOf("\n§ 21.", start + 5);
  return text.slice(start, next < 0 ? undefined : next);
}

describe("Part 21 references in the skill pack exist in the regulation", () => {
  const checklistRefs = PART21_AUDIT_CHECKLIST.flatMap(line => line.clause.split(";").map(part => part.trim()))
    .map(part => part.match(/^(?:10 CFR )?(21\.\d+(?:\([a-z0-9]+\))*)/)?.[1])
    .filter((ref): ref is string => Boolean(ref))
    .map(ref => `10 CFR ${ref}`);
  const refs = [...new Set([...nuclearPart21Skills.flatMap(s => s.regulatoryRefs ?? []), ...checklistRefs, ...PART21_KNOWLEDGE.flatMap(entry => entry.citations)].filter(r => /^10 CFR 21\.\d+/.test(r)))];
  for (const ref of refs) {
    it(ref, () => {
      const m = ref.match(/^10 CFR (21\.\d+)((?:\([a-z0-9]+\))*)/)!;
      const body = section(m[1]);
      expect(body, `${m[1]} section`).not.toBeNull();
      // Every paragraph label in the reference appears, in order, in that section.
      let at = 0;
      for (const label of m[2].match(/\([a-z0-9]+\)/g) ?? []) {
        const found = body!.indexOf(label, at);
        expect(found, `${ref}: ${label}`).toBeGreaterThanOrEqual(0);
        at = found;
      }
    });
  }
});
