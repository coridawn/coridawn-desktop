import {
  normalizeDictationOutput,
  transliterateDevanagariToHinglish,
  type VoiceScriptPreference,
} from "@coridawn/ai";

export {
  normalizeDictationOutput,
  transliterateDevanagariToHinglish,
  type VoiceScriptPreference,
};

export const ROLLING_WAVEFORM_BAR_COUNT = 56;

export type DictationState = "idle" | "connecting" | "listening";

export interface DictationSession {
  prefix: string;
  suffix: string;
  committedSegments: string[];
  activeInterim: string;
}

export function createEmptyWaveform(
  count = ROLLING_WAVEFORM_BAR_COUNT,
): number[] {
  return Array.from({ length: count }, () => 0);
}

/**
 * Appends a normalized RMS speech sample (0..1) into a fixed-length
 * rolling time-history waveform buffer for organic left-scrolling bars.
 */
export function pushWaveformSample(
  history: number[],
  level: number,
  count = ROLLING_WAVEFORM_BAR_COUNT,
): number[] {
  const clamped = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const base =
    history.length === count
      ? history
      : [
          ...Array(Math.max(0, count - history.length)).fill(0),
          ...history,
        ].slice(-count);
  return [...base.slice(1), clamped];
}

export function createDictationSession(
  text: string,
  cursor: number,
): DictationSession {
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  return {
    prefix: text.slice(0, safeCursor),
    suffix: text.slice(safeCursor),
    committedSegments: [],
    activeInterim: "",
  };
}

export function normalizeTranscriptWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function appendCommittedSegment(
  session: DictationSession,
  segment: string,
): DictationSession {
  const candidate = normalizeTranscriptWhitespace(segment);
  if (!candidate) return session;

  const previous = session.committedSegments.at(-1) ?? "";
  const previousText = readCommittedText(session);
  if (
    previousText &&
    normalizeTranscriptWhitespace(previousText).includes(candidate)
  ) {
    return { ...session, activeInterim: "" };
  }

  if (previous && candidate.startsWith(previous)) {
    const nextSegments = [...session.committedSegments];
    nextSegments[nextSegments.length - 1] = candidate;
    return { ...session, committedSegments: nextSegments, activeInterim: "" };
  }
  if (previous && previous.endsWith(candidate)) {
    return { ...session, activeInterim: "" };
  }

  const maxOverlap = Math.min(previous.length, candidate.length);
  for (let size = maxOverlap; size > 0; size--) {
    if (
      previous.slice(-size).toLowerCase() ===
      candidate.slice(0, size).toLowerCase()
    ) {
      const nextSegments = [...session.committedSegments];
      nextSegments[nextSegments.length - 1] =
        `${previous}${candidate.slice(size)}`;
      return { ...session, committedSegments: nextSegments, activeInterim: "" };
    }
  }

  return {
    ...session,
    committedSegments: [...session.committedSegments, candidate],
    activeInterim: "",
  };
}

export function mergeDictationInterim(
  session: DictationSession,
  interim: string,
  scriptPreference: VoiceScriptPreference = "hinglish",
): DictationSession {
  const cleaned =
    scriptPreference === "devanagari"
      ? normalizeTranscriptWhitespace(interim)
      : normalizeTranscriptWhitespace(
          transliterateDevanagariToHinglish(interim),
        );
  return {
    ...session,
    activeInterim: cleaned,
  };
}

export function readCommittedText(session: DictationSession): string {
  return normalizeTranscriptWhitespace(session.committedSegments.join(" "));
}

function needsLeadingSeparator(left: string, right: string): boolean {
  return Boolean(left && right && !/\s$/.test(left) && !/^\s/.test(right));
}

export function readDictationText(session: DictationSession): string {
  const dictated = normalizeTranscriptWhitespace(
    `${readCommittedText(session)} ${session.activeInterim}`,
  );
  const separatorBefore = needsLeadingSeparator(session.prefix, dictated)
    ? " "
    : "";
  const separatorAfter = needsLeadingSeparator(dictated, session.suffix)
    ? " "
    : "";
  return `${session.prefix}${separatorBefore}${dictated}${separatorAfter}${session.suffix}`;
}

export function commitDictationText(
  session: DictationSession,
  finalText: string,
  scriptPreference: VoiceScriptPreference = "hinglish",
): string {
  const reconciled = appendCommittedSegment(session, finalText);
  const rawMerged = `${readCommittedText(reconciled)} ${reconciled.activeInterim}`;
  const midSentence =
    Boolean(session.prefix.trim()) && !/[.?!]\s*$/.test(session.prefix);
  const structured = normalizeDictationOutput(rawMerged, scriptPreference, {
    capitalizeFirst: !midSentence,
  });
  if (!structured) return `${session.prefix}${session.suffix}`;
  const separatorBefore = needsLeadingSeparator(session.prefix, structured)
    ? " "
    : "";
  const separatorAfter = needsLeadingSeparator(structured, session.suffix)
    ? " "
    : "";
  return `${session.prefix}${separatorBefore}${structured}${separatorAfter}${session.suffix}`;
}

export function resolveDictationTimeout(
  session: DictationSession,
  speechDetected: boolean,
): "commit" | "cancel" {
  const hasText = Boolean(
    readCommittedText(session) ||
    normalizeTranscriptWhitespace(session.activeInterim),
  );
  return speechDetected && hasText ? "commit" : "cancel";
}

export function discardDictationText(session: DictationSession): string {
  return `${session.prefix}${session.suffix}`;
}

export function transitionDictationState(
  state: DictationState,
  event: "start" | "connected" | "commit" | "discard" | "cancel" | "error",
): DictationState {
  if (event === "start") return "connecting";
  if (event === "connected") return "listening";
  if (
    event === "commit" ||
    event === "discard" ||
    event === "cancel" ||
    event === "error"
  ) {
    return "idle";
  }
  return state;
}
