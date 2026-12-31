/**
 * Pure PCM audio conversion and gapless 24kHz playback queue helpers
 * for Gemini Live API bidirectional audio streaming.
 */

export function decodePcm16ToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const bin = atob(base64);
  const evenLen = bin.length - (bin.length % 2);
  if (evenLen <= 0) return new Float32Array(0);

  const bytes = new Uint8Array(evenLen);
  for (let i = 0; i < evenLen; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = evenLen / 2;
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function downsampleTo16k(
  input: Float32Array,
  inputSampleRate: number,
): Int16Array {
  const targetRate = 16000;
  if (
    input.length === 0 ||
    !Number.isFinite(inputSampleRate) ||
    inputSampleRate <= 0
  ) {
    return new Int16Array(0);
  }

  if (Math.round(inputSampleRate) === targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i] ?? 0));
      out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    }
    return out;
  }

  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j] ?? 0;
      count++;
    }
    const avg = count > 0 ? sum / count : (input[start] ?? 0);
    const clamped = Math.max(-1, Math.min(1, avg));
    out[i] =
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

export function encodeInt16ToBase64(pcm: Int16Array): string {
  if (pcm.length === 0) return "";
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface PcmAudioBufferLike {
  duration: number;
  copyToChannel(source: Float32Array<ArrayBuffer>, channelNumber: number): void;
}

export interface PcmBufferSourceLike {
  buffer: PcmAudioBufferLike | null;
  playbackRate?: { value: number };
  connect(node: unknown): void;
  start(when?: number): void;
  stop(): void;
  onended: ((this: AudioScheduledSourceNode, ev: Event) => unknown) | null;
}

export interface PcmAudioContextLike {
  currentTime: number;
  createBuffer(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): PcmAudioBufferLike;
  createBufferSource(): PcmBufferSourceLike;
}

export interface PcmPlaybackQueue {
  enqueue(base64Pcm24k: string, onEmpty?: () => void): boolean;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  interrupt(): void;
  activeCount(): number;
}

/**
 * Schedules 24kHz Int16 PCM chunks back-to-back with zero gaps and instant
 * barge-in cancellation.
 */
export function createPcmPlaybackQueue(
  ctx: PcmAudioContextLike,
  destination: unknown,
  sampleRate = 24000,
): PcmPlaybackQueue {
  let nextStartTime = 0;
  let currentRate = 1;
  const activeSources = new Set<PcmBufferSourceLike>();

  return {
    enqueue(base64Pcm24k: string, onEmpty?: () => void): boolean {
      const float32 = decodePcm16ToFloat32(base64Pcm24k);
      if (float32.length === 0) return false;

      const buffer = ctx.createBuffer(1, float32.length, sampleRate);
      // Ensure ArrayBuffer-backed view for Web Audio DOM types.
      const copy = new Float32Array(float32.length);
      copy.set(float32);
      buffer.copyToChannel(copy, 0);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (source.playbackRate) {
        source.playbackRate.value = currentRate;
      }
      source.connect(destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextStartTime);
      nextStartTime = startAt + buffer.duration / currentRate;

      activeSources.add(source);
      source.onended = () => {
        activeSources.delete(source);
        if (activeSources.size === 0) {
          onEmpty?.();
        }
      };
      source.start(startAt);
      return true;
    },
    setPlaybackRate(rate: number): void {
      if (!Number.isFinite(rate)) return;
      currentRate = Math.max(0.7, Math.min(1.5, rate));
      for (const src of activeSources) {
        if (src.playbackRate) {
          src.playbackRate.value = currentRate;
        }
      }
    },
    getPlaybackRate(): number {
      return currentRate;
    },
    interrupt(): void {
      for (const src of activeSources) {
        try {
          src.onended = null;
          src.stop();
        } catch {
          // Ignore already-stopped nodes.
        }
      }
      activeSources.clear();
      nextStartTime = 0;
    },
    activeCount(): number {
      return activeSources.size;
    },
  };
}
