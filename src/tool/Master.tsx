"use client";
import { useCallback } from "react";
import { meterStep } from "@/audio/grains";
import { t } from "@/i18n";
import { Needle } from "@/rack/Needle";
import { digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";

/** A dash stands for what is not known, or cannot be. */
const figure = (value: number | undefined) => (value === undefined ? "–" : Number.isFinite(value) && value > -100 ? digits(value, 1) : "−∞");
/** The range compares stretches of three seconds. Anything shorter has none. */
const shortestRange = 3;

/** Loudness and peak: the needles follow what is heard, the table holds the whole recording. */
export function Master() {
  useLocale();
  const { take, weighed, player, playing, sound, seconds } = useBench();
  const plain = playing.monitor === "original";
  const moving = playing.state === "playing" && playing.monitor !== "removed";
  const meters = plain ? weighed?.meters.before : weighed?.meters.after;
  const reading = plain ? weighed?.before : weighed?.after;
  const at = useCallback((list: Float32Array | undefined) => list?.[Math.min(list.length - 1, Math.floor(player.position() / meterStep))] ?? -100, [player]);
  const loudness = useCallback(() => at(meters?.loudness), [at, meters]);
  const peak = useCallback(() => at(meters?.peak), [at, meters]);
  const { before, after, noise } = weighed ?? {};
  const range = (seconds >= shortestRange && (take?.opened.seconds ?? 0) >= shortestRange) || undefined;
  const rows = [
    { name: t("Loudness"), unit: "LUFS", values: [before?.loudness, after?.loudness] },
    { name: t("True peak"), unit: "dBTP", values: [before?.peak, after?.peak] },
    { name: t("Noise"), unit: "LUFS", values: [noise?.before, noise?.after] },
    { name: t("Loudness range"), unit: "LU", values: [range && before?.range, range && after?.range] },
  ];
  return (
    <div className="master">
      <div className="needles">
        <Needle label={t("Loudness")} text={reading ? inLufs(reading.loudness) : "– LUFS"} unit="LUFS" low={-42} high={-4} marks={[-40, -30, -20, -10]} goal={sound.level.on && sound.level.mode === "loudness" ? sound.level.target : undefined} value={reading?.loudness ?? -100} live={moving ? loudness : null} />
        <Needle label={t("True peak")} text={`${figure(reading?.peak)} dBTP`} unit="dBTP" low={-30} high={3} marks={[-30, -20, -10, 0]} hot={0} value={reading?.peak ?? -100} live={moving ? peak : null} />
      </div>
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
                {name} <span translate="no">{unit}</span>
              </th>
              {values.map((value, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: there are always the same two columns
                <td key={index} data-user-content="">
                  {figure(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
