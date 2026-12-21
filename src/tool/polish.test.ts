import { expect, it } from "vitest";
import { clean, processAudio, encodeWav, peakPairs } from "./polish";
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
it("gates quiet audio, limits clipping, and rolls off DC", () => {
  const pcm = { rate: 8000, channels: [new Float32Array(800).fill(0.5)] };
  expect(
    processAudio(pcm, 0, 0.1, { ...clean, lowCut: 100 }).channels[0][799],
  ).toBeCloseTo(0, 4);
  expect(processAudio(pcm, 0, 0.1, { ...clean, level: 12 }).clipped).toBe(800);
  const quiet = { rate: 8000, channels: [new Float32Array(800).fill(0.001)] };
  expect(processAudio(quiet, 0, 0.1, { ...clean, gate: -40 }).peak).toBe(0);
});
