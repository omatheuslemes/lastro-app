import { cn } from "@/lib/utils";

/** Monograma geométrico "L" — mesma construção dos ícones do PWA. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={cn("size-7 shrink-0 rounded-[7px]", className)}
    >
      <rect width="512" height="512" className="fill-foreground" />
      <rect x="128" y="120" width="64" height="272" className="fill-background" />
      <rect x="128" y="328" width="176" height="64" className="fill-background" />
      <rect x="320" y="328" width="64" height="64" className="fill-gain" />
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
