// Small, valid, made-up files for the tests, built in code.
import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

export type Sample = { name: string; mimeType: string; buffer: Buffer };
const text = (name: string, mimeType: string, content: string): Sample => ({ name, mimeType, buffer: Buffer.from(content) });

/** A PNG of any size. `paint` returns red, green, blue and alpha for each pixel. */
export function png(width = 320, height = 200, paint: (x: number, y: number) => [number, number, number, number] = (x, y) => [(x * 255) / width, (y * 255) / height, 140, 255], name = "picture.png"): Sample {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) rows.set(paint(x, y).map(Math.round), y * (width * 4 + 1) + 1 + x * 4);
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return { name, mimeType: "image/png", buffer: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]) };
}

/** Mono or stereo sound: a tone that changes pitch halfway. */
export function wav(seconds = 2, channels = 1, rate = 44_100): Sample {
  const frames = Math.round(seconds * rate);
  const data = Buffer.alloc(frames * channels * 2);
  for (let frame = 0; frame < frames; frame += 1) {
    const pitch = frame < frames / 2 ? 330 : 495;
    const value = Math.round(Math.sin((2 * Math.PI * pitch * frame) / rate) * 12_000);
    for (let channel = 0; channel < channels; channel += 1) data.writeInt16LE(value, (frame * channels + channel) * 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * channels * 2, 28);
  head.writeUInt16LE(channels * 2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.concat([head, data]) };
}

/** A PDF with one line of text on each A5 page. */
export function pdf(pages = 2): Sample {
  const objects: string[] = [];
  const kids = Array.from({ length: pages }, (_, index) => `${4 + index * 2} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  for (let page = 1; page <= pages; page += 1) {
    const stream = `BT /F1 24 Tf 48 500 Td (Sample page ${page}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${3 + page * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let body = "%PDF-1.4\n";
  const starts = objects.map((object, index) => {
    const at = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const table = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return text("sample.pdf", "application/pdf", body);
}

const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];

/** A cube as a GLB model. */
export function glb(): Sample {
  const points = Buffer.alloc(8 * 12);
  corners.flat().forEach((value, index) => {
    points.writeFloatLE(value, index * 4);
  });
  const triangles = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const order = Buffer.alloc(triangles.length * 2);
  triangles.forEach((value, index) => {
    order.writeUInt16LE(value, index * 2);
  });
  const bin = Buffer.concat([points, order]);
  const json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 96, target: 34962 },
      { buffer: 0, byteOffset: 96, byteLength: 72, target: 34963 },
    ],
    buffers: [{ byteLength: 168 }],
  });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const head = Buffer.alloc(12);
  head.write("glTF");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const part = (type: number, data: Buffer) => {
    const start = Buffer.alloc(8);
    start.writeUInt32LE(data.length, 0);
    start.writeUInt32LE(type, 4);
    return Buffer.concat([start, data]);
  };
  return { name: "cube.glb", mimeType: "model/gltf-binary", buffer: Buffer.concat([head, part(0x4e4f534a, text), part(0x004e4942, bin)]) };
}

/** One file of every kind that travels between apps. */
export const samples = {
  image: () => png(),
  svg: () => text("mark.svg", "image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1f6f5c"/><path d="M18 40 32 16l14 24z" fill="#ffd95a"/></svg>'),
  pdf: () => pdf(),
  table: () => text("orders.csv", "text/csv", "Name,City,Amount\nAda Park,Oslo,120\nBruno Silva,Lisbon,85.5\nChidi Obi,Lagos,240\nDana Weiss,Vienna,60\n"),
  json: () => text("order.json", "application/json", '{"id": 7, "items": [{"sku": "A-1", "price": 12.5}, {"sku": "B-2", "price": 30}]}\n'),
  text: () => text("notes.txt", "text/plain", "First line of the notes.\n\nSecond line, with a number: 42.\n"),
  audio: () => wav(),
  model: () => glb(),
  mesh: () => text("cube.obj", "model/obj", `${corners.map((point) => `v ${point.join(" ")}`).join("\n")}\n${faces.map((face) => `f ${face.map((index) => index + 1).join(" ")}`).join("\n")}\n`),
  track: () =>
    text(
      "ride.gpx",
      "application/gpx+xml",
      `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Test</name><trkseg>${Array.from({ length: 40 }, (_, index) => `<trkpt lat="${46.5 + Math.sin(index / 6) * 0.02}" lon="${7.9 + index * 0.002}"><ele>${600 + index * 7}</ele><time>2026-05-01T08:${String(index).padStart(2, "0")}:00Z</time></trkpt>`).join("")}</trkseg></trk></gpx>`,
    ),
  calendar: () =>
    text(
      "calendar.ics",
      "text/calendar",
      ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", ...[5, 6, 7].flatMap((day) => ["BEGIN:VEVENT", `UID:${day}@example.com`, "DTSTAMP:20260101T000000Z", `DTSTART:2026010${day}T090000Z`, `DTEND:2026010${day}T1${day - 5}3000Z`, `SUMMARY:Meeting ${day}`, "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n"),
    ),
  // The same typeface that Next.js draws its social pictures with.
  font: (): Sample => ({ name: "Geist-Regular.ttf", mimeType: "font/ttf", buffer: readFileSync("node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf") }),
  chat: () => text("WhatsApp Chat with Sample.txt", "text/plain", Array.from({ length: 60 }, (_, index) => `${1 + (index % 12)}/${1 + (index % 27)}/26, ${1 + (index % 11)}:${String(index % 60).padStart(2, "0")} ${index % 2 ? "PM" : "AM"} - ${["Ada", "Bruno", "Chidi"][index % 3]}: Message number ${index} about lunch 😀`).join("\n")),
};
