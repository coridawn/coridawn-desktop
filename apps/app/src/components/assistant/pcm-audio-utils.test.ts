import { describe, expect, it, vi } from "vitest";
import {
  createPcmPlaybackQueue,
  decodePcm16ToFloat32,
  downsampleTo16k,
  encodeInt16ToBase64,
  type PcmAudioContextLike,
  type PcmBufferSourceLike,
} from "./pcm-audio-utils";

describe("pcm-audio-utils", () => {
  it("round-trips Int16 PCM through base64 and Float32 decode", () => {
    const pcm = new Int16Array([0, 16384, -16384, 32767, -32768]);
    const b64 = encodeInt16ToBase64(pcm);
    const decoded = decodePcm16ToFloat32(b64);

    expect(decoded.length).toBe(5);
    expect(decoded[0]).toBeCloseTo(0, 4);
    expect(decoded[1]).toBeCloseTo(0.5, 3);
    expect(decoded[2]).toBeCloseTo(-0.5, 3);
    expect(decoded[3]).toBeCloseTo(1, 3);
    expect(decoded[4]).toBeCloseTo(-1, 3);
  });

  it("handles empty or odd-length base64 safely", () => {
    expect(decodePcm16ToFloat32("").length).toBe(0);
    // 1 byte cannot form an Int16 sample.
    expect(decodePcm16ToFloat32(btoa("A")).length).toBe(0);
  });

  it("downsamples 48kHz audio to 16kHz Int16 PCM", () => {
    const input = new Float32Array(480);
    input.fill(0.25);
    const out = downsampleTo16k(input, 48000);
    expect(out.length).toBe(160);
    expect(out[0]).toBeGreaterThan(8000);
    expect(out[0]).toBeLessThan(8300);
  });

  it("schedules gapless 24kHz buffers and stops all queued nodes on interrupt()", () => {
    const created: Array<
      PcmBufferSourceLike & { startedAt?: number; stopped: boolean }
    > = [];
    const ctx: PcmAudioContextLike = {
      currentTime: 1.0,
      createBuffer: (_channels, length, sampleRate) => ({
        duration: length / sampleRate,
        copyToChannel: vi.fn(),
      }),
      createBufferSource: () => {
        const node: PcmBufferSourceLike & {
          startedAt?: number;
          stopped: boolean;
        } = {
          buffer: null,
          connect: vi.fn(),
          start: vi.fn((when?: number) => {
            node.startedAt = when;
          }),
          stop: vi.fn(() => {
            node.stopped = true;
          }),
          onended: null,
          stopped: false,
        };
        created.push(node);
        return node;
      },
    };

    const queue = createPcmPlaybackQueue(ctx, { mockDestination: true }, 24000);
    const chunk = encodeInt16ToBase64(new Int16Array(2400)); // 0.1s at 24kHz
    const onEmpty = vi.fn();

    expect(queue.enqueue(chunk, onEmpty)).toBe(true);
    expect(queue.enqueue(chunk, onEmpty)).toBe(true);
    expect(queue.activeCount()).toBe(2);
    expect(created[0]?.startedAt).toBeCloseTo(1.02, 3);
    expect(created[1]?.startedAt).toBeCloseTo(1.12, 3);

    queue.interrupt();
    expect(queue.activeCount()).toBe(0);
    expect(created[0]?.stopped).toBe(true);
    expect(created[1]?.stopped).toBe(true);
    expect(onEmpty).not.toHaveBeenCalled();
  });

  it("scales buffer duration and playbackRate via setPlaybackRate()", () => {
    const created: Array<PcmBufferSourceLike & { startedAt?: number }> = [];
    const ctx: PcmAudioContextLike = {
      currentTime: 0,
      createBuffer: (_c, length, sampleRate) => ({
        duration: length / sampleRate,
        copyToChannel: vi.fn(),
      }),
      createBufferSource: () => {
        const node: PcmBufferSourceLike & { startedAt?: number } = {
          buffer: null,
          playbackRate: { value: 1 },
          connect: vi.fn(),
          start: vi.fn((when?: number) => {
            node.startedAt = when;
          }),
          stop: vi.fn(),
          onended: null,
        };
        created.push(node);
        return node;
      },
    };
    const queue = createPcmPlaybackQueue(ctx, {}, 24000);
    queue.setPlaybackRate(1.25);
    expect(queue.getPlaybackRate()).toBe(1.25);
    const chunk = encodeInt16ToBase64(new Int16Array(2400)); // 0.1s
    queue.enqueue(chunk);
    queue.enqueue(chunk);
    expect(created[0]?.playbackRate?.value).toBe(1.25);
    expect(created[1]?.startedAt).toBeCloseTo(0.02 + 0.1 / 1.25, 3);
  });
});
