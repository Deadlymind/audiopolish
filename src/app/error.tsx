"use client";
import "./reading.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="lost">
      <h1>Something came loose</h1>
      <p>This page stopped because of a mistake in it. Your recording and its settings are still kept in this browser. Try again, or open the editor anew.</p>
      <div>
        <button className="key main" type="button" onClick={reset}>
          Try again
        </button>
        <a className="key" href="/editor/">
          Open editor
        </a>
      </div>
    </section>
  );
}
