export async function decode(file: File, limit: number) {
  if (file.size > 65 * 1024 * 1024)
    throw Error("Choose a file smaller than 65 MB.");
  const ctx = new AudioContext();
  try {
    const data = await ctx.decodeAudioData(await file.arrayBuffer());
    if (data.duration > limit || data.duration < 0.1)
      throw Error("Choose audio between 0.1 and " + limit + " seconds long.");
    return data;
  } finally {
    await ctx.close();
  }
}
