"use client";
import { Download, Send, X } from "lucide-react";
import type { RefObject } from "react";
import { rateFor } from "@/engine/encode";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { useKitText } from "@/kit/i18n";
import { Switch } from "@/rack/Controls";
import { Facts } from "@/rack/Facts";
import { Format, kindNames } from "@/rack/Format";
import { digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { stemOf, useBench } from "./bench";
import type { Exporter } from "./exporter";

/** Name and kind of the file. On a phone this is a sheet that comes up from below. */
export function Export({ exporter, sheet }: { exporter: Exporter; sheet: RefObject<HTMLElement | null> }) {
  useLocale();
  const k = useKitText();
  const { take, live, sound, changeSound, output, setOutput, kinds, title, setTitle } = useBench();
  const { part, last, size, like, make, download, cancel } = exporter;
  const stem = take ? stemOf(take.source) : "";
  const { kind } = output;
  const busy = part !== null;
  const channels = sound.mono ? 1 : (take?.opened.channels ?? 1);
  const own = take?.opened.rate ?? 44_100;
  const rate = kind === "opus" || kind === "aac" ? rateFor(kind, own) : own;
  return (
    <section ref={sheet} popover="auto" className="export" aria-label={t("Export")}>
      <label className="naming">
        <span>{t("File name")}</span>
        <input type="text" value={title ?? stem} spellCheck={false} data-user-content="" maxLength={80} onChange={(event) => setTitle(event.currentTarget.value)} onBlur={(event) => event.currentTarget.value.trim() || setTitle(null)} />
      </label>
      <Format output={output} set={setOutput} kinds={kinds} />
      {(take?.opened.channels ?? 1) > 1 && (
        <Switch small on={sound.mono} set={(mono) => changeSound((now) => ({ ...now, mono }), "mono")}>
          <span>{t("Mix to mono")}</span>
        </Switch>
      )}
      <div className="saving">
        <button type="button" className="key main big" disabled={!live || busy} onClick={() => void download().then((done) => done && sheet.current?.matches(":popover-open") && sheet.current.hidePopover())}>
          <Download size={20} aria-hidden="true" />
          {busy ? t("Writing {value} %", { value: Math.round(part * 100) }) : t("Download {kind}", { kind: kindNames[kind] })}
        </button>
        {busy ? (
          <button type="button" className="key big stop" aria-label={t("Cancel")} title={t("Cancel")} onClick={cancel}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : !live ? (
          // The menu knows which apps to offer only once the page runs, so it cannot be part of the first markup.
          <button type="button" className="key big" data-user-content="" disabled>
            <Send size={16} aria-hidden="true" />
            {k("Send to…")}
          </button>
        ) : (
          <SendMenu
            like={like}
            className="key big"
            make={async () => {
              const file = await make();
              if (!file) throw new Error("There is no file to send.");
              return [file];
            }}
          />
        )}
      </div>
      <p className="hint" data-user-content="">
        <Facts of={[size, t("{value} kHz", { value: digits(rate / 1000, rate % 1000 ? 1 : 0) }), channels > 1 ? t("Stereo") : t("Mono")]} />
      </p>
      <p className="hint proof" role="status">
        {last && (
          <>
            <span data-user-content="">{t("Last file written with {loudness}, {peak} dBTP", { loudness: inLufs(last.loudness), peak: digits(last.peak, 1) })}</span>
            {last.clipped > 0 && ` ${plural(last.clipped, "{count} sample was too loud and is cut off. Switch the limiter on.", "{count} samples were too loud and are cut off. Switch the limiter on.")}`}
          </>
        )}
      </p>
    </section>
  );
}
