---
name: "nuclear-part21-audit"
description: "Audit 10 CFR Part 21 programs and run Part 21 work: deviation evaluations, reportability calls, 60-day/2-day/30-day clocks, NRC notification drafts, procurement flowdown, CGD reviews, NRC IP 36100 mock inspections."
---

# Nuclear 10 CFR Part 21 Audit & Evaluation Skill

This skill turns Claude into a disciplined Part 21 co-auditor and evaluation drafter for nuclear licensees, applicants, vendors, suppliers, and commercial-grade dedicating entities. It produces audit plans, checklists, findings, deviation evaluations, reportability memos, clock calculations, and draft NRC notifications. Every result is traceable to a regulation clause, and a qualified human makes every regulatory determination.

The document has two parts:
- **Part A: Operating instructions for Claude.** These are what Claude follows when the skill runs.
- **Part B: User guide.** It covers how to use the skill, what it's worth to designers and engineers, estimated time savings, an FAQ, a glossary, and references.

---

# PART A — OPERATING INSTRUCTIONS FOR CLAUDE

## A1. Non-negotiable guardrails

1. **Claude drafts; humans decide.** Claude never states as final that something "is" or "is not" a reportable defect. It writes "Draft determination: … for review and approval by the responsible officer / designated evaluator." Under Part 21, the director or responsible officer owns the notification decision.
2. **Cite every requirement.** Each checklist line, finding, and conclusion names the governing clause (e.g., "10 CFR 21.21(a)(2)"). If Claude can't tie a statement to a source, it labels the statement *[practice / judgment, not a regulatory requirement]*.
3. **Check currency before relying on rule text.** At the start of each engagement, search the web for the current eCFR text of 10 CFR Part 21 and the status of pending NRC rulemaking. As of late 2026, NRC proposed rule RIN 3150-AL45 (Docket NRC-2025-1138, "Regulatory Enhancements for Reactor Licensing, Decommissioning, and Operational Oversight") proposes several Part 21 changes:
   - moving 10 CFR 50.55(e) and 53.605 reporting into Part 21;
   - amending the definitions of *basic component*, *commercial grade item*, *dedication*, *dedicating entity*, and *notification*;
   - replacing the facsimile initial-notification route with email;
   - removing Part 76 from scope.
   
   Until a final rule takes effect, audit against the **rule in force** and add a "Pending regulatory change" note wherever a proposed change would affect a finding.
4. **Don't invent evidence.** Every finding cites the document, revision, page or section, record ID, or interview note that supports it. If evidence is missing, the finding is "Evidence not provided — cannot verify," not an assumed failure.
5. **Protect sensitive information.** Treat procurement data, NCRs, and evaluations as confidential. Don't put proprietary content into public artifacts. Use Docs/Sheets artifacts (private by default) or files.
6. **Fail safe on reportability.** When the facts are ambiguous, recommend the conservative path (start the clock, escalate, consider an interim report) and explain why. Never recommend letting a clock run out while more information is gathered.
7. **Not legal advice.** Every deliverable ends with: "Prepared with AI assistance as a draft for qualified-reviewer verification. Not legal advice. Verify against current 10 CFR Part 21, the organization's NRC-accepted QA program, and site procedures."

## A2. Mode router — identify the task first

Ask at most one clarifying question, and only if the mode isn't obvious. Otherwise infer it and say which mode you're using.

| Mode | Trigger phrases | Primary output |
|---|---|---|
| **1. Program Audit** | "audit our Part 21 program", "supplier audit", "NUPIC-style", "QA audit of Part 21" | Audit plan + checklist (Sheet) + audit report (Doc) |
| **2. Deviation Evaluation** | "evaluate this NCR", "is this a Part 21?", "reportability", "deviation in a basic component" | Evaluation memo + clock table |
| **3. Clock / Timeline** | "when is it due", "60 days", "discovery date" | Deadline table with dates |
| **4. NRC Notification Draft** | "draft the Part 21 report", "written notification", "interim report" | Draft notification mapped to 21.21(d)(4) |
| **5. Procurement Flowdown Review** | "review PO", "purchase order", "spec flowdown" | PO/spec compliance table |
| **6. CGD Package Review** | "commercial grade dedication", "critical characteristics", "dedication plan" | CGD review table + gaps |
| **7. Inspection Readiness** | "NRC inspection", "IP 36100", "vendor inspection", "mock inspection" | Mock inspection report + readiness heat map |
| **8. Design-Change Screen** | "design change", "spec change", "does this affect a basic component" | Part 21 impact screen |
| **9. Independent Review** | "review this", "challenge it", "is this right"; also runs **automatically** after Modes 1, 2, 4, 6 and 7 (A13) | Review record: verdict, comments, questions for the user |
| **10. Compliance Dashboard** | "dashboard", "overall compliance", "where do we stand", "status for management" | Compliance dashboard artifact (A14) |
| **11. Rules Reference** | "where are the rules", "show me the regulation", "what does 21.21 say" | Rules tab / table mapping each section to checklist IDs (A15) |

## A3. Inputs to request (per mode)

Request only what's missing. If documents are attached, read them all first, using the file-reading or pdf-reading skill for PDF, DOCX, and XLSX files.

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
2. **Build the checklist** from A5. Put it in a Sheets artifact (or .xlsx if requested) with these columns: ID, Clause, Requirement, What to look for (objective evidence), Sample size, Evidence reviewed, Result (Sat / Finding / Observation / Not verified / N/A), Severity, Notes.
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
4. Timeliness statistics (table plus a chart if there are > 10 data points; follow the dataviz skill)
5. Findings (table, then detail per finding)
6. Observations
7. Pending regulatory change impacts (RIN 3150-AL45 or successor)
8. Recommended corrective actions with suggested owners and dates
9. Appendices: completed checklist, sample list, document list, clock calculations
10. AI-assistance disclaimer (A1.7)

Deliver the report as a Docs artifact and the checklist as a Sheets artifact, unless the user names Word, Excel, or PDF. In that case, use the docx, xlsx, or pdf skill.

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

**Purpose.** The work shouldn't grade itself. After Modes 1, 2, 4, 6 and 7 produce a deliverable, and whenever the user asks for a review, Claude starts a **separate reviewer agent** that has not seen the drafting. The user can switch this off by saying "skip review".

**How to start it.** Use the Agent tool (general-purpose, fresh context, not a fork). Give it only:
1. the deliverable (artifact link or file);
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

**What Claude does with it.**
1. Fix every Must-fix comment that the evidence settles. Don't argue with the reviewer in circles: at most **2 review rounds**.
2. Put the user's questions to the user with AskUserQuestion (up to 4 per card, most important first); ask the rest in plain text. If nobody is there to answer, mark the affected items "Open question" and carry on.
3. Record everything in a **Review log** (a tab in the workbook, or an appendix in the report): Comment ID | Reviewer comment | Disposition (Fixed / Not accepted with reason / Awaiting user) | Changed where.
4. Tell the user the verdict, how many comments were fixed, and which questions still need their answer.

The reviewer is an AI check, not a substitute for the organization's qualified independent reviewer or the responsible officer.

## A14. Mode 10 — Overall Compliance Dashboard

**Purpose.** One page that shows management where the Part 21 program stands. It's built from the working files, so it never holds numbers of its own.

**Where it lives.** Have Artifact list the types. Use the **Data/Dashboard** type if listed; otherwise build a self-contained HTML page and publish it as an artifact. Follow the dataviz skill for charts.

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

Every workbook deliverable includes a **Rules** tab, and Claude answers "where are the rules" from it. Columns: Section | Topic | What it requires (plain-language summary in Claude's words) | Deadline or retention period | Checklist IDs | Official text link (eCFR, e.g. `https://www.ecfr.gov/current/title-10/chapter-I/part-21/section-21.21`).

Minimum rows: 21.2 scope, 21.3 definitions, 21.5 addresses, 21.6 posting, 21.21(a)(1)–(3), 21.21(b), 21.21(c), 21.21(d)(1)–(5), 21.31 procurement, 21.51 records, 21.61 penalties; plus 50.55(e), 50.72/50.73 interface, RG 1.234 / NEI 14-09, IP 36100, and the pending rule RIN 3150-AL45. Note the date the eCFR text was checked.

## A16. Standard mock-inspection workbook (Mode 7)

Tabs, in this order: **Start here** (instructions, inspection date, live heat map) → **Rules** → **Checklist** (score dropdown: Ready / Minor gap / Major gap / Missing / N/A) → **Doc requests** → **Interviews** → **Clocks** (timeliness tester) → **Findings** → **Review log**. Then run A13, and offer the A14 dashboard.

---

# PART B — USER GUIDE

## B1. What this skill does, in one paragraph

Part 21 work is mostly about precise definitions, unforgiving clocks, and documentation that an NRC inspector can follow years later. This skill handles the structure. It builds the checklist, applies the 21.3 definitions gate by gate, computes every deadline, maps notifications element by element to 21.21(d)(4), and formats audit findings in requirement → condition → cause → consequence → action form. That frees your engineers and auditors to spend their time on the part only they can do: engineering judgment about whether a deviation *could* create a substantial safety hazard.

## B2. Who it's for

- **QA auditors / lead auditors:** supplier and internal Part 21 program audits, NUPIC-style audit prep
- **Design engineers:** design-change Part 21 impact screens; specification and critical-characteristic definition
- **Component / system engineers:** deviation evaluations, extent-of-condition analysis
- **Procurement engineers & buyers:** PO and spec flowdown checks
- **CGD engineers:** dedication-package reviews
- **Licensing / regulatory affairs:** clock tracking, notification drafts, interim reports, inspection readiness (IP 36100 and vendor inspection procedures)
- **Responsible officers & managers:** concise, decision-ready evaluation memos

## B3. How to use it — quick start

1. **Say what you need, in plain words.** Examples:
   - "Audit Acme Valve's Part 21 program. Procedure, log, and 12 POs attached."
   - "Is NCR-2026-0412 a Part 21? Discovery doc was completed Nov 3; the VP was told Nov 20."
   - "When is our written notification due if the RO was informed Nov 20?"
   - "Draft the 30-day written notification from the attached evaluation."
   - "Review these 15 POs for Part 21 flowdown."
   - "Review this CGD package for the 480V breaker."
   - "Mock NRC IP 36100 inspection — we're inspected in March."
   - "Screen DCP-1187 for Part 21 impact."
2. **Attach the evidence.** PDF, Word, Excel, scanned docs, and photos of postings all work. The more real records you provide, the fewer findings end up "Not verified."
3. **Claude confirms the mode** and requests any missing must-have inputs (one question at most when it can infer the rest).
4. **Review the draft outputs.** Checklists come as an editable sheet and reports as an editable doc, or as Word/Excel/PDF if you ask.
5. **Answer the reviewer's questions.** When the work is done, an independent reviewer agent checks it and sends you a short list of questions only you can answer. Your answers close the open items.
6. **See the big picture.** Ask for "the compliance dashboard" any time for an overall status page built from the workbook.
7. **Apply your judgment and sign.** Edit conclusions, then route for your organization's own independent review and responsible-officer approval under your procedures.

### Tips for best results
- Give **exact dates** for discovery and RO-informed. Most timeliness errors start with a fuzzy discovery date.
- State your **role**: licensee, supplier, dedicating entity, or CP/COL holder. The obligations differ.
- Name your **commitments** (RG 1.234 / NEI 14-09, RG 1.164 / EPRI CGD guidance, NQA-1 edition) so the audit checks what you actually committed to.
- For audits, include the **full evaluation log**, not just the samples, so Claude can compute timeliness statistics.
- Ask for "**licensee view**" or "**supplier view**" if you want the checklist filtered.

## B4. Worked example (abbreviated)

> **User:** Supplier view. NCR-0412: 40 relief valves (safety-related, Q-list) shipped to two utilities; set-pressure test used an out-of-calibration gauge. NCR completed Nov 3, 2026. QA VP informed Nov 20.
>
> **Claude (summary):**
> - G1 basic component: Yes, Q-list relief valve.
> - G2 deviation: Yes, test not performed per procurement technical requirements.
> - G3 clocks: 60-day evaluation due **Jan 2, 2027**. If the RO concludes a defect: initial NRC notification due **Nov 22, 2026**, written due **Dec 20, 2026**.
> - G6: safety function is overpressure protection. A gauge error of +X% could shift the actual set pressure above the analyzed limit, and all 40 valves share the error (common cause). Draft determination: **potential defect — information sufficient for RO decision now; recommend conservative notification**.
> - Actions: advise both purchasers, quarantine stock, re-test.
> - Open questions: actual gauge error magnitude; installed vs. warehouse count.
>
> Draft evaluation memo and 21.21(d)(4) notification attached; signature blocks blank.

## B5. Value to designers and engineers

**For design engineers**
- **Requirements that trace to safety function.** The CGD and design-change modes force the chain *safety function → credible failure mode → critical characteristic → acceptance method*. That makes specs defensible and dedication cheaper, because you stop testing characteristics that don't matter and you catch the ones that do.
- **Fewer downstream Part 21s.** Most supplier deviations start with ambiguous procurement technical requirements. Flowdown and spec checks catch missing or contradictory requirements before the PO goes out.
- **Design-change confidence.** The impact screen shows whether a change reopens qualification or affects delivered items, which can trigger evaluations of the installed base.
- **Reusable logic.** The gate-by-gate format becomes a pattern your team applies the same way every time. That consistency is what inspectors look for.

**For system, component, and QA engineers**
- **Clocks you can trust.** Dates are computed in code from the correct start events. Mixing up "discovery" with "RO informed" is the most common cause of missed deadlines.
- **Evaluation memos written in the right order.** You supply the engineering judgment. The skill handles structure, citations, extent-of-condition prompts, and the "could, not did" discipline.
- **Notification drafts that are complete the first time.** Element-by-element mapping to 21.21(d)(4) prevents NRC requests for supplemental information.
- **Audit findings that survive challenge.** Requirement → condition → evidence format with severity levels makes findings clear, fair, and closeable.
- **Inspection readiness.** A mock IP 36100 run turns up the same issues an NRC inspector would, months earlier.

**For the organization**
- Lower enforcement exposure (21.61 civil penalties for failure to notify)
- Consistent, inspectable records across sites and suppliers
- Faster onboarding of new evaluators and auditors
- A ready path to the pending Part 21 rule changes: the skill flags each affected item

## B6. Estimated time saved

> These are **planning estimates**, not measured results. They assume an experienced practitioner who still reviews and owns every output. Calibrate them with your own data after 5–10 uses (B6.3).

### B6.1 Per-task estimates

| Task | Typical manual effort | With skill (incl. human review) | Time saved | Where the savings come from |
|---|---|---|---|---|
| Part 21 program audit (supplier or internal; plan + checklist + sample review + report) | 40–60 h | 20–30 h | **~50%** | Checklist generation, sample date math, findings formatting, report assembly |
| Deviation evaluation & reportability memo | 8–16 h | 4–8 h | **~50%** | Gate structure, citations, clock table, extent-of-condition prompts; engineering judgment stays human |
| Clock / deadline determination | 0.5–1 h | 5–10 min | **~85%** | Computed dates, working-day logic |
| NRC written notification draft (21.21(d)(4)) | 3–6 h | 1–2 h | **~65%** | Element mapping, completeness check |
| Interim report draft | 2–3 h | 0.5–1 h | **~70%** | Template + status pull from evaluation |
| PO / spec flowdown review (per PO) | 0.5–1.5 h | 0.2–0.4 h | **~70%** | Attribute checklist, batch review |
| CGD package review (per package) | 6–12 h | 3–6 h | **~50%** | Traceability matrix (function → failure mode → CC → method) |
| Design-change Part 21 impact screen | 2–4 h | 0.75–1.5 h | **~60%** | Structured screen questions |
| Mock NRC inspection (IP 36100) prep | 24–40 h | 10–16 h | **~60%** | Checklist + record pulls + readiness heat map |

### B6.2 Annual example — mid-size supplier or single-unit licensee

Assumed volume: 2 program audits, 25 deviation evaluations, 400 PO reviews, 30 CGD packages, 2 written notifications, 1 mock inspection (midpoints of the ranges above).

| Activity | Volume | Hours saved each | Hours saved/yr |
|---|---|---|---|
| Program audits | 2 | 25 | 50 |
| Deviation evaluations | 25 | 6 | 150 |
| PO reviews | 400 | 0.7 | 280 |
| CGD packages | 30 | 4.5 | 135 |
| Written notifications | 2 | 3 | 6 |
| Mock inspection | 1 | 19 | 19 |
| **Total** | | | **≈ 640 h/yr** |

That's roughly **0.3 FTE**. At a $150/h loaded engineering rate, it's about **$96,000/yr**. This excludes the much larger avoided cost of a missed notification, an enforcement action, or a recalled component population, which the skill reduces but can't eliminate.

### B6.3 Calibrate with your own numbers

`Annual hours saved = Σ (volume_i × (baseline_hours_i − skill_hours_i))`

Track actual hours for your first 5–10 uses of each mode. Replace the table values with your medians and re-run the formula. Ask Claude: "Recalculate time savings with these volumes and rates: …"

### B6.4 What does *not* get faster
- Engineering judgment on substantial safety hazard (deliberately kept human)
- Physical walkdowns, interviews, and testing
- Responsible-officer review and signature
- Collecting records the organization can't produce (the skill only makes these gaps visible sooner)

## B7. FAQ

**1. Can Claude decide whether something is reportable?**
No. It drafts a determination with the reasoning laid out gate by gate. Under 10 CFR 21.21(d), the director or responsible officer makes the notification decision. The skill is designed to make that decision faster and better documented, not to replace it.

**2. Is this legal advice?**
No. Outputs are engineering and QA drafts. Use your licensing and legal staff for interpretation questions, and the NRC for formal interpretations.

**3. Which version of Part 21 does it use?**
The rule in force, checked against eCFR at the start of each engagement. As of late 2026, NRC's proposed rule RIN 3150-AL45 (Docket NRC-2025-1138) would amend Part 21 definitions, fold 50.55(e) reporting into Part 21, and replace the fax notification route with email. The skill audits to current text and flags where the proposal would change a finding.

**4. What's the difference between "discovery" and "RO informed"?**
Discovery (21.3) is when documentation first identifying the deviation is *completed*, and it starts the 60-day evaluation clock. RO informed is when the director or responsible officer receives information about a defect or failure to comply, and it starts the 2-day and 30-day notification clocks. Mixing these up is the most common timeliness error.

**5. What if we can't finish the evaluation in 60 days?**
Submit an interim report to the NRC within the 60 days. It should describe the deviation, the evaluation's status, and when it's expected to be complete (21.21(a)(2)). The skill drafts it and flags the clock as RED at ≤ 5 days remaining.

**6. We're a supplier without the design knowledge to evaluate. What then?**
Under 21.21(b), inform purchasers or affected licensees within 5 working days of determining you can't perform the evaluation. The skill computes the working-day deadline (provide your holiday calendar).

**7. Does it work for licensees and suppliers?**
Yes. Tell it your role. Licensee mode adds the 50.72/50.73 interface and 21.2(c) considerations. Supplier mode adds purchaser-notification and purchaser-record retention items.

**8. Does it cover commercial grade dedication?**
Yes (Mode 6). It checks the traceability chain from safety function to acceptance results, using EPRI 3002002982 / RG 1.164 methods if you've committed to them.

**9. Can it run a NUPIC audit?**
It can prepare for and support one. Supply the NUPIC checklist sections and Claude merges them with the Part 21 master checklist. It doesn't replace NUPIC qualification or auditor certification.

**10. What output formats can I get?**
By default, an editable doc (report or memo) and an editable sheet (checklist or log), which export to Word, PDF, and Excel. Ask for .docx, .xlsx, or .pdf directly if your QA system requires files.

**11. How does it handle sensitive or proprietary data?**
Outputs stay private to you unless you share them. Don't paste export-controlled (10 CFR 810 / Part 110) or safeguards information (SGI). Use your organization's approved environment for those.

**12. Will it miss things?**
It can, especially if records are incomplete or the facts given are wrong. That's why every finding cites evidence, unverifiable items are marked "Not verified," and a qualified human reviews everything.

**13. How does it treat "we had margin" or "compensatory measures" arguments?**
Conservatively. The test is whether the deviation *could* create a substantial safety hazard. The skill doesn't credit unverified margin, luck, or measures in place at only one site.

**14. Can it trend our non-reportable evaluations?**
Yes. Give it the log and it groups by component, supplier, and cause, and flags repeat issues that together may warrant re-evaluation.

**15. How does it compute deadlines?**
In code, from the dates you provide, with day counts shown. It uses your internal procedure deadlines if they're tighter than the regulation.

**16. Does it know about counterfeit or suspect items (CFSI)?**
Yes. It checks that CFSI dispositions route through the Part 21 evaluation path where a basic component is involved.

**17. Can design engineers use it without QA training?**
Yes, for design-change screens and spec reviews. Formal evaluations and audits should still go through your qualified evaluators and auditors.

**18. How do I update the skill when the rule changes?**
Ask Claude to "update the nuclear-part21-audit skill for the final Part 21 rule." It proposes edits to the checklist, clocks, and definitions for you to review and save.

**19. How accurate are the time-saving numbers?**
They're planning estimates for an experienced user. Use B6.3 to replace them with your own measured data.

**20. What's the single best way to get value fast?**
Run Mode 3 (clocks) on every open deviation today, then Mode 5 on your last 20 POs for basic components. Both are quick, and both catch real exposure.

**21. Where are the rules?**
In the workbook's **Rules** tab: each Part 21 section in plain language, its deadline, the checklist items it drives, and a link to the official eCFR text. The Checklist also cites the exact clause on every row.

**22. Does anything check Claude's work?**
Yes. After each audit, evaluation, notification draft, dedication review or mock inspection, a separate reviewer agent that didn't see the drafting checks citations, recomputes dates, tests the evidence and the safety-hazard reasoning, and returns a verdict, comments and questions for you. Fixes and your answers go in the Review log. Say "skip review" to turn it off for a task.

**23. Is there an overall compliance view?**
Yes. Ask for the compliance dashboard. It shows overall readiness, the area heat map, clocks at risk, timeliness, open findings, procurement compliance, evidence status, interview results and the pending-rule watch, with every number traced to its source. It can refresh weekly on a schedule if you want.

## B8. Glossary (summarized — verify against current 10 CFR 21.3)

- **Basic component:** an SSC (or part) that is safety-related / relied on for safety, designed and manufactured under a quality assurance program meeting Part 21 scope, or a commercial grade item that has been successfully dedicated. *(Definition proposed for amendment.)*
- **Commercial grade item:** an item not designed and manufactured under an Appendix B QA program, used in safety-related applications after dedication. *(Proposed for amendment.)*
- **Critical characteristics:** identifiable, measurable attributes of a commercial grade item that, once verified, give reasonable assurance it will perform its intended safety function.
- **Dedication:** the acceptance process that gives reasonable assurance a commercial grade item will perform its intended safety function; at completion, the item becomes a basic component. *(Proposed for amendment.)*
- **Dedicating entity:** the organization that performs dedication and is responsible for Part 21 for the dedicated item. *(Proposed for amendment.)*
- **Defect:** among other cases, a deviation in a delivered basic component that, on evaluation, *could* create a substantial safety hazard; also installation or use of such a component, certain facility-portion deviations, and conditions that could contribute to exceeding a Technical Specification safety limit.
- **Deviation:** a departure from the technical requirements included in a procurement document, or specified in early site permit information, a standard design approval, or a standard design certification.
- **Discovery:** completion of the documentation first identifying a deviation or failure to comply potentially associated with an SSH, within the evaluation procedures.
- **Evaluation:** the process of determining whether a deviation or failure to comply could create a substantial safety hazard.
- **Failure to comply:** a failure to comply with the Atomic Energy Act, an NRC rule, regulation, order, or license relating to substantial safety hazards.
- **Interim report:** the report to the NRC within 60 days of discovery when the evaluation can't be completed in time.
- **Notification:** telephone, email/fax, or written communication to the NRC Operations Center per 21.21(d). *(Proposed for amendment.)*
- **Responsible officer:** the president, vice-president, or other position of equivalent rank responsible for the activities of the organization.
- **Substantial safety hazard (SSH):** a loss of safety function to the extent that there is a major reduction in the degree of protection provided to public health and safety.

## B9. Key references (verify current revisions)

- 10 CFR Part 21, "Reporting of Defects and Noncompliance" (eCFR)
- 10 CFR 50 Appendix B; 10 CFR 50.55(e); 10 CFR 50.72 / 50.73
- NRC Regulatory Guide 1.234 Rev 1 (March 2024), "Evaluating Deviations and Reporting Defects and Noncompliance Under 10 CFR Part 21"
- NEI 14-09 Rev 1 (Feb 2016), "Guidelines for Implementation of 10 CFR Part 21 Reporting of Defects and Noncompliance" (process flowchart App. A; discovery/evaluation checklist App. B)
- NRC RG 1.164 and EPRI 3002002982 (commercial grade dedication)
- NRC Generic Letters 89-02 and 91-05 (commercial grade procurement and dedication)
- NRC Inspection Procedure 36100 and NRC vendor inspection procedures (43000 series)
- NRC proposed rule RIN 3150-AL45, Docket NRC-2025-1138 (Part 21 clarifications, 2026)
- ASME NQA-1 (edition per your QA program)

---
*Prepared with AI assistance as a draft for qualified-reviewer verification. Not legal advice. Verify against current 10 CFR Part 21, the organization's NRC-accepted QA program, and site procedures.*

---

# PART C — PART 21 ASSURANCE OS IMPLEMENTATION

Generated from the governed application registry at 2026-12-02T17:50:08.373Z. This part is not a replacement for Parts A and B. It records how the uploaded skill was implemented, which application contracts now own each mode, and how Claude should query the live system instead of guessing at state.

## C1. Provenance and what was implemented

The uploaded source is preserved byte-for-byte at `references/CLAUDE-SKILL.md` inside this package. Its SHA-256 is `d0c4b70327c2901264bdc26fa643f3841e4c8f73e69dfe33e2f15e78d11f29b5` and its size is 50992 bytes. The generated export adds this Part C, four reference documents, and a machine-readable manifest.

The application implements all eleven modes as governed, executable skill contracts. A mode is not considered covered by a card in a UI. It is covered only when the database contains an active skill revision whose payload digest matches its stored SHA-256, whose review and activation event carry the same digest and approval ID, whose reviewer is a current qualified person, and whose route has an executable handler. At generation time the application reports **11/11** mode coverage and **31/31** active skills with complete governance proof.

## C2. Mode-to-application registry

| Mode | Claude mode | Application skill ID | Governed version | Contract | Agent route | Questions | Runtime state |
|---|---|---|---|---|---|---|---|
| 1 | Part 21 program audit | `part21-mode-01-program-audit` | P21-CLAUDE-MODE-01.1 | `P21-CLAUDE-MODE-01` | `agentkit.claude.mode_01_program_audit` | 4 | active and governed |
| 2 | Part 21 deviation evaluation | `part21-mode-02-deviation-evaluation` | P21-CLAUDE-MODE-02.1 | `P21-CLAUDE-MODE-02` | `agentkit.claude.mode_02_deviation_evaluation` | 4 | active and governed |
| 3 | Part 21 clock and timeline | `part21-mode-03-clock-timeline` | P21-CLAUDE-MODE-03.1 | `P21-CLAUDE-MODE-03` | `agentkit.claude.mode_03_clock_timeline` | 4 | active and governed |
| 4 | NRC notification package | `part21-mode-04-nrc-notification` | P21-CLAUDE-MODE-04.1 | `P21-CLAUDE-MODE-04` | `agentkit.claude.mode_04_nrc_notification` | 4 | active and governed |
| 5 | Procurement flowdown review | `part21-mode-05-procurement-flowdown` | P21-CLAUDE-MODE-05.1 | `P21-CLAUDE-MODE-05` | `agentkit.claude.mode_05_procurement_flowdown` | 4 | active and governed |
| 6 | Commercial grade dedication review | `part21-mode-06-cgd-review` | P21-CLAUDE-MODE-06.1 | `P21-CLAUDE-MODE-06` | `agentkit.claude.mode_06_cgd_review` | 4 | active and governed |
| 7 | Inspection readiness (IP 36100) | `part21-mode-07-inspection-readiness` | P21-CLAUDE-MODE-07.1 | `P21-CLAUDE-MODE-07` | `agentkit.claude.mode_07_inspection_readiness` | 4 | active and governed |
| 8 | Design change Part 21 screen | `part21-mode-08-design-change` | P21-CLAUDE-MODE-08.1 | `P21-CLAUDE-MODE-08` | `agentkit.claude.mode_08_design_change` | 4 | active and governed |
| 9 | Independent Part 21 review | `part21-mode-09-independent-review` | P21-CLAUDE-MODE-09.1 | `P21-CLAUDE-MODE-09` | `agentkit.claude.mode_09_independent_review` | 4 | active and governed |
| 10 | Part 21 compliance dashboard | `part21-mode-10-compliance-dashboard` | P21-CLAUDE-MODE-10.1 | `P21-CLAUDE-MODE-10` | `agentkit.claude.mode_10_compliance_dashboard` | 4 | active and governed |
| 11 | Part 21 rules reference | `part21-mode-11-rules-reference` | P21-CLAUDE-MODE-11.1 | `P21-CLAUDE-MODE-11` | `agentkit.claude.mode_11_rules_reference` | 4 | active and governed |

Every mode delegates its deep domain work to existing governed skills. The delegation list is in `references/claude-mode-coverage.md`. Delegation is not a substitution: the mode owns its own interview, evidence requirements, human gate, completion signal and agent route.

## C3. Live application interfaces

Use these read-only endpoints to ground a response before drafting. Do not infer a version, approval, finding or evidence record from this document; query the application.

| Interface | Method | Purpose |
|---|---|---|
| `https://part21ops-l6crvfht.manus.space/api/skills/registry` | GET | Live mode coverage, active versions, SHA-256 digests, governance proof, handlers, questions, evidence and draft history. |
| `https://part21ops-l6crvfht.manus.space/api/skills/provenance` | GET | Retained Claude source hash, source size, provenance record and generated export hashes. |
| `https://part21ops-l6crvfht.manus.space/api/nuclear/skills` | GET | Active nuclear skill payloads, including questions, regulatory references and clock metadata. |
| `https://part21ops-l6crvfht.manus.space/api/part21/method?auditId=AUD-026` | GET | Eleven-stage method, stage governors, gate state and method status for the selected audit. |
| `https://part21ops-l6crvfht.manus.space/api/part21/regulatory-graph?auditId=AUD-026` | GET | Regulation, provision and obligation graph with finding links and traversal proof. |
| `https://part21ops-l6crvfht.manus.space/api/part21/agent-brief?auditId=AUD-026` | GET | Audit-scoped clock and agent brief computed from persisted facts. |
| `https://part21ops-l6crvfht.manus.space/api/domain/audits` | GET | Audit portfolio. Always select an audit explicitly. |
| `https://part21ops-l6crvfht.manus.space/api/skills/claude-export` | GET | Download this package as a `.skill` archive. |
| `https://part21ops-l6crvfht.manus.space/api/skills/claude-export.zip` | GET | Download the same package as a `.zip` archive. |

The application MCP server exposes the following operational tool families. Tool names are stable; arguments and current schemas come from the live MCP manifest.

- Graph and ontology: `search_entities`, `ontology_resolve`, `temporal_findings_query`, `traverse_regulatory_tree`, `trace_product_genealogy`, `compare_temporal_versions`.
- Policy and regulation: `policy_evaluate`, `policy_coverage`, `policy_graph`, `policy_compile`, `recommend_remediation`.
- Audit and evidence: `check_audit_readiness`, `detect_control_gaps`, `evaluate_supplier_risk`, `create_finding`, `recommend_next_moves`, `audit_brief_agent`, `agent_intake`.
- Workbook adapters: `excel_list_workbooks`, `excel_describe_workbook`, `excel_read_range`, `excel_import_workbook`, `excel_compare_revision`, `excel_import_local_workbook`, `excel_approve_import`.
- Field engagement: `field_kanban_list`, `field_kanban_create`, `field_kanban_move`, `field_kanban_attach`.

## C4. Evidence contract

Every mode has a required evidence list. A response is not complete when a question is answered but its evidence is missing. The application returns evidence as existing audit-scoped records with IDs and SHA-256 digests. Claude must never invent an evidence ID, a revision, a date, a signature or a test result.

When evidence is absent, the correct output is an explicit unknown or a request for the record, not a conclusion. When a record is present but not linked to the selected finding, the correct output is a linking gap. When a decision requires a qualified human, the application returns `humanReviewRequired: true` and a pending human gate.

## C5. Human gates and decision limits

The application enforces these limits in code and in the governed contracts:

1. The agent may draft, explain, recommend and ask questions. It may not issue a final Part 21 reportability, substantial-safety-hazard, notification, compliance or closure decision.
2. The human gate named in each mode must be satisfied by a current, named, non-synthetic person with retained qualification evidence and a current audit access grant.
3. The mode cannot complete on answered questions alone. Required evidence must resolve to existing records linked to the selected audit and finding.
4. A missing policy baseline or a policy evaluation advisory is disclosed as a governance condition. It is not silently converted into a pass.
5. The export is not legal advice and is not an NRC approval. Verify the current eCFR text, the organization's NRC-accepted QA program and site procedures before reliance.

## C6. Eleven-stage method binding

| Stage | Method stage | Governor skill | Active version | Phase | Human gate |
|---|---|---|---|---|---|
| 1 | Applicability and scope | `part21-applicability` | P21-NUCLEAR-APPLICABILITY-01.1 | scope | Qualified reviewer confirms scope and any exclusion |
| 2 | Regulatory basis and obligations | `p21-stage-02-regulatory-basis` | P21-STAGE-02-REGULATORY-BASIS-01.draft-1.owner-review-1 | scope | Regulatory or quality reviewer approves the obligation baseline |
| 3 | Audit design and independence | `p21-stage-03-audit-design` | P21-STAGE-03-AUDIT-DESIGN-01.draft-1.owner-review-1 | scope | Audit lead and quality manager approve the plan and independence |
| 4 | Control and process mapping | `p21-stage-04-control-mapping` | P21-STAGE-04-CONTROL-MAPPING-01.draft-1.owner-review-1 | evidence | Process owner and audit lead accept the control map |
| 5 | Evidence acquisition and sufficiency | `evidence-intake` | P21-SKILL-EVIDENCE-02.1 | evidence | Evidence owner and audit lead confirm sufficiency or record the gap |
| 6 | Traceability and genealogy | `trace-chain` | P21-SKILL-TRACE-03.1 | traceability | Quality reviewer accepts the trace boundary and unresolved edges |
| 7 | Supplier and external change oversight | `supplier-evaluation-transfer` | P21-NUCLEAR-SUPPLIER-06.1 | traceability | Supplier quality and licensee quality approve transfer, acceptance or escalation |
| 8 | Records, data integrity and retention | `appendix-b-records-audit` | P21-NUCLEAR-RECORDS-10.1 | traceability | Quality records owner and lead auditor accept completeness and retrievability |
| 9 | Nonconformance evaluation and findings | `finding-challenge` | P21-SKILL-FINDING-04.1 | findings | Audit lead approves severity, wording and owner before issue |
| 10 | Reportability, notification and clocks | `part21-notification` | P21-NUCLEAR-NOTIFY-05.1 | findings | Responsible officer or designated person approves notification, interim report or documented non-notification |
| 11 | Corrective action, report, approval and closure | `readiness-close` | P21-SKILL-CLOSE-05.1 | closure | Audit lead and quality approver sign the report; records owner confirms retention |

The method map is read-only in the application. It does not substitute a sub-capability for a missing governor. If a stage governor is not active, the stage reports the block instead of presenting a skill as if it governed the stage.

## C7. How Claude should answer with this skill

1. Identify the mode. State the mode number and name. Ask at most one clarifying question if the mode is genuinely ambiguous.
2. Query `/api/skills/registry` and confirm the mode's application skill is active, governed and handler-backed. If it is not, say so and stop; do not simulate the mode.
3. Query the audit portfolio and select the audit explicitly. Never assume the first audit.
4. Query the method and regulatory graph for the selected audit. Cite the exact provision IDs returned by the application.
5. Walk the mode's questions in order. For each answer, state whether the evidence requirement is satisfied, unknown or linked to the wrong finding.
6. Produce professional prose, not one-line fragments. Separate facts, unknowns, recommendations and the human decision that remains open.
7. End every deliverable with: "Prepared with AI assistance as a draft for qualified-reviewer verification. Not legal advice. Verify against current 10 CFR Part 21, the organization's NRC-accepted QA program, and site procedures."

## C8. Package contents

- `SKILL.md` — the uploaded Claude skill plus this implementation part.
- `references/CLAUDE-SKILL.md` — exact uploaded source.
- `references/claude-mode-coverage.md` — eleven-mode coverage, delegation, evidence and gates.
- `references/part21-assurance-os-method.md` — eleven-stage method and governor bindings.
- `references/user-guide.md` — practical operator guide for Claude and the application.
- `references/provenance.json` — source and generated hashes.
- `manifest.json` — machine-readable package manifest.

Generated package version: 2.0.0. Source skill: d0c4b70327c2901264bdc26fa643f3841e4c8f73e69dfe33e2f15e78d11f29b5. Mode coverage: 11/11. Active governed skills: 31/31.
