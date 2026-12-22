"use client";
import { Download, X } from "lucide-react";
import type { RefObject } from "react";
import { mixed, noFacts } from "@/audio/settings";
import { rateFor } from "@/engine/encode";
import { remarkOn } from "@/engine/troubles";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { Switch } from "@/rack/Controls";
import { Facts } from "@/rack/Facts";
import { Format, kindNames } from "@/rack/Format";
import { digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { stemOf, useBench } from "./bench";
import type { Exporter } from "./exporter";

/** Name and kind of the file. Below 62rem this is a sheet that comes up from below. */
export function Export({ exporter, sheet }: { exporter: Exporter; sheet: RefObject<HTMLElement | null> }) {
  useLocale();
  const { take, live, sound, changeSound, output, setOutput, kinds, title, setTitle } = useBench();
  const { part, last, size, like, make, download, cancel } = exporter;
  const stem = take ? stemOf(take.source) : "";
  const { kind } = output;
  const busy = part !== null;
  const facts = take?.opened.facts ?? noFacts;
  const had = take?.opened.channels ?? 1;
  const channels = sound.mono ? 1 : had;
  const own = take?.opened.rate ?? 44_100;
  const rate = kind === "opus" || kind === "aac" ? rateFor(kind, own) : own;
  const remark = take ? remarkOn(facts, sound.mono) : null;
  return (
    <section ref={sheet} popover="auto" className="export plate" aria-label={t("Export")}>
      <label className="naming">
        <span>{t("File name")}</span>
        <input type="text" value={title ?? stem} spellCheck={false} data-user-content="" maxLength={80} onChange={(event) => setTitle(event.currentTarget.value)} onBlur={(event) => event.currentTarget.value.trim() || setTitle(null)} />
      </label>
      <Format output={output} set={setOutput} kinds={kinds} />
      <div className="contents">
        {had > 1 && (
          <Switch small on={sound.mono} set={(mono) => changeSound((now) => mixed(now, mono, facts), "mono")}>
            <span>{t("Mix to mono")}</span>
          </Switch>
        )}
        <p className="hint" data-user-content="">
          <Facts of={[size, t("{value} kHz", { value: digits(rate / 1000, rate % 1000 ? 1 : 0) }), channels > 1 ? t("Stereo") : t("Mono")]} />
        </p>
        {remark && <p className="hint remark">{remark}</p>}
        <p className="hint proof" role="status">
          {last && (
            <>
              <span data-user-content="">{t("Last file written with {loudness}, {peak} dBTP", { loudness: inLufs(last.loudness), peak: digits(last.peak, 1) })}</span>
              {last.clipped > 0 && ` ${plural(last.clipped, "{count} sample was too loud and is cut off. Switch the limiter on.", "{count} samples were too loud and are cut off. Switch the limiter on.")}`}
            </>
          )}
        </p>
      </div>
      <div className="saving">
        <button type="button" className="key main big" disabled={!live || busy} onClick={() => void download().then((done) => done && sheet.current?.matches(":popover-open") && sheet.current.hidePopover())}>
          <Download size={20} aria-hidden="true" />
          {busy ? t("Writing {value} %", { value: Math.round(part * 100) }) : t("Download {kind}", { kind: kindNames[kind] })}
        </button>
        {busy ? (
          <button type="button" className="key big stop" aria-label={t("Cancel")} title={t("Cancel")} onClick={cancel}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : (
          <SendMenu
            like={like}
            className="key big"
            iconSize={20}
            disabled={!live}
            make={async () => {
              const file = await make();
              if (!file) throw new Error("There is no file to send.");
              return [file];
            }}
          />
        )}
      </div>
    </section>
  );
}
