import { pageMetadata, FAQ } from "../pages";

export const metadata = pageMetadata("/faq/", "FAQ");
export default function Page() {
  return <FAQ />;
}
