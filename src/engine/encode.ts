// Compressed files. The encoders are the browser's own (WebCodecs); which ones
// there are depends on the browser and the system.
import type { Bytes } from "@/audio/bytes";
import { mp4Aac, perFrame } from "@/audio/mp4";
import { oggOpus, opusRate, type Packet } from "@/audio/ogg";
import { type Samples, silence } from "@/audio/pcm";
import { Resampler } from "@/audio/resample";
import type { FileKind } from "@/audio/settings";
import { Problem } from "./orders";
import { settled, type Steps } from "./steps";

type Compressed = Extract<FileKind, "opus" | "aac">;
const codecs: Record<Compressed, string> = { opus: "opus", aac: "mp4a.40.2" };

/** AAC encoders take these rates. Everything else is changed to 48 kHz first. */
export const rateFor = (kind: Compressed, rate: number): number => (kind === "aac" && rate === 44_100 ? rate : opusRate);

const configFor = (kind: Compressed, rate: number, channels: number, bitrate: number): AudioEncoderConfig => ({
  codec: codecs[kind],
  sampleRate: rateFor(kind, rate),
  numberOfChannels: channels,
  bitrate: bitrate * 1000,
  ...(kind === "aac" ? { aac: { format: "aac" as const } } : {}),
});

/** The kinds of files that can be written here. WAV and FLAC always can. */
export async function writableKinds(): Promise<FileKind[]> {
  const kinds: FileKind[] = ["wav", "flac"];
  if (typeof AudioEncoder === "undefined") return kinds;
  for (const kind of ["opus", "aac"] as const) {
    try {
      const both = await Promise.all([1, 2].map((channels) => AudioEncoder.isConfigSupported(configFor(kind, 48_000, channels, 128))));
      if (both.every(({ supported }) => supported)) kinds.push(kind);
    } catch {
      // This browser does not know the codec.
    }
  }
  return kinds;
}

const preSkip = (description: AllowSharedBufferSource | undefined): number => {
  if (!description) return 312;
  const bytes = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
  return bytes.length > 11 && String.fromCharCode(...bytes.subarray(0, 8)) === "OpusHead" ? bytes[10] | (bytes[11] << 8) : 312;
};

/**
 * Every AAC frame needs the one before it, so the first of a file never comes out whole. A frame of
 * silence goes ahead to take the loss, and the index of the file tells players to leave it out.
 */
const ahead = { aac: perFrame, opus: 0 } as const satisfies Record<Compressed, number>;

/** Takes the sound in portions and gives the parts of an .opus or .m4a file. */
export class Compressor {
  private readonly kind: Compressed;
  private readonly original: number;
  /** Sample rate of the file. */
  readonly rate: number;
  private readonly channels: number;
  private readonly bitrate: number;
  private readonly encoder: AudioEncoder;
  private readonly resampler: Resampler | null;
  private readonly packets: Packet[] = [];
  private description: AllowSharedBufferSource | undefined;
  private failure: unknown = null;
  private sent = 0;

  constructor(kind: Compressed, rate: number, channels: number, bitrate: number) {
    this.kind = kind;
    this.original = rate;
    this.rate = rateFor(kind, rate);
    this.channels = channels;
    this.bitrate = bitrate;
    this.resampler = this.rate === rate ? null : new Resampler(rate, this.rate, channels);
    this.encoder = new AudioEncoder({
      output: (chunk, metadata) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        this.packets.push({ bytes, samples: Math.round(((chunk.duration ?? 20_000) * this.rate) / 1e6) });
        this.description ??= metadata?.decoderConfig?.description;
      },
      error: (error) => {
        this.failure = error;
      },
    });
    this.encoder.configure(configFor(kind, rate, channels, bitrate));
    this.send(silence(channels, ahead[kind]), ahead[kind]);
  }

  private send(block: readonly Samples[], count: number): void {
    if (!count) return;
    const data = new Float32Array(count * this.channels);
    block.forEach((samples, channel) => {
      data.set(samples.subarray(0, count), channel * count);
    });
    const sound = new AudioData({ format: "f32-planar", sampleRate: this.rate, numberOfFrames: count, numberOfChannels: this.channels, timestamp: Math.round((this.sent * 1e6) / this.rate), data });
    this.encoder.encode(sound);
    sound.close();
    this.sent += count;
  }

  push(block: readonly Samples[], count: number): void {
    if (this.failure) throw new Problem("encoder", this.failure);
    if (!this.resampler) this.send(block, count);
    else {
      const out = this.resampler.push(block, count);
      this.send(out, out[0].length);
    }
  }

  /** True while the encoder has enough to do. */
  get busy(): boolean {
    return this.encoder.encodeQueueSize > 12;
  }

  *finish(frames: number): Steps<Bytes[]> {
    if (this.resampler) {
      const rest = this.resampler.finish();
      this.send(rest, rest[0].length);
    }
    // Encoders hold a little back. Silence after the end pushes it out, and the index leaves the silence out.
    this.send(silence(this.channels, 4096), 4096);
    try {
      yield* settled(this.encoder.flush());
    } catch (error) {
      throw new Problem("encoder", this.failure ?? error);
    }
    this.close();
    if (this.failure || !this.packets.length) throw new Problem("encoder", this.failure);
    const length = Math.round((frames * this.rate) / this.original);
    if (this.kind === "opus") return oggOpus(this.packets, this.channels, preSkip(this.description), length, this.original);
    const { description } = this;
    if (!description) throw new Problem("encoder");
    const config = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
    return mp4Aac(this.packets.map(({ bytes }) => bytes), config, this.rate, this.channels, length, this.bitrate * 1000, ahead.aac);
  }

  close(): void {
    if (this.encoder.state !== "closed") this.encoder.close();
  }
}
