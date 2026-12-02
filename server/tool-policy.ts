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
  "excel_import_local_workbook",
  "excel_import_workbook",
  "excel_approve_import",
  "run_weekly_source_sync",
  "policy_compile",
]);

export function auditIdFromToolArgs(args: Record<string, unknown>): string {
  const candidates = [args.auditId, args.audit_id, args.auditID, args.audit];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}
