interface StatRingProps {
  valueText: string;
  label: string;
  /** Clamped visual fraction between 0 and 1. */
  progress: number;
  size?: number;
  showStar?: boolean;
  labelInside?: boolean;
}

/**
 * Signature editorial statistic ring with `#F8F8F8` interior, thin track,
 * `#F26A1B` round progress arc, and optional 4-point orange star.
 */
export function StatRing({
  valueText,
  label,
  progress,
  size = 92,
  showStar = true,
  labelInside = false,
}: StatRingProps) {
  const clamped = Math.max(0, Math.min(1, progress));
  const strokeWidth = 4.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div className="inline-flex flex-col items-center">
      {showStar ? (
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          className="mb-1.5"
          aria-hidden="true"
        >
          <path
            d="M5 0 Q6.4 3.6 10 5 Q6.4 6.4 5 10 Q3.6 6.4 0 5 Q3.6 3.6 5 0 Z"
            fill="#F26A1B"
          />
        </svg>
      ) : null}
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="#F8F8F8"
            stroke="#ECECEC"
            strokeWidth={2}
          />
          {clamped > 0 ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#F26A1B"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          ) : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
          <span
            className={`font-medium leading-tight text-ink ${labelInside ? "text-[18px]" : "text-[16px]"}`}
          >
            {valueText}
          </span>
          {labelInside && label ? (
            <span className="mt-0.5 text-[10px] leading-tight text-muted">
              {label}
            </span>
          ) : null}
        </div>
      </div>
      {!labelInside && label ? (
        <span className="mt-2 text-center text-xs text-muted">{label}</span>
      ) : null}
    </div>
  );
}
