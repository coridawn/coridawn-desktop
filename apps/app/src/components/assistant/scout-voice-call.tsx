"use client";

import * as React from "react";
import Link from "next/link";
import type {
  PageContextSnapshot,
  VoiceCallSummaryPayload,
  VoiceCallTurnRecord,
} from "@coridawn/ai";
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
  ArrowUpRightIcon,
  AudioWaveIcon,
  CallEndIcon,
  CheckCircleIcon,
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
  SCOUT_VOICE_PRESETS,
  getSavedScoutVoicePrefs,
  getSavedVoiceDeviceId,
  getSavedVoiceScriptPreference,
  listAudioInputDevices,
  playVoiceEarcon,
  saveScoutVoicePrefs,
  saveVoiceDeviceId,
  saveVoiceScriptPreference,
  startScoutVoiceCallAudio,
  type AudioFrequencyBands,
  type AudioInputDeviceOption,
  type NoiseEliminationMode,
  type ScoutVoicePrefs,
  type ScoutVoicePresetId,
  type VadSensitivity,
  type VoiceCallAudioHandle,
  type VoiceCaptionSize,
  type VoiceInteractionMode,
} from "./voice-engine";
import { subscribeScoutCommands } from "@/lib/ai/scout-live-bridge";
import {
  A11Y_CHANGE_EVENT,
  readA11yPreferencesClient,
  type A11yPreferences,
} from "@/lib/a11y-preferences";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  ScoutVoiceBottomWave,
  ScoutVoiceWaveformHalo,
} from "./scout-voice-waveform-halo";
import {
  useVoiceTurnController,
  type VoiceCallState,
} from "./use-voice-turn-controller";
import {
  useScoutGeminiLive,
  type LiveSessionPayload,
} from "./use-scout-gemini-live";
import type { VoiceScriptPreference } from "./dictation-session";

export type VoiceCallUiState = VoiceCallState;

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
  onCommitVoiceTurn?: (role: "user" | "assistant", text: string) => void;
  onStagedChangeFromVoice?: (payload: Record<string, unknown>) => void;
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
  onCommitVoiceTurn,
  onStagedChangeFromVoice,
  onExpandToFullScreen,
  onClose,
  onFallbackToDictation,
  onCallEnded,
}: ScoutVoiceCallProps) {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const meterBarRef = React.useRef<HTMLDivElement | null>(null);
  const audioHandleRef = React.useRef<VoiceCallAudioHandle | null>(null);
  const playbackCtxRef = React.useRef<AudioContext | null>(null);
  const activeSourceRef = React.useRef<AudioBufferSourceNode | null>(null);
  const speakTimerRef = React.useRef<number | null>(null);
  const ttsResumeTimerRef = React.useRef<number | null>(null);
  const pendingAudioBlobRef = React.useRef<Blob | null>(null);
  const callStartedAtRef = React.useRef<number>(0);
  const turnsRef = React.useRef<VoiceCallTurnRecord[]>([]);
  const endingStartedRef = React.useRef(false);
  const mutedRef = React.useRef(false);
  const micEnergyRef = React.useRef(0);
  const ttsEnergyRef = React.useRef(0);
  const lastLocaleRef = React.useRef<string>("en-IN");

  const [micAnalyser, setMicAnalyser] = React.useState<AnalyserNode | null>(
    null,
  );
  const [ttsAnalyser, setTtsAnalyser] = React.useState<AnalyserNode | null>(
    null,
  );
  const [muted, setMuted] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [devices, setDevices] = React.useState<AudioInputDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = React.useState<string>(() =>
    getSavedVoiceDeviceId(),
  );
  const [scriptPref, setScriptPref] = React.useState<VoiceScriptPreference>(
    () => getSavedVoiceScriptPreference(),
  );
  const [voicePrefs, setVoicePrefs] = React.useState<ScoutVoicePrefs>(() =>
    getSavedScoutVoicePrefs(),
  );
  const [previewingPreset, setPreviewingPreset] =
    React.useState<ScoutVoicePresetId | null>(null);
  const [rmsTicks, setRmsTicks] = React.useState<number>(0);
  const updateVoicePrefs = React.useCallback(
    (patch: Partial<ScoutVoicePrefs>) => {
      setVoicePrefs((prev) => {
        const next = { ...prev, ...patch };
        saveScoutVoicePrefs(next);
        return next;
      });
    },
    [],
  );
  const activePreset =
    SCOUT_VOICE_PRESETS.find((p) => p.id === voicePrefs.voicePreset) ??
    SCOUT_VOICE_PRESETS[0]!;
  const voicePrefsRef = React.useRef(voicePrefs);
  voicePrefsRef.current = voicePrefs;
  const [entitlementMessage, setEntitlementMessage] = React.useState<
    string | null
  >(null);
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [voiceMode, setVoiceMode] = React.useState<"live" | "fallback" | null>(
    null,
  );
  const voiceModeRef = React.useRef<"live" | "fallback" | null>(null);
  const startFallbackRef = React.useRef<
    ((deviceId: string) => Promise<void>) | null
  >(null);
  const onCommitVoiceTurnRef = React.useRef(onCommitVoiceTurn);
  onCommitVoiceTurnRef.current = onCommitVoiceTurn;
  const onStagedChangeRef = React.useRef(onStagedChangeFromVoice);
  onStagedChangeRef.current = onStagedChangeFromVoice;

  const live = useScoutGeminiLive({
    chatId,
    deviceId: selectedDeviceId !== "default" ? selectedDeviceId : null,
    noiseElimination: voicePrefs.noiseElimination,
    speechRate: voicePrefs.speechRate,
    earconsEnabled: voicePrefs.earconsEnabled,
    onCommitTurn: (role, text) => {
      turnsRef.current.push({ role, text });
      onCommitVoiceTurnRef.current?.(role, text);
    },
    onNavigate: (href) => onNavigateRef.current?.(href),
    onStagedChange: (payload) => onStagedChangeRef.current?.(payload),
    onFallbackNeeded: () => {
      if (endingStartedRef.current) return;
      voiceModeRef.current = "fallback";
      setVoiceMode("fallback");
      void startFallbackRef.current?.(selectedDeviceId);
    },
  });
  const liveRef = React.useRef(live);
  liveRef.current = live;

  const scriptPrefRef = React.useRef(scriptPref);
  scriptPrefRef.current = scriptPref;
  const pageContextRef = React.useRef(pageContext);
  pageContextRef.current = pageContext;
  const onNavigateRef = React.useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  mutedRef.current = muted;

  const ensurePlaybackContext = React.useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!playbackCtxRef.current || playbackCtxRef.current.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      playbackCtxRef.current = new AudioCtx();
    }
    if (playbackCtxRef.current.state === "suspended") {
      void playbackCtxRef.current.resume().catch(() => {});
    }
    return playbackCtxRef.current;
  }, []);

  const applyBands = React.useCallback((bands: AudioFrequencyBands) => {
    micEnergyRef.current = bands.energy;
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

  const stopAllSpeechOutput = React.useCallback(() => {
    if (speakTimerRef.current !== null) {
      window.clearInterval(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (ttsResumeTimerRef.current !== null) {
      window.clearInterval(ttsResumeTimerRef.current);
      ttsResumeTimerRef.current = null;
    }
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      activeSourceRef.current = null;
    }
    setTtsAnalyser(null);
    ttsEnergyRef.current = 0;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    audioHandleRef.current?.setAssistantSpeaking(false);
  }, []);

  const speakWithBrowserFallback = React.useCallback(
    (text: string, signal: AbortSignal): Promise<void> => {
      if (
        !text.trim() ||
        signal.aborted ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        stopAllSpeechOutput();
        audioHandleRef.current?.setAssistantSpeaking(true);

        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = /[\u0900-\u097F]/.test(text)
          ? "hi-IN"
          : lastLocaleRef.current || "en-IN";
        utterance.lang = targetLang;
        utterance.rate = 1.02;

        const voices = window.speechSynthesis.getVoices();
        const preferredVoice =
          voices.find(
            (v) => v.lang.toLowerCase() === targetLang.toLowerCase(),
          ) ??
          voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
          voices.find((v) => v.lang.toLowerCase().startsWith("hi-in"));
        if (preferredVoice) utterance.voice = preferredVoice;

        let phase = 0;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          signal.removeEventListener("abort", onAbort);
          if (speakTimerRef.current !== null) {
            window.clearInterval(speakTimerRef.current);
            speakTimerRef.current = null;
          }
          if (ttsResumeTimerRef.current !== null) {
            window.clearInterval(ttsResumeTimerRef.current);
            ttsResumeTimerRef.current = null;
          }
          window.clearTimeout(safetyTimer);
          ttsEnergyRef.current = 0;
          audioHandleRef.current?.setAssistantSpeaking(false);
          resolve();
        };

        const onAbort = () => {
          window.speechSynthesis.cancel();
          finish();
        };
        signal.addEventListener("abort", onAbort, { once: true });

        // Synthetic smooth speech-cadence envelope for center radial halo
        speakTimerRef.current = window.setInterval(() => {
          phase += 0.36;
          const wave =
            0.46 + 0.28 * Math.sin(phase) + 0.14 * Math.cos(phase * 1.8);
          ttsEnergyRef.current = Math.min(0.92, Math.max(0.2, wave));
          const el = stageRef.current;
          if (el) {
            el.style.setProperty("--voice-energy", wave.toFixed(3));
            el.style.setProperty("--voice-bass", (wave * 0.85).toFixed(3));
          }
        }, 70);

        // Chrome bug workaround: resume every 8s so long replies never deadlock
        ttsResumeTimerRef.current = window.setInterval(() => {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        }, 8_000);

        const safetyMs = Math.min(
          18_000,
          Math.max(2_400, Math.round(text.length * 75)),
        );
        const safetyTimer = window.setTimeout(() => {
          window.speechSynthesis.cancel();
          finish();
        }, safetyMs);

        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      });
    },
    [stopAllSpeechOutput],
  );

  // Plays human-like Google Gemini 3.8 Flash-Lite TTS via Web Audio AnalyserNode,
  // with transparent fallback to Chrome-safe SpeechSynthesis if unavailable.
  const speakWithGoogleAiOrFallback = React.useCallback(
    async (text: string, signal: AbortSignal): Promise<void> => {
      if (!text.trim() || signal.aborted) return;
      stopAllSpeechOutput();
      audioHandleRef.current?.setAssistantSpeaking(true);

      try {
        const res = await fetch("/api/assistant/voice-call/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voiceName: "Kore" }),
          signal,
        });
        if (!res.ok || signal.aborted) {
          throw new Error("TTS fallback");
        }
        const wavBuffer = await res.arrayBuffer();
        if (signal.aborted) return;

        const ctx = ensurePlaybackContext();
        if (!ctx) throw new Error("No AudioContext");
        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }
        const audioBuffer = await ctx.decodeAudioData(wavBuffer.slice(0));
        if (signal.aborted) return;

        await new Promise<void>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;

          source.connect(analyser);
          analyser.connect(ctx.destination);
          activeSourceRef.current = source;
          setTtsAnalyser(analyser);

          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            signal.removeEventListener("abort", onAbort);
            if (activeSourceRef.current === source) {
              activeSourceRef.current = null;
            }
            try {
              source.disconnect();
              analyser.disconnect();
            } catch {
              // ignore
            }
            setTtsAnalyser(null);
            audioHandleRef.current?.setAssistantSpeaking(false);
            resolve();
          };

          const onAbort = () => {
            try {
              source.stop();
            } catch {
              // ignore
            }
            finish();
          };
          signal.addEventListener("abort", onAbort, { once: true });
          source.onended = finish;
          source.start(0);
        });
        return;
      } catch {
        if (signal.aborted) {
          audioHandleRef.current?.setAssistantSpeaking(false);
          return;
        }
        await speakWithBrowserFallback(text, signal);
      }
    },
    [ensurePlaybackContext, speakWithBrowserFallback, stopAllSpeechOutput],
  );

  const submitVoiceTurn = React.useCallback(
    async (transcriptText: string, signal: AbortSignal): Promise<string> => {
      audioHandleRef.current?.setProcessing(true);
      audioHandleRef.current?.resetTranscriptBuffers();
      const capturedBlob =
        pendingAudioBlobRef.current ??
        (await audioHandleRef.current?.consumeAudioClip()) ??
        null;
      pendingAudioBlobRef.current = null;

      try {
        const form = new FormData();
        if (capturedBlob && capturedBlob.size > 0) {
          form.append("audio", capturedBlob, "voice-turn.webm");
        }
        if (transcriptText.trim()) {
          form.append("transcript", transcriptText.trim());
          form.append("interimHint", transcriptText.trim());
        }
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
          signal,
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
          stagedChanges?: Record<string, unknown>[];
          toolsUsed?: string[];
        };

        if (res.status === 403 && json.code === "SUBSCRIPTION_REQUIRED") {
          setEntitlementMessage(
            json.error ??
              "Subscription required for hands-free Scout Voice Calls.",
          );
          setVoiceStateRef.current("subscription_required");
          return "";
        }

        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? "Voice request failed.");
        }

        if (json.silent || !json.userTranscript?.trim()) {
          return "";
        }

        lastLocaleRef.current = json.detectedLanguage || "en-IN";
        const spokenUser = json.userTranscript.trim();
        const spokenAssistant = (
          json.assistantSpokenText ||
          json.captionText ||
          ""
        ).trim();

        turnsRef.current.push({ role: "user", text: spokenUser });
        onCommitVoiceTurnRef.current?.("user", spokenUser);
        if (spokenAssistant) {
          turnsRef.current.push({
            role: "assistant",
            text: spokenAssistant,
            toolsUsed: json.toolsUsed,
          });
          onCommitVoiceTurnRef.current?.("assistant", spokenAssistant);
        }

        if (Array.isArray(json.stagedChanges)) {
          for (const chg of json.stagedChanges) {
            if (chg && typeof chg === "object") {
              onStagedChangeRef.current?.(chg);
            }
          }
        }

        if (json.navigateTo && onNavigateRef.current) {
          onNavigateRef.current(json.navigateTo);
        }

        return spokenAssistant;
      } finally {
        audioHandleRef.current?.setProcessing(false);
      }
    },
    [],
  );

  const controller = useVoiceTurnController({
    initialState: "connecting",
    onSubmitTranscript: submitVoiceTurn,
    onSpeakReply: speakWithGoogleAiOrFallback,
    onBargeInCancel: stopAllSpeechOutput,
  });

  const {
    state: callState,
    caption: captions,
    errorText: errorMessage,
    setVoiceState,
    setErrorText,
    handleTranscriptUpdate,
    commitTurn,
    abortActiveTurn,
    handleOrbTap,
  } = controller;

  // Give submitVoiceTurn access to setVoiceState without circular dep
  const setVoiceStateRef = React.useRef(setVoiceState);
  setVoiceStateRef.current = setVoiceState;

  const startFallbackAudio = React.useCallback(
    async (deviceIdToUse: string) => {
      try {
        const audioHandle = await startScoutVoiceCallAudio({
          deviceId: deviceIdToUse,
          language: scriptPrefRef.current === "devanagari" ? "hi-IN" : "en-IN",
          scriptPreference: scriptPrefRef.current,
          onBands: applyBands,
          onTranscript: (text, isFinal) => {
            handleTranscriptUpdate(text, isFinal);
          },
          onSpeechStart: () => {
            setErrorText(null);
          },
          onBargeIn: () => {
            abortActiveTurn();
            setVoiceState("listening");
          },
          onUtterance: async (blob, interimHint) => {
            if (endingStartedRef.current || mutedRef.current) return;
            pendingAudioBlobRef.current = blob.size > 0 ? blob : null;
            if (interimHint) {
              await commitTurn(interimHint);
            } else if (blob.size >= 1600) {
              // Audio-only fallback when browser SpeechRecognition emits nothing
              await commitTurn(" ");
            }
          },
          onError: (msg) => setErrorText(msg),
        });

        audioHandleRef.current = audioHandle;
        setMicAnalyser(audioHandle.analyser);
        audioHandle.setMuted(mutedRef.current);
        const foundDevices = await listAudioInputDevices();
        setDevices(foundDevices);
        setVoiceState(mutedRef.current ? "muted" : "listening");
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Could not access microphone for voice call.",
        );
        setVoiceState("error");
      }
    },
    [
      abortActiveTurn,
      applyBands,
      commitTurn,
      handleTranscriptUpdate,
      setErrorText,
      setVoiceState,
    ],
  );
  startFallbackRef.current = startFallbackAudio;

  const bootVoiceSession = React.useCallback(
    async (deviceIdToUse: string) => {
      setErrorText(null);
      setEntitlementMessage(null);
      setVoiceState("connecting");
      abortActiveTurn();
      liveRef.current.stop();
      audioHandleRef.current?.dispose();
      audioHandleRef.current = null;
      setMicAnalyser(null);
      stopAllSpeechOutput();
      ensurePlaybackContext();

      try {
        const res = await fetch("/api/assistant/voice-call/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pathname: pageContextRef.current?.pathname ?? "/",
            scriptPreference: scriptPrefRef.current,
            voiceName: (
              SCOUT_VOICE_PRESETS.find(
                (p) => p.id === voicePrefsRef.current.voicePreset,
              ) ?? SCOUT_VOICE_PRESETS[0]!
            ).voiceName,
            accentPrompt: (
              SCOUT_VOICE_PRESETS.find(
                (p) => p.id === voicePrefsRef.current.voicePreset,
              ) ?? SCOUT_VOICE_PRESETS[0]!
            ).accentPrompt,
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          mode?: "live" | "fallback";
          ephemeralToken?: string;
          apiVersion?: "v1alpha" | "v1beta";
          model?: string;
          config?: Record<string, unknown>;
          code?: string;
          error?: string;
        };
        if (res.status === 403 && json.code === "SUBSCRIPTION_REQUIRED") {
          setEntitlementMessage(
            json.error ??
              "Starter subscription required for hands-free Voice Calls.",
          );
          setVoiceStateRef.current("subscription_required");
          return;
        }
        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? "Could not start voice call session.");
        }

        if (
          json.mode === "live" &&
          json.ephemeralToken &&
          json.model &&
          json.config
        ) {
          voiceModeRef.current = "live";
          setVoiceMode("live");
          const payload: LiveSessionPayload = {
            ephemeralToken: json.ephemeralToken,
            apiVersion: json.apiVersion ?? "v1alpha",
            model: json.model,
            config: json.config,
          };
          const started = await liveRef.current.start(payload);
          if (started) {
            const foundDevices = await listAudioInputDevices();
            setDevices(foundDevices);
            return;
          }
        }

        voiceModeRef.current = "fallback";
        setVoiceMode("fallback");
        await startFallbackAudio(deviceIdToUse);
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Could not access microphone for voice call.",
        );
        setVoiceState("error");
      }
    },
    [
      abortActiveTurn,
      ensurePlaybackContext,
      setErrorText,
      setVoiceState,
      startFallbackAudio,
      stopAllSpeechOutput,
    ],
  );

  React.useEffect(() => {
    callStartedAtRef.current = Date.now();
    void bootVoiceSession(selectedDeviceId);

    const timerId = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - callStartedAtRef.current) / 1000));
    }, 1000);

    return () => {
      window.clearInterval(timerId);
      abortActiveTurn();
      liveRef.current.stop();
      audioHandleRef.current?.dispose();
      audioHandleRef.current = null;
      stopAllSpeechOutput();
      if (playbackCtxRef.current && playbackCtxRef.current.state !== "closed") {
        void playbackCtxRef.current.close().catch(() => {});
      }
    };
    // Run session bootstrap once on mount; mic switch triggers bootVoiceSession manually.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMute = () => {
    if (voiceModeRef.current === "live" && live.active) {
      live.toggleMute();
      const nextMuted = !live.muted;
      mutedRef.current = nextMuted;
      setMuted(nextMuted);
      return;
    }
    const nextMuted = !muted;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    audioHandleRef.current?.setMuted(nextMuted);
    if (nextMuted) {
      abortActiveTurn();
      stopAllSpeechOutput();
      setVoiceState("muted");
    } else if (callState === "muted") {
      setVoiceState("listening");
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
    setVoiceState("ending");
    abortActiveTurn();
    liveRef.current.stop();
    stopAllSpeechOutput();
    audioHandleRef.current?.dispose();
    audioHandleRef.current = null;
    setMicAnalyser(null);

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

  const isLiveActive = voiceMode === "live" && live.active;
  const effectiveState: VoiceCallUiState = isLiveActive
    ? callState === "ending" || callState === "subscription_required"
      ? callState
      : live.state
    : callState;
  const effectiveMuted = isLiveActive ? live.muted : muted;
  const effectiveError = isLiveActive ? live.errorText : errorMessage;
  const effectiveCaptions = isLiveActive
    ? live.state === "speaking" && live.caption
      ? { speaker: "Scout" as const, text: live.caption }
      : live.userCaption
        ? { speaker: "You" as const, text: live.userCaption }
        : null
    : captions;
  const effectiveHaloAnalyser = isLiveActive
    ? live.state === "speaking"
      ? live.playbackAnalyser
      : live.micAnalyser
    : effectiveState === "speaking"
      ? ttsAnalyser
      : micAnalyser;
  const effectiveBottomAnalyser = isLiveActive ? live.micAnalyser : micAnalyser;

  // Keep speechRate synchronized live with Gemini Live PCM queue & respond to voice commands ("speak faster")
  React.useEffect(() => {
    liveRef.current.setSpeechRate(voicePrefs.speechRate);
  }, [voicePrefs.speechRate]);

  React.useEffect(() => {
    return subscribeScoutCommands((cmd) => {
      if (cmd.type !== "set_voice_preference") return;
      if (cmd.key === "speechRate") {
        const rate = Math.max(0.85, Math.min(1.3, Number(cmd.value) || 1));
        updateVoicePrefs({ speechRate: rate });
        liveRef.current.setSpeechRate(rate);
      } else if (cmd.key === "voiceId") {
        const val = String(cmd.value).toLowerCase();
        if (val === "aarav" || val === "aria" || val === "clara") {
          updateVoicePrefs({ voicePreset: val });
        }
      } else if (cmd.key === "noiseElimination") {
        const val = String(cmd.value).toLowerCase();
        if (val === "off" || val === "standard" || val === "shop_pro") {
          updateVoicePrefs({ noiseElimination: val });
        }
      }
      if (voicePrefsRef.current.earconsEnabled) {
        playVoiceEarcon("action");
      }
    });
  }, [updateVoicePrefs]);

  // Real live 24-tick RMS mic meter (works in BOTH Gemini Live and Fallback modes!)
  React.useEffect(() => {
    if (!settingsOpen || !effectiveBottomAnalyser) {
      setRmsTicks(0);
      return;
    }
    const buf = new Uint8Array(effectiveBottomAnalyser.frequencyBinCount);
    let rafId = 0;
    const tick = () => {
      effectiveBottomAnalyser.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const sample = ((buf[i] ?? 128) - 128) / 128;
        sumSq += sample * sample;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, buf.length));
      const lit = Math.min(24, Math.round(rms * 65));
      setRmsTicks(lit);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [settingsOpen, effectiveBottomAnalyser]);

  // Accessibility preferences synced with Settings -> Accessibility
  const [a11yPrefs, setA11yPrefs] = React.useState<A11yPreferences>(() =>
    readA11yPreferencesClient(),
  );
  React.useEffect(() => {
    const onChange = (ev: Event) => {
      const detail = (ev as CustomEvent<A11yPreferences>).detail;
      if (detail) setA11yPrefs(detail);
    };
    window.addEventListener(A11Y_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(A11Y_CHANGE_EVENT, onChange);
  }, []);

  const toggleMuteRef = React.useRef(handleToggleMute);
  toggleMuteRef.current = handleToggleMute;

  // Accessibility keyboard shortcuts: M mute, Esc close settings, Space push-to-talk
  React.useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        tag === "A"
      )
        return;
      if (ev.key === "Escape" && settingsOpen) {
        setSettingsOpen(false);
      } else if (ev.key.toLowerCase() === "m" && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        toggleMuteRef.current();
      } else if (
        ev.code === "Space" &&
        !ev.repeat &&
        a11yPrefs.voicePushToTalk &&
        !ev.ctrlKey &&
        !ev.metaKey &&
        !ev.altKey
      ) {
        ev.preventDefault();
        if (mutedRef.current) {
          toggleMuteRef.current();
        }
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (
        ev.code === "Space" &&
        a11yPrefs.voicePushToTalk &&
        !mutedRef.current
      ) {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A"
        )
          return;
        toggleMuteRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [settingsOpen, a11yPrefs.voicePushToTalk]);

  const handlePreviewVoice = async (presetId: ScoutVoicePresetId) => {
    const preset = SCOUT_VOICE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPreviewingPreset(presetId);
    try {
      const res = await fetch("/api/assistant/voice-call/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: preset.sampleLine,
          voiceName: preset.voiceName,
        }),
      });
      if (!res.ok) return;
      const bytes = await res.arrayBuffer();
      const ctx = ensurePlaybackContext();
      if (!ctx) return;
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = voicePrefs.speechRate;
      src.connect(ctx.destination);
      src.onended = () => setPreviewingPreset(null);
      src.start();
    } catch {
      setPreviewingPreset(null);
    }
  };

  const statusText: Record<VoiceCallUiState, string> = {
    connecting: "Connecting…",
    listening: "Listening…",
    thinking:
      isLiveActive && live.activeTool?.status === "running"
        ? live.activeTool.label
        : "Thinking…",
    speaking: "Speaking",
    muted: "Muted",
    ending: "Ending conversation",
    subscription_required: "Starter plan required",
    error: "Couldn't hear that",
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
      data-voice-state={effectiveState}
      data-voice-mode={voiceMode ?? "connecting"}
      className="scout-voice-stage flex min-h-0 flex-1 flex-col justify-between bg-page-bg p-4"
    >
      {/* Top Bar */}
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

      {/* Center Dual-Mode Orb: Pixelated Radial Halo around icon when Scout speaks/thinks */}
      <div
        className={cn(
          "relative z-10 my-auto flex flex-col items-center gap-2 px-4 text-center transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          settingsOpen ? "opacity-35" : "opacity-100",
        )}
      >
        <div className="scout-voice-orb-wrap">
          <div className="scout-voice-orb-halo" aria-hidden="true" />
          <ScoutVoiceWaveformHalo
            state={effectiveState}
            analyser={effectiveHaloAnalyser}
            energyRef={
              effectiveState === "speaking" ? ttsEnergyRef : micEnergyRef
            }
            size={232}
          />
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            onClick={() => {
              if (isLiveActive) {
                live.interrupt();
              } else {
                handleOrbTap();
              }
            }}
            aria-label={
              effectiveState === "speaking" || effectiveState === "thinking"
                ? "Interrupt Scout and resume listening"
                : "Send spoken question now"
            }
            data-testid="scout-voice-orb-btn"
            className="scout-voice-orb-core size-19 aspect-square shrink-0 rounded-full p-0 hover:bg-card"
          >
            <SparklesIcon
              className="size-8 text-ai"
              weight="fill"
              aria-hidden="true"
            />
          </Button>
        </div>

        <div className="mt-1 flex flex-col items-center gap-1.5">
          <div
            role="status"
            aria-live="polite"
            data-testid="scout-voice-call-status"
            className={cn(
              "flex items-center gap-2 text-label font-medium",
              effectiveState === "thinking" || effectiveState === "speaking"
                ? "text-ai"
                : "text-muted-foreground",
            )}
          >
            {effectiveState === "connecting" ||
            effectiveState === "thinking" ||
            effectiveState === "ending" ? (
              <Spinner />
            ) : null}
            <span>{statusText[effectiveState]}</span>
          </div>

          {isLiveActive &&
            live.activeTool &&
            live.activeTool.status === "done" && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                shape="pill"
                data-testid="scout-voice-action-pill"
                onClick={() => {
                  if (
                    live.activeTool?.actionType === "stage_draft" &&
                    live.activeTool.stagedPayload
                  ) {
                    onStagedChangeRef.current?.(live.activeTool.stagedPayload);
                  } else if (live.activeTool?.href) {
                    onNavigateRef.current?.(live.activeTool.href);
                  }
                }}
                className="gap-1.5 bg-badge-success text-badge-success-foreground hover:bg-badge-success/90"
              >
                <CheckCircleIcon
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{live.activeTool.label}</span>
                {(live.activeTool.href ||
                  live.activeTool.actionType === "stage_draft") && (
                  <>
                    <span>· Open</span>
                    <ArrowUpRightIcon
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                  </>
                )}
              </Button>
            )}

          {voiceMode === "fallback" && !effectiveError && (
            <span className="text-xs text-muted-foreground">
              Standard voice mode
            </span>
          )}

          <div className="min-h-10 max-w-64">
            {effectiveCaptions &&
              !effectiveError &&
              (a11yPrefs.voiceAlwaysCaptions ||
                voicePrefs.captionSize !== "off") && (
                <p
                  data-testid="scout-voice-captions"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  className={cn(
                    "line-clamp-2 text-center leading-relaxed text-muted-foreground",
                    voicePrefs.captionSize === "large"
                      ? "text-sm"
                      : "text-caption",
                  )}
                >
                  <span className="font-medium text-foreground">
                    {effectiveCaptions.speaker}:{" "}
                  </span>
                  {effectiveCaptions.text}
                </p>
              )}
          </div>
        </div>

        {effectiveError && (
          <Alert variant="error" className="max-w-sm text-left">
            <AlertDescription>{effectiveError}</AlertDescription>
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

      {/* Bottom Whisper Ambient Glow + Fluid Pixelated User Waveform (rises from bottom when YOU speak!) */}
      <div className="scout-voice-horizon" aria-hidden="true">
        <div className="scout-voice-horizon-band scout-voice-horizon-band-a" />
        <div className="scout-voice-horizon-band scout-voice-horizon-band-b" />
        <div className="scout-voice-horizon-band scout-voice-horizon-band-c" />
      </div>
      <ScoutVoiceBottomWave
        state={effectiveState}
        analyser={effectiveBottomAnalyser}
        energyRef={micEnergyRef}
      />

      {/* Unclipped Absolute-Inset Scrollable Voice Settings Overlay (Pinned Done Footer) */}
      {settingsOpen ? (
        <div
          data-testid="scout-voice-settings-sheet"
          role="dialog"
          aria-label="Scout Voice Settings"
          className="absolute inset-3 z-40 flex max-h-full flex-col overflow-hidden rounded-frame bg-card shadow-popover transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          {/* Fixed Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
            <div className="flex flex-col">
              <h3 className="text-sm font-semibold tracking-tight text-foreground">
                Scout Voice Settings
              </h3>
              <span className="text-xs text-muted-foreground">
                {activePreset.name} · {voicePrefs.speechRate}× ·{" "}
                {voicePrefs.noiseElimination === "shop_pro"
                  ? "Shop Pro filter"
                  : voicePrefs.noiseElimination === "standard"
                    ? "Standard filter"
                    : "Filter off"}
              </span>
            </div>
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label="Close voice settings"
              onClick={() => setSettingsOpen(false)}
              className="size-7 rounded-full"
            >
              <XIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Scrollable Settings Body */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3">
            {/* 3 Voice & Accent Presets */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-foreground">
                Voice &amp; accent
              </span>
              <div className="flex flex-col gap-1.5">
                {SCOUT_VOICE_PRESETS.map((preset) => {
                  const selected = voicePrefs.voicePreset === preset.id;
                  return (
                    <div
                      key={preset.id}
                      onClick={() =>
                        updateVoicePrefs({ voicePreset: preset.id })
                      }
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 transition-colors",
                        selected
                          ? "bg-primary/5 ring-2 ring-primary"
                          : "bg-surface-secondary hover:bg-surface-hover",
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="text-xs font-semibold text-foreground">
                          {preset.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {preset.subtitle}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={previewingPreset !== null}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handlePreviewVoice(preset.id);
                        }}
                        className="h-6 shrink-0 px-2 text-xs"
                      >
                        {previewingPreset === preset.id
                          ? "Playing…"
                          : "Preview"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Speaking Pace */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                Speaking pace
              </span>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-surface-secondary p-0.5">
                {[0.85, 1, 1.15, 1.3].map((rate) => (
                  <Button
                    key={rate}
                    type="button"
                    size="sm"
                    variant={
                      voicePrefs.speechRate === rate ? "secondary" : "tertiary"
                    }
                    onClick={() => updateVoicePrefs({ speechRate: rate })}
                    className="h-7 px-1 text-xs tabular-nums"
                  >
                    {rate}×
                  </Button>
                ))}
              </div>
            </div>

            {/* Live 24-Tick Segmented RMS Mic Meter */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                Live audio input level
              </span>
              <div
                aria-label="Live microphone level meter"
                className="flex h-5 items-center gap-0.5 rounded-md bg-surface-secondary px-2"
              >
                {Array.from({ length: 24 }, (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2.5 flex-1 rounded-xs transition-colors duration-75",
                      idx < rmsTicks
                        ? idx > 18
                          ? "bg-warning"
                          : "bg-primary"
                        : "bg-border",
                    )}
                  />
                ))}
              </div>
            </div>

            {/* Background Noise Elimination */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                Background noise elimination
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-secondary p-0.5">
                {(
                  [
                    { id: "off", label: "Off" },
                    { id: "standard", label: "Standard" },
                    { id: "shop_pro", label: "Shop Pro" },
                  ] as Array<{ id: NoiseEliminationMode; label: string }>
                ).map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={
                      voicePrefs.noiseElimination === opt.id
                        ? "secondary"
                        : "tertiary"
                    }
                    onClick={() =>
                      updateVoicePrefs({ noiseElimination: opt.id })
                    }
                    className="h-7 px-1 text-xs"
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                Shop Pro cuts 50Hz fan/AC hum and boosts speech clarity.
              </span>
            </div>

            {/* Microphone Device */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-foreground">
                Microphone input
              </span>
              <RadioGroup
                value={selectedDeviceId}
                onValueChange={(val) => {
                  if (typeof val === "string") void handleDeviceChange(val);
                }}
              >
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-foreground">
                  <RadioGroupItem value="default" />
                  <span>System default</span>
                </label>
                {devices.map((dev) => (
                  <label
                    key={dev.deviceId}
                    className="flex cursor-pointer items-center gap-2.5 text-xs text-foreground"
                  >
                    <RadioGroupItem value={dev.deviceId} />
                    <span className="truncate">{dev.label}</span>
                  </label>
                ))}
              </RadioGroup>
            </div>

            {/* Language & Script */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-foreground">
                Language &amp; script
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
                    className="flex cursor-pointer items-start gap-2.5 text-xs text-foreground"
                  >
                    <RadioGroupItem value={opt.value} className="mt-0.5" />
                    <span className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {opt.label}
                      </span>
                      <span className="text-muted-foreground">
                        {opt.description}
                      </span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </div>

            {/* Accessibility & Co-Pilot Controls */}
            <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3">
              <span className="text-xs font-semibold text-foreground">
                Co-pilot &amp; accessibility
              </span>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>Auto-open &amp; live-fill forms</span>
                <Switch
                  checked={voicePrefs.autoOpenForms}
                  onCheckedChange={(v) =>
                    updateVoicePrefs({ autoOpenForms: Boolean(v) })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>Allow barge-in interruption</span>
                <Switch
                  checked={voicePrefs.bargeInEnabled}
                  onCheckedChange={(v) =>
                    updateVoicePrefs({ bargeInEnabled: Boolean(v) })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>Extended pause patience (2.2s)</span>
                <Switch
                  checked={voicePrefs.extendedPatience}
                  onCheckedChange={(v) =>
                    updateVoicePrefs({ extendedPatience: Boolean(v) })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>Audio cues &amp; chimes</span>
                <Switch
                  checked={voicePrefs.earconsEnabled}
                  onCheckedChange={(v) =>
                    updateVoicePrefs({ earconsEnabled: Boolean(v) })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>High-contrast waveform</span>
                <Switch
                  checked={voicePrefs.highContrastWave}
                  onCheckedChange={(v) =>
                    updateVoicePrefs({ highContrastWave: Boolean(v) })
                  }
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">
                  Live captions
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-secondary p-0.5">
                  {(["off", "standard", "large"] as VoiceCaptionSize[]).map(
                    (sz) => (
                      <Button
                        key={sz}
                        type="button"
                        size="sm"
                        variant={
                          voicePrefs.captionSize === sz
                            ? "secondary"
                            : "tertiary"
                        }
                        onClick={() => updateVoicePrefs({ captionSize: sz })}
                        className="h-6 text-xs capitalize"
                      >
                        {sz}
                      </Button>
                    ),
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">
                  Sensitivity
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-secondary p-0.5">
                  {(["low", "balanced", "high"] as VadSensitivity[]).map(
                    (sens) => (
                      <Button
                        key={sens}
                        type="button"
                        size="sm"
                        variant={
                          voicePrefs.vadSensitivity === sens
                            ? "secondary"
                            : "tertiary"
                        }
                        onClick={() =>
                          updateVoicePrefs({ vadSensitivity: sens })
                        }
                        className="h-6 text-xs capitalize"
                      >
                        {sens}
                      </Button>
                    ),
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">
                  Interaction mode
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-secondary p-0.5">
                  {(
                    [
                      { id: "hands_free", label: "Hands-free" },
                      { id: "push_to_talk", label: "Push-to-talk" },
                    ] as Array<{ id: VoiceInteractionMode; label: string }>
                  ).map((m) => (
                    <Button
                      key={m.id}
                      type="button"
                      size="sm"
                      variant={
                        voicePrefs.interactionMode === m.id
                          ? "secondary"
                          : "tertiary"
                      }
                      onClick={() =>
                        updateVoicePrefs({ interactionMode: m.id })
                      }
                      className="h-6 text-xs"
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
              <InfoIcon
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                Voice call creates reviewable drafts — nothing is auto-posted.
                Shortcuts: M mute · Esc close settings.
              </span>
            </div>
          </div>

          {/* Pinned Bottom Footer — NEVER clips at any viewport height */}
          <div className="shrink-0 border-t border-border bg-card px-4 py-3">
            <Button
              type="button"
              variant="primary"
              className="w-full"
              onClick={() => setSettingsOpen(false)}
            >
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative z-20 flex items-center justify-center gap-6 pb-3 pt-2">
          <Button
            type="button"
            size="icon"
            variant={effectiveMuted ? "primary" : "secondary"}
            tone={effectiveMuted ? "critical" : "auto"}
            aria-label={
              effectiveMuted ? "Unmute microphone" : "Mute microphone"
            }
            data-testid="scout-voice-mute-btn"
            onClick={handleToggleMute}
            className="size-12 rounded-full"
          >
            {effectiveMuted ? (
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
            disabled={effectiveState === "ending"}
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
