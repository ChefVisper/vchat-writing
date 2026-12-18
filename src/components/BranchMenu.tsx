import { useEffect, useRef, useState } from "react";
import { ChevronRight, GitBranch, Shuffle, X } from "lucide-react";
import { useStore } from "../store";
import { branchLabel } from "../branches";
import { branchTitle } from "../generation/history";
import type { Story } from "../types";

export function BranchMenu({ story, busy }: { story: Story; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { stories, branch, select, remove } = useStore();
  const root = story.parent ?? story.id;
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    if (busy) {
      setOpen(false);
      return;
    }
    host.current
      ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
      ?.focus();
    const outside = (event: PointerEvent) => {
      if (!host.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, busy]);

  const family = open
    ? stories
        .filter((s) => s.id === root || s.parent === root)
        .sort((a, b) => {
          if (!a.parent || !b.parent)
            return Number(!!a.parent) - Number(!!b.parent);
          return branchLabel(a).localeCompare(branchLabel(b), undefined, {
            numeric: true,
          });
        })
    : [];

  return (
    <div
      className="branch-control"
      ref={host}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="icon"
        aria-label="Branch"
        title="Branch"
        disabled={busy}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
      >
        <GitBranch size={17} aria-hidden="true" />
      </button>
      {open && !busy && (
        <div className="branch-popup" role="dialog" aria-label="Story branches">
          <div className="branch-list">
            {family.map((item) => {
              const current = item.id === story.id;
              const label = branchLabel(item);
              return (
                <div key={item.id} className="branch-row">
                  <button
                    className="branch-choice"
                    title={item.title}
                    aria-current={current}
                    onClick={() => {
                      if (!current) select(item.id);
                      close();
                    }}
                  >
                    {current && <ChevronRight size={17} aria-hidden="true" />}
                    <span>{label}</span>
                  </button>
                  {item.parent && !current && (
                    <button
                      className="branch-remove"
                      aria-label={`Delete ${label}`}
                      onClick={() => {
                        if (
                          confirm(
                            `Delete “${item.title}”? This cannot be undone.`,
                          )
                        ) {
                          void remove(item.id);
                          trigger.current?.focus();
                        }
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button
            className="branch-new"
            onClick={() => {
              branch({ ...story, title: branchTitle(story, stories) });
              close();
            }}
          >
            <Shuffle size={16} /> New Branch
          </button>
        </div>
      )}
    </div>
  );
}
