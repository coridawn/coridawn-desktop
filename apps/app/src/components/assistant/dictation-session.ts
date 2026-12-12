export type DictationState = "idle" | "connecting" | "listening";

export interface DictationSession {
  prefix: string;
  suffix: string;
  committedSegments: string[];
  activeInterim: string;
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

function _mergeBoundary(previous: string, candidate: string): string {
  const left = normalizeTranscriptWhitespace(previous);
  const right = normalizeTranscriptWhitespace(candidate);
  if (!left) return right;
  if (!right) return left;
  if (right === left || left.endsWith(right) || right.startsWith(left)) {
    return right.startsWith(left) ? right : left;
  }

  const maxOverlap = Math.min(left.length, right.length);
  for (let size = maxOverlap; size > 0; size--) {
    if (left.slice(-size).toLowerCase() === right.slice(0, size).toLowerCase()) {
      return `${left}${right.slice(size)}`;
    }
  }
  return `${left} ${right}`.replace(/\s+/g, " ");
}

export function appendCommittedSegment(
  session: DictationSession,
  segment: string,
): DictationSession {
  const candidate = normalizeTranscriptWhitespace(segment);
  if (!candidate) return session;

  const previous = session.committedSegments.at(-1) ?? "";
  const previousText = readCommittedText(session);
  if (previousText && normalizeTranscriptWhitespace(previousText).includes(candidate)) {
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
      previous.slice(-size).toLowerCase() === candidate.slice(0, size).toLowerCase()
    ) {
      const nextSegments = [...session.committedSegments];
      nextSegments[nextSegments.length - 1] = `${previous}${candidate.slice(size)}`;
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
): DictationSession {
  return {
    ...session,
    activeInterim: normalizeTranscriptWhitespace(interim),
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
  const separatorBefore = needsLeadingSeparator(session.prefix, dictated) ? " " : "";
  const separatorAfter = needsLeadingSeparator(dictated, session.suffix) ? " " : "";
  return `${session.prefix}${separatorBefore}${dictated}${separatorAfter}${session.suffix}`;
}

export function commitDictationText(
  session: DictationSession,
  finalText: string,
): string {
  const reconciled = appendCommittedSegment(session, finalText);
  const cleaned = normalizeTranscriptWhitespace(
    `${readCommittedText(reconciled)} ${reconciled.activeInterim}`,
  );
  if (!cleaned) return `${session.prefix}${session.suffix}`;
  const separatorBefore = needsLeadingSeparator(session.prefix, cleaned) ? " " : "";
  const separatorAfter = needsLeadingSeparator(cleaned, session.suffix) ? " " : "";
  return `${session.prefix}${separatorBefore}${cleaned}${separatorAfter}${session.suffix}`;
}

export function resolveDictationTimeout(
  session: DictationSession,
  speechDetected: boolean,
): "commit" | "cancel" {
  const hasText = Boolean(
    readCommittedText(session) || normalizeTranscriptWhitespace(session.activeInterim),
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
  if (event === "commit" || event === "discard" || event === "cancel" || event === "error") {
    return "idle";
  }
  return state;
}
