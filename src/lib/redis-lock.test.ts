import { describe, expect, it } from "vitest";

import { withRedisLock } from "./redis-lock";

describe("withRedisLock", () => {
  it("runs the function when Redis is not configured", async () => {
    const result = await withRedisLock({
      key: "lock:test",
      ttlSeconds: 5,
      fn: async () => 42,
    });
    expect(result).toBe(42);
  });
});
