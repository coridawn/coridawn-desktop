import { describe, expect, it } from "vitest";
import { assertBootEnv, validateBootEnv } from "../env";

describe("Boot-time environment validation", () => {
  it("identifies missing required environment variable names without printing values", () => {
    const result = validateBootEnv({});
    expect(result.valid).toBe(false);
    expect(result.missing).toContain("DATABASE_URL");
    expect(result.missing).toContain("APP_URL");
    expect(result.missing).toContain("ACCOUNTS_URL");
    expect(result.missing).toContain("BETTER_AUTH_SECRET");
  });

  it("passes when all core variables are present", () => {
    const result = validateBootEnv({
      DATABASE_URL: "postgres://localhost/hisab_qa",
      APP_URL: "http://localhost:3000",
      ACCOUNTS_URL: "http://localhost:3001",
      BETTER_AUTH_SECRET: "secret-token",
    });
    expect(result.valid).toBe(true);
    expect(result.missing).toHaveLength(0);
  });

  it("requires Google credentials in production outside QA mode", () => {
    const result = validateBootEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://localhost/hisab_qa",
      APP_URL: "https://app.indisoftpro.com",
      ACCOUNTS_URL: "https://accounts.indisoftpro.com",
      BETTER_AUTH_SECRET: "secret-token",
    });
    expect(result.valid).toBe(false);
    expect(result.missing).toEqual([
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ]);
  });

  it("throws an error naming only variable names on assertBootEnv", () => {
    expect(() =>
      assertBootEnv({
        DATABASE_URL: "postgres://secret-credentials@localhost/hisab_qa",
      }),
    ).toThrowError(
      /missing required variable name\(s\): APP_URL, ACCOUNTS_URL, BETTER_AUTH_SECRET/,
    );
  });
});
