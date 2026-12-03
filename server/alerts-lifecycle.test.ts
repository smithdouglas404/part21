import { describe, expect, it } from "vitest";
import {
  acknowledgeAlertState,
  AlertStateError,
  deriveAlerts,
  reconcileAlerts,
  resolveAlertState,
  type AuditAlert,
} from "./alerts";

const now = "2026-12-03T04:00:00.000Z";

function alert(overrides: Partial<AuditAlert> = {}): AuditAlert {
  return {
    id: "WARN-TEST-1",
    auditId: "AUD-026",
    code: "finding-open-major",
    severity: "high",
    title: "F-042 remains open",
    narrative: "Paragraph one.\n\nParagraph two.\n\nParagraph three.",
    status: "open",
    findingId: "F-042",
    sourceIds: ["AUD-026", "F-042"],
    raisedAt: "2026-11-20T12:00:00.000Z",
    firstRaisedAt: "2026-11-20T12:00:00.000Z",
    lastObservedAt: "2026-11-20T12:00:00.000Z",
    conditionState: "present",
    history: [{ at: "2026-11-20T12:00:00.000Z", action: "raised", from: null, to: "open", actor: "alert-engine" }],
    ...overrides,
  };
}

describe("alert lifecycle reconciliation", () => {
  it("inserts a new derived alert as open with a raised history entry", () => {
    const derived = deriveAlerts({
      auditId: "AUD-026",
      now,
      findings: [{ id: "F-042", title: "Receiving inspection cannot resolve heat-lot chain", severity: "Major", status: "In remediation", owner: "M. Lee" }],
      evidence: [],
    });
    const result = reconcileAlerts([], derived, now);
    expect(result.inserted).toBe(1);
    expect(result.alerts[0]).toMatchObject({ status: "open", conditionState: "present", code: "finding-open-major" });
    expect(result.alerts[0].history?.[0]).toMatchObject({ action: "raised", to: "open" });
  });

  it("reconstructs a labelled raised entry for a legacy alert with no history", () => {
    const legacy = alert({ history: [] });
    const derived = alert();
    const result = reconcileAlerts([legacy], [derived], now);
    expect(result.refreshed).toBe(1);
    expect(result.alerts[0].history).toHaveLength(1);
    expect(result.alerts[0].history?.[0]).toMatchObject({
      action: "raised",
      from: null,
      to: "open",
      actor: "alert-engine",
      at: "2026-11-20T12:00:00.000Z",
    });
    expect(result.alerts[0].history?.[0].note).toMatch(/reconstructed/i);
  });

  it("does not overwrite an acknowledgement while the condition remains present", () => {
    const existing = alert({
      status: "acknowledged",
      acknowledgedBy: "Doug Smith",
      acknowledgedAt: "2026-11-21T12:00:00.000Z",
      rationale: "Reviewed with the audit lead; corrective action is still in progress.",
    });
    const derived = alert({ narrative: "Updated narrative one.\n\nUpdated narrative two.\n\nUpdated narrative three." });
    const result = reconcileAlerts([existing], [derived], now);
    expect(result.refreshed).toBe(1);
    expect(result.alerts[0].status).toBe("acknowledged");
    expect(result.alerts[0].acknowledgedBy).toBe("Doug Smith");
    expect(result.alerts[0].narrative).toContain("Updated narrative");
  });

  it("clears a stale open alert when the latest derivation no longer contains the condition", () => {
    const result = reconcileAlerts([alert()], [], now);
    expect(result.cleared).toBe(1);
    expect(result.alerts[0]).toMatchObject({ status: "cleared", conditionState: "absent", clearedBy: "alert-engine" });
    expect(result.alerts[0].clearReason).toMatch(/no longer contains this condition/i);
    expect(result.alerts[0].history?.at(-1)).toMatchObject({ action: "cleared", from: "open", to: "cleared" });
  });

  it("reopens a cleared alert when the condition recurs and preserves the prior history", () => {
    const cleared = alert({
      status: "cleared",
      conditionState: "absent",
      clearedAt: "2026-12-01T12:00:00.000Z",
      clearedBy: "alert-engine",
      clearReason: "Condition absent.",
      history: [
        { at: "2026-11-20T12:00:00.000Z", action: "raised", from: null, to: "open", actor: "alert-engine" },
        { at: "2026-12-01T12:00:00.000Z", action: "cleared", from: "open", to: "cleared", actor: "alert-engine" },
      ],
    });
    const result = reconcileAlerts([cleared], [alert()], now);
    expect(result.reopened).toBe(1);
    expect(result.alerts[0]).toMatchObject({ status: "open", reopenCount: 1, reopenedAt: now, conditionState: "present" });
    expect(result.alerts[0].history?.map(entry => entry.action)).toEqual(["raised", "cleared", "reopened"]);
    expect(result.alerts[0].clearedAt).toBeUndefined();
  });

  it("reopens a resolved alert when the same condition recurs", () => {
    const resolved = alert({
      status: "resolved",
      conditionState: "absent",
      resolvedAt: "2026-12-01T12:00:00.000Z",
      resolvedBy: "Morgan Chen",
      resolutionRationale: "Corrective action verified.",
      resolutionEvidenceIds: ["EV-901"],
      reopenCount: 1,
      history: [
        { at: "2026-11-20T12:00:00.000Z", action: "raised", from: null, to: "open", actor: "alert-engine" },
        { at: "2026-12-01T12:00:00.000Z", action: "resolved", from: "cleared", to: "resolved", actor: "Morgan Chen", evidenceIds: ["EV-901"] },
      ],
    });
    const result = reconcileAlerts([resolved], [alert()], now);
    expect(result.reopened).toBe(1);
    expect(result.alerts[0]).toMatchObject({ status: "open", reopenCount: 2 });
    expect(result.alerts[0].resolutionRationale).toBeUndefined();
    expect(result.alerts[0].history?.at(-1)).toMatchObject({ action: "reopened", from: "resolved", to: "open" });
  });

  it("preserves explicitly excluded alert codes during an audit-level re-evaluation", () => {
    const precedent = alert({ id: "WARN-PRECEDENT", code: "precedent-coverage-gap", severity: "low" });
    const result = reconcileAlerts([precedent], [], now, { preserveCodes: ["precedent-coverage-gap"] });
    expect(result.alerts[0].status).toBe("open");
    expect(result.cleared).toBe(0);
  });
});

describe("alert human transitions", () => {
  it("requires a rationale before acknowledgement", () => {
    expect(() => acknowledgeAlertState(alert(), { actor: "Doug Smith", rationale: " ", at: now })).toThrow(/rationale/i);
  });

  it("records an acknowledgement without changing the condition state", () => {
    const updated = acknowledgeAlertState(alert(), { actor: "Doug Smith", rationale: "Reviewed; action remains in progress.", at: now });
    expect(updated).toMatchObject({ status: "acknowledged", acknowledgedBy: "Doug Smith", conditionState: "present" });
    expect(updated.history?.at(-1)).toMatchObject({ action: "acknowledged", from: "open", to: "acknowledged" });
  });

  it("refuses to resolve an active condition", () => {
    try {
      resolveAlertState(alert(), { actor: "Morgan Chen", rationale: "Done.", evidenceIds: ["EV-901"], at: now });
      throw new Error("Expected the active-condition guard to reject resolution.");
    } catch (error) {
      expect(error).toBeInstanceOf(AlertStateError);
      expect((error as AlertStateError).status).toBe(409);
      expect((error as Error).message).toMatch(/condition is still present/i);
    }
    expect(() => resolveAlertState(alert({ status: "acknowledged" }), { actor: "Morgan Chen", rationale: "Done.", evidenceIds: ["EV-901"], at: now }))
      .toThrow(/condition is still present/i);
  });

  it("requires retained evidence before resolution", () => {
    const cleared = alert({ status: "cleared", conditionState: "absent" });
    expect(() => resolveAlertState(cleared, { actor: "Morgan Chen", rationale: "Verified.", evidenceIds: [], at: now }))
      .toThrow(/evidence/i);
  });

  it("resolves a cleared alert with rationale and evidence", () => {
    const cleared = alert({ status: "cleared", conditionState: "absent" });
    const updated = resolveAlertState(cleared, { actor: "Morgan Chen", rationale: "Corrective action verified against the receiving record.", evidenceIds: ["EV-901", "EV-901"], at: now });
    expect(updated).toMatchObject({ status: "resolved", resolvedBy: "Morgan Chen", resolutionEvidenceIds: ["EV-901"] });
    expect(updated.history?.at(-1)).toMatchObject({ action: "resolved", from: "cleared", to: "resolved" });
  });

  it("is idempotent for the same resolution decision and rejects a conflicting one", () => {
    const cleared = alert({ status: "cleared", conditionState: "absent" });
    const resolved = resolveAlertState(cleared, { actor: "Morgan Chen", rationale: "Verified.", evidenceIds: ["EV-901"], at: now });
    expect(resolveAlertState(resolved, { actor: "Morgan Chen", rationale: "Verified.", evidenceIds: ["EV-901"], at: now })).toEqual(resolved);
    expect(() => resolveAlertState(resolved, { actor: "Morgan Chen", rationale: "Different.", evidenceIds: ["EV-902"], at: now }))
      .toThrow(/already resolved/i);
  });
});
