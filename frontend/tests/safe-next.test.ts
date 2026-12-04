import { describe, expect, it } from "vitest";
import { safeNext } from "@/frontend/lib/constants";

describe("safeNext: the ?next= target after sign-in", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/wallet")).toBe("/wallet");
    expect(safeNext("/orders/12?tab=items#top")).toBe("/orders/12?tab=items#top");
  });

  it("refuses anything that could leave the site", () => {
    for (const bad of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "\\\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r//evil.com",
      "javascript:alert(1)",
      "evil.com",
    ]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("refuses empty values, the sign-in page itself and the API", () => {
    expect(safeNext(null)).toBeNull();
    expect(safeNext("")).toBeNull();
    expect(safeNext("/login")).toBeNull();
    expect(safeNext("/login?next=/x")).toBeNull();
    expect(safeNext("/api/v1/me")).toBeNull();
  });
});
