import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyQstashSignature } from "../automation/qstash";
import {
  buildGmailComposeUrl,
  buildMailtoUri,
  buildWhatsAppDeepLink,
  getCommunicationChannelStatus,
} from "../communication/byo-mail";
import { createCacheClient } from "../cache";

function signJwt(payloadObj: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

describe("WS-F & WS-G: QStash key rotation, BYO channels, and graceful cache", () => {
  it("verifies QStash HMAC with current or next rotation key and rejects invalid digests", () => {
    const body = JSON.stringify({ run: "scheduled" });
    const digest = createHash("sha256").update(body).digest("base64url");
    const now = Math.floor(Date.now() / 1000);
    const token = signJwt(
      { iss: "Upstash", exp: now + 60, body: digest },
      "next-key-secret",
    );

    expect(
      verifyQstashSignature(token, body, [
        "current-key-secret",
        "next-key-secret",
      ]),
    ).toBe(true);
    expect(verifyQstashSignature(token, body, ["wrong-only"])).toBe(false);
    expect(verifyQstashSignature(token, "tampered", ["next-key-secret"])).toBe(
      false,
    );
  });

  it("builds free BYO Gmail/Mailto and wa.me deep links without secret leaks", () => {
    const mailto = buildMailtoUri({
      to: "owner@example.in",
      subject: "Invoice INV-1",
      body: "Due Rs 1000",
    });
    expect(mailto).toContain("mailto:owner%40example.in");
    expect(mailto).toContain("subject=Invoice%20INV-1");

    const gmail = buildGmailComposeUrl({
      to: "owner@example.in",
      subject: "Invoice INV-1",
      body: "Due Rs 1000",
    });
    expect(gmail).toContain("https://mail.google.com/mail/");

    const wa = buildWhatsAppDeepLink({
      phone: "9876543210",
      message: "Reminder INV-1",
    });
    expect(wa).toBe("https://wa.me/919876543210?text=Reminder%20INV-1");

    const status = getCommunicationChannelStatus({});
    expect(status.waDeepLink.enabled).toBe(true);
    expect(status.byoGmailMailto.enabled).toBe(true);
    expect(status.resendEmail.enabled).toBe(false);
  });

  it("gracefully bypasses Redis when UPSTASH_REDIS_REST_URL is unset and caches when mocked", async () => {
    const disabled = createCacheClient({});
    expect(disabled.enabled).toBe(false);
    const r1 = await disabled.cached("k1", 30, async () => ({ count: 42 }));
    expect(r1).toEqual({ value: { count: 42 }, cacheHit: false });

    const store = new Map<string, string>();
    const mockedFetch = (async (_url: unknown, init?: RequestInit) => {
      const args = JSON.parse(String(init?.body ?? "[]")) as unknown[];
      if (args[0] === "SET") {
        store.set(String(args[1]), String(args[2]));
        return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
      }
      if (args[0] === "GET") {
        return new Response(
          JSON.stringify({ result: store.get(String(args[1])) ?? null }),
          {
            status: 200,
          },
        );
      }
      return new Response(JSON.stringify({ result: 0 }), { status: 200 });
    }) as typeof fetch;

    const enabled = createCacheClient(
      {
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "tok",
      },
      mockedFetch,
    );
    const first = await enabled.cached("tb:1", 60, async () => ({
      total: "100.00",
    }));
    expect(first).toEqual({ value: { total: "100.00" }, cacheHit: false });
    const second = await enabled.cached("tb:1", 60, async () => ({
      total: "999.00",
    }));
    expect(second).toEqual({ value: { total: "100.00" }, cacheHit: true });
  });
});
