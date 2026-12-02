import "dotenv/config";
import { upsertControlledConfiguration } from "../server/config-store";

const payload = {
  id: "part21-business-calendar",
  title: "Part 21 declared business calendar",
  version: "1.0.0",
  timezone: "UTC",
  workingWeekdays: [1, 2, 3, 4, 5],
  holidays: [],
  triggerDay: "exclude",
  cutoff: "same-local-time",
  ambiguousTime: "earlier",
  nonexistentTime: "reject",
  validFrom: "2026-01-01",
  validThrough: "2027-12-31",
  approvalStatus: "not-approved-for-reliance",
  source: "Draft application baseline. The client must supply its site business calendar, holiday schedule and timezone before this policy is approved for statutory clock reliance.",
  note: "This draft is loaded by the clock projection but is labelled not approved for reliance. It does not extend, restart or waive any statutory deadline.",
};

const result = await upsertControlledConfiguration({
  kind: "clock_policy",
  configId: "part21-business-calendar",
  version: "1.0.0",
  payload,
  status: "draft",
});
console.log(JSON.stringify({ configId: result.configId, version: result.version, status: result.status, sha256: result.sourceSha256 }, null, 2));
process.exit(0);
