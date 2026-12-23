import { ImageResponse } from "next/og";
import { product as p } from "./product";
export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function Image() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        flexDirection: "column",
        background: p.color,
        color: "#fff",
        padding: 78,
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", fontSize: 32 }}>DEADLYMIND / LOADOUT</div>
      <div style={{ display: "flex", fontSize: 136, letterSpacing: -8 }}>
        {p.name}
      </div>
      <div style={{ display: "flex", fontSize: 44, maxWidth: 910 }}>
        {p.headline}
      </div>
    </div>,
    size,
  );
}
