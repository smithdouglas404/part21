/**
 * One policy for tools that change persisted state. Both the REST connector and the
 * MCP JSON-RPC surface import this set so a new write tool cannot be added to one
 * transport and left open on the other.
 */
export const writeTools = new Set([
  "field_kanban_create",
  "field_kanban_move",
  "field_kanban_attach",
  "field_kanban_communicate",
  "create_finding",
  "agent_intake",
  "run_audit_skill",
  "policy_compile",
  "excel_import_local_workbook",
  "excel_import_workbook",
  "excel_approve_import",
  "run_weekly_source_sync",
  "part21_case_create",
  "part21_case_event",
  "evidence_verify",
]);

/**
 * These tools are not scoped to a single audit. They change the workbook intake or
 * application-wide synchronization state, so administrator authority is required.
 */
export const administratorTools = new Set([
  "excel_list_workbooks",
  "excel_describe_workbook",
  "excel_read_range",
  "excel_compare_revision",
  "excel_import_local_workbook",
  "excel_import_workbook",
  "excel_approve_import",
  "run_weekly_source_sync",
  "policy_compile",
]);

/**
 * Read tools that expose records belonging to one audit. They require an authenticated
 * principal with a read grant for that exact audit; a caller cannot use the absence of a
 * write to turn a scoped read into a cross-audit query.
 */
export const auditScopedTools = new Set([
  "search_entities",
  "ontology_resolve",
  "temporal_findings_query",
  "traverse_regulatory_tree",
  "assess_remediation_impact",
  "policy_evaluate",
  "policy_coverage",
  "recommend_remediation",
  "trace_product_genealogy",
  "compare_temporal_versions",
  "check_audit_readiness",
  "detect_control_gaps",
  "evaluate_supplier_risk",
  "recommend_next_moves",
  "get_evidence",
  "get_sources",
  "get_findings",
  "field_kanban_list",
  "audit_brief_agent",
  "agent_intake",
]);

export function auditIdFromToolArgs(args: Record<string, unknown>): string {
  const candidates = [args.auditId, args.audit_id, args.auditID, args.audit];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}
