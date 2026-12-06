import { callMcpTool, getMcpManifest } from "./mcp";
import crypto from "node:crypto";
import { CASE_TOOL_SCHEMAS } from "./part21-case-tools";
import { appendAssuranceEvent, getEventStoreStatus, listAssuranceEvents } from "./event-store";
import { currentPrincipal, requireAdministrator } from "./access-control";

const excelSchemas: Record<string, Record<string, unknown>> = {
  excel_list_workbooks: { type: "object", properties: {}, additionalProperties: false },
  excel_describe_workbook: { type: "object", properties: {}, additionalProperties: false },
  excel_read_range: { type: "object", properties: { sheet: { type: "string" }, limit: { type: "number" } }, additionalProperties: false },
  excel_import_workbook: { type: "object", properties: { filename: { type: "string" }, base64: { type: "string" }, actor: { type: "string" } }, required: ["base64"], additionalProperties: false },
  excel_import_local_workbook: { type: "object", properties: { filename: { type: "string" }, actor: { type: "string" } }, required: ["filename"], additionalProperties: false },
  excel_compare_revision: { type: "object", properties: {}, additionalProperties: false },
  excel_approve_import: { type: "object", properties: { workbookId: { type: "string" }, actor: { type: "string" }, note: { type: "string" } }, required: ["workbookId", "actor"], additionalProperties: false },
};

const date = { type: "string", description: "ISO date or timestamp" };
const KNOWLEDGE_SCHEMAS: Record<string, unknown> = {
  part21_regulation_lookup: { type: "object", properties: { citations: { type: "array", items: { type: "string" }, description: "e.g. ['10 CFR 21.21(a)(2)']" } }, required: ["citations"] },
  part21_explain: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
  part21_deadlines: { type: "object", properties: { discoveryAt: date, evaluationCompletedAt: date, outcome: { type: "string", enum: ["reportable", "not_reportable", "incomplete"] }, interimIssuedAt: date, officerReceivedAt: date, supplierDeterminedAt: date, supplierNotifiedAt: date, initialNotificationAt: date, writtenNotificationAt: date, asOf: date }, required: ["discoveryAt"] },
  part21_deviation_walkthrough: { type: "object", properties: { summary: { type: "string" } } },
  part21_audit_checklist: { type: "object", properties: { stage: { type: "integer", minimum: 1, maximum: 5 } } },
  part21_skill_guidance: { type: "object", properties: { query: { type: "string" } } },
  part21_read_regulation: { type: "object", properties: { query: { type: "string", description: "A citation or topic, typed or spoken" } }, required: ["query"] },
  part21_grounding_check: { type: "object", properties: { answer: { type: "string" }, citations: { type: "array", items: { type: "string" } }, context: { type: "string", description: "Other source text the answer relied on" } }, required: ["answer", "citations"] },
  part21_prep_checklist: { type: "object", properties: {} },
  part21_role_matrix: { type: "object", properties: { action: { type: "string" } } },
  part21_rules: { type: "object", properties: { citation: { type: "string", description: "A citation such as 21.21(b), a rule id such as R-SUPP-01, or a word" } } },
};

async function standardTools() {
  return (await getMcpManifest()).tools.map((tool) => ({
    name: tool.name,
    title: tool.name.replaceAll("_", " "),
    description: `${tool.description} Human review is required for side effects.`,
    inputSchema: excelSchemas[tool.name] ?? KNOWLEDGE_SCHEMAS[tool.name] ?? CASE_TOOL_SCHEMAS[tool.name] ?? { type: "object", additionalProperties: true },
    annotations: { readOnlyHint: !/import|create|submit|save|draft|action/.test(tool.name), destructiveHint: false, idempotentHint: false },
  }));
}

// Case tools answer in text only. Dify's MCP tool node puts structuredContent in its `json` output and
// leaves `text` empty when both are present, and the case flow branches on that text.
const TEXT_ONLY_TOOLS = /^part21_(list_cases|case_status|submit_observation|check_evaluation|save_evaluation_draft|draft_notice|case_action)$/;
// Dify also turns a text answer that is pure JSON into its `json` output, again leaving `text` empty,
// so case tools lead with a plain summary line before the JSON.
function caseHeadline(value: any) {
  if (!value || typeof value !== "object") return "Part 21 case tool result";
  const parts = [value.caseId && `case ${value.caseId}`, value.stage && `stage ${value.stage}`, value.group && `group ${value.group}`, `outcome ${value.outcome ?? "none"}`, value.error && `error ${value.error}`].filter(Boolean);
  return `Part 21 case: ${parts.join("; ")}`;
}
export function resultContent(value: unknown, isError = false, toolName = "") {
  const json = JSON.stringify(value, null, 2);
  if (TEXT_ONLY_TOOLS.test(toolName)) return { content: [{ type: "text", text: `${caseHeadline(value)}\n\n${json}` }], ...(isError ? { isError: true } : {}) };
  return { content: [{ type: "text", text: json }], structuredContent: value, ...(isError ? { isError: true } : {}) };
}

export async function handleMcpJsonRpc(message: any) {
  const id = message?.id ?? null;
  const method = String(message?.method ?? "");
  if (method === "initialize") return { jsonrpc: "2.0", id, result: { protocolVersion: "2025-06-18", capabilities: { tools: { listChanged: true }, resources: { subscribe: false, listChanged: false } }, serverInfo: { name: "part21-assurance-os", version: "1.0.0" }, instructions: "Part 21 assurance MCP server. Operational records come from the database. Synthetic data is available only through explicit administrator demo loading. Human review is required before graph mutation, reporting, or notification." } };
  if (method === "notifications/initialized") return null;
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: await standardTools() } };
  if (method === "resources/list") return { jsonrpc: "2.0", id, result: { resources: [{ uri: "part21://event-store/status", name: "Assurance event store status", description: "Durable workbook and MCP event-store status", mimeType: "application/json" }, { uri: "part21://mcp/manifest", name: "Part 21 MCP manifest", description: "Application MCP tool and connector manifest", mimeType: "application/json" }] } };
  if (method === "resources/read") {
    const principal = currentPrincipal();
    const uri = String(message?.params?.uri ?? "");
    if (uri !== "part21://event-store/status") requireAdministrator(principal);
    const events = await listAssuranceEvents({
      auditIds: principal.isAdmin ? undefined : principal.auditIds,
      limit: 20,
    });
    const value = uri === "part21://event-store/status" ? { ...(await getEventStoreStatus()), recentEvents: events.slice(-20) } : await getMcpManifest();
    return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(value, null, 2) }] } };
  }
  if (method === "tools/call") {
    const name = String(message?.params?.name ?? "");
    const args = message?.params?.arguments && typeof message.params.arguments === "object" ? message.params.arguments : {};
    const started = Date.now();
    let value: unknown;
    let failure: string | null = null;
    try {
      value = await callMcpTool(name, args);
    } catch (error) {
      failure = error instanceof Error ? error.message : "Tool execution failed";
    }
    await logToolCall(name, args, value, failure, Date.now() - started).catch(error => console.error("[mcp] tool-call log failed", (error as Error).message));
    if (failure) return { jsonrpc: "2.0", id, result: resultContent({ error: failure }, true, name) };
    return { jsonrpc: "2.0", id, result: resultContent(value, Boolean((value as any)?.error), name) };
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}


/** Every MCP tool call is recorded: who, which tool, the inputs, a fingerprint and excerpt of the
 *  output, how long it took, whether it failed, and the versions of the data it read. */
async function logToolCall(name: string, args: Record<string, unknown>, value: unknown, failure: string | null, durationMs: number) {
  let principal: ReturnType<typeof currentPrincipal> | null = null;
  try { principal = currentPrincipal(); } catch { principal = null; }
  const output = failure ? "" : JSON.stringify(value ?? null);
  const versions: Record<string, unknown> = { app: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) ?? null };
  const v = value as any;
  if (v && typeof v === "object") {
    for (const key of ["sourceAsOf", "snapshotAsOf", "ontologyVersion", "version", "source"]) if (v[key] !== undefined && typeof v[key] !== "object") versions[key] = v[key];
    const excerpts = Array.isArray(v.excerpts) ? v.excerpts : Array.isArray(v.regulation) ? v.regulation : null;
    if (excerpts) versions.regulationSnapshots = [...new Set(excerpts.map((e: any) => e?.sourceAsOf ?? e?.snapshotAsOf).filter(Boolean))];
    if (Array.isArray(v.skills)) versions.skills = v.skills.map((k: any) => `${k.id}@${k.version ?? "built-in"}`);
  }
  const auditId = typeof args.auditId === "string" ? args.auditId : undefined;
  await appendAssuranceEvent({
    type: "mcp.tool_called",
    actor: principal?.actor ?? "unauthenticated",
    auditId,
    entityId: name,
    payload: {
      tool: name,
      principalId: principal?.id ?? null,
      arguments: JSON.parse(JSON.stringify(args ?? {}, (_k, val) => (typeof val === "string" && val.length > 2000 ? `${val.slice(0, 2000)}…` : val))),
      status: failure ? "failed" : v?.error ? "error" : "ok",
      error: failure ?? (v?.error ? String(v.error).slice(0, 500) : null),
      durationMs,
      timedOut: false,
      outputSha256: output ? crypto.createHash("sha256").update(output).digest("hex") : null,
      outputChars: output.length,
      outputExcerpt: output.slice(0, 4000),
      partial: output.length > 4000,
      versions,
    },
  });
}


// ── tools/list_changed ──────────────────────────────────────────────────────
// Nasiko's MCP gateway keeps a cached copy of our tool list and refreshes it only when we say it
// changed. When the tool list differs from the one last announced, the next reply to a client that
// accepts an event stream carries notifications/tools/list_changed first, once.
export async function toolManifestHash() {
  const tools = await standardTools();
  return crypto.createHash("sha256").update(JSON.stringify(tools.map((t: any) => [t.name, t.description, t.inputSchema]))).digest("hex");
}

export async function mcpHttpReply(payload: any, accept: string) {
  const result = Array.isArray(payload) ? (await Promise.all(payload.map(handleMcpJsonRpc))).filter(Boolean) : await handleMcpJsonRpc(payload);
  if (result === null || (Array.isArray(result) && result.length === 0)) return { status: 202 as const };
  if (!accept.includes("text/event-stream")) return { status: 200 as const, json: result };
  const { getSetting, setSetting } = await import("./ai-accounts");
  const current = await toolManifestHash().catch(() => null);
  // Announced per client (each MCP client keeps its own cached copy, e.g. Nasiko's gateway token).
  let client = "anonymous";
  try { client = crypto.createHash("sha256").update(currentPrincipal().id).digest("hex").slice(0, 16); } catch { /* unauthenticated */ }
  const key = `mcp.tools.announcedHash.${client}`;
  const announced = await getSetting<string>(key).catch(() => null);
  const frames: unknown[] = [];
  if (current && current !== announced) {
    frames.push({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
    await setSetting(key, current, "system:mcp").catch(() => undefined);
    await appendAssuranceEvent({ type: "mcp.tools_list_changed_announced", actor: "system:mcp", entityId: "part21-mcp", payload: { manifestSha256: current, previous: announced ?? null } }).catch(() => undefined);
  }
  for (const item of Array.isArray(result) ? result : [result]) frames.push(item);
  return { status: 200 as const, sse: frames.map(f => `event: message\ndata: ${JSON.stringify(f)}\n\n`).join("") };
}
