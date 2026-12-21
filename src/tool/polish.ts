import { clamp } from "./media";

export interface Mix {
  mono: boolean;
  lowCut: number;
  highCut: number;
  gate: number;
  fadeIn: number;
  fadeOut: number;
  normalize: boolean;
  level: number;
  reverse: boolean;
}
export const clean: Mix = {
  mono: false,
  lowCut: 0,
  highCut: 0,
  gate: -80,
  fadeIn: 0,
  fadeOut: 0,
  normalize: false,
  level: 0,
  reverse: false,
};
export const presets = {
  Original: clean,
  Voice: {
    ...clean,
    lowCut: 95,
    gate: -42,
    normalize: true,
    level: -2,
    fadeIn: 0.04,
    fadeOut: 0.12,
    mono: true,
  },
  Music: {
    ...clean,
    lowCut: 25,
    normalize: true,
    level: -1,
    fadeIn: 0.35,
    fadeOut: 0.65,
  },
  Soft: {
    ...clean,
    highCut: 7500,
    lowCut: 55,
    gate: -50,
    normalize: true,
    level: -3,
    fadeIn: 0.5,
    fadeOut: 1.1,
  },
};
export interface PCM {
  rate: number;
  channels: Float32Array[];
}
export const lengthOf = (pcm: PCM) => pcm.channels[0].length / pcm.rate;
export const dB = (v: number) =>
  v === 0 ? "−∞" : (Math.round(200 * Math.log10(v)) / 10).toFixed(1);

export function frames(pcm: PCM, start: number, end: number) {
  const { channels, rate } = pcm;
  const offset = clamp(Math.round(start * rate), 0, channels[0].length - 1);
  const stop = clamp(Math.round(end * rate), offset + 1, channels[0].length);
  return { offset, stop, count: stop - offset };
}

// Keep short handles around the audible section so consonants aren't cut off.
export function trimSilence(pcm: PCM, start: number, end: number) {
  const { offset, stop } = frames(pcm, start, end);
  const threshold = 10 ** (-45 / 20);
  const padding = Math.round(pcm.rate * 0.01);
  const quiet = (i: number) => {
    for (const channel of pcm.channels)
      if (Math.abs(channel[i]) >= threshold) return false;
    return true;
  };
  let first = offset;
  let last = stop;
  while (first < last && quiet(first)) first++;
  if (first === last) return null;
  while (quiet(last - 1)) last--;
  const a = Math.max(
    start,
    Math.floor(((first - padding) / pcm.rate) * 1000) / 1000,
  );
  const b = Math.min(
    end,
    Math.ceil(((last + padding) / pcm.rate) * 1000) / 1000,
  );
  return {
    start: Math.max(start, Math.min(a, end - 0.05)),
    end: Math.min(end, Math.max(b, a + 0.05)),
  };
}

export function wavSize(count: number, channels: number, bits: 16 | 24) {
  const bytes = (count * channels * bits) / 8;
  return 44 + bytes + (bytes % 2);
}

export function processAudio(pcm: PCM, start: number, end: number, mix: Mix) {
  const { channels, rate } = pcm;
  const { offset, stop, count: n } = frames(pcm, start, end);
  const output = Array.from(
    { length: mix.mono ? 1 : channels.length },
    () => new Float32Array(n),
  );
  const highPass = rate / (rate + 2 * Math.PI * mix.lowCut);
  const lowPass = 1 - Math.exp((-2 * Math.PI * mix.highCut) / rate);
  const previous = new Float32Array(output.length);
  const high = new Float32Array(output.length);
  const low = new Float32Array(output.length);
  const gateThreshold = 10 ** (mix.gate / 20);
  const gateRelease = Math.exp(-1 / (rate * 0.06));
  const gateAttack = 1 - Math.exp(-1 / (rate * 0.0015));
  const gateDecay = 1 - Math.exp(-1 / (rate * 0.019));
  let envelope = 0,
    gateGain = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = mix.reverse ? stop - 1 - i : offset + i;
    let amp = 0;
    for (let j = 0; j < output.length; j++) {
      let v = channels[j][t];
      if (mix.mono && channels.length > 1)
        v = (channels[0][t] + channels[1][t]) * 0.5;
      if (mix.lowCut) {
        high[j] = highPass * (high[j] + v - previous[j]);
        previous[j] = v;
        v = high[j];
      }
      if (mix.highCut) {
        low[j] += lowPass * (v - low[j]);
        v = low[j];
      }
      output[j][i] = v;
      amp = Math.max(amp, Math.abs(v));
    }
    let factor = 1;
    if (mix.gate > -80) {
      envelope = Math.max(amp, envelope * gateRelease);
      const target = envelope >= gateThreshold ? 1 : 0;
      gateGain +=
        (target - gateGain) * (target > gateGain ? gateAttack : gateDecay);
      factor = gateGain;
    }
    if (mix.fadeIn) factor *= Math.min(1, i / (rate * mix.fadeIn));
    if (mix.fadeOut) factor *= Math.min(1, (n - i - 1) / (rate * mix.fadeOut));
    if (factor !== 1)
      for (let j = 0; j < output.length; j++) output[j][i] *= factor;
    peak = Math.max(peak, amp * factor);
  }
  const gain = 10 ** (mix.level / 20) / (mix.normalize && peak > 0 ? peak : 1);
  let clipped = 0;
  for (const channel of output) {
    for (let i = 0; i < n; i++) {
      const value = channel[i] * gain;
      if (Math.abs(value) > 1.000001) clipped++;
      channel[i] = clamp(value, -1, 1);
    }
  }
  return { rate, channels: output, peak: Math.min(1, peak * gain), clipped };
}

function quantize(sample: number, scale: number) {
  const value = clamp(sample, -1, 1);
  return Math.min(scale - 1, Math.round(value * scale));
}

// Web Audio decodes integer PCM by dividing by 2^(bits-1).
export function copyPreview(
  source: Float32Array,
  dest: Float32Array,
  bits: 16 | 24,
) {
  const scale = 2 ** (bits - 1);
  for (let i = 0; i < source.length; i++)
    dest[i] = quantize(source[i], scale) / scale;
}

// Interleaved, signed little-endian PCM.
export function encodeWav(pcm: PCM, bits: 16 | 24) {
  const count = pcm.channels.length,
    n = pcm.channels[0].length;
  const block = (count * bits) / 8;
  const bytes = n * block;
  const data = new ArrayBuffer(wavSize(n, count, bits));
  const v = new DataView(data);
  function text(i: number, s: string) {
    for (let k = 0; k < s.length; k++) v.setUint8(i + k, s.charCodeAt(k));
  }
  text(0, "RIFF");
  v.setUint32(4, data.byteLength - 8, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, count, true);
  v.setUint32(24, pcm.rate, true);
  v.setUint32(28, pcm.rate * block, true);
  v.setUint16(32, block, true);
  v.setUint16(34, bits, true);
  text(36, "data");
  v.setUint32(40, bytes, true);
  const max = 2 ** (bits - 1);
  let p = 44;
  for (let i = 0; i < n; i++)
    for (const ch of pcm.channels) {
      const int = quantize(ch[i], max);
      v.setUint16(p, int & 65535, true);
      p += 2;
      if (bits === 24) v.setUint8(p++, (int >> 16) & 255);
    }
  return data;
}

export function peakPairs(
  input: PCM,
  count: number,
  startTime = 0,
  endTime = lengthOf(input),
) {
  const { offset, count: length } = frames(input, startTime, endTime);
  return Array.from({ length: count }, (_, i) => {
    const start = offset + Math.floor((i * length) / count);
    const stop = Math.max(
      start + 1,
      offset + Math.floor(((i + 1) * length) / count),
    );
    let lo = 0,
      hi = 0;
    for (const ch of input.channels)
      for (let j = start; j < stop; j++) {
        lo = Math.min(lo, ch[j]);
        hi = Math.max(hi, ch[j]);
      }
    return { lo, hi };
  });
}

export function makeDemo(): PCM {
  const rate = 44100;
  const notes = [
    261.626, 329.628, 391.995, 493.88, 587.33, 392, 349.23, 293.66,
  ];
  const channels = [0, 1].map((n) => {
    let seed = n + 7;
    return Float32Array.from({ length: rate * 12 }, (_, i) => {
      const t = i / rate;
      const beat = Math.floor(t * 2);
      const f = notes[beat % 8] * (1 + n * 0.001) * (beat >= 16 ? 0.5 : 1);
      const dt = t % 0.5;
      const phase = Math.PI * 2 * f * t;
      const envelope =
        clamp(dt * 90) *
        Math.exp(-dt * (4 + (beat % 5))) *
        clamp((0.5 - dt) * 55);
      const sound =
        0.43 * Math.sin(phase) +
        0.11 * Math.sin(phase * 2) +
        0.061 * Math.sin(phase * 3);
      seed = (seed * 16807) % 2147483647;
      const noise =
        (seed / 2147483647 - 0.5) * 0.009 + 0.014 * Math.sin(96 * Math.PI * t);
      return noise + sound * envelope * (0.6 + 0.42 * Math.sin(t * 0.97) ** 2);
    });
  });
  return { rate, channels };
}
