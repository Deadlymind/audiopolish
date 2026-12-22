"use client";
// What lies over the window while a recording is opened, and when that failed.
import { X } from "lucide-react";
import { reasonFor } from "@/engine/troubles";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";

export function Notice() {
  useLocale();
  const { take, opening, trouble, dismiss, measuring } = useBench();
  // The sample is in sight already while the engine gets ready.
  if (opening && (opening.name || take?.id !== 0)) {
    const part = opening.part === null ? null : Math.round(opening.part * 100);
    return (
      <div className="notice" data-over={take ? "" : undefined} role="status">
        <p data-user-content="">{opening.name ? t("Opening {name}", { name: opening.name }) : t("Opening the recording")}</p>
        <progress max={100} value={part ?? undefined} aria-label={t("Progress")} />
      </div>
    );
  }
  if (trouble) {
    const [what, next] = reasonFor(trouble.reason, trouble.name);
    return (
      <div className="notice bad" role="alert">
        <div data-user-content="">
          <strong>{what}</strong>
          <p>{next}</p>
        </div>
        <button type="button" className="plain square" aria-label={t("Close")} onClick={dismiss}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
    );
  }
  if (measuring !== null && measuring < 1) {
    return (
      <p className="measuring" data-user-content="" role="status">
        {t("Measuring {value} %", { value: Math.round(measuring * 100) })}
      </p>
    );
  }
  return null;
}
