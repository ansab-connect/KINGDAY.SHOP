"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { inputClass } from "@/components/admin/form/fields";
import { cn } from "@/lib/utils";

export type MultiSelectOption = { value: string; label: string };

/**
 * Compact multi-select: the chosen items show as removable chips; the full list stays
 * hidden in a dropdown with a search box until it is opened.
 */
export function MultiSelect({
  id,
  label,
  hint,
  options,
  value,
  onChange,
  placeholder = "Choose…",
  error,
}: {
  id: string;
  label: string;
  hint?: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const names = useMemo(
    () => new Map(options.map((o) => [o.value, o.label.replace(/^(— )+/, "")])),
    [options],
  );
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? options.filter((o) => o.label.toLowerCase().includes(t))
      : options;
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const toggle = (v: string) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div ref={box} className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-deep">
        {label}
      </label>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className={cn(
          inputClass,
          "flex h-auto min-h-10 items-center justify-between gap-2 py-1.5 text-left",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {value.length ? (
            value.map((v) => (
              <span
                key={v}
                className="inline-flex items-center gap-1 rounded-full bg-royal-50 py-0.5 pr-1 pl-2.5 text-xs font-medium text-royal"
              >
                {names.get(v) ?? "Unknown"}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Remove ${names.get(v) ?? "item"}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(v);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      toggle(v);
                    }
                  }}
                  className="grid size-4 place-items-center rounded-full hover:bg-royal-100"
                >
                  <X aria-hidden className="size-3" />
                </span>
              </span>
            ))
          ) : (
            <span className="text-muted-foreground/70">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div
          className="absolute top-full right-0 left-0 z-30 mt-1 rounded-lg border bg-white p-2 shadow-lg"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        >
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search…"
              aria-label={`Search ${label}`}
              className={cn(inputClass, "h-9 pl-9")}
            />
          </div>
          <ul
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
            className="mt-2 max-h-60 overflow-y-auto"
          >
            {hits.map((o) => {
              const on = value.includes(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => toggle(o.value)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted",
                      on && "font-semibold text-royal",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-4 shrink-0 place-items-center rounded border",
                        on
                          ? "border-royal bg-royal text-white"
                          : "border-input",
                      )}
                    >
                      {on ? <Check aria-hidden className="size-3" /> : null}
                    </span>
                    <span className="whitespace-pre">{o.label}</span>
                  </button>
                </li>
              );
            })}
            {!hits.length ? (
              <li className="px-2 py-1.5 text-sm text-muted-foreground">
                No matches.
              </li>
            ) : null}
          </ul>
          <div className="mt-2 flex justify-between border-t pt-2 text-xs">
            <span className="text-muted-foreground">
              {value.length} selected
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-semibold text-royal hover:underline"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
