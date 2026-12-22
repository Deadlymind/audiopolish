"use client";
import { t } from "@/i18n";
import { aboutKind, Kinds } from "@/rack/Kinds";
import { Dial } from "@/rack/Knob";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";
import { Needles } from "./Meters";
import { usePolish } from "./polish";
import { suggested } from "./preview";

/** Beside the window: the two instruments, and the one knob that moves them. */
export function Front() {
  useLocale();
  const { live, sound } = useBench();
  const { turn } = usePolish();
  const { program, amount, byHand, level } = sound;
  const advice = byHand
    ? level.own
      ? t("Changed by hand. Turning the knob sets all modules again, except for the level.")
      : t("Changed by hand. Turning the knob sets all modules again.")
    : aboutKind(program);
  return (
    <section className="front" aria-label={t("Meters and Polish knob")}>
      <Needles />
      <div className="polish" inert={!live}>
        <Dial value={amount} set={(to) => turn(program, to)} />
        <Kinds value={program} set={(next) => turn(next, amount || suggested)} />
        <p className="hint">{advice}</p>
      </div>
    </section>
  );
}
