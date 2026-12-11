"use client";

import { usePrivacy } from "@/components/providers/privacy-provider";
import { formatBRL, formatPercent, formatUSD } from "@/lib/format";
import { cn } from "@/lib/utils";

type MoneyProps = {
  value: number | null | undefined;
  currency?: "BRL" | "USD";
  signed?: boolean;
  tone?: boolean;
  className?: string;
};

/** Valor monetário em tabular-nums que respeita o modo "ocultar valores". */
export function Money({
  value,
  currency = "BRL",
  signed = false,
  tone = false,
  className,
}: MoneyProps) {
  const { mask } = usePrivacy();
  const formattedBase = currency === "USD" ? formatUSD(value) : formatBRL(value);
  const formatted =
    signed && typeof value === "number" && Number.isFinite(value) && value > 0
      ? `+${formattedBase}`
      : formattedBase;
  const toneClass =
    tone && typeof value === "number" && Number.isFinite(value) && value !== 0
      ? value > 0
        ? "text-gain"
        : "text-loss"
      : undefined;
  return <span className={cn("font-numeric", toneClass, className)}>{mask(formatted)}</span>;
}

type PercentProps = {
  value: number | null | undefined;
  signed?: boolean;
  /** Colore em esmeralda/coral conforme o sinal (uso restrito a variações). */
  tone?: boolean;
  className?: string;
};

export function Percent({ value, signed = false, tone = false, className }: PercentProps) {
  const toneClass =
    tone && typeof value === "number" && value !== 0
      ? value > 0
        ? "text-gain"
        : "text-loss"
      : undefined;
  return (
    <span className={cn("font-numeric", toneClass, className)}>
      {formatPercent(value, { signed })}
    </span>
  );
}
