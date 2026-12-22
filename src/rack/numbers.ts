// How values are written, in the words and signs of the chosen language.
import { locale, t } from "@/i18n";

const formats = new Map<string, Intl.NumberFormat>();
export function digits(value: number, count = 0, grouped = false): string {
  const key = `${locale()} ${count} ${grouped}`;
  let format = formats.get(key);
  if (!format) {
    // Latin digits everywhere: meters and scales are read next to each other.
    format = new Intl.NumberFormat(`${locale()}-u-nu-latn`, { minimumFractionDigits: count, maximumFractionDigits: count, useGrouping: grouped });
    formats.set(key, format);
  }
  // No "-0.0", and a real minus sign.
  const text = format.format(Math.abs(value) < 0.5 * 10 ** -count ? 0 : value);
  return text.replace("-", "−");
}

/** Where the digits begin that other keyboards write: Arabic, Persian and Urdu, Hindi, Bengali, and wide ones. */
const zeros = [0x0660, 0x06f0, 0x0966, 0x09e6, 0xff10];
function latin(digit: string): string {
  const code = digit.codePointAt(0) ?? 0;
  const zero = zeros.find((first) => code >= first && code < first + 10);
  return zero === undefined ? digit : String(code - zero);
}

/** Reads what someone typed: "−16,5" as well as "-16.5", "١٦٫٥" or "2:05.5" for minutes. */
export function parsed(text: string): number | null {
  // Without the invisible marks that hold a minus sign on its side in Arabic.
  const clean = text
    .replace(/[\p{Cf}\s]/gu, "")
    .replace(/\p{Nd}/gu, latin)
    .replace(/[−–－]/g, "-")
    .replace(/[,٫，]/, ".");
  const minutes = /^(\d+):(\d{1,2}(?:\.\d*)?)$/.exec(clean);
  if (minutes) return Number(minutes[1]) * 60 + Number(minutes[2]);
  const number = /^[-+]?\d*\.?\d+/.exec(clean) ?? /^[-+]?\d+/.exec(clean);
  return number ? Number(number[0]) : null;
}

/** Running text in which a number and its unit stay on one line. */
export const tied = (text: string): string => text.replace(/(\d) (?=(?:LUFS|LU|dB|Hz|GB)\b)/g, "$1\u00a0");

/** 0:08.60, or 1:02:03.40 for long recordings. */
export function clock(seconds: number, fraction = 2): string {
  const scale = 10 ** fraction;
  const ticks = Math.round(Math.max(0, seconds) * scale);
  const whole = Math.floor(ticks / scale);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const rest = String(whole % 60).padStart(2, "0") + (fraction ? `.${String(ticks % scale).padStart(fraction, "0")}` : "");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export const inDecibels = (value: number, count = 0): string => t("{value} dB", { value: Number.isFinite(value) ? digits(value, count) : "−∞" });
/** The standard knows no loudness below -70. Noise is measured without that limit. */
export const inLufs = (value: number, lowest = -70): string => (Number.isFinite(value) && value > lowest ? `${digits(value, 1)} LUFS` : "−∞ LUFS");
export const inHertz = (value: number): string => (value >= 1000 ? t("{value} kHz", { value: digits(value / 1000, value % 1000 && value < 10_000 ? 1 : 0) }) : t("{value} Hz", { value: digits(value) }));
export const inSeconds = (value: number, count = 1): string => t("{value} s", { value: digits(value, count) });
