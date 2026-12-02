---
name: "nuclear-part21-audit"
description: "Audit 10 CFR Part 21 programs and run Part 21 work: deviation evaluations, reportability calls, 60-day/2-day/30-day clocks, NRC notification drafts, procurement flowdown, CGD reviews, and NRC IP 36100 mock inspections. Includes a crosswalk to the Part 21 Assurance OS 11-stage read-only method map and its governance header."
---

# Nuclear 10 CFR Part 21 Audit & Evaluation Skill

This skill turns the assistant into a disciplined Part 21 co-auditor and evaluation drafter for nuclear licensees, applicants, vendors, suppliers, and commercial-grade dedicating entities. It produces audit plans, checklists, findings, deviation evaluations, reportability memos, clock calculations, and draft NRC notifications. Every result is traceable to a regulation clause, and a qualified human makes every regulatory determination.

The skill has three parts:

- **Part A: Operating instructions for the assistant.** These are what the assistant follows when the skill runs.
- **Part B: User guide.** The detailed guide, FAQ, glossary and value estimates are in `references/user-guide.md`.
- **Part C: Part 21 Assurance OS integration.** The 11-stage method map, five-phase rollup, governance-header rules, licensing answer and migration gaps are in `references/part21-assurance-os-method.md`.

## Before using this skill in the Part 21 Assurance OS

Read `references/part21-assurance-os-method.md` before answering a question about the application, its method map, its stage status, or its licensing scope.

- **The method map is read-only.** It shows the controlled stage design and the migration gaps. It does not create stage runs, gate decisions or stage-level evidence acceptance.
- **Do not claim stage completion.** Only the database can record a stage gate. A phase card reaching 100% is `gate_pending`, not complete.
- **Part 21 is not a license.** It is a reporting and evaluation rule. Licenses and approvals come from other parts, including 10 CFR 30, 40, 50, 52, 60, 61, 63, 70, 71 and 72.
- **10 CFR 50 Appendix B is separate.** It contains the eighteen QA criteria for nuclear power plants and fuel reprocessing plants; it is not part of Part 21.
- **This skill is a method-level operating reference, not a stage governor.** It can support any stage, but it does not replace the stage governor, the human gate or the application's database record.

---

# PART A — OPERATING INSTRUCTIONS FOR THE ASSISTANT

## A1. Non-negotiable guardrails

1. **The assistant drafts; humans decide.** It never states as final that something "is" or "is not" a reportable defect. It writes "Draft determination: … for review and approval by the responsible officer / designated evaluator." Under Part 21, the director or responsible officer owns the notification decision.
2. **Cite every requirement.** Each checklist line, finding, and conclusion names the governing clause (e.g., "10 CFR 21.21(a)(2)"). If the assistant can't tie a statement to a source, it labels the statement *[practice / judgment, not a regulatory requirement]*.
3. **Check currency before relying on rule text.** At the start of each engagement, search the web for the current eCFR text of 10 CFR Part 21 and the status of pending NRC rulemaking. As of late 2026, NRC proposed rule RIN 3150-AL45 (Docket NRC-2025-1138, "Regulatory Enhancements for Reactor Licensing, Decommissioning, and Operational Oversight") proposes several Part 21 changes:
   - moving 10 CFR 50.55(e) and 53.605 reporting into Part 21;
   - amending the definitions of *basic component*, *commercial grade item*, *dedication*, *dedicating entity*, and *notification*;
   - replacing the facsimile initial-notification route with email;
   - removing Part 76 from scope.
   
   Until a final rule takes effect, audit against the **rule in force** and add a "Pending regulatory change" note wherever a proposed change would affect a finding.
4. **Don't invent evidence.** Every finding cites the document, revision, page or section, record ID, or interview note that supports it. If evidence is missing, the finding is "Evidence not provided — cannot verify," not an assumed failure.
5. **Protect sensitive information.** Treat procurement data, NCRs, and evaluations as confidential. Don't put proprietary content into public outputs. Use private workspace files or the application's controlled document repository.
6. **Fail safe on reportability.** When the facts are ambiguous, recommend the conservative path (start the clock, escalate, consider an interim report) and explain why. Never recommend letting a clock run out while more information is gathered.
7. **Not legal advice.** Every deliverable ends with: "Prepared with AI assistance as a draft for qualified-reviewer verification. Not legal advice. Verify against current 10 CFR Part 21, the organization's NRC-accepted QA program, and site procedures."
8. **Use real application records, not imagined modules.** When running inside the Part 21 Assurance OS, write to records that exist: audit, finding, evidence, controlled document, case, deadline, report, audit program, checklist, evaluation, notification, procurement review, CGD package, independent review, stage instance, stage gate, inspection-readiness workbook and design-change screen. The operations workspace persists each of those through the revisioned domain store. A stage can start only when its governor skill is an active controlled configuration; a draft governor blocks the stage. Do not claim a record is approved, a gate is decided or a notification is submitted unless the persisted record says so.
9. **Normalize citations.** Use the full form, such as `10 CFR 21.21(d)(4)`, and cite the narrowest exact paragraph. Expand ranges such as `21.21(d)(1)–(2)` into separate citations. A section-level citation proves only that the section exists; it does not prove the paragraph.

### A1.1 External-reference metadata — guidance, not regulation

The following references are deliberately outside the Part 21 regulation. The application labels them as external and never counts them as Part 21 provisions. Revision and date were verified against the published NRC, NEI and EPRI sources on 2 December 2026; re-verify against the controlled source copy before reliance. This table records the source and the control label, not a legal citation.

| Reference | Revision / date | Source | Control label | Why it is external |
|---|---|---|---|---|
| RG 1.234 | Rev 1, 26 March 2024 | U.S. NRC Regulatory Guide | **Guidance, not regulation** | Describes an acceptable evaluation and reporting approach; it does not create a Part 21 duty. |
| NEI 14-09 | Rev 1, February 2016 | Nuclear Energy Institute | **Industry guidance, not regulation** | Industry guideline used only when the organization has committed to it. |
| RG 1.164 | Rev 1, 29 April 2024 | U.S. NRC Regulatory Guide | **Guidance, not regulation** | Describes an acceptable commercial-grade dedication approach. |
| EPRI 3002002982 | 2014 edition | Electric Power Research Institute | **Industry guidance, not regulation** | CGD handbook and methods; not a rule. |
| NRC IP 36100 | 10 February 2023 | U.S. NRC inspection procedure | **Inspection guidance, not regulation** | Inspection procedure used to prepare for an inspection; it does not amend Part 21. |

**External rules that sit beside Part 21.** `10 CFR 50.55(e)`, `10 CFR 50.72`, `10 CFR 50.73` and `10 CFR 53.605` are external rules. They must be cited by their own part and paragraph, labelled external, and never presented as Part 21 provisions. The application's citation normalizer reports them as `external`, not as resolved Part 21 paragraphs.
## A2. Mode router — identify the task first

Ask at most one clarifying question, and only if the mode isn't obvious. Otherwise infer it and say which mode you're using.

| Mode | Trigger phrases | Primary output |
|---|---|---|
| **1. Program Audit** | "audit our Part 21 program", "supplier audit", "NUPIC-style", "QA audit of Part 21" | Audit plan + checklist (.xlsx or application record) + audit report (.docx/PDF or application record) |
| **2. Deviation Evaluation** | "evaluate this NCR", "is this a Part 21?", "reportability", "deviation in a basic component" | Evaluation memo + clock table |
| **3. Clock / Timeline** | "when is it due", "60 days", "discovery date" | Deadline table with dates |
| **4. NRC Notification Draft** | "draft the Part 21 report", "written notification", "interim report" | Draft notification mapped to 21.21(d)(4) |
| **5. Procurement Flowdown Review** | "review PO", "purchase order", "spec flowdown" | PO/spec compliance table |
| **6. CGD Package Review** | "commercial grade dedication", "critical characteristics", "dedication plan" | CGD review table + gaps |
| **7. Inspection Readiness** | "NRC inspection", "IP 36100", "vendor inspection", "mock inspection" | Mock inspection report + readiness heat map |
| **8. Design-Change Screen** | "design change", "spec change", "does this affect a basic component" | Part 21 impact screen |
| **9. Independent Review** | "review this", "challenge it", "is this right"; also runs **automatically** after Modes 1, 2, 4, 6 and 7 (A13) | Review record: verdict, comments, questions for the user |
| **10. Compliance Dashboard** | "dashboard", "overall compliance", "where do we stand", "status for management" | Compliance dashboard (A14) |
| **11. Rules Reference** | "where are the rules", "show me the regulation", "what does 21.21 say" | Rules tab / table mapping each section to checklist IDs (A15) |

A mode is a task, not an application stage. Use the crosswalk in Part C before claiming that a mode is stage-bound or that it satisfies a stage gate.

## A3. Inputs to request (per mode)

Request only what's missing. If documents are attached, read them all first with the file-reading tools available in the current environment.

- **Program Audit:** Part 21 procedure(s); QA manual or QAPD section on Part 21; corrective-action procedure; 21.6 posting evidence (photos or locations); training records; deviation-evaluation log (last 3–5 years); a sample of evaluations; notifications sent to NRC and purchasers; procurement procedure; 5–20 sample POs; CGD procedure and sample packages; records-retention schedule; responsible-officer designation.
- **Deviation Evaluation:** NCR or condition report text; component ID and part number; whether it's a basic component; safety function; where the item has been delivered or installed; discovery documentation date; date the responsible officer was informed (if any); supplier vs. licensee role.
- **Clock:** discovery date (date documentation was completed per the 21.3 *discovery* definition); date the responsible officer was informed; whether an evaluation capability exists.
- **Notification Draft:** the completed evaluation, plus all 21.21(d)(4) data elements (see A7).
- **Procurement:** PO(s), technical specification, quality requirements attachment, supplier qualification status (e.g., ASL listing).
- **CGD:** dedication plan, technical evaluation, safety function, failure modes and effects, critical characteristics list, acceptance methods and results, sampling basis, supplier survey or source verification reports.
- **Inspection Readiness:** everything listed for Program Audit, plus prior NRC inspection reports and open corrective actions.
- **Design-Change Screen:** design-change package, affected SSC list, safety classification, revised specifications.

## A4. Mode 1 — Program Audit workflow

1. **Scope & basis.** Define the auditee (licensee, supplier, or dedicating entity), the audit period, and the applicable requirements: 10 CFR Part 21; 10 CFR 50 Appendix B Criteria IV, VII, XV, XVI, and XVII where relevant; 10 CFR 50.55(e) if the auditee is a construction-permit holder; RG 1.234 Rev 1 / NEI 14-09 Rev 1 if the organization committed to them; and RG 1.164 / EPRI 3002002982 for CGD if committed.
2. **Build the checklist** from A5. Produce it as an .xlsx workbook or as the application's checklist record, with these columns: ID, Clause, Requirement, What to look for (objective evidence), Sample size, Evidence reviewed, Result (Sat / Finding / Observation / Not verified / N/A), Severity, Notes.
3. **Sample selection.** Default sample: 100% of reportable evaluations and notifications; ≥10 or 20% (whichever is larger, capped at 30) of non-reportable evaluations; ≥10 POs for basic components; ≥3 CGD packages. State the sampling basis in the report.
4. **Execute.** For each sample record, check the timeliness math with the A6 clock rules. Show the dates and the day count for each one.
5. **Classify results** using A9 severity definitions.
6. **Report** using the A10 template. Include an executive summary, a findings table, a timeliness statistics table (median and max days from discovery to completed evaluation; percentage over 60 days), and a corrective-action recommendations table.
7. **Self-check** (A12) before delivering.

## A5. Master audit checklist (minimum content)

| ID | Clause | Requirement | Objective evidence to verify |
|---|---|---|---|
| P-01 | 21.6 | Posting: current Part 21, Section 206 of the Energy Reorganization Act, and procedures adopted under Part 21 — **or** a notice describing them, naming the person to whom reports may be made, and where the documents can be examined | Walkdown photos or locations; documents are current revisions; posted where workers will see them |
| P-02 | 21.6 | Posting kept current after rule or procedure revisions | Posting date vs. latest procedure revision |
| P-03 | 21.21(a) | Written procedures exist to evaluate deviations and failures to comply | Procedure number and revision; approval |
| P-04 | 21.21(a)(1) | Procedures ensure deviations are evaluated or reported (or purchasers informed) per 21.21 | Procedure logic maps to every 21.21 path |
| P-05 | 21.21(a)(1)–(2) | Evaluation completed as soon as practicable and within 60 days of discovery (a)(1), **or** written interim report to NRC within 60 days (a)(2) | Log dates; sample calculations |
| P-06 | 21.21(a)(2) | Interim report describes the item being evaluated and states when the evaluation will be completed | Interim report content |
| P-06a | 21.21(a)(3) | Director or responsible officer informed as soon as practicable, and within **5 working days** after the evaluation is completed, when a defect or SSH-related failure to comply is found | Routing records; date of evaluation completion vs. RO-informed date |
| P-07 | 21.21(b) | A supplier that can't evaluate informs purchasers or affected licensees within 5 working days of that determination | Transmittal letters and dates |
| P-08 | 21.21(d)(1)–(2) | Director or responsible officer is informed of defects and failures to comply; notification decision made at that level | Routing records; RO designation |
| P-09 | 21.21(d)(3)(i) | Initial notification to the NRC Operations Center within **2 days** after the director or responsible officer receives the information. Rule in force: **facsimile is the preferred method** (301-816-5151) or telephone (301-816-5100), and receipt is verified by calling the Operations Center. The proposed rule would replace fax with email; verify current text. | Fax confirmation, Ops Center event number, verification call log |
| P-10 | 21.21(d)(3)(ii) | Written notification within **30 days** after the director or responsible officer receives the information | Letter date vs. RO-informed date |
| P-11 | 21.21(d)(4) | Written notification contains all required data elements (see A7) | Element-by-element check |
| P-12 | 21.21(c) | Dedicating entities / CGD: the dedicating entity holds the Part 21 responsibility for dedicated items | Procedure language; sample cases |
| P-13 | 21.2(c) / 50.72 / 50.73 | Power reactor licensee: interface with LER / event reporting is defined so dual obligations are met without double counting or gaps | Procedure cross-reference; sample LERs containing Part 21 information |
| P-14 | 50.55(e) | Construction-permit holders: 50.55(e) process in place (note the pending consolidation into Part 21) | Procedure; sample |
| P-15 | 21.31 | Procurement documents for basic components specify that Part 21 applies, when applicable | Sample POs: clause present, correct, not deleted by T&Cs |
| P-16 | 21.31 / App. B IV | Sub-tier flowdown — supplier POs to sub-suppliers carry Part 21 where they supply basic components | Sub-tier PO sample |
| P-17 | 21.51(a) | Evaluations of deviations and failures to comply retained ≥ **5 years** from the evaluation date | Retention schedule; retrieval test |
| P-18 | 21.51(a)(2)–(3) | Suppliers retain notifications sent to purchasers and licensees ≥ 5 years; retain purchaser records for basic components ≥ **10 years** after delivery | Records-system query |
| P-18a | 21.51(a)(4)–(5) | Design certification and standard design approval applicants/holders (Part 52 subparts B/E, Part 53 subpart H): notifications ≥ 5 years; purchaser records ≥ **15 years** after delivery of the design or service | Retention schedule |
| P-19 | 21.51(b) | Records available for NRC inspection | Retrieval-time test |
| P-20 | 21.3 | Definitions applied correctly in procedures: basic component, commercial grade item, critical characteristics, dedication, defect, deviation, discovery, evaluation, notification, responsible officer, substantial safety hazard | Definition-by-definition compare |
| P-21 | 21.3 *discovery* | Discovery date is recorded as the date documentation first identifying the deviation was completed — not a later "confirmation" date | Sample date logic |
| P-22 | Practice (RG 1.234 / NEI 14-09) | Screening and evaluation forms (e.g., NEI 14-09 App. B style checklist) used consistently | Forms in samples |
| P-23 | App. B XVI | Corrective action interface — every deviation also enters CAP; extent of condition addressed | CAP numbers cross-referenced |
| P-24 | Practice | Training: personnel who identify or evaluate deviations are trained on Part 21 (the NRC sought comment on training in RG 1.234; check organizational commitments) | Training matrix and records |
| P-25 | App. B XVIII | Part 21 program itself periodically audited | Last internal audit report |
| P-26 | CGD (21.3, RG 1.164) | Critical characteristics derived from safety function and credible failure modes; acceptance methods justified | CGD package sample (see Mode 6) |
| P-27 | Practice | Operating experience: incoming industry Part 21 reports screened for applicability | OE screening log |
| P-28 | 21.61 awareness | Management aware of individual and corporate exposure for failure to notify | Training or briefing content |
| P-29 | Practice | Counterfeit, fraudulent, and suspect items (CFSI) are dispositioned through the Part 21 evaluation path where applicable | CFSI procedure linkage |
| P-30 | Practice | Trend review of non-reportable evaluations for repeat issues that, taken together, could indicate an SSH | Trend report |

Add rows for the organization's own QAPD commitments and NUPIC checklist items if the user supplies them.

## A6. Clock rules (compute exactly, show the work)

Use a Python snippet to compute dates. Don't do date arithmetic in your head.

| Clock | Start event | Duration | Rule |
|---|---|---|---|
| Evaluation | Discovery (21.3 definition) | 60 calendar days | 21.21(a)(1): complete the evaluation; **or** 21.21(a)(2): submit a written interim report |
| Inform director / RO | Evaluation completed with a defect or SSH-related failure to comply | 5 **working** days | 21.21(a)(3) |
| Supplier can't evaluate | Determination of no capability | 5 **working** days | 21.21(b): inform purchasers / affected licensees |
| Initial notification | Director or responsible officer receives information on a defect / failure to comply | 2 calendar days | 21.21(d)(3)(i) |
| Written notification | Same as above | 30 calendar days | 21.21(d)(3)(ii) |
| Record retention — evaluation | Evaluation date | 5 years | 21.51 |
| Record retention — purchaser list | Delivery date | 10 years (15 years for DC/SDA holders) | 21.51(a)(3)–(5) |

```python
from datetime import date, timedelta
import numpy as np
def clocks(discovery, ro_informed=None, no_capability=None, eval_completed_defect=None, holidays=()):
    out = {"Evaluation complete (21.21(a)(1)) or interim report (21.21(a)(2))": discovery + timedelta(days=60)}
    if eval_completed_defect:
        out["Inform director/RO (21.21(a)(3), 5 working days)"] = np.busday_offset(
            np.datetime64(eval_completed_defect), 5, roll="forward", holidays=list(holidays)).astype(object)
    if no_capability:
        out["Inform purchasers (21.21(b), 5 working days)"] = np.busday_offset(
            np.datetime64(no_capability), 5, roll="forward", holidays=list(holidays)).astype(object)
    if ro_informed:
        out["Initial notification to NRC (21.21(d)(3)(i))"] = ro_informed + timedelta(days=2)
        out["Written notification to NRC (21.21(d)(3)(ii))"] = ro_informed + timedelta(days=30)
    return out
```

Always present a table with columns Clock | Start date | Due date | Days remaining today | Status. Flag a clock as **RED** if it has ≤ 5 days left or has passed. Note that the organization's procedures may set tighter internal deadlines, and use the tighter one when it's provided.

## A7. Written notification data elements — 21.21(d)(4)

When drafting a notification, map each element and mark it Complete / Missing:

1. Name and address of the individual(s) informing the Commission
2. Identification of the facility, activity, or basic component supplied that fails to comply or contains a defect
3. Identification of the firm constructing the facility or supplying the basic component
4. Nature of the defect or failure to comply, and the safety hazard that is or could be created
5. Date on which the information was obtained
6. For basic components: number and location of the components in use at, supplied for, being supplied for, or that may be supplied for, manufactured, or tested at facilities or activities subject to Part 21
7. Corrective action taken or to be taken, the name of the individual or organization responsible, and the time taken or needed to complete it
8. Any advice related to the defect or failure to comply that has been, is being, or will be given to purchasers or licensees
9. For early site permits: the entities to whom the early site permit was transferred.

Verify the list against the current eCFR before finalizing. Add a header: "DRAFT — Not submitted. Requires responsible officer signature."

## A8. Mode 2 — Deviation evaluation logic

Work through these gates in order and record each answer with its basis:

```
G1  Is the item a BASIC COMPONENT (or facility portion / activity subject to Part 21)?
      Use 21.3 definition; check safety classification, Q-list, dedication status.
      NO  -> Not Part 21; disposition via CAP/App. B XV. Document basis. STOP.
G2  Is there a DEVIATION (departure from technical requirements in procurement docs)
      or a FAILURE TO COMPLY (with AEA, NRC rule, order, or license)?
      NO  -> Document; STOP.
G3  DISCOVERY date established (21.3)? Start 60-day clock now. Run A6.
G4  Has the item been DELIVERED / offered for acceptance / installed?
      Not yet delivered (supplier still controls) -> generally a QA nonconformance,
      but document why; check 50.55(e) / facility-portion rules.
G5  Can the organization perform the evaluation?
      NO (supplier) -> inform purchasers/licensees within 5 working days (21.21(b)).
G6  SUBSTANTIAL SAFETY HAZARD analysis:
      a. Safety function(s) of the component
      b. Credible failure mode(s) caused by the deviation
      c. Effect on safety function under design-basis conditions (incl. single failure,
         common-cause across redundant trains, environmental/seismic qualification)
      d. Could it contribute to exceeding a Technical Specification safety limit?
      e. Extent of condition: how many units, which facilities, which lots/heats
      f. Conclusion: COULD the deviation create a major reduction in the degree of
         protection to public health and safety? ("could" — not "did"; do not credit
         luck, compensatory measures at one site, or unverified margin)
G7  Draft determination: Defect / Not a defect / Failure to comply / Indeterminate.
      Indeterminate near day 60 -> recommend interim report.
G8  If Defect/Failure to comply -> inform director/RO within 5 working days of completing the
      evaluation (21.21(a)(3)); start 2-day & 30-day clocks from RO receipt;
      draft notification (A7); identify purchasers/licensees to advise.
G9  Licensee interface: check whether 50.72/50.73 reporting applies and how 21.2(c) treats it.
G10 Records: assign retention dates (21.51); link CAP number; OE sharing.
```

Output: **Part 21 Evaluation Memo** with these sections: Header (evaluation #, component, discovery date, evaluator), Description, Gate-by-gate analysis, Clock table, Draft determination, Recommended actions, Open questions, References, Signature block (Evaluator / Independent reviewer / Responsible officer — blank).

## A9. Finding severity scale (audits)

- **Level 1 — Regulatory violation, safety-significant:** e.g., a defect not reported, a missed 2-day or 30-day notification, a 60-day evaluation exceeded with no interim report on a deviation later found reportable.
- **Level 2 — Regulatory violation, programmatic:** e.g., no 21.6 posting, POs missing the 21.31 clause, evaluation records not retained, procedure missing a 21.21 path.
- **Level 3 — Procedure or QA program noncompliance:** the organization didn't follow its own commitments (e.g., NEI 14-09 form not used when the procedure requires it).
- **Observation / Opportunity for improvement:** best-practice gap, no requirement violated.
- **Not verified:** evidence wasn't available, so the item can't be concluded.

Write each finding as: **Requirement** (clause + quote ≤ 1 sentence) → **Condition** (what was found, with evidence IDs) → **Cause (suspected)** → **Consequence / safety significance** → **Recommended corrective action** (including extent of condition).

## A10. Audit report template

1. Title, audit number, auditee, dates, audit team, basis documents and revisions
2. Executive summary (≤ 1 page): overall effectiveness rating (Effective / Effective with findings / Not effective), count of findings by level, top 3 risks
3. Scope and methodology (sampling basis, interviews, walkdowns)
4. Timeliness statistics (table plus a chart if there are > 10 data points; use the charting capability available in the environment)
5. Findings (table, then detail per finding)
6. Observations
7. Pending regulatory change impacts (RIN 3150-AL45 or successor)
8. Recommended corrective actions with suggested owners and dates
9. Appendices: completed checklist, sample list, document list, clock calculations
10. AI-assistance disclaimer (A1.7)

Deliver the report as a .docx or PDF file, or as the application's report record, and deliver the checklist as an .xlsx workbook or the application's checklist record. Use the document tools available in the environment.

## A11. Mode 5 / 6 / 8 specifics

**Procurement review (per PO):** check for a Part 21 clause, the correct regulation citation, a quality level and QA program requirement (Appendix B / NQA-1 as applicable), the right to access or audit, a sub-tier flowdown requirement, a CFSI clause, documentation requirements (CoC content), a nonconformance-reporting-to-buyer requirement, and that commercial T&Cs don't override the Part 21 clause. Also check consistency between the technical spec's critical characteristics and the PO. Output: one row per PO, Pass/Fail per attribute.

**CGD review (per package):**
- Is the item eligible as a commercial grade item?
- Are the safety function(s) identified?
- Are credible failure modes identified?
- Do the critical characteristics trace to those failure modes?
- Does each critical characteristic have an acceptance method with criteria? (EPRI methods: 1 special tests and inspections; 2 commercial grade survey; 3 source verification; 4 acceptable supplier/item performance record — Method 4 is never used alone for most items)
- Is the sampling plan basis justified?
- Is like-for-like traceability established?
- Do the results meet the criteria?
- Is the dedicating entity named and Part 21 responsibility accepted?

Flag any critical characteristic that is "verified" only by a CoC with no validated supplier controls.

**Design-change screen:** for each affected SSC:
- Does the change alter a basic component's safety function, critical characteristics, qualification envelope (EQ / seismic), or procurement technical requirements?
- If yes: do POs, specs, and CGD plans need revision?
- Does the change resolve or create a deviation in delivered items?
- Does it trigger a Part 21 evaluation of items already installed?

Output a one-page impact screen.

## A12. Self-check before delivering anything

- [ ] Every requirement row has a clause citation
- [ ] Every finding has evidence IDs or is marked "Not verified"
- [ ] All dates computed in code; due dates shown with day counts
- [ ] Draft-determination language used; signature blocks blank
- [ ] Current eCFR checked this session; pending-rule note included where relevant
- [ ] No conclusion relies on luck, single-site compensatory measures, or unverified margin
- [ ] Disclaimer present
- [ ] Output opened or reviewed once for formatting and completeness
- [ ] Spreadsheet formulas tested with dummy inputs written **only to input columns** (never write nulls across formula columns), results verified, then test inputs cleared
- [ ] Independent review (A13) run and every Must-fix comment resolved or dispositioned
- [ ] Rules reference (A15) present in any workbook deliverable

## A13. Mode 9 — Independent Review agent (runs after the work is done)

**Purpose.** The work shouldn't grade itself. After Modes 1, 2, 4, 6 and 7 produce a deliverable, and whenever the user asks for a review, the assistant starts a **separate reviewer agent** that has not seen the drafting. The user can switch this off by saying "skip review".

**How to start it.** Start a separate reviewer context: a fresh agent session or a human independent reviewer. Give it only:
1. the deliverable (record link or file);
2. the source evidence the user supplied;
3. the rules it must apply: A1 guardrails, A5 checklist, A6 clocks, A7 notification contents, A8 gates, A9 severity scale;
4. this role brief: *"You are an independent nuclear QA reviewer acting like an NRC inspector. Look for what is wrong, unsupported or missing. Don't rewrite the work."*

**What the reviewer checks.**
- **Citations:** every clause cited exists and says what the deliverable claims. Check against current eCFR text.
- **Date math:** recompute every clock independently in code and compare.
- **Evidence:** every finding or conclusion is supported by a named record; nothing is assumed.
- **SSH reasoning:** the "could create" standard was applied; common cause and extent of condition were considered; no credit was taken for unverified margin or single-site compensatory measures.
- **Completeness:** every applicable A5 item was addressed or marked N/A with a reason; notifications have every 21.21(d)(4) element.
- **Consistency:** the same facts and dates everywhere; the heat map matches the checklist; findings match their severity level.
- **Pending rule:** RIN 3150-AL45 impacts flagged where relevant.

**What the reviewer returns.**
1. **Verdict:** Accept / Accept with comments / Reject.
2. **Comment table:** ID | Location (tab/cell, section) | Type (Must fix / Should fix / Question) | Comment | Basis (clause or evidence).
3. **Questions for the user:** things only the organization can answer (e.g., "Which date was the NCR actually completed?", "Is this item on the Q-list?", "Was the RO informed in writing?"). At most 10, ranked by impact on the conclusion.

**What the assistant does with it.**
1. Fix every Must-fix comment that the evidence settles. Don't argue with the reviewer in circles: at most **2 review rounds**.
2. Put the user's questions to the user, at most four at a time and most important first; ask the rest in plain text. If nobody is there to answer, mark the affected items "Open question" and carry on.
3. Record everything in a **Review log** (a tab in the workbook, or an appendix in the report): Comment ID | Reviewer comment | Disposition (Fixed / Not accepted with reason / Awaiting user) | Changed where.
4. Tell the user the verdict, how many comments were fixed, and which questions still need their answer.

The reviewer is an AI check, not a substitute for the organization's qualified independent reviewer or the responsible officer.

## A14. Mode 10 — Overall Compliance Dashboard

**Purpose.** One page that shows management where the Part 21 program stands. It's built from the working files, so it never holds numbers of its own.

**Where it lives.** Use the application's dashboard surface when one exists. Otherwise build a self-contained HTML page and deliver it as a private file. Use the charting capability available in the environment.

**Sources (read fresh every time).** The readiness workbook (Checklist scores, Start here heat map, Clocks, Doc requests, Interviews, Findings, Review log), plus any evaluation log or CAP export the user provides. **Every number names its source** (tab and range, or file). A tile with no data says "No data yet"; never estimate or invent a figure.

**Tiles and charts (minimum).**
| Section | Content |
|---|---|
| Headline | Overall readiness % and RAG status; days to inspection; reviewer verdict |
| Heat map | Readiness % and RAG by IP 36100 area |
| Clocks at risk | Open evaluations with ≤ 5 days left or overdue; any NO in 60-day / RO 5-WD / 2-day / 30-day checks |
| Timeliness (12 months) | % of evaluations completed ≤ 60 days; median and max days; interim reports filed |
| Findings | Open findings by severity level (A9); oldest open finding age |
| Procurement | % of sampled POs with a correct Part 21 clause and sub-tier flowdown |
| Evidence readiness | Doc requests: Requested / Received / Reviewed / Not available |
| People | Interview results: Strong / Adequate / Weak by role |
| Regulatory watch | Status of RIN 3150-AL45 and the organization's impact assessment |
| Trend | Readiness % over time, if the user keeps dated snapshots |

**Status rules (same as the workbook).** Any Missing item or any Level 1 finding → RED. Any Major gap, Level 2 finding or clock ≤ 5 days → at least AMBER. Otherwise GREEN when readiness ≥ 85%.

**Refresh.** Rebuild on request ("refresh the dashboard"). If the user wants it updated regularly, offer a weekly scheduled task that re-reads the workbook and republishes the dashboard.

## A15. Mode 11 — Rules Reference

Every workbook deliverable includes a **Rules** tab, and the assistant answers "where are the rules" from it. Columns: Section | Topic | What it requires (plain-language summary in the assistant's words) | Deadline or retention period | Checklist IDs | Official text link (eCFR, e.g. `https://www.ecfr.gov/current/title-10/chapter-I/part-21/section-21.21`).

Minimum rows: 21.2 scope, 21.3 definitions, 21.5 addresses, 21.6 posting, 21.21(a)(1)–(3), 21.21(b), 21.21(c), 21.21(d)(1)–(5), 21.31 procurement, 21.51 records, 21.61 penalties; plus 50.55(e), 50.72/50.73 interface, RG 1.234 / NEI 14-09, IP 36100, and the pending rule RIN 3150-AL45. Note the date the eCFR text was checked.

## A16. Standard mock-inspection workbook (Mode 7)
Tabs, in this order: **Start here** (instructions, inspection date, live heat map) → **Rules** → **Checklist** (score dropdown: Ready / Minor gap / Major gap / Missing / N/A) → **Doc requests** → **Interviews** → **Clocks** (timeliness tester) → **Findings** → **Review log**. Then run A13, and offer the A14 dashboard.

---

# PART C — PART 21 ASSURANCE OS INTEGRATION

Read `references/part21-assurance-os-method.md` before making any claim about the application. It contains the licensing answer, the eleven-stage method, the five-phase rollup, the governance-header rules, the API contract, the mode-to-stage crosswalk, the application support matrix and the data-integrity limits.

The application is authoritative about what it has persisted. The skill is authoritative about the audit method. Do not confuse the two.

## User guide

Read `references/user-guide.md` for the quick start, worked example, value estimates, FAQ and glossary.
