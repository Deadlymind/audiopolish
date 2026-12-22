import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";
export default () =>
  appManifest(product.id, {
    description: product.description,
    themeColor: "#c3ccd8",
    backgroundColor: "#dde2e9",
    shortcuts: [
      { name: "Editor", url: "/editor/" },
      { name: "Many files", url: "/batch/" },
    ],
  });
