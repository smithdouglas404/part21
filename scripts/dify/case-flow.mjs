// The Part 21 case flow for Dify, as a workflow graph: NCR / observation → QA screening → engineering
// evaluation → QA review and closure, or routing to the Responsible Officer → 2-day and 30-day NRC
// notices, or 21.21(b) referral to purchasers. Every "check" node is an MCP call to the Part 21 app
// (part21_case_status); every "wait" node is a Human Input step the app releases when the stage is
// finished in the app. The app enforces the rules; this graph only says what comes next.
export function buildCaseFlow({ providerId = "part21", providerName = "Part 21 Assurance OS" } = {}) {
  const nodes = [];
  const edges = [];
  let x = 40;
  const at = (dx = 0, y = 260) => ({ x: (x += 300) + dx, y });
  const node = (id, data, position) => nodes.push({ id, type: "custom", data: { ...data, selected: false }, position, positionAbsolute: position, width: 244, height: 120, sourcePosition: "right", targetPosition: "left" });
  const edge = (source, target, sourceHandle = "source") => edges.push({ id: `${source}-${sourceHandle}-${target}`, type: "custom", source, sourceHandle, target, targetHandle: "target", data: { sourceType: nodes.find(n => n.id === source)?.data.type, targetType: nodes.find(n => n.id === target)?.data.type, isInIteration: false, isInLoop: false }, zIndex: 0 });

  node("start", { type: "start", title: "NCR or observation", desc: "Started by the Part 21 app when an observation is captured, or for an open case.", variables: [
    { variable: "auditId", label: "Audit", type: "text-input", required: true, max_length: 64, options: [] },
    { variable: "caseId", label: "Case (if already open)", type: "text-input", required: false, max_length: 120, options: [] },
    { variable: "observationId", label: "Observation", type: "text-input", required: false, max_length: 120, options: [] },
  ] }, { x: 40, y: 260 });

  const status = (id, title, position) => node(id, {
    type: "tool", title, desc: "MCP: where the case stands and whose turn it is (from the app's records).",
    provider_id: providerId, provider_type: "mcp", provider_name: providerName, tool_name: "part21_case_status", tool_label: "part21 case status",
    tool_configurations: {}, tool_node_version: "2",
    tool_parameters: {
      auditId: { type: "mixed", value: "{{#start.auditId#}}" },
      caseId: { type: "mixed", value: "{{#start.caseId#}}" },
      observationId: { type: "mixed", value: "{{#start.observationId#}}" },
    },
  }, position);

  const wait = (group, title, statusId, position) => node(`wait_${group}`, {
    type: "human-input", title, version: "2", desc: "Released by the Part 21 app when this stage is finished there. People work in the app, not here.",
    recipients_spec: [{ type: "initiator" }],
    message_template: { subject: `Part 21: ${title}`, body: "Waiting in the Part 21 app. {{#url#}}" },
    debug_mode: { enabled: false, channels: [] },
    form_content: `**${title}**\n\nThe Part 21 app releases this step when the stage is finished there.\n\nCase status when this step started:\n\n{{#${statusId}.text#}}`,
    inputs: [],
    user_actions: [{ id: "continue", title: "Stage finished in the app", button_style: "primary" }],
    timeout: 90, timeout_unit: "day",
  }, position);

  const end = (id, title, statusId, position) => node(id, { type: "end", title, desc: "", outputs: [{ variable: `${id.replace(/^end_/, "")}_status`, value_selector: [statusId, "text"], value_type: "string" }] }, position);
  const expired = { x: 0, y: 0 };

  status("check_start", "Check case", at());
  edge("start", "check_start");
  wait("screening", "QA screens the observation", "check_start", at());
  edge("check_start", "wait_screening");
  status("check_screened", "Check case", at());
  edge("wait_screening", "check_screened", "continue");
  wait("evaluation", "Engineering evaluation", "check_screened", at());
  edge("check_screened", "wait_evaluation");
  status("check_evaluated", "Check case", at());
  edge("wait_evaluation", "check_evaluated", "continue");

  node("route", { type: "if-else", title: "Which path?", desc: "From the stage the app says comes next", cases: [
    { case_id: "referral", logical_operator: "or", conditions: [{ id: "c1", varType: "string", variable_selector: ["check_evaluated", "text"], comparison_operator: "contains", value: "\"group\": \"referral\"" }] },
    { case_id: "reportable", logical_operator: "or", conditions: [{ id: "c2", varType: "string", variable_selector: ["check_evaluated", "text"], comparison_operator: "contains", value: "\"group\": \"officer_routing\"" }, { id: "c2b", varType: "string", variable_selector: ["check_evaluated", "text"], comparison_operator: "contains", value: "\"group\": \"nrc_initial\"" }, { id: "c2c", varType: "string", variable_selector: ["check_evaluated", "text"], comparison_operator: "contains", value: "\"group\": \"nrc_written\"" }, { id: "c2d", varType: "string", variable_selector: ["check_evaluated", "text"], comparison_operator: "contains", value: "\"outcome\": \"reportable\"" }] },
  ] }, at());
  edge("check_evaluated", "route");
  const fork = x;

  // Not reportable
  x = fork; wait("qa_review", "QA review and closure", "check_evaluated", at(0, 60));
  edge("route", "wait_qa_review", "false");
  status("check_closed", "Check case", at(0, 60));
  edge("wait_qa_review", "check_closed", "continue");
  end("end_closed", "Closed as not reportable", "check_closed", at(0, 60));
  edge("check_closed", "end_closed");

  // Reportable
  x = fork; wait("officer_routing", "Route to the Responsible Officer", "check_evaluated", at(0, 300));
  edge("route", "wait_officer_routing", "reportable");
  status("check_signed", "Check case", at(0, 300));
  edge("wait_officer_routing", "check_signed", "continue");
  node("officer_decision", { type: "if-else", title: "Officer reversed it?", desc: "The Responsible Officer approved reversing the reportable call", cases: [
    { case_id: "reversed", logical_operator: "or", conditions: [{ id: "c3", varType: "string", variable_selector: ["check_signed", "text"], comparison_operator: "contains", value: "\"outcome\": \"not_reportable\"" }, { id: "c3b", varType: "string", variable_selector: ["check_signed", "text"], comparison_operator: "contains", value: "\"group\": \"qa_review\"" }] },
  ] }, at(0, 300));
  edge("check_signed", "officer_decision");
  const afterOfficer = x;
  wait("qa_review__reversal", "QA closes after the reversal", "check_signed", { x: afterOfficer + 300, y: 520 });
  edge("officer_decision", "wait_qa_review__reversal", "reversed");
  status("check_reversal_closed", "Check case", { x: afterOfficer + 600, y: 520 });
  edge("wait_qa_review__reversal", "check_reversal_closed", "continue");
  end("end_reversed", "Closed: officer reversed the call", "check_reversal_closed", { x: afterOfficer + 900, y: 520 });
  edge("check_reversal_closed", "end_reversed");
  wait("nrc_initial", "2-day initial NRC notification", "check_signed", at(0, 300));
  edge("officer_decision", "wait_nrc_initial", "false");
  status("check_initial", "Check case", at(0, 300));
  edge("wait_nrc_initial", "check_initial", "continue");
  wait("nrc_written", "30-day written NRC report", "check_initial", at(0, 300));
  edge("check_initial", "wait_nrc_written");
  status("check_reported", "Check case", at(0, 300));
  edge("wait_nrc_written", "check_reported", "continue");
  end("end_reported", "Reported to the NRC", "check_reported", at(0, 300));
  edge("check_reported", "end_reported");

  // 21.21(b) referral
  x = fork; wait("referral", "Refer to purchasers (21.21(b))", "check_evaluated", at(0, 760));
  edge("route", "wait_referral", "referral");
  status("check_referred", "Check case", at(0, 760));
  edge("wait_referral", "check_referred", "continue");
  end("end_referred", "Referred to purchasers", "check_referred", at(0, 760));
  edge("check_referred", "end_referred");

  // A wait that times out (90 days) ends the run; the app starts a new one if the case is still open.
  void expired;
  const timeouts = nodes.filter(n => n.data.type === "human-input");
  node("end_expired", { type: "end", title: "Wait expired", desc: "No stage change in 90 days", outputs: [{ variable: "expired_audit", value_selector: ["start", "auditId"], value_type: "string" }] }, { x: 340, y: 980 });
  for (const t of timeouts) edge(t.id, "end_expired", "__timeout");
  return { graph: { nodes, edges, viewport: { x: 0, y: 0, zoom: 0.6 } }, features: {} };
}
