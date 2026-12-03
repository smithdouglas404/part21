import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db-pool", () => ({ query: vi.fn() }));

import { query } from "./db-pool";
import { clockWorkerStatus } from "./part21-clock-worker";

const queryMock = vi.mocked(query);

describe("clock-worker status scope", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("requires an audit identifier", async () => {
    await expect(clockWorkerStatus(undefined as any)).rejects.toThrow("auditId is required");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("filters both the notice page and the totals by audit", async () => {
    queryMock
      .mockResolvedValueOnce([[], []] as any)
      .mockResolvedValueOnce([[], []] as any)
      .mockResolvedValueOnce([[{ notices: 0, last_notice_at: null }], []] as any);

    const result = await clockWorkerStatus("AUD-026");

    expect(result.auditId).toBe("AUD-026");
    const calls = queryMock.mock.calls;
    expect(String(calls[1][0])).toContain("WHERE audit_id=?");
    expect(calls[1][1]).toEqual(["AUD-026"]);
    expect(String(calls[2][0])).toContain("WHERE audit_id=?");
    expect(calls[2][1]).toEqual(["AUD-026"]);
  });
});
