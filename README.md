# Part 21 Assurance OS

A database-driven assurance workspace for 10 CFR Part 21 and 10 CFR Part 50 Appendix B:
audits, findings, evidence, a bitemporal knowledge graph, skill-guided agent dialogue, and
statutory clock supervision.

> **Status: reference implementation, not a validated compliance product.**
> This repository demonstrates an architecture. It has no validation package, no IQ/OQ/PQ,
> no traceability matrix to a software quality standard, and no configuration management
> plan. Read the [Disclaimer](#disclaimer) before using it for anything that matters.

---

## What it actually does

Everything below is backed by the database and by tests in this repository. Nothing is
served from fixtures.

**Regulatory text is ingested, not paraphrased.** 10 CFR Part 21 (119 provisions) and
Part 50 Appendix B (42 provisions) are pulled from the eCFR versioner API, pinned to a source
date, stored with the original response bytes and a SHA-256, and split into addressable
provisions. The current snapshot is dated `2026-11-09`.

**Every displayed citation is verified.** The process model cites specific paragraphs. At
runtime each citation is resolved against the ingested provision heading. The current
normalizer reports 36 references, 34 exact paragraphs, 2 declared external rules and 0
unresolved. A citation to a paragraph that does not exist fails rather than rendering.

**Skill citations are bound, not quoted.** Each nuclear skill declares `regulatoryRefs`.
`server/citation-resolver.ts` resolves those strings to real provisions and reports coverage.
Current state: **36 references, 34 exact, 2 declared external, 0 unresolved**. Activation is
refused when a reference does not resolve, so a skill cannot guide an auditor with a citation
nobody checked.

**The graph is bitemporal and typed.** Nodes and edges carry valid-from and recorded-at
timestamps, are validated against a controlled ontology before write, and are projected per
audit. Traversal from a finding reaches the products, suppliers, evidence, people and change
events around it.

**The agent is grounded on the database.** Dialogue turns are persisted, each turn selects a
governed skill contract from configuration, the packet carries graph context and computed
clock state, and the model is instructed never to compute, extend or restart a statutory
clock. Regulation text is supplied as bounded verbatim excerpts with their snapshot date.

**Statutory clocks are computed, not stored as dates.** Six Part 21 branches derive from
recorded trigger facts with explicit calendar interpretation. When a supervisor is configured,
each case is bound to a durable workflow and boundary crossings write notices.

**Field capture goes through a connector.** A Muse-compatible OpenAPI surface accepts field
observations, attachments and dialogue, with confirmation previews before any write.

**The six Part 21 operating records are persisted, not mocked.** Audit program and checklist,
deviation evaluation, NRC notification, procurement review, CGD package and independent review
each have a revisioned database record, a transition graph, an immutable event and a controlled
output. Eleven stage instances bind the actual governor and gate; a stage cannot start while its
governor is a draft. A durable clock worker scans deadlines and writes idempotent notices. The
rules reference serves an exhaustive 21.1–21.62 coverage appendix and all 18 Appendix B criteria.

## What it deliberately refuses to do

- Decide whether a condition is a defect, a substantial safety hazard, or reportable.
- Interpret the regulation on a qualified person's behalf.
- Invent affected record counts, supplier substitutions, approvals, or compliance verdicts.
- Compute or extend a statutory deadline on its own.
- Write a graph node whose type the ontology does not admit.

Those refusals are enforced in code, not only in prompts. If a claim is not supported by a
database record or a completed tool result, the system labels it unknown.

## Architecture

```
eCFR API ──► snapshot + originals (hashed) ──► provisions
                                              │
                        ┌─────────────────────┼──────────────────────┐
                        ▼                     ▼                      ▼
                 citation resolver     process model           skill contracts
                        │                     │                      │
                        └──────────┬──────────┴──────────┬───────────┘
                                   ▼                     ▼
                            case engine            agent packet
                          (6 clock branches)   (graph + clocks + excerpts)
                                   │                     │
                                   ▼                     ▼
                          Temporal workflow      grounded LLM dialogue
                                   │                     │
                                   └────────► Kanban / evidence / audit trail
```

| Layer | Location |
|---|---|
| Domain store, graph, ontology | `server/domain-store.ts`, `server/graph-store.ts`, `server/ontology-store.ts` |
| Regulatory ingestion and verification | `server/regulatory-source.ts`, `server/part21-citation-verify.ts` |
| Citation binding | `server/citation-resolver.ts`, `server/regulatory-context.ts` |
| Part 21 case engine and clocks | `server/part21-case.ts`, `server/part21-calendar.ts` |
| Operations records and stage execution | `server/part21-operations.ts` |
| Controlled outputs | `server/part21-outputs.ts` |
| Durable clock worker | `server/part21-clock-worker.ts` |
| Durable supervision | `server/temporal/` |
| Evidence vault | `server/evidence-vault.ts`, `server/vault/` |
| Agent dialogue | `server/ai.ts` |
| Connector surface | `server/connect-api.ts`, `server/studio-gateway.ts` |
| Workspace UI | `client/src/components/assurance/` |
| Claude skill provenance and export | `docs/skills/nuclear-part21-audit/`, `server/skill-registry.ts` |

### Claude-supplied Part 21 skill

The uploaded `nuclear-part21-audit` skill is retained byte-for-byte at
`docs/skills/nuclear-part21-audit/source/CLAUDE-SKILL.md` (50,992 bytes, SHA-256
`d0c4b70327c2901264bdc26fa643f3841e4c8f73e69dfe33e2f15e78d11f29b5`). Its eleven modes are
implemented as eleven separately governed skill contracts, each with questions, evidence
requirements, regulatory references, a human gate and an executable agent route. The parent
method governor binds the eleven-stage method, and the stage governors own the stage interviews.

The registry is live at `GET /api/skills/registry`; provenance and export hashes are at
`GET /api/skills/provenance`. The importable package is served at
`GET /api/skills/claude-export` (`.skill`) and `GET /api/skills/claude-export.zip`, and is tracked
at `docs/skills/nuclear-part21-audit/export/`. The package contains the exact source, a Part C
implementation record, four references and a manifest that proves the mode, stage and governance
counts at generation time.

```bash
pnpm activate:catalog          # idempotent governed activation of the full catalog
pnpm export:claude             # regenerate the importable package from the live registry
pnpm verify:claude             # exact source, 11/11 modes, 31/31 governed skills, archive proof
pnpm verify:claude-execution   # real mode execution against AUD-026 plus 11-mode route proof
```

### Why skills, MCP tools and agents are separate

A **skill** is a controlled procedure: the questions to ask, the evidence required, the
citations, the human gate and the output shape. It is versioned, hashed and activated through
configuration governance. On its own it is a document; it cannot see an audit or call a system.

An **MCP tool** is a capability boundary: a typed way to read a supplier workbook, query the
graph, write a record or fetch a document. On its own it is an endpoint waiting for a caller. It
does not know which skill applies, which audit scopes the request or which human must approve.

An **agent** is the runtime that binds a specific skill revision to a specific principal, audit,
finding and graph packet; selects and calls the permitted tools; records every tool call and
source ID; evaluates required answers and evidence; raises alerts; and stops at the human gate.
The application's agents are persisted in `part21_agent_runs` and `part21_agent_tool_calls`, not
simulated in the UI. Removing the agent leaves skills unexecuted and MCP tools uncalled; removing
the skill lets the agent improvise; removing MCP leaves the agent unable to reach the record.

## Quickstart

Requirements: Node.js 22+, pnpm, and a MySQL-compatible database (MySQL 8 or TiDB Serverless
both work).

```bash
pnpm install
cp .env.example .env          # set DATABASE_URL at minimum
pnpm check                    # TypeScript
pnpm test                     # 265 tests
pnpm build && pnpm start
```

The application refuses to start without `DATABASE_URL`. There is no seeded demo data and no
in-memory fallback: an empty database produces an empty workspace.

To ingest the regulation into your own database:

```bash
pnpm exec tsx scripts/ecfr-ingest-part21.ts
```

This is a deliberate operator action. It is never run automatically at startup, and the
resulting snapshot is marked `ingested-human-review-required`.

## Verify it yourself

These commands are the honest test of the claims above.

```bash
pnpm test                     # unit and contract tests
pnpm test:api                 # probes every documented API route for JSON (needs a running app)
```

```bash
# citation normalization for the live audit
curl -s 'localhost:3000/api/part21/citations?auditId=AUD-026' | jq '.totals, .accountedPercent'

# is paragraph-level regulatory graph projection currently permitted by the active ontology?
curl -s localhost:3000/api/part21/regulatory-graph | jq '{activeOntology, draftOntology, canProject, reason}'

# program dashboard with source lineage for every tile
curl -s 'localhost:3000/api/part21/program-dashboard?auditId=AUD-026' | jq '.tiles[] | {label, value, source}'

# citation verification against ingested provision headings
curl -s localhost:3000/api/regulatory/verification | jq '{verified, mismatched}'
```

## Configuration

See [.env.example](.env.example). The variables that matter:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Required. MySQL-compatible connection string. |
| `PART21_AUTO_SUPERVISE` | Binds Part 21 cases to a Temporal workflow when true. |
| `TEMPORAL_ADDRESS` / `TEMPORAL_TASK_QUEUE` | Frontend and task queue for the supervisor. |
| `STUDIO_GATEWAY_MODE` | `merged` proxies an existing Studio and adds Part 21 routes. |
| `STUDIO_UPSTREAM_BASE_URL` | Upstream Studio origin when gateway mode is merged. |
| `PART21_SETTINGS_KEY` | Encrypts per-user connector secrets at rest. |

No credential is stored in this repository. Bearer tokens for the connector are validated
against the issuing service and are not persisted.

### Workbook dependency provenance

The public npm release `xlsx@0.18.5` is affected by GHSA-4r6h-8v6p-xvw6 (prototype pollution)
and GHSA-5pgg-2g8v-p4x9 (regular-expression denial of service). SheetJS does not publish a
patched build to the public npm registry. This project therefore depends on
`@e965/xlsx@0.20.3`, a registry-published repackaging whose `xlsx.js`, `xlsx.mjs` and
`types/index.d.ts` were verified byte-for-byte against the official SheetJS 0.20.3 distribution
from `cdn.sheetjs.com`. The lockfile pins the package integrity. Workbook generation, parsing
and round-tripping are covered by `server/audit-workbook.test.ts`.

## Known limits

Stated plainly, because the alternative is discovering them in a review.

1. **No validation package.** No IQ/OQ/PQ, no traceability matrix, no configuration
   management plan, no software quality assurance plan. See
   [docs/VALIDATION-ROADMAP.md](docs/VALIDATION-ROADMAP.md).
2. **The paragraph-level ontology revision is staged as a draft**, not active. Active ontology
   `0.1-demo` has no `Finding → Provision` relation. Draft `0.3` adds `Provision` and
   `Obligation`, `Finding → Provision`, `Provision → Regulation`, `Requirement → Provision` and
   `Obligation → Provision`. The projection code is Provision-aware and tested, but it refuses to
   run until a qualified configuration reviewer activates the draft. The gate is deliberate.
3. **Three stage governors (Stages 2–4) and the business calendar are governed drafts.** The
   stage cannot start and the calendar is labelled `not-approved-for-reliance` until a named,
   non-synthetic qualified reviewer with retained qualification evidence approves them. The
   configuration review service is operational; the missing input is the qualified person and
   evidence, not a missing endpoint.
4. **Temporal runs in development mode** in the hosted demonstration. Workflow history does
   not survive a redeploy. Production requires Temporal Cloud or a self-hosted server with
   its own persistent schemas.
5. **External guidance and external rules are labelled, not merged into Part 21.** RG 1.234,
   NEI 14-09, RG 1.164, EPRI 3002002982 and IP 36100 are guidance or inspection references.
   `10 CFR 50.55(e)`, `50.72`, `50.73` and `53.605` are external rules. None is silently counted
   as a Part 21 provision.
6. **ERP, supplier, document-control, configuration-management and HR adapters are shown as
   `configure_later`.** The Excel/local-directory connector is connected. No SAP, Salesforce,
   Veeva or HR integration exists without client credentials and a data contract.
7. **Single-tenant.** No row-level tenancy isolation, no HA evidence, no scale testing.
8. **No SBOM, no signed releases, no CVE monitoring process.**

## Disclaimer

**Not legal, regulatory or compliance advice.** This software does not determine whether any
condition, defect, deviation or failure to comply is reportable under 10 CFR Part 21 or any
other requirement. Those determinations require qualified nuclear, quality, legal and
compliance review by the licensee or its authorized representatives. Nothing produced by this
software — including recommendations, insights, generated narrative, clock calculations,
citation resolutions, graph traversal results, or completion hashes — constitutes a regulatory
determination, an approval, or a record of compliance.

**Not validated for nuclear quality assurance use.** This repository has not been developed,
verified or validated under a software quality assurance program meeting 10 CFR Part 50
Appendix B, 10 CFR Part 21, IEEE 1012, IEEE 7-4.3.2, RG 1.168, RG 1.173 or any equivalent
standard. It must not be used to make safety-related decisions, to satisfy a regulatory
commitment, or as a system of record for a licensed facility without an independent
validation program and the licensee's own quality assurance approval.

**No warranty; limitation of liability.** The software is provided "as is", without warranty
of any kind, express or implied, including merchantability, fitness for a particular purpose
and non-infringement. To the maximum extent permitted by law, the authors and copyright
holders are not liable for any claim, damage, loss, regulatory finding, enforcement action, or
other liability arising from use of this software. You are solely responsible for validating
it for your context, for the accuracy of any data you load, and for any decision you make
using it.

**Regulatory source status.** Ingested text comes from the eCFR, an unofficial compilation.
The official regulations are published in the Federal Register and the Code of Federal
Regulations. Snapshots are pinned by date and are not automatically updated; a stale snapshot
will not announce itself. Verify against the official source before relying on any citation.

**Export control and data protection.** This repository contains no export-controlled
technical data and no personal data. If you connect it to supplier, ERP, personnel or document
systems, you become responsible for 10 CFR Part 810 obligations, export-control
classification, and any applicable data protection law in your jurisdiction. The demonstration
data is synthetic; do not load controlled unclassified information into a demonstration
instance.

**No endorsement.** Nothing here is approved, endorsed, certified or qualified by the U.S.
Nuclear Regulatory Commission, the Department of Energy, or any other regulator or standards
body. References to Part 21, Appendix B, Hedera or any vendor describe interfaces and
concepts, not certifications.

**Blockchain demonstration.** The completion hash is a synthetic demonstration modelled on
Hedera. No distributed ledger is contacted and no immutability guarantee is implied.

## License

MIT. See [LICENSE](LICENSE). Third-party components, vendored code and regulatory content are
attributed in [NOTICE](NOTICE). The vendored Everything Claude Code library is MIT licensed,
copyright 2026 Affaan Mustafa; its notice must be retained in any redistribution.

## Closing the validation gap

If you intend to use this in a licensed environment, the work is a program, not a patch. The
staged plan is in [docs/VALIDATION-ROADMAP.md](docs/VALIDATION-ROADMAP.md).
