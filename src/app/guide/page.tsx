import { pageMetadata, Guide } from "../pages";

export const metadata = pageMetadata("/guide/", "How it works");
export default function Page() {
  return <Guide />;
}
