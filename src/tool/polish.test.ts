import { readPCM } from "./decode";
import { expect, it } from "vitest";
import {
  clean,
  processAudio,
  encodeWav,
  peakPairs,
  trimSilence,
  frames,
  wavSize,
  copyPreview,
} from "./polish";
import { timecode, wavName } from "./media";
const left = Float32Array.of(1, 0.5, 0.25, -0.5, 0);
const right = Float32Array.of(0, -0.5, 0.25, 0.5, 1);
const stereo = { rate: 10, channels: [left, right] };
it("trims, reverses, downmixes and normalizes without mutating the source", () => {
  const a = processAudio(stereo, 0, 0.4, {
    ...clean,
    mono: true,
    normalize: true,
    reverse: true,
  });
  expect(Array.from(a.channels[0])).toEqual([0, 0.5, 0, 1]);
  expect(left[0]).toBe(1);
  expect(a.clipped).toBe(0);
});
it("fades both endpoints and handles silence", () => {
  const a = processAudio(stereo, 0, 0.5, {
    ...clean,
    fadeIn: 0.1,
    fadeOut: 0.1,
  });
  expect(a.channels[0][0]).toBe(0);
  expect(a.channels[1][4]).toBe(0);
  const b = processAudio({ channels: [new Float32Array(5)], rate: 5 }, 0, 1, {
    ...clean,
    normalize: true,
  });
  expect(b.peak).toBe(0);
});
it("encodes stereo interleaving and pads odd 24-bit lengths", () => {
  const v = new DataView(encodeWav(stereo, 16));
  expect(v.getUint32(40, true)).toBe(20);
  expect(v.getUint16(22, true)).toBe(2);
  expect(v.getInt16(44, true)).toBe(32767);
  expect(v.getInt16(46, true)).toBe(0);
  const mono = new DataView(
    encodeWav({ rate: 48000, channels: [Float32Array.of(-1)] }, 24),
  );
  expect(mono.byteLength).toBe(48);
  expect(mono.getUint32(40, true)).toBe(3);
  expect(mono.getUint8(46)).toBe(128);
});
it("finds waveform extrema, including the second channel", () => {
  expect(peakPairs(stereo, 1)).toEqual([{ lo: -0.5, hi: 1 }]);
});
it("zooms only into selected frames, even at sub-pixel lengths", () => {
  expect(peakPairs(stereo, 3, 0.2, 0.3)).toEqual(
    Array(3).fill({ lo: 0, hi: 0.25 }),
  );
});
it("previews the exact integer sample values sent to the WAV file", () => {
  const source = Float32Array.of(-1, -0.873, 0, 0.13, 0.917, 1);
  const pcm = { rate: 48000, channels: [source] };
  for (const bits of [16, 24] as const) {
    const preview = new Float32Array(source.length);
    copyPreview(source, preview, bits);
    const wav = new DataView(encodeWav(pcm, bits));
    for (let i = 0; i < source.length; i++) {
      const p = 44 + (bits / 8) * i;
      const int =
        bits === 16
          ? wav.getInt16(p, true)
          : (wav.getInt8(p + 2) << 16) | wav.getUint16(p, true);
      expect(preview[i]).toBe(int / 2 ** (bits - 1));
    }
  }
});
it("keeps padding and every audible channel when trimming, ignoring audio outside the selection", () => {
  const channels = [new Float32Array(1000), new Float32Array(1000)];
  const pcm = { channels, rate: 1000 };
  channels[0][30] = 0.8;
  channels[1][170] = -0.5;
  channels[0][800] = 0.2;
  expect(trimSilence(pcm, 0.1, 0.9)).toEqual({ start: 0.16, end: 0.811 });
  expect(trimSilence(pcm, 0.2, 0.7)).toBeNull();
  expect(trimSilence(pcm, 0.1, 0.18)).toEqual({ start: 0.13, end: 0.18 });
});
it("matches the exact encoded size for fractional frame boundaries and odd padding", () => {
  const pcm = { rate: 44100, channels: [new Float32Array(44100)] };
  const { count } = frames(pcm, 0.004, 0.055);
  const rendered = processAudio(pcm, 0.004, 0.055, clean);
  expect(count).toBe(2250);
  expect(wavSize(count, 1, 24)).toBe(encodeWav(rendered, 24).byteLength);
  expect(wavSize(1, 1, 24)).toBe(48);
});
it("rounds the preview clock through a minute and normalizes download names", () => {
  expect(timecode(59.9996)).toBe("1:00.000");
  expect(timecode(0.007)).toBe("0:00.007");
  expect(wavName(" Voice:Take.WAV.wav ")).toBe("Voice-Take.wav");
  expect(wavName("...")).toBe("polished.wav");
});
it("gates quiet audio, limits clipping, and rolls off DC", () => {
  const pcm = { rate: 8000, channels: [new Float32Array(800).fill(0.5)] };
  expect(
    processAudio(pcm, 0, 0.1, { ...clean, lowCut: 100 }).channels[0][799],
  ).toBeCloseTo(0, 4);
  expect(processAudio(pcm, 0, 0.1, { ...clean, level: 12 }).clipped).toBe(800);
  const quiet = { rate: 8000, channels: [new Float32Array(800).fill(0.001)] };
  expect(processAudio(quiet, 0, 0.1, { ...clean, gate: -40 }).peak).toBe(0);
});

it("preserves integer PCM levels in both halves of the waveform", () => {
  for (const bits of [16, 24] as const) {
    const values = Float32Array.of(-0.75, -0.5, 0.5, 0.75)
    const wav = new DataView(encodeWav({ rate: 48000, channels: [values] }, bits))
    for (let i = 0; i < values.length; i++) {
      const at = 44 + i * bits / 8
      const value = bits === 16 ? wav.getInt16(at,true) : (wav.getUint16(at,true) | wav.getInt8(at+2) << 16)
      expect(value).toBe(values[i] * 2 ** (bits - 1))
    }
  }
})

it("retains signed WAV data, odd byte padding and sample rate without resampling", () => {
  for (const bits of [16, 24] as const) {
    const values = Float32Array.from({length: 1601}, (_, i) => [-1, -.75, .25, .75][i % 4])
    const raw = encodeWav({rate: 8000, channels: [values]}, bits)
    const decoded = readPCM(raw, 300)
    expect(decoded?.sampleRate).toBe(8000)
    expect(decoded?.getChannelData(0)).toEqual(values)
    expect(readPCM(raw.slice(0, 46), 300)).toBeUndefined()
    expect(() => readPCM(raw, .1)).toThrow(/Choose audio/)
  }
})
