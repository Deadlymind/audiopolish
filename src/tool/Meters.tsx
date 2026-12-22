"use client";
import { useCallback } from "react";
import { meterStep } from "@/audio/grains";
import { t } from "@/i18n";
import { Needle } from "@/rack/Needle";
import { clock, digits, inLufs } from "@/rack/numbers";
import { useBench } from "./bench";

/** A dash stands for what is not known, or cannot be. */
const figure = (value: number | undefined) => (value === undefined ? "–" : Number.isFinite(value) && value > -100 ? digits(value, 1) : "−∞");
/** The range compares stretches of three seconds. Anything shorter has none. */
const shortestRange = 3;

/** Loudness and peak of what is heard, or of the whole recording while nothing plays. */
export function Needles() {
  const { weighed, player, playing, sound } = useBench();
  const plain = playing.monitor === "original";
  const moving = playing.state === "playing" && playing.monitor !== "removed";
  const meters = plain ? weighed?.meters.before : weighed?.meters.after;
  const reading = plain ? weighed?.before : weighed?.after;
  const at = useCallback((list: Float32Array | undefined) => list?.[Math.min(list.length - 1, Math.floor(player.position() / meterStep))] ?? -100, [player]);
  const loudness = useCallback(() => at(meters?.loudness), [at, meters]);
  const peak = useCallback(() => at(meters?.peak), [at, meters]);
  return (
    <div className="needles">
      <Needle label={t("Loudness")} text={reading ? inLufs(reading.loudness) : "– LUFS"} unit="LUFS" low={-42} high={-4} marks={[-40, -30, -20, -10]} goal={sound.level.on && sound.level.mode === "loudness" ? sound.level.target : undefined} value={reading?.loudness ?? -100} live={moving ? loudness : null} />
      <Needle label={t("True peak")} text={`${figure(reading?.peak)} dBTP`} unit="dBTP" low={-30} high={3} marks={[-30, -20, -10, 0]} hot={0} value={reading?.peak ?? -100} live={moving ? peak : null} />
    </div>
  );
}

/** The whole recording in numbers, before and after. */
export function Figures() {
  const { take, weighed, seconds } = useBench();
  const { before, after, noise } = weighed ?? {};
  const range = (seconds >= shortestRange && (take?.opened.seconds ?? 0) >= shortestRange) || undefined;
  const rows = [
    { name: t("Loudness"), unit: "LUFS", values: [figure(before?.loudness), figure(after?.loudness)] },
    { name: t("True peak"), unit: "dBTP", values: [figure(before?.peak), figure(after?.peak)] },
    { name: t("Noise"), unit: "LUFS", values: [figure(noise?.before), figure(noise?.after)] },
    { name: t("Loudness range"), unit: "LU", values: [figure(range && before?.range), figure(range && after?.range)] },
    { name: t("Length"), unit: "", values: [take ? clock(take.opened.seconds, 1) : "–", take ? clock(seconds, 1) : "–"] },
  ];
  return (
    <section className="module readings plate" aria-labelledby="readings-title">
      <header>
        <h2 className="engraved" id="readings-title">
          {t("Readings")}
        </h2>
      </header>
      <div className="glass">
        <table className="figures">
          <thead>
            <tr>
              <td />
              <th scope="col">{t("Original")}</th>
              <th scope="col">{t("Result")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, unit, values }) => (
              <tr key={name}>
                <th scope="row">
                  {name} {unit && <span translate="no">{unit}</span>}
                </th>
                {values.map((value, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: there are always the same two columns
                  <td key={index} data-user-content="">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
