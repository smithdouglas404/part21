# User guide — Claude and the Part 21 Assurance OS

Generated 2026-12-02T17:50:08.373Z.

## Start with an audit

The application is audit-scoped. Ask the user which audit to work in, or query `GET /api/domain/audits`. Never assume the first audit or reuse an audit ID from another conversation.

## Confirm the mode is real

Query `GET /api/skills/registry`. Confirm the requested mode has `registered: true`, `active: true`, `governanceVerified: true`, `digestValid: true` and `handlerPresent: true`. If any of those is false, say the mode is not available and stop. Do not simulate it from this document.

## Work the mode

Use the mode's questions in order. For each answer, record the evidence record ID that supports it. If the evidence is missing, say what is missing and what record would satisfy it. If the evidence exists but is linked to a different finding, say so. Do not convert an unanswered question into an assumption.

## Use the graph and the regulation

Query `GET /api/part21/regulatory-graph?auditId=<AUDIT_ID>` before citing a provision. Cite the provision ID and paragraph returned by the application. If the provision is not in the graph, say it is unresolved and escalate; do not invent a citation.

## Respect the human gate

Every mode returns a human gate. The agent may recommend, but the named qualified reviewer decides. When the application returns `humanReviewRequired: true`, the deliverable must say which decision is still open and who must make it.

## Field and evidence work

Use the MCP tools for field Kanban items and attachments. Every attachment carries a SHA-256 digest and an audit scope. A field note is not a finding until a human reviews it. A conversation is not evidence unless it is persisted to the audit-scoped record.

## Export and re-import

The generated `.skill` and `.zip` are the same archive. Import the `.skill` into Claude, or unzip it and point Claude at the `nuclear-part21-audit/SKILL.md` file. The package is self-contained; the live application endpoints are optional grounding, not a substitute for the skill text.

## Limitations

This package does not grant NRC approval, legal advice, or a qualified nuclear quality determination. It does not replace the organization's NRC-accepted QA program, site procedures, or a qualified reviewer. External ERP, supplier, document-control, HR and configuration systems remain adapters: a configured endpoint is required before live data can be claimed.
