import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import { cn } from "@/lib/utils";

/** KPI superior: rótulo, valor em tabular-nums e legenda opcional. */
export function KpiCard({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: number | null;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("gap-1.5 px-4 py-4 md:px-5 md:py-5", className)}>
      <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
      <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
        <Money value={value} />
      </p>
      {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

export function KpiGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      aria-label="Indicadores"
      className={cn("grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4", className)}
    >
      {children}
    </section>
  );
}
