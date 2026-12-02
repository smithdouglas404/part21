# User guide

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
3. **The assistant confirms the mode** and requests any missing must-have inputs (one question at most when it can infer the rest).
4. **Review the draft outputs.** Checklists come as an editable sheet and reports as an editable doc, or as Word/Excel/PDF if you ask.
5. **Answer the reviewer's questions.** When the work is done, an independent reviewer agent checks it and sends you a short list of questions only you can answer. Your answers close the open items.
6. **See the big picture.** Ask for "the compliance dashboard" any time for an overall status page built from the workbook.
7. **Apply your judgment and sign.** Edit conclusions, then route for your organization's own independent review and responsible-officer approval under your procedures.

### Tips for best results
- Give **exact dates** for discovery and RO-informed. Most timeliness errors start with a fuzzy discovery date.
- State your **role**: licensee, supplier, dedicating entity, or CP/COL holder. The obligations differ.
- Name your **commitments** (RG 1.234 / NEI 14-09, RG 1.164 / EPRI CGD guidance, NQA-1 edition) so the audit checks what you actually committed to.
- For audits, include the **full evaluation log**, not just the samples, so the assistant can compute timeliness statistics.
- Ask for "**licensee view**" or "**supplier view**" if you want the checklist filtered.

## B4. Worked example (abbreviated)

> **User:** Supplier view. NCR-0412: 40 relief valves (safety-related, Q-list) shipped to two utilities; set-pressure test used an out-of-calibration gauge. NCR completed Nov 3, 2026. QA VP informed Nov 20.
>
> **Assistant (summary):**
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

Track actual hours for your first 5–10 uses of each mode. Replace the table values with your medians and re-run the formula. Ask the assistant: "Recalculate time savings with these volumes and rates: …"

### B6.4 What does *not* get faster
- Engineering judgment on substantial safety hazard (deliberately kept human)
- Physical walkdowns, interviews, and testing
- Responsible-officer review and signature
- Collecting records the organization can't produce (the skill only makes these gaps visible sooner)

## B7. FAQ

**1. Can the assistant decide whether something is reportable?**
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
It can prepare for and support one. Supply the NUPIC checklist sections and the assistant merges them with the Part 21 master checklist. It doesn't replace NUPIC qualification or auditor certification.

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
Ask the assistant to "update the nuclear-part21-audit skill for the final Part 21 rule." It proposes edits to the checklist, clocks, and definitions for you to review and save.

**19. How accurate are the time-saving numbers?**
They're planning estimates for an experienced user. Use B6.3 to replace them with your own measured data.

**20. What's the single best way to get value fast?**
Run Mode 3 (clocks) on every open deviation today, then Mode 5 on your last 20 POs for basic components. Both are quick, and both catch real exposure.

**21. Where are the rules?**
In the workbook's **Rules** tab: each Part 21 section in plain language, its deadline, the checklist items it drives, and a link to the official eCFR text. The Checklist also cites the exact clause on every row.

**22. Does anything check the assistant's work?**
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
