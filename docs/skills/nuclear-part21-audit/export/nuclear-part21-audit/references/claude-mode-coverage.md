# Claude mode coverage

Generated 2026-12-02T17:50:08.373Z from the live MySQL-backed registry. A mode is covered only when its governed skill is active, its payload digest matches, its review and activation event match, and its agent route has an executable handler.

Coverage: **11/11**.

| Mode | Name | Skill ID | Version | SHA-256 | Questions | Evidence requirements | Delegates to | Human gate |
|---|---|---|---|---|---|---|---|---|
| 1 | Part 21 program audit | `part21-mode-01-program-audit` | P21-CLAUDE-MODE-01.1 | `e47513b4395a2ba2f0456277e2df03cbd8f41ee74800f8cbf3ad131a60c4e10a` | 4 | `approved-audit-plan`, `regulatory-basis-crosswalk`, `sampling-rationale`, `program-procedure-records`, `finding-evidence-register` | `part21-applicability`, `frame-scope`, `evidence-intake`, `finding-challenge`, `readiness-close` | The audit lead and a qualified nuclear quality reviewer approve the audit scope, sampling rationale, findings and report disposition. |
| 2 | Part 21 deviation evaluation | `part21-mode-02-deviation-evaluation` | P21-CLAUDE-MODE-02.1 | `2ae81d13fd307d3eeda0be8931f754ee61276fc07a8241cd6a0f3a58758e7dac` | 4 | `condition-description`, `component-or-activity-identity`, `safety-function-analysis`, `discovery-record`, `disposition-rationale` | `part21-deviation-screening`, `part21-substantial-safety-hazard`, `finding-challenge` | A qualified nuclear quality or legal reviewer approves the reportability disposition and the substantial-safety-hazard rationale. |
| 3 | Part 21 clock and timeline | `part21-mode-03-clock-timeline` | P21-CLAUDE-MODE-03.1 | `4a713d45a41d440a710ac59cf3112d1ed8161ebce000ec1959bb407c926c68f3` | 4 | `discovery-event-record`, `approved-business-calendar`, `clock-policy-version`, `notification-log`, `time-zone-and-calendar-basis` | `part21-discovery-clock`, `part21-notification` | A qualified quality reviewer confirms the discovery event, calendar basis and any clock adjustment before the deadline is relied upon. |
| 4 | NRC notification package | `part21-mode-04-nrc-notification` | P21-CLAUDE-MODE-04.1 | `6b051129f95385f76c8772594def61e8d5d203b9121323a8c5ef14d5c661a74d` | 4 | `reportability-decision`, `notification-draft`, `responsible-officer-approval`, `transmission-record`, `affected-population-list` | `part21-notification`, `part21-postings-communications`, `part21-substantial-safety-hazard` | The responsible officer and qualified quality or legal reviewer approve the notification content before transmission. |
| 5 | Procurement flowdown review | `part21-mode-05-procurement-flowdown` | P21-CLAUDE-MODE-05.1 | `ce80d2f92070c7ea0aba2960c55c1872e490678375aad19dfd55ccdcc2f78047` | 4 | `purchase-order`, `supplier-quality-agreement`, `flowdown-clause-matrix`, `sub-tier-supplier-list`, `supplier-acknowledgement` | `supplier-evaluation-transfer`, `commercial-grade-dedication`, `appendix-b-interface-control` | The procurement quality lead and supplier quality reviewer approve the flowdown adequacy determination. |
| 6 | Commercial grade dedication review | `part21-mode-06-cgd-review` | P21-CLAUDE-MODE-06.1 | `7981030c7d79373271d127d4bde468563f2ea3f5164e9fad2b42715d5d548d01` | 4 | `item-identification`, `safety-function-requirement`, `critical-characteristics-list`, `dedication-method-basis`, `acceptance-test-results`, `supplier-commercial-grade-evidence` | `commercial-grade-dedication`, `appendix-b-interface-control`, `trace-chain` | A qualified nuclear quality engineer approves the critical characteristics, dedication method and acceptance criteria. |
| 7 | Inspection readiness (IP 36100) | `part21-mode-07-inspection-readiness` | P21-CLAUDE-MODE-07.1 | `2632a3f56bf3f3a42eab73a2c047b370577221e177fc4efa5046b2d8264885fc` | 4 | `inspection-readiness-plan`, `evidence-index`, `interview-preparation-record`, `open-corrective-action-list`, `records-retrieval-test` | `readiness-close`, `appendix-b-records-audit`, `part21-postings-communications`, `part21-notification` | The responsible officer and quality manager accept the readiness position and any open corrective actions before the inspection. |
| 8 | Design change Part 21 screen | `part21-mode-08-design-change` | P21-CLAUDE-MODE-08.1 | `55bf1636e36023b28b1aaffc9ea727865e0dadf3e6e46df9061f2c334f5d4391` | 4 | `change-request`, `design-basis-comparison`, `affected-item-list`, `configuration-impact-analysis`, `design-authority-approval` | `appendix-b-interface-control`, `part21-applicability`, `trace-chain`, `part21-deviation-screening` | The design authority and a qualified nuclear quality reviewer approve the Part 21 screen and the configuration-control disposition. |
| 9 | Independent Part 21 review | `part21-mode-09-independent-review` | P21-CLAUDE-MODE-09.1 | `2810cd859f023c964263e818a6469ab8e4230c844a95955ad7c21f4f4c71a84f` | 4 | `review-scope`, `author-independent-attestation`, `source-evidence-index`, `alternative-analysis`, `review-conclusion` | `finding-challenge`, `part21-substantial-safety-hazard`, `readiness-close` | An independent reviewer who did not author the decision signs the review conclusion and any dissent. |
| 10 | Part 21 compliance dashboard | `part21-mode-10-compliance-dashboard` | P21-CLAUDE-MODE-10.1 | `8d05015aa9d9acc9e3e40721b2721891947d999a052ef72ead98a8cc726d7470` | 4 | `dashboard-metric-definitions`, `source-record-lineage`, `open-item-register`, `clock-status-snapshot`, `management-review-record` | `readiness-close`, `part21-notification`, `evidence-intake`, `supplier-evaluation-transfer` | The quality manager accepts the dashboard position and the actions assigned for every red or unknown indicator. |
| 11 | Part 21 rules reference | `part21-mode-11-rules-reference` | P21-CLAUDE-MODE-11.1 | `53af221e7ab8b4ce52e345d5780d5fd89e0ba3a9e03790548c1f6878070fc296` | 4 | `resolved-provision-id`, `ecfr-currency-check`, `client-interpretation-record`, `question-and-answer-record` | `part21-applicability`, `part21-deviation-screening`, `part21-notification` | A qualified nuclear quality or legal reviewer confirms any interpretation that will be used in a decision. |

## What each mode owns

### Mode 1 — Part 21 program audit

Application skill `part21-mode-01-program-audit` at version `P21-CLAUDE-MODE-01.1`, contract `P21-CLAUDE-MODE-01`, agent `part21-program-audit-agent`, route `agentkit.claude.mode_01_program_audit`. The mode is active and executable. It delegates deep domain work to `part21-applicability`, `frame-scope`, `evidence-intake`, `finding-challenge`, `readiness-close`. The human gate is: The audit lead and a qualified nuclear quality reviewer approve the audit scope, sampling rationale, findings and report disposition.

### Mode 2 — Part 21 deviation evaluation

Application skill `part21-mode-02-deviation-evaluation` at version `P21-CLAUDE-MODE-02.1`, contract `P21-CLAUDE-MODE-02`, agent `part21-deviation-evaluation-agent`, route `agentkit.claude.mode_02_deviation_evaluation`. The mode is active and executable. It delegates deep domain work to `part21-deviation-screening`, `part21-substantial-safety-hazard`, `finding-challenge`. The human gate is: A qualified nuclear quality or legal reviewer approves the reportability disposition and the substantial-safety-hazard rationale.

### Mode 3 — Part 21 clock and timeline

Application skill `part21-mode-03-clock-timeline` at version `P21-CLAUDE-MODE-03.1`, contract `P21-CLAUDE-MODE-03`, agent `part21-clock-timeline-agent`, route `agentkit.claude.mode_03_clock_timeline`. The mode is active and executable. It delegates deep domain work to `part21-discovery-clock`, `part21-notification`. The human gate is: A qualified quality reviewer confirms the discovery event, calendar basis and any clock adjustment before the deadline is relied upon.

### Mode 4 — NRC notification package

Application skill `part21-mode-04-nrc-notification` at version `P21-CLAUDE-MODE-04.1`, contract `P21-CLAUDE-MODE-04`, agent `part21-nrc-notification-agent`, route `agentkit.claude.mode_04_nrc_notification`. The mode is active and executable. It delegates deep domain work to `part21-notification`, `part21-postings-communications`, `part21-substantial-safety-hazard`. The human gate is: The responsible officer and qualified quality or legal reviewer approve the notification content before transmission.

### Mode 5 — Procurement flowdown review

Application skill `part21-mode-05-procurement-flowdown` at version `P21-CLAUDE-MODE-05.1`, contract `P21-CLAUDE-MODE-05`, agent `part21-procurement-flowdown-agent`, route `agentkit.claude.mode_05_procurement_flowdown`. The mode is active and executable. It delegates deep domain work to `supplier-evaluation-transfer`, `commercial-grade-dedication`, `appendix-b-interface-control`. The human gate is: The procurement quality lead and supplier quality reviewer approve the flowdown adequacy determination.

### Mode 6 — Commercial grade dedication review

Application skill `part21-mode-06-cgd-review` at version `P21-CLAUDE-MODE-06.1`, contract `P21-CLAUDE-MODE-06`, agent `part21-cgd-review-agent`, route `agentkit.claude.mode_06_cgd_review`. The mode is active and executable. It delegates deep domain work to `commercial-grade-dedication`, `appendix-b-interface-control`, `trace-chain`. The human gate is: A qualified nuclear quality engineer approves the critical characteristics, dedication method and acceptance criteria.

### Mode 7 — Inspection readiness (IP 36100)

Application skill `part21-mode-07-inspection-readiness` at version `P21-CLAUDE-MODE-07.1`, contract `P21-CLAUDE-MODE-07`, agent `part21-inspection-readiness-agent`, route `agentkit.claude.mode_07_inspection_readiness`. The mode is active and executable. It delegates deep domain work to `readiness-close`, `appendix-b-records-audit`, `part21-postings-communications`, `part21-notification`. The human gate is: The responsible officer and quality manager accept the readiness position and any open corrective actions before the inspection.

### Mode 8 — Design change Part 21 screen

Application skill `part21-mode-08-design-change` at version `P21-CLAUDE-MODE-08.1`, contract `P21-CLAUDE-MODE-08`, agent `part21-design-change-agent`, route `agentkit.claude.mode_08_design_change`. The mode is active and executable. It delegates deep domain work to `appendix-b-interface-control`, `part21-applicability`, `trace-chain`, `part21-deviation-screening`. The human gate is: The design authority and a qualified nuclear quality reviewer approve the Part 21 screen and the configuration-control disposition.

### Mode 9 — Independent Part 21 review

Application skill `part21-mode-09-independent-review` at version `P21-CLAUDE-MODE-09.1`, contract `P21-CLAUDE-MODE-09`, agent `part21-independent-review-agent`, route `agentkit.claude.mode_09_independent_review`. The mode is active and executable. It delegates deep domain work to `finding-challenge`, `part21-substantial-safety-hazard`, `readiness-close`. The human gate is: An independent reviewer who did not author the decision signs the review conclusion and any dissent.

### Mode 10 — Part 21 compliance dashboard

Application skill `part21-mode-10-compliance-dashboard` at version `P21-CLAUDE-MODE-10.1`, contract `P21-CLAUDE-MODE-10`, agent `part21-compliance-dashboard-agent`, route `agentkit.claude.mode_10_compliance_dashboard`. The mode is active and executable. It delegates deep domain work to `readiness-close`, `part21-notification`, `evidence-intake`, `supplier-evaluation-transfer`. The human gate is: The quality manager accepts the dashboard position and the actions assigned for every red or unknown indicator.

### Mode 11 — Part 21 rules reference

Application skill `part21-mode-11-rules-reference` at version `P21-CLAUDE-MODE-11.1`, contract `P21-CLAUDE-MODE-11`, agent `part21-rules-reference-agent`, route `agentkit.claude.mode_11_rules_reference`. The mode is active and executable. It delegates deep domain work to `part21-applicability`, `part21-deviation-screening`, `part21-notification`. The human gate is: A qualified nuclear quality or legal reviewer confirms any interpretation that will be used in a decision.
