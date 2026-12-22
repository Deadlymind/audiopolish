// The app's icon as PNG files, drawn from icon.svg at build time.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const dynamicParams = false;

const files: Record<string, { size: number; full?: boolean }> = {
  "192.png": { size: 192 },
  "512.png": { size: 512 },
  // These two are cut to a shape by the device, so the colour runs to the edge.
  "maskable.png": { size: 512, full: true },
  "apple.png": { size: 180, full: true },
};

export const generateStaticParams = () => Object.keys(files).map((file) => ({ file }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { size, full } = files[(await params).file];
  const svg = await readFile(path.join(process.cwd(), "src/app/icon.svg"), "utf8");
  const background = full ? (svg.match(/<rect[^>]*\sfill="(#[0-9a-f]{3,8})"/i)?.[1] ?? "#ffffff") : "transparent";
  // Android shows a circle of 80 %. At three quarters even square drawings stay inside it.
  const inner = Math.round(size * (full ? 0.75 : 1));
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background }}>
      {/* biome-ignore lint/performance/noImgElement: this is drawn into a picture, not shown on a page */}
      <img alt="" width={inner} height={inner} src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} />
    </div>,
    { width: size, height: size },
  );
}
