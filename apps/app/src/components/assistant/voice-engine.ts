"use client";

import {
  ROLLING_WAVEFORM_BAR_COUNT,
  createEmptyWaveform,
  normalizeDictationOutput,
  pushWaveformSample,
  type VoiceScriptPreference,
} from "./dictation-session";

export const VOICE_DEVICE_STORAGE_KEY = "coridawn.scout.voiceDeviceId";
export const VOICE_SCRIPT_STORAGE_KEY = "coridawn.scout.voiceScript";
export const VOICE_PREFS_STORAGE_KEY = "coridawn.scout.voicePrefs";

export type ScoutVoicePresetId = "aarav" | "aria" | "clara";
export type NoiseEliminationMode = "off" | "standard" | "shop_pro";
export type VadSensitivity = "low" | "balanced" | "high";
export type VoiceInteractionMode = "hands_free" | "push_to_talk";
export type VoiceCaptionSize = "off" | "standard" | "large";

export interface ScoutVoicePreset {
  id: ScoutVoicePresetId;
  name: string;
  subtitle: string;
  voiceName: "Puck" | "Kore" | "Aoede";
  accentPrompt: string;
  sampleLine: string;
}

export const SCOUT_VOICE_PRESETS: readonly ScoutVoicePreset[] = [
  {
    id: "aarav",
    name: "Aarav",
    subtitle: "Indian English & Hinglish · Warm Co-Pilot",
    voiceName: "Puck",
    accentPrompt:
      "Speak with a warm, natural Indian business English and Hinglish cadence.",
    sampleLine:
      "Namaste! I am Aarav, ready to check your GST, stock, and invoices.",
  },
  {
    id: "aria",
    name: "Aria",
    subtitle: "Clear Global English · Crisp & Fast",
    voiceName: "Kore",
    accentPrompt:
      "Speak in crisp, neutral international English at a brisk, helpful pace.",
    sampleLine: "Hello! I am Aria, your fast real-time accounting co-pilot.",
  },
  {
    id: "clara",
    name: "Clara",
    subtitle: "British Executive · Calm Advisory",
    voiceName: "Aoede",
    accentPrompt:
      "Speak with a calm, composed British executive advisory tone suited for CA reviews.",
    sampleLine:
      "Good afternoon. I am Clara, ready to review your books and reports.",
  },
] as const;

export interface ScoutVoicePrefs {
  voicePreset: ScoutVoicePresetId;
  speechRate: number;
  noiseElimination: NoiseEliminationMode;
  vadSensitivity: VadSensitivity;
  bargeInEnabled: boolean;
  interactionMode: VoiceInteractionMode;
  autoOpenForms: boolean;
  captionSize: VoiceCaptionSize;
  extendedPatience: boolean;
  earconsEnabled: boolean;
  highContrastWave: boolean;
}

export const DEFAULT_SCOUT_VOICE_PREFS: ScoutVoicePrefs = {
  voicePreset: "aarav",
  speechRate: 1,
  noiseElimination: "standard",
  vadSensitivity: "balanced",
  bargeInEnabled: true,
  interactionMode: "hands_free",
  autoOpenForms: true,
  captionSize: "standard",
  extendedPatience: false,
  earconsEnabled: true,
  highContrastWave: false,
};

export function getSavedScoutVoicePrefs(): ScoutVoicePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_SCOUT_VOICE_PREFS };
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SCOUT_VOICE_PREFS };
    const parsed = JSON.parse(raw) as Partial<ScoutVoicePrefs>;
    return { ...DEFAULT_SCOUT_VOICE_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_SCOUT_VOICE_PREFS };
  }
}

export function saveScoutVoicePrefs(prefs: ScoutVoicePrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota / privacy mode restrictions.
  }
}

/**
 * Builds a Web Audio DSP noise-elimination chain:
 * - "off" / "standard": pass-through (WebRTC handles standard suppression)
 * - "shop_pro": HighPass(85Hz) -> Notch(50Hz mains hum) -> Peaking(3.8kHz +3dB presence) -> DynamicsCompressor
 */
export function attachNoiseEliminationChain(
  ctx: AudioContext,
  source: AudioNode,
  mode: NoiseEliminationMode,
): AudioNode {
  if (mode !== "shop_pro") {
    return source;
  }
  const highPass = ctx.createBiquadFilter();
  highPass.type = "highpass";
  highPass.frequency.value = 85;
  highPass.Q.value = 0.707;

  const notch = ctx.createBiquadFilter();
  notch.type = "notch";
  notch.frequency.value = 50;
  notch.Q.value = 10;

  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3800;
  presence.Q.value = 1.2;
  presence.gain.value = 3;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.14;

  source.connect(highPass);
  highPass.connect(notch);
  notch.connect(presence);
  presence.connect(compressor);
  return compressor;
}

/**
 * Subtle synthesized earcon for ready / action-applied / error cues.
 */
export function playVoiceEarcon(kind: "ready" | "action" | "error"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const now = ctx.currentTime;
    if (kind === "ready") {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.09);
    } else if (kind === "action") {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Ignore autoplay/audio-device errors.
  }
}

export interface AudioFrequencyBands {
  energy: number; // 0..1 overall gated speech level
  bass: number; // 0..1 (~85–320 Hz fundamental voice warmth)
  mid: number; // 0..1 (~320–2400 Hz vowel/syllable core)
  treble: number; // 0..1 (~2400–7000 Hz consonants/sibilants)
  isSpeech: boolean;
}

export interface AudioInputDeviceOption {
  deviceId: string;
  label: string;
}

export function getSavedVoiceDeviceId(): string {
  if (typeof window === "undefined") return "default";
  try {
    return window.localStorage.getItem(VOICE_DEVICE_STORAGE_KEY) || "default";
  } catch {
    return "default";
  }
}

export function saveVoiceDeviceId(deviceId: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!deviceId || deviceId === "default") {
      window.localStorage.removeItem(VOICE_DEVICE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VOICE_DEVICE_STORAGE_KEY, deviceId);
    }
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function getSavedVoiceScriptPreference(): VoiceScriptPreference {
  if (typeof window === "undefined") return "hinglish";
  try {
    const val = window.localStorage.getItem(VOICE_SCRIPT_STORAGE_KEY);
    if (val === "devanagari" || val === "auto" || val === "hinglish") {
      return val;
    }
  } catch {
    // ignore
  }
  return "hinglish";
}

export function saveVoiceScriptPreference(pref: VoiceScriptPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_SCRIPT_STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

export async function listAudioInputDevices(): Promise<
  AudioInputDeviceOption[]
> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return [];
  }
  const devices = await navigator.mediaDevices
    .enumerateDevices()
    .catch(() => []);
  return devices
    .filter((d) => d.kind === "audioinput")
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label.trim() || `Microphone ${idx + 1}`,
    }));
}

/**
 * Builds a low-overhead speech-optimized DSP chain:
 * Mic -> HighPass(85Hz hum cut) -> LowPass(7500Hz hiss cut) -> Compressor -> AnalyserNode.
 * Tracks an adaptive noise floor so fan/AC hum never keeps the waveform or VAD triggered.
 */
export function createSpeechDspPipeline(
  ctx: AudioContext,
  stream: MediaStream,
): {
  analyser: AnalyserNode;
  processedStream: MediaStream;
  sampleBands: () => AudioFrequencyBands;
  dispose: () => void;
} {
  const source = ctx.createMediaStreamSource(stream);

  const highPass = ctx.createBiquadFilter();
  highPass.type = "highpass";
  highPass.frequency.value = 85;
  highPass.Q.value = 0.707;

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = "lowpass";
  lowPass.frequency.value = 7500;
  lowPass.Q.value = 0.707;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.14;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;

  const dest = ctx.createMediaStreamDestination();

  source.connect(highPass);
  highPass.connect(lowPass);
  lowPass.connect(compressor);
  compressor.connect(analyser);
  compressor.connect(dest);

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  const binHz = ctx.sampleRate / analyser.fftSize;

  let noiseFloor = 0.04;
  let smoothEnergy = 0;

  const bandAvg = (minHz: number, maxHz: number): number => {
    const start = Math.max(0, Math.floor(minHz / binHz));
    const end = Math.min(freqData.length - 1, Math.ceil(maxHz / binHz));
    if (end <= start) return 0;
    let sum = 0;
    for (let i = start; i <= end; i++) sum += freqData[i] ?? 0;
    return sum / ((end - start + 1) * 255);
  };

  const sampleBands = (): AudioFrequencyBands => {
    analyser.getByteFrequencyData(freqData);
    const rawBass = bandAvg(85, 320);
    const rawMid = bandAvg(320, 2400);
    const rawTreble = bandAvg(2400, 7000);
    const rawEnergy = rawBass * 0.25 + rawMid * 0.55 + rawTreble * 0.2;

    if (rawEnergy < noiseFloor) {
      noiseFloor = noiseFloor * 0.9 + rawEnergy * 0.1;
    } else if (rawEnergy < noiseFloor + 0.06) {
      noiseFloor = noiseFloor * 0.992 + rawEnergy * 0.008;
    }

    const gated = Math.max(
      0,
      (rawEnergy - noiseFloor * 1.35) / Math.max(0.18, 1 - noiseFloor),
    );
    const clamped = Math.min(1, gated * 1.45);
    smoothEnergy = smoothEnergy * 0.55 + clamped * 0.45;

    const gateScale = smoothEnergy > 0.03 ? 1 : 0.15;
    return {
      energy: smoothEnergy,
      bass: Math.min(1, rawBass * 1.55 * gateScale),
      mid: Math.min(1, rawMid * 1.65 * gateScale),
      treble: Math.min(1, rawTreble * 1.8 * gateScale),
      isSpeech: smoothEnergy > 0.09,
    };
  };

  return {
    analyser,
    processedStream: dest.stream,
    sampleBands,
    dispose: () => {
      source.disconnect();
      highPass.disconnect();
      lowPass.disconnect();
      compressor.disconnect();
      analyser.disconnect();
    },
  };
}

/**
 * Web Audio DSP noise-suppressed capture pipeline with Speech-band VAD,
 * rolling 56-bar waveform history, instant interim preview, and AI prompt structuring.
 */
export interface VoiceEngineCallbacks {
  onLevel?: (rmsLevel: number) => void;
  onWaveform?: (bars: number[]) => void;
  onBands?: (bands: AudioFrequencyBands) => void;
  onInterimText?: (text: string) => void;
  onFinalText?: (text: string) => void;
  onStateChange?: (
    state: "idle" | "connecting" | "listening" | "processing",
  ) => void;
  onError?: (message: string) => void;
}

export interface VoiceCaptureHandle {
  stop: () => Promise<void>;
  cancel: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [idx: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function mergeRecognitionSegments(segments: string[], raw: string): void {
  const segment = normalizeWhitespace(raw);
  if (!segment) return;
  const previous = segments.at(-1) ?? "";
  const previousText = normalizeWhitespace(segments.join(" "));
  if (
    previousText &&
    previousText.toLowerCase().includes(segment.toLowerCase())
  ) {
    return;
  }
  if (previous && segment.toLowerCase().startsWith(previous.toLowerCase())) {
    segments[segments.length - 1] = segment;
    return;
  }
  if (previous) {
    const maxOverlap = Math.min(previous.length, segment.length);
    for (let size = maxOverlap; size > 0; size--) {
      if (
        previous.slice(-size).toLowerCase() ===
        segment.slice(0, size).toLowerCase()
      ) {
        segments[segments.length - 1] = `${previous}${segment.slice(size)}`;
        return;
      }
    }
  }
  segments.push(segment);
}

function playSynthesizedChime(kind: "start" | "end"): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;
  const context = new AudioCtx();
  const now = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
  gain.connect(context.destination);

  const frequencies = kind === "start" ? [520, 780] : [660, 440];
  frequencies.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now + index * 0.11);
    oscillator.connect(gain);
    oscillator.start(now + index * 0.11);
    oscillator.stop(now + index * 0.11 + 0.13);
  });
  window.setTimeout(() => {
    if (context.state !== "closed") void context.close().catch(() => {});
  }, 320);
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor():
  (new () => SpeechRecognitionInstance) | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ??
    (
      window as unknown as {
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).webkitSpeechRecognition
  );
}

async function openMicStream(deviceId?: string): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    sampleRate: 16000,
    ...(deviceId && deviceId !== "default"
      ? { deviceId: { exact: deviceId } }
      : {}),
  };

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
    });
  } catch (error) {
    if (
      error instanceof DOMException &&
      error.name === "OverconstrainedError"
    ) {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    }
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      throw new Error(
        "Microphone permission was denied. Allow microphone access and try again.",
        { cause: error },
      );
    }
    throw error;
  }
}

export async function startNoiseResilientVoiceCapture(options: {
  language?: "en-IN" | "hi-IN";
  deviceId?: string;
  scriptPreference?: VoiceScriptPreference;
  autoSendOnSilence?: boolean;
  onTranscribeAudio: (blob: Blob, interimHint?: string) => Promise<string>;
  callbacks: VoiceEngineCallbacks;
}): Promise<VoiceCaptureHandle> {
  const { callbacks } = options;
  const scriptPreference: VoiceScriptPreference =
    options.scriptPreference ?? "hinglish";
  const resolvedDeviceId = options.deviceId ?? getSavedVoiceDeviceId();

  callbacks.onStateChange?.("connecting");

  let stream: MediaStream;
  try {
    stream = await openMicStream(resolvedDeviceId);
  } catch (err) {
    callbacks.onStateChange?.("idle");
    throw err;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = new AudioCtx();
  callbacks.onStateChange?.("listening");

  const dsp = createSpeechDspPipeline(audioCtx, stream);

  const recorderMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : "audio/webm";
  const recorder = new MediaRecorder(dsp.processedStream, {
    mimeType: recorderMime,
  });
  const chunks: Blob[] = [];
  let speechDetected = false;
  let lastSpeechAt = Date.now();
  const sessionStartedAt = Date.now();
  let stopped = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const committedSegments: string[] = [];
  let activeInterim = "";
  let recognition: SpeechRecognitionInstance | null = null;
  const SpeechCtor = getSpeechRecognitionCtor();

  if (SpeechCtor) {
    try {
      recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = options.language ?? "en-IN";
      recognition.onresult = (ev) => {
        let interim = "";
        let finalized = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          const text = r?.[0]?.transcript ?? "";
          if (r?.isFinal) finalized += ` ${text}`;
          else interim += ` ${text}`;
        }
        if (finalized.trim()) {
          mergeRecognitionSegments(committedSegments, finalized);
        }
        activeInterim = normalizeWhitespace(interim);
        const rawCombined = normalizeWhitespace(
          `${committedSegments.join(" ")} ${activeInterim}`,
        );
        if (rawCombined) {
          const preview =
            scriptPreference === "devanagari"
              ? rawCombined
              : normalizeDictationOutput(rawCombined, scriptPreference);
          callbacks.onInterimText?.(preview);
        }
      };
      recognition.onerror = () => {};
      recognition.start();
    } catch {
      recognition = null;
    }
  }

  recorder.start(250);
  playSynthesizedChime("start");

  let waveformBuffer = createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT);
  let lastWavePushAt = 0;
  let rafId = 0;

  let cleanedUp = false;
  const cleanupMedia = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    cancelAnimationFrame(rafId);
    try {
      recognition?.stop();
    } catch {
      // SpeechRecognition may already be inactive
    }
    dsp.dispose();
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (audioCtx.state !== "closed") {
      void audioCtx.close().catch(() => {});
    }
  };

  const stopAndTranscribe = async () => {
    if (stopped) return;
    stopped = true;
    playSynthesizedChime("end");
    callbacks.onStateChange?.("processing");

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      if (recorder.state !== "inactive") {
        recorder.stop();
      } else {
        resolve();
      }
    });

    cleanupMedia();

    const blob = new Blob(chunks, { type: recorderMime });
    const liveHint = normalizeWhitespace(
      `${committedSegments.join(" ")} ${activeInterim}`,
    );
    let transcript = "";
    if ((speechDetected && blob.size > 1200) || liveHint.length > 0) {
      try {
        transcript = (await options.onTranscribeAudio(blob, liveHint)).trim();
      } catch {
        transcript = "";
      }
    }

    const fallbackClean = liveHint
      ? normalizeDictationOutput(liveHint, scriptPreference)
      : "";
    const finalText = transcript || fallbackClean;

    callbacks.onLevel?.(0);
    callbacks.onWaveform?.(createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT));
    callbacks.onStateChange?.("idle");
    if (finalText) {
      callbacks.onFinalText?.(finalText);
    } else if (!speechDetected) {
      callbacks.onError?.("No speech detected above background noise.");
    }
  };

  const monitorVad = () => {
    if (stopped) return;
    const bands = dsp.sampleBands();
    callbacks.onBands?.(bands);
    callbacks.onLevel?.(bands.energy);

    const now = Date.now();
    if (now - lastWavePushAt >= 44) {
      lastWavePushAt = now;
      waveformBuffer = pushWaveformSample(
        waveformBuffer,
        bands.energy,
        ROLLING_WAVEFORM_BAR_COUNT,
      );
      callbacks.onWaveform?.(waveformBuffer);
    }

    if (bands.isSpeech) {
      speechDetected = true;
      lastSpeechAt = now;
    }
    const silenceExceeded = now - lastSpeechAt >= 8_000;
    const maxDurationExceeded = now - sessionStartedAt >= 60_000;
    if (silenceExceeded || maxDurationExceeded) {
      void stopAndTranscribe();
      return;
    }
    rafId = requestAnimationFrame(monitorVad);
  };

  rafId = requestAnimationFrame(monitorVad);

  return {
    stop: stopAndTranscribe,
    cancel: () => {
      if (stopped) return;
      stopped = true;
      playSynthesizedChime("end");
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      cleanupMedia();
      callbacks.onLevel?.(0);
      callbacks.onWaveform?.(createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT));
      callbacks.onStateChange?.("idle");
    },
  };
}

export interface VoiceCallAudioHandle {
  analyser: AnalyserNode;
  setMuted: (muted: boolean) => void;
  setAssistantSpeaking: (speaking: boolean) => void;
  setProcessing: (processing: boolean) => void;
  resetTranscriptBuffers: () => void;
  consumeAudioClip: () => Promise<Blob | null>;
  dispose: () => void;
}

/**
 * Hands-free turn-based audio loop for Scout Voice Call:
 * - Resumes AudioContext automatically (prevents suspended all-zero FFT deadlock).
 * - Dual-signal end-of-turn: emits live Web Speech transcripts immediately via `onTranscript`
 *   AND runs adaptive DSP VAD (400ms ambient noise calibration + 1300ms silence flush).
 * - Exposes live `AnalyserNode` for the bottom-edge user pixelated waveform.
 * - Detects sustained user barge-in while Scout is speaking so calls feel natural.
 */
export async function startScoutVoiceCallAudio(options: {
  deviceId?: string;
  language?: "en-IN" | "hi-IN";
  scriptPreference?: VoiceScriptPreference;
  onBands: (bands: AudioFrequencyBands) => void;
  onTranscript?: (fullText: string, isFinal: boolean) => void;
  onSpeechStart?: () => void;
  onBargeIn?: () => void;
  onUtterance: (blob: Blob, interimHint: string) => Promise<void> | void;
  onError?: (msg: string) => void;
}): Promise<VoiceCallAudioHandle> {
  const resolvedDeviceId = options.deviceId ?? getSavedVoiceDeviceId();
  const scriptPref: VoiceScriptPreference =
    options.scriptPreference ?? "hinglish";
  const stream = await openMicStream(resolvedDeviceId);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  const resumeOnGesture = () => {
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", resumeOnGesture, { passive: true });
  window.addEventListener("keydown", resumeOnGesture, { passive: true });

  const dsp = createSpeechDspPipeline(audioCtx, stream);

  const recorderMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : "audio/webm";

  let disposed = false;
  let muted = false;
  let assistantSpeaking = false;
  let processingTurn = false;
  let recordingSpeech = false;
  let speechStartAt = 0;
  let lastSpeechAt = 0;
  let bargeInStartAt = 0;
  const bootedAt = Date.now();
  let ambientSum = 0;
  let ambientCount = 0;
  let calibratedFloor = 0.04;

  let activeRecorder: MediaRecorder | null = null;
  let activeChunks: Blob[] = [];
  let committedSegments: string[] = [];
  let activeInterim = "";
  let recognition: SpeechRecognitionInstance | null = null;

  const resetTranscriptBuffers = () => {
    committedSegments = [];
    activeInterim = "";
  };

  const stopRecorderAndSnapshot = async (): Promise<Blob | null> => {
    const rec = activeRecorder;
    activeRecorder = null;
    recordingSpeech = false;
    const chunksSnapshot = activeChunks;
    activeChunks = [];
    if (rec && rec.state !== "inactive") {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });
    }
    if (chunksSnapshot.length === 0) return null;
    return new Blob(chunksSnapshot, { type: recorderMime });
  };

  const startRecognition = () => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor || recognition || disposed || muted) return;
    try {
      const rec = new SpeechCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = options.language ?? "en-IN";
      rec.onresult = (ev) => {
        if (muted || assistantSpeaking || processingTurn) return;
        let interim = "";
        let finalized = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          const text = r?.[0]?.transcript ?? "";
          if (r?.isFinal) finalized += ` ${text}`;
          else interim += ` ${text}`;
        }
        if (finalized.trim()) {
          mergeRecognitionSegments(committedSegments, finalized);
        }
        activeInterim = normalizeWhitespace(interim);
        const combined = normalizeWhitespace(
          `${committedSegments.join(" ")} ${activeInterim}`,
        );
        if (combined) {
          lastSpeechAt = Date.now();
          if (!recordingSpeech) {
            beginUtteranceCapture();
          }
          const normalized = normalizeDictationOutput(combined, scriptPref);
          options.onTranscript?.(
            normalized || combined,
            Boolean(finalized.trim() && !activeInterim),
          );
        }
      };
      rec.onerror = () => {};
      rec.onend = () => {
        recognition = null;
        if (!disposed && !muted) {
          window.setTimeout(() => startRecognition(), 180);
        }
      };
      rec.start();
      recognition = rec;
    } catch {
      recognition = null;
    }
  };

  const stopRecognition = () => {
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    recognition = null;
  };

  startRecognition();

  const beginUtteranceCapture = () => {
    if (recordingSpeech || disposed || muted) return;
    recordingSpeech = true;
    speechStartAt = Date.now();
    lastSpeechAt = speechStartAt;
    activeChunks = [];
    try {
      const rec = new MediaRecorder(dsp.processedStream, {
        mimeType: recorderMime,
      });
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) activeChunks.push(ev.data);
      };
      rec.start(200);
      activeRecorder = rec;
      options.onSpeechStart?.();
    } catch (err) {
      recordingSpeech = false;
      activeRecorder = null;
      options.onError?.(
        err instanceof Error ? err.message : "Could not record audio clip.",
      );
    }
  };

  const finishUtteranceCapture = async () => {
    if (!recordingSpeech) return;
    const hintRaw = normalizeWhitespace(
      `${committedSegments.join(" ")} ${activeInterim}`,
    );
    resetTranscriptBuffers();
    const blob = await stopRecorderAndSnapshot();
    if (disposed || muted || processingTurn) return;
    const hint = hintRaw ? normalizeDictationOutput(hintRaw, scriptPref) : "";
    if ((!blob || blob.size < 1600) && !hint) return;
    await options.onUtterance(
      blob ?? new Blob([], { type: recorderMime }),
      hint,
    );
  };

  let rafId = 0;
  const tick = () => {
    if (disposed) return;

    const bands = dsp.sampleBands();
    const now = Date.now();

    // Calibrate ambient noise floor over the first 400ms (fan/AC safe)
    if (now - bootedAt < 400 && !muted) {
      ambientSum += bands.energy;
      ambientCount += 1;
      calibratedFloor = Math.min(0.25, ambientSum / ambientCount);
    } else if (
      !recordingSpeech &&
      !assistantSpeaking &&
      !muted &&
      bands.energy < calibratedFloor + 0.03
    ) {
      calibratedFloor = calibratedFloor * 0.992 + bands.energy * 0.008;
    }

    if (muted) {
      options.onBands({
        energy: 0,
        bass: 0,
        mid: 0,
        treble: 0,
        isSpeech: false,
      });
    } else if (!assistantSpeaking) {
      options.onBands(bands);
    }

    const speechDetected =
      bands.isSpeech || bands.energy > calibratedFloor + 0.035;

    if (!muted) {
      if (assistantSpeaking) {
        if (bands.energy > Math.max(0.22, calibratedFloor + 0.14)) {
          if (bargeInStartAt === 0) bargeInStartAt = now;
          if (now - bargeInStartAt >= 280) {
            bargeInStartAt = 0;
            assistantSpeaking = false;
            options.onBargeIn?.();
          }
        } else {
          bargeInStartAt = 0;
        }
      } else if (!processingTurn) {
        const hasTranscript = Boolean(
          committedSegments.length > 0 || activeInterim,
        );
        if (speechDetected) {
          if (!recordingSpeech) {
            beginUtteranceCapture();
          } else {
            lastSpeechAt = now;
          }
        } else if (recordingSpeech) {
          const silenceMs = now - lastSpeechAt;
          const totalMs = now - speechStartAt;
          if (
            (silenceMs >= 1300 && (totalMs >= 450 || hasTranscript)) ||
            totalMs >= 20_000
          ) {
            void finishUtteranceCapture();
          }
        }
      }
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    analyser: dsp.analyser,
    resetTranscriptBuffers,
    consumeAudioClip: stopRecorderAndSnapshot,
    setMuted: (nextMuted: boolean) => {
      muted = nextMuted;
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
      if (nextMuted) {
        resetTranscriptBuffers();
        if (activeRecorder && activeRecorder.state !== "inactive") {
          activeRecorder.stop();
        }
        recordingSpeech = false;
        activeRecorder = null;
        stopRecognition();
      } else {
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
        startRecognition();
      }
    },
    setAssistantSpeaking: (speaking: boolean) => {
      assistantSpeaking = speaking;
      bargeInStartAt = 0;
      if (speaking && recordingSpeech) {
        if (activeRecorder && activeRecorder.state !== "inactive") {
          activeRecorder.stop();
        }
        recordingSpeech = false;
        activeRecorder = null;
      }
    },
    setProcessing: (processing: boolean) => {
      processingTurn = processing;
      if (!processing && !muted) {
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
      }
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointerdown", resumeOnGesture);
      window.removeEventListener("keydown", resumeOnGesture);
      stopRecognition();
      if (activeRecorder && activeRecorder.state !== "inactive") {
        activeRecorder.stop();
      }
      dsp.dispose();
      for (const track of stream.getTracks()) {
        track.stop();
      }
      if (audioCtx.state !== "closed") {
        void audioCtx.close().catch(() => {});
      }
    },
  };
}
