import { LogoMark } from "@/components/brand/logo";

export default function RootLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Carregando patrimônio"
      className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-foreground"
    >
      <div className="flex flex-col items-center gap-5">
        <div className="relative flex size-16 items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl border border-border/80"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-spin rounded-2xl border-2 border-transparent border-t-[#10B981]/80"
            style={{ animationDuration: "1.15s" }}
          />
          <LogoMark className="size-10 animate-pulse rounded-[10px]" />
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-[15px] font-semibold tracking-tight">Lastro</span>
          <p className="text-xs text-muted-foreground">Carregando patrimônio...</p>
        </div>
      </div>
    </div>
  );
}
