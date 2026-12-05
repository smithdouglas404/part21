// Proposes the skill definitions shipped in this release as governed drafts. The release is
// the author, so a qualified person (who did not write them) can review and activate them
// through the normal configuration review. Nothing is activated here.
import { configurationDigest, proposeConfigurationVersion } from "./config-governance";
import { getControlledConfiguration, listControlledConfigurations } from "./config-store";
import { nuclearPart21Skills } from "../shared/nuclear-skills";

const RELEASE_AUTHOR = { id: "system:skill-release", actor: "Skill release", roleIds: [] as string[], auditIds: [] as string[], access: "make_changes" as const, isAdmin: true, qualified: false };

// Only these parts of a skill come from the release. Everything else (scope, approval basis,
// mapped sections, domain labels added during review) is kept from the approved version.
const RELEASE_FIELDS = ["purpose", "humanGate", "regulatoryRefs", "requiredEvidence", "clockPolicy", "questions", "completionSignal", "enforcedRules", "description"] as const;

function merged(active: Record<string, unknown> | null, skill: Record<string, unknown>) {
  if (!active) return skill;
  const next: Record<string, unknown> = { ...active };
  for (const key of RELEASE_FIELDS) if (skill[key] !== undefined) next[key] = skill[key];
  return next;
}

export async function proposeSkillRelease() {
  const catalog = await listControlledConfigurations("skill" as any);
  const proposed: { configId: string; version: string }[] = [];
  const unchanged: string[] = [];
  const alreadyDrafted: { configId: string; version: string }[] = [];
  for (const skill of nuclearPart21Skills) {
    const versions = catalog.filter((row: any) => row.configId === skill.id);
    const active = versions.find((row: any) => row.status === "active");
    const activePayload = active ? ((await getControlledConfiguration("skill" as any, skill.id, active.version).catch(() => null))?.payload as Record<string, unknown> | undefined) ?? null : null;
    const payload = merged(activePayload, skill as unknown as Record<string, unknown>);
    const digest = configurationDigest(payload);
    if (activePayload && configurationDigest(activePayload) === digest) { unchanged.push(skill.id); continue; }
    const draft = versions.find((row: any) => row.status === "draft" && row.sourceSha256 === digest);
    if (draft) { alreadyDrafted.push({ configId: skill.id, version: draft.version }); continue; }
    const used = versions
      .map((row: any) => String(row.version))
      .filter(v => v.startsWith(`${skill.skillContract}.`))
      .map(v => Number(v.slice(skill.skillContract.length + 1)))
      .filter(Number.isFinite);
    const version = `${skill.skillContract}.${used.length ? Math.max(...used) + 1 : 1}`;
    await proposeConfigurationVersion(RELEASE_AUTHOR as any, { kind: "skill" as any, configId: skill.id, version, payload });
    proposed.push({ configId: skill.id, version });
  }
  return { ok: true, proposed, alreadyDrafted, unchanged, note: "Drafts only. A qualified reviewer must review and activate each one." };
}

/** Removes release-authored drafts that nobody has reviewed (used to replace a faulty proposal). */
export async function withdrawUnreviewedReleaseDrafts() {
  const { getStoreDatabase } = await import("./domain-store");
  const db = getStoreDatabase();
  const [rows] = await db.query(
    `SELECT c.kind, c.config_id, c.version FROM part21_controlled_configuration c
       JOIN part21_configuration_authorship a ON a.kind=c.kind AND a.config_id=c.config_id AND a.version=c.version
      WHERE c.status='draft' AND a.created_by=?
        AND NOT EXISTS (SELECT 1 FROM part21_configuration_reviews r WHERE r.kind=c.kind AND r.config_id=c.config_id AND r.version=c.version)`,
    [RELEASE_AUTHOR.id]
  );
  const withdrawn: string[] = [];
  for (const row of rows as any[]) {
    await db.query("DELETE FROM part21_configuration_authorship WHERE kind=? AND config_id=? AND version=?", [row.kind, row.config_id, row.version]);
    await db.query("DELETE FROM part21_controlled_configuration WHERE kind=? AND config_id=? AND version=? AND status='draft'", [row.kind, row.config_id, row.version]);
    await db.query("INSERT INTO part21_configuration_events (event_id,principal_id,event_at,action,payload) VALUES (UUID(),?,?,?,?)", [RELEASE_AUTHOR.id, new Date().toISOString(), "configuration.release_draft_withdrawn", JSON.stringify({ kind: row.kind, configId: row.config_id, version: row.version, reason: "Unreviewed release draft replaced by a corrected proposal." })]);
    withdrawn.push(`${row.kind}/${row.config_id}/${row.version}`);
  }
  return withdrawn;
}

// U.S. federal holidays as published by OPM (observed dates), for a draft business calendar.
// The organization must confirm its own site calendar before approving it for reliance.
const OPM_FEDERAL_HOLIDAYS = [
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-05-25", "2026-06-19", "2026-07-03",
  "2026-09-07", "2026-10-12", "2026-11-11", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-05-31", "2027-06-18", "2027-07-05",
  "2027-09-06", "2027-10-11", "2027-11-11", "2027-11-25", "2027-12-24",
];

export async function proposeCalendarDraft(timezone = process.env.PART21_CALENDAR_TIMEZONE || "America/New_York") {
  const current = await getControlledConfiguration<any>("clock_policy" as any, "part21-business-calendar").catch(() => null);
  const version = "1.1.0";
  const catalog = await listControlledConfigurations("clock_policy" as any);
  if (catalog.some((row: any) => row.configId === "part21-business-calendar" && row.version === version)) return { ok: true, alreadyProposed: version };
  const payload = {
    ...(current?.payload ?? {}),
    id: "part21-business-calendar",
    title: "Part 21 declared business calendar",
    version,
    timezone,
    holidays: OPM_FEDERAL_HOLIDAYS,
    workingWeekdays: [1, 2, 3, 4, 5],
    triggerDay: "exclude",
    validFrom: "2026-01-01",
    validThrough: "2027-12-31",
    source: "Draft: Monday–Friday working days in the stated time zone, excluding U.S. federal holidays as published by OPM (observed dates) for 2026–2027. Part 21 does not define 'working days'; the organization must confirm this matches its site calendar before approving it for reliance.",
    note: "Used for the two 5-working-day deadlines: 10 CFR 21.21(a)(3) and 21.21(b). Calendar-day deadlines (60, 2 and 30 days) are not affected by holidays.",
  };
  await proposeConfigurationVersion(RELEASE_AUTHOR as any, { kind: "clock_policy" as any, configId: "part21-business-calendar", version, payload });
  return { ok: true, proposed: version };
}
