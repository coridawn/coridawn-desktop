import { afterEach, describe, expect, it } from "vitest";
import { createSql, validateDbTarget } from "../index";
import { databaseUrl } from "../../../../scripts/env.mjs";
import {
  isQaDatabaseUrl,
  readQaSettings,
} from "../../../../scripts/qa-target.mjs";

const originalQaMode = process.env.QA_MODE;
const originalDatabaseUrl = process.env.DATABASE_URL;
const originalQaPort = process.env.QA_PORT;
const qaSettings = readQaSettings();

afterEach(() => {
  if (originalQaMode === undefined) delete process.env.QA_MODE;
  else process.env.QA_MODE = originalQaMode;
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalQaPort === undefined) delete process.env.QA_PORT;
  else process.env.QA_PORT = originalQaPort;
});

describe("QA database target guard", () => {
  it.skipIf(!qaSettings)(
    "uses the persisted checkout port when building its QA database target",
    () => {
      if (!qaSettings) throw new Error("QA settings disappeared during test.");
      expect(new URL(qaSettings.databaseUrl).port).toBe(qaSettings.port);
      expect(isQaDatabaseUrl(qaSettings.databaseUrl)).toBe(true);
    },
  );

  it("allows only the checkout's isolated QA database in QA mode", () => {
    process.env.QA_MODE = "1";
    process.env.QA_PORT = "54340";
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54340/hisab_qa"),
    ).not.toThrow();
  });

  it("allows the configured worktree-specific QA port in QA mode", () => {
    process.env.QA_MODE = "1";
    process.env.QA_PORT = "54432";
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54432/hisab_qa"),
    ).not.toThrow();
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54340/hisab_qa"),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
  });

  it("rejects any other database name in QA mode", () => {
    process.env.QA_MODE = "1";
    process.env.QA_PORT = "54340";
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54340/indisoftpro_test"),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
  });

  it("rejects remote hosts and non-QA ports in QA mode", () => {
    process.env.QA_MODE = "1";
    process.env.QA_PORT = "54340";
    expect(() =>
      validateDbTarget("postgres://qa@db.example.com:54340/hisab_qa"),
    ).toThrow("QA_MODE=1 requires DATABASE_URL");
    expect(() => createSql("postgres://qa@127.0.0.1:54330/hisab_qa")).toThrow(
      "QA_MODE=1 requires DATABASE_URL",
    );
  });

  it("retains the existing allowlisted local target outside QA mode", () => {
    delete process.env.QA_MODE;
    expect(() =>
      validateDbTarget("postgres://qa@127.0.0.1:54330/indisoftpro_test"),
    ).not.toThrow();
  });

  it("applies the same QA database guard to script targets", () => {
    process.env.QA_MODE = "1";
    process.env.DATABASE_URL = "postgres://qa@127.0.0.1:54330/indisoftpro_test";
    expect(() => databaseUrl()).toThrow("QA_MODE=1 requires DATABASE_URL");
  });
});
