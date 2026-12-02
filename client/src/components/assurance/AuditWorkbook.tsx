import { useState } from "react";
import { Download, FileUp, Inbox } from "lucide-react";
import {
  Badge,
  Empty,
  ErrorNotice,
  Panel,
  ResourceState,
} from "./Common";
import {
  download,
  fileBase64,
  request,
  rows,
  scoped,
  text,
  useAction,
  useResource,
} from "./api";

export function AuditWorkbookPanel({
  auditId,
  onOpenHitl,
}: {
  auditId?: string;
  onOpenHitl?: () => void;
}) {
  const method = useResource(
    auditId ? scoped("/api/part21/method", auditId) : null
  );
  const submissions = useResource(
    auditId ? scoped("/api/admin/excel/audit-submissions", auditId) : null
  );
  const stages = rows(method.data, "stages");
  const [stage, setStage] = useState("all");
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("Audit field workbook");
  const action = useAction();
  const downloadAction = useAction();
  const selectedStage =
    stage === "all" ? null : stages.find(row => String(row.stage) === stage);
  const label =
    stage === "all"
      ? "Full audit — all 11 stages"
      : selectedStage
        ? `Stage ${stage} — ${text(selectedStage.title)}`
        : `Stage ${stage}`;
  const filename =
    stage === "all"
      ? `Part21-Audit-Workbook-${auditId}-Full.xlsx`
      : `Part21-Audit-Workbook-${auditId}-Stage-${stage}.xlsx`;

  return (
    <Panel
      title="Audit workbook — generate, fill, upload, evaluate"
      subtitle="The workbook is generated from the controlled 11-stage method for this audit. Choose one stage for a focused review or the full audit. Uploading evaluates the rows and routes skill questions to the HITL inbox; it does not approve anything."
    >
      {!auditId && <Empty>Select an audit before generating a workbook.</Empty>}
      <ResourceState resource={method} />
      <div className="audit-workbook-controls">
        <label>
          Scope of this workbook
          <select
            value={stage}
            onChange={event => setStage(event.target.value)}
            disabled={!auditId}
          >
            <option value="all">Full audit — all 11 stages</option>
            {stages.map(row => (
              <option key={String(row.stage)} value={String(row.stage)}>
                Stage {String(row.stage)} — {text(row.title)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="ghost-button"
          disabled={!auditId || downloadAction.busy}
          onClick={() =>
            downloadAction.run(() =>
              download(
                scoped("/api/admin/excel/audit-template", auditId!, { stage }),
                filename
              )
            )
          }
        >
          <Download size={13} />
          {downloadAction.busy ? "Generating…" : "Download blank workbook"}
        </button>
      </div>
      <p className="audit-workbook-note">
        Selected scope: <strong>{label}</strong>. The workbook contains
        Instructions, Audit Cover, Checklist, Findings, Evidence, HITL Questions
        and Clocks. The Checklist is generated from the governor skill and key
        questions recorded for each stage; it is not a static form.
      </p>
      <div className="assurance-form assurance-query-form">
        <label>
          Completed workbook
          <input
            type="file"
            accept=".xlsx,.xlsm,.xltx,.xls"
            disabled={!auditId || action.busy}
            onChange={event => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <label>
          Provenance / who prepared it
          <input
            value={source}
            onChange={event => setSource(event.target.value)}
          />
        </label>
        <button
          className="primary-button"
          disabled={!auditId || !file || !source.trim() || action.busy}
          onClick={() =>
            action.run(async () => {
              if (!file) throw new Error("Choose a completed workbook.");
              const result = await request("/api/admin/excel/audit-upload", {
                auditId,
                filename: file.name,
                source,
                stage,
                base64: await fileBase64(file),
              });
              submissions.refresh();
              setFile(null);
              return result;
            })
          }
        >
          <FileUp size={13} />
          {action.busy ? "Evaluating workbook…" : "Upload and route to HITL"}
        </button>
      </div>
      <ErrorNotice error={downloadAction.error} />
      <ErrorNotice error={action.error} />
      {action.result && (
        <div className="audit-workbook-result">
          <h3>Workbook evaluated and routed</h3>
          <p>
            {text(action.result.summary?.checklistRows, "0")} checklist
            response(s), {text(action.result.summary?.findings, "0")} finding(s)
            and {text(action.result.summary?.evidence, "0")} evidence row(s) were
            read across {text(action.result.summary?.stages, "0")} stage(s).{" "}
            {text(action.result.summary?.hitlItems, "0")} HITL item(s) were
            created for a qualified reviewer.
          </p>
          <div className="audit-workbook-hash">
            <span>Submission {text(action.result.submission?.submissionId)}</span>
            <code>{text(action.result.submission?.sha256)}</code>
            <Badge>{text(action.result.submission?.status)}</Badge>
          </div>
          <p className="audit-workbook-gate">{text(action.result.humanGate)}</p>
          {onOpenHitl && (
            <button className="primary-button" onClick={onOpenHitl}>
              <Inbox size={13} />
              Open the HITL inbox
            </button>
          )}
        </div>
      )}
      <ResourceState resource={submissions} />
      {submissions.data && (
        <div className="audit-workbook-history">
          <h3>Recorded submissions</h3>
          {rows(submissions.data, "submissions").length ? (
            <div className="assurance-record-list">
              {rows(submissions.data, "submissions").map(submission => (
                <div
                  className="assurance-record-row"
                  key={text(submission.recordId ?? submission.submissionId)}
                >
                  <span>
                    <strong>
                      {text(submission.payload?.filename ?? submission.filename)}{" "}
                      · {text(submission.payload?.stageScope ?? submission.stageScope)}
                    </strong>
                    <small>
                      {text(submission.payload?.receivedAt ?? submission.receivedAt)}{" "}
                      · {text(submission.payload?.counts?.hitlItems ?? "")} HITL
                      item(s) · SHA-256{" "}
                      {text(submission.payload?.sha256 ?? submission.sha256).slice(
                        0,
                        16
                      )}
                      …
                    </small>
                  </span>
                  <Badge>
                    {text(submission.payload?.status ?? submission.status)}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <Empty>
              No workbook submission is recorded for this audit yet. Download the
              template, complete it, and upload it above.
            </Empty>
          )}
        </div>
      )}
    </Panel>
  );
}
