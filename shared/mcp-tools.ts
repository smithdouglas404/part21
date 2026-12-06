// The Part 21 MCP server's operational tool list (names, groups, descriptions and argument examples).
export interface McpToolDefinition {
  name: string;
  group: string;
  description: string;
  example: string;
}

export const mcpTools: McpToolDefinition[] = [
  { name: "check_rule_updates", group: "Rule-set versions", description: "Read only. Check eCFR and the Federal Register for Part 21 changes, list pending configuration revisions, and analyse their impact on each open case in your scope (closed cases keep their version). It cannot approve a revision or move a case: a qualified person does that in the app.", example: "{}" },
  { name: "search_entities", group: "Explore", description: "Search requirements, products, suppliers, people, evidence, changes, and findings with provenance-aware filters.", example: "{ query: 'NSS-4820', types: ['product', 'evidence'] }" },
  { name: "ontology_resolve", group: "Semantics", description: "Resolve a source record into the Part 21 assurance ontology class, properties, and valid relationships.", example: "{ sourceId: 'FIND-2026-04' }" },
  { name: "temporal_findings_query", group: "Temporal", description: "Query bitemporal finding history using valid time and transaction time to reconstruct what was known when.", example: "{ findingId: 'FIND-2026-04', asOf: '2026-04-15' }" },
  { name: "traverse_regulatory_tree", group: "Regulatory", description: "Traverse a finding to its Part 21 provision, client control, implementation guidance, and source links.", example: "{ findingId: 'FIND-2026-04' }" },
  { name: "assess_remediation_impact", group: "Regulatory", description: "Assess risk, remediation options, and impact if a Part 21-linked finding is not remediated.", example: "{ findingId: 'FIND-2026-04' }" },
  { name: "recommend_remediation", group: "Regulatory", description: "Generate human-reviewable remediation recommendations grounded in a Part 21 trace and implementation guidance.", example: "{ findingId: 'FIND-2026-04', risk: 'High' }" },
  { name: "policy_evaluate", group: "Policy as code", description: "Evaluate a finding against versioned Part 21 rules and return coverage, gaps, provenance, and human gates.", example: "{ findingId: 'FIND-2026-04', asOf: '2026-11-17' }" },
  { name: "policy_coverage", group: "Policy as code", description: "Show which Part 21 policy rules are covered, partial, or gaps for an audit.", example: "{ auditId: 'AUD-026' }" },
  { name: "policy_graph", group: "Policy as code", description: "Traverse the semantic policy graph from source document to rule, evaluator, evidence, and human gate.", example: "{}" },
  { name: "policy_compile", group: "Policy as code", description: "Compile a source document into versioned rule candidates with confidence, provenance, and human activation gates.", example: "{ documentId: '10-cfr-part-21' }" },
  { name: "trace_product_genealogy", group: "Trace", description: "Walk upstream and downstream relationships from a product, lot, component, or controlled activity.", example: "{ productId: 'NSS-4820', depth: 3 }" },
  { name: "compare_temporal_versions", group: "Change", description: "Compare entity state across effective dates and return potential causes, impacts, and involved people.", example: "{ entityId: 'NSS-4820', from: '2025-01-01', to: '2026-04-14' }" },
  { name: "check_audit_readiness", group: "Assure", description: "Calculate evidence coverage, stale records, open findings, and unresolved control gaps for an audit scope.", example: "{ auditId: 'AUD-026' }" },
  { name: "audit_brief_agent", group: "Assist", description: "Retrieve the audit database and read-only graph components, then invoke the grounded LLM for a fact-bounded narrative, gaps, and next questions.", example: "{ auditId: 'AUD-026', question: 'What do we know and what is missing?' }" },
  { name: "agent_intake", group: "Agent dialogue", description: "Continue a persisted Muse-to-Part-21-agent conversation, select governed skills, store every turn on a Kanban item, and require confirmation before a finding draft is saved.", example: "{ auditId: 'AUD-026', message: 'I found a new receiving finding.' }" },
  { name: "detect_control_gaps", group: "Assure", description: "Detect missing or weak control-to-evidence links and explain the signal basis.", example: "{ controlFamily: 'traceability' }" },
  { name: "evaluate_supplier_risk", group: "Monitor", description: "Combine supplier changes, notification latency, evidence freshness, and findings into a review recommendation.", example: "{ supplierId: 'SUP-044', horizonDays: 90 }" },
  { name: "create_finding", group: "Act", description: "Create a human-reviewable finding draft with source links, severity rationale, and proposed owner.", example: "{ title: '...', sourceIds: ['EV-803'] }" },
  { name: "recommend_next_moves", group: "Assist", description: "Return ranked, explainable next actions for the current audit or selected graph context.", example: "{ context: 'AUD-026', limit: 5 }" },
  { name: "excel_list_workbooks", group: "Excel adapter", description: "List the supplier and audit-input workbooks that have been uploaded.", example: "{}" },
  { name: "excel_describe_workbook", group: "Excel adapter", description: "Describe workbook sheets, row counts, SHA-256, and import state.", example: "{ workbookId: 'last-upload' }" },
  { name: "excel_read_range", group: "Excel adapter", description: "Read normalized sample rows from the most recent workbook revision.", example: "{ sheet: 'Suppliers', limit: 25 }" },
  { name: "excel_import_workbook", group: "Excel adapter", description: "Register an uploaded workbook revision and return a human-gated graph import proposal.", example: "{ filename: 'supplier.xlsx', base64: '…' }" },
  { name: "excel_compare_revision", group: "Excel adapter", description: "Compare workbook revisions and show changed sheets or sample rows before graph import.", example: "{}" },
  { name: "excel_import_local_workbook", group: "Excel adapter", description: "Import a workbook by filename from the configured EXCEL_ROOT directory and return a hashed human-gated revision proposal.", example: "{ filename: 'supplier-notifications.xlsx', actor: 'Field auditor' }" },
  { name: "excel_approve_import", group: "Excel adapter", description: "Record human approval for the current workbook revision before any graph mutation adapter is allowed.", example: "{ workbookId: 'WB-20261118010000', actor: 'Quality approver' }" },
  { name: "run_weekly_source_sync", group: "Scheduled compliance", description: "Synchronize changed local supplier workbooks, evaluate audit readiness and policy coverage, and list enterprise connectors still awaiting configuration.", example: "{ actor: 'Weekly scheduler' }" },
  { name: "field_kanban_list", group: "Field engagement", description: "List audit-scoped field items, red attention flags, attachments, conversation timelines, applied skills, and explicit finding-to-Kanban status.", example: "{ auditId: 'selected-audit' }" },
  { name: "field_kanban_create", group: "Field engagement", description: "Create a database-backed field observation or action item from Muse speech, text, or an agent recommendation.", example: "{ auditId: 'selected-audit', title: '...', priority: 'high', createdBy: 'Field operator' }" },
  { name: "field_kanban_move", group: "Field engagement", description: "Move a field item through backlog, in progress, blocked, review, or final with a durable event record.", example: "{ itemId: 'KB-...', status: 'review', actor: 'Supervisor' }" },
  { name: "field_kanban_attach", group: "Field engagement", description: "Attach a photo, document, or voice transcript to a field item with SHA-256 provenance.", example: "{ itemId: 'KB-...', auditId: 'selected-audit', kind: 'photo', filename: 'site.jpg', base64: '…' }" },
];
