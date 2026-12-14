import { describe, expect, it, vi } from "vitest";
import { executeJobsTick, verifyCronSecret } from "../tick";

describe("Internal jobs cron tick security & overlap guard", () => {
  it("returns 503-equivalent state when CRON_SECRET is unconfigured", () => {
    const res = verifyCronSecret(
      new Headers({ authorization: "Bearer anything" }),
      {},
    );
    expect(res).toEqual({ configured: false, authorized: false });
  });

  it("rejects missing, wrong-length, or invalid secrets", () => {
    const env = { CRON_SECRET: "super-long-cron-secret-value-123456" };
    expect(verifyCronSecret(new Headers(), env)).toEqual({
      configured: true,
      authorized: false,
    });
    expect(
      verifyCronSecret(new Headers({ authorization: "Bearer short" }), env),
    ).toEqual({ configured: true, authorized: false });
    expect(
      verifyCronSecret(
        new Headers({ "x-cron-secret": "wrong-long-cron-secret-value-123456" }),
        env,
      ),
    ).toEqual({ configured: true, authorized: false });
  });

  it("accepts matching Bearer or x-cron-secret header", () => {
    const env = { CRON_SECRET: "super-long-cron-secret-value-123456" };
    expect(
      verifyCronSecret(
        new Headers({ authorization: `Bearer ${env.CRON_SECRET}` }),
        env,
      ),
    ).toEqual({ configured: true, authorized: true });
    expect(
      verifyCronSecret(new Headers({ "x-cron-secret": env.CRON_SECRET }), env),
    ).toEqual({ configured: true, authorized: true });
  });

  it("skips runDueJobs when advisory lock is already held and always releases lock on error", async () => {
    const runDueJobs = vi.fn().mockResolvedValue({ ran: 2, failed: 0 });
    const release = vi.fn().mockResolvedValue(undefined);

    const skipped = await executeJobsTick({
      tryAcquireLock: async () => ({ acquired: false, release }),
      runDueJobs,
    });
    expect(skipped).toEqual({
      ok: true,
      locked: false,
      skipped: "already_running",
      ran: 0,
      failed: 0,
    });
    expect(runDueJobs).not.toHaveBeenCalled();

    const ran = await executeJobsTick({
      tryAcquireLock: async () => ({ acquired: true, release }),
      runDueJobs,
    });
    expect(ran).toEqual({ ok: true, locked: true, ran: 2, failed: 0 });
    expect(release).toHaveBeenCalledTimes(1);

    const failingRelease = vi.fn().mockResolvedValue(undefined);
    await expect(
      executeJobsTick({
        tryAcquireLock: async () => ({
          acquired: true,
          release: failingRelease,
        }),
        runDueJobs: async () => {
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow("boom");
    expect(failingRelease).toHaveBeenCalledTimes(1);
  });
});
