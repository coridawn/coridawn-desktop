"use client";

import * as React from "react";
import Link from "next/link";
import type { PageContextSnapshot, VoiceCallSummaryPayload, VoiceCallTurnRecord } from "@coridawn/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import {
  ArrowExpandIcon,
  AudioWaveIcon,
  CallEndIcon,
  InfoIcon,
  MicIcon,
  MicOffIcon,
  SettingsIcon,
  SparklesIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  RadioGroup,
  RadioGroupItem,
} from "@coridawn/ui/components/ui/radio-group";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";
import {
  getSavedVoiceDeviceId,
  getSavedVoiceScriptPreference,
  listAudioInputDevices,
  saveVoiceDeviceId,
  saveVoiceScriptPreference,
  startScoutVoiceCallAudio,
  type AudioFrequencyBands,
  type AudioInputDeviceOption,
  type VoiceCallAudioHandle,
} from "./voice-engine";
import type { VoiceScriptPreference } from "./dictation-session";

export type VoiceCallUiState =
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "ending"
  | "subscription_required"
  | "error";

export interface ScoutVoiceCallResult {
  chatId: string | null;
  title?: string;
  summaryPart: {
    type: "data-scout-voice-call";
    data: VoiceCallSummaryPayload;
  };
}

export interface ScoutVoiceCallProps {
  chatId: string | null;
  pageContext: PageContextSnapshot;
  billingHref: string;
  onNavigate?: (href: string) => void;
  onExpandToFullScreen?: () => void;
  onClose: () => void;
  onFallbackToDictation: () => void;
  onCallEnded: (result: ScoutVoiceCallResult) => void;
}

const SCRIPT_OPTIONS: Array<{
  value: VoiceScriptPreference;
  label: string;
  description: string;
}> = [
  {
    value: "hinglish",
    label: "Auto · Hinglish for Hindi",
    description: "Roman-script Hinglish & English (recommended)",
  },
  {
    value: "auto",
    label: "English (India)",
    description: "Clean Indian English business terms",
  },
  {
    value: "devanagari",
    label: "Hindi (Devanagari)",
    description: "Native Devanagari script for Hindi replies",
  },
];

function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function ScoutVoiceCall({
  chatId,
  pageContext,
  billingHref,
  onNavigate,
  onExpandToFullScreen,
  onClose,
  onFallbackToDictation,
  onCallEnded,
}: ScoutVoiceCallProps) {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const meterBarRef = React.useRef<HTMLDivElement | null>(null);
  const audioHandleRef = React.useRef<VoiceCallAudioHandle | null>(null);
  const speakTimerRef = React.useRef<number | null>(null);
  const callStartedAtRef = React.useRef<number>(0);
  const turnsRef = React.useRef<VoiceCallTurnRecord[]>([]);
  const endingStartedRef = React.useRef(false);

  const [callState, setCallState] =
    React.useState<VoiceCallUiState>("connecting");
  const [muted, setMuted] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [devices, setDevices] = React.useState<AudioInputDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = React.useState<string>(() =>
    getSavedVoiceDeviceId(),
  );
  const [scriptPref, setScriptPref] = React.useState<VoiceScriptPreference>(
    () => getSavedVoiceScriptPreference(),
  );
  const [captions, setCaptions] = React.useState<{
    speaker: "You" | "Scout";
    text: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [entitlementMessage, setEntitlementMessage] = React.useState<
    string | null
  >(null);
  const [elapsedSec, setElapsedSec] = React.useState(0);

  const scriptPrefRef = React.useRef(scriptPref);
  scriptPrefRef.current = scriptPref;
  const pageContextRef = React.useRef(pageContext);
  pageContextRef.current = pageContext;

  // Apply 3-band FFT CSS custom properties directly on DOM refs (60fps, zero React re-renders)
  const applyBands = React.useCallback((bands: AudioFrequencyBands) => {
    const el = stageRef.current;
    if (el) {
      el.style.setProperty("--voice-energy", bands.energy.toFixed(3));
      el.style.setProperty("--voice-bass", bands.bass.toFixed(3));
      el.style.setProperty("--voice-mid", bands.mid.toFixed(3));
      el.style.setProperty("--voice-treble", bands.treble.toFixed(3));
    }
    const meter = meterBarRef.current;
    if (meter) {
      const clamped = Math.max(0.03, Math.min(1, bands.energy));
      meter.style.transform = `scaleX(${clamped.toFixed(3)})`;
    }
  }, []);

  const stopSynthesis = React.useCallback(() => {
    if (speakTimerRef.current !== null) {
      window.clearInterval(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    audioHandleRef.current?.setAssistantSpeaking(false);
  }, []);

  const speakResponse = React.useCallback(
    (text: string, localeHint?: string): Promise<void> => {
      if (
        !text.trim() ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        stopSynthesis();
        setCallState("speaking");
        audioHandleRef.current?.setAssistantSpeaking(true);

        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = /[\u0900-\u097F]/.test(text)
          ? "hi-IN"
          : localeHint || "en-IN";
        utterance.lang = targetLang;
        utterance.rate = 1.02;

        const voices = window.speechSynthesis.getVoices();
        const preferredVoice =
          voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ??
          voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
          voices.find((v) => v.lang.toLowerCase().startsWith("hi-in"));
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        let phase = 0;
        let finished = false;
        const cleanupSpeak = () => {
          if (finished) return;
          finished = true;
          if (speakTimerRef.current !== null) {
            window.clearInterval(speakTimerRef.current);
            speakTimerRef.current = null;
          }
          window.clearTimeout(safetyTimer);
          audioHandleRef.current?.setAssistantSpeaking(false);
          applyBands({
            energy: 0.08,
            bass: 0.06,
            mid: 0.08,
            treble: 0.05,
            isSpeech: false,
          });
          resolve();
        };

        // Drive expressive prismatic cadence cleanly while Scout speaks
        speakTimerRef.current = window.setInterval(() => {
          phase += 0.38;
          const wave = 0.42 + 0.3 * Math.sin(phase) + 0.14 * Math.cos(phase * 1.9);
          applyBands({
            energy: Math.min(0.92, Math.max(0.18, wave)),
            bass: Math.min(0.9, Math.max(0.16, wave * 0.95)),
            mid: Math.min(0.95, Math.max(0.22, wave * 1.05)),
            treble: Math.min(0.85, Math.max(0.15, wave * 0.8)),
            isSpeech: true,
          });
        }, 70);

        utterance.onboundary = () => {
          applyBands({
            energy: 0.82,
            bass: 0.72,
            mid: 0.88,
            treble: 0.65,
            isSpeech: true,
          });
        };

        const safetyMs = Math.min(
          16_000,
          Math.max(2_200, Math.round(text.length * 75)),
        );
        const safetyTimer = window.setTimeout(() => {
          if (!finished) {
            window.speechSynthesis.cancel();
            cleanupSpeak();
          }
        }, safetyMs);

        utterance.onend = cleanupSpeak;
        utterance.onerror = cleanupSpeak;
        window.speechSynthesis.speak(utterance);
      });
    },
    [applyBands, stopSynthesis],
  );

  const handleUtterance = React.useCallback(
    async (audioBlob: Blob, interimHint: string) => {
      if (endingStartedRef.current) return;
      audioHandleRef.current?.setProcessing(true);
      setCallState("thinking");
      if (interimHint) {
        setCaptions({ speaker: "You", text: interimHint });
      }

      try {
        const form = new FormData();
        if (audioBlob.size > 0) {
          form.append("audio", audioBlob, "voice-turn.webm");
        }
        if (interimHint) form.append("interimHint", interimHint);
        form.append("scriptPreference", scriptPrefRef.current);
        form.append(
          "language",
          scriptPrefRef.current === "devanagari" ? "hi-IN" : "en-IN",
        );
        form.append("pageContext", JSON.stringify(pageContextRef.current));
        form.append("history", JSON.stringify(turnsRef.current.slice(-8)));

        const res = await fetch("/api/assistant/voice-call/turn", {
          method: "POST",
          body: form,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          silent?: boolean;
          code?: string;
          error?: string;
          userTranscript?: string;
          detectedLanguage?: string;
          assistantSpokenText?: string;
          captionText?: string;
          navigateTo?: string | null;
          toolsUsed?: string[];
        };

        if (res.status === 403 && json.code === "SUBSCRIPTION_REQUIRED") {
          setEntitlementMessage(
            json.error ??
              "Subscription required for hands-free Scout Voice Calls.",
          );
          setCallState("subscription_required");
          return;
        }

        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? "Voice request failed.");
        }

        if (json.silent || !json.userTranscript?.trim()) {
          if (!endingStartedRef.current) {
            setCallState(muted ? "muted" : "listening");
          }
          return;
        }

        const spokenUser = json.userTranscript.trim();
        const spokenAssistant = (
          json.assistantSpokenText ||
          json.captionText ||
          ""
        ).trim();

        turnsRef.current.push({ role: "user", text: spokenUser });
        if (spokenAssistant) {
          turnsRef.current.push({
            role: "assistant",
            text: spokenAssistant,
            toolsUsed: json.toolsUsed,
          });
          setCaptions({ speaker: "Scout", text: spokenAssistant });
        }

        if (json.navigateTo && onNavigate) {
          onNavigate(json.navigateTo);
        }

        if (spokenAssistant && !endingStartedRef.current) {
          await speakResponse(spokenAssistant, json.detectedLanguage);
        }

        if (!endingStartedRef.current) {
          setCallState(muted ? "muted" : "listening");
        }
      } catch (err) {
        if (!endingStartedRef.current) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Could not reach Scout right now.",
          );
          setCallState(muted ? "muted" : "listening");
        }
      } finally {
        audioHandleRef.current?.setProcessing(false);
      }
    },
    [muted, onNavigate, speakResponse],
  );

  const bootVoiceSession = React.useCallback(
    async (deviceIdToUse: string) => {
      setErrorMessage(null);
      setEntitlementMessage(null);
      setCallState("connecting");
      audioHandleRef.current?.dispose();
      audioHandleRef.current = null;
      stopSynthesis();

      try {
        const res = await fetch("/api/assistant/voice-call/session", {
          method: "POST",
        });
        const json = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
        };
        if (res.status === 403 && json.code === "SUBSCRIPTION_REQUIRED") {
          setEntitlementMessage(
            json.error ??
              "Starter subscription required for hands-free Voice Calls.",
          );
          setCallState("subscription_required");
          return;
        }
        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? "Could not start voice call session.");
        }

        const audioHandle = await startScoutVoiceCallAudio({
          deviceId: deviceIdToUse,
          language: scriptPrefRef.current === "devanagari" ? "hi-IN" : "en-IN",
          scriptPreference: scriptPrefRef.current,
          onBands: applyBands,
          onSpeechStart: () => {
            setErrorMessage(null);
          },
          onBargeIn: () => {
            stopSynthesis();
            setCallState("listening");
          },
          onUtterance: handleUtterance,
          onError: (msg) => setErrorMessage(msg),
        });

        audioHandleRef.current = audioHandle;
        audioHandle.setMuted(muted);
        const foundDevices = await listAudioInputDevices();
        setDevices(foundDevices);
        setCallState(muted ? "muted" : "listening");
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not access microphone for voice call.",
        );
        setCallState("error");
      }
    },
    [applyBands, handleUtterance, muted, stopSynthesis],
  );

  React.useEffect(() => {
    callStartedAtRef.current = Date.now();
    void bootVoiceSession(selectedDeviceId);

    const timerId = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - callStartedAtRef.current) / 1000));
    }, 1000);

    return () => {
      window.clearInterval(timerId);
      audioHandleRef.current?.dispose();
      audioHandleRef.current = null;
      stopSynthesis();
    };
    // Run session bootstrap once on mount; mic switch triggers bootVoiceSession manually.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    audioHandleRef.current?.setMuted(nextMuted);
    if (nextMuted) {
      stopSynthesis();
      setCallState("muted");
    } else if (callState === "muted") {
      setCallState("listening");
    }
  };

  const handleDeviceChange = async (nextDeviceId: string) => {
    setSelectedDeviceId(nextDeviceId);
    saveVoiceDeviceId(nextDeviceId);
    await bootVoiceSession(nextDeviceId);
  };

  const handleScriptPrefChange = (nextPref: VoiceScriptPreference) => {
    setScriptPref(nextPref);
    saveVoiceScriptPreference(nextPref);
  };

  const handleEndCall = async () => {
    if (endingStartedRef.current) return;
    endingStartedRef.current = true;
    setSettingsOpen(false);
    setCallState("ending");
    stopSynthesis();
    audioHandleRef.current?.dispose();
    audioHandleRef.current = null;

    const durationSec = Math.max(
      1,
      Math.round((Date.now() - callStartedAtRef.current) / 1000),
    );

    try {
      const res = await fetch("/api/assistant/voice-call/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId,
          durationSec,
          turns: turnsRef.current,
          scriptPreference: scriptPrefRef.current,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        chatId?: string;
        title?: string;
        summaryPart?: ScoutVoiceCallResult["summaryPart"];
      };
      if (res.ok && json.ok && json.summaryPart) {
        onCallEnded({
          chatId: json.chatId ?? chatId,
          title: json.title,
          summaryPart: json.summaryPart,
        });
        return;
      }
    } catch {
      // Fallback local summary card below
    }

    onCallEnded({
      chatId,
      summaryPart: {
        type: "data-scout-voice-call",
        data: {
          kind: "voice_call_summary",
          durationSec,
          summary:
            turnsRef.current.length > 0
              ? "Scout Voice Call completed. Ask a follow-up question or draft entries below."
              : "Ended Scout Voice Call session.",
          topics: ["Voice call"],
          language: scriptPrefRef.current,
          hadWriteRequest: false,
          endedAt: new Date().toISOString(),
        },
      },
    });
  };

  const statusText: Record<VoiceCallUiState, string> = {
    connecting: "Connecting…",
    listening: "Listening…",
    thinking: "Checking your books…",
    speaking: "Speaking…",
    muted: "Muted",
    ending: "Ending conversation",
    subscription_required: "Starter plan required",
    error: "Microphone unavailable",
  };

  if (callState === "subscription_required") {
    return (
      <div
        data-testid="scout-voice-upgrade-gate"
        className="flex min-h-0 flex-1 flex-col items-center justify-center bg-page-bg p-6 text-center"
      >
        <Card className="flex w-full max-w-sm flex-col items-center gap-4 p-6">
          <span className="flex size-12 items-center justify-center rounded-full bg-ai/10 text-ai">
            <AudioWaveIcon className="size-6" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-foreground">
              Scout Voice Call requires an active plan
            </h2>
            <p className="text-xs text-muted-foreground">
              {entitlementMessage ??
                "Voice Call is included starting on the Starter plan. Voice-to-text dictation remains free for accessibility."}
            </p>
          </div>
          <div className="flex w-full flex-col gap-2">
            <Button
              render={<Link href={billingHref} />}
              variant="primary"
              className="w-full"
            >
              View subscription plans
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => {
                onClose();
                onFallbackToDictation();
              }}
            >
              <MicIcon aria-hidden="true" />
              <span>Use free voice dictation</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      data-testid="scout-voice-call-stage"
      data-voice-state={callState}
      className="scout-voice-stage flex min-h-0 flex-1 flex-col justify-between bg-page-bg p-4"
    >
      {/* Top-right 3 floating circular buttons matching Coridawn voice chrome */}
      <div className="relative z-20 flex items-center justify-between gap-2">
        <Badge variant="outline" className="tabular-nums">
          {formatDurationClock(elapsedSec)}
        </Badge>

        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Voice settings"
                  data-testid="scout-voice-settings-btn"
                  onClick={async () => {
                    const next = !settingsOpen;
                    if (next) {
                      setDevices(await listAudioInputDevices());
                    }
                    setSettingsOpen(next);
                  }}
                  className="rounded-full"
                />
              }
            >
              <SettingsIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Voice settings</TooltipContent>
          </Tooltip>

          {onExpandToFullScreen && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    aria-label="Expand to full screen"
                    onClick={onExpandToFullScreen}
                    className="rounded-full"
                  />
                }
              >
                <ArrowExpandIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Expand to full screen
              </TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Close voice call"
                  onClick={() => void handleEndCall()}
                  className="rounded-full"
                />
              }
            >
              <XIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="bottom">End call</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Center Frequency-Reactive Scout Orb + Live Captions */}
      <div
        className={cn(
          "relative z-10 my-auto flex flex-col items-center gap-4 px-4 text-center transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          settingsOpen ? "opacity-35" : "opacity-100",
        )}
      >
        <div className="scout-voice-orb-wrap">
          <div className="scout-voice-orb-halo" aria-hidden="true" />
          <div className="scout-voice-orb-ring" aria-hidden="true" />
          <div className="scout-voice-orb-core">
            <SparklesIcon
              className="size-8 text-ai"
              weight="fill"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="flex flex-col items-center gap-1">
          <div
            role="status"
            aria-live="polite"
            data-testid="scout-voice-call-status"
            className="flex items-center gap-2 text-sm font-medium text-ai"
          >
            {callState === "connecting" ||
            callState === "thinking" ||
            callState === "ending" ? (
              <Spinner />
            ) : null}
            <span>{statusText[callState]}</span>
          </div>

          {captions && !errorMessage && (
            <p
              data-testid="scout-voice-captions"
              className="line-clamp-2 max-w-sm text-xs leading-relaxed text-muted-foreground"
            >
              <span className="font-medium text-foreground">
                {captions.speaker}:{" "}
              </span>
              {captions.text}
            </p>
          )}
        </div>

        {errorMessage && (
          <Alert variant="error" className="max-w-sm text-left">
            <AlertDescription>{errorMessage}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void bootVoiceSession(selectedDeviceId)}
              >
                Retry
              </Button>
            </AlertAction>
          </Alert>
        )}
      </div>

      {/* Bottom Frequency-Reactive Horizon Waves */}
      <div className="scout-voice-horizon" aria-hidden="true">
        <div className="scout-voice-horizon-band scout-voice-horizon-band-a" />
        <div className="scout-voice-horizon-band scout-voice-horizon-band-b" />
        <div className="scout-voice-horizon-band scout-voice-horizon-band-c" />
      </div>

      {/* Bottom Call Controls or Overlaid Voice Settings Card */}
      {settingsOpen ? (
        <div
          data-testid="scout-voice-settings-sheet"
          className="relative z-30 mx-auto flex w-full max-w-sm flex-col gap-4 rounded-frame bg-card p-4 shadow-popover transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            Scout Voice Settings
          </h3>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">
              Select an audio input device
            </span>
            <RadioGroup
              value={selectedDeviceId}
              onValueChange={(val) => {
                if (typeof val === "string") void handleDeviceChange(val);
              }}
            >
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <RadioGroupItem value="default" />
                <span>System default</span>
              </label>
              {devices.map((dev) => (
                <label
                  key={dev.deviceId}
                  className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground"
                >
                  <RadioGroupItem value={dev.deviceId} />
                  <span className="truncate">{dev.label}</span>
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">
              Audio input level
            </span>
            <div className="h-2 w-full overflow-hidden rounded-full bg-fill-secondary">
              <div
                ref={meterBarRef}
                className="h-full w-full origin-left rounded-full bg-ai transition-transform duration-100 motion-reduce:transition-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">
              Language & script
            </span>
            <RadioGroup
              value={scriptPref}
              onValueChange={(val) => {
                if (
                  val === "hinglish" ||
                  val === "auto" ||
                  val === "devanagari"
                ) {
                  handleScriptPrefChange(val);
                }
              }}
            >
              {SCRIPT_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground"
                >
                  <RadioGroupItem value={opt.value} className="mt-0.5" />
                  <span className="flex flex-col">
                    <span className="text-xs font-medium text-foreground">
                      {opt.label}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {opt.description}
                    </span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          </div>

          <p className="border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
            Audio output device is currently controlled by your system default.
          </p>

          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Voice call summaries are saved to this chat. Read-only mode
              protects your ledgers from accidental edits.
            </span>
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => setSettingsOpen(false)}
          >
            Done
          </Button>
        </div>
      ) : (
        <div className="relative z-20 flex items-center justify-center gap-6 pb-3 pt-2">
          <Button
            type="button"
            size="icon"
            variant={muted ? "primary" : "secondary"}
            tone={muted ? "critical" : "auto"}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            data-testid="scout-voice-mute-btn"
            onClick={handleToggleMute}
            className="size-12 rounded-full"
          >
            {muted ? (
              <MicOffIcon className="size-5" aria-hidden="true" />
            ) : (
              <MicIcon className="size-5" aria-hidden="true" />
            )}
          </Button>

          <Button
            type="button"
            size="icon"
            variant="primary"
            tone="critical"
            aria-label="End voice call"
            data-testid="scout-voice-end-btn"
            disabled={callState === "ending"}
            onClick={() => void handleEndCall()}
            className="size-12 rounded-full"
          >
            <CallEndIcon className="size-5" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
