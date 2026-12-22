// The sample recording: a small speech synthesizer says "One, two. One, two.
// No more hum." into a bad microphone. The voice is a buzz like that of vocal
// cords, sent through five resonances that move the way a mouth does. Mains
// hum, hiss and a click are added on purpose, so there is something to polish.
import { FilterBank, highPass, lowPass } from "./filters";
import { clamp, mix, type PCM, type Samples, toGain } from "./pcm";

export const sampleRate = 44_100;
export const sampleSeconds = 8.6;
/** What the sample says, and when: start of each sentence in seconds. */
export const sampleWords = [
  { at: 1.15, text: "One, two." },
  { at: 3.45, text: "One, two." },
  { at: 6.05, text: "No more hum." },
] as const;
/** The moment of the click. */
export const clickAt = 2.72;

/** Seconds, three resonances in Hz, then how much voice, breath, hiss of a consonant, and nose, from 0 to 1. */
type Pose = readonly [at: number, first: number, second: number, third: number, voice: number, breath: number, burst: number, nose: number];

const one: Pose[] = [
  [0, 300, 620, 2200, 0, 0, 0, 0],
  [0.03, 300, 620, 2200, 0.5, 0, 0, 0],
  [0.09, 330, 690, 2200, 0.72, 0, 0, 0],
  [0.165, 650, 1180, 2400, 1, 0, 0, 0],
  [0.25, 630, 1250, 2450, 0.95, 0, 0, 0.1],
  [0.305, 480, 1450, 2500, 0.6, 0, 0, 0.7],
  [0.335, 280, 1500, 2550, 0.42, 0, 0, 1],
  [0.42, 280, 1500, 2550, 0.28, 0, 0, 1],
  [0.46, 280, 1500, 2550, 0, 0, 0, 1],
];
const two: Pose[] = [
  [0, 300, 1800, 2700, 0, 0, 0, 0],
  [0.062, 300, 1800, 2700, 0, 0, 0, 0],
  [0.066, 320, 1800, 2700, 0, 0.1, 1, 0],
  [0.08, 350, 1780, 2650, 0, 0.5, 0.4, 0],
  [0.105, 350, 1700, 2550, 0.1, 0.5, 0.05, 0],
  [0.125, 340, 1600, 2450, 0.6, 0.12, 0, 0],
  [0.17, 320, 1300, 2300, 1, 0.02, 0, 0],
  [0.27, 310, 1020, 2250, 0.88, 0, 0, 0],
  [0.36, 310, 960, 2250, 0.5, 0, 0, 0],
  [0.43, 310, 960, 2250, 0, 0, 0, 0],
];
const noMoreHum: Pose[] = [
  [0, 280, 1500, 2550, 0, 0, 0, 1],
  [0.025, 280, 1500, 2550, 0.4, 0, 0, 1],
  [0.085, 280, 1500, 2550, 0.45, 0, 0, 1],
  [0.12, 560, 1080, 2400, 1, 0, 0, 0.15],
  [0.2, 520, 960, 2350, 1, 0, 0, 0],
  [0.29, 390, 830, 2300, 0.8, 0, 0, 0.2],
  [0.335, 280, 980, 2250, 0.45, 0, 0, 1],
  [0.4, 280, 980, 2250, 0.45, 0, 0, 1],
  [0.435, 520, 850, 2350, 0.95, 0, 0, 0.15],
  [0.53, 500, 880, 2250, 0.95, 0, 0, 0],
  [0.63, 430, 1230, 1680, 0.75, 0, 0, 0],
  [0.69, 450, 1230, 1800, 0.3, 0.15, 0, 0],
  [0.72, 600, 1190, 2350, 0, 0.5, 0, 0],
  [0.785, 630, 1190, 2400, 0.35, 0.4, 0, 0],
  [0.83, 650, 1190, 2400, 1, 0.05, 0, 0],
  [0.94, 620, 1130, 2400, 0.95, 0, 0, 0.2],
  [0.99, 420, 1020, 2300, 0.6, 0, 0, 0.8],
  [1.03, 280, 980, 2250, 0.48, 0, 0, 1],
  [1.2, 280, 980, 2250, 0.34, 0, 0, 1],
  [1.3, 280, 980, 2250, 0, 0, 0, 1],
];
/** Each word: when it starts, how it moves, and its melody as [seconds, Hz]. */
const score: { at: number; poses: Pose[]; melody: [number, number][] }[] = [
  { at: 1.15, poses: one, melody: [[0, 122], [0.17, 131], [0.46, 118]] },
  { at: 1.62, poses: two, melody: [[0, 118], [0.17, 112], [0.43, 92]] },
  { at: 3.45, poses: one, melody: [[0, 124], [0.17, 134], [0.46, 120]] },
  { at: 3.92, poses: two, melody: [[0, 118], [0.17, 114], [0.43, 90]] },
  { at: 6.05, poses: noMoreHum, melody: [[0, 116], [0.16, 138], [0.36, 121], [0.5, 124], [0.72, 112], [0.88, 126], [1.3, 86]] },
];

/** Smooth between the two entries around a moment. */
function between<Row extends readonly number[]>(rows: readonly Row[], at: number, column: number): number {
  let index = 0;
  while (index + 1 < rows.length && rows[index + 1][0] <= at) index += 1;
  const from = rows[index];
  const to = rows[Math.min(rows.length - 1, index + 1)];
  const part = to[0] > from[0] ? clamp((at - from[0]) / (to[0] - from[0])) : 0;
  return mix(from[column], to[column], part * part * (3 - 2 * part));
}

/** The same chance every time, so the sample is the same on every device. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    // 48271 times the state, modulo 2^31 - 1, in steps that all fit into whole numbers of 32 bits.
    state = 48_271 * (state % 44_488) - 3399 * ((state / 44_488) | 0);
    if (state < 0) state += 2_147_483_647;
    return (state / 2_147_483_647) * 2 - 1;
  };
}

/** One resonance of the mouth: loud at its own frequency, quieter around it. */
class Resonance {
  private y1 = 0;
  private y2 = 0;
  private b = 0;
  private c = 0;
  private a = 1;
  tune(frequency: number, width: number): void {
    const narrow = Math.exp((-Math.PI * width) / sampleRate);
    this.b = 2 * narrow * Math.cos((2 * Math.PI * frequency) / sampleRate);
    this.c = -narrow * narrow;
    this.a = 1 - this.b - this.c;
  }
  next(x: number): number {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** The voice alone, without the bad microphone. */
export function speak(): Samples {
  const out = new Float32Array(Math.round(sampleSeconds * sampleRate));
  const chance = dice(20_617);
  for (const { at, poses, melody } of score) {
    const start = Math.round(at * sampleRate);
    const length = Math.round((poses.at(-1) as Pose)[0] * sampleRate) + 1500;
    const mouth = Array.from({ length: 5 }, () => new Resonance());
    const teeth = [new Resonance(), new Resonance()];
    teeth[0].tune(3900, 1400);
    teeth[1].tune(6200, 2600);
    let phase = 0;
    let flow = 0;
    let soft = 0;
    let dull = 0;
    let voice = 0;
    let breath = 0;
    let burst = 0;
    let nose = 0;
    let pitch = 100;
    for (let index = 0; index < length; index += 1) {
      if (index % 32 === 0) {
        const time = index / sampleRate;
        voice = between(poses, time, 4);
        breath = between(poses, time, 5);
        burst = between(poses, time, 6);
        nose = between(poses, time, 7);
        // No two periods of a voice are quite the same length.
        pitch = between(melody, time, 1) * (1 + 0.006 * chance() + 0.012 * Math.sin(time * 33));
        mouth[0].tune(between(poses, time, 1), 60 + 60 * nose);
        mouth[1].tune(between(poses, time, 2), 85 + 80 * nose);
        mouth[2].tune(between(poses, time, 3), 130 + 80 * nose);
        mouth[3].tune(3400, 240);
        mouth[4].tune(4350, 320);
      }
      phase += pitch / sampleRate;
      if (phase >= 1) phase -= 1;
      // Air through the vocal cords: opens slowly, closes fast. What leaves the lips is its change.
      const opening = phase < 0.42 ? 0.5 * (1 - Math.cos((Math.PI * phase) / 0.42)) : phase < 0.6 ? Math.cos((Math.PI / 2) * ((phase - 0.42) / 0.18)) : 0;
      const push = (opening - flow) * 14;
      flow = opening;
      soft += 0.55 * (push - soft);
      const air = chance();
      let sound = voice * soft + breath * 0.22 * air + voice * 0.012 * air * opening;
      for (const resonance of mouth) sound = resonance.next(sound);
      dull += 0.075 * (sound - dull);
      sound = mix(sound, dull * 1.25, nose * 0.88);
      sound += burst * 0.35 * teeth[1].next(teeth[0].next(chance()));
      const place = start + index;
      if (place < out.length) out[place] += sound;
    }
  }
  // Peaks at -13 dB: the speaker sat too far away from the microphone.
  const highest = out.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const scale = toGain(-13) / highest;
  return out.map((value) => value * scale);
}

/** The recording as it came out of the microphone. */
export function makeVoice(): PCM {
  const samples = speak();
  const chance = dice(7);
  const hiss = new Float32Array(samples.length);
  for (let index = 0; index < hiss.length; index += 1) hiss[index] = chance();
  new FilterBank([highPass(sampleRate, 500, 0.6), lowPass(sampleRate, 15_000, 0.7)], 1).process([hiss]);
  // The mains swing 50 times a second. One swing with its overtones is worked out and then repeated.
  const hum = new Float64Array(sampleRate / 50);
  for (const [partial, level] of [[1, -39], [2, -43], [3, -44], [4, -52], [5, -49], [7, -55], [9, -60]])
    for (let index = 0; index < hum.length; index += 1) hum[index] += toGain(level) * Math.sin(2 * Math.PI * partial * (index / hum.length) + partial * 1.7);
  for (let index = 0; index < samples.length; index += 1) samples[index] += hiss[index] * 0.0085 + hum[index % hum.length];
  // Someone touches the plug: a crack of less than a millisecond.
  const crack = Math.round(clickAt * sampleRate);
  for (let index = 0; index < 34; index += 1) samples[crack + index] += 0.62 * Math.cos(index * 1.9) * Math.exp(-index / 7);
  return { rate: sampleRate, channels: [samples] };
}
