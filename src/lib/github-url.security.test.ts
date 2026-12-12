import { describe, expect, it } from "vitest";

import { repoUrlsMatch } from "./github-url";

describe("repoUrlsMatch (webhook project binding)", () => {
  it("matches equivalent github URLs", () => {
    expect(
      repoUrlsMatch(
        "https://github.com/acme/app",
        "https://github.com/acme/app.git",
      ),
    ).toBe(true);
  });

  it("does not match substring lookalikes", () => {
    expect(
      repoUrlsMatch(
        "https://github.com/acme/app-internal",
        "https://github.com/acme/app",
      ),
    ).toBe(false);
    expect(
      repoUrlsMatch(
        "https://github.com/acme/app",
        "https://github.com/acme/app-internal",
      ),
    ).toBe(false);
  });
});
