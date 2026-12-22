import Batch from "@/batch";
import { pageMetadata } from "../product";

export const metadata = pageMetadata("/batch/", "Many files", "Remove noise from many recordings at once and bring them all to the same loudness. Download them one by one or as a ZIP file. In your browser, without an upload.");

export default function Page() {
  return <Batch />;
}
