"use client";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { forgetWork } from "@/engine/kept";

/** Removes the open recording and its settings from this device. */
export function ClearWork() {
  const [state, setState] = useState<"kept" | "cleared" | "refused">("kept");
  return (
    <div className="clearing">
      <button
        type="button"
        className="key"
        onClick={() => {
          forgetWork().then(
            () => setState("cleared"),
            () => setState("refused"),
          );
        }}
      >
        <Trash2 size={18} aria-hidden="true" />
        Clear saved work
      </button>
      <p role="status">
        {state === "cleared" && "Your work is no longer kept here. The editor starts with the sample."}
        {state === "refused" && "This browser does not let the page reach its storage. Clear the site data in the settings of the browser."}
      </p>
    </div>
  );
}
