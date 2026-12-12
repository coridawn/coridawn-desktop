export type DictationState = "idle" | "connecting" | "listening";

export interface DictationSession {
  prefix: string;
  suffix: string;
  interim: string;
}

export function createDictationSession(
  text: string,
  cursor: number,
): DictationSession {
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  return {
    prefix: text.slice(0, safeCursor),
    suffix: text.slice(safeCursor),
    interim: "",
  };
}

export function mergeDictationInterim(
  session: DictationSession,
  interim: string,
): DictationSession {
  const cleaned = interim.trim();
  return { ...session, interim: cleaned };
}

function needsLeadingSeparator(left: string, right: string): boolean {
  return Boolean(left && right && !/\s$/.test(left) && !/^\s/.test(right));
}

export function readDictationText(session: DictationSession): string {
  const separatorBefore = needsLeadingSeparator(session.prefix, session.interim) ? " " : "";
  const separatorAfter = needsLeadingSeparator(session.interim, session.suffix) ? " " : "";
  return `${session.prefix}${separatorBefore}${session.interim}${separatorAfter}${session.suffix}`;
}

export function commitDictationText(
  session: DictationSession,
  finalText: string,
): string {
  const cleaned = finalText.trim();
  if (!cleaned) return `${session.prefix}${session.suffix}`;
  const separatorBefore = needsLeadingSeparator(session.prefix, cleaned) ? " " : "";
  const separatorAfter = needsLeadingSeparator(cleaned, session.suffix) ? " " : "";
  return `${session.prefix}${separatorBefore}${cleaned}${separatorAfter}${session.suffix}`;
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
