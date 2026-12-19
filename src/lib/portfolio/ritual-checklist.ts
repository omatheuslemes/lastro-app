import type { ChecklistState } from "@/types/database";

export interface RitualChecklistItem {
  id: string;
  label: string;
}

export const MONTHLY_RITUAL_ITEMS: readonly RitualChecklistItem[] = [
  {
    id: "m1-check-dividends-cash",
    label: "Conferir dividendos recebidos e sobra de caixa no íon Itaú",
  },
  {
    id: "m2-validate-pvp-i10",
    label: "Validar P/VP e último dividendo dos candidatos no Investidor10",
  },
  {
    id: "m3-execute-limit-orders",
    label: "Executar compras com Ordem Limitada (10h30–16h30)",
  },
  {
    id: "m4-log-buys-carryover",
    label: "Lançar compras no Lastro e salvar sobra de caixa",
  },
] as const;

export const QUARTERLY_RITUAL_ITEMS: readonly RitualChecklistItem[] = [
  {
    id: "q1-read-report-fnet",
    label: "Ler resumo do Relatório Gerencial no Fundos.NET (B3)",
  },
  {
    id: "q2-check-vacancy-ltv",
    label: "Conferir vacância (Tijolo) e inadimplência/LTV (Papel)",
  },
  {
    id: "q3-update-vp-per-share",
    label: "Atualizar VP por cota (vp_per_share) nos fundos da trilha",
  },
  {
    id: "q4-review-balance-cap",
    label: "Revisar equilíbrio 40% Papel / 60% Tijolo e teto de 12% por fundo",
  },
] as const;

const VALID_MONTHLY_IDS = new Set(MONTHLY_RITUAL_ITEMS.map((item) => item.id));
const VALID_QUARTERLY_IDS = new Set(QUARTERLY_RITUAL_ITEMS.map((item) => item.id));
const DAY_MS = 24 * 60 * 60 * 1000;

function getTodayIsoFallback(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Retorna o período mensal atual no formato `YYYY-MM`. */
export function getCurrentMonthlyPeriod(todayIso?: string | null): string {
  const clean = typeof todayIso === "string" ? todayIso.trim() : "";
  const match = clean.match(/^(\d{4}-\d{2})/);
  return match ? match[1] : getTodayIsoFallback().slice(0, 7);
}

/** Retorna o período trimestral atual no formato `YYYY-Q#`. */
export function getCurrentQuarterlyPeriod(todayIso?: string | null): string {
  const monthly = getCurrentMonthlyPeriod(todayIso);
  const [yearStr, monthStr] = monthly.split("-");
  const month = Number(monthStr);
  const quarter =
    Number.isInteger(month) && month >= 1 && month <= 12
      ? Math.floor((month - 1) / 3) + 1
      : 1;
  return `${yearStr}-Q${quarter}`;
}

export interface NormalizedChecklistState {
  monthlyPeriod: string;
  monthlyCompleted: string[];
  quarterlyPeriod: string;
  quarterlyCompleted: string[];
  updatedAt?: string;
}

function sanitizeIdList(raw: unknown, allowed: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    if (!allowed.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    result.push(entry);
  }
  return result;
}

/**
 * Normaliza o estado do checklist mensal/trimestral e reseta automaticamente
 * as listas quando muda o mês (`YYYY-MM`) ou trimestre (`YYYY-Q#`).
 */
export function normalizeChecklistState(
  raw: ChecklistState | Record<string, unknown> | null | undefined,
  todayIso?: string | null,
): NormalizedChecklistState {
  const currentMonthly = getCurrentMonthlyPeriod(todayIso);
  const currentQuarterly = getCurrentQuarterlyPeriod(todayIso);

  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const storedMonthlyPeriod =
    typeof source.monthlyPeriod === "string" ? source.monthlyPeriod.trim() : "";
  const storedQuarterlyPeriod =
    typeof source.quarterlyPeriod === "string" ? source.quarterlyPeriod.trim() : "";

  const monthlyCompleted =
    storedMonthlyPeriod === currentMonthly
      ? sanitizeIdList(source.monthlyCompleted, VALID_MONTHLY_IDS)
      : [];

  const quarterlyCompleted =
    storedQuarterlyPeriod === currentQuarterly
      ? sanitizeIdList(source.quarterlyCompleted, VALID_QUARTERLY_IDS)
      : [];

  const updatedAt =
    typeof source.updatedAt === "string" && source.updatedAt.trim()
      ? source.updatedAt.trim()
      : undefined;

  return {
    monthlyPeriod: currentMonthly,
    monthlyCompleted,
    quarterlyPeriod: currentQuarterly,
    quarterlyCompleted,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/**
 * Indica se a data de atualização (`updatedAt`) tem mais de 90 dias
 * em relação à data de referência (`referenceDateIso` ou hoje).
 */
export function isVpStale90Days(
  updatedAt: string | null | undefined,
  referenceDateIso?: string | null,
): boolean {
  if (!updatedAt || typeof updatedAt !== "string") return false;
  const updatedMs = Date.parse(updatedAt);
  if (!Number.isFinite(updatedMs)) return false;

  let refMs: number;
  if (typeof referenceDateIso === "string" && referenceDateIso.trim()) {
    const clean = referenceDateIso.trim();
    const dateOnlyMatch = clean.match(/^(\d{4}-\d{2}-\d{2})$/);
    refMs = dateOnlyMatch
      ? Date.parse(`${dateOnlyMatch[1]}T12:00:00.000Z`)
      : Date.parse(clean);
  } else {
    refMs = Date.now();
  }

  if (!Number.isFinite(refMs)) return false;
  const diffDays = (refMs - updatedMs) / DAY_MS;
  return diffDays > 90;
}
