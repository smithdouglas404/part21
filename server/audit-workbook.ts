import crypto from "node:crypto";
import XLSX from "@e965/xlsx";
import { getPart21Method } from "./part21-method";
import { part21ClockBrief } from "./part21-case";
import { listDomainRecords, writeDomainRecord } from "./domain-store";
import { createHitlItem, type HitlPriority } from "./hitl-store";
import type { AssurancePrincipal } from "./access-control";

const MAX_ROWS = 600;

function clean(value: unknown) { return String(value ?? "").replace(/\s+/g, " ").trim(); }
function rows(sheet: XLSX.WorkSheet | undefined) {
  if (!sheet) return [] as Record<string, unknown>[];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false }).slice(0, MAX_ROWS);
}
function addSheet(workbook: XLSX.WorkBook, name: string, data: unknown[][], widths?: number[]) {
  const sheet = XLSX.utils.aoa_to_sheet(data);
  if (widths) sheet["!cols"] = widths.map(width => ({ wch: width }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}
function auditRecord(audits: any[], auditId: string) {
  return audits.find(audit => String(audit.id ?? audit.auditId ?? "") === auditId) ?? null;
}

export async function buildAuditWorkbook(input: { auditId: string; stageScope?: string; principal: AssurancePrincipal }) {
  const auditId = input.auditId?.trim();
  if (!auditId) throw new Error("auditId is required to build an audit workbook.");
  const scope = input.stageScope && input.stageScope !== "all" ? Number(input.stageScope) : "all";
  if (scope !== "all" && (!Number.isInteger(scope) || scope < 1 || scope > 11)) throw new Error("stageScope must be all or a stage number from 1 to 11.");
  const [method, audits, clock] = await Promise.all([
    getPart21Method(auditId, input.principal),
    listDomainRecords<any>("audit").catch(() => []),
    part21ClockBrief(auditId, {}, input.principal).catch(() => null),
  ]);
  const audit = auditRecord(audits, auditId) ?? { id: auditId, title: auditId, scope: "Scope not recorded", standard: "10 CFR Part 21 / Appendix B", owner: "Not recorded" };
  const stages = (method.stages ?? []).filter((stage: any) => scope === "all" || Number(stage.stage) === scope);
  const workbook = XLSX.utils.book_new();
  const generatedAt = new Date().toISOString();

  addSheet(workbook, "Instructions", [
    ["PART 21 AUDIT FIELD WORKBOOK"],
    ["Generated from the controlled Part 21 method, the selected audit and the live database records."],
    ["This is not a compliance determination. A qualified reviewer must verify every answer before it becomes an audit record."],
    [],
    ["Audit ID", auditId],
    ["Audit title", clean(audit.title)],
    ["Audit scope", clean(audit.scope)],
    ["Standard", clean(audit.standard)],
    ["Stage scope", scope === "all" ? "Full audit (all 11 stages)" : `Stage ${scope} only`],
    ["Generated at", generatedAt],
    [],
    ["HOW TO USE"],
    ["1. Choose a single stage when you want a focused review, or Full audit for the complete method."],
    ["2. Complete the Checklist responses and evidence IDs. Leave a question blank when it does not apply."],
    ["3. Record findings and evidence only from actual records. Do not paste credentials or personal data."],
    ["4. Upload the workbook in Administration → Audit workbook intake."],
    ["5. The system evaluates the rows and creates HITL inbox items for the responsible reviewer."],
    ["6. A reviewer approves, requests changes or closes each item in the HITL inbox."],
    [],
    ["SHEETS"],
    ["Audit Cover", "Identity of the audit and submission"],
    ["Checklist", "Skill-guided questions, responses and evidence"],
    ["Findings", "Field findings and disposition context"],
    ["Evidence", "Evidence identifiers and source references"],
    ["HITL Questions", "Reviewer prompts generated from the method"],
    ["Clocks", "Current statutory branch dates from the database"],
  ], [32, 110]);

  addSheet(workbook, "Audit Cover", [
    ["Field", "Value"],
    ["Audit ID", auditId],
    ["Audit title", clean(audit.title)],
    ["Audit scope", clean(audit.scope)],
    ["Standard", clean(audit.standard)],
    ["Owner", clean(audit.owner)],
    ["Stage scope", scope === "all" ? "all" : String(scope)],
    ["Prepared by", ""],
    ["Prepared date", ""],
    ["Submission note", ""],
  ], [28, 100]);

  const checklist: unknown[][] = [["Item ID", "Stage", "Stage title", "Governor skill", "Skill question", "Required evidence", "Response", "Evidence IDs", "Status", "Reviewer notes"]];
  let item = 0;
  for (const stage of stages) {
    const questions = Array.isArray(stage.keyQuestions) && stage.keyQuestions.length ? stage.keyQuestions : [stage.purpose ?? stage.title];
    const required = Array.isArray(stage.requiredEvidence) ? stage.requiredEvidence.join("; ") : "";
    for (const question of questions) {
      item += 1;
      checklist.push([`CHK-${String(item).padStart(3, "0")}`, Number(stage.stage), clean(stage.title), clean(stage.governorSkillId), clean(question), required, "", "", "Open", ""]);
    }
  }
  addSheet(workbook, "Checklist", checklist, [12, 8, 34, 28, 72, 46, 42, 28, 12, 36]);

  addSheet(workbook, "Findings", [
    ["Finding ID", "Stage", "Clause", "Requirement", "Condition / evidence", "Suspected cause", "Consequence", "Corrective action / extent", "Severity", "Owner", "Status", "Reviewer notes"],
  ], [14, 8, 16, 40, 44, 34, 34, 44, 12, 20, 14, 36]);

  addSheet(workbook, "Evidence", [
    ["Evidence ID", "Stage", "Record / file name", "SHA-256", "Source", "Linked finding", "Status", "Reviewer notes"],
  ], [18, 8, 46, 68, 32, 18, 16, 36]);

  const hitl: unknown[][] = [["Question ID", "Stage", "Question", "Response", "Decision", "Reviewer"]];
  let q = 0;
  for (const stage of stages) {
    const questions = Array.isArray(stage.keyQuestions) && stage.keyQuestions.length ? stage.keyQuestions : [stage.purpose ?? stage.title];
    for (const question of questions) {
      q += 1;
      hitl.push([`HITL-${String(q).padStart(3, "0")}`, Number(stage.stage), clean(question), "", "", ""]);
    }
  }
  addSheet(workbook, "HITL Questions", hitl, [12, 8, 86, 48, 18, 24]);

  const clocks: unknown[][] = [["Case ID", "Branch", "Citation", "Trigger at", "Due at", "Days remaining", "Status"]];
  for (const clockCase of clock?.cases ?? []) {
    for (const branch of clockCase.branches ?? []) clocks.push([clockCase.caseId, clean(branch.label), clean(branch.citation), clean(branch.triggerAt), clean(branch.dueAt), branch.daysRemaining ?? "", clean(branch.status)]);
  }
  addSheet(workbook, "Clocks", clocks, [18, 44, 20, 24, 24, 14, 18]);

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const safeAudit = auditId.replace(/[^A-Za-z0-9._-]/g, "_");
  return {
    buffer,
    filename: `Part21-Audit-Workbook-${safeAudit}-${scope === "all" ? "Full" : `Stage-${scope}`}.xlsx`,
    auditId,
    stageScope: scope,
    sheets: ["Instructions", "Audit Cover", "Checklist", "Findings", "Evidence", "HITL Questions", "Clocks"],
    checklistRows: checklist.length - 1,
    hitlRows: hitl.length - 1,
    clockRows: clocks.length - 1,
    generatedAt,
  };
}

function groupByStage(checklistRows: Record<string, unknown>[]) {
  const groups = new Map<string, { stage: number; title: string; governor: string; rows: Record<string, unknown>[] }>();
  for (const row of checklistRows) {
    const stage = Number(row.Stage ?? 0);
    if (!Number.isInteger(stage) || stage < 1 || stage > 11) continue;
    const key = String(stage);
    if (!groups.has(key)) groups.set(key, { stage, title: clean(row["Stage title"]) || `Stage ${stage}`, governor: clean(row["Governor skill"]), rows: [] });
    groups.get(key)!.rows.push(row);
  }
  return [...groups.values()].sort((a, b) => a.stage - b.stage);
}

export async function ingestAuditWorkbook(input: {
  auditId: string; filename?: string; base64?: string; stageScope?: string; actor: string; source?: string;
}) {
  const auditId = input.auditId?.trim();
  if (!auditId) throw new Error("auditId is required for workbook intake.");
  if (!input.base64) throw new Error("A base64 workbook payload is required.");
  const buffer = Buffer.from(input.base64.replace(/^data:.*?;base64,/, ""), "base64");
  if (!buffer.length) throw new Error("The uploaded workbook is empty.");
  if (buffer.length > 25 * 1024 * 1024) throw new Error("Workbook exceeds the 25 MB intake limit.");
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  let workbook: XLSX.WorkBook;
  try { workbook = XLSX.read(buffer, { type: "buffer", cellDates: true }); }
  catch { throw new Error("The uploaded file is not a readable Excel workbook."); }
  const requiredSheets = ["Audit Cover", "Checklist"];
  const missing = requiredSheets.filter(name => !workbook.SheetNames.includes(name));
  if (missing.length) throw new Error(`Workbook is missing required sheet(s): ${missing.join(", ")}.`);

  const coverRows = rows(workbook.Sheets["Audit Cover"]);
  const cover: Record<string, string> = {};
  for (const row of coverRows) {
    const key = clean((row as any).Field ?? (row as any).field ?? "");
    const value = clean((row as any).Value ?? (row as any).value ?? "");
    if (key) cover[key] = value;
  }
  const workbookAuditId = cover["Audit ID"] ?? "";
  if (workbookAuditId && workbookAuditId !== auditId) throw new Error(`Workbook belongs to ${workbookAuditId}, not the selected audit ${auditId}.`);
  const workbookScope = cover["Stage scope"] ?? input.stageScope ?? "all";
  const stageScope = workbookScope === "all" ? "all" : String(Number(workbookScope));
  if (stageScope !== "all" && (!Number.isInteger(Number(stageScope)) || Number(stageScope) < 1 || Number(stageScope) > 11)) throw new Error("Workbook stage scope must be all or 1-11.");

  const checklistRows = rows(workbook.Sheets["Checklist"]);
  const findingRows = rows(workbook.Sheets["Findings"]).filter(row => clean((row as any)["Finding ID"]));
  const evidenceRows = rows(workbook.Sheets["Evidence"]).filter(row => clean((row as any)["Evidence ID"]));
  if (!checklistRows.length && !findingRows.length && !evidenceRows.length) throw new Error("Workbook contains no checklist, finding or evidence rows to evaluate.");

  const groups = groupByStage(checklistRows);
  const submissionId = `WBSUB-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const hitlIds: string[] = [];
  const actor = input.actor;
  const submissionPayload = {
    submissionId, auditId, filename: input.filename ?? "audit-workbook.xlsx", sha256, sizeBytes: buffer.length,
    stageScope, source: input.source ?? "Audit workbook intake", status: "pending_human_review",
    cover, counts: { checklistRows: checklistRows.length, findings: findingRows.length, evidence: evidenceRows.length, stages: groups.length },
    sheets: workbook.SheetNames, receivedAt: new Date().toISOString(), receivedBy: actor,
  };
  await writeDomainRecord({ recordType: "audit_workbook_submission", recordId: submissionId, auditId, payload: submissionPayload }, { expectedRevision: 0, actor, createOnly: true });

  for (const group of groups) {
    const unanswered = group.rows.filter(row => !clean((row as any).Response));
    const answered = group.rows.length - unanswered.length;
    const priority: HitlPriority = unanswered.length > 0 ? "high" : "normal";
    const created = await createHitlItem({
      auditId, sourceType: "audit_workbook", sourceId: submissionId,
      title: `Stage ${group.stage} workbook review — ${group.title}`,
      question: `Review ${group.rows.length} skill-guided response${group.rows.length === 1 ? "" : "s"} for Stage ${group.stage}. ${answered} answered and ${unanswered.length} still blank. Confirm the evidence and record a disposition.`,
      context: { submissionId, workbookSha256: sha256, stage: group.stage, stageTitle: group.title, governorSkillId: group.governor, answered, unanswered: unanswered.length, rows: group.rows },
      priority, assignedRole: "quality", createdBy: actor,
    });
    hitlIds.push(created.itemId);
  }
  for (const finding of findingRows.slice(0, 50)) {
    const findingId = clean((finding as any)["Finding ID"]);
    const created = await createHitlItem({
      auditId, sourceType: "audit_workbook_finding", sourceId: submissionId,
      title: `Field finding ${findingId} — qualified disposition`,
      question: `Review the uploaded field finding ${findingId}, its clause, condition, cause, consequence and corrective action. Confirm whether it is a valid Part 21 finding and route it to the correct human gate.`,
      context: { submissionId, workbookSha256: sha256, finding }, priority: "high", assignedRole: "quality", createdBy: actor,
    });
    hitlIds.push(created.itemId);
  }
  for (const evidence of evidenceRows.slice(0, 50)) {
    const evidenceId = clean((evidence as any)["Evidence ID"]);
    const created = await createHitlItem({
      auditId, sourceType: "audit_workbook_evidence", sourceId: submissionId,
      title: `Evidence ${evidenceId} — verification required`,
      question: `Verify evidence ${evidenceId} against the original record, its SHA-256 and its audit scope. Upload or link the original before it is accepted as audit evidence.`,
      context: { submissionId, workbookSha256: sha256, evidence }, priority: "normal", assignedRole: "quality", createdBy: actor,
    });
    hitlIds.push(created.itemId);
  }
  if (!hitlIds.length) {
    const created = await createHitlItem({
      auditId, sourceType: "audit_workbook", sourceId: submissionId,
      title: "Audit workbook intake review",
      question: "Review the uploaded workbook, confirm its scope and route the responses to the correct stage governors.",
      context: { submissionId, workbookSha256: sha256, cover, counts: submissionPayload.counts }, priority: "normal", assignedRole: "quality", createdBy: actor,
    });
    hitlIds.push(created.itemId);
  }

  return {
    ok: true, submission: { ...submissionPayload, hitlItemIds: hitlIds, status: "pending_human_review" },
    summary: { stages: groups.length, checklistRows: checklistRows.length, findings: findingRows.length, evidence: evidenceRows.length, hitlItems: hitlIds.length },
    hitlItemIds: hitlIds,
    humanGate: "The workbook is parsed and routed. Nothing is approved, accepted into the graph or treated as evidence until a qualified reviewer decides each HITL item.",
  };
}
