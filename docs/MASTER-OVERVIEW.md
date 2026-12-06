# Part 21 Assurance OS and AI Exchange: master overview

Prepared 6 December 2026. Covers the business value, features, architecture, the role AI plays (and doesn't), the harness, the value of reusing agent skills and MCP servers, FinOps and TokenOps, an honest comparison with the industry, a review of the product with recommendations, pricing, packaging and an open-source position. Every market figure is sourced and dated at the end.

---

## 1. The problem

**10 CFR Part 21** is the rule that makes every company in the US nuclear supply chain responsible for finding and reporting defects that could create a substantial safety hazard.

**Who it covers.** It applies to licensees and to suppliers of basic components: hardware, software and services, wherever the supplier is. The NRC estimates about 2,000 licensees, vendors and fuel and waste facilities are in scope [1].

**The clocks.** The rule runs on hard deadlines:
- evaluate within 60 days of discovery, or send an interim report;
- inform a responsible officer within 5 working days of the evaluation;
- give the NRC initial notice within 2 days of the officer receiving the information;
- send the NRC a written report within 30 days of that same receipt [2].

**Enforcement is real.**
- In fiscal year 2024 the NRC's vendor inspectors issued 18 nonconformances and 3 Part 21 violations against vendors [3].
- In 2023 inspections found inadequate Part 21 notification procedures at a software vendor and at a testing-services firm whose staff later pled guilty over false calibration certificates [4].
- The NRC cites failures to evaluate "as soon as practicable", such as a returned part left unevaluated for six months [5].

**The workload is about to grow sharply.**
- The May 2025 executive orders set a goal of 400 GW of US nuclear capacity by 2050, against about 97 GW today, with 10 large reactors under construction by 2030 [6].
- In June 2026 the DOE offered up to $17.5 billion in loans for long-lead equipment [7].
- The Nuclear Energy Institute's November 2026 supply-chain report calls supplier readiness "a core risk" to large-scale deployment and points to limited qualified manufacturing capacity and certification barriers [8].
- More suppliers, more commercial-grade dedication and more first-of-a-kind components mean more deviations to evaluate on the clock.

**The people are getting scarcer.**
- The NRC itself lost a net of about 500 staff between July 2024 and June 2026, mostly to retirement [9].
- Industry surveys have long put a third or more of utility staff near retirement eligibility [10].

**And the rule itself is changing.** The NRC's proposed rule of 24 September 2026 revises 10 CFR 21.21 and consolidates other defect-reporting sections into Part 21, with a final rule expected in 2027 [11]. Programs will run two rule sets side by side for a while.

**Today's tools don't connect the pieces.** Part 21 work is typically spread across corrective-action systems, spreadsheets, email and binders. The evidence for a decision, the regulation it rests on, and the clock it runs against are rarely in one place, and nobody can replay what was known when.

## 2. What we built

Two products that work together.

### 2.1 Part 21 Assurance OS
A system for running Part 21 work end to end, where every step is grounded in the regulation's own text and every decision is made and signed by a qualified person.

**The case from observation to notice.** A shop-floor observation is screened into a case with a documented discovery date, evaluated by engineering, reviewed by quality, decided by the responsible officer, and closed with the right notices prepared, signed and sent:
- interim report;
- NRC initial notice;
- NRC written report;
- notices to customers and purchasers.

Separation of duties is enforced: whoever proposes can't co-approve.

**Six clocks computed, not typed in.**
- Evaluation, interim report, officer notification, supplier notification, NRC initial and NRC written.
- Each is derived from recorded facts and a reviewed business calendar, with its citation.
- A step done late shows as late, never as done.
- A clock worker writes notices when a boundary is crossed.

**Regulation text you can check.**
- 10 CFR Part 21 (119 provisions) and Part 50 Appendix B (42 provisions) are ingested from the eCFR, pinned to a date and hashed.
- Every citation in the process and in every skill is resolved against that text.
- A citation to a paragraph that doesn't exist fails instead of rendering.

**Governed skills.**
- The Part 21 audit method is implemented as eleven modes and 31 governed skill contracts. Each one declares its questions, required evidence, citations, human gate and output.
- A skill can't be activated until its citations resolve and a reviewer approves it.

**Bitemporal knowledge graph.**
- Products, suppliers, evidence, people, changes and findings are linked.
- Each fact records when it was true and when it was recorded, so you can reconstruct what was known on any date.

**Evidence vault.** Files are stored with SHA-256 checksums, chain of custody and verification.

**Six operating records.**
- The audit program, deviation evaluation, NRC notification, procurement review, commercial-grade dedication package and independent review.
- Each has revisions, a transition graph, immutable events and controlled outputs.

**Visual workflow (Dify).**
- The case flow runs in Dify and calls the app's MCP tools, waiting on people where a decision is needed.
- Admins watch every flow live; users see a read-only path for their case.
- The flow is backed up daily and after changes (last five kept) and can be restored from the admin screen.

**Field capture and voice.**
- Observations, photos and voice notes go in from the field through a Muse-compatible connector, with a preview before anything is saved.
- A voice advisor answers questions about the Part 21 manual.

**People bring their own model keys.**
- Each person adds an Anthropic, OpenAI or Gemini key, held in Nasiko's secret store, not in the app.
- Every call is recorded against the person who made it, so cost goes to whoever used it.
- An administrator may let a company key cover people without one.

**Health and self-repair.**
- The app checks its integrations every 10 minutes without using any model calls.
- An optional self-repair schedule (off by default) can restart or redeploy, and only proposes code changes; it never merges them.

**Packages for inspectors.** A case exports as a package (HTML and JSON) with discovery, evaluation, sign-offs, notice versions and their 21.21(d)(4) elements.

**Proven under load.**
- 500 audits were run through the Dify flow:
  - 250 good scenarios were all processed;
  - 250 bad scenarios were all refused;
  - 225 exports were all verified.
- The two demonstration audits, Apex (a failure) and Vanguard (a success), are kept apart from real audits.

### 2.2 AI Exchange (the skills hub)
A marketplace and shared library of skills, agents, MCP servers and documents. Every item is scanned automatically and approved by a person before it's listed (**Skill in the Loop**), and carries a hallmark showing:
- where it came from, down to the GitHub commit;
- its license;
- the scan result;
- who approved it.

It imports from public libraries:
- Anthropic's skills;
- Superpowers;
- ECC;
- Matt Pocock's skills;
- any GitHub repository.

It sells premium items through Clerk Billing, and it is itself an MCP server, so Claude Code, Nasiko and Dify can search it and install from it. It lists 421 items today. Full documentation: `ai-exchange/docs/AI-EXCHANGE.md`.

## 2a. Added on 6 December 2026

**Two-step sign-in for everyone.** Password sign-in now needs a 6-digit code from an authenticator app every time. People set it up at their next sign-in (scan a QR code, enter a code, save 8 one-time recovery codes). A code can't be reused. An administrator can reset a lost phone under People. Sign-in through Clerk (Google, email code) requires an authenticator app as well, set in Clerk, and the app refuses a Clerk session that skipped the second step. For enterprises, single sign-on through their own identity provider (SAML or OIDC through Clerk) puts MFA under their existing policy.

**Versioned rule sets, pinned to each case.** A rule set is the approved configuration revisions (method, policy, business calendar, regulatory baseline, ontology, authorization policy, audit profiles), the eCFR snapshot of Part 21 and the rule-engine version. Its id is a hash of those parts. Every case records the rule set it was opened under, the one it is judged under now and, at closure, the one it closed under. Closed cases never change. Deadlines are computed with the business calendar of the case's own rule set, so a new holiday calendar can't move a closed case's dates.

**Update check with impact analysis.** Admin → Rule-set updates checks eCFR for Part 21 sections amended since the snapshot, lists the newest Federal Register rules and proposed rules touching Part 21, and lists configuration revisions waiting for approval. For each open case it shows what would change and which decided gates a reviewer should re-confirm. An administrator, QA lead or responsible officer then moves chosen open cases to the version in force, with a reason kept on each case. The same check is an MCP tool, `check_rule_updates`, that the Nasiko agent can call (read only), with a new skill, `part21-rule-update-validator`, telling it how to validate and brief. Agents can't approve a revision or move a case. Code updates still ship as reviewed releases through Railway: a validated application doesn't rewrite its own code.

**Ontology 0.2.0.** Adds the Part 21 concepts the app now records (24 classes, 32 relationships): the case, deviation, failure to comply, defect, substantial safety hazard, basic component, commercial grade item, dedication, dedicating entity, procurement document, evaluation, interim report, determination, NRC and purchaser notifications, deadlines, sign-offs, eCFR snapshot and provision, rule-set version, governed skill and organizations. Nothing is removed, so the current graph stays valid. The four definitions the NRC's proposed rule revises carry a definition version. It is proposed as a draft and takes effect only when a qualified reviewer approves it. The ontology downloads as OWL/Turtle, and each audit's graph as RDF triples in which every relationship also carries its valid time and recorded time where they are known, so the temporal record survives export.

**Temporal graph.** Yes: the knowledge graph is bitemporal. Each fact has the time it was true (valid time) and the time it was recorded (transaction time), with append-only revisions, so the graph can be read as it stood on any date. Separately, Temporal (the workflow engine) runs the statutory clocks.

## 3. Business value

| For | Value | How the product delivers it |
|---|---|---|
| Responsible officer | Fewer missed or late notices | Six clocks computed from facts, supervised continuously, late shown as late |
| Quality lead | Defensible decisions at inspection | Every decision links to evidence, the exact regulation text and who signed, with what was known when |
| Engineering | Less time writing evaluations from scratch | AI drafts the evaluation and notice text from the case record; engineers edit and sign |
| Supplier | A Part 21 program that a small team can run | The process, clocks, notices and flowdown come built in |
| Executive | Lower risk of enforcement and of shipping a defect | Earlier screening, enforced separation of duties, complete records |
| Finance | AI cost that is visible and owned | Each person's own key; a ledger of every call by person, feature and model |
| IT and security | AI that fits a regulated estate | Model-agnostic, keys never in the app, single-tenant deployment, no autonomous decisions |
| Every AI team | Reuse instead of rebuild | Governed skills and MCP tools published once in AI Exchange and reused by every agent |

The NRC's own estimate of the paperwork burden is small: about $8.8 million a year across industry for reporting and records [1]. The real cost is elsewhere:
- a missed deviation that becomes an enforcement action;
- a defect that ships;
- a schedule slip on a first-of-a-kind project.

That is where the value case should be made, with customer data once pilots run.

## 4. How AI is used, and what it is never allowed to do

**AI assists:**
- drafts evaluations and notice text (marked AI-drafted, saved as a revision for a person to review);
- answers questions grounded only in the case's own records, the graph and verbatim regulation excerpts;
- suggests the next question to close a gate;
- screens and summarises;
- searches precedent across earlier audits.

**AI never:**
- decides whether something is a defect, a substantial safety hazard or reportable;
- signs, approves, closes, prepares, signs or sends a notice;
- computes, extends or restarts a statutory clock;
- invents records, counts, approvals or compliance verdicts.

**How that is enforced:**
- **In code, not only in prompts.** Every decision step calls `requireSignedInPerson`, which refuses any agent or integration token. The MCP tool for decisions exists only so an agent can confirm the refusal.
- **Grounding.** The model receives a bounded packet (the case's records, graph context, computed clock state and up to four verbatim excerpts of regulation with their snapshot date), and it is told to label anything missing as unknown.
- **No substitutes.** When the model provider fails, the answer is "Provider unavailable; no AI recommendation issued".
- **Traceability.** Every model call is a recorded tool call, with the run, the packet, the model that actually answered, the tokens used and who paid.

This matches how the leading nuclear AI firms describe the NRC's current view: AI is treated as a tool, and liability stays with a person [12].

## 5. Architecture

```
 eCFR (Part 21, App. B) ─► snapshots + hashes ─► provisions ─► citation resolver
                                                                   │
  People (sign-in, 14 roles, 16 permission areas) ─► Part 21 Assurance OS ──┼─► case engine + 6 clocks ─► clock worker / notices
                                │                                  ├─► governed skills (31) ─► human gates
                                │                                  ├─► bitemporal graph + evidence vault (MySQL)
                                │                                  └─► MCP server (49 tools; decision tools refuse agents)
                                │                                              ▲
             ┌──────────────────┼───────────────────┐                          │
             ▼                  ▼                   ▼                          │
        Nasiko (LLM router,   Dify (visual case   AI Exchange (skills, agents, │
        per-person keys,      flow, waits for     MCP servers, documents;      │
        cost ledger, A2A,     people, calls MCP)  Skill in the Loop) ──────────┘
        MCP gateway)
             │
   Anthropic · OpenAI · Gemini (the customer's own keys)
```

**Hosting.** Everything runs on Railway:
- the Part 21 project: app, MySQL, Nasiko, and the Dify services (API, worker, web, gateway, plugin daemon);
- a separate AI Exchange project: app and PostgreSQL.

**Data.** Each customer's data stays in its own database. The design is single-tenant, which suits nuclear data and export-control obligations (10 CFR Part 810).

**Durability.**
- The clock worker scans deadlines and writes idempotent notices.
- Temporal workflows are supported for durable supervision but are not configured in the hosted demo.

## 6. The harness

"Harness" here means the machinery around the models that makes them safe and repeatable.

- **Runtime harness:**
  - **Nasiko** routes every model call as the signed-in person, records a flow for that person, enforces which MCP tools each agent may use (allow, ask or block), and keeps the cost ledger.
  - **Dify** runs the case flow visually and pauses on human-input forms.
  - **AI Exchange** supplies vetted skills and tools.
  - The app's own **agent runtime** binds a skill revision to a person, audit and finding, records every tool call and stops at the human gate.
- **Operations harness:**
  - a health monitor every 10 minutes, with no model calls;
  - a self-repair schedule, off by default;
  - Dify flow backups and drift checks against the flow definition held in code;
  - stress tests of 500 audits.
- **Build harness:**
  - Claude Code with the ECC and Superpowers engineering skills, and test-first development;
  - a test suite of 482 tests, of which 475 pass. The seven failures were already there before the 6 December changes and are listed in section 9.

## 7. Why reuse of agent skills and MCP servers matters

**The industry has standardised on both.**
- MCP is now run by the Linux Foundation's Agentic AI Foundation. Its SDKs passed 5 billion downloads by November 2026 [13], and the official registry listed tens of thousands of servers by late 2026 [14].
- Anthropic donated the Agent Skills standard to the same foundation in October 2026. More than 70 agent platforms have adopted it; a million skills have been published and nearly 280 million installed [15].

**The opportunity is no longer to build skills and tools, but to govern them.** The same surveys show the gaps:
- only 12% of large companies run MCP in broad production [14];
- 53% of open-source MCP servers rely on static keys [14];
- command-injection flaws were found in 43% of popular servers tested [14].

**For this platform, reuse means:**
- **Write once, use everywhere.** A Part 21 skill or MCP tool published in AI Exchange is available to Claude Code, Nasiko agents and Dify flows without new connector code.
- **Governed reuse.** Regulated work uses only Governed items, whose citations resolve and whose activation a qualified person approved. Everything else is at least scanned and reviewed.
- **Lower cost and risk.** Fewer one-off integrations to build, secure and validate. One place to retire an item when it turns out to be wrong.
- **A product in itself.** Premium and Regulated packs are sold through AI Exchange.

## 8. FinOps and TokenOps

AI spend is now mainstream FinOps work:
- 98% of FinOps practitioners managed AI spend in 2026, against 31% two years earlier [16];
- 93% of organisations in McKinsey's May 2026 survey exceeded their AI budgets [17];
- IDC found 90.5% of enterprises over their 2026 token budget by August [18].

**What the platform does today (FinOps):**
- **Attribution by design.** Each person's own key and every call recorded (person, feature, provider, model, input and output tokens, cost, who paid, success). That is the per-key ownership the FinOps Foundation calls the minimum control [19].
- **Showback.** A usage report by person and feature; company-key use is visible and opt-in.
- **Prices from the router.** Model prices come from Nasiko's catalogue, not from the code.

**TokenOps (spending fewer tokens per outcome):**
- regulation excerpts capped at four of 700 characters;
- answers capped at 1,200 tokens;
- the "make it longer" repair pass only for answers under 120 words, so long answers aren't billed twice;
- health checks that use no tokens;
- self-repair off by default.

**Next steps:**
- Put the token caps, excerpt sizes and the repair threshold in an admin TokenOps screen.
- Add budgets with alerts per person and per audit.
- Report **cost per completed case step** (for example, cost per evaluation draft accepted), which is the unit-economics measure IDC and the FinOps Foundation recommend [18][19].
- Add prompt caching for the stable parts of the packet.
- Export usage in the FOCUS format when version 1.5 is ratified [19].

## 9. Audit result: hard-coded values, fallbacks and thresholds

Full record: `docs/HARD-CODING-AUDIT.md`.

**Compliance thresholds.** Every clock and gate traces to a paragraph of 10 CFR Part 21, and tests check the citations against the regulation's words.

**Fixed on 6 December:**
- An unused file of sample figures was deleted.
- The MCP server was renamed from "demo" to `part21-assurance-os`.
- Three addresses no longer fall back to production or to a vendor when a setting is missing.

**Remaining non-CFR numbers.** These are engineering limits or presentation heuristics, none of which decides compliance:
- a precedent-similarity cut-off;
- a minimum answer length;
- token caps;
- file-size limits.

They are listed with a recommendation to move them into settings.

**"Fallbacks".** The only two are opt-in switches: the company key, and the built-in agent used when no Muse connector exists.

**Seven failing tests.** All were failing before the changes:
- one in grounding (`ai-grounding`);
- one in the cross-site request check (`api-guard`);
- two in event-log paging (`event-store`);
- three in scoping precedent search to the audits a person may see (`precedent-scope`).

They test mocked database calls and should be fixed before any validation work.

## 10. Industry comparison: an honest view

**AI for nuclear operations is funded and moving fast:**
- **Nuclearn:** $10.5M Series A in September 2025, deployed at more than 65 reactors; started with corrective-action screening [12].
- **Atomic Canyon:** $7M seed in May 2025, document search starting at Diablo Canyon [20].
- **Everstar:** about $13.5M in total funding by November 2025. In 2026 NuScale deployed its Gordian platform across licensing, quality assurance and supply chain [21].

**Nuclear quality software is crowded at the system-of-record level:**
- **FACILEX ATOMIC** screens events against Part 21 and 50.72/73 with clock rules [22];
- **V5 Ultimate** advertises Part 21 evaluation with a 60-day clock [23];
- **Forged Operations** puts document control, corrective action, supplier management and dedication on one record, with an AI layer that "stops before it commits" [24];
- **ETHANY eQSL** has run qualified-supplier lists since 2002 [25].

**What is genuinely different here:**
1. **Regulation text that is verified.** Citations resolve against hashed eCFR snapshots and fail when wrong. Most products cite regulations as labels.
2. **Decisions refused to AI in code.** Signatures and determinations need a signed-in person, and the record proves it.
3. **What was known when.** The bitemporal graph and evidence vault let an inspector replay a decision.
4. **Model-agnostic, bring your own key, with a cost ledger.** The customer controls models and spend.
5. **A governed skills and MCP layer (AI Exchange)** that other AI tools can reuse. No nuclear competitor offers this as a product.

**Where it is weaker today:**
- **No customers yet, and no validation package** (IQ/OQ/PQ, a software quality assurance plan, traceability) for use as a system of record.
- **Single-tenant deployment with no single sign-on;** no SOC 2 or ISO 27001 report and no software bill of materials (SBOM).
- **Missing supporting workflows that competitors have:** corrective-action programme, document control, qualified-supplier list and training.

**Verdict.** As a Part 21 decision-support and evidence layer that sits on top of a customer's existing QA and corrective-action systems, it is ahead on traceability and governance of AI. As a full nuclear QMS it is not a competitor and shouldn't pretend to be. Position it as the **assurance and decision layer**, integrate with the systems of record, and use AI Exchange as the distribution channel for governed skills.

## 11. Review and recommendations

### 11a. New features worth building
1. **Two rule sets with effective dates.** Prepare for the 2027 Part 21 final rule: diff eCFR snapshots, flag affected skills and clocks, and keep each open case on the rule in force at discovery [11].
2. **NRC operating-experience feed.** Ingest the NRC's public Part 21 report log [26] and match new notices against the customer's suppliers, part numbers and open cases.
3. **Supplier portal and flowdown.** Let suppliers receive Part 21 flowdown, acknowledge it and send inbound notifications straight into a case. This is the network effect.
4. **Counterfeit, fraudulent and suspect items (CFSI) screening** at receipt and dedication, using the NRC and EPRI guidance [27].
5. **A validation package and evaluation harness.**
   - The quality documents a licensee needs: IQ/OQ/PQ, a software QA plan and a traceability matrix.
   - Scored evaluation sets for each AI feature (accuracy of drafts, citations and refusals), re-run on every model change.
6. **Single sign-on, user provisioning and multi-site tenancy** for enterprise.

### 11b. Extending what exists
- Extend the clocks to 10 CFR 50.72 and 50.73 event reporting, which shares the discovery and screening steps.
- Build connectors to corrective-action systems (Maximo, SAP), so cases start from real condition reports.
- Publish the 31 governed Part 21 skills to AI Exchange as the Regulated pack, and keep the two registries in sync.
- Move the other five operating records into Dify flows like the case flow.
- Build a FinOps screen: budgets, alerts, and cost per completed step.

### 11c. User experience: do menus change with the role?
**Yes, in both products.**
- In Part 21 Assurance OS, each menu item belongs to one of 16 permission areas and shows only when the person holds that area's read permission. A shop-floor user sees a short menu; an administrator sees all 26 items.
- In AI Exchange, Review, Libraries and Admin appear only for reviewers and admins.

Two improvements would keep the menus from overwhelming people:
- **A "My work" home for each role.** For example, the responsible officer lands on cases waiting for a signature, with clocks.
- **Admin and configuration screens grouped behind one Settings entry,** so even administrators see a working menu first.

### 11d. Pricing (proposal to test with customers)
Modern B2B AI pricing has moved to hybrid models: a platform or seat fee plus a usage or outcome meter. 57% of hypergrowth companies use hybrid models, and buyers prefer the predictability [28]. Bain finds most AI meters charge for output rather than outcome [29].

Because customers bring their own model keys, the platform can stay out of token resale altogether. That is simpler and more trusted in a regulated market.

| Tier | Who | What | Price model (starting points to test) |
|---|---|---|---|
| **Community** (free, open source) | Students, small suppliers evaluating | The Part 21 skills pack, citation verifier and MCP server definitions; self-hosted; no case engine | Free |
| **Supplier** | Small and mid suppliers of basic components | Hosted case engine, six clocks, notices, evidence vault, 1 site, up to 15 people | Platform fee per site per year, low five figures |
| **Professional** | Large vendors, engineering firms, new-reactor developers | Everything, plus Dify flows, graph, multiple sites, AI Exchange Regulated pack | Platform fee per site plus named signer seats (responsible officers and approvers) |
| **Enterprise** | Utilities, fleets, reactor vendors | Self-hosted container or private cloud, single sign-on, validation package, support SLA, integrations | Annual licence from mid six figures, plus implementation |

Models are always the customer's own keys (BYOK). If a customer wants hosted AI, sell prepaid assist credits at cost plus a margin.

**AI Exchange keeps its own ladder:**
- Free;
- Pro: $19 a month;
- Regulated: $79 a month;
- a future Team plan per seat.

### 11e. Getting a customer running: credentials, Nasiko and Dify
**Credentials today:**
- Each person adds a model key on the People & AI page, held in Nasiko's secret store, with a check that it works.
- Administrators can add a company key and choose whether it covers people without one.

**Make it easier:**
- a first-run setup wizard that tests each key, shows the models it unlocks and their prices, and picks a default;
- sealed hand-over of service secrets, as already used for AI Exchange and Clerk, so no one pastes a secret into a screen.

**Why not one shared platform.** Nuclear data, export control (10 CFR Part 810) and customers' own QA programs make a shared, multi-customer cloud the wrong default; Nuclearn runs single-tenant per plant for the same reason [12]. Offer two packages:

1. **Self-contained container bundle:**
   - one Docker Compose (or Helm) package with the app, MySQL, Nasiko, Dify and its stores, and optionally Temporal;
   - a setup script that generates every secret locally;
   - an optional local-model profile (an open-weight model behind Nasiko's router) for sites that can't call external APIs.
2. **Enterprise wiring guide** for customers who already run some of these pieces:
   - the modules;
   - the order to wire them: database, Nasiko, model keys, the app, Dify import, MCP connector, AI Exchange connector, single sign-on;
   - the settings each one needs, and a health page that confirms each link.

The guide should be written from the deployment that exists today.

## 12. Should a version be open-source?

**Yes, as a deliberately limited "open core".** Open-source the parts that build trust and spread the standard, and keep the parts that carry liability, data and operations.

- **Open source (Apache-2.0):**
  - the Part 21 skills pack with its citation bindings;
  - the eCFR ingestion and citation verifier;
  - the MCP tool definitions;
  - AI Exchange's scanner.

  These make the product the reference implementation for Part 21 skills, and they are what developers and the AAIF ecosystem will reuse.
- **Commercial:**
  - the case engine and clocks;
  - the human-in-the-loop decision record;
  - Dify flows, the Nasiko wiring, the governed registry and the validation package;
  - hosting and support.

**Before publishing anything:**
- The Part 21 repository currently carries an MIT licence. Making it public would open everything, so split the open parts into their own repository first.
- Keep ECC's MIT notice in any redistribution.
- Scan the history for secrets.

## 13. Fine-tuning the value statements with Exa, Parallel and Perplexity

Exa and Parallel are already connected to this workspace, and every market figure in this document came from them, with dates. To keep the statements current and relevant:

1. **Keep a claims register.** Store every value statement with its source, date and the query that found it. Make it a skill in AI Exchange (for example, `market-claims-refresh`), so any agent can run it the same way.
2. **Refresh on a schedule.** Run the queries monthly as a Claude scheduled task: Part 21 enforcement, NRC rulemaking, nuclear AI funding, FinOps survey figures, MCP and Skills adoption. Re-check each claim, and flag any figure older than 12 months or any that changed.
3. **Tune for the audience.**
   - For a utility, lead with enforcement and schedule risk.
   - For a supplier, lead with the cost of running a Part 21 program with a small team.
   - For an investor, lead with market growth and the deployment target.
4. **Add Perplexity.**
   - Its Sonar API speaks the OpenAI request format, so it can be added to Nasiko's router as another provider, letting agents use it with the same cost ledger.
   - The Perplexity connector in this workspace is only for rebuilding dashboards, not for search.
5. **Expose search to the platform's own agents.** Connect Exa's MCP server to Nasiko, so agents researching a case's operating experience can search with sources.

---

## Sources

1. NRC, "Utility Perspective on 10 CFR Part 21", Vendor Oversight Workshop, June 2024 (estimates: ~2,000 entities in scope; ~88 reports a year; industry burden ~$8.8M): https://www.nrc.gov/docs/ML2415/ML24157A065.pdf
2. 10 CFR 21.21, eCFR, current as of 3 December 2026: https://www.ecfr.gov/current/title-10/section-21.21
3. NRC, The Vendor Times 2024 Rev 1 (FY2024: 21 vendor activities, 18 nonconformances, 3 Part 21 violations): https://www.nrc.gov/docs/ML2436/ML24365A178.pdf
4. NRC, CNRA WGSUP Regulatory Update, March 2024 (FY2023 violations; Mistras; software vendor): https://www.nrc.gov/docs/ML2426/ML24261B897.pdf
5. NRC, Engine Systems Inc. vendor inspection report, January 2022: https://www.nrc.gov/docs/ML2134/ML21344A208.pdf
6. Congressional Research Service, Nuclear Energy: Overview of Congressional Issues, October 2026: https://www.congress.gov/crs_external_products/R/PDF/R42853/R42853.46.pdf
7. US DOE, "The Energy Department is Delivering on President Trump's Commitment to Expand American Nuclear Power", July 2026: https://www.energy.gov/articles/fact-sheet-energy-department-delivering-president-trumps-commitment-expand-american
8. NEI, Supply Chain Resiliency Report for New Nuclear Deployment, November 2026: https://www.nei.org/getContentAsset/52c74753-42db-4645-8075-fd3b75ffac30/8d8ff8d6-b2ae-401b-a63c-f6b108e809d2/NEI-26-04-NEI-Supply-Chain-Resiliency-Executive-Summary.pdf?language=en-US
9. GAO-26-108737, NRC workforce needs, September 2026: https://www.gao.gov/products/gao-26-108737
10. Good Energy Collective, Nuclear Energy Workforce, November 2026 (summarising NEI retirement-eligibility surveys): https://www.goodenergycollective.org/main-collection/nuclear-energy-workforce-current-workforce
11. NRC proposed rule, Regulatory Enhancements for Reactor Licensing, Decommissioning, and Operational Oversight, 91 FR 60702 (24 September 2026), and public meeting slides: https://www.nrc.gov/docs/ML2627/ML26279A080.pdf and https://www.nrc.gov/reading-rm/doc-collections/rulemaking-ruleforum/active/ruledetails.html?id=2246
12. TechCrunch, "Nuclearn gets $10.5M to help the nuclear industry embrace AI", 9 September 2025: https://techcrunch.com/2025/09/09/nuclearn-gets-10-5m-to-help-the-nuclear-industry-embrace-ai/ and Nuclearn announcement: https://go.nuclearn.ai/blog/nuclearn-secures-10-5-million-series-a-to-power-the-next-era-of-ai-for-nuclear-operations
13. MCP blog, "Two Years of MCP Builders", 24 November 2026: https://blog.modelcontextprotocol.io/posts/mcp-turns-two/
14. TAM Graph, MCP 2026 Statistics, September 2026 (registry count; Stacklok survey; Astrix and Equixly security findings): https://tamgraph.com/research/mcp-statistics
15. Anthropic, "Donating Agent Skills to the Agentic AI Foundation", October 2026: https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
16. FinOps Foundation, State of FinOps 2026: https://finops.org/insights/the-state-of-finops-2026
17. McKinsey, "The cost of intelligence: How CIOs can manage AI demand at scale", July 2026: https://www.mckinsey.com/capabilities/tech-and-ai/our-insights/the-cost-of-intelligence-how-cios-can-manage-ai-demand-at-scale
18. IDC, "What Is AI FinOps?", November 2026: https://www.idc.com/resource-center/definitions/what-is-ai-finops/
19. FinOps Foundation, Managing AI Token Costs from Direct Model Provider APIs: https://www.finops.org/wg/token-economics-saas
20. Atomic Canyon, "$7M to Accelerate AI for Nuclear Energy", May 2025: https://www.atomic-canyon.com/news/2025-05-28-seed-funding/
21. Everstar company profile and funding (Exa organisation record, November 2025) and NuScale deployment post (November 2026): https://everstar.ai/
22. Gateway Group, FACILEX ATOMIC nuclear QA software: https://gatewaygroup.com/nuclear-quality-assurance-software
23. V5 Ultimate, nuclear manufacturing QA software: https://v5ultimate.com/nuclear-manufacturing-software
24. Forged Operations: https://www.forgedops.com/
25. ETHANY eQSL: https://www.ethany.com/eqsl
26. NRC, Part 21 Reports: 2026: https://www.nrc.gov/regulations-legislation/reports-associated-with-events/part-21-reports/2026
27. NRC, Counterfeit, Fraudulent, and Suspect Items: https://www.nrc.gov/about-nrc/cfsi
28. BCG, "How SaaS Pricing Must Change for Agentic AI in 2026", October 2026: https://www.bcg.com/publications/2026/saas-pricing-must-change-agentic-ai
29. Bain & Company, "AI Pricing: A Reality Check on Effort, Usage, and Outcomes", August 2026: https://www.bain.com/insights/ai-pricing-a-reality-check-on-effort-usage-and-outcomes
