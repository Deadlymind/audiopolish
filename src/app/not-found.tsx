import "./reading.css";

export const metadata = {
  title: { absolute: "Page not found · AudioPolish" },
  robots: { index: false },
};

export default function NotFound() {
  return (
    <section className="lost">
      <svg viewBox="0 0 416 96" aria-hidden="true">
        <path d="M0 48H150L158 30L166 66L172 48H416" fill="none" stroke="var(--live)" strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <h1>Page not found</h1>
      <p>Nothing but a click on this line. The address may be mistyped, or the page has moved.</p>
      <div>
        <a className="key main" href="/editor/">
          Open editor
        </a>
        <a className="key" href="/">
          Home
        </a>
      </div>
    </section>
  );
}
