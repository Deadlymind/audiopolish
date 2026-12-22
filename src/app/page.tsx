import { firstState } from "@/home/first";
import { Home } from "@/home/Home";
import { product } from "./product";

export default function Page() {
  return (
    <>
      <script type="application/ld+json">{JSON.stringify({ "@context": "https://schema.org", "@type": "WebApplication", name: product.name, url: product.url, description: product.description, applicationCategory: "MultimediaApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } })}</script>
      <Home first={firstState()} />
    </>
  );
}
