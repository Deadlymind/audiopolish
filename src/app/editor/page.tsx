import Editor from "@/tool";
import { pageMetadata } from "../product";

export const metadata = pageMetadata("/editor/", "Editor", "Trim a recording, remove hum, hiss and clicks, set its loudness and save it as WAV, FLAC, Opus or M4A. In your browser, without an upload.");

export default function Page() {
  return <Editor />;
}
