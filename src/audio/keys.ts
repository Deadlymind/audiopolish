// The second sample: a slow melody on something like an electric piano, two
// channels, with a little hum and hiss.
import { clamp, type PCM } from "./pcm";

const notes = [261.626, 329.628, 391.995, 493.88, 587.33, 392, 349.23, 293.66];

export function makeKeys(): PCM {
  const rate = 44_100;
  const channels = [0, 1].map((side) => {
    let seed = side + 7;
    return Float32Array.from({ length: rate * 12 }, (_, at) => {
      const time = at / rate;
      const beat = Math.floor(time * 2);
      const since = time % 0.5;
      const phase = 2 * Math.PI * notes[beat % 8] * (1 + side * 0.001) * (beat >= 16 ? 0.5 : 1) * time;
      const strike = clamp(since * 90) * Math.exp(-since * (4 + (beat % 5))) * clamp((0.5 - since) * 55);
      const tone = 0.43 * Math.sin(phase) + 0.11 * Math.sin(phase * 2) + 0.061 * Math.sin(phase * 3);
      seed = (seed * 16_807) % 2_147_483_647;
      const noise = (seed / 2_147_483_647 - 0.5) * 0.009 + 0.014 * Math.sin(96 * Math.PI * time);
      return noise + tone * strike * (0.6 + 0.42 * Math.sin(time * 0.97) ** 2);
    });
  });
  return { rate, channels };
}
