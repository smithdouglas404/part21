import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import * as XLSX from "@e965/xlsx";
import { getOperation, listOperations } from "./part21-operations";
import { listDomainRecords } from "./domain-store";

/**
 * Output generation for Part 21 operation records.
 *
 * These functions read the persisted record and render it. They do not add a
 * determination, signature or approval that is not in the database. A blank
 * signature line is deliberately blank: it is for a named human to sign.
 */

function line(label: string, value: unknown) {
  return new Paragraph({ children: [new TextRun({ text: `${label}: `, bold: true }), new TextRun(String(value ?? "Not recorded"))], spacing: { after: 120 } });
}

function heading(text: string) {
  return new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } });
}

function subheading(text: string) {
  return new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 180, after: 80 } });
}

function recordLines(value: unknown, keys: string[]) {
  if (!Array.isArray(value)) return [new Paragraph({ text: "No structured lines were recorded." })];
  return value.map((item: any, index: number) => new Paragraph({ text: `${index + 1}. ${keys.map(key => String(item?.[key] ?? "")).filter(Boolean).join(" | ") || "Unlabelled line"}`, spacing: { after: 80 } }));
}

function objectLines(value: unknown) {
  if (!value || typeof value !== "object") return [new Paragraph({ text: "No structured object was recorded." })];
  return Object.entries(value as Record<string, unknown>).map(([key, item]) => new Paragraph({ text: `${key}: ${typeof item === "object" ? JSON.stringify(item) : String(item)}`, spacing: { after: 80 } }));
}

async function toBuffer(document: Document) {
  return Packer.toBuffer(document);
}

function headerChildren(title: string, auditId: string, recordId: string, recordType: string) {
  return [
    new Paragraph({ text: "Part 21 Assurance OS", heading: HeadingLevel.TITLE }),
    new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
    line("Audit", auditId),
    line("Record", `${recordType} / ${recordId}`),
    line("Generated", new Date().toISOString()),
    new Paragraph({ text: "This output is generated from the persisted record. It is not a regulatory determination, a qualified approval or an NRC transmission.", spacing: { after: 200 } }),
  ];
}

function documentFrom(title: string, auditId: string, recordId: string, recordType: string, body: Paragraph[]) {
  return new Document({
    sections: [{
      properties: {},
      children: [...headerChildren(title, auditId, recordId, recordType), ...body],
    }],
  });
}

export async function generateChecklistWorkbook(auditId: string, checklistId: string) {
  const record = (await getOperation(auditId, "checklist", checklistId)).record as any;
  const lines = Array.isArray(record.lines) ? record.lines : [];
  const rows = lines.length ? lines.map((item: any, index: number) => ({
    Line: index + 1,
    Clause: item.clause ?? "",
    Question: item.question ?? "",
    "Expected evidence": item.evidence ?? "",
    Result: item.result ?? "",
    "Auditor note": item.note ?? "",
    "Evidence reference": item.evidenceId ?? "",
  })) : [{ Line: 1, Clause: "", Question: "No checklist lines recorded", "Expected evidence": "", Result: "", "Auditor note": "", "Evidence reference": "" }];
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [{ wch: 6 }, { wch: 16 }, { wch: 52 }, { wch: 38 }, { wch: 14 }, { wch: 34 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Checklist");
  const meta = XLSX.utils.json_to_sheet([
    { Field: "Audit", Value: auditId },
    { Field: "Checklist", Value: checklistId },
    { Field: "Title", Value: record.title ?? "" },
    { Field: "Status", Value: record.status ?? "" },
    { Field: "Generated", Value: new Date().toISOString() },
    { Field: "Notice", Value: "Generated from the persisted record. Human completion and signature are required." },
  ]);
  XLSX.utils.book_append_sheet(workbook, meta, "Record");
  return { buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), filename: `${checklistId}.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}

export async function generateEvaluationMemo(auditId: string, evaluationId: string) {
  const record = (await getOperation(auditId, "evaluation", evaluationId)).record as any;
  const document = documentFrom("Deviation evaluation memorandum", auditId, evaluationId, "evaluation", [
      heading("1. Identification"),
      line("Evaluation", evaluationId),
      line("Case", record.caseId),
      line("Component / activity", record.component),
      line("Documented discovery date", record.discoveryDate),
      line("Status", record.status),
      heading("2. Determination"),
      line("Determination", record.determination),
      new Paragraph({ text: record.sshRationale || "No substantial-safety-hazard rationale recorded.", spacing: { after: 160 } }),
      heading("3. G1-G10 evaluation gates"),
      ...objectLines(record.gates),
      heading("4. Evaluation memo"),
      new Paragraph({ text: record.memo || "No evaluation memo recorded.", spacing: { after: 160 } }),
      heading("5. Signatures"),
      line("Evaluator", record.evaluatorName ?? "Name: ____________________"),
      line("Qualified reviewer", record.reviewerName ?? "Name: ____________________"),
      line("Review date", record.reviewedAt ?? "____________________"),
      new Paragraph({ text: "A signature is not created by this document. The named evaluator and qualified reviewer must sign the controlled record.", spacing: { before: 160 } }),
  ]);
  return { buffer: await toBuffer(document), filename: `${evaluationId}-evaluation-memo.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function generateNotificationPackage(auditId: string, notificationId: string) {
  const record = (await getOperation(auditId, "notification", notificationId)).record as any;
  const document = documentFrom("Part 21 notification package", auditId, notificationId, "notification", [
      heading("1. Evaluation basis"),
      line("Evaluation", record.evaluationId),
      line("Status", record.status),
      heading("2. 21.21(d)(4) element completeness"),
      ...objectLines(record.elements),
      heading("3. Draft notification"),
      new Paragraph({ text: record.draftText || "No draft notification text recorded.", spacing: { after: 160 } }),
      heading("4. Responsible-officer approval"),
      line("Approved by", record.approvedBy ?? "Not recorded"),
      line("Approved at", record.approvedAt ?? "Not recorded"),
      line("Approval rationale", record.approvalRationale ?? "Not recorded"),
      heading("5. Submission and purchaser notification"),
      line("Submission evidence", record.submissionEvidence ?? "Not recorded"),
      line("Purchaser notification", record.purchaserNotification ?? "Not recorded"),
      new Paragraph({ text: "This package is not an NRC submission. The responsible officer must approve it and a named person must record the transmission evidence in the application.", spacing: { before: 160 } }),
  ]);
  return { buffer: await toBuffer(document), filename: `${notificationId}-notification-package.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function generateReviewLog(auditId: string, reviewId: string) {
  const record = (await getOperation(auditId, "independent_review", reviewId)).record as any;
  const document = documentFrom("Independent review log", auditId, reviewId, "independent_review", [
      heading("1. Assignment"),
      line("Subject", `${record.subjectType ?? ""} / ${record.subjectId ?? ""}`),
      line("Reviewer person", record.reviewerPersonId),
      line("Status", record.status),
      heading("2. Disposition"),
      line("Verdict", record.verdict),
      new Paragraph({ text: record.comments || "No reviewer comments recorded.", spacing: { after: 160 } }),
      heading("3. Review rounds"),
      ...recordLines(record.rounds, ["round", "reviewer", "verdict", "comment", "at"]),
      new Paragraph({ text: "The qualified human reviewer is authoritative. An AI challenger, if used, is an aid and cannot sign this log.", spacing: { before: 160 } }),
  ]);
  return { buffer: await toBuffer(document), filename: `${reviewId}-review-log.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function generateAuditProgramReport(auditId: string, programId: string) {
  const program = (await getOperation(auditId, "audit_program", programId)).record as any;
  const operations = await listOperations(auditId);
  const findings = await listDomainRecords<Record<string, unknown>>("finding", auditId).catch(() => []);
  const stages = operations.records.stage_instance ?? [];
  const checklists = (operations.records.checklist ?? []).filter((item: any) => String(item.programId ?? "") === programId);
  const completeStages = stages.filter((item: any) => String(item.status) === "complete").length;
  const document = documentFrom("Part 21 audit program report", auditId, programId, "audit_program", [
    heading("1. Program identification"),
    line("Program", program.title),
    line("Auditee / organization", program.auditee),
    line("Status", program.status),
    line("Scope", program.scope),
    heading("2. Sampling plan"),
    new Paragraph({ text: program.samplingPlan || "No sampling plan recorded. A qualified auditor must record the population, stratification, selection method and rationale before the program is relied upon.", spacing: { after: 160 } }),
    heading("3. Checklist register"),
    ...(checklists.length
      ? checklists.map((item: any) => line(String(item.id ?? "Checklist"), `${item.title ?? "Untitled"} · ${item.status ?? "unknown"}`))
      : [new Paragraph({ text: "No checklist record is linked to this program." })]),
    heading("4. Stage execution"),
    line("Persisted stage records", stages.length),
    line("Complete stages", completeStages),
    ...stages
      .slice()
      .sort((a: any, b: any) => Number(a.stage) - Number(b.stage))
      .map((item: any) => line(`Stage ${item.stage}`, `${item.title ?? ""} · ${item.status ?? "unknown"}${item.gateDecision ? ` · gate ${item.gateDecision}` : ""}`)),
    heading("5. Findings and evidence"),
    line("Findings in audit scope", findings.length),
    ...(findings.length
      ? findings.slice(0, 100).map((finding: any) =>
          line(String(finding.id ?? "Finding"), `${finding.title ?? "Untitled"} · ${finding.severity ?? "severity not recorded"} · ${finding.status ?? "status not recorded"}`)
        )
      : [new Paragraph({ text: "No finding record exists in this audit scope." })]),
    heading("6. Report approval"),
    line("Prepared by", program.preparedBy ?? "Name: ____________________"),
    line("Qualified reviewer", program.reviewedBy ?? "Name: ____________________"),
    line("Approved by", program.approvedBy ?? "Name: ____________________"),
    new Paragraph({ text: "This report is generated from persisted records. It is not a regulatory determination, an independent review verdict or an NRC submission. The named humans must review and sign the controlled record.", spacing: { before: 160 } }),
  ]);
  return { buffer: await toBuffer(document), filename: `${programId}-audit-report.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function generateInspectionReadinessWorkbook(auditId: string, recordId: string) {
  const record = (await getOperation(auditId, "inspection_readiness", recordId)).record as any;
  const lines = Array.isArray(record.workbook) ? record.workbook : Array.isArray(record.lines) ? record.lines : [];
  const rows = lines.length
    ? lines.map((item: any, index: number) => ({
        Line: index + 1,
        Question: item.question ?? item.prompt ?? "",
        Evidence: item.evidence ?? item.evidenceId ?? "",
        Owner: item.owner ?? "",
        Status: item.status ?? "",
        Gap: item.gap ?? "",
      }))
    : [{ Line: 1, Question: "No inspection-readiness lines recorded", Evidence: "", Owner: "", Status: "", Gap: "" }];
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [{ wch: 6 }, { wch: 60 }, { wch: 32 }, { wch: 18 }, { wch: 16 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Readiness");
  const meta = XLSX.utils.json_to_sheet([
    { Field: "Audit", Value: auditId },
    { Field: "Record", Value: recordId },
    { Field: "Title", Value: record.title ?? "" },
    { Field: "Inspection procedure", Value: record.procedure ?? "" },
    { Field: "Status", Value: record.status ?? "" },
    { Field: "Generated", Value: new Date().toISOString() },
    { Field: "Notice", Value: "Generated from the persisted record. A completed workbook is not an NRC inspection result." },
  ]);
  XLSX.utils.book_append_sheet(workbook, meta, "Record");
  return { buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), filename: `${recordId}-inspection-readiness.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}

export async function generateRecordSummary(auditId: string, type: string, recordId: string) {
  const record = (await getOperation(auditId, type as any, recordId)).record as any;
  const excluded = new Set(["recordType", "revision", "expectedRevision", "createdAt", "updatedAt", "createdBy", "updatedBy"]);
  const body = Object.entries(record)
    .filter(([key]) => !excluded.has(key))
    .map(([key, value]) => {
      if (Array.isArray(value)) return recordLines(value, Object.keys(value[0] ?? {}));
      if (value && typeof value === "object") return objectLines(value);
      return line(key, value);
    })
    .flat();
  const document = documentFrom("Controlled Part 21 record summary", auditId, recordId, type, [
    heading("Record fields"),
    ...body,
    new Paragraph({ text: "This is a read-only summary of the persisted record. It does not add an approval, signature or regulatory conclusion.", spacing: { before: 160 } }),
  ]);
  return { buffer: await toBuffer(document), filename: `${recordId}-${type}-summary.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function generateOperationDocument(auditId: string, type: string, recordId: string) {
  if (type === "checklist") return generateChecklistWorkbook(auditId, recordId);
  if (type === "evaluation") return generateEvaluationMemo(auditId, recordId);
  if (type === "notification") return generateNotificationPackage(auditId, recordId);
  if (type === "independent_review") return generateReviewLog(auditId, recordId);
  if (type === "audit_program") return generateAuditProgramReport(auditId, recordId);
  if (type === "inspection_readiness") return generateInspectionReadinessWorkbook(auditId, recordId);
  return generateRecordSummary(auditId, type, recordId);
}
