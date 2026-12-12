import type { ReactNode } from "react";

interface BracketCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * Signature editorial highlight box with 1.5 px orange L-brackets at top-left
 * (56% W × 60% H) and bottom-right (56% W × 60% H), matching `BracketCard`.
 */
export function BracketCard({ children, className = "" }: BracketCardProps) {
  return (
    <div className={`relative w-full bg-background p-4 sm:p-[18px] ${className}`}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-[60%] w-[56%] rounded-tl-[14px] border-l-[1.5px] border-t-[1.5px] border-accent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 h-[60%] w-[56%] rounded-br-[14px] border-b-[1.5px] border-r-[1.5px] border-accent"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
