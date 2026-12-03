import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const usage = new Map<string, number>();
const cache = new Map<string, any>();

function key(principalId: string, kind: string, windowKey: string) {
  return `${principalId}|${kind}|${windowKey}`;
}

const connection = {
  beginTransaction: vi.fn(async () => undefined),
  commit: vi.fn(async () => undefined),
  rollback: vi.fn(async () => undefined),
  release: vi.fn(),
  query: vi.fn(async (sql: string, params: any[] = []) => {
    if (/INSERT INTO part21_ai_usage/.test(sql)) {
      const [principalId, kind, windowKey] = params;
      const mapKey = key(String(principalId), String(kind), String(windowKey));
      usage.set(mapKey, (usage.get(mapKey) ?? 0) + 1);
      return [{ affectedRows: 1 }];
    }
    if (/SELECT used FROM part21_ai_usage/.test(sql)) {
      const [principalId, kind, windowKey] = params;
      return [
        [
          {
            used:
              usage.get(
                key(String(principalId), String(kind), String(windowKey))
              ) ?? 0,
          },
        ],
      ];
    }
    return [[]];
  }),
};

const database = {
  getConnection: vi.fn(async () => connection),
  query: vi.fn(async (sql: string, params: any[] = []) => {
    if (/CREATE TABLE/.test(sql)) return [[]];
    if (/INSERT INTO part21_ai_answer_cache/.test(sql)) {
      cache.set(String(params[0]), JSON.parse(String(params[4])));
      return [{ affectedRows: 1 }];
    }
    if (/SELECT payload FROM part21_ai_answer_cache/.test(sql)) {
      const payload = cache.get(String(params[0]));
      return [payload ? [{ payload: JSON.stringify(payload) }] : []];
    }
    return [[]];
  }),
};

vi.mock("./domain-store", () => ({ getStoreDatabase: () => database }));

describe("paid AI quota and answer cache", () => {
  beforeEach(() => {
    usage.clear();
    cache.clear();
    vi.stubEnv("PART21_AI_DAILY_LIMIT", "2");
    vi.stubEnv("PART21_AI_MINUTE_LIMIT", "2");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rejects the request that exceeds the persisted daily quota", async () => {
    const { consumeAiQuota } = await import("./ai-usage");
    await expect(consumeAiQuota("principal-1", "test")).resolves.toMatchObject({
      ok: true,
      daily: { limit: 2, used: 1, remaining: 1 },
    });
    await expect(consumeAiQuota("principal-1", "test")).resolves.toMatchObject({
      daily: { used: 2, remaining: 0 },
    });
    await expect(consumeAiQuota("principal-1", "test")).rejects.toMatchObject({
      status: 429,
    });
  });

  it("keeps quotas independent per principal", async () => {
    const { consumeAiQuota } = await import("./ai-usage");
    await consumeAiQuota("principal-1", "test");
    await consumeAiQuota("principal-1", "test");
    await expect(consumeAiQuota("principal-2", "test")).resolves.toMatchObject({
      ok: true,
    });
  });

  it("returns a cached answer only for the same principal, audit, finding and question", async () => {
    const { aiAnswerCacheKey, readAiAnswerCache, writeAiAnswerCache } =
      await import("./ai-usage");
    const key = aiAnswerCacheKey(
      "principal-1",
      "AUD-026",
      "F-042",
      "What changed?"
    );
    await writeAiAnswerCache({
      cacheKey: key,
      principalId: "principal-1",
      auditId: "AUD-026",
      findingId: "F-042",
      payload: { answer: "Grounded answer" },
    });
    await expect(readAiAnswerCache(key)).resolves.toEqual({
      answer: "Grounded answer",
    });
    const other = aiAnswerCacheKey(
      "principal-2",
      "AUD-026",
      "F-042",
      "What changed?"
    );
    await expect(readAiAnswerCache(other)).resolves.toBeNull();
  });

  it("does not reuse a pre-scope version 1 answer key", async () => {
    const { aiAnswerCacheKey } = await import("./ai-usage");
    const input = {
      principalId: "principal-1",
      auditId: "AUD-026",
      findingId: "F-042",
      question: "What changed?",
    };
    const legacy = createHash("sha256")
      .update(JSON.stringify({ cacheVersion: "grounded-packet-v1", ...input }))
      .digest("hex");
    expect(
      aiAnswerCacheKey(
        input.principalId,
        input.auditId,
        input.findingId,
        input.question
      )
    ).not.toBe(legacy);
  });
});
