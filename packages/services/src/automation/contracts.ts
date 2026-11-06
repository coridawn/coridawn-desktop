/** Time and delivery are contracts so tests can freeze the clock and capture mail. */
export interface Clock {
  now(): Date;
  today(): string;
}

export const systemClock: Clock = {
  now: () => new Date(),
  today: () => new Date().toISOString().slice(0, 10),
};

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailResult {
  transport: "resend" | "console";
  id: string | null;
}

export interface NotificationSink {
  sendEmail(message: EmailMessage): Promise<EmailResult>;
}

/** Dev fallback: records the message instead of sending it. */
export const consoleEmailSink: NotificationSink = {
  async sendEmail(message) {
    if (process.env.NODE_ENV === "production" && !process.env.RESEND_API_KEY) {
      throw new Error(
        "Email is not configured. Set the mail provider key first.",
      );
    }
    return { transport: "console", id: `${message.to}:${Date.now()}` };
  },
};

/** Resend over plain fetch; no SDK, and the key is read by name only. */
export function resendEmailSink(
  fetcher: typeof fetch = fetch,
): NotificationSink {
  return {
    async sendEmail(message) {
      const key = process.env.RESEND_API_KEY;
      if (!key) return consoleEmailSink.sendEmail(message);
      const from = process.env.REMINDER_FROM_EMAIL;
      if (!from) {
        throw new Error("Set REMINDER_FROM_EMAIL before sending reminders.");
      }
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });
      if (!response.ok) {
        throw new Error(
          `The mail provider refused the message (${response.status}).`,
        );
      }
      const body = (await response.json()) as { id?: string };
      return { transport: "resend", id: body.id ?? null };
    },
  };
}

/** Default sink for the app: real provider when configured, console otherwise. */
export function defaultEmailSink(): NotificationSink {
  return process.env.RESEND_API_KEY ? resendEmailSink() : consoleEmailSink;
}
