import { useEffect, useRef, useState } from "react";
import { undoLimits } from "../store";

export function MainSettings({
  dark,
  undoLimit,
  onUndoLimit,
  onAppearance,
  onClose,
}: {
  dark: boolean;
  undoLimit: number;
  onUndoLimit: (value: number) => void;
  onAppearance: (dark: boolean) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const [undoDraft, setUndoDraft] = useState<number | null>(null);
  const commitUndoLimit = () => {
    if (undoDraft === null) return;
    onUndoLimit(undoDraft);
    setUndoDraft(null);
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => previous?.focus();
  }, []);
  return (
    <div
      className="main-settings-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          commitUndoLimit();
          onClose();
        }
      }}
    >
      <div
        className="main-settings-dialog"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="main-settings-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            commitUndoLimit();
            onClose();
          }
          if (event.key === "Tab") {
            const targets = [
              ...(dialog.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled),select:not(:disabled),input:not(:disabled),[tabindex="0"]',
              ) ?? []),
            ];
            const first = targets[0],
              last = targets.at(-1);
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            }
            if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="main-settings-heading">
          <h2 id="main-settings-title">Main settings</h2>
          <button aria-label="Close main settings" onClick={onClose}>
            ×
          </button>
        </div>
        <label className="field">
          <span>Appearance</span>
          <select
            aria-label="Main appearance"
            value={dark ? "dark" : "light"}
            onChange={(event) => onAppearance(event.target.value === "dark")}
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label className="field">
          <span>Undo history · {undoDraft ?? undoLimit} edits</span>
          <input
            type="range"
            aria-label="Undo history"
            min={undoLimits.min}
            max={undoLimits.max}
            value={undoDraft ?? undoLimit}
            onChange={(event) =>
              setUndoDraft(event.currentTarget.valueAsNumber)
            }
            onPointerUp={commitUndoLimit}
            onKeyUp={commitUndoLimit}
            onBlur={commitUndoLimit}
          />
        </label>
      </div>
    </div>
  );
}
