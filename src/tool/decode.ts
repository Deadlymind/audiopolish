// Keep the source sample rate and preserve the integer scale on WAV imports.
// Browser decoders can resample or normalize the two polarities differently.
export function readPCM(bytes: ArrayBuffer, limit: number) {
  if (bytes.byteLength < 44) return;
  const v = new DataView(bytes);
  if (v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return;
  const end = Math.min(bytes.byteLength, v.getUint32(4, true) + 8);
  let channels = 0, rate = 0, width = 0;
  for (let cursor = 12; cursor + 8 <= end;) {
    const tag = v.getUint32(cursor);
    const length = v.getUint32(cursor + 4, true);
    const data = cursor + 8;
    if (data + length > end) return;
    cursor = data + length + (length & 1);
    if (tag === 0x666d7420) {
      if (length < 16 || v.getUint16(data, true) !== 1) return;
      channels = v.getUint16(data + 2, true);
      rate = v.getUint32(data + 4, true);
      width = v.getUint16(data + 14, true) / 8;
      if (channels < 1 || channels > 2) throw Error("Choose mono or stereo audio.");
      if ((width !== 2 && width !== 3) || rate < 8000 || rate > 96000) return;
      if (v.getUint16(data + 12, true) !== width * channels) return;
    } else if (tag === 0x64617461 && channels) {
      const count = length / (width * channels);
      if (!Number.isInteger(count)) return;
      if (count < rate * 0.1 || count > rate * limit)
        throw Error("Choose audio between 0.1 and " + limit + " seconds long.");
      const samples = Array.from({ length: channels }, () => new Float32Array(count));
      let offset = data;
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < channels; c++) {
          samples[c][i] = width === 2
            ? v.getInt16(offset, true) / 32768
            : (v.getUint16(offset, true) | (v.getInt8(offset + 2) << 16)) / 8388608;
          offset += width;
        }
      }
      return { numberOfChannels: channels, sampleRate: rate, getChannelData: (index: number) => samples[index] };
    }
  }
}

export async function decode(file: File, limit: number) {
  if (file.size > 65 * 1024 * 1024)
    throw Error("Choose a file smaller than 65 MB.");
  const bytes = await file.arrayBuffer();
  const lossless = readPCM(bytes, limit);
  if (lossless) return lossless;
  const ctx = new AudioContext();
  try {
    const data = await ctx.decodeAudioData(bytes);
    if (data.duration > limit || data.duration < 0.1)
      throw Error("Choose audio between 0.1 and " + limit + " seconds long.");
    return data;
  } finally {
    await ctx.close();
  }
}
