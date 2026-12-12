"use client";

/**
 * Web Audio DSP noise-suppressed capture pipeline with Speech-band VAD & live RMS meter
 * paired with instant Web Speech interim preview + high-accuracy Gemini audio pass.
 */
export interface VoiceEngineCallbacks {
  onLevel?: (rmsLevel: number) => void;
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

function _mergeRecognitionSegment(previous: string, candidate: string): string {
  const left = normalizeWhitespace(previous);
  const right = normalizeWhitespace(candidate);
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
  return normalizeWhitespace(`${left} ${right}`);
}

function playSynthesizedChime(kind: "start" | "end"): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  start: () => void;
  stop: () => void;
}

export async function startNoiseResilientVoiceCapture(options: {
  language?: "en-IN" | "hi-IN";
  autoSendOnSilence?: boolean;
  onTranscribeAudio: (blob: Blob) => Promise<string>;
  callbacks: VoiceEngineCallbacks;
}): Promise<VoiceCaptureHandle> {
  const { callbacks } = options;
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  callbacks.onStateChange?.("connecting");

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
  } catch (error) {
    callbacks.onStateChange?.("idle");
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      throw new Error("Microphone permission was denied. Allow microphone access and try again.", { cause: error });
    }
    throw error;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = new AudioCtx();
  callbacks.onStateChange?.("listening");
  const source = audioCtx.createMediaStreamSource(stream);

  // 90 Hz high-pass kills ceiling fan, AC hum & shop traffic rumble
  const highPass = audioCtx.createBiquadFilter();
  highPass.type = "highpass";
  highPass.frequency.value = 90;
  highPass.Q.value = 0.7;

  // Gentle dynamics compressor evens soft vs loud speech
  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 20;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;

  void fetch("/api/ai/speech/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  }).catch(() => {});

  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.75;

  const dest = audioCtx.createMediaStreamDestination();
  source.connect(highPass);
  highPass.connect(compressor);
  compressor.connect(analyser);
  compressor.connect(dest);

  const recorderMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : "audio/webm";
  const recorder = new MediaRecorder(dest.stream, { mimeType: recorderMime });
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
  const SpeechCtor =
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
    ).webkitSpeechRecognition;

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
          const segment = normalizeWhitespace(finalized);
          const previous = committedSegments.at(-1) ?? "";
          const previousText = normalizeWhitespace(committedSegments.join(" "));
          if (previousText && previousText.toLowerCase().includes(segment.toLowerCase())) {
            // Ignore a repeated cumulative result that is already contained.
          } else if (previous && segment.toLowerCase().startsWith(previous.toLowerCase())) {
            committedSegments[committedSegments.length - 1] = segment;
          } else if (previous) {
            let appended = false;
            const maxOverlap = Math.min(previous.length, segment.length);
            for (let size = maxOverlap; size > 0; size--) {
              if (previous.slice(-size).toLowerCase() === segment.slice(0, size).toLowerCase()) {
                committedSegments[committedSegments.length - 1] = `${previous}${segment.slice(size)}`;
                appended = true;
                break;
              }
            }
            if (!appended) committedSegments.push(segment);
          } else {
            committedSegments.push(segment);
          }
        }
        activeInterim = normalizeWhitespace(interim);
        const combined = normalizeWhitespace(`${committedSegments.join(" ")} ${activeInterim}`);
        if (combined) callbacks.onInterimText?.(combined);
      };
      recognition.onerror = () => {};
      recognition.start();
    } catch {
      recognition = null;
    }
  }

  recorder.start(250);
  playSynthesizedChime("start");

  const timeDomain = new Float32Array(analyser.fftSize);
  let rafId = 0;

  let cleanedUp = false;
  const cleanupMedia = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    cancelAnimationFrame(rafId);
    try {
      recognition?.stop();
    } catch {
      // SpeechRecognition may already be inactive when MediaRecorder halts
    }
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
    let transcript = "";
    if (speechDetected && blob.size > 1500) {
      try {
        transcript = (await options.onTranscribeAudio(blob)).trim();
      } catch {
        transcript = "";
      }
    }
    const liveText = normalizeWhitespace(committedSegments.join(" "));
    const finalText = liveText || transcript;
    callbacks.onLevel?.(0);
    callbacks.onStateChange?.("idle");
    if (finalText) {
      callbacks.onFinalText?.(finalText);
    } else if (!speechDetected) {
      callbacks.onError?.("No speech detected above background noise.");
    }
  };

  const monitorVad = () => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(timeDomain);
    let sumSq = 0;
    for (let i = 0; i < timeDomain.length; i++) {
      const sample = timeDomain[i] ?? 0;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / timeDomain.length);
    const normalizedLevel = Math.min(1, rms * 10);
    callbacks.onLevel?.(normalizedLevel);

    // Energy-band VAD threshold ignores constant low-level shop noise
    const now = Date.now();
    if (rms > 0.025) {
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
      callbacks.onStateChange?.("idle");
    },
  };
}
