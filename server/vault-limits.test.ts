import { describe, expect, it } from "vitest";
import { MAX_EVIDENCE_BYTES, decodeEvidenceBase64 } from "./vault/types";

describe("evidence upload limits", () => {
  it("decodes a normal canonical payload", () => {
    const bytes = Buffer.from("original evidence bytes");
    expect(decodeEvidenceBase64(bytes.toString("base64")).equals(bytes)).toBe(true);
  });

  it("rejects a single file above the 10 MiB limit with HTTP 413", () => {
    const oversized = Buffer.alloc(MAX_EVIDENCE_BYTES + 1, 0x41);
    try {
      decodeEvidenceBase64(oversized.toString("base64"));
      throw new Error("expected the oversized payload to be rejected");
    } catch (error) {
      expect((error as { status?: number }).status).toBe(413);
      expect((error as Error).message).toContain("10 MiB");
    }
  });

  it("rejects malformed base64 before decoding", () => {
    expect(() => decodeEvidenceBase64("not base64!")).toThrow("canonical base64");
  });
});
