import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  commitDictationText,
  createDictationSession,
  discardDictationText,
  mergeDictationInterim,
  readDictationText,
  transitionDictationState,
} from "./dictation-session";

describe("dictation state transitions", () => {
  it("moves idle to connecting to listening and back on commit or discard", () => {
    expect(transitionDictationState("idle", "start")).toBe("connecting");
    expect(transitionDictationState("connecting", "connected")).toBe("listening");
    expect(transitionDictationState("listening", "commit")).toBe("idle");
    expect(transitionDictationState("listening", "discard")).toBe("idle");
  });

  it("returns idle after permission denial or cancellation", () => {
    expect(transitionDictationState("connecting", "error")).toBe("idle");
    expect(transitionDictationState("listening", "cancel")).toBe("idle");
  });
});

describe("dictation transcript merging", () => {
  it("preserves text before and after the cursor while interim text changes", () => {
    const session = createDictationSession("Before after", 7);
    const first = mergeDictationInterim(session, "create a");
    const refined = mergeDictationInterim(first, "create a bill");

    expect(readDictationText(refined)).toBe(
      "Before create a bill after",
    );
  });

  it("promotes finalized text without duplicating the interim hypothesis", () => {
    const session = mergeDictationInterim(
      createDictationSession("Please ", 7),
      "create a bil",
    );

    expect(commitDictationText(session, "create a bill")).toBe(
      "Please create a bill",
    );
  });

  it("discards only dictation text and restores the original typed text", () => {
    const session = mergeDictationInterim(
      createDictationSession("Before  after", 7),
      "spoken words",
    );

    expect(discardDictationText(session)).toBe("Before  after");
  });
});

describe("voice capture cleanup", () => {
  it("contains strict track, rAF, recognition, and AudioContext cleanup", () => {
    const source = readFileSync(
      new URL("./voice-engine.ts", import.meta.url),
      "utf8",
    );

    expect(source).toContain("cancelAnimationFrame(rafId)");
    expect(source).toContain("recognition?.stop()");
    expect(source).toContain("track.stop()");
    expect(source).toContain("audioCtx.close()");
  });
});
