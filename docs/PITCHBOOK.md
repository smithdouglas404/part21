# Investor pitchbook: Part 21 Assurance OS + AI Exchange

*Prepared 6 December 2026 for venture capital and private equity conversations. Market figures are sourced and dated (see the end). Anything marked **[to fill]** needs your own facts: team, capital raised, pilots. Nothing has been invented to fill a gap. Numbers marked **assumption** are planning inputs to test, not data.*

---

## 1. One-line pitch
**The assurance layer for the nuclear build-out:** software that keeps every company in the US nuclear supply chain on the clock for 10 CFR Part 21 defect reporting. Each decision rests on verified regulation text and is signed by a qualified person. AI does the drafting and never the deciding.

## 2. Snapshot

| | |
|---|---|
| Company | [to fill: legal name, incorporation, HQ (Atlanta)] |
| Stage | Product built and running on cloud infrastructure; pre-revenue [to fill if pilots exist] |
| Products | Part 21 Assurance OS (decision and evidence layer); AI Exchange (governed marketplace for agent skills and MCP servers, 421 items listed) |
| Market | ~2,000 entities under Part 21 in the US today [1]; the nuclear quality and compliance software market more broadly |
| Model | Hybrid SaaS: platform fee per site plus named signer seats; customers bring their own AI model keys; marketplace subscriptions |
| Ask | [to fill: amount, instrument, valuation expectations] (section 13 offers a frame from comparable rounds) |

## 3. The problem
- **Hard legal clocks.**
  - Part 21 requires evaluating every deviation in a basic component within 60 days of discovery, informing a responsible officer within 5 working days, and notifying the NRC within 2 days, with a written report within 30 days [2].
  - The obligation reaches suppliers of hardware, software and services, not just plant operators [1][2].
- **Enforcement is active.**
  - The NRC's vendor inspections issued 18 nonconformances and 3 Part 21 violations in fiscal 2024 [3].
  - Recent cases include inadequate notification procedures at a software vendor and falsified calibration records at a testing firm [4].
- **The work is fragmented.**
  - Evidence, regulation, clock and decision live in different systems, spreadsheets and binders.
  - At inspection, reconstructing what was known when is manual and fragile.
- **People are scarce.**
  - The NRC lost a net of about 500 staff from July 2024 to June 2026, mostly to retirement [5].
  - Industry has long reported a third or more of utility staff near retirement eligibility [6].

## 4. Why now
- **A national build-out with a target and money.**
  - The executive orders aim for 400 GW of US nuclear capacity by 2050, from about 97 GW, and 10 large reactors under construction by 2030 [7].
  - The DOE has committed up to $17.5 billion for long-lead equipment [8].
  - A US and Japan framework of $40 billion covers small modular reactor deployment [9].
- **The supply chain is the bottleneck.** NEI calls supply-chain readiness "a core risk" to large-scale deployment, with limited qualified capacity and certification barriers [10]. More new suppliers means more commercial-grade dedication, more deviations and more Part 21 evaluations.
- **The rule is changing.**
  - The NRC's September 2026 proposed rule rewrites 10 CFR 21.21 and consolidates other defect-reporting rules into Part 21; a final rule is expected in 2027 [11].
  - Every program must run two rule sets during the transition.
- **AI is accepted as a tool, not a decision-maker.** Industry leaders describe the NRC's current view as treating AI as a tool, with liability staying with a person [12]. A product designed around that boundary is easier to adopt than one that must argue for autonomy.
- **Agent standards have settled.**
  - MCP and Agent Skills are both under the Linux Foundation's Agentic AI Foundation.
  - MCP SDKs passed 5 billion downloads [13].
  - More than 70 platforms support Agent Skills, with a million skills published [14].
  - Governed distribution of skills and tools is now a market in its own right.

## 5. The product

| Capability | What it does | Why it matters |
|---|---|---|
| Case work and sign-off | Observation, screening, evaluation, QA review, responsible-officer decision, notices prepared, signed and sent | One place for the whole Part 21 path |
| Six computed clocks | From recorded facts and a reviewed business calendar, with citations; late shown as late | Fewer missed deadlines, defensible at inspection |
| Verified regulation | Part 21 and Appendix B ingested from the eCFR, hashed and pinned; citations that don't exist fail | Trust: nothing cites a paragraph that isn't there |
| Governed skills | 31 skill contracts with questions, evidence, citations and a human gate; activation needs a reviewer | Repeatable method that a qualified person controls |
| Bitemporal graph and evidence vault | What was known when, with SHA-256 evidence and chain of custody | Replays any decision for an inspector |
| AI drafting, never deciding | Drafts evaluations and notices from the record; decision steps refuse agents in code | Adoption without regulatory risk |
| Visual workflow | The case flow runs in Dify with human-input pauses, watched live | Operations can see and adjust the process |
| Bring your own model key, with a cost ledger | Anthropic, OpenAI or Gemini keys per person; every call recorded by person and feature | Customer controls models and cost |
| AI Exchange | Scanned and human-approved skills, agents, MCP servers and documents, with provenance; premium plans; an MCP server | Distribution, reuse and a second revenue line |

**Evidence that it works:**
- 500 audits were run through the automated flow: 250 good scenarios processed, 250 bad scenarios refused, 225 exports verified.
- AI Exchange passed 210 live positive and negative tests.

[to fill: pilots, letters of intent, design partners]

## 6. Market

**Top-down (context):**
- Quality management software was about $10 to $13 billion in 2025, growing roughly 8% to 12% a year. Estimates differ by firm: Verdantix $10.0 billion in 2024 at 8.3% a year [15]; Grand View $12.3 billion in 2025 at 11.5% [16].
- The utilities segment alone was estimated at $452 million in 2025 [17].

**Bottom-up (the beachhead): Part 21 decision and evidence software in the US.**

| Input | Value | Basis |
|---|---|---|
| Entities under Part 21 | ~2,000 | NRC estimate [1] |
| Mix | 75% suppliers and small vendors; 20% large vendors, engineering firms, developers; 5% utilities and fleets | **assumption** |
| Annual contract value | $25k / $90k / $400k | **assumption**, set against the pricing in section 8 |
| Serviceable market (US, today) | ≈ 1,500×$25k + 400×$90k + 100×$400k ≈ **$113M a year** | arithmetic on the assumptions |
| Growth driver | Supplier base expands with the 400 GW target and new-reactor programs [7][10] | sources |

**Adjacent markets after the beachhead:**
- 10 CFR 50.72 and 50.73 event reporting;
- commercial-grade dedication;
- supplier quality;
- international programs equivalent to Part 21 (CSA N299, ISO 19443);
- other regulated industries where a qualified person must sign (aerospace, medical devices).

**AI Exchange:**
- Agent Skills have about 280 million installs across 70+ platforms [14], but there is no governed, provenance-first marketplace for regulated work.
- Revenue: subscriptions (Pro $19, Regulated $79 a month) plus enterprise private exchanges.

## 7. Competition

| Category | Examples | What they do | How we differ |
|---|---|---|---|
| Nuclear AI | Nuclearn ($10.5M Series A, 65+ reactors) [12]; Atomic Canyon ($7M seed) [18]; Everstar (~$13.5M raised; NuScale deployment) [19] | Corrective-action screening, document search, licensing documents | We own the Part 21 decision record and clocks, with verified citations; we refuse AI decisions in code |
| Nuclear QA systems | FACILEX ATOMIC [20]; V5 Ultimate [21]; Forged Operations [22]; ETHANY eQSL [23] | Systems of record for QA, corrective action, suppliers; some list Part 21 clocks | We are the decision and evidence layer that sits on them, with bitemporal replay and an AI governance model |
| General QMS and GRC | Large QMS suites | Broad, horizontal workflows | Domain depth: regulation ingestion, Part 21 method, nuclear roles |
| Skills marketplaces and registries | Public directories, MCP registries | Discovery | Scan plus human approval plus provenance, and regulated packs |

**Honest gaps:**
- no validation package yet;
- no single sign-on or multi-tenancy;
- no SOC 2 report;
- not a full QMS.

These are on the roadmap (section 10).

## 8. Business model and pricing (to validate)
Hybrid pricing is now the norm. 57% of hypergrowth software companies use it, and buyers prefer its predictability [24]. Because customers bring their own model keys, we avoid token resale and its margin swings.

| Tier | Customer | Price model (starting points) |
|---|---|---|
| Community | Evaluators, small suppliers | Free, open-source skills pack and verifier |
| Supplier | Small and mid suppliers | Platform fee per site, low five figures a year |
| Professional | Large vendors, engineering firms, developers | Per site plus named signer seats |
| Enterprise | Utilities, fleets, reactor vendors | Annual licence from mid six figures, self-hosted, with validation package and implementation |
| AI Exchange | Builders and agent teams | Free, Pro $19 a month, Regulated $79 a month |

**Gross margin:** with customer-owned model keys, the cost of goods is hosting and support. Target 80% or more at scale (**assumption**).

## 9. Go-to-market
1. **Design partners (first 6 to 9 months).** Three to five suppliers and one new-reactor developer, working through real deviations under NDA with a validation plan. [to fill: named targets]
2. **Land with suppliers, expand to purchasers.** Suppliers adopt for their own Part 21 program. Purchasers then see flowdown and inbound notifications in the same system, which creates a network effect.
3. **Channels:**
   - nuclear QA and licensing consultancies;
   - engineering firms;
   - EPRI and NEI events;
   - NUPIC member networks;
   - AI Exchange as a developer-led entry point.
4. **Regulatory moment.** Use the 2027 Part 21 final rule as the reason to modernise: "your program must run two rule sets; we do that for you" [11].

## 10. Roadmap

| When | Milestone |
|---|---|
| Next 3 months | Validation package started (software QA plan, traceability matrix); single sign-on; rule-set versioning for the 2027 rule; first design partners |
| 3 to 9 months | Supplier portal and flowdown; NRC operating-experience feed; CFSI screening; self-contained enterprise container; SOC 2 Type I |
| 9 to 18 months | Validation complete for first customers; event reporting (50.72/50.73); connectors to corrective-action systems; AI Exchange Team plan and private exchanges |

## 11. Moat
- **Decision provenance.** A record that replays what was known when, with verified citations, gets more valuable with every case and is hard to migrate away from.
- **Regulatory engineering.** Ingesting and pinning regulation text and binding every skill to it is slow to copy and must be redone at each rule change. We do it as a product.
- **Network.** Supplier-to-purchaser flowdown and notifications.
- **Distribution.** AI Exchange puts governed Part 21 skills inside the tools engineers already use.

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Long nuclear sales cycles | Start with suppliers (faster decisions); design-partner pricing; land and expand |
| Validation cost and time | Build the validation package as a product; reuse across customers |
| Incumbent QMS vendors add Part 21 AI | Position as the layer on top; integrate rather than replace; speed on rule changes |
| AI errors | AI never decides; refusals in code; evaluation sets; every call recorded |
| Rule changes | Rule-set versioning with effective dates; this is a selling point |
| Small team | [to fill: team and hiring plan] |

## 13. Comparable financings and valuation frame
- **Nuclear AI rounds:**
  - Nuclearn: $10.5M Series A, led by Blue Bear Capital [12];
  - Atomic Canyon: $7M seed, led by Energy Impact Partners [18];
  - Everstar: about $13.5M across three rounds by November 2025 [19].
- **Vertical AI pricing (Series B, Q1 2026):**
  - median of 10.6 times trailing annual recurring revenue (ARR);
  - legal and compliance AI at 9.8 times;
  - industrial and supply-chain AI at 8.9 times;
  - top-decile companies above 16 times [25].
- **Compliance software:** Vanta was valued at about 18.8 times its ARR at its July 2025 round [26].
- **Exits:** strategic acquirers completed 412 vertical AI acquisitions in 2025, against 187 in 2023 [25].

**Frame for the ask (to decide):** comparable nuclear AI rounds at seed and Series A have been $4M to $10.5M [12][18][19]. A raise in that range would fund:
- the validation package;
- three to five design partners through to paid contracts;
- single sign-on and the supplier portal;
- 18 to 24 months of runway.

[to fill: amount and terms]

## 14. Use of funds (template)

| Area | Share | What it buys |
|---|---|---|
| Product and validation | [to fill]% | Validation package, single sign-on, supplier portal, rule versioning |
| Go-to-market | [to fill]% | Nuclear QA lead, design-partner programme, events |
| Operations and security | [to fill]% | SOC 2, hosting for enterprise containers, support |
| Reserve | [to fill]% | Runway buffer |

## 15. Team
[to fill: founders, nuclear and software credentials, advisors. Investors in this sector weigh domain operators heavily; Nuclearn's founders came from Palo Verde [12].]

## 16. How to present this as a deck
Use this document as the script. One section per slide, in this order:
1. Title;
2. Problem;
3. Why now;
4. Product (a screenshot of a case with its clocks and signed notices);
5. How AI is used safely;
6. Market;
7. Competition;
8. Business model;
9. Go-to-market;
10. Traction;
11. Roadmap;
12. Team;
13. Ask.

Keep the sources slide at the end. Ask me to make this a slide deck and I'll build it from this text.

---

## Sources
1. NRC, Vendor Oversight Workshop presentation, June 2024: https://www.nrc.gov/docs/ML2415/ML24157A065.pdf
2. 10 CFR 21.21 (eCFR, current as of 3 December 2026): https://www.ecfr.gov/current/title-10/section-21.21
3. NRC, The Vendor Times 2024 Rev 1: https://www.nrc.gov/docs/ML2436/ML24365A178.pdf
4. NRC, CNRA WGSUP Regulatory Update, March 2024: https://www.nrc.gov/docs/ML2426/ML24261B897.pdf
5. GAO-26-108737, September 2026: https://www.gao.gov/products/gao-26-108737
6. Good Energy Collective, Nuclear Energy Workforce, November 2026: https://www.goodenergycollective.org/main-collection/nuclear-energy-workforce-current-workforce
7. Congressional Research Service R42853, October 2026: https://www.congress.gov/crs_external_products/R/PDF/R42853/R42853.46.pdf
8. US DOE fact sheet, July 2026: https://www.energy.gov/articles/fact-sheet-energy-department-delivering-president-trumps-commitment-expand-american
9. US DOE, "One Year After Executive Orders", May 2026: https://www.energy.gov/ne/articles/one-year-after-executive-orders-us-nuclear-energy-renaissance-full-swing
10. NEI, Supply Chain Resiliency Report, November 2026: https://www.nei.org/getContentAsset/52c74753-42db-4645-8075-fd3b75ffac30/8d8ff8d6-b2ae-401b-a63c-f6b108e809d2/NEI-26-04-NEI-Supply-Chain-Resiliency-Executive-Summary.pdf?language=en-US
11. NRC proposed rule (91 FR 60702) public meeting slides, October 2026: https://www.nrc.gov/docs/ML2627/ML26279A080.pdf
12. TechCrunch on Nuclearn, September 2025: https://techcrunch.com/2025/09/09/nuclearn-gets-10-5m-to-help-the-nuclear-industry-embrace-ai/
13. MCP blog, "Two Years of MCP Builders", November 2026: https://blog.modelcontextprotocol.io/posts/mcp-turns-two/
14. Anthropic, "Donating Agent Skills to the Agentic AI Foundation", October 2026: https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
15. Verdantix, Market Size and Forecast: QMS Software 2024–2030: https://www.verdantix.com/client-portal/report/market-size-and-forecast--qms-software-2024-2030-global
16. Grand View Research, Quality Management Software Market: https://www.grandviewresearch.com/industry-analysis/quality-management-software-market
17. Grand View Research, Utilities QMS segment: https://www.grandviewresearch.com/horizon/statistics/quality-management-software-market/end-use/utilities/global
18. Atomic Canyon seed announcement, May 2025: https://www.atomic-canyon.com/news/2025-05-28-seed-funding/
19. Everstar (funding record and NuScale deployment): https://everstar.ai/
20. FACILEX ATOMIC: https://gatewaygroup.com/nuclear-quality-assurance-software
21. V5 Ultimate: https://v5ultimate.com/nuclear-manufacturing-software
22. Forged Operations: https://www.forgedops.com/
23. ETHANY eQSL: https://www.ethany.com/eqsl
24. BCG, "How SaaS Pricing Must Change for Agentic AI in 2026": https://www.bcg.com/publications/2026/saas-pricing-must-change-agentic-ai
25. Yanne Capital, Vertical AI Capital Trajectory H2 2026 (citing PitchBook): https://www.yannecapital.com/insights/vertical-ai-capital-trajectory-h2-2026
26. Sacra, Vanta at $300M/year, April 2026: http://sacra.com/research/vanta-at-300m-year
