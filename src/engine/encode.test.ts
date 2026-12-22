import { describe, expect, it } from "vitest";
import { concat } from "@/audio/bytes";
import { Compressor } from "./encode";
import type { Steps } from "./steps";

/** What an AAC encoder gets. What it gives back are frames of 1024 samples that hold no more than their number. */
const received: number[] = [];
type Output = (chunk: unknown, metadata: unknown) => void;
class Sound {
  readonly data: Float32Array;
  constructor({ data }: { data: Float32Array }) {
    this.data = data;
  }
  close(): void {}
}
class Encoder {
  state = "unconfigured";
  readonly encodeQueueSize = 0;
  private readonly output: Output;
  constructor({ output }: { output: Output }) {
    this.output = output;
  }
  configure(): void {
    this.state = "configured";
  }
  encode({ data }: Sound): void {
    received.push(...data);
  }
  async flush(): Promise<void> {
    for (let frame = 0; frame < Math.floor(received.length / 1024); frame += 1) {
      const chunk = { byteLength: 1, duration: (1024 * 1e6) / 44_100, copyTo: (bytes: Uint8Array) => bytes.fill(frame) };
      this.output(chunk, frame ? {} : { decoderConfig: { description: Uint8Array.of(0x12, 0x08) } });
    }
  }
  close(): void {
    this.state = "closed";
  }
}
async function run<T>(steps: Steps<T>): Promise<T> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    await new Promise((next) => setTimeout(next));
  }
}

describe("M4A files", () => {
  it("begin with a frame of silence that players leave out, so that the first moment of the sound stays whole", async () => {
    Object.assign(globalThis, { AudioEncoder: Encoder, AudioData: Sound });
    // A tone that is there from the very first sample. Its first 10 ms used to get lost.
    const tone = Float32Array.from({ length: 5000 }, (_, at) => 0.5 * Math.cos((2 * Math.PI * 1000 * at) / 44_100));
    const compressor = new Compressor("aac", 44_100, 1, 128);
    compressor.push([tone], tone.length);
    const bytes = concat(await run(compressor.finish(tone.length)));
    expect(received.slice(0, 1024).every((value) => value === 0)).toBe(true);
    expect(received.slice(1024, 1024 + tone.length)).toEqual(Array.from(tone));
    const text = String.fromCharCode(...bytes);
    const at = (name: string) => text.indexOf(name) + 4;
    const view = new DataView(bytes.buffer);
    // The list of what is played: one entry, as long as the tone, beginning behind the silence.
    expect([4, 8, 12].map((place) => view.getUint32(at("elst") + place))).toEqual([1, 5000, 1024]);
    expect(view.getUint32(at("mvhd") + 16)).toBe(5000);
  });
});
