import { PART21_RULES } from "../shared/part21-rules";
/**
 * Executable skill contract validation.
 *
 * A skill is not a document. At runtime the agent loads the governed payload, validates required
 * answers, dispatches an executable route, traverses the audit graph, resolves evidence, evaluates
 * policy where applicable, and stops at a human gate. Review or activation of a payload that cannot
 * do those things would create a decorative skill, so this validator is applied by configuration
 * governance before a skill revision can be approved or activated.
 */

type SkillQuestion = {
  id: string;
  prompt: string;
  input: string;
  required: boolean;
  options?: string[];
};

const REQUIRED_STRINGS = [
  "id",
  "name",
  "purpose",
  "description",
  "phase",
  "domain",
  "humanGate",
  "completionSignal",
  "agent",
  "route",
  "skillContract",
] as const;

const ARRAY_FIELDS = ["part21Sections", "appendixBCriteria", "regulatoryRefs", "requiredEvidence"] as const;

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Skill contract field ${field} must be a non-empty string.`);
  return value.trim();
}

function stringArray(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) {
    throw new Error(`Skill contract field ${field} must be an array of non-empty strings.`);
  }
  return value.map(item => item.trim());
}

export function validateSkillContractPayload(payload: unknown, executableRoutes: readonly string[]): {
  id: string;
  route: string;
  questionCount: number;
  requiredEvidence: string[];
} {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("A skill payload must be a JSON object.");
  const skill = payload as Record<string, unknown>;
  for (const field of REQUIRED_STRINGS) requiredString(skill[field], field);

  const id = String(skill.id).trim();
  const route = String(skill.route).trim();
  if (!executableRoutes.includes(route)) {
    throw new Error(`Skill route ${route} has no executable handler. Deploy the handler before approving or activating this revision; a governed skill cannot be decorative.`);
  }

  // A skill may cite only rules the application actually enforces (block or flag). A rule that is
  // only guidance can't be presented as a check, so the skill can't be activated with it.
  if (skill.enforcedRules !== undefined) {
    const ids = stringArray(skill.enforcedRules, "enforcedRules");
    for (const ruleId of ids) {
      const rule = PART21_RULES.find(r => r.id === ruleId);
      if (!rule) throw new Error(`Skill ${id} cites rule ${ruleId}, which isn't in the Part 21 rules catalog.`);
      if (rule.enforcement === "guide") throw new Error(`Skill ${id} cites rule ${ruleId} as enforced, but the application only guides it.`);
    }
  }
  if (!Array.isArray(skill.questions) || !skill.questions.length) {
    throw new Error("Skill contract field questions must contain at least one question.");
  }
  const questionIds = new Set<string>();
  const questions: SkillQuestion[] = skill.questions.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`Skill question ${index + 1} must be an object.`);
    const question = item as Record<string, unknown>;
    const questionId = requiredString(question.id, `questions[${index}].id`);
    if (questionIds.has(questionId)) throw new Error(`Skill question id ${questionId} is duplicated; question ids must be unique because they key answers, evidence and execution traces.`);
    questionIds.add(questionId);
    const prompt = requiredString(question.prompt, `questions[${index}].prompt`);
    const input = requiredString(question.input, `questions[${index}].input`);
    if (typeof question.required !== "boolean") throw new Error(`Skill question ${questionId} must declare required as true or false.`);
    const options = question.options === undefined ? [] : stringArray(question.options, `questions[${index}].options`);
    if ((input === "choice" || input === "checklist") && !options.length) {
      throw new Error(`Skill question ${questionId} uses input ${input} but declares no options.`);
    }
    return { id: questionId, prompt, input, required: question.required, ...(options.length ? { options } : {}) };
  });

  for (const field of ARRAY_FIELDS) stringArray(skill[field], field);
  return { id, route, questionCount: questions.length, requiredEvidence: stringArray(skill.requiredEvidence, "requiredEvidence") };
}

/**
 * The audit phase guide is a controlled method document, not a runtime skill. It is deliberately
 * excluded from the executable skill contract because it has no route, agent question set or human
 * gate of its own; the phase skills carry those. It still needs a real schema and a qualified owner
 * review, so this validator checks the ordered phases and the Part 21 / Appendix B bindings that
 * downstream baseline and method code rely on.
 */
export function validatePhaseGuidePayload(payload: unknown): { name: string; phaseCount: number } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("A phase-guide payload must be a JSON object.");
  const guide = payload as Record<string, unknown>;
  const name = requiredString(guide.name, "name");
  requiredString(guide.description, "description");
  stringArray(guide.part21Sections, "part21Sections");
  stringArray(guide.appendixBCriteria, "appendixBCriteria");
  const phases = Object.entries(guide)
    .filter(([key]) => /^\d+$/.test(key))
    .sort(([a], [b]) => Number(a) - Number(b));
  if (!phases.length) throw new Error("The phase guide must contain at least one ordered phase.");
  for (const [key, value] of phases) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Phase ${key} must be an object.`);
    const phase = value as Record<string, unknown>;
    requiredString(phase.id, `phases[${key}].id`);
    requiredString(phase.label, `phases[${key}].label`);
    requiredString(phase.short, `phases[${key}].short`);
    requiredString(phase.description, `phases[${key}].description`);
  }
  return { name, phaseCount: phases.length };
}
