import { PlatformDecisions } from "./PlatformDecisions";
import { useState } from "react";
import { CheckCircle2, Inbox, MessageSquare, RefreshCw, XCircle } from "lucide-react";
import {
  Badge,
  Empty,
  ErrorNotice,
  Panel,
  ResourceState,
} from "./Common";
import {
  request,
  rows,
  scoped,
  text,
  useAction,
  useResource,
} from "./api";

const STATUS_FILTERS = [
  { value: "all", label: "All items" },
  { value: "open", label: "Open" },
  { value: "in_review", label: "In review" },
  { value: "changes_requested", label: "Changes requested" },
  { value: "approved", label: "Approved" },
  { value: "closed", label: "Closed" },
];

function statusTone(status: string) {
  if (status === "approved" || status === "closed") return "green";
  if (status === "changes_requested") return "red";
  return "amber";
}

function ContextRows({ item }: { item: any }) {
  const context = item.context ?? {};
  const stageRows = Array.isArray(context.rows) ? context.rows : [];
  if (stageRows.length)
    return (
      <div className="hitl-context">
        <h4>
          Stage {text(context.stage)} · {text(context.stageTitle)}
        </h4>
        <p>
          Governor skill <code>{text(context.governorSkillId)}</code>.{" "}
          {text(context.answered, "0")} answered and{" "}
          {text(context.unanswered, "0")} blank in the uploaded workbook.
        </p>
        <div className="hitl-question-list">
          {stageRows.map((row: any, index: number) => (
            <article key={`${text(row["Item ID"])}-${index}`}>
              <div>
                <strong>{text(row["Skill question"], "Question")}</strong>
                <small>
                  {text(row["Item ID"])} · required evidence:{" "}
                  {text(row["Required evidence"], "not recorded")}
                </small>
              </div>
              <div>
                <span>Response</span>
                <p>{text(row.Response, "No response recorded.")}</p>
                <small>
                  Evidence IDs: {text(row["Evidence IDs"], "none")} · status{" "}
                  {text(row.Status, "open")}
                </small>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  const detail =
    context.finding ?? context.evidence ?? context.cover ?? context;
  const entries = Object.entries(detail).filter(
    ([, value]) => value !== null && value !== undefined && value !== ""
  );
  return (
    <div className="hitl-context">
      <h4>Routed context</h4>
      <dl className="hitl-context-grid">
        {entries.map(([key, value]) => (
          <div key={key}>
            <dt>{key.replaceAll("_", " ")}</dt>
            <dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Hitl({
  auditId,
  canWrite,
  onOpenWorkbook,
}: {
  auditId: string;
  canWrite: boolean;
  onOpenWorkbook?: () => void;
}) {
  const [status, setStatus] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const [rationale, setRationale] = useState("");
  const [decision, setDecision] = useState("approved");
  const inbox = useResource(
    scoped("/api/hitl/items", auditId, { status })
  );
  const detail = useResource(
    selectedId
      ? scoped(`/api/hitl/items/${encodeURIComponent(selectedId)}`, auditId)
      : null
  );
  const action = useAction();
  const items = rows(inbox.data, "items");
  const item = detail.data;
  const refresh = () => {
    inbox.refresh();
    if (selectedId) detail.refresh();
  };
  return (
    <div className="view-stack">
      <PlatformDecisions />
      <Panel
        title="Human-in-the-loop inbox"
        subtitle="Workbook responses, skill questions, findings and evidence are routed here for a named reviewer. A decision records the reviewer, rationale and conversation; it does not silently approve the underlying audit record."
      >
        <div className="hitl-toolbar">
          <div className="hitl-filters">
            {STATUS_FILTERS.map(filter => (
              <button
                key={filter.value}
                className={`hitl-filter ${status === filter.value ? "active" : ""}`}
                onClick={() => {
                  setStatus(filter.value);
                  setSelectedId("");
                }}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <button className="ghost-button" onClick={inbox.refresh}>
            <RefreshCw size={13} />
            Refresh inbox
          </button>
        </div>
        {inbox.data && (
          <div className="hitl-summary">
            <Inbox size={16} />
            <span>
              {text(inbox.data.summary?.total, "0")} item(s) in this audit ·{" "}
              {text(inbox.data.summary?.counts?.open, "0")} open ·{" "}
              {text(inbox.data.summary?.counts?.in_review, "0")} in review ·{" "}
              {text(inbox.data.summary?.counts?.approved, "0")} approved
            </span>
          </div>
        )}
        <ResourceState resource={inbox} />
        {items.length ? (
          <div className="hitl-layout">
            <div className="hitl-list">
              {items.map(entry => (
                <button
                  key={entry.itemId}
                  className={`hitl-item ${selectedId === entry.itemId ? "active" : ""}`}
                  onClick={() => setSelectedId(entry.itemId)}
                >
                  <span>
                    <strong>{text(entry.title)}</strong>
                    <small>
                      {text(entry.itemId)} · {text(entry.sourceType).replaceAll("_", " ")}{" "}
                      · assigned {text(entry.assignedRole, "unassigned")}
                    </small>
                  </span>
                  <Badge>{text(entry.priority)}</Badge>
                  <span className={`hitl-status is-${statusTone(entry.status)}`}>
                    {text(entry.status).replaceAll("_", " ")}
                  </span>
                </button>
              ))}
            </div>
            <div className="hitl-detail">
              {!selectedId && (
                <Empty>
                  Select an item to read the routed question, the skill response
                  and the evidence context before deciding.
                </Empty>
              )}
              {selectedId && (
                <>
                  <ResourceState resource={detail} />
                  {item && (
                    <>
                      <div className="hitl-detail-head">
                        <div>
                          <div className="eyebrow">
                            {text(item.itemId)} ·{" "}
                            {text(item.sourceType).replaceAll("_", " ")}
                          </div>
                          <h2>{text(item.title)}</h2>
                          <p>{text(item.question)}</p>
                        </div>
                        <div className="hitl-detail-meta">
                          <Badge>{text(item.priority)}</Badge>
                          <span className={`hitl-status is-${statusTone(item.status)}`}>
                            {text(item.status).replaceAll("_", " ")}
                          </span>
                          <small>
                            Routed to {text(item.assignedRole, "unassigned")} ·{" "}
                            {text(item.assignedTo, "no named assignee")}
                          </small>
                        </div>
                      </div>
                      <ContextRows item={item} />
                      <div className="hitl-conversation">
                        <h4>
                          <MessageSquare size={14} /> Review conversation
                        </h4>
                        {Array.isArray(item.messages) && item.messages.length ? (
                          item.messages.map((entry: any) => (
                            <article key={entry.messageId}>
                              <strong>{text(entry.actor)}</strong>
                              <small>
                                {text(entry.createdAt)} ·{" "}
                                {text(entry.actorRole, "reviewer")}
                              </small>
                              <p>{text(entry.body)}</p>
                            </article>
                          ))
                        ) : (
                          <p className="hitl-muted">
                            No reviewer correspondence is recorded yet. Add a
                            note to preserve the reasoning trail.
                          </p>
                        )}
                        <label>
                          Add a review note
                          <textarea
                            value={message}
                            onChange={event => setMessage(event.target.value)}
                            rows={3}
                            placeholder="State what you verified, what is missing, or what the auditor must correct."
                            disabled={!canWrite || action.busy}
                          />
                        </label>
                        <button
                          className="ghost-button"
                          disabled={!canWrite || !message.trim() || action.busy}
                          onClick={() =>
                            action.run(async () => {
                              const result = await request(
                                `/api/hitl/items/${encodeURIComponent(item.itemId)}/messages`,
                                { auditId, body: message }
                              );
                              setMessage("");
                              refresh();
                              return result;
                            })
                          }
                        >
                          <MessageSquare size={13} />
                          Record review note
                        </button>
                      </div>
                      <div className="hitl-decision">
                        <h4>Record a disposition</h4>
                        <p>
                          A written rationale is mandatory. Approval confirms the
                          routed question was reviewed; it does not convert the
                          workbook into accepted evidence or an approved report.
                        </p>
                        <div className="hitl-decision-controls">
                          <label>
                            Decision
                            <select
                              value={decision}
                              onChange={event => setDecision(event.target.value)}
                              disabled={!canWrite || action.busy}
                            >
                              <option value="approved">Approve the response</option>
                              <option value="changes_requested">
                                Request changes
                              </option>
                              <option value="closed">Close without approval</option>
                            </select>
                          </label>
                          <label>
                            Rationale
                            <textarea
                              value={rationale}
                              onChange={event => setRationale(event.target.value)}
                              rows={3}
                              placeholder="Cite the evidence and state the basis for the disposition."
                              disabled={!canWrite || action.busy}
                            />
                          </label>
                        </div>
                        <button
                          className="primary-button"
                          disabled={
                            !canWrite ||
                            !rationale.trim() ||
                            action.busy ||
                            item.status === "closed"
                          }
                          onClick={() =>
                            action.run(async () => {
                              const result = await request(
                                `/api/hitl/items/${encodeURIComponent(item.itemId)}/decision`,
                                { auditId, decision, rationale }
                              );
                              setRationale("");
                              refresh();
                              return result;
                            })
                          }
                        >
                          {decision === "approved" ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <XCircle size={13} />
                          )}
                          Record {decision.replaceAll("_", " ")}
                        </button>
                        {!canWrite && (
                          <p className="hitl-muted">
                            This session has look-only access. A reviewer with
                            make-changes authority must record the disposition.
                          </p>
                        )}
                      </div>
                      <ErrorNotice error={action.error} />
                      {action.result && (
                        <div className="hitl-decision-result">
                          <strong>Disposition recorded.</strong> The item is now{" "}
                          {text(action.result.status).replaceAll("_", " ")} and the
                          decision is preserved with the reviewer and rationale.
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <Empty>
            No HITL item matches this filter. Generate an audit workbook,
            complete it and upload it to route stage questions and findings here.
            {onOpenWorkbook && (
              <button className="ghost-button" onClick={onOpenWorkbook}>
                Open audit workbook intake
              </button>
            )}
          </Empty>
        )}
      </Panel>
    </div>
  );
}
