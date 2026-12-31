import { describe, expect, it } from "vitest";
import {
  resolveMigrationDatabaseUrl,
  resolvePostgresSslOption,
} from "../index";

describe("Production pooler and SSL safety", () => {
  it("requires SSL for non-loopback production URLs and keeps local Docker SSL-free", () => {
    expect(
      resolvePostgresSslOption("postgres://u:p@localhost:54458/hisab_qa", {
        NODE_ENV: "production",
      }),
    ).toBe(false);
    expect(
      resolvePostgresSslOption(
        "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
        { NODE_ENV: "production" },
      ),
    ).toBe("require");
  });

  it("refuses port 6543 / pgbouncer=true for migrations and prefers DATABASE_URL_DIRECT", () => {
    expect(() =>
      resolveMigrationDatabaseUrl({
        DATABASE_URL:
          "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
      }),
    ).toThrow("DATABASE_URL_DIRECT");

    expect(
      resolveMigrationDatabaseUrl({
        DATABASE_URL:
          "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
        DATABASE_URL_DIRECT:
          "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require",
      }),
    ).toBe(
      "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require",
    );
  });
});
