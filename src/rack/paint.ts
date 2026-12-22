// Drawing on glass: waveforms and spectrograms.
import { clamp, toDecibels, toGain } from "@/audio/pcm";
import { levelOfByte } from "@/audio/picture";

/** From silence to full level: glass, enamel blue, orange, almost white. */
const stops: readonly [number, readonly [number, number, number]][] = [
  [0, [13, 20, 28]],
  [0.24, [29, 42, 58]],
  [0.45, [61, 84, 112]],
  [0.62, [142, 92, 76]],
  [0.78, [244, 121, 46]],
  [0.92, [255, 180, 124]],
  [1, [255, 243, 230]],
];
/** Levels that the colours span, in dBFS. */
const darkest = -80;
const brightest = -16;

/** A colour for every byte of a spectrogram, for a gain in dB. */
export function palette(gain = 0): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, byte) => {
    const part = Math.min(1, Math.max(0, (levelOfByte(byte) + gain - darkest) / (brightest - darkest)));
    let index = 0;
    while (index + 2 < stops.length && stops[index + 1][0] <= part) index += 1;
    const [from, a] = stops[index];
    const [to, b] = stops[index + 1];
    const [red, green, blue] = a.map((value, channel) => Math.round(value + (b[channel] - value) * Math.min(1, (part - from) / (to - from))));
    return ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;
  });
}

/** Turns the bytes of a spectrogram into a picture. */
export function paintSpectrum(bytes: Uint8Array, width: number, height: number, colours: Uint32Array): ImageData {
  const image = new ImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  for (let at = 0; at < pixels.length; at += 1) pixels[at] = colours[bytes[at]];
  return image;
}

/** Gets a canvas ready for drawing in CSS pixels, sharp on every screen. */
export function ready(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const scale = Math.min(3, window.devicePixelRatio || 1);
  const across = Math.round(width * scale);
  const down = Math.round(height * scale);
  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
  }
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}

/** How much larger than life a wave is drawn, so that the louder of recording and result fills its window. Peaks in dBTP. */
export const liftFor = (...peaks: readonly (number | undefined)[]): number => 1 / toGain(clamp(Math.max(-40, ...peaks.filter((peak) => peak !== undefined && Number.isFinite(peak)).map(Number)), -40, 0));

/** One bar per column from the lowest to the highest value. `low` and `high` run from -1 to 1. */
export function drawWave(context: CanvasRenderingContext2D, columns: number, value: (column: number) => readonly [low: number, high: number], { top, height, colour, lift }: { top: number; height: number; colour: string; lift: number }): void {
  const middle = top + height / 2;
  const half = (height / 2) * lift;
  context.fillStyle = colour;
  context.beginPath();
  for (let column = 0; column < columns; column += 1) {
    const [low, high] = value(column);
    const from = middle - Math.min(1 / lift, high) * half;
    const to = middle - Math.max(-1 / lift, low) * half;
    context.rect(column, from - 0.5, 1, Math.max(1, to - from + 1));
  }
  context.fill();
}

/** Loudness of 96 bands from low to high, from 0 to 1. */
export function spectrumOf(picture: Uint8Array, width: number, height: number, bands = 96): Float32Array {
  return Float32Array.from({ length: bands }, (_, band) => {
    const last = Math.ceil(height - (band * height) / bands);
    const first = Math.max(0, Math.min(last - 1, Math.floor(height - ((band + 1) * height) / bands)));
    let sum = 0;
    let count = 0;
    for (let row = first; row < last; row += 1) {
      for (let column = 0; column < width; column += 4) {
        sum += toGain(levelOfByte(picture[row * width + column]));
        count += 1;
      }
    }
    return clamp((toDecibels(sum / count) + 84) / 60);
  });
}
