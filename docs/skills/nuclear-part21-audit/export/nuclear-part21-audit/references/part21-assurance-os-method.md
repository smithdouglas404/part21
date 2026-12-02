# Part 21 Assurance OS method

Generated 2026-12-02T17:50:08.373Z. The method is loaded from the active controlled configuration, not from this document. This reference records the eleven-stage binding at export time.

| Stage | Title | Governor | Active version | Phase | Human gate |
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

## Operating rule

The method map is read-only. A stage with no active governor reports a block; the application does not substitute a sub-capability or a nearby skill. The stage governor owns the stage interview, evidence requirements, human gate and completion signal. Sub-capabilities provide depth and are not a substitute for the governor.

## Runtime endpoints

- `GET /api/part21/method?auditId=<AUDIT_ID>`
- `GET /api/part21/regulatory-graph?auditId=<AUDIT_ID>`
- `GET /api/part21/agent-brief?auditId=<AUDIT_ID>`

## Limits

The method is an operating model, not a legal interpretation. Part 21 applicability, reportability and notification decisions require qualified nuclear quality, legal and compliance review.
