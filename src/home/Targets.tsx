"use client";
import { bothSpeakers, targets as places } from "@/audio/settings";
import { t } from "@/i18n";
import { digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";

/** The sample has one channel, which comes out of both speakers. */
const targets = places.map(({ id, value }) => ({ id, value: value - bothSpeakers }));
/** Where a flag stands, it says the number itself. */
const numbered = (value: number) => value % 4 === 0 && !targets.some((target) => Math.abs(target.value - value) < 1.5);
const names = { broadcast: "Broadcast", podcast: "Podcast", streaming: "Music streaming" } as const;
const low = -36;
const high = -8;
const place = (value: number) => `${((Math.min(high, Math.max(low, value)) - low) / (high - low)) * 100}%`;
/** Tells the style sheet the place of a word on the scale. */
const standing = (value: number) => ({ "--at": place(value) }) as React.CSSProperties;

/** The scale of loudness. The sample stands where it was recorded and moves to where it is sent. */
export function Targets() {
  useLocale();
  const { first, sound, change, now, before } = useDemo();
  const aim = (value: number) => change((settings) => ({ ...settings, byHand: true, level: { ...settings.level, on: true, own: true, mode: "loudness", target: value }, limiter: { ...settings.limiter, on: true } }), "level.target");
  const { loudness } = now ?? first;
  return (
    <section className="targets inside" aria-labelledby="targets-title">
      <header>
        <h2 id="targets-title">Loud enough for where it is going</h2>
        <p>Podcast apps, streaming services and broadcasters each ask for their own loudness. Choose one and the sample moves there. The number is measured, not guessed. This sample has one channel, which plays from both speakers, so it needs 3&nbsp;LU less than a stereo file.</p>
      </header>
      <div className="ruler" data-ltr="">
        <div className="ticks" aria-hidden="true">
          {Array.from({ length: high - low + 1 }, (_, index) => low + index).map((value) => (
            <i key={value} data-strong={value % 4 === 0 || undefined} style={{ left: place(value) }}>
              {numbered(value) && <span>{digits(value)}</span>}
            </i>
          ))}
        </div>
        {targets.map(({ id, value }) => (
          <button key={id} type="button" className="flag" data-id={id} style={standing(value)} aria-pressed={Math.abs(sound.level.target - value) < 0.05} onClick={() => aim(value)}>
            <strong>{t(names[id])}</strong>
            <span data-user-content="">{digits(value)} LUFS</span>
          </button>
        ))}
        <span className="stand was" style={standing((before ?? first).loudness)}>
          <span>{t("As recorded")}</span>
        </span>
        <span className="stand is" style={standing(loudness)} data-user-content="">
          <span>{inLufs(loudness)}</span>
        </span>
      </div>
    </section>
  );
}
