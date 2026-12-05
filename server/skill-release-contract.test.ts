import { describe, expect, it } from "vitest";
import { nuclearPart21Skills } from "../shared/nuclear-skills";
import { validateSkillContractPayload } from "./skill-contract";
import { getExecutableSkillRoutes } from "./agentkit";

// A new skill in the release has no approved version to inherit fields from, so it must pass
// the activation contract on its own. (Updated skills keep fields like description from the
// approved version they replace.)
describe("every skill in the release passes the activation contract", () => {
  const routes = getExecutableSkillRoutes();
  for (const skill of nuclearPart21Skills) {
    it(skill.id, () => {
      expect(() => validateSkillContractPayload(skill as any, routes)).not.toThrow();
    });
  }
});
