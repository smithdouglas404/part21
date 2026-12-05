// Which governed skills teach each Part 21 rule, and whether those skills are active. A rule the app
// enforces but no active skill teaches is reported, so a reviewer sees the gap instead of assuming it.
import { PART21_RULES, RETENTION_MINIMUM_YEARS } from "../shared/part21-rules";
import { ISSUE_RULE } from "../shared/part21-completeness";

export async function ruleCoverage() {
  const { createAgentServices } = await import("./agent-runtime");
  const rows: any[] = await createAgentServices().skills(true).catch(() => []);
  const cite = (status: string) => (ruleId: string) => rows.filter(r => r.status === status && (r.payload?.enforcedRules ?? []).includes(ruleId)).map(r => `${r.configId}@${r.version}`);
  const active = cite("active"), draft = cite("draft");
  const rules = PART21_RULES.map(rule => ({
    ...rule,
    checks: Object.entries(ISSUE_RULE).filter(([, r]) => r === rule.id).map(([id]) => id),
    activeSkills: active(rule.id),
    draftSkills: draft(rule.id),
    taught: active(rule.id).length > 0,
  }));
  return {
    ok: true,
    source: "10 CFR Part 21 (pinned eCFR text, as amended 91 FR 15775, Mar. 30, 2026)",
    rules,
    retention: RETENTION_MINIMUM_YEARS,
    gaps: rules.filter(r => r.enforcement !== "guide" && !r.taught).map(r => ({ id: r.id, citation: r.citation, pendingIn: r.draftSkills })),
  };
}
