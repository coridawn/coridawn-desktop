"use client";

import type { ComponentProps } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { MicIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  readonly length: number;
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onresult:
    ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((this: SpeechRecognition, ev: Event) => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

export type SpeechInputProps = Omit<
  ComponentProps<typeof Button>,
  "onClick"
> & {
  onTranscriptionChange?: (text: string) => void;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript?: (text: string) => void;
  onAudioRecorded?: (audioBlob: Blob) => Promise<string>;
  onListeningChange?: (listening: boolean) => void;
  lang?: "en-IN" | "hi-IN" | string;
};

/**
 * Real-time voice dictation control: uses Web Speech API when supported and
 * records audio for server transcription fallback (`onAudioRecorded`) otherwise.
 */
export const SpeechInput = ({
  className,
  onTranscriptionChange,
  onInterimTranscript,
  onFinalTranscript,
  onAudioRecorded,
  onListeningChange,
  lang = "en-IN",
  size = "icon",
  variant = "tertiary",
  ...props
}: SpeechInputProps) => {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const callbacksRef = useRef({
    onTranscriptionChange,
    onInterimTranscript,
    onFinalTranscript,
    onAudioRecorded,
    onListeningChange,
  });
  callbacksRef.current = {
    onTranscriptionChange,
    onInterimTranscript,
    onFinalTranscript,
    onAudioRecorded,
    onListeningChange,
  };

  useEffect(() => {
    callbacksRef.current.onListeningChange?.(isListening);
  }, [isListening]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, []);

  const startWebSpeech = useCallback(() => {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Ctor) return false;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognition.onerror = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognition.onresult = (event) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? "";
        if (!transcript) continue;
        if (result?.isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) {
        callbacksRef.current.onInterimTranscript?.(interim.trim());
      }
      if (finalText.trim()) {
        const clean = finalText.trim();
        callbacksRef.current.onTranscriptionChange?.(clean);
        callbacksRef.current.onFinalTranscript?.(clean);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
    return true;
  }, [lang]);

  const startMediaRecorder = useCallback(async () => {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !callbacksRef.current.onAudioRecorded
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        for (const track of stream.getTracks()) track.stop();
        streamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size > 0 && callbacksRef.current.onAudioRecorded) {
          setIsProcessing(true);
          try {
            const text = await callbacksRef.current.onAudioRecorded(blob);
            if (text?.trim()) {
              callbacksRef.current.onTranscriptionChange?.(text.trim());
              callbacksRef.current.onFinalTranscript?.(text.trim());
            }
          } finally {
            setIsProcessing(false);
          }
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state === "recording"
      ) {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    if (window.SpeechRecognition || window.webkitSpeechRecognition) {
      startWebSpeech();
    } else {
      void startMediaRecorder();
    }
  }, [isListening, startMediaRecorder, startWebSpeech]);

  return (
    <Button
      type="button"
      size={size}
      variant={isListening ? "primary" : variant}
      tone={isListening ? "critical" : "auto"}
      aria-label={
        isListening ? "Stop voice dictation" : "Start voice dictation"
      }
      aria-pressed={isListening}
      disabled={isProcessing}
      onClick={toggleListening}
      className={cn("rounded-full transition-colors", className)}
      {...props}
    >
      {isProcessing ? (
        <Spinner className="size-4" aria-hidden="true" />
      ) : isListening ? (
        <XIcon className="size-4" aria-hidden="true" />
      ) : (
        <MicIcon className="size-4" aria-hidden="true" />
      )}
    </Button>
  );
};
