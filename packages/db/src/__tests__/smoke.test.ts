import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, validateDbTarget } from "../index";

// Requires the docker compose Postgres (pnpm db:up). Skipped when DATABASE_URL is unset.
const url = process.env.DATABASE_URL;

describe.skipIf(!url)("db smoke", () => {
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
