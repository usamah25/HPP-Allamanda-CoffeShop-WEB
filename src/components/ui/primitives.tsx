"use client";

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Inbox,
  Loader2,
} from "lucide-react";
import { formatPeriodIndonesian } from "@/lib/formatters";
import { usePeriod } from "@/components/providers";

export function AccentTitle({
  prefix,
  accentWord,
  suffix = "",
}: {
  prefix: string;
  accentWord: string;
  suffix?: string;
}) {
  return (
    <h1 className="text-[26px] font-light leading-[1.15] tracking-[-0.7px] text-ink">
      {prefix}
      <span className="font-medium text-accent">{accentWord}</span>
      {suffix}
    </h1>
  );
}

export function SectionMicroLabel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`text-[10.5px] font-medium uppercase tracking-[0.85px] text-muted ${className}`}
    >
      {children}
    </span>
  );
}

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function PrimaryButton({
  children,
  loading = false,
  icon,
  fullWidth = true,
  className = "",
  disabled,
  type = "button",
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[5px] bg-ink px-[18px] py-3 text-[13.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-fg ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function SecondaryButton({
  children,
  loading = false,
  icon,
  fullWidth = true,
  className = "",
  disabled,
  type = "button",
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[5px] border border-ink bg-background px-[18px] py-3 text-[13.5px] font-medium text-ink transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:border-line disabled:text-muted ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function DangerButton({
  children,
  loading = false,
  icon,
  fullWidth = true,
  className = "",
  disabled,
  type = "button",
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[5px] border border-danger-border bg-danger-surface px-[18px] py-3 text-[13.5px] font-medium text-danger-text transition-colors hover:bg-danger hover:text-background disabled:cursor-not-allowed disabled:opacity-60 ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export type BadgeTone = "neutral" | "accent" | "warning" | "success" | "danger" | "ink";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-line bg-surface text-muted",
  accent: "border-accent/40 bg-accent-surface text-accent",
  warning: "border-warning-border bg-warning-surface text-warning-text",
  success: "border-success/40 bg-success-surface text-success",
  danger: "border-danger-border bg-danger-surface text-danger-text",
  ink: "border-ink bg-background text-ink",
};

export function StatusBadge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border px-2 py-0.5 text-[11px] font-medium leading-tight ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function KeyValueLine({
  label,
  subtitle,
  value,
  trailingDetail,
  valueAccent = false,
  showDivider = true,
  onClick,
}: {
  label: string;
  subtitle?: string;
  value: string;
  trailingDetail?: string;
  valueAccent?: boolean;
  showDivider?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 py-3 text-left ${
        showDivider ? "border-b border-line" : ""
      } ${onClick ? "transition-colors hover:bg-surface/70 rounded-[6px] px-1 -mx-1" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium text-ink">{label}</div>
        {subtitle ? (
          <div className="mt-0.5 text-[12px] text-muted">{subtitle}</div>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <div
          className={`text-[14px] font-medium ${valueAccent ? "text-accent" : "text-ink"}`}
        >
          {value}
        </div>
        {trailingDetail ? (
          <div className="mt-0.5 text-[12px] text-muted">{trailingDetail}</div>
        ) : null}
      </div>
    </Tag>
  );
}

export function PeriodSelectorBar() {
  const { period, previousMonth, nextMonth } = usePeriod();
  return (
    <div className="flex items-center justify-between rounded-[8px] border border-line bg-background px-1 py-0.5">
      <button
        type="button"
        aria-label="Bulan sebelumnya"
        data-testid="period-prev"
        onClick={previousMonth}
        className="flex h-11 w-11 items-center justify-center rounded-[6px] text-ink transition-colors hover:bg-surface"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <span
        data-testid="period-label"
        className="flex-1 text-center text-[14px] font-medium text-ink"
      >
        {formatPeriodIndonesian(period)}
      </span>
      <button
        type="button"
        aria-label="Bulan berikutnya"
        data-testid="period-next"
        onClick={nextMonth}
        className="flex h-11 w-11 items-center justify-center rounded-[6px] text-ink transition-colors hover:bg-surface"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}

export function SubPageHeader({
  title,
  fallbackHref = "/beranda",
  rightAction,
}: {
  title: string;
  fallbackHref?: string;
  rightAction?: ReactNode;
}) {
  const router = useRouter();
  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  };
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            aria-label="Kembali"
            onClick={handleBack}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-line bg-background text-ink transition-colors hover:bg-surface"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="truncate text-[17px] font-medium tracking-[-0.2px] text-ink">
            {title}
          </span>
        </div>
        {rightAction ? <div className="shrink-0">{rightAction}</div> : null}
      </div>
    </header>
  );
}

export function AppLoadingView({ message = "Memuat data..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-accent" />
      <p className="mt-3 text-[13px] text-muted">{message}</p>
    </div>
  );
}

export function AppEmptyView({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[10px] border border-line bg-surface px-5 py-10 text-center">
      <Inbox className="h-7 w-7 text-muted" />
      <p className="mt-3 text-[14.5px] font-medium text-ink">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-[12.5px] text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}

export function AppErrorView({
  message,
  actionHint,
  onRetry,
}: {
  message: string;
  actionHint?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-[10px] border border-danger-border bg-danger-surface p-4 text-left">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium text-danger-text">{message}</p>
          {actionHint ? (
            <p className="mt-1 text-[12px] text-danger-text/90">{actionHint}</p>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 rounded-[5px] border border-danger-border bg-background px-3 py-1.5 text-[12px] font-medium text-danger-text hover:bg-surface"
            >
              Coba Lagi
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  suffix?: string;
}

export function TextField({
  label,
  helperText,
  suffix,
  className = "",
  id,
  ...rest
}: TextFieldProps) {
  const inputId = id ?? `field-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="mb-1 block text-[12px] font-medium text-muted"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          className={`min-h-[46px] w-full rounded-[8px] border border-line bg-background px-3 py-2.5 text-[14px] text-ink placeholder:text-muted/80 focus:border-ink focus:outline-none disabled:bg-surface disabled:text-muted ${suffix ? "pr-12" : ""} ${className}`}
          {...rest}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted">
            {suffix}
          </span>
        ) : null}
      </div>
      {helperText ? (
        <p className="mt-1 text-[11.5px] text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}

export function CollapsibleOptions({
  title = "Opsi tambahan (opsional)",
  subtitle,
  defaultOpen = false,
  children,
}: {
  title?: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-[10px] border border-line bg-surface/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <div>
          <span className="block text-[13.5px] font-medium text-ink">
            {title}
          </span>
          {subtitle ? (
            <span className="block text-[11.5px] text-muted">{subtitle}</span>
          ) : null}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
        )}
      </button>
      {open ? (
        <div className="space-y-3 border-t border-line bg-background p-4 rounded-b-[10px]">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-[10px] border border-line bg-background p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[16px] font-medium text-ink">{title}</h3>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          {description}
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[40px] rounded-[5px] px-4 text-[13.5px] font-medium text-muted hover:bg-surface"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-[5px] px-4 text-[13.5px] font-medium text-background disabled:opacity-60 ${
              danger ? "bg-danger hover:opacity-90" : "bg-ink hover:opacity-90"
            }`}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
