import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  LockKeyhole,
  HardDrive,
  Download,
} from "lucide-react";
import { DesignNote } from "@/design/DesignSwitch";
import { product as p } from "./product";
import { guide as g } from "./guide-data";

export function pageMetadata(path: string, label: string) {
  return {
    title: label + " · " + p.name,
    description: p.guide,
    alternates: { canonical: path },
    openGraph: {
      title: label + " · " + p.name,
      description: p.guide,
      url: path,
    },
  };
}
export function Launch() {
  return (
    <a href="/editor/" className="btn primary site-launch">
      Open editor <ArrowRight size={19} aria-hidden="true" />
    </a>
  );
}
export function Preview() {
  return (
    <a className="site-preview" href="/editor/" aria-label="Open editor">
      <div className="site-stage">
        <img
          src="/example.jpg"
          alt={p.headline}
          width="1024"
          height="620"
          fetchPriority="high"
        />
      </div>
      <div className="site-caption">
        <span translate="no">{p.name}</span>
        <span>Example</span>
        <ArrowRight size={17} aria-hidden="true" />
      </div>
    </a>
  );
}
export function Steps() {
  return (
    <ol className="site-steps">
      {g.steps.map((step, i) => (
        <li key={step}>
          <span aria-hidden="true" className="site-number">
            {String(i + 1).padStart(2, "0")}
          </span>
          <p>{step}</p>
        </li>
      ))}
    </ol>
  );
}
export function Formats() {
  return (
    <dl className="site-formats">
      <div>
        <dt>Input</dt>
        <dd>{g.input}</dd>
      </div>
      <div>
        <dt>Output</dt>
        <dd>{g.output}</dd>
      </div>
    </dl>
  );
}
const privacy = [
  ["Files stay on your device", "Your files are processed in this tab."],
  [
    "Browser storage",
    "This browser remembers your language and theme. Clear site data to reset these preferences.",
  ],
  [
    "Downloads",
    "Export your work before you leave. Check the result for personal information before sharing.",
  ],
];
const icons = [LockKeyhole, HardDrive, Download];
export function Privacy() {
  return (
    <article className="site-article">
      <span className="eyebrow" translate="no">
        {p.name}
      </span>
      <h1>Privacy</h1>
      {privacy.map(([q, a], i) => {
        const Icon = icons[i];
        return (
          <section key={q} className="site-policy">
            <Icon size={21} />
            <div>
              <h2>{q}</h2>
              <p>{a}</p>
              {i === 1 ? <DesignNote /> : null}
            </div>
          </section>
        );
      })}
      <Launch />
    </article>
  );
}
export function FAQ() {
  const items = [
    [g.question, g.answer],
    ["Where are my files processed?", privacy[0][1]],
    ["What does this browser remember?", privacy[1][1]],
    ["How do I keep my work?", privacy[2][1]],
  ];
  return (
    <article className="site-article">
      <span className="eyebrow" translate="no">
        {p.name}
      </span>
      <h1>FAQ</h1>
      {items.map(([q, a], i) => (
        <details open={i === 0} key={q} className="site-answer">
          <summary>
            {q}
            <ChevronDown size={20} />
          </summary>
          <p>{a}</p>
        </details>
      ))}
      <div className="site-links">
        <Launch />
        <a className="btn" href="/guide/">
          <BookOpen size={17} />
          How it works
        </a>
      </div>
    </article>
  );
}
export function Guide() {
  return (
    <article className="site-landing">
      <div className="site-hero site-guide-page">
        <div>
          <span className="eyebrow" translate="no">
            {p.name}
          </span>
          <h1>How it works</h1>
          <p>{p.guide}</p>
          <Steps />
          <Launch />
        </div>
        <div>
          <Preview />
          <Formats />
        </div>
      </div>
      <div className="site-tip">
        <h2>{g.question}</h2>
        <p>{g.answer}</p>
        <a href="/faq/">
          FAQ <ArrowRight size={16} />
        </a>
      </div>
    </article>
  );
}
export function Home() {
  return (
    <article className="site-landing">
      <div className="site-hero">
        <div>
          <span className="eyebrow">{g.kind}</span>
          <h1>{p.headline}</h1>
          <p>{p.guide}</p>
          <div className="site-links">
            <Launch />
            <a href="/guide/" className="btn">
              <BookOpen size={17} />
              How it works
            </a>
          </div>
        </div>
        <Preview />
      </div>
      <section className="site-tour">
        <div>
          <h2>How it works</h2>
          <Formats />
        </div>
        <Steps />
      </section>
    </article>
  );
}
