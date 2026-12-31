"use client";

import * as React from "react";
import {
  GoogleGenAI,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import {
  emitScoutCommand,
  type ScoutWorkspaceCommand,
} from "@/lib/ai/scout-live-bridge";
import {
  attachNoiseEliminationChain,
  playVoiceEarcon,
  type NoiseEliminationMode,
} from "./voice-engine";
import {
  createPcmPlaybackQueue,
  downsampleTo16k,
  encodeInt16ToBase64,
  type PcmPlaybackQueue,
} from "./pcm-audio-utils";
import type { VoiceCallState } from "./use-voice-turn-controller";

export interface LiveSessionPayload {
  ephemeralToken: string;
  apiVersion: "v1alpha" | "v1beta";
  model: string;
  config: Record<string, unknown>;
}

export interface LiveToolActivity {
  name: string;
  label: string;
  status: "running" | "done" | "error";
  href?: string;
  actionType?: "navigate" | "stage_draft" | "refresh";
  stagedPayload?: Record<string, unknown>;
}

export interface LiveUiAction {
  type: "navigate" | "stage_draft" | "refresh" | "command";
  label: string;
  href?: string;
  payload: unknown;
}

export interface UseScoutGeminiLiveOptions {
  chatId: string | null;
  deviceId?: string | null;
  noiseElimination?: NoiseEliminationMode;
  speechRate?: number;
  earconsEnabled?: boolean;
  onCommitTurn: (role: "user" | "assistant", text: string) => void;
  onNavigate?: (href: string) => void;
  onStagedChange?: (payload: Record<string, unknown>) => void;
  onFallbackNeeded: (reason: string) => void;
}

const TOOL_STATUS_LABELS: Record<string, { running: string; done: string }> = {
  get_business_snapshot: {
    running: "Checking business snapshot…",
    done: "Checked snapshot",
  },
  get_sales: { running: "Checking sales…", done: "Checked sales" },
  get_expenses: { running: "Checking expenses…", done: "Checked expenses" },
  get_receivables: {
    running: "Checking receivables…",
    done: "Checked receivables",
  },
  get_payables: { running: "Checking payables…", done: "Checked payables" },
  get_gst_summary: {
    running: "Checking GST summary…",
    done: "Checked GST summary",
  },
  get_stock_position: { running: "Checking stock…", done: "Checked stock" },
  get_party_statement: {
    running: "Checking party ledger…",
    done: "Checked party ledger",
  },
  search_accounting_records: {
    running: "Searching records…",
    done: "Searched records",
  },
  top_n: { running: "Ranking top records…", done: "Ranked records" },
  run_analytical_sql: {
    running: "Running live query…",
    done: "Ran live query",
  },
  suggest_hsn_sac: {
    running: "Looking up HSN/GST rate…",
    done: "Found HSN/GST rate",
  },
  stage_draft_item: {
    running: "Drafting stock item…",
    done: "Drafted stock item",
  },
  stage_draft_stock_group: {
    running: "Drafting stock group…",
    done: "Drafted stock group",
  },
  stage_draft_party: {
    running: "Drafting party…",
    done: "Drafted party",
  },
  stage_draft_invoice: {
    running: "Drafting invoice…",
    done: "Drafted invoice",
  },
  navigate_to_page: {
    running: "Opening screen…",
    done: "Opened screen",
  },
};

const WORKLET_PROCESSOR_SOURCE = `
class ScoutPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel && channel.length > 0) {
      const copy = new Float32Array(channel.length);
      copy.set(channel);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor("scout-pcm-capture-processor", ScoutPcmCaptureProcessor);
`;

export function useScoutGeminiLive(options: UseScoutGeminiLiveOptions) {
  const [active, setActive] = React.useState(false);
  const [state, setState] = React.useState<VoiceCallState>("connecting");
  const [muted, setMuted] = React.useState(false);
  const [caption, setCaption] = React.useState("");
  const [userCaption, setUserCaption] = React.useState("");
  const [errorText, setErrorText] = React.useState<string | null>(null);
  const [activeTool, setActiveTool] = React.useState<LiveToolActivity | null>(
    null,
  );
  const [micAnalyser, setMicAnalyser] = React.useState<AnalyserNode | null>(
    null,
  );
  const [playbackAnalyser, setPlaybackAnalyser] =
    React.useState<AnalyserNode | null>(null);

  const sessionRef = React.useRef<Session | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const workletNodeRef = React.useRef<AudioWorkletNode | null>(null);
  const scriptNodeRef = React.useRef<ScriptProcessorNode | null>(null);
  const workletUrlRef = React.useRef<string | null>(null);
  const playbackQueueRef = React.useRef<PcmPlaybackQueue | null>(null);
  const mutedRef = React.useRef(false);
  const stoppedRef = React.useRef(true);
  const userTurnBufferRef = React.useRef("");
  const assistantTurnBufferRef = React.useRef("");
  const connectTimeoutRef = React.useRef<number | null>(null);
  const optionsRef = React.useRef(options);

  React.useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const flushUserBuffer = React.useCallback(() => {
    const text = userTurnBufferRef.current.trim();
    if (!text) return;
    userTurnBufferRef.current = "";
    optionsRef.current.onCommitTurn("user", text);
  }, []);

  const flushAssistantBuffer = React.useCallback(() => {
    const text = assistantTurnBufferRef.current.trim();
    if (!text) return;
    assistantTurnBufferRef.current = "";
    optionsRef.current.onCommitTurn("assistant", text);
  }, []);

  const stop = React.useCallback(() => {
    stoppedRef.current = true;
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }

    flushUserBuffer();
    flushAssistantBuffer();

    playbackQueueRef.current?.interrupt();
    playbackQueueRef.current = null;

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (scriptNodeRef.current) {
      scriptNodeRef.current.onaudioprocess = null;
      scriptNodeRef.current.disconnect();
      scriptNodeRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (sessionRef.current) {
      try {
        sessionRef.current.close();
      } catch {
        // Ignore close errors on torn-down socket.
      }
      sessionRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setMicAnalyser(null);
    setPlaybackAnalyser(null);
    setActive(false);
    setActiveTool(null);
  }, [flushAssistantBuffer, flushUserBuffer]);

  const interrupt = React.useCallback(() => {
    playbackQueueRef.current?.interrupt();
    flushAssistantBuffer();
    if (!stoppedRef.current && !mutedRef.current) {
      setState("listening");
    }
  }, [flushAssistantBuffer]);

  const toggleMute = React.useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        try {
          sessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // Ignore send errors if closing.
        }
        setState("muted");
      } else {
        setState(
          (playbackQueueRef.current?.activeCount() ?? 0) > 0
            ? "speaking"
            : "listening",
        );
      }
      return next;
    });
  }, []);

  const handleServerMessage = React.useCallback(
    async (msg: LiveServerMessage) => {
      if (stoppedRef.current) return;

      if (msg.setupComplete) {
        if (connectTimeoutRef.current !== null) {
          window.clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        setState(mutedRef.current ? "muted" : "listening");
      }

      // Execute tool calls concurrently via authenticated server bridge.
      const calls = msg.toolCall?.functionCalls;
      if (calls && calls.length > 0 && sessionRef.current) {
        setState("thinking");
        const firstTool = calls[0]?.name ?? "";
        const label =
          TOOL_STATUS_LABELS[firstTool]?.running ?? "Checking your books…";
        setActiveTool({ name: firstTool, label, status: "running" });

        const functionResponses = await Promise.all(
          calls.map(async (call) => {
            const name = call.name ?? "";
            const callId = call.id;
            try {
              const res = await fetch("/api/assistant/voice-call/tool", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  toolName: name,
                  args: call.args ?? {},
                  chatId: optionsRef.current.chatId ?? undefined,
                }),
              });
              const data = (await res.json().catch(() => ({}))) as {
                ok?: boolean;
                result?: unknown;
                error?: string;
                uiAction?: LiveUiAction | null;
              };

              if (data.uiAction) {
                if (data.uiAction.type === "command" && data.uiAction.payload) {
                  emitScoutCommand(
                    data.uiAction.payload as ScoutWorkspaceCommand,
                  );
                  if (data.uiAction.href) {
                    optionsRef.current.onNavigate?.(data.uiAction.href);
                  }
                } else if (
                  data.uiAction.type === "navigate" &&
                  data.uiAction.href
                ) {
                  optionsRef.current.onNavigate?.(data.uiAction.href);
                } else if (
                  data.uiAction.type === "stage_draft" &&
                  data.uiAction.payload &&
                  typeof data.uiAction.payload === "object"
                ) {
                  optionsRef.current.onStagedChange?.(
                    data.uiAction.payload as Record<string, unknown>,
                  );
                }
                setActiveTool({
                  name,
                  label: data.uiAction.label,
                  status: "done",
                  href: data.uiAction.href,
                  actionType:
                    data.uiAction.type === "command"
                      ? "navigate"
                      : data.uiAction.type,
                  stagedPayload:
                    data.uiAction.type === "stage_draft" &&
                    data.uiAction.payload &&
                    typeof data.uiAction.payload === "object"
                      ? (data.uiAction.payload as Record<string, unknown>)
                      : undefined,
                });
              } else if (data.ok) {
                setActiveTool({
                  name,
                  label: TOOL_STATUS_LABELS[name]?.done ?? "Done",
                  status: "done",
                });
              } else {
                setActiveTool({
                  name,
                  label: data.error ?? "Tool error",
                  status: "error",
                });
              }

              return {
                id: callId,
                name,
                response: data.ok
                  ? { result: data.result }
                  : { error: data.error ?? "Could not execute tool." },
              };
            } catch (err) {
              return {
                id: callId,
                name,
                response: {
                  error:
                    err instanceof Error ? err.message : "Tool call failed.",
                },
              };
            }
          }),
        );

        try {
          sessionRef.current?.sendToolResponse({ functionResponses });
        } catch {
          // Socket may have closed while tool was running.
        }
        return;
      }

      const content = msg.serverContent;
      if (!content) return;

      if (content.interrupted) {
        playbackQueueRef.current?.interrupt();
        flushAssistantBuffer();
        if (!mutedRef.current) setState("listening");
      }

      const interimText = content.interimInputTranscription?.text;
      if (interimText) {
        setUserCaption(interimText);
      }

      const inputText = content.inputTranscription?.text;
      if (inputText) {
        userTurnBufferRef.current =
          `${userTurnBufferRef.current} ${inputText}`.trim();
        setUserCaption(userTurnBufferRef.current);
      }

      const outputText = content.outputTranscription?.text;
      if (outputText) {
        flushUserBuffer();
        assistantTurnBufferRef.current = `${assistantTurnBufferRef.current}${outputText}`;
        setCaption(assistantTurnBufferRef.current.trim());
      }

      const parts = content.modelTurn?.parts ?? [];
      for (const part of parts) {
        const inline = part.inlineData;
        if (inline?.data && inline.mimeType?.startsWith("audio/pcm")) {
          flushUserBuffer();
          setState("speaking");
          playbackQueueRef.current?.enqueue(inline.data, () => {
            if (!stoppedRef.current && !mutedRef.current) {
              setState("listening");
            }
          });
        }
      }

      if (content.turnComplete) {
        flushUserBuffer();
        flushAssistantBuffer();
        if (
          (playbackQueueRef.current?.activeCount() ?? 0) === 0 &&
          !mutedRef.current
        ) {
          setState("listening");
        }
      }
    },
    [flushAssistantBuffer, flushUserBuffer],
  );

  const start = React.useCallback(
    async (sessionPayload: LiveSessionPayload): Promise<boolean> => {
      stop();
      stoppedRef.current = false;
      setActive(true);
      setState("connecting");
      setErrorText(null);
      setCaption("");
      setUserCaption("");
      setActiveTool(null);

      try {
        if (
          typeof window === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          stop();
          optionsRef.current.onFallbackNeeded("MIC_UNAVAILABLE");
          return false;
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const audioCtx = new AudioCtx();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => {});
        }
        audioCtxRef.current = audioCtx;

        const outAnalyser = audioCtx.createAnalyser();
        outAnalyser.fftSize = 128;
        outAnalyser.smoothingTimeConstant = 0.72;
        outAnalyser.connect(audioCtx.destination);
        setPlaybackAnalyser(outAnalyser);
        playbackQueueRef.current = createPcmPlaybackQueue(
          audioCtx,
          outAnalyser,
          24000,
        );
        if (optionsRef.current.speechRate) {
          playbackQueueRef.current.setPlaybackRate(
            optionsRef.current.speechRate,
          );
        }

        const noiseMode = optionsRef.current.noiseElimination ?? "standard";
        const audioConstraints: MediaTrackConstraints = {
          echoCancellation: noiseMode !== "off",
          noiseSuppression: noiseMode !== "off",
          autoGainControl: noiseMode !== "off",
          channelCount: 1,
          ...(optionsRef.current.deviceId
            ? { deviceId: { exact: optionsRef.current.deviceId } }
            : {}),
        };
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
        });
        if (stoppedRef.current) {
          for (const t of stream.getTracks()) t.stop();
          return false;
        }
        streamRef.current = stream;

        const sourceNode = audioCtx.createMediaStreamSource(stream);
        const processedNode = attachNoiseEliminationChain(
          audioCtx,
          sourceNode,
          noiseMode,
        );
        const inAnalyser = audioCtx.createAnalyser();
        inAnalyser.fftSize = 128;
        inAnalyser.smoothingTimeConstant = 0.7;
        processedNode.connect(inAnalyser);
        setMicAnalyser(inAnalyser);

        const ai = new GoogleGenAI({
          apiKey: sessionPayload.ephemeralToken,
          httpOptions: { apiVersion: sessionPayload.apiVersion },
        });

        let connected = false;
        connectTimeoutRef.current = window.setTimeout(() => {
          if (!connected && !stoppedRef.current) {
            stop();
            optionsRef.current.onFallbackNeeded("LIVE_CONNECT_TIMEOUT");
          }
        }, 6500);

        const liveSession = await ai.live.connect({
          model: sessionPayload.model,
          config: sessionPayload.config as never,
          callbacks: {
            onopen: () => {
              connected = true;
              if (connectTimeoutRef.current !== null) {
                window.clearTimeout(connectTimeoutRef.current);
                connectTimeoutRef.current = null;
              }
              if (!stoppedRef.current) {
                if (optionsRef.current.earconsEnabled) {
                  playVoiceEarcon("ready");
                }
                setState(mutedRef.current ? "muted" : "listening");
              }
            },
            onmessage: (msg) => {
              void handleServerMessage(msg);
            },
            onerror: () => {
              if (!connected && !stoppedRef.current) {
                stop();
                optionsRef.current.onFallbackNeeded("LIVE_WS_ERROR");
              } else if (!stoppedRef.current) {
                setErrorText("Live audio hiccup — reconnecting…");
              }
            },
            onclose: () => {
              if (!connected && !stoppedRef.current) {
                stop();
                optionsRef.current.onFallbackNeeded("LIVE_WS_CLOSED");
              }
            },
          },
        });

        if (stoppedRef.current) {
          liveSession.close();
          return false;
        }
        sessionRef.current = liveSession;

        const sendFloatChunk = (chunk: Float32Array) => {
          if (stoppedRef.current || mutedRef.current || !sessionRef.current) {
            return;
          }
          const pcm16 = downsampleTo16k(chunk, audioCtx.sampleRate);
          if (pcm16.length === 0) return;
          const data = encodeInt16ToBase64(pcm16);
          try {
            sessionRef.current.sendRealtimeInput({
              audio: { data, mimeType: "audio/pcm;rate=16000" },
            });
          } catch {
            // Ignore transient send error.
          }
        };

        // Prefer AudioWorkletNode for off-main-thread capture; fall back to ScriptProcessorNode.
        if (typeof audioCtx.audioWorklet?.addModule === "function") {
          try {
            const blob = new Blob([WORKLET_PROCESSOR_SOURCE], {
              type: "application/javascript",
            });
            const url = URL.createObjectURL(blob);
            workletUrlRef.current = url;
            await audioCtx.audioWorklet.addModule(url);
            const worklet = new AudioWorkletNode(
              audioCtx,
              "scout-pcm-capture-processor",
            );
            worklet.port.onmessage = (ev: MessageEvent<Float32Array>) => {
              if (ev.data) sendFloatChunk(ev.data);
            };
            processedNode.connect(worklet);
            workletNodeRef.current = worklet;
            return true;
          } catch {
            // Fall through to ScriptProcessorNode.
          }
        }

        const processor = audioCtx.createScriptProcessor(2048, 1, 1);
        processor.onaudioprocess = (event: AudioProcessingEvent) => {
          sendFloatChunk(event.inputBuffer.getChannelData(0));
        };
        processedNode.connect(processor);
        // Connect to a zero-gain sink so onaudioprocess fires without local echo.
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        scriptNodeRef.current = processor;
        return true;
      } catch {
        if (!stoppedRef.current) {
          stop();
          optionsRef.current.onFallbackNeeded("LIVE_INIT_FAILED");
        }
        return false;
      }
    },
    [handleServerMessage, stop],
  );

  const setSpeechRate = React.useCallback((rate: number) => {
    playbackQueueRef.current?.setPlaybackRate(rate);
  }, []);

  React.useEffect(() => stop, [stop]);

  return {
    active,
    state,
    muted,
    caption,
    userCaption,
    errorText,
    activeTool,
    micAnalyser,
    playbackAnalyser,
    start,
    stop,
    toggleMute,
    interrupt,
    setSpeechRate,
  };
}
