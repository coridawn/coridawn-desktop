"use client";

import * as React from "react";

export type VoiceCallState =
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "ending"
  | "subscription_required"
  | "error";

export interface TurnCaption {
  speaker: "You" | "Scout";
  text: string;
}

export interface TurnControllerOptions {
  initialState?: VoiceCallState;
  finalSilenceMs?: number;
  interimSilenceMs?: number;
  turnTimeoutMs?: number;
  errorRecoveryMs?: number;
  onSubmitTranscript: (text: string, signal: AbortSignal) => Promise<string>;
  onSpeakReply: (text: string, signal: AbortSignal) => Promise<void>;
  onBargeInCancel?: () => void;
}

export interface VoiceTurnControllerSnapshot {
  state: VoiceCallState;
  caption: TurnCaption | null;
  errorText: string | null;
}

/**
 * Framework-free, single-source-of-truth turn state machine for Scout Voice Call.
 * Used directly by `useVoiceTurnController` and unit-tested in pure Node Vitest.
 */
export function createVoiceTurnMachine(
  options: TurnControllerOptions,
  onChange?: (snap: VoiceTurnControllerSnapshot) => void,
) {
  const finalSilenceMs = options.finalSilenceMs ?? 850;
  const interimSilenceMs = options.interimSilenceMs ?? 1350;
  const turnTimeoutMs = options.turnTimeoutMs ?? 25_000;
  const errorRecoveryMs = options.errorRecoveryMs ?? 2_200;

  let state: VoiceCallState = options.initialState ?? "connecting";
  let caption: TurnCaption | null = null;
  let errorText: string | null = null;
  let transcript = "";
  let inFlight = false;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let errorRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
  let turnAbort: AbortController | null = null;

  let onSubmit = options.onSubmitTranscript;
  let onSpeak = options.onSpeakReply;
  let onBargeInCancel = options.onBargeInCancel;

  const emit = () => {
    onChange?.({ state, caption, errorText });
  };

  const clearSilenceTimer = () => {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const clearErrorRecovery = () => {
    if (errorRecoveryTimer !== null) {
      clearTimeout(errorRecoveryTimer);
      errorRecoveryTimer = null;
    }
  };

  const setVoiceState = (next: VoiceCallState) => {
    state = next;
    emit();
  };

  const setErrorText = (next: string | null) => {
    errorText = next;
    emit();
  };

  const commitTurn = async (explicitText?: string) => {
    clearSilenceTimer();
    const utterance = (explicitText ?? transcript).trim();
    if (
      !utterance ||
      inFlight ||
      state === "muted" ||
      state === "ending" ||
      state === "subscription_required"
    ) {
      return;
    }

    inFlight = true;
    transcript = "";
    clearErrorRecovery();
    errorText = null;
    caption = { speaker: "You", text: utterance };
    state = "thinking";
    emit();

    turnAbort?.abort();
    const controller = new AbortController();
    turnAbort = controller;

    let timedOut = false;
    const watchdog = setTimeout(() => {
      if (!controller.signal.aborted) {
        timedOut = true;
        controller.abort();
      }
    }, turnTimeoutMs);

    try {
      const replyText = await onSubmit(utterance, controller.signal);
      if (controller.signal.aborted) return;

      const spoken = replyText.trim();
      if (spoken) {
        caption = { speaker: "Scout", text: spoken };
        state = "speaking";
        emit();
        await onSpeak(spoken, controller.signal);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        errorText =
          err instanceof Error
            ? err.message
            : "Could not reach Scout — try speaking again.";
        state = "error";
        emit();
        errorRecoveryTimer = setTimeout(() => {
          if (state === "error") {
            errorText = null;
            state = "listening";
            emit();
          }
        }, errorRecoveryMs);
        return;
      }
    } finally {
      clearTimeout(watchdog);
      if (turnAbort === controller) {
        turnAbort = null;
      }
      inFlight = false;
      const currentState = (): VoiceCallState => state;
      if (timedOut && currentState() === "thinking") {
        errorText = "Request timed out — try speaking again.";
        state = "error";
        emit();
        errorRecoveryTimer = setTimeout(() => {
          if (state === "error") {
            errorText = null;
            state = "listening";
            emit();
          }
        }, errorRecoveryMs);
      } else if (
        !controller.signal.aborted &&
        currentState() !== "muted" &&
        currentState() !== "ending" &&
        currentState() !== "subscription_required" &&
        currentState() !== "error"
      ) {
        state = "listening";
        emit();
      }
    }
  };

  const handleTranscriptUpdate = (fullText: string, isFinal: boolean) => {
    if (state !== "listening") return;
    const cleaned = fullText.trim();
    if (!cleaned) return;

    transcript = cleaned;
    caption = { speaker: "You", text: cleaned };
    emit();
    clearSilenceTimer();

    const delayMs = isFinal ? finalSilenceMs : interimSilenceMs;
    silenceTimer = setTimeout(() => {
      void commitTurn();
    }, delayMs);
  };

  const abortActiveTurn = () => {
    clearSilenceTimer();
    clearErrorRecovery();
    transcript = "";
    turnAbort?.abort();
    turnAbort = null;
    inFlight = false;
    onBargeInCancel?.();
  };

  const handleOrbTap = () => {
    if (state === "speaking" || state === "thinking") {
      abortActiveTurn();
      setVoiceState("listening");
      return;
    }
    if (state === "listening" && transcript.trim()) {
      void commitTurn();
    }
  };

  const updateCallbacks = (next: {
    onSubmitTranscript: TurnControllerOptions["onSubmitTranscript"];
    onSpeakReply: TurnControllerOptions["onSpeakReply"];
    onBargeInCancel?: TurnControllerOptions["onBargeInCancel"];
  }) => {
    onSubmit = next.onSubmitTranscript;
    onSpeak = next.onSpeakReply;
    onBargeInCancel = next.onBargeInCancel;
  };

  const dispose = () => {
    clearSilenceTimer();
    clearErrorRecovery();
    turnAbort?.abort();
    turnAbort = null;
    inFlight = false;
  };

  return {
    getSnapshot: (): VoiceTurnControllerSnapshot => ({
      state,
      caption,
      errorText,
    }),
    setVoiceState,
    setErrorText,
    clearSilenceTimer,
    handleTranscriptUpdate,
    commitTurn,
    abortActiveTurn,
    handleOrbTap,
    updateCallbacks,
    dispose,
  };
}

/**
 * React hook wrapping `createVoiceTurnMachine` so SpeechRecognition, VAD, and
 * orb-tap callbacks always share live single-source refs with zero stale closures.
 */
export function useVoiceTurnController(options: TurnControllerOptions) {
  const [snap, setSnap] = React.useState<VoiceTurnControllerSnapshot>({
    state: options.initialState ?? "connecting",
    caption: null,
    errorText: null,
  });

  const machineRef = React.useRef<ReturnType<
    typeof createVoiceTurnMachine
  > | null>(null);

  if (!machineRef.current) {
    machineRef.current = createVoiceTurnMachine(options, setSnap);
  }

  React.useEffect(() => {
    machineRef.current?.updateCallbacks({
      onSubmitTranscript: options.onSubmitTranscript,
      onSpeakReply: options.onSpeakReply,
      onBargeInCancel: options.onBargeInCancel,
    });
  }, [
    options.onBargeInCancel,
    options.onSpeakReply,
    options.onSubmitTranscript,
  ]);

  React.useEffect(() => {
    const machine = machineRef.current;
    return () => {
      machine?.dispose();
    };
  }, []);

  const setVoiceState = React.useCallback((next: VoiceCallState) => {
    machineRef.current?.setVoiceState(next);
  }, []);

  const setErrorText = React.useCallback((next: string | null) => {
    machineRef.current?.setErrorText(next);
  }, []);

  const handleTranscriptUpdate = React.useCallback(
    (fullText: string, isFinal: boolean) => {
      machineRef.current?.handleTranscriptUpdate(fullText, isFinal);
    },
    [],
  );

  const commitTurn = React.useCallback((explicitText?: string) => {
    return machineRef.current?.commitTurn(explicitText) ?? Promise.resolve();
  }, []);

  const abortActiveTurn = React.useCallback(() => {
    machineRef.current?.abortActiveTurn();
  }, []);

  const handleOrbTap = React.useCallback(() => {
    machineRef.current?.handleOrbTap();
  }, []);

  return {
    state: snap.state,
    caption: snap.caption,
    errorText: snap.errorText,
    setVoiceState,
    setErrorText,
    handleTranscriptUpdate,
    commitTurn,
    abortActiveTurn,
    handleOrbTap,
  };
}
