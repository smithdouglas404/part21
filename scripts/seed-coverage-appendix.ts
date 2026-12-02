import "dotenv/config";
import { upsertControlledConfiguration } from "../server/config-store";

type Disposition = "audited" | "referenced" | "not-applicable" | "out-of-scope" | "no-section";

const sections: Array<{ section: string; title: string; disposition: Disposition; rationale: string }> = [];
const actual: Record<string, { title: string; disposition: Disposition; rationale: string }> = {
  "21.1": { title: "Purpose.", disposition: "referenced", rationale: "Frames the reporting duty. It is cited by the regulatory-basis stage but is not a standalone audit criterion." },
  "21.2": { title: "Scope.", disposition: "audited", rationale: "Determines whether the activity, component or service is within Part 21. It is a core applicability test and has checklist coverage." },
  "21.3": { title: "Definitions.", disposition: "audited", rationale: "Controls the meaning of defect, basic component, substantial safety hazard and discovery. Every evaluation depends on these definitions." },
  "21.4": { title: "Interpretations.", disposition: "referenced", rationale: "Interpretations can change the applicable reading. The audit records the interpretation relied on but does not treat it as a substitute for the regulation." },
  "21.5": { title: "Communications.", disposition: "referenced", rationale: "Addresses communications with the NRC. The notification stage records the channel and evidence of transmission." },
  "21.6": { title: "Posting requirements.", disposition: "audited", rationale: "Tests whether the reporting duty and implementing procedures are posted and available to employees." },
  "21.7": { title: "Exemptions.", disposition: "referenced", rationale: "An exemption can remove an activity from the Part 21 duty. The scope record captures any exemption relied on." },
  "21.8": { title: "Information collection requirements: OMB approval.", disposition: "not-applicable", rationale: "Paperwork Act clearance is an agency administrative requirement, not a supplier audit criterion." },
  "21.21": { title: "Notification of failure to comply or existence of a defect and its evaluation.", disposition: "audited", rationale: "The central evaluation, reportability and notification duty. The method dedicates Stages 9 and 10 and the G1-G10 evaluation record to it." },
  "21.31": { title: "Procurement documents.", disposition: "audited", rationale: "Tests whether the Part 21 duty is flowed down in purchase orders and supplier documents." },
  "21.41": { title: "Inspections.", disposition: "referenced", rationale: "Establishes the NRC inspection right. The application preserves records and access evidence but does not conduct the inspection." },
  "21.51": { title: "Maintenance and inspection of records.", disposition: "audited", rationale: "Tests record retention, retrievability and production. It is a core records-integrity criterion." },
  "21.61": { title: "Failure to notify.", disposition: "audited", rationale: "Tests whether a failure to notify is itself detected, escalated and corrected. It is an enforcement-facing duty and is retained in the checklist." },
  "21.62": { title: "Criminal penalties.", disposition: "out-of-scope", rationale: "Criminal exposure is a legal consequence, not an auditable quality-process control. Legal counsel owns it." },
};

for (let number = 1; number <= 62; number += 1) {
  const section = `21.${number}`;
  const entry = actual[section];
  sections.push(entry
    ? { section, ...entry }
    : {
        section,
        title: "No section text in 10 CFR Part 21.",
        disposition: "no-section",
        rationale: "This number is not an operative section in the current eCFR Part 21 table of contents. It is listed so the appendix is exhaustive from 21.1 through 21.62 and does not imply a duty that does not exist.",
      });
}

const payload = {
  id: "part21-coverage-appendix",
  title: "10 CFR Part 21 section coverage appendix, 21.1 through 21.62",
  version: "1.0.0",
  source: "eCFR current Part 21 table of contents, retrieved 2026-12-02",
  scope: "Part 21 only. Appendix B criteria are tracked separately.",
  dispositions: ["audited", "referenced", "not-applicable", "out-of-scope", "no-section"],
  sections,
  note: "A disposition is a coverage decision, not a legal interpretation. Presence, citation and audit coverage are reported separately.",
};

const result = await upsertControlledConfiguration({
  kind: "regulatory_baseline",
  configId: "part21-coverage-appendix",
  version: "1.0.0",
  payload,
  status: "draft",
});
console.log(JSON.stringify({ configId: result.configId, version: result.version, status: result.status, sections: sections.length, sha256: result.sourceSha256 }, null, 2));
process.exit(0);
