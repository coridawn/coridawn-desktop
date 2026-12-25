import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVoiceTurnMachine } from "./use-voice-turn-controller";

describe("createVoiceTurnMachine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces interim & final transcripts and transitions listening -> thinking -> speaking -> listening", async () => {
    const order: string[] = [];
    const onSubmitTranscript = vi.fn(async (text: string) => {
      order.push(`submit:${text}`);
      return "Your top selling item is Brass Diya.";
    });
    const onSpeakReply = vi.fn(async (text: string) => {
      order.push(`speak:${text}`);
    });

    const machine = createVoiceTurnMachine({
      initialState: "listening",
      finalSilenceMs: 850,
      interimSilenceMs: 1350,
      onSubmitTranscript,
      onSpeakReply,
    });

    machine.handleTranscriptUpdate("what is my best", false);
    await vi.advanceTimersByTimeAsync(600);
    expect(onSubmitTranscript).not.toHaveBeenCalled();

    machine.handleTranscriptUpdate("what is my best selling product", true);
    await vi.advanceTimersByTimeAsync(900);

    expect(onSubmitTranscript).toHaveBeenCalledTimes(1);
    expect(onSpeakReply).toHaveBeenCalledTimes(1);
    expect(order).toEqual([
      "submit:what is my best selling product",
      "speak:Your top selling item is Brass Diya.",
    ]);
    expect(machine.getSnapshot().state).toBe("listening");
    machine.dispose();
  });

  it("flushes interim transcript even if isFinal never fires", async () => {
    const onSubmitTranscript = vi.fn(async () => "Done.");
    const onSpeakReply = vi.fn(async () => {});

    const machine = createVoiceTurnMachine({
      initialState: "listening",
      interimSilenceMs: 1350,
      onSubmitTranscript,
      onSpeakReply,
    });

    machine.handleTranscriptUpdate("how much GST is due", false);
    await vi.advanceTimersByTimeAsync(1400);

    expect(onSubmitTranscript).toHaveBeenCalledWith(
      "how much GST is due",
      expect.any(AbortSignal),
    );
    expect(machine.getSnapshot().state).toBe("listening");
    machine.dispose();
  });

  it("supports barge-in when the orb is tapped during speaking", async () => {
    let speakAborted = false;
    const onBargeInCancel = vi.fn();

    const machine = createVoiceTurnMachine({
      initialState: "listening",
      onSubmitTranscript: async () => "Long spoken reply...",
      onSpeakReply: (_text, signal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => {
            speakAborted = true;
            resolve();
          });
        }),
      onBargeInCancel,
    });

    const pending = machine.commitTurn("Tell me about GST");
    await Promise.resolve();
    expect(machine.getSnapshot().state).toBe("speaking");

    machine.handleOrbTap();
    await pending;

    expect(speakAborted).toBe(true);
    expect(onBargeInCancel).toHaveBeenCalledTimes(1);
    expect(machine.getSnapshot().state).toBe("listening");
    machine.dispose();
  });

  it("shows error briefly and recovers cleanly back to listening without deadlocking", async () => {
    const machine = createVoiceTurnMachine({
      initialState: "listening",
      errorRecoveryMs: 2200,
      onSubmitTranscript: async () => {
        throw new Error("Network unavailable");
      },
      onSpeakReply: async () => {},
    });

    await machine.commitTurn("Check sales");
    expect(machine.getSnapshot().state).toBe("error");
    expect(machine.getSnapshot().errorText).toBe("Network unavailable");

    await vi.advanceTimersByTimeAsync(2300);
    expect(machine.getSnapshot().state).toBe("listening");
    expect(machine.getSnapshot().errorText).toBeNull();
    machine.dispose();
  });
});
