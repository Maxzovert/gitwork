import { describe, expect, it } from "vitest";

import { safeReturnTo } from "./safe-return-to";

describe("safeReturnTo", () => {
  it("allows same-origin relative paths", () => {
    expect(safeReturnTo("/dashboard")).toBe("/dashboard");
    expect(safeReturnTo("/invite/abc?x=1")).toBe("/invite/abc?x=1");
  });

  it("rejects protocol-relative and absolute URLs", () => {
    expect(safeReturnTo("//evil.com")).toBe("/sync-user");
    expect(safeReturnTo("https://evil.com")).toBe("/sync-user");
    expect(safeReturnTo("http://evil.com/path")).toBe("/sync-user");
  });

  it("rejects backslash open-redirect tricks", () => {
    expect(safeReturnTo("/\\evil.com")).toBe("/sync-user");
    expect(safeReturnTo("/\\\\evil.com")).toBe("/sync-user");
    expect(safeReturnTo("/%5Cevil.com")).toBe("/sync-user");
  });

  it("rejects auth loops", () => {
    expect(safeReturnTo("/sign-in")).toBe("/sync-user");
    expect(safeReturnTo("/sign-up/extra")).toBe("/sync-user");
    expect(safeReturnTo("/auth/login")).toBe("/sync-user");
    expect(safeReturnTo("/api/auth/github")).toBe("/sync-user");
  });

  it("uses fallback for empty input", () => {
    expect(safeReturnTo(undefined)).toBe("/sync-user");
    expect(safeReturnTo(null, "/projects")).toBe("/projects");
  });
});
