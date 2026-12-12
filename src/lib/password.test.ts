import { hash } from "bcryptjs";
import { afterEach, describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "./password";

const ORIGINAL = process.env.PASSWORD_PEPPER;

describe("password pepper and salt", () => {
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.PASSWORD_PEPPER;
    else process.env.PASSWORD_PEPPER = ORIGINAL;
  });

  it("verifies a peppered hash and rejects the wrong password", async () => {
    process.env.PASSWORD_PEPPER = "a".repeat(32);
    const stored = await hashPassword("correct-horse");
    expect(stored.startsWith("$2")).toBe(true);
    expect(await verifyPassword("correct-horse", stored)).toBe(true);
    expect(await verifyPassword("wrong-horse", stored)).toBe(false);
  });

  it("still accepts a legacy bcrypt hash that was stored without the pepper", async () => {
    process.env.PASSWORD_PEPPER = "c".repeat(32);
    const legacy = await hash("demo-password", 12);
    expect(await verifyPassword("demo-password", legacy)).toBe(true);
    expect(await verifyPassword("other-password", legacy)).toBe(false);
  });

  it("produces a different hash for the same password (bcrypt salt)", async () => {
    process.env.PASSWORD_PEPPER = "b".repeat(32);
    const first = await hashPassword("same-password");
    const second = await hashPassword("same-password");
    expect(first).not.toBe(second);
    expect(await verifyPassword("same-password", first)).toBe(true);
    expect(await verifyPassword("same-password", second)).toBe(true);
  });
});
