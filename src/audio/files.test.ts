import { describe, expect, it } from "vitest";
import { ascii, type Bytes, concat, crc16, crc8, crcOgg, crcZip, pack } from "./bytes";
import { FlacWriter } from "./flac";
import { mp4Aac } from "./mp4";
import { oggOpus } from "./ogg";
import { type Samples, silence, toDecibels } from "./pcm";
import { Resampler } from "./resample";
import { sampleRateOf } from "./sniff";
import { readWavHeader, readWavSamples, wavSize, WavWriter } from "./wav";
import { Rounder } from "./whole";
import { checksum, distinct, zip } from "./zip";

let seed = 9;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};
/** Sound that a file of so many bits can hold exactly. */
const exact = (count: number, bits: number, shape: (at: number) => number): Samples => Float32Array.from({ length: count }, (_, at) => Math.round(shape(at) * 2 ** (bits - 1)) / 2 ** (bits - 1));
const wave = (at: number) => 0.4 * Math.sin(at / 9) + 0.2 * Math.sin(at / 41) + 0.01 * random();

function write(writer: { push(block: Samples[], count: number): void; finish(): Bytes[] }, sound: Samples[], portion = 1000): Bytes {
  for (let at = 0; at < sound[0].length; at += portion) writer.push(sound.map((samples) => samples.subarray(at, at + portion)), Math.min(portion, sound[0].length - at));
  return concat(writer.finish());
}
function readWav(bytes: Bytes): { rate: number; channels: Samples[] } {
  const header = readWavHeader(bytes, bytes.length);
  if (!header) throw new Error("no WAV");
  const channels = silence(header.channels, header.size / (header.channels * (header.bits / 8)));
  readWavSamples(bytes.subarray(header.start, header.start + header.size), header, channels, 0);
  return { rate: header.rate, channels };
}

describe("checksums", () => {
  it("match the published check values", () => {
    const check = ascii("123456789");
    expect(crc8(check)).toBe(0xf4);
    expect(crc16(check)).toBe(0xfee8);
    expect(crcZip(check)).toBe(0xcbf43926);
    expect(crcZip(ascii("6789"), crcZip(ascii("12345")))).toBe(0xcbf43926);
    // The Ogg variant is the one of the "MPEG-2" family with a start of zero.
    expect(crcOgg(check)).toBe(0x89a1897f);
  });
});

describe("WAV", () => {
  it("gives back exactly what fits into 16 and 24 bits", () => {
    for (const bits of [16, 24] as const) {
      const sound = [exact(3001, bits, wave), exact(3001, bits, (at) => -wave(at))];
      const bytes = write(new WavWriter(22_050, 2, bits), sound);
      expect(bytes.length).toBe(wavSize(3001, 2, bits));
      expect(readWav(bytes)).toEqual({ rate: 22_050, channels: sound });
    }
  });
  it("pads odd lengths and holds full scale on both sides", () => {
    const bytes = write(new WavWriter(48_000, 1, 24), [Float32Array.of(-1)]);
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(48);
    expect(view.getUint32(40, true)).toBe(3);
    expect(view.getUint8(46)).toBe(128);
    const stereo = new DataView(write(new WavWriter(48_000, 2, 16), [Float32Array.of(1), Float32Array.of(0)]).buffer);
    expect(stereo.getUint16(22, true)).toBe(2);
    expect(stereo.getInt16(44, true)).toBe(32_767);
    expect(stereo.getInt16(46, true)).toBe(0);
  });
  it("reads 8, 24 and 32 bits, floating point and the extended header", () => {
    const file = (format: Bytes, data: Bytes) => concat([pack(ascii("RIFF"), [0, -4], ascii("WAVELIST"), [3, -4], [0, 4], ascii("fmt "), [format.length, -4], format, ascii("data"), [data.length, -4]), data]);
    const format = (kind: number, channels: number, bits: number) => pack([kind, -2], [channels, -2], [44_100, -4], [(44_100 * channels * bits) / 8, -4], [(channels * bits) / 8, -2], [bits, -2]);
    expect(Array.from(readWav(file(format(1, 1, 8), Uint8Array.of(128, 0, 192))).channels[0])).toEqual([0, -1, 0.5]);
    expect(Array.from(readWav(file(format(1, 2, 24), pack([0, -3], [0x400000, -3], [-0x400000, -3], [-1, -3]))).channels[1])).toEqual([0.5, Math.fround(-1 / 8_388_608)]);
    expect(Array.from(readWav(file(format(1, 1, 32), pack([-0x40000000, -4]))).channels[0])).toEqual([-0.5]);
    expect(Array.from(readWav(file(format(3, 1, 32), new Uint8Array(Float32Array.of(0.25, -1.5, Number.NaN).buffer))).channels[0])).toEqual([0.25, -1.5, 0]);
    expect(Array.from(readWav(file(format(3, 1, 64), new Uint8Array(Float64Array.of(0.75).buffer))).channels[0])).toEqual([0.75]);
    const extended = concat([format(0xfffe, 1, 16), pack([22, -2], [16, -2], [4, -4], [1, -2], ascii("              "))]);
    expect(Array.from(readWav(file(extended, pack([0x4000, -2]))).channels[0])).toEqual([0.5]);
  });
  it("reads a recording that was cut off, and refuses other files", () => {
    const bytes = write(new WavWriter(8000, 1, 16), [exact(100, 16, wave)]);
    new DataView(bytes.buffer).setUint32(40, 0xffffffff, true);
    expect(readWav(bytes).channels[0]).toHaveLength(100);
    expect(readWavHeader(ascii("RIFF____WAVE"), 12)).toBeNull();
    expect(readWavHeader(ascii("ID3 and so on, not a wave at all"), 32)).toBeNull();
  });
});

describe("whole numbers", () => {
  it("adds a whisper of noise only where something is rounded", () => {
    const rounder = new Rounder(16);
    const out = new Int32Array(4000);
    rounder.round(new Float32Array(4000).fill(0.25), 4000, out);
    expect(new Set(out).size).toBe(1);
    rounder.round(new Float32Array(4000).fill(0.3 / 32_768), 4000, out);
    // The mean keeps what single steps cannot say.
    expect(out.reduce((sum, value) => sum + value, 0) / 4000).toBeCloseTo(0.3, 1);
    expect(Math.max(...out)).toBeLessThanOrEqual(2);
    expect(rounder.clipped).toBe(0);
    rounder.round(Float32Array.of(1.2, -1.3, 1, -1), 4, out);
    expect(rounder.clipped).toBe(2);
  });
});

/** A small FLAC decoder, only for this test. */
function readFlac(bytes: Uint8Array): { rate: number; bits: number; channels: number[][] } {
  let at = 0;
  const bit = () => (bytes[at >> 3] >> (7 - (at++ & 7))) & 1;
  const take = (count: number) => {
    let value = 0;
    for (let index = 0; index < count; index += 1) value = value * 2 + bit();
    return value;
  };
  const signed = (count: number) => {
    const value = take(count);
    return value >= 2 ** (count - 1) ? value - 2 ** count : value;
  };
  expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe("fLaC");
  at = 32;
  expect(take(8)).toBe(0x80);
  expect(take(24)).toBe(34);
  take(16 + 16);
  const smallest = take(24);
  const largest = take(24);
  const rate = take(20);
  const count = take(3) + 1;
  const bits = take(5) + 1;
  const total = take(36);
  at += 128;
  const channels: number[][] = Array.from({ length: count }, () => []);
  for (let frame = 0; channels[0].length < total; frame += 1) {
    const start = at >> 3;
    expect(take(16)).toBe(0xfff8);
    const size = take(4);
    take(4);
    const assignment = take(4);
    expect(take(3)).toBe(bits === 16 ? 4 : 6);
    expect(bit()).toBe(0);
    let number = take(8);
    if (number >= 0xc0) {
      const more = number >= 0xe0 ? 2 : 1;
      number &= more === 2 ? 15 : 31;
      for (let index = 0; index < more; index += 1) number = number * 64 + (take(8) & 63);
    }
    expect(number).toBe(frame);
    const length = size === 7 ? take(16) + 1 : 256 << (size - 8);
    const header = bytes.subarray(start, at >> 3);
    expect(take(8)).toBe(crc8(header));
    const parts = Array.from({ length: assignment < 8 ? assignment + 1 : 2 }, (_, channel) => {
      const side = (assignment === 8 && channel === 1) || (assignment === 9 && channel === 0) || (assignment === 10 && channel === 1);
      const wide = bits + (side ? 1 : 0);
      expect(bit()).toBe(0);
      const kind = take(6);
      expect(bit()).toBe(0);
      if (kind === 0) return new Array<number>(length).fill(signed(wide));
      if (kind === 1) return Array.from({ length }, () => signed(wide));
      const order = kind - 8;
      const values = Array.from({ length: order }, () => signed(wide));
      const parameterBits = take(2) === 1 ? 5 : 4;
      const partitions = 2 ** take(4);
      for (let index = 0; index < partitions; index += 1) {
        const parameter = take(parameterBits);
        for (let left = length / partitions - (index === 0 ? order : 0); left > 0; left -= 1) {
          let quotient = 0;
          while (!bit()) quotient += 1;
          const folded = quotient * 2 ** parameter + take(parameter);
          const rest = folded % 2 ? -(folded + 1) / 2 : folded / 2;
          const n = values.length;
          const guess = [0, values[n - 1], 2 * values[n - 1] - values[n - 2], 3 * values[n - 1] - 3 * values[n - 2] + values[n - 3], 4 * values[n - 1] - 6 * values[n - 2] + 4 * values[n - 3] - values[n - 4]][order];
          values.push(rest + guess);
        }
      }
      return values;
    });
    at = (at + 7) & ~7;
    const end = at >> 3;
    expect(take(16)).toBe(crc16(bytes.subarray(start, end)));
    const size2 = (at >> 3) - start;
    expect(size2).toBeGreaterThanOrEqual(smallest);
    expect(size2).toBeLessThanOrEqual(largest);
    for (let index = 0; index < length; index += 1) {
      const [a, b] = [parts[0][index], parts[1]?.[index] ?? 0];
      if (assignment < 8) parts.forEach((values, channel) => { channels[channel].push(values[index]); });
      else if (assignment === 8) channels.forEach((values, channel) => { values.push(channel ? a - b : a); });
      else if (assignment === 9) channels.forEach((values, channel) => { values.push(channel ? b : a + b); });
      else {
        const both = 2 * a + (b & 1);
        channels.forEach((values, channel) => { values.push((both + (channel ? -b : b)) / 2); });
      }
    }
  }
  expect(at >> 3).toBe(bytes.length);
  return { rate, bits, channels };
}

describe("FLAC", () => {
  const same = (sound: Samples[], rate: number, bits: 16 | 24) => {
    const bytes = write(new FlacWriter(rate, sound.length, bits), sound);
    const back = readFlac(bytes);
    expect(back.rate).toBe(rate);
    expect(back.bits).toBe(bits);
    back.channels.forEach((values, channel) => { expect(values).toEqual(Array.from(sound[channel], (value) => Math.round(value * 2 ** (bits - 1)))); });
    return bytes.length;
  };
  it("gives back every sample, in less space", () => {
    const length = 10_000;
    const left = exact(length, 16, wave);
    expect(same([left], 44_100, 16)).toBeLessThan(length * 2 * 0.7);
    expect(same([left, left.map((value, at) => (at % 3 ? value : value - 1 / 32_768))], 48_000, 16)).toBeLessThan(length * 2 * 0.75);
    same([exact(length, 24, wave), exact(length, 24, () => 1.9 * random())], 96_000, 24);
  });
  it("copes with silence, noise at full scale, odd rates and tiny files", () => {
    expect(same([new Float32Array(9000)], 22_050, 16)).toBeLessThan(100);
    same([exact(5000, 24, () => 1.99 * random())], 37_123, 24);
    same([exact(5, 16, wave)], 8000, 16);
    same([exact(4096 * 2 + 33, 16, (at) => (at % 100 < 50 ? 0.99 : -1)), exact(4096 * 2 + 33, 16, (at) => (at % 100 < 50 ? -1 : 0.99))], 44_100, 16);
  });
});

describe("Ogg", () => {
  it("puts packets into pages with the exact length", () => {
    const packets = Array.from({ length: 120 }, (_, index) => ({ bytes: new Uint8Array(index === 3 ? 510 : 40 + index).fill(index), samples: 960 }));
    const pages = oggOpus(packets, 1, 312, 100_000, 44_100);
    expect(String.fromCharCode(...pages[0].subarray(28, 36))).toBe("OpusHead");
    expect(pages[0][38] | (pages[0][39] << 8)).toBe(312);
    let sizes: number[] = [];
    pages.forEach((bytes, index) => {
      const view = new DataView(bytes.buffer);
      expect(view.getUint32(18, true)).toBe(index);
      const sum = view.getUint32(22, true);
      view.setUint32(22, 0);
      expect(crcOgg(bytes)).toBe(sum);
      expect(bytes[5]).toBe(index === 0 ? 2 : index === pages.length - 1 ? 4 : 0);
      if (index < 2) return;
      let size = 0;
      for (const part of bytes.subarray(27, 27 + bytes[26])) {
        size += part;
        if (part === 255) continue;
        sizes = [...sizes, size];
        size = 0;
      }
    });
    // 100312 samples need 105 packets, the rest is padding of the encoder.
    expect(sizes).toEqual(packets.slice(0, 105).map(({ bytes }) => bytes.length));
    expect(new DataView((pages.at(-1) as Bytes).buffer).getUint32(6, true)).toBe(100_312);
  });
});

describe("MP4", () => {
  it("writes an index that points at the frames", () => {
    const frames = [Uint8Array.of(1, 2, 3), Uint8Array.of(4, 5), Uint8Array.of(6)];
    const bytes = concat(mp4Aac(frames, Uint8Array.of(0x12, 0x08), 44_100, 1, 2500, 128_000));
    const view = new DataView(bytes.buffer);
    const names: string[] = [];
    const found = new Map<string, number>();
    const walk = (from: number, to: number) => {
      for (let at = from; at < to; at += view.getUint32(at)) {
        const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
        names.push(name);
        found.set(name, at + 8);
        if (["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"].includes(name)) walk(at + 8, at + view.getUint32(at));
      }
    };
    walk(0, bytes.length);
    expect(names).toEqual(["ftyp", "moov", "mvhd", "trak", "tkhd", "edts", "elst", "mdia", "mdhd", "hdlr", "minf", "smhd", "dinf", "dref", "stbl", "stsd", "stts", "stsc", "stsz", "stco", "mdat"]);
    const offset = view.getUint32((found.get("stco") ?? 0) + 8);
    expect(offset).toBe(found.get("mdat"));
    expect(Array.from(bytes.subarray(offset))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(view.getUint32((found.get("elst") ?? 0) + 8)).toBe(2500);
    expect(sampleRateOf(bytes)).toBe(44_100);
  });
});

describe("ZIP", () => {
  it("stores files, and gives doubles a name of their own", () => {
    const entry = (name: string, ...parts: Bytes[]) => ({ name, parts, size: concat(parts).length, sum: checksum(parts) });
    const bytes = concat(zip([entry("Größe.wav", ascii("ab"), ascii("c")), entry("größe.WAV", ascii("d"))]));
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(crcZip(ascii("abc")));
    expect(view.getUint32(18, true)).toBe(3);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50);
    expect(distinct(["a.wav", "A.wav", "a.wav", "b"])).toEqual(["a.wav", "A (2).wav", "a (3).wav", "b"]);
  });
});

describe("change of the sample rate", () => {
  const tone = (rate: number, frequency: number, count: number) => Float32Array.from({ length: count }, (_, at) => 0.5 * Math.sin((2 * Math.PI * frequency * at) / rate));
  const convert = (from: number, to: number, sound: Samples, portion: number) => {
    const resampler = new Resampler(from, to, 1);
    const parts: Samples[] = [];
    for (let at = 0; at < sound.length; at += portion) parts.push(resampler.push([sound.subarray(at, at + portion)])[0]);
    parts.push(resampler.finish()[0]);
    return Float32Array.from(parts.flatMap((part) => Array.from(part)));
  };
  it("keeps length, place and shape of a tone", () => {
    for (const [from, to] of [[44_100, 48_000], [48_000, 48_000], [96_000, 48_000], [22_050, 48_000], [8000, 48_000]]) {
      const out = convert(from, to, tone(from, 1000, from / 2), 777);
      expect(Math.abs(out.length - to / 2)).toBeLessThan(3);
      const ideal = tone(to, 1000, out.length);
      let worst = 0;
      for (let at = 500; at < out.length - 500; at += 1) worst = Math.max(worst, Math.abs(out[at] - ideal[at]));
      expect(toDecibels(worst)).toBeLessThan(-70);
    }
  });
  it("lets nothing in that the new rate cannot hold", () => {
    const out = convert(96_000, 48_000, tone(96_000, 30_000, 48_000), 5000).slice(1000, -1000);
    expect(toDecibels(Math.max(...out.map(Math.abs)))).toBeLessThan(-70);
  });
});

describe("sample rate of files", () => {
  const long = (...head: number[]) => Uint8Array.from([...head, ...new Array<number>(64).fill(0)]);
  it("is read from the first bytes", () => {
    expect(sampleRateOf(write(new WavWriter(11_025, 1, 16), [new Float32Array(20)]))).toBe(11_025);
    expect(sampleRateOf(write(new FlacWriter(96_000, 1, 24), [exact(200, 24, wave)]))).toBe(96_000);
    expect(sampleRateOf(concat(oggOpus([{ bytes: Uint8Array.of(1), samples: 960 }], 2, 312, 500, 44_100)))).toBe(48_000);
    expect(sampleRateOf(long(0xff, 0xfb, 0x90, 0x44))).toBe(44_100);
    expect(sampleRateOf(long(0xff, 0xf3, 0x94, 0x44))).toBe(24_000);
    expect(sampleRateOf(long(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 4, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfb, 0x98, 0x44))).toBe(32_000);
    expect(sampleRateOf(long(0xff, 0xf1, 0x50, 0x80))).toBe(44_100);
    // 22050 Hz in AAC usually means 44100 with a reconstructed upper half.
    expect(sampleRateOf(long(0xff, 0xf1, 0x5c, 0x80))).toBe(44_100);
    expect(sampleRateOf(long(0x1a, 0x45, 0xdf, 0xa3))).toBe(48_000);
    expect(sampleRateOf(new Uint8Array(100))).toBeNull();
  });
});
