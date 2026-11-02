import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "./urls";

describe("isAllowedOrigin", () => {
  it("accepts only the exact expected origin", () => {
    expect(
      isAllowedOrigin("http://localhost:3301", "http://localhost:3301"),
    ).toBe(true);
    expect(
      isAllowedOrigin("https://evil.example", "http://localhost:3301"),
    ).toBe(false);
    expect(isAllowedOrigin(null, "http://localhost:3301")).toBe(false);
  });
});
