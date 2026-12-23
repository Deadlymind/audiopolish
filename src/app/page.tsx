import { Home } from "./pages";
import { product as p } from "./product";
export default function Page() {
  return (
    <>
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: p.name,
          url: p.url,
          description: p.headline,
          applicationCategory: "UtilitiesApplication",
          operatingSystem: "Any",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        })}
      </script>
      <Home />
    </>
  );
}
