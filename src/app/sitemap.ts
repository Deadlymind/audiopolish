import type { MetadataRoute } from "next";
import { product } from "./product";

export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/editor/", "/batch/", "/guide/", "/faq/", "/privacy/"].map((path) => ({ url: product.url + path }));
}
