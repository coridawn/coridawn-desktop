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
  let stopped = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  let webSpeechText = "";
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
          webSpeechText = `${webSpeechText} ${finalized}`.trim();
        }
        const combined = `${webSpeechText} ${interim}`.trim();
        if (combined) callbacks.onInterimText?.(combined);
      };
      recognition.onerror = () => {};
      recognition.start();
    } catch {
      recognition = null;
    }
  }

  recorder.start(250);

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
    const finalText = transcript || webSpeechText.trim();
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
    if (rms > 0.025) {
      speechDetected = true;
      lastSpeechAt = Date.now();
    } else if (
      options.autoSendOnSilence &&
      speechDetected &&
      Date.now() - lastSpeechAt > 1800
    ) {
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
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      cleanupMedia();
      callbacks.onLevel?.(0);
      callbacks.onStateChange?.("idle");
    },
  };
}
