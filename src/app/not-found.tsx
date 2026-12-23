import { Launch } from "./pages";
export const metadata = {
  title: { absolute: "Page not found · AudioPolish" },
  robots: { index: false },
};
export default function NotFound() {
  return (
    <section className="site-article">
      <span className="eyebrow">404</span>
      <h1>Page not found</h1>
      <div className="site-links">
        <Launch />
        <a href="/" className="btn">
          Home
        </a>
      </div>
    </section>
  );
}
