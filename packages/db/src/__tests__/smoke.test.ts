import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDbReachable, createSql, validateDbTarget } from "../index";

// Requires the docker compose Postgres (pnpm db:test:up). Throws if CORIDAWN_REQUIRE_DB=1 and unreachable.
const url = process.env.DATABASE_URL;
const dbReachable = await assertTestDbReachable(url);

describe.runIf(dbReachable)("db smoke", () => {
  let sql: ReturnType<typeof createSql>;

  beforeAll(() => {
    validateDbTarget(url);
    sql = createSql(url);
  });

  afterAll(async () => {
    await sql.end();
  });

  it("connects and round-trips numeric(18,2) as a string", async () => {
    const row = (await sql`select '1234567.89'::numeric(18,2) as amount`) as {
      amount: string;
    }[];
    expect(row[0]?.amount).toBe("1234567.89");
    expect(typeof row[0]?.amount).toBe("string");
  });

  it("rejects unapproved database targets", () => {
    expect(() =>
      validateDbTarget("postgres://user:pass@prod.example.com:5432/db"),
    ).toThrow(
      process.env.QA_MODE === "1"
        ? "QA_MODE=1 requires DATABASE_URL"
        : "DATABASE_URL must point to Docker or an allowlisted dev project",
    );
  });
});
