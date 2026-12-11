import { cn } from "@/lib/utils";

/** Monograma oficial "L" — espelha public/icons/icon.svg. Cores fixas (marca). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={cn(
        "size-7 shrink-0 rounded-[7px] ring-1 ring-inset ring-transparent dark:ring-white/15",
        className,
      )}
    >
      <rect width="512" height="512" fill="#09090B" />
      <path fill="#FAFAFA" d="M144 152L184 112H224V320H384V360L344 400H144Z" />
      <rect x="240" y="248" width="56" height="56" fill="#10B981" />
    </svg>
  );
}

export function Logo({
  className,
  showMark = true,
}: {
  className?: string;
  showMark?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {showMark && <LogoMark />}
      <span className="text-[15px] font-semibold tracking-tight">Lastro</span>
    </span>
  );
}