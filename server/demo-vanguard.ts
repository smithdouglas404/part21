// A completed, fictional demonstration audit that shows Part 21 done right: Vanguard Control
// Systems, a supplier of reactor trip relays (basic components) to the fictional Northstar
// Generating Station. Two cases: a calibration problem evaluated in 16 days and closed as not
// reportable with independent sign-offs, and a real defect routed to the Responsible Officer and
// reported to the NRC on time (2-day initial notification, 30-day written report with all nine
// items). Apex is the companion demo that shows what goes wrong. Every record is marked demo,
// written once, never overwritten if someone has changed it.
import { listAudits, writeDomainRecordWithEvent } from "./domain-store";
import { PART21_CASE_RECORD } from "./part21-case";

export const VANGUARD_DEMO_KEY = "vanguard-control-systems";
const ACTOR = "system:demo-seed";
const P = {
  shop: { id: "demo:sam-ortiz", actor: "Sam Ortiz" },
  eng: { id: "demo:erin-patel", actor: "Erin Patel" },
  qa: { id: "demo:quinn-adams", actor: "Quinn Adams" },
  ro: { id: "demo:rhea-okafor", actor: "Rhea Okafor" },
};

export const VANGUARD_ROLE_STORIES: Record<string, string> = {
  auditor: "Alex Rivera audited Vanguard's Part 21 program and found it working: both sampled cases met every Part 21 deadline, and the evidence for each decision was on file.",
  quality: "Quinn Adams (QA lead) screened the shop-floor voice note into a documented discovery on 2 October 2026, co-approved the not-reportable closure on day 16, and routed the coil insulation defect to the Responsible Officer the day after the evaluation finished.",
  engineering: "Erin Patel wrote both evaluations. For the relay coils, Erin measured the bench supply as-found (+0.15 V against ±0.50 V) and re-tested every coil before concluding there was no substantial safety hazard. For the cracked coil insulation, Erin recommended reportable.",
  responsible_officer: "Rhea Okafor was informed the day after the defect evaluation was completed (within 5 working days), signed the reportable determination, faxed the initial notification to the NRC Operations Center the next day and confirmed receipt by phone, then signed the 30-day written report with all nine required items.",
  supplier: "Vanguard's purchase orders to its coil-winding sub-supplier invoke Part 21 (10 CFR 21.31), and Northstar's order to Vanguard does too.",
  document_control: "Vanguard keeps evaluations for 7 years and its purchaser records for 12 years after delivery, above the 5-year and 10-year minimums of 10 CFR 21.51(a).",
  observer: "Every step is on the record: who did it, when, and the evidence behind it.",
};

const EVIDENCE = [
  ["EV-V01", "Voice note and photo: bench supply PS-07 calibration sticker expired", "Shop-floor observation"],
  ["EV-V02", "Calibration lab report CAL-2026-1193 (as-found +0.15 V, tolerance ±0.50 V)", "Calibration record"],
  ["EV-V03", "Re-test data, every coil in lot RL-2026-088 (18.0–20.0 V)", "Test record"],
  ["EV-V04", "Northstar purchase order PO-NSN-77412 (invokes Part 21)", "Customer purchase order"],
  ["EV-V05", "Vanguard purchase order PO-SUB-1109 to coil winder (invokes Part 21)", "Sub-tier purchase order"],
  ["EV-V06", "Trip margin analysis: 2-second margin, diverse backup channel", "Engineering analysis"],
  ["EV-V07", "Dye-penetrant inspection: insulation cracks, lot RL-2026-091", "Inspection record"],
  ["EV-V08", "NRC Operations Center fax confirmation, event 57123", "Transmission receipt"],
  ["EV-V09", "Written report to the NRC, VCS-P21-2026-01", "NRC written report"],
  ["EV-V10", "Postings walk-down photos, Shops 1 and 2", "Walk-down record"],
];

export async function ensureVanguardDemo() {
  const audits = await listAudits();
  if (audits.some((audit: any) => audit.demoKey === VANGUARD_DEMO_KEY)) return { created: false };
  const highest = audits.reduce((max: number, audit: any) => {
    const match = /^AUD-(\d+)$/.exec(String(audit.id ?? ""));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const auditId = `AUD-${String(highest + 1).padStart(3, "0")}`;
  const now = new Date().toISOString();
  const write = (recordType: string, recordId: string, payload: Record<string, unknown>) =>
    writeDomainRecordWithEvent(
      { recordType, recordId, auditId, payload: { ...payload, auditId: recordType === "audit" ? undefined : auditId, demo: true } },
      { expectedRevision: 0, actor: ACTOR, createOnly: true },
      { id: `demo-${auditId}-${recordType}-${recordId}`, type: `demo.${recordType}_seeded`, actor: ACTOR, auditId, entityId: recordId, payload: { demoKey: VANGUARD_DEMO_KEY } }
    );

  await write("audit", auditId, {
    id: auditId, demoKey: VANGUARD_DEMO_KEY, demo: true,
    title: "Vanguard Control Systems — Part 21 supplier audit",
    auditee: "Vanguard Control Systems (fictional supplier of reactor trip relays)",
    customer: "Northstar Generating Station (fictional)",
    industry: "nuclear", regulation: "10 CFR Part 21",
    standard: "10 CFR Part 21 · §21.6 / §21.21 / §21.31 / §21.51",
    scope: "Vanguard's Part 21 program for reactor trip relays (basic components) supplied to Northstar; two 2026 cases sampled end to end.",
    status: "Completed", owner: "Alex Rivera", due: "4 Dec 2026", dueDate: "2026-12-04", auditDates: "2–4 December 2026", progress: 100,
    findings: 0, evidence: `${EVIDENCE.length} / ${EVIDENCE.length} linked`,
    outcome: "Effective: no findings. Both sampled cases met every Part 21 deadline with evidence and independent sign-offs.",
    organizationRole: "basic_component_supplier", part21Procedure: "QP-21-04 Rev 7",
    disclaimer: "Demonstration audit. Vanguard Control Systems, Northstar Generating Station and every person named are fictional.",
    roleStories: VANGUARD_ROLE_STORIES, createdAt: now, createdBy: ACTOR,
  });
  for (const [id, title, type] of EVIDENCE) await write("evidence", id, { id, title, type, source: "Vanguard Control Systems (demo)", freshness: "Audit record", confidence: 1, state: "Current" });
  await write("part21_program", `${auditId}-part21-program`, {
    organizationRole: "basic_component_supplier", part21Procedure: "QP-21-04 Rev 7", updatedBy: P.qa.actor, updatedAt: "2026-12-02T14:00:00.000Z",
    postings: ["Shop 1 board", "Shop 2 board"].map((location, i) => ({ id: `PST-V0${i + 1}`, location, checkedAt: "2026-12-02T15:00:00.000Z", photoDocumentId: "EV-V10", regulations: true, section206: true, procedures: true, procedureRevisionPosted: "QP-21-04 Rev 7", by: P.qa.id, actor: P.qa.actor, recordedAt: "2026-12-02T15:10:00.000Z" })),
  });

  const sign = (who: typeof P.eng, action: string, role: string, at: string, rev: number, note: string) => ({ action, by: who.id, actor: who.actor, role, at, note, evaluationRevision: rev });
  const draft = (rev: number, d: Record<string, unknown>, at: string): Record<string, unknown> => ({ ...d, revision: rev, updatedBy: P.eng.actor, updatedById: P.eng.id, updatedAt: at, pushback: [] });

  // Case 1: not reportable, evaluated in 16 days.
  const ev1 = draft(1, {
    basicComponent: "yes", basicComponentBasis: "Reactor trip relays supplied as safety-related basic components to Northstar under PO-NSN-77412 (quality level Q).",
    part21OnPurchaseOrder: "yes", purchaseOrderRefs: "PO-NSN-77412", commercialGradeDedicated: "no",
    safetyFunction: "Coil pick-up energizes the reactor trip relay. Design analysis shows a 2-second margin before any plant safety limit is challenged, and a diverse backup channel operates independently.",
    asFound: "Bench supply PS-07 as-found +0.15 V against an allowed tolerance of ±0.50 V (calibration lab report CAL-2026-1193).",
    verification: "Every coil in lot RL-2026-088 re-checked with a calibrated reference meter: all within 18.0–20.0 V pick-up with margin.",
    extentOfCondition: "Lot RL-2026-088 only: 40 relays shipped to Northstar, the rest quarantined until re-tested.",
    basis: "The bench supply read +0.15 V high, inside its ±0.50 V tolerance, so the pick-up verification was valid. Re-test of every coil confirmed 18.0–20.0 V. The trip logic keeps a 2-second margin and a diverse backup channel, so the deviation could not create a substantial safety hazard.",
    outcome: "not_reportable", completedAt: "2026-10-18T15:00:00.000Z", evidenceIds: ["EV-V02", "EV-V03", "EV-V04", "EV-V06"],
    traceability: { partNumber: "PN-RLY-400-SAF", customerPo: "PO-NSN-77412", subtierPos: ["PO-SUB-1109"], subtierFlowdown: [{ po: "PO-SUB-1109", part21Clause: "yes", reason: "" }], lots: ["RL-2026-088"], serials: [], disposition: "mixed", purchasers: [{ name: "Northstar Nuclear Operating Co.", facility: "Northstar Generating Station", deliveryDate: "2026-09-10", quantity: 40 }] },
  }, "2026-10-18T14:00:00.000Z");
  await write("observation", "OBS-V-0001", { id: "OBS-V-0001", kind: "voice", text: "Bench supply PS-07 cal sticker expired 14 days ago; lot RL-2026-088 pick-up was tested on it; 40 shipped to Northstar.", documentIds: ["EV-V01"], lot: "RL-2026-088", capturedBy: P.shop.actor, capturedById: P.shop.id, capturedAt: "2026-10-01T14:10:00.000Z", status: "screened", caseId: "CASE-V-2026-088", note: "A raw note is not a Part 21 discovery date." });
  await write(PART21_CASE_RECORD, "CASE-V-2026-088", {
    caseId: "CASE-V-2026-088", auditId, title: "Relay lot RL-2026-088 tested on an out-of-calibration bench supply (Vanguard demo)",
    discovery: { documentedAt: "2026-10-02T09:30:00.000Z", basis: "QA screening documented a potential deviation: pick-up verification of safety-related relay coils on a bench supply past its calibration date.", decisionId: "DEMO-V-DISC-088", reviewerPersonId: P.qa.id, evidence: [{ id: "OBS-V-0001", kind: "observation" }, { id: "EV-V01", kind: "evidence" }], recordedById: P.qa.id, recordedBy: P.qa.actor, recordedByRoles: ["qa_lead"], recordedAt: "2026-10-02T09:30:00.000Z" },
    evaluationDraft: ev1,
    evaluationComments: [{ id: "CMT-V-1", by: P.qa.id, actor: P.qa.actor, role: "qa_lead", at: "2026-10-18T14:30:00.000Z", text: "Confirmed CAL-2026-1193 against the lab certificate and the re-test log.", evaluationRevision: 1 }],
    signoffs: [sign(P.eng, "propose", "engineering", "2026-10-18T15:15:00.000Z", 1, "Verified as-found calibration data and coil re-test records."), sign(P.qa, "coapprove", "qa_lead", "2026-10-18T16:00:00.000Z", 1, "Completed 16 calendar days after discovery; records linked.")],
    evaluation: { completedAt: "2026-10-18T15:00:00.000Z", outcome: "not_reportable", basis: String(ev1.basis), decisionId: "DEMO-V-EVAL-088", reviewerPersonId: P.qa.id, evidence: ["EV-V02", "EV-V03", "EV-V06"].map(id => ({ id, kind: "evidence" })) },
    records: { retentionBasis: "QP-21-04 §6: evaluations kept 7 years (10 CFR 21.51(a)(1) minimum 5).", recordClass: "evaluation", retentionYears: 7, retrievalVerified: true, evidence: [{ id: "EV-V02", kind: "evidence" }] },
    closure: { closedAt: "2026-10-18T16:05:00.000Z", disposition: "Not reportable; supply quarantined until recalibrated and a calibration-expiry check added to the test station (CA-2026-031).", decisionId: "DEMO-V-CLOSE-088", reviewerPersonId: P.qa.id },
    transmissions: [], holds: [], createdBy: P.qa.actor, createdAt: "2026-10-02T09:30:00.000Z", updatedAt: "2026-10-18T16:05:00.000Z",
  });

  // Case 2: a real defect, reported on time.
  const ev2 = draft(1, {
    basicComponent: "yes", basicComponentBasis: "Reactor trip relays supplied as safety-related basic components to Northstar under PO-NSN-77412 (quality level Q).",
    part21OnPurchaseOrder: "yes", purchaseOrderRefs: "PO-NSN-77412", commercialGradeDedicated: "no",
    safetyFunction: "Cracked coil insulation can short the coil, so the relay could fail to drop out on a trip demand. Two relays share a trip channel, so a common-cause failure would leave only the diverse backup.",
    asFound: "Dye-penetrant inspection found insulation cracks on 6 of 24 coils sampled from lot RL-2026-091 (25%).",
    verification: "All 24 remaining coils in stores inspected; the crack pattern traced to a winding-tension setting changed on 14 September 2026.",
    extentOfCondition: "Lot RL-2026-091: 18 relays shipped to Northstar (serials SN-091-001 to SN-091-018), 24 quarantined in stores.",
    basis: "Cracks on 25% of sampled coils can short a coil and stop the relay dropping out on demand; with two relays per channel this is a common-cause failure path, which could create a substantial safety hazard if left uncorrected. Reportable.",
    outcome: "reportable", completedAt: "2026-11-02T16:00:00.000Z", evidenceIds: ["EV-V07", "EV-V04", "EV-V05"],
    traceability: { partNumber: "PN-RLY-400-SAF", customerPo: "PO-NSN-77412", subtierPos: ["PO-SUB-1109"], subtierFlowdown: [{ po: "PO-SUB-1109", part21Clause: "yes", reason: "" }], lots: ["RL-2026-091"], serials: Array.from({ length: 18 }, (_, i) => `SN-091-${String(i + 1).padStart(3, "0")}`), disposition: "mixed", purchasers: [{ name: "Northstar Nuclear Operating Co.", facility: "Northstar Generating Station", deliveryDate: "2026-10-05", quantity: 18 }] },
  }, "2026-11-02T15:30:00.000Z");
  const nine: Record<string, string> = {
    i: "Rhea Okafor, Responsible Officer, Vanguard Control Systems, 10 Main Street, Springfield (fictional).",
    ii: "Reactor trip relays PN-RLY-400-SAF, lot RL-2026-091, supplied for Northstar Generating Station.",
    iii: "Vanguard Control Systems (supplier); coil winding by its sub-supplier under PO-SUB-1109.",
    iv: "Cracked coil insulation can short the coil so the relay fails to drop out on a trip demand; common-cause failure path within a trip channel.",
    v: "2 November 2026 (evaluation completed); the Responsible Officer was informed 3 November 2026.",
    vi: "18 relays (SN-091-001 to SN-091-018) delivered to Northstar on 5 October 2026; 24 quarantined at Vanguard.",
    vii: "Replace the 18 relays (Vanguard field service, by 15 January 2027); winding-tension setting restored and locked (done 3 November 2026).",
    viii: "Northstar advised on 3 November 2026 to place the affected relays under its operability evaluation and to accept replacements.",
    ix: "Not applicable: no early site permit is involved.",
  };
  const notice = (id: string, kind: string, text: string, elements: Record<string, string>, drafted: string, prepared: string, signed: string, sent: string, method: string, confirmation: string) => ({
    id, kind, versions: [{ version: 1, text, elements, by: P.eng.id, actor: P.eng.actor, at: drafted }],
    prepared: { version: 1, by: P.qa.id, actor: P.qa.actor, at: prepared, note: "Checked against the evaluation and the traceability record." },
    signed: { version: 1, by: P.ro.id, actor: P.ro.actor, at: signed, note: "Approved for transmission." },
    sent: { at: sent, method, confirmation, by: P.qa.id, actor: P.qa.actor },
  });
  await write(PART21_CASE_RECORD, "CASE-V-2026-091", {
    caseId: "CASE-V-2026-091", auditId, title: "Relay lot RL-2026-091: cracked coil insulation — reported to the NRC (Vanguard demo)",
    discovery: { documentedAt: "2026-10-20T13:00:00.000Z", basis: "Receiving inspection NCR 2026-503 documented cracked coil insulation on returned relays from lot RL-2026-091.", decisionId: "DEMO-V-DISC-091", reviewerPersonId: P.qa.id, evidence: [{ id: "EV-V07", kind: "evidence" }], recordedById: P.qa.id, recordedBy: P.qa.actor, recordedByRoles: ["qa_lead"], recordedAt: "2026-10-20T13:00:00.000Z" },
    evaluationDraft: ev2,
    signoffs: [sign(P.eng, "recommend_reportable", "engineering", "2026-11-02T16:30:00.000Z", 1, "Common-cause failure path; recommend reportable."), sign(P.qa, "route_reportable", "qa_lead", "2026-11-03T09:00:00.000Z", 1, "Verified the inspection data and extent; routed to the Responsible Officer."), sign(P.ro, "sign_reportable", "responsible_officer", "2026-11-03T11:00:00.000Z", 1, "Reportable.")],
    evaluation: { completedAt: "2026-11-02T16:00:00.000Z", outcome: "reportable", basis: String(ev2.basis), decisionId: "DEMO-V-EVAL-091", reviewerPersonId: P.ro.id, evidence: ["EV-V07"].map(id => ({ id, kind: "evidence" })) },
    officerReceipt: { receivedAt: "2026-11-03T09:00:00.000Z", officerPersonId: P.ro.id, routedBy: P.qa.actor, signedAt: "2026-11-03T11:00:00.000Z", decisionId: "DEMO-V-RO-091", evidence: [{ id: "EV-V07", kind: "evidence" }] },
    notices: [
      notice("NTC-V-INIT", "nrc_initial", "Initial notification: Vanguard Control Systems identified a defect (cracked coil insulation) in reactor trip relays, lot RL-2026-091, supplied to Northstar Generating Station.", {}, "2026-11-03T11:30:00.000Z", "2026-11-03T12:00:00.000Z", "2026-11-03T12:30:00.000Z", "2026-11-04T10:00:00.000Z", "fax", "Called the NRC Operations Center at 10:20; the duty officer confirmed receipt, event 57123."),
      notice("NTC-V-WRIT", "nrc_written", "Written notification under 10 CFR 21.21(d)(3)(ii): defect in reactor trip relays, lot RL-2026-091 (report VCS-P21-2026-01).", nine, "2026-11-20T10:00:00.000Z", "2026-11-21T10:00:00.000Z", "2026-11-24T10:00:00.000Z", "2026-11-25T09:00:00.000Z", "mail", "Certified mail 7019-0000-0091; NRC Document Control Desk delivery confirmed 2026-11-27."),
    ],
    transmissions: [
      { branch: "nrc-initial", transmittedAt: "2026-11-04T10:00:00.000Z", method: "fax", recipients: ["NRC Operations Center"], artifact: { id: "NTC-V-INIT", kind: "notice" }, receipt: { id: "EV-V08", kind: "evidence" }, confirmation: "Duty officer confirmed receipt, event 57123.", recordedBy: P.qa.actor },
      { branch: "nrc-written", transmittedAt: "2026-11-25T09:00:00.000Z", method: "mail", recipients: ["NRC Document Control Desk"], artifact: { id: "NTC-V-WRIT", kind: "notice" }, receipt: { id: "EV-V09", kind: "evidence" }, confirmation: "Certified mail delivered 2026-11-27.", recordedBy: P.qa.actor },
    ],
    closure: { closedAt: "2026-11-27T15:00:00.000Z", disposition: "Reported to the NRC (initial notification 4 November, written report delivered 27 November 2026). Replacement of the 18 relays tracked under corrective action CA-2026-052.", decisionId: "DEMO-V-CLOSE-091", reviewerPersonId: P.ro.id },
    records: { retentionBasis: "QP-21-04 §6: purchaser records kept 12 years after delivery (10 CFR 21.51(a)(3) minimum 10).", recordClass: "purchaser_record", retentionYears: 12, retrievalVerified: true, evidence: [{ id: "EV-V09", kind: "evidence" }] },
    holds: [], createdBy: P.qa.actor, createdAt: "2026-10-20T13:00:00.000Z", updatedAt: "2026-11-25T09:00:00.000Z",
  });
  return { created: true, auditId };
}

/** The reported case closes once the written report was delivered and corrective action is tracked,
 *  so the completed demo audit has no open case waiting on a deadline workflow. New revision; idempotent. */
export async function ensureVanguardReportedCaseClosed() {
  const demo = (await listAudits()).find((audit: any) => audit.demoKey === VANGUARD_DEMO_KEY) as any;
  if (!demo) return false;
  const auditId = String(demo.id);
  const { getDomainRecordEnvelopeScoped } = await import("./domain-store");
  const envelope = await getDomainRecordEnvelopeScoped<any>(PART21_CASE_RECORD, "CASE-V-2026-091", auditId);
  if (!envelope || envelope.payload.closure) return false;
  const payload = { ...envelope.payload, closure: { closedAt: "2026-11-27T15:00:00.000Z", disposition: "Reported to the NRC (initial notification 4 November, written report delivered 27 November 2026). Replacement of the 18 relays tracked under corrective action CA-2026-052.", decisionId: "DEMO-V-CLOSE-091", reviewerPersonId: P.ro.id }, updatedAt: "2026-11-27T15:00:00.000Z" };
  await writeDomainRecordWithEvent(
    { recordType: PART21_CASE_RECORD, recordId: "CASE-V-2026-091", auditId, payload },
    { expectedRevision: envelope.revision, actor: ACTOR },
    { id: `demo-${auditId}-close-091`, type: "demo.part21_case_closed", actor: ACTOR, auditId, entityId: "CASE-V-2026-091", payload: { demoKey: VANGUARD_DEMO_KEY } }
  );
  return true;
}
