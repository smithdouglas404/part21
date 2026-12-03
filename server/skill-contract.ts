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
