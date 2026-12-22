export const product = {
  name: "AudioPolish",
  id: "audiopolish",
  /** One sentence for search engines and previews. */
  description: "Remove hum, hiss and clicks from a recording, set its loudness, shorten the pauses and save it as WAV, FLAC or Opus. Everything happens in your browser.",
  url: "https://audiopolish.deadlymind.com",
} as const;

export function pageMetadata(path: string, title: string, description: string = product.description) {
  const full = `${title} · ${product.name}`;
  return { title: full, description, alternates: { canonical: path }, openGraph: { title: full, description, url: path, siteName: product.name, type: "website" as const, images: [{ url: "/social/en.png", width: 1200, height: 630 }] } };
}
