"use client";

import { usePrivacy } from "@/components/providers/privacy-provider";
import {
  formatBRL,
  formatCompactBRL,
  formatPercent,
  formatUSD,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type MoneyProps = {
  value: number | null | undefined;
  currency?: "BRL" | "USD";
  signed?: boolean;
  tone?: boolean;
  compact?: boolean;
  className?: string;
};

/** Valor monetário em tabular-nums que respeita o modo "ocultar valores". */
export function Money({
  value,
  currency = "BRL",
  signed = false,
  tone = false,
  compact = false,
  className,
}: MoneyProps) {
  const { mask } = usePrivacy();
  const formattedBase =
    currency === "USD"
      ? formatUSD(value)
      : compact
        ? formatCompactBRL(value)
        : formatBRL(value);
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
