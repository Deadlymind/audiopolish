// Opening files. WAV goes to the worker as it is; everything else is decoded by
// the browser, at the sample rate of the file.
import { type PCM, silence } from "@/audio/pcm";
import { sampleRateOf } from "@/audio/sniff";
import { readWavHeader } from "@/audio/wav";
import { type Orders, Problem } from "./orders";

/** The most samples that are kept in memory, all channels together. */
export function mostSamples(): number {
  const memory = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  // An hour in mono or half an hour in stereo at 44.1 kHz, and a quarter of that on small devices.
  return (memory === undefined ? 0.5 : memory >= 8 ? 1 : memory >= 4 ? 0.5 : 0.25) * 60 * 60 * 44_100;
}

/** Files larger than this cannot fit, however well they are compressed. */
export const mostBytes = 1_200_000_000;

async function decoded(file: Blob): Promise<AudioBuffer> {
  const start = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
  const end = file.size > 1 << 20 ? new Uint8Array(await file.slice(-(1 << 20)).arrayBuffer()) : new Uint8Array(0);
  const rate = sampleRateOf(start, end);
  const bytes = await file.arrayBuffer();
  for (const wanted of new Set([rate ?? 48_000, 48_000])) {
    let context: OfflineAudioContext;
    try {
      context = new OfflineAudioContext(1, 1, wanted);
    } catch {
      // This browser does not work at such a rate. The next one always goes.
      continue;
    }
    // Decoding takes the bytes away, so a second try needs its own copy.
    return await context.decodeAudioData(wanted === 48_000 ? bytes : bytes.slice(0));
  }
  throw new Problem("unreadable");
}

/** What the worker needs to open a file. */
export async function sourceOf(file: Blob, most: number): Promise<Orders["open"]["order"]["source"]> {
  if (file.size > mostBytes) throw new Problem("long");
  const start = new Uint8Array(await file.slice(0, 1 << 16).arrayBuffer());
  if (readWavHeader(start, file.size)) return { file };
  let buffer: AudioBuffer;
  try {
    buffer = await decoded(file);
  } catch (error) {
    throw error instanceof Problem ? error : new Problem("unreadable", error);
  }
  if (buffer.length * Math.min(2, buffer.numberOfChannels) > most) throw new Problem("long");
  const channels = silence(buffer.numberOfChannels, buffer.length);
  channels.forEach((samples, channel) => {
    buffer.copyFromChannel(samples, channel);
  });
  return { pcm: { rate: buffer.sampleRate, channels } satisfies PCM };
}
