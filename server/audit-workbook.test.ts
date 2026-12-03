import { beforeEach, describe, expect, it, vi } from "vitest";
import XLSX from "@e965/xlsx";

const writeDomainRecord = vi.fn(async () => ({ ok: true }));
const createHitlItem = vi.fn(async (input: any) => ({ itemId: `HITL-TEST-${createHitlItem.mock.calls.length}`, ...input }));
const getPart21Method = vi.fn(async () => ({
  stages: [
    { stage: 1, title: "Applicability and scope", governorSkillId: "part21-applicability", keyQuestions: ["Which entity is acting?", "Is the item a basic component?"], requiredEvidence: ["license-basis"], purpose: "Scope" },
    { stage: 2, title: "Regulatory basis", governorSkillId: "p21-stage-02-regulatory-basis", keyQuestions: ["Which provision applies?"], requiredEvidence: ["provision-map"], purpose: "Basis" },
    { stage: 3, title: "Audit design", governorSkillId: "p21-stage-03-audit-design", keyQuestions: ["What is the sampling basis?", "Who is qualified?"], requiredEvidence: ["sampling-plan"], purpose: "Design" },
  ],
}));

vi.mock("./part21-method", () => ({ getPart21Method }));
vi.mock("./part21-case", () => ({ part21ClockBrief: vi.fn(async () => ({ cases: [{ caseId: "CASE-1", branches: [{ label: "Evaluation", citation: "21.21(a)", triggerAt: "2026-01-01", dueAt: "2026-03-02", daysRemaining: 60, status: "running" }] }] })) }));
vi.mock("./domain-store", () => ({
  listDomainRecords: vi.fn(async () => [{ id: "AUD-TEST", title: "Test audit", scope: "Test scope", standard: "10 CFR Part 21", owner: "Tester" }]),
  writeDomainRecord,
}));
vi.mock("./hitl-store", () => ({ createHitlItem }));

const { buildAuditWorkbook, ingestAuditWorkbook } = await import("./audit-workbook");
const testPrincipal = { id: "workbook-test", actor: "Workbook Test", roleIds: ["auditor"], auditIds: ["AUD-TEST"], auditWriteIds: ["AUD-TEST"], access: "make_changes", isAdmin: false, qualified: false } as any;

function filledWorkbook(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const checklist = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Checklist, { defval: "" });
  checklist[0].Response = "Confirmed against the controlled license record.";
  checklist[0]["Evidence IDs"] = "EV-1";
  checklist[0].Status = "Answered";
  workbook.Sheets.Checklist = XLSX.utils.json_to_sheet(checklist);
  const findings = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Findings, { defval: "" });
  findings.push({ "Finding ID": "F-TEST-1", Stage: 1, Clause: "21.21(a)", Requirement: "Evaluate", "Condition / evidence": "Heat lot mismatch", Severity: "Major" });
  workbook.Sheets.Findings = XLSX.utils.json_to_sheet(findings);
  const evidence = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Evidence, { defval: "" });
  evidence.push({ "Evidence ID": "EV-1", Stage: 1, "Record / file name": "Receiving record", Source: "Document control", "Linked finding": "F-TEST-1", Status: "Uploaded" });
  workbook.Sheets.Evidence = XLSX.utils.json_to_sheet(evidence);
  return Buffer.from(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
}

beforeEach(() => {
  writeDomainRecord.mockClear();
  createHitlItem.mockClear();
});

describe("audit workbook", () => {
  it("generates a full workbook from the controlled method with every required sheet", async () => {
    const file = await buildAuditWorkbook({ auditId: "AUD-TEST", stageScope: "all", principal: testPrincipal });
    const workbook = XLSX.read(file.buffer, { type: "buffer" });
    expect(workbook.SheetNames).toEqual(["Instructions", "Audit Cover", "Checklist", "Findings", "Evidence", "HITL Questions", "Clocks"]);
    expect(file.checklistRows).toBe(5);
    expect(file.hitlRows).toBe(5);
    expect(file.clockRows).toBe(1);
    const cover = XLSX.utils.sheet_to_json<any>(workbook.Sheets["Audit Cover"], { defval: "" });
    expect(cover.find(row => row.Field === "Audit ID")?.Value).toBe("AUD-TEST");
    expect(cover.find(row => row.Field === "Stage scope")?.Value).toBe("all");
  });

  it("scopes the generated workbook to one selected stage", async () => {
    const file = await buildAuditWorkbook({ auditId: "AUD-TEST", stageScope: "3", principal: testPrincipal });
    const workbook = XLSX.read(file.buffer, { type: "buffer" });
    const checklist = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Checklist, { defval: "" });
    expect(file.checklistRows).toBe(2);
    expect(checklist.every(row => Number(row.Stage) === 3)).toBe(true);
    expect(file.filename).toContain("Stage-3");
  });

  it("evaluates a filled workbook and routes stage, finding and evidence questions to HITL", async () => {
    const template = await buildAuditWorkbook({ auditId: "AUD-TEST", stageScope: "1", principal: testPrincipal });
    const filled = filledWorkbook(template.buffer);
    const result = await ingestAuditWorkbook({ auditId: "AUD-TEST", filename: "filled.xlsx", base64: filled.toString("base64"), actor: "Tester" });
    expect(result.ok).toBe(true);
    expect(result.summary).toMatchObject({ stages: 1, checklistRows: 2, findings: 1, evidence: 1, hitlItems: 3 });
    expect(writeDomainRecord).toHaveBeenCalledWith(expect.objectContaining({ recordType: "audit_workbook_submission", auditId: "AUD-TEST" }), expect.objectContaining({ createOnly: true, actor: "Tester" }));
    expect(createHitlItem).toHaveBeenCalledTimes(3);
    expect(createHitlItem.mock.calls.some(call => call[0].sourceType === "audit_workbook_finding" && call[0].title.includes("F-TEST-1"))).toBe(true);
    expect(createHitlItem.mock.calls.some(call => call[0].sourceType === "audit_workbook_evidence" && call[0].title.includes("EV-1"))).toBe(true);
  });

  it("rejects a workbook whose cover belongs to a different audit", async () => {
    const template = await buildAuditWorkbook({ auditId: "AUD-TEST", stageScope: "1", principal: testPrincipal });
    await expect(ingestAuditWorkbook({ auditId: "AUD-OTHER", filename: "filled.xlsx", base64: template.buffer.toString("base64"), actor: "Tester" }))
      .rejects.toThrow(/belongs to AUD-TEST/);
  });
});
