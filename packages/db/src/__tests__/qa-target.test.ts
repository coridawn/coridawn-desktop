import { afterEach, describe, expect, it } from "vitest";
import { createSql, validateDbTarget } from "../index";
import { databaseUrl } from "../../../../scripts/env.mjs";

const originalQaMode = process.env.QA_MODE;
const originalDatabaseUrl = process.env.DATABASE_URL;

afterEach(() => {
  if (originalQaMode === undefined) delete process.env.QA_MODE;
  else process.env.QA_MODE = originalQaMode;
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
});

describe("QA database target guard", () => {
  it("allows only the checkout's isolated QA database in QA mode", () => {
    process.env.QA_MODE = "1";
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54340/hisab_qa"),
    ).not.toThrow();
  });

  it("rejects any other database name in QA mode", () => {
    process.env.QA_MODE = "1";
    expect(() =>
      validateDbTarget(
        "postgres://qa@127.0.0.1:54340/indisoftpro_test",
      ),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
  });

  it("rejects remote hosts and non-QA ports in QA mode", () => {
    process.env.QA_MODE = "1";
    expect(() =>
      validateDbTarget(
        "postgres://qa@db.example.com:54340/hisab_qa",
      ),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
    expect(() =>
      createSql("postgres://qa@127.0.0.1:54330/hisab_qa"),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
  });

  it("retains the existing allowlisted local target outside QA mode", () => {
    delete process.env.QA_MODE;
    expect(() =>
      validateDbTarget(
        "postgres://qa@127.0.0.1:54330/indisoftpro_test",
      ),
    ).not.toThrow();
  });

  it("applies the same QA database guard to script targets", () => {
    process.env.QA_MODE = "1";
    process.env.DATABASE_URL =
      "postgres://qa@127.0.0.1:54330/indisoftpro_test";
    expect(() => databaseUrl()).toThrow("QA_MODE=1 requires DATABASE_URL");
  });
});
