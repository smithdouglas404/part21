# Part 21 Assurance OS: User Manual

Version: December 2026 (Beta). This manual is for the people who use the application: quality and engineering staff, auditors, responsible officers, organization administrators and the platform operator. The Technical Guide (`docs/TECHNICAL-GUIDE.md`) covers architecture, configuration and operations.

---

## Contents

1. What the application is for
2. Signing in
3. Plans, the Beta and the Beta agreement
4. Your organization
5. Identity verification
6. The guided setup for a new organization
7. Finding your way around
8. Audits
9. Part 21 cases, from discovery to closure
10. Statutory clocks
11. Evidence and documents
12. Findings, field work and the Kanban board
13. Human governance and approvals
14. The knowledge graph
15. Rule sets and regulatory change
16. The AI features, and what AI may never do
17. Your AI keys and what each call costs
18. The skills library
19. Reports and exports
20. Administration (organization administrators)
21. Platform administration (the service operator)
22. What sets the application apart
23. Questions people ask
24. Glossary

---

## 1. What the application is for

10 CFR Part 21 requires suppliers of basic components, licensees and applicants to evaluate deviations and failures to comply, decide whether they could create a substantial safety hazard, and tell the NRC on fixed deadlines when they could. Part 21 Assurance OS is the working space for that job. It keeps the evidence, the regulation text and the deadlines in one place, and it records who decided what, on what evidence, under which rules, and when.

Three principles run through every screen:

- **People decide.** Evaluations, reportability determinations, sign-offs and NRC notices are made and signed by named, qualified people. AI drafts and checks; it never decides or signs. This is enforced in the server, not just in the screens.
- **Everything is on the record.** Each decision is tied to the regulation text that applied on that date, to its evidence and to the person who made it. The knowledge graph keeps both when a fact was true and when it was recorded.
- **Nothing is invented.** The application never shows sample data as if it were yours, never fills a gap with a default answer, and says plainly when something isn't available.

The application is an engineering workspace, not a certified compliance product, and it is not supplied under a 10 CFR 50 Appendix B quality program. Your own quality program governs how you use it.

---

## 2. Signing in

### Ways to sign in

- **Google or an email code**, through the sign-in box on the home page.
- **A Part 21 password**, set from an invitation link your administrator sent, or with the setup code your operator gave you.

### Two-step sign-in (required for everyone)

Every sign-in needs a second step: a 6-digit code from an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, 1Password or similar).

**The first time you sign in with a password:**

1. Enter your email and password and select **Sign in**.
2. The page shows a QR code and a key. Open your authenticator app, add an account, and scan the code (or type the key).
3. Enter the 6-digit code the app shows and select **Verify**.
4. The page shows 8 recovery codes. Save them somewhere safe: each works once if you lose your phone. Select **I've saved them. Continue**.

**Every time after that:** enter your password, then the current 6-digit code.

**Google or email-code sign-in:** the sign-in box asks you to set up an authenticator app the first time and asks for its code each time after.

**Lost your phone?** Use one of your recovery codes instead of the 6-digit code. If you have none left, ask an administrator to reset your two-step verification (People → Reset two-step). You then set it up again at your next sign-in.

**Why a code was refused:** codes change every 30 seconds and each one works once. Make sure your phone's clock is set automatically, and enter the newest code.

### Where you can sign in from

Your organization may limit sign-in to certain countries, and may refuse sign-in through a VPN, Tor or a hosting network. If you're refused, the message says why. Turn off the VPN, or ask your administrator.

### How long a sign-in lasts

Your administrator sets how long a sign-in lasts (for example 12 hours). After that you sign in again.

---

## 3. Plans, the Beta and the Beta agreement

### The plans

| Plan | Who it's for | Identity | What you can do |
|---|---|---|---|
| **Free** (coming soon) | Learning the method | Verified email, two-step sign-in | Explore the demonstration audits, the Part 21 reference, clocks and rules |
| **Professional** (coming soon) | One person or a small supplier | Identity verification and two-step sign-in | Real audits, cases, evidence and sign-offs |
| **Enterprise** (coming soon) | Licensees and larger suppliers | Identity verification for every user, company verification, two-step sign-in, single sign-on | Everything in Professional, plus access policy and a dedicated deployment if needed |
| **Beta** (open now) | Anyone, for 30 days | As Enterprise | Everything in Enterprise for 30 days, free |

Plans belong to the **organization**, and everyone in it has the organization's plan.

### Starting the Beta: the Beta agreement

The Beta starts when someone signs the Beta agreement for their organization. Signing creates the organization, makes the signer its first administrator and starts its 30-day Beta.

1. Select **Start the Beta** (home page, Plans) or open **My organization** from the account menu.
2. The agreement opens one section at a time. There are 15 sections, covering who is agreeing, what the Beta is, that it is not a nuclear-qualified product, that your regulatory decisions stay yours, data you must not upload, your data, AI and other providers, identity verification, security, indemnity, the limit of liability, confidentiality, what happens when the Beta ends, governing law, and electronic signature.
3. Scroll to the end of each section. The confirmation checkbox becomes available only when you have reached the end. Tick it, then select **Next section**. The bar at the top shows your progress; **Previous section** goes back.
4. After the last section, enter your organization's legal name, your full name (your signature) and your job title, and confirm you have authority to sign for the organization.
5. Select **Sign and start the Beta**.

What is recorded: the agreement's version and a fingerprint of its exact text, each section you confirmed and when, your signature, the time, your network address and country. You can view and print the signed copy from **My organization → Beta agreement**.

**Data you must not upload** (section 5 of the agreement): Safeguards Information, classified information or Restricted Data, export-controlled technology (10 CFR Part 810, Part 110, the EAR or ITAR) unless agreed in writing beforehand, personal data beyond business contact details, and anything you don't have the right to share.

**When the agreement changes**, an administrator of your organization signs the new version before anyone in the organization can change real records again. The banner in the app says so.

### When the Beta ends

After 30 days the organization moves to Free. Real records become read-only and stay available to export for 30 days; after that they are deleted unless the organization has moved to a paid plan. Seven days before the end the app shows a reminder.

---

## 4. Your organization

Every customer works in its own space: its own audits, cases, evidence, findings and its own part of the knowledge graph. People in one organization never see another organization's data. The demonstration audits are shared and read-only for everyone.

### Roles inside an organization

- **Administrator**: invites people, approves their work roles, changes roles, removes people, opens audits for the organization and can change every audit of the organization. An organization can have several administrators and always keeps at least one.
- **Member**: sees all of the organization's audits and changes the ones they own or were given access to.

Separately, each person has a **work role** (for example QA lead, responsible officer, engineering, auditor) that decides which Part 21 steps they may perform. An organization administrator approves work roles.

### The My organization page

Open it from the account menu. It shows:

- **Get set up**: the setup checklist (section 6).
- **People**: everyone in the organization, their organization role and work role. Administrators see buttons to approve or change a work role, make someone an administrator or a member, and remove them.
- **Invite someone**: enter a work email, a name and a role, then **Create invitation**. For a new person the page shows a one-time link to send them (they set a password, then their authenticator app, and land in your organization). For someone who already has an account, they see the invitation when they sign in and choose **Join**. Invitations last 14 days and can be withdrawn.
- **Beta agreement**: who signed which version and when, with a link to the signed copy.

A person belongs to one organization. To move to another, an administrator of the first removes them, then the second invites them.

---

## 5. Identity verification

Before anyone works on real Part 21 records, they verify their identity. This makes every decision on the record name a real, checked person.

1. Open **Plan & identity** from the account menu.
2. Select **Verify my identity**. Our verification provider opens in the same window.
3. Photograph your passport, driving licence or national ID card, then take a short selfie. It takes about two minutes, and you can switch to your phone with a QR code.
4. You return to the application, which checks the result. Most checks are decided within a minute; if yours is under review, select **Check the result** later.

The check includes a photo ID, a live selfie matched to the ID, a check of the network you verified from, and a screen against sanctions and watch lists. The application keeps only the result, its date, the country on the ID, the country you verified from and the screening result. The images stay with the provider, in a U.S. data region used only by this application.

Your administrator decides how often people verify again (for example every 12 months). Identity checks become required when your administrator switches on the access rules. Until the U.S. verification region goes live, the setup checklist shows this step as **Later**.

---

## 6. The guided setup for a new organization

After signing the agreement you land on **My organization**, with a checklist. Each step links to where you do it and ticks itself when done.

1. **Sign the Beta agreement.** Done when your organization has signed the current version.
2. **Verify your identity.** Photo ID and a short selfie.
3. **Add your AI provider key.** AI features run on your own key, and every call's cost is recorded against you (section 17).
4. **Invite your team.** At least one more person, or an open invitation.
5. **Open your first audit.** From the audit list, choose **New audit**.

---

## 7. Finding your way around

### The account menu (your initial, top right)

- **My organization**: your organization, its setup and people.
- **What sets us apart**: the full list of what the application does differently.
- **Plan & identity**: your plan, Beta days left, identity check.
- **My AI keys & usage**: your model keys and the cost of each AI call.
- **Refresh my access**: reloads your audits and roles after an administrator changes them.
- Administration items for administrators.
- **Sign out**.

### The banner

A line across the top appears when something stands between you and real work: no organization yet, an unsigned or out-of-date agreement, an identity check still needed, a location rule, or the last 7 days of the Beta. It names the next step and links to it.

### The audit workspace

After you choose a role view and open an audit, the left-hand menu shows the work areas. Which ones you see depends on your role: for example a shop-floor user sees field items and evidence, while a responsible officer sees cases, clocks and sign-offs.

| Area | What it's for |
|---|---|
| Command center | The audit's health: readiness, open items, alerts |
| Pre-audit prep | The 11-item checklist before an audit starts |
| Audit workbench | Findings, narratives and the audit's work |
| Part 21 method | The eleven governed stages of a Part 21 audit |
| Part 21 operations | Program dashboard, stage execution, records, rules reference, citations, durable clocks |
| Case work & sign-off | Each Part 21 case: discovery, evaluation, reportability, notices, closure |
| Case flows | The paths a case can take: not reportable, reportable, 21.21(b) referral |
| Audit skills | Governed skills you can run on the audit |
| Human governance / HITL inbox | Decisions waiting for a person |
| AI verification | AI answers waiting for a qualified person to verify them |
| Alerts & warnings | Clock and data alerts |
| Case clocks | Every statutory deadline in the audit |
| Knowledge graph | Products, suppliers, evidence and findings and how they connect, at any date |
| Control coverage | Appendix B control mapping |
| Evidence register | Evidence, its custody and verification |
| Documents by section / Document control | Controlled documents and revisions |
| Audit reports | Drafting and approving the report |
| Policy as code | Rules the application evaluates |
| Regulatory sources | The eCFR text the application holds |
| Agent observability | What AI agents did, step by step |
| Administration | Access, rule sets, ontology, engineering settings (administrators) |

### The advisor

The **Ask the Part 21 Advisor** button opens an assistant that answers questions about Part 21 and the open audit, grounded in the regulation text and the audit's records. It can read a section of Part 21 aloud when a voice key is configured. Its answers are drafts.

---

## 8. Audits

### Opening an audit

1. On the audit list, select **New audit**.
2. Give it a title and scope, choose the governed audit profile and set the due date.
3. The audit opens with its baseline work items already in place.

An organization's administrators can open audits for the organization. Other people need a work role that includes creating audits. The audit belongs to the organization; everyone in the organization can see it.

### Who can change an audit

- The person who opened it.
- The organization's administrators.
- People an administrator gave access to.

Demonstration audits are read-only for everyone.

---

## 9. Part 21 cases, from discovery to closure

A case is the record of one deviation or failure to comply, from discovery to closure.

1. **Screen an observation into a case** (Case work & sign-off → Observations → Screen this). Record the documented discovery date and its basis, the reviewer, and the evidence. The discovery date is when the documentation that first identified the deviation was completed (10 CFR 21.3); it starts the 60-day evaluation clock and can't be rewritten later.
2. **Applicability**: is the item, activity or basic component within Part 21 scope (10 CFR 21.2, 21.3)?
3. **Evaluation**: does the deviation or failure to comply create, or could it create, a substantial safety hazard? Due within 60 days of discovery (10 CFR 21.21(a)(1)).
4. **Interim report**: if the evaluation can't be finished within 60 days, the interim report is due within the same 60 days (10 CFR 21.21(a)(2)).
5. **Responsible officer informed**: within 5 working days of completing the evaluation (10 CFR 21.21(a)(3)).
6. **Reportability determination**: signed by a named, qualified person. The person who proposed it can't also approve it.
7. **NRC notification**: initial notification within 2 days of the responsible officer receiving the information, and the written report within 30 days (10 CFR 21.21(d)(3)). The written report's contents follow 10 CFR 21.21(d)(4).
8. **Supplier that can't evaluate**: tell purchasers or affected licensees within 5 working days (10 CFR 21.21(b)); the case then closes as referred.
9. **Closure**: with a disposition and a reviewer.

Each case shows its **rule set**: the version it was opened under, the one it is judged under now and, once closed, the one it closed under (section 15).

The **flow** panel on a case shows where it is in the case flow run by the orchestration engine, and the next step with who does it.

---

## 10. Statutory clocks

Every deadline is computed by the application's case engine from the recorded facts, never by AI. Each clock shows its trigger fact, its citation, its due date and days remaining.

| Clock | Due | Citation |
|---|---|---|
| Evaluation | 60 calendar days from discovery | 10 CFR 21.21(a)(1) |
| Interim report | Within the same 60 days | 10 CFR 21.21(a)(2) |
| Responsible officer informed | 5 working days after the evaluation | 10 CFR 21.21(a)(3) |
| Purchasers told (supplier can't evaluate) | 5 working days | 10 CFR 21.21(b) |
| NRC initial notification | 2 days after the officer receives the information | 10 CFR 21.21(d)(3)(i) |
| NRC written report | 30 days after the same receipt | 10 CFR 21.21(d)(3)(ii) |

Part 21 doesn't define "working days"; the application uses the business calendar your organization's configuration approved (working weekdays, holidays, time zone). A calendar not yet approved is labelled "not approved for reliance". Each case uses the calendar of its own rule set, so a new holiday calendar never moves a closed case's dates.

Clock colours: green (closed or on track), amber (running), red (overdue or missed), grey (not started).

---

## 11. Evidence and documents

- **Adding evidence**: Evidence register → add a file. Each file gets a SHA-256 fingerprint and a custody record. Limits on file size and daily uploads are set by your administrator; the message says what the limit is if you reach it.
- **Verifying evidence**: a person with the evidence-verify permission checks a file and records the verification.
- **Controlled documents**: Document control keeps revisions, tags and retention, and documents can be grouped by the Part 21 section they support.

---

## 12. Findings, field work and the Kanban board

Field observations, photos and voice notes go onto the field Kanban board (Backlog, In progress, Blocked, Review, Final). A card can be linked to a finding. Moving a card to **Final** is for report approval only. Every move is recorded with who made it.

---

## 13. Human governance and approvals

Anything that needs a person's decision goes to the **HITL inbox** (human in the loop) or **Human governance**: findings to confirm, AI answers to verify, report approvals and configuration changes. Each item shows what is asked, the evidence and who may decide. Decisions are recorded with the decider's identity.

---

## 14. The knowledge graph

The knowledge graph links requirements, products, components, material lots, suppliers, evidence, changes, findings, people and controls. It is **bitemporal**: each fact has the time it was true and the time it was recorded.

- **See the graph as it stood on a date**: choose an earlier date (as of) and an effective date, and the graph shows only what was recorded by then and true at that time.
- **Export**: Administration → Ontology and RDF → *This audit's graph as N-Triples* gives the audit's graph and its Part 21 cases (deviation, evaluation, determination, notices, deadlines with citations, rule-set versions) as RDF triples, with valid and recorded times on every relationship.

The graph only uses an ontology (the list of kinds of things and relationships) that a qualified reviewer has approved. If none is approved, the graph says so and the export includes the cases only.

---

## 15. Rule sets and regulatory change

### What a rule set is

A rule set is everything that can change how a case is judged: the approved configuration revisions (method, policy, business calendar, regulatory baseline, ontology, authorization policy, audit profiles), the eCFR snapshot of Part 21 the application reads, and the version of the rule engine. Its id (for example RS-70EF9C1EBC) is a fingerprint of those parts.

Every case records the rule set it was **opened under**, the one it is **judged under now**, and the one it **closed under**. Closed cases never change.

### Checking for updates

Administration → **Rule-set updates** → **Check for updates** shows:

- Part 21 sections amended on eCFR since the snapshot the application uses.
- The newest Federal Register rules and proposed rules that touch Part 21 (for example the NRC's proposed revisions to the definitions of basic component, commercial grade item, dedication and dedicating entity).
- Configuration revisions waiting for approval.
- For each open case: what would change, which decided gates a reviewer should re-confirm, and whether any deadline would move.

The application also checks every day and shows **New since the daily check** when something appears. **Mark as reviewed** clears the alert.

### Moving open cases to a new rule set

After the new revisions are approved, an administrator, QA lead or responsible officer selects the open cases to move, enters the reason and selects **Move selected cases**. The reason is kept on each case. Closed cases can't be moved. Cases always move to the version in force, never to an unapproved draft.

An AI agent can run the check and write the impact briefing; it can't approve a revision or move a case.

---

## 16. The AI features, and what AI may never do

### What AI does

- Drafts narratives, evaluations and notices from the audit's records.
- Answers questions grounded in the regulation text, the knowledge base and the audit's graph.
- Checks a draft's citations and numbers against the quoted regulation.
- Runs governed skills (methods) and the rule-update check.

### What AI may never do (enforced in the server)

- Decide reportability, sign off a gate, sign or send an NRC notice, or approve anything.
- Compute, extend or restart a statutory clock.
- Present something as fact that isn't in the records.

Every AI answer is grounded in named sources, checked for unsupported citations and numbers, recorded as a trace, and goes to a qualified person for verification. If a source can't be read (for example the regulation text), the answer says so.

---

## 17. Your AI keys and what each call costs

AI features run on your own provider key (Anthropic, OpenAI or Google Gemini), stored encrypted in the AI gateway in an account that belongs only to you.

1. Open **My AI keys & usage**.
2. Choose the provider and model, paste the key, save.
3. Select **Test my AI connection**.

The usage table lists each call: when, the feature, the model, tokens and cost, and who paid. If your administrator allows it, AI features use the company key until you add your own, and the cost is recorded as company-paid.

---

## 18. The skills library

Skills are the methods AI agents follow, for example screening an observation or drafting a 21.21(d)(4) report. They come from the governed skills library (AI Exchange), where every version is scanned for problems and approved by a person before use. Each skill shows its version, who approved it and when.

---

## 19. Reports and exports

- **Audit reports**: draft, route for approval and finalize. Approval is by a person with the reports-approve permission.
- **Case export**: Case work & sign-off → Export gives the case package (JSON, with a fingerprint).
- **Audit readiness**: Audit reports → readiness, also as CSV.
- **Ontology**: Turtle file of the ontology in force or the proposed one.
- **Graph**: N-Triples of the audit's graph and cases.
- **Signed agreement**: printable copy from My organization.

---

## 20. Administration (organization administrators)

From **My organization**:

- Invite people, withdraw invitations, approve and change work roles, make someone an administrator or a member, remove people.
- Open audits for the organization.
- Re-sign the Beta agreement when a new version arrives.

---

## 21. Platform administration (the service operator)

The platform operator runs the service for every organization. From the account menu → Administration:

- **People**: application accounts, invitations, password reset links, two-step reset.
- **Access policy & plans**: whether plans and identity checks are required; allowed and blocked countries; VPN blocking; block or flag violations; re-verification interval; sign-in length; every organization with its plan (change a plan with a reason); every person's organization, plan and identity status; recent sign-ins and checks.
- **Audit access, rule sets & settings**:
  - **Rule-set updates** (section 15).
  - **Ontology and RDF**: the ontology in force, the proposed update (version 0.2.0 adds 24 Part 21 concepts and 32 relationships and removes nothing), **Propose for review**, and downloads.
  - **Engineering settings**: numbers that are not from Part 21 and never decide compliance (AI answer length, re-ask threshold, regulation excerpts per question, precedent similarity, evidence limits, orchestration restarts). Each change needs a reason and is kept in a history.
  - Configuration, service health, connectors, weekly sync, workbook operations.
- **Company AI key**, **AI usage & chargeback**, **Advisor voice**, **Case flows**, **Service health**.

---

## 22. What sets the application apart

The **What sets us apart** page (account menu, or `/why.html`) lists every differentiator with how to check it in the application. In short:

- Citations checked against the regulation's own text.
- AI can't decide, approve or sign, enforced in the server.
- Statutory clocks computed from recorded facts, each tied to its paragraph.
- A record of what was known on any date.
- Rule-set versions pinned to each case; closed cases never change.
- A daily regulatory change watch with impact analysis.
- A versioned Part 21 ontology, exportable as OWL and RDF.
- Your own AI keys and the cost of every call.
- Tunable engineering settings with reasons.
- Every AI answer traced and verified by a person.
- A governed skills library.
- Agents governed at a gateway with a read-only credential.
- Two-step sign-in for everyone and identity verification before real records.
- Location and VPN controls.
- Each organization's own space, with a dedicated deployment option.
- A Beta agreement read and confirmed section by section.

---

## 23. Questions people ask

**I can see audits but can't change anything.** The banner says why: no organization yet, an agreement to sign, an identity check to complete, a location rule, or the audit isn't one you own or were given. Demonstration audits are always read-only.

**I signed in but see "waiting for access".** Your work role hasn't been approved yet. Ask an administrator of your organization to approve it on My organization.

**The Beta sign-up says it opens soon.** The operator hasn't finished the agreement's legal details. Try again later.

**Can I belong to two organizations?** No. Ask the first organization's administrator to remove you, then accept the second organization's invitation.

**Does AI see my data?** Only when you use an AI feature, and only through the model provider you chose with your own key, under that provider's terms.

**Where is my ID photo kept?** With the verification provider, in a U.S. data region. The application keeps only the result.

**Can a closed case change when the rules change?** No. It keeps the rule set it closed under.

---

## 24. Glossary

- **Basic component**: a safety-related structure, system, component or part, or a design, inspection, test or consulting service important to safety (10 CFR 21.3).
- **Commercial grade item / dedication / dedicating entity**: an item not made under a nuclear QA program becomes a basic component after commercial-grade dedication by the dedicating entity (10 CFR 21.3).
- **Deviation**: a departure from the technical requirements in a procurement document (10 CFR 21.3).
- **Defect**: a deviation or failure to comply that could create a substantial safety hazard (10 CFR 21.3).
- **Discovery**: completion of the documentation that first identifies the deviation or failure to comply (10 CFR 21.3).
- **Responsible officer**: the officer who must be informed of evaluations and who triggers the NRC notification clock.
- **Rule set**: the approved configuration, eCFR snapshot and rule-engine version a case is judged under.
- **Bitemporal**: recording both when a fact was true and when it was recorded.
- **Ontology**: the agreed list of the kinds of things and relationships the knowledge graph records.
- **MCP**: Model Context Protocol, the way AI agents reach the application's tools.
- **HITL**: human in the loop, a decision that waits for a person.
