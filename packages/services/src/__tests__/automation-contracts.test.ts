import { afterEach, describe, expect, it, vi } from "vitest";
import {
  consoleEmailSink,
  resendEmailSink,
  type EmailMessage,
} from "../automation/contracts";

const message: EmailMessage = {
  to: "qa@example.test",
  subject: "QA reminder",
  text: "This reminder is a test.",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("reminder email transports", () => {
  it("sends the Resend request through the supplied local stub", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-api-key");
    vi.stubEnv("REMINDER_FROM_EMAIL", "qa-sender@example.test");
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return Response.json({ id: "stub-message-id" });
    };

    const result = await resendEmailSink(fetcher).sendEmail(message);

    expect(result).toEqual({ transport: "resend", id: "stub-message-id" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe(
      "Bearer test-api-key",
    );
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      from: "qa-sender@example.test",
      to: ["qa@example.test"],
      subject: "QA reminder",
      text: "This reminder is a test.",
    });
  });

  it("surfaces provider failures and falls back without a configured key", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-api-key");
    vi.stubEnv("REMINDER_FROM_EMAIL", "qa-sender@example.test");
    const fetcher: typeof fetch = async () =>
      new Response("rejected", { status: 503 });

    await expect(resendEmailSink(fetcher).sendEmail(message)).rejects.toThrow(
      "The mail provider refused the message (503).",
    );

    vi.stubEnv("RESEND_API_KEY", "");
    expect(await resendEmailSink(fetcher).sendEmail(message)).toMatchObject({
      transport: "console",
    });
    expect(consoleEmailSink).toBeDefined();
  });
});
