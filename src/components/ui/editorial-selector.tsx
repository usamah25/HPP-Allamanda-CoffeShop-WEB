"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";

export interface SelectorOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
  badge?: string;
  disabled?: boolean;
}

interface EditorialSelectorProps<T extends string = string> {
  label?: string;
  sheetTitle: string;
  placeholder?: string;
  value: T | null;
  options: SelectorOption<T>[];
  onChange: (value: T) => void;
  leadingIcon?: ReactNode;
  disabled?: boolean;
  addActionLabel?: string;
  onAddAction?: () => void;
  testId?: string;
}

/**
 * Modern luxury selector modal/bottom-sheet (`EditorialSelectorField` parity):
 * - Floating dialog on desktop (`>= 640px`), bottom sheet on mobile (`< 640px`).
 * - Instant search when `>= 6` options.
 * - Optional badge per row and pinned `+ Tambah` footer action.
 */
export function EditorialSelector<T extends string = string>({
  label,
  sheetTitle,
  placeholder = "Pilih...",
  value,
  options,
  onChange,
  leadingIcon,
  disabled = false,
  addActionLabel,
  onAddAction,
  testId,
}: EditorialSelectorProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle?.toLowerCase().includes(q) ?? false) ||
        (o.badge?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  return (
    <>
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
        className="flex min-h-[52px] w-full items-center gap-3 rounded-[8px] border border-line bg-background px-3.5 py-2.5 text-left transition-colors hover:border-ink/40 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted"
      >
        {leadingIcon ? (
          <span className="shrink-0 text-ink">{leadingIcon}</span>
        ) : null}
        <span className="min-w-0 flex-1">
          {label ? (
            <span className="block text-[11px] leading-tight text-muted">
              {label}
            </span>
          ) : null}
          <span
            className={`block truncate text-[14px] ${selected ? "font-medium text-ink" : "text-muted"}`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        {selected?.badge ? (
          <span className="shrink-0 rounded-[6px] border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
            {selected.badge}
          </span>
        ) : null}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheetTitle}
            className="flex max-h-[82vh] w-full flex-col rounded-t-[14px] border border-line bg-background shadow-xl sm:max-w-md sm:rounded-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
              <h3 className="text-[16px] font-medium text-ink">{sheetTitle}</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-[6px] text-muted hover:bg-surface hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {options.length >= 6 ? (
              <div className="border-b border-line px-4 py-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari pilihan..."
                    autoFocus
                    className="h-10 w-full rounded-[8px] border border-line bg-surface pl-9 pr-3 text-[13.5px] text-ink placeholder:text-muted focus:border-ink focus:bg-background focus:outline-none"
                  />
                </div>
              </div>
            ) : null}

            <div className="flex-1 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-[13px] text-muted">
                  Tidak ada pilihan yang cocok.
                </p>
              ) : (
                <div className="space-y-1">
                  {filtered.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => {
                          onChange(opt.value);
                          setOpen(false);
                        }}
                        className={`flex min-h-[46px] w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? "bg-accent-surface text-ink"
                            : "hover:bg-surface text-ink"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium">
                            {opt.label}
                          </div>
                          {opt.subtitle ? (
                            <div className="truncate text-[12px] text-muted">
                              {opt.subtitle}
                            </div>
                          ) : null}
                        </div>
                        {opt.badge ? (
                          <span className="shrink-0 rounded-[5px] border border-line bg-background px-2 py-0.5 text-[11px] text-muted">
                            {opt.badge}
                          </span>
                        ) : null}
                        {isSelected ? (
                          <Check className="h-4 w-4 shrink-0 text-accent" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {addActionLabel && onAddAction ? (
              <div className="border-t border-line p-3">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onAddAction();
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-ink bg-background px-4 text-[13.5px] font-medium text-ink transition-colors hover:bg-surface"
                >
                  <Plus className="h-4 w-4 text-accent" />
                  {addActionLabel}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
