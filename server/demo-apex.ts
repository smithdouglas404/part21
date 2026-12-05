// A completed, fictional demonstration audit: Apex Valve & Pump, a supplier of safety-related
// valves (basic components) to the fictional Northstar Generating Station. It follows the
// five audit stages and shows a real Part 21 lateness finding. Every record is marked demo.
// Created once; never overwritten if someone has changed it.
import { listAudits, listDomainRecords, writeDomainRecordWithEvent } from "./domain-store";
import { PART21_CASE_RECORD, type Part21CaseFacts } from "./part21-case";

export const APEX_DEMO_KEY = "apex-valve-pump";
const ACTOR = "system:demo-seed";

const DISCOVERY = "2025-08-04T14:00:00.000Z"; // NCR 2025-418 documentation completed (day 0)
const EVALUATED = "2025-10-11T15:00:00.000Z"; // evaluation completed: day 68
const DEADLINE = "3 October 2025"; // day 60 (discovery day excluded)

export const APEX_ROLE_STORIES: Record<string, string> = {
  auditor: "Alex Rivera led the three-day audit at Apex. Alex pulled NCR 2025-418 from the sample, counted 68 days from discovery to the finished evaluation with no interim report, and wrote finding F-A01 against 10 CFR 21.21(a)(2).",
  quality: "Morgan Chen checked every finding's citation and evidence before the closing meeting, accepted Apex's corrective action plan, and will check that it worked at the next audit.",
  manager: "Jordan Lewis scheduled the Apex audit, approved the audit plan and the final report, and tracks both corrective actions until they close.",
  engineering: "Evan Brooks independently checked Apex's conclusion that the soft valve stems could not create a substantial safety hazard: the measured hardness still gives enough strength at design-basis stem loads. Evan agreed, and recorded why.",
  supplier: "Priya Shah owns Apex on the approved supplier list. Priya sampled purchase orders both ways: Northstar's orders to Apex invoke Part 21, and Apex's order to its heat-treat sub-supplier passes Part 21 down (10 CFR 21.31). Priya updated Apex's supplier rating after the audit.",
  receiving_inspection: "Liam Foster traced heat lot H-22871 into Northstar's stores: nine valves with stems from that lot were received, all identified by serial number and still traceable.",
  document_control: "Renee Calloway confirmed Apex keeps evaluations for at least 5 years and its purchaser lists for 10 years after delivery (10 CFR 21.51(a)(1) and (a)(3)), and filed the audit report under Northstar's retention schedule.",
  responsible_officer: "Robert Hayes reviewed whether Northstar itself had anything to evaluate or report. Because Apex's evaluation found no substantial safety hazard, no NRC notification was triggered. Robert recorded that basis and noted the late-evaluation finding.",
  regulatory: "Victor Alvarez confirmed the audit used the current eCFR text of Part 21 and that each finding quotes the rule correctly.",
  legal: "Grace Whitmore read the late-evaluation finding before it was issued to make sure its wording matched the rule. Legal counsel has read-only access to the audit.",
  independent_reviewer: "Diane Mercer reviewed the final report independently: she recomputed every day count, checked each finding against its evidence, and accepted the report with two minor comments.",
  executive: "Catherine Doyle sees the portfolio summary: Apex stays approved, with two findings and an accepted corrective action plan.",
  observer: "Owen Barrett can open the whole audit trail — evidence, findings, the clock history and the report — but can't change anything.",
};

const STAGES = [
  { stage: 1, title: "Opening and shop-floor walk-through", summary: "Postings checked in Shops A and B. Shop B displayed revision 6 of Apex's Part 21 procedure; revision 8 is current (finding F-A02, 10 CFR 21.6(a)(1)). Four workers interviewed; all knew to stop, tag the part and tell their supervisor or the QA manager." },
  { stage: 2, title: "Procedures and purchase-order flow-down", summary: "Part 21 procedure QP-21 revision 8 and the QA manual reviewed. Northstar purchase order 4500-2231 invokes Part 21. Apex's purchase order 7731 to its heat-treat sub-supplier passes Part 21 down (10 CFR 21.31). Satisfactory." },
  { stage: 3, title: "Sampling real nonconformances", summary: "Twelve NCRs sampled from October 2024 to September 2026. NCR 2025-418 (valve stems with soft heat treatment) was discovered on 4 August 2025; the evaluation was finished on 11 October 2025 — day 68 — and no interim report was sent within the 60 days (finding F-A01, 10 CFR 21.21(a)(1)–(2)). The other eleven met the 60-day limit." },
  { stage: 4, title: "Engineering logic, traceability and records", summary: "Apex's signed rationale for NCR 2025-418 showed the stems keep enough strength at design-basis loads, so no substantial safety hazard; Northstar engineering agreed. Heat lot H-22871 traced to 14 valves, 9 shipped to Northstar. Evaluation and purchaser records met 10 CFR 21.51(a) retention." },
  { stage: 5, title: "Closing meeting and corrective action", summary: "Closing meeting held 15 October 2026 with Apex's QA manager and plant manager. Two findings issued and acknowledged. Apex committed to an interim-report trigger at day 45 with a check of three years of evaluations, and to replacing the Shop B posting with a posting check added to every procedure revision." },
];

const EVIDENCE = [
  ["EV-A01", "Posting walk-down photos, Shops A and B", "Walk-down record", "S1-01, S1-03 · F-A02"],
  ["EV-A02", "Apex Part 21 procedure QP-21 revision 8", "Controlled procedure", "S2-01, S2-02"],
  ["EV-A03", "Northstar purchase order 4500-2231 (invokes Part 21)", "Customer purchase order", "S2-03"],
  ["EV-A04", "Apex purchase order 7731 to heat-treat sub-supplier", "Sub-tier purchase order", "S2-04"],
  ["EV-A05", "NCR 2025-418 — valve stems, soft heat treatment", "Nonconformance report", "S3-02 · F-A01"],
  ["EV-A06", "Evaluation 2025-418 and engineering rationale", "Part 21 evaluation", "S3-03, S4-01 · F-A01"],
  ["EV-A07", "Traceability query, heat lot H-22871", "Records query", "S4-02"],
  ["EV-A08", "Apex records retention schedule", "Retention schedule", "S4-03, S4-05"],
  ["EV-A09", "Closing meeting minutes and attendance", "Meeting record", "S5-01"],
  ["EV-A10", "Apex corrective action plan CAP-2026-061", "Corrective action plan", "S5-02 · F-A01, F-A02"],
];

export async function ensureApexDemo() {
  const audits = await listAudits();
  if (audits.some((audit: any) => audit.demoKey === APEX_DEMO_KEY)) return { created: false };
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
      { id: `demo-${auditId}-${recordType}-${recordId}`, type: `demo.${recordType}_seeded`, actor: ACTOR, auditId, entityId: recordId, payload: { demoKey: APEX_DEMO_KEY } }
    );

  await write("audit", auditId, {
    id: auditId,
    demoKey: APEX_DEMO_KEY,
    demo: true,
    title: "Apex Valve & Pump — Part 21 supplier audit",
    auditee: "Apex Valve & Pump (fictional supplier of safety-related valves)",
    customer: "Northstar Generating Station (fictional)",
    industry: "nuclear",
    regulation: "10 CFR Part 21",
    standard: "10 CFR Part 21 · §21.6 / §21.21 / §21.31 / §21.51",
    scope: "Apex's Part 21 program for safety-related valves (basic components) supplied to Northstar; nonconformance reports from October 2024 to September 2026.",
    status: "Completed",
    owner: "Alex Rivera",
    due: "16 Oct 2026",
    dueDate: "2026-10-16",
    auditDates: "13–15 October 2026",
    progress: 100,
    findings: 2,
    evidence: `${EVIDENCE.length} / ${EVIDENCE.length} linked`,
    outcome: "Effective with findings: two Level 2 findings, corrective actions accepted.",
    disclaimer: "Demonstration audit. Apex Valve & Pump, Northstar Generating Station and every person named are fictional.",
    stages: STAGES,
    roleStories: APEX_ROLE_STORIES,
    createdAt: now,
    createdBy: ACTOR,
  });
  for (const [id, title, type, linkedTo] of EVIDENCE) {
    await write("evidence", id, { id, title, type, source: "Apex Valve & Pump (demo)", linkedTo, freshness: "Audit record", confidence: 1, state: "Current" });
  }
  await write("finding", "F-A01", {
    id: "F-A01",
    title: "Evaluation 2025-418 took 68 days with no interim report",
    detail: `NCR 2025-418 was discovered on 4 August 2025. The 60-day limit was ${DEADLINE}. The evaluation was completed on 11 October 2025 (day 68) and no written interim report was submitted within the 60 days.`,
    requirement: "10 CFR 21.21(a)(1)–(2): evaluate within 60 days of discovery, or submit a written interim report within the 60 days.",
    severity: "Major",
    level: "Level 2 — regulatory violation, programmatic (the deviation was later found not reportable)",
    status: "Corrective action accepted",
    owner: "Alex Rivera",
    source: "NCR 2025-418 · Evaluation 2025-418",
    evidenceIds: ["EV-A05", "EV-A06"],
    correctiveAction: "Apex adds an automatic interim-report decision at day 45 to its evaluation tracker, reviewed all evaluations from the past three years (no others over 60 days), and trains evaluators on 21.21(a)(2). Owner: Apex QA manager. Due 15 January 2027.",
    age: "Closed at exit",
  });
  await write("finding", "F-A02", {
    id: "F-A02",
    title: "Part 21 posting in Shop B was outdated",
    detail: "Shop B displayed revision 6 of procedure QP-21; revision 8 has been current since March 2026.",
    requirement: "10 CFR 21.6(a)(1): post current copies of the Part 21 regulations, Section 206 and the Part 21 procedures.",
    severity: "Minor",
    level: "Level 2 — regulatory violation, programmatic",
    status: "Corrective action accepted",
    owner: "Alex Rivera",
    source: "Posting walk-down, Shop B",
    evidenceIds: ["EV-A01"],
    correctiveAction: "Apex replaced the Shop B posting during the audit, checked every other location (all current), and added a posting update step to its procedure revision checklist. Owner: Apex document control. Due 30 November 2026.",
    age: "Closed at exit",
  });
  const controls = [
    ["C-A01", "Postings (10 CFR 21.6)", "Gap", "Shop B posting outdated", "Verify replacement and checklist step"],
    ["C-A02", "Purchase-order flow-down (10 CFR 21.31)", "Healthy", "Inbound and outbound orders invoke Part 21", "Re-sample at next audit"],
    ["C-A03", "Evaluation timeliness (10 CFR 21.21(a))", "Gap", "1 of 12 sampled evaluations over 60 days", "Verify day-45 interim trigger works"],
    ["C-A04", "Traceability and records (10 CFR 21.51)", "Healthy", "Heat lot traced; retention meets minimums", "Re-test retrieval at next audit"],
  ];
  for (const [id, title, status, signal, next] of controls) {
    await write("control", id, { id, title, family: "Part 21 program", coverage: status === "Healthy" ? 100 : 75, status, signal, next });
  }
  const facts: Part21CaseFacts = {
    caseId: "CASE-2025-418",
    auditId,
    title: "NCR 2025-418 — valve stems with soft heat treatment (Apex demo)",
    applicability: { outcome: "in_scope", basis: "Valve stems in safety-related valves supplied as basic components to Northstar.", decidedAt: "2025-08-05T15:00:00.000Z", decisionId: "DEMO-APPL-418", reviewerPersonId: "demo", evidence: [{ id: "EV-A05", kind: "evidence" }] },
    discovery: { documentedAt: DISCOVERY, basis: "NCR 2025-418 documentation completed: hardness below specification on retained stem samples, heat lot H-22871.", decisionId: "DEMO-DISC-418", reviewerPersonId: "demo", evidence: [{ id: "EV-A05", kind: "evidence" }] },
    evaluation: { completedAt: EVALUATED, outcome: "not_reportable", basis: "Measured hardness still gives sufficient stem strength at design-basis loads; the deviation could not create a substantial safety hazard.", decisionId: "DEMO-EVAL-418", reviewerPersonId: "demo", evidence: [{ id: "EV-A06", kind: "evidence" }, { id: "EV-A07", kind: "evidence" }] },
    records: { retentionBasis: "10 CFR 21.51(a)(1): evaluation retained at least 5 years after 11 October 2025.", recordClass: "Evaluation of a deviation", retrievalVerified: true, evidence: [{ id: "EV-A08", kind: "evidence" }] },
    closure: { closedAt: "2025-10-12T15:00:00.000Z", disposition: "Not reportable. Late evaluation is audit finding F-A01.", decisionId: "DEMO-CLOSE-418", reviewerPersonId: "demo" },
    transmissions: [],
    holds: [],
    createdBy: ACTOR,
    createdAt: now,
    updatedAt: now,
  };
  await write(PART21_CASE_RECORD, facts.caseId, { ...facts, demo: true } as any);
  return { created: true, auditId };
}

/** Corrections to sample records that stated things that are not Part 21 rules. */
export async function correctSampleRecords() {
  const { getDomainRecordEnvelopeScoped } = await import("./domain-store");
  const fixes: { auditId: string; recordType: string; recordId: string; changes: Record<string, string>; reason: string }[] = [
    { auditId: "AUD-005", recordType: "finding", recordId: "F-0501", changes: { title: "Supplier notice screened after the procedure's 10-day internal screening target" }, reason: "Part 21 has no 10-day window; the 10 days is the organization's own procedure target." },
    { auditId: "AUD-005", recordType: "control", recordId: "C-0501", changes: { next: "Confirm the decision record for the procedure's 10-day internal screening target (not a Part 21 deadline)" }, reason: "Part 21 has no 10-day window." },
    { auditId: "AUD-026", recordType: "control", recordId: "C-21.61", changes: { title: "Nonconforming article control (Appendix B Criterion XV; 10 CFR 21.61 is the failure-to-notify penalty)" }, reason: "10 CFR 21.61 is the civil penalty for failure to notify, not nonconforming article control." },
  ];
  const demoAudit = (await listAudits()).find((audit: any) => audit.demoKey === APEX_DEMO_KEY) as any;
  if (demoAudit) fixes.push({ auditId: String(demoAudit.id), recordType: "finding", recordId: "F-A01", changes: { detail: `NCR 2025-418 was discovered on 4 August 2025. The 60-day limit was ${DEADLINE}. The evaluation was completed on 11 October 2025 (day 68) and no written interim report was submitted within the 60 days.` }, reason: "State the deadline as a single unambiguous date." });
  const applied: string[] = [];
  for (const fix of fixes) {
    try {
      const envelope = await getDomainRecordEnvelopeScoped<Record<string, unknown>>(fix.recordType, fix.recordId, fix.auditId);
      if (!envelope) continue;
      const payload = envelope.payload as Record<string, unknown>;
      if (Object.entries(fix.changes).every(([key, value]) => payload[key] === value)) continue;
      await writeDomainRecordWithEvent(
        { recordType: fix.recordType, recordId: fix.recordId, auditId: fix.auditId, payload: { ...payload, ...fix.changes } },
        { expectedRevision: envelope.revision, actor: "system:regulatory-correction" },
        { id: `correction-${fix.auditId}-${fix.recordId}-${envelope.revision + 1}`, type: "record.regulatory_correction", actor: "system:regulatory-correction", auditId: fix.auditId, entityId: fix.recordId, payload: { before: Object.fromEntries(Object.keys(fix.changes).map(key => [key, payload[key] ?? null])), after: fix.changes, reason: fix.reason } }
      );
      applied.push(`${fix.auditId}/${fix.recordId}`);
    } catch (error) {
      console.warn("[corrections]", fix.recordId, error instanceof Error ? error.message : error);
    }
  }
  return applied;
}

export async function listApexStories() {
  const audits = await listAudits();
  const demo = audits.find((audit: any) => audit.demoKey === APEX_DEMO_KEY) as any;
  return demo ? { auditId: demo.id, title: demo.title, stories: demo.roleStories ?? {} } : null;
}
void listDomainRecords;

/** Program facts for the Apex demo (added after it was first seeded): role, current procedure, and the
 *  postings walk-down that shows finding F-A02 under rule R-POST-01. Written once if missing. */
export async function ensureApexProgramFacts() {
  const demo = (await listAudits()).find((audit: any) => audit.demoKey === APEX_DEMO_KEY) as any;
  if (!demo) return false;
  const auditId = String(demo.id);
  const { getDomainRecordEnvelopeScoped } = await import("./domain-store");
  if (await getDomainRecordEnvelopeScoped("part21_program", `${auditId}-part21-program`, auditId)) return false;
  const posting = (id: string, location: string, revision: string) => ({ id, location, checkedAt: "2026-10-13T14:00:00.000Z", photoDocumentId: "EV-A01", regulations: true, section206: true, procedures: true, procedureRevisionPosted: revision, by: "demo:alex-rivera", actor: "Alex Rivera", recordedAt: "2026-10-13T14:30:00.000Z" });
  await writeDomainRecordWithEvent(
    { recordType: "part21_program", recordId: `${auditId}-part21-program`, auditId, payload: { auditId, demo: true, organizationRole: "basic_component_supplier", part21Procedure: "QP-21 Rev 8", updatedBy: "Alex Rivera", updatedAt: "2026-10-13T14:00:00.000Z", postings: [posting("PST-A01", "Shop A board", "QP-21 Rev 8"), posting("PST-A02", "Shop B board", "QP-21 Rev 6")] } },
    { expectedRevision: 0, actor: ACTOR, createOnly: true },
    { id: `demo-${auditId}-part21_program`, type: "demo.part21_program_seeded", actor: ACTOR, auditId, entityId: `${auditId}-part21-program`, payload: { demoKey: APEX_DEMO_KEY } }
  );
  return true;
}
