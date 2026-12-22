import { Ears } from "@/rack/Ears";
import { OpenButton } from "./Hero";

const Socket = ({ children }: { children: React.ReactNode }) => (
  <li>
    <svg viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="20" fill="var(--steel)" stroke="var(--ink)" strokeWidth="1.5" />
      <circle cx="22" cy="22" r="11.5" fill="var(--glass)" />
      <circle cx="22" cy="22" r="15.5" fill="none" stroke="var(--lip)" strokeWidth="2" />
    </svg>
    <span>{children}</span>
  </li>
);

/** The rear of the unit: what goes in, what comes out, and the socket that is not there. */
export function Back({ pick }: { pick: () => void }) {
  return (
    <section className="back inside" aria-labelledby="back-title">
      <div className="plate eared rear">
        <Ears />
        <h2 id="back-title" className="engraved">
          The back has no network socket
        </h2>
        <div className="sockets">
          <div>
            <h3>In</h3>
            <ul>
              <Socket>WAV with any depth</Socket>
              <Socket>MP3, M4A and AAC</Socket>
              <Socket>FLAC, Ogg and Opus</Socket>
            </ul>
          </div>
          <div>
            <h3>Out</h3>
            <ul>
              <Socket>WAV with 16 or 24 bits</Socket>
              <Socket>FLAC with 16 or 24 bits</Socket>
              <Socket>Opus or M4A, where the browser can write them</Socket>
            </ul>
          </div>
          <div className="blank">
            <span aria-hidden="true">
              <i />
              <i />
            </span>
            <p>Nobody can plug in here. Your recordings are opened, cleaned and saved on this device, and no copy leaves it.</p>
          </div>
        </div>
        <div className="unit-keys">
          <OpenButton pick={pick} />
          <a className="key big" href="/batch/">
            Polish many files at once
          </a>
        </div>
      </div>
    </section>
  );
}
