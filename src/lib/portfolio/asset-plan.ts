import type {
  AssetClass,
  PlanItemStatus,
  PlanMacroGroup,
  PortfolioPlanItem,
  StrategyMode,
} from "@/types/database";

import type { PortfolioSnapshot } from "./types";

export interface PlanPresetItemInput {
  ticker: string;
  asset_class: AssetClass;
  macro_group: PlanMacroGroup;
  subsegment: string;
  target_weight: number;
  phase_number: number;
  unlock_patrimony_brl: number;
  vp_per_share: number;
  max_pvp: number;
  status: PlanItemStatus;
  notes?: string | null;
}

export const FII_100K_DEFAULTS: {
  strategyMode: StrategyMode;
  patrimonyGoalBrl: number;
  monthlyContributionBrl: number;
  cashCarryoverBrl: number;
} = {
  strategyMode: "assets",
  patrimonyGoalBrl: 100_000,
  monthlyContributionBrl: 1_250,
  cashCarryoverBrl: 0,
};

/**
 * Preset oficial "Trilha FIIs R$ 100k":
 * 11 FIIs (40% Papel / 60% Tijolo), distribuídos em 4 fases progressivas.
 * `vp_per_share` de referência dez/2026 (editável pelo usuário trimestralmente).
 */
export const FII_100K_PRESET: readonly PlanPresetItemInput[] = [
  {
    ticker: "KNSC11",
    asset_class: "fii",
    macro_group: "papel",
    subsegment: "Papel (IPCA/CDI)",
    target_weight: 10,
    phase_number: 1,
    unlock_patrimony_brl: 0,
    vp_per_share: 8.78,
    max_pvp: 1.02,
    status: "active",
  },
  {
    ticker: "BTLG11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Logística",
    target_weight: 10,
    phase_number: 1,
    unlock_patrimony_brl: 0,
    vp_per_share: 106.41,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "HGBS11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Shoppings",
    target_weight: 10,
    phase_number: 1,
    unlock_patrimony_brl: 0,
    vp_per_share: 20.82,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "KNCR11",
    asset_class: "fii",
    macro_group: "papel",
    subsegment: "Papel (CDI)",
    target_weight: 12,
    phase_number: 2,
    unlock_patrimony_brl: 5_000,
    vp_per_share: 102.32,
    max_pvp: 1.02,
    status: "active",
  },
  {
    ticker: "HGRU11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Renda Urbana",
    target_weight: 10,
    phase_number: 2,
    unlock_patrimony_brl: 8_000,
    vp_per_share: 129.59,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "HGLG11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Logística",
    target_weight: 10,
    phase_number: 2,
    unlock_patrimony_brl: 11_000,
    vp_per_share: 164.41,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "HGCR11",
    asset_class: "fii",
    macro_group: "papel",
    subsegment: "Papel (CDI/IPCA)",
    target_weight: 10,
    phase_number: 3,
    unlock_patrimony_brl: 15_000,
    vp_per_share: 98.31,
    max_pvp: 1.02,
    status: "active",
  },
  {
    ticker: "VISC11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Shoppings",
    target_weight: 7,
    phase_number: 3,
    unlock_patrimony_brl: 22_000,
    vp_per_share: 116.67,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "MXRF11",
    asset_class: "fii",
    macro_group: "papel",
    subsegment: "Papel / Híbrido",
    target_weight: 8,
    phase_number: 3,
    unlock_patrimony_brl: 28_000,
    vp_per_share: 9.17,
    max_pvp: 1.02,
    status: "active",
  },
  {
    ticker: "BRCO11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Logística AAA",
    target_weight: 6,
    phase_number: 4,
    unlock_patrimony_brl: 35_000,
    vp_per_share: 114.29,
    max_pvp: 1.05,
    status: "active",
  },
  {
    ticker: "KNRI11",
    asset_class: "fii",
    macro_group: "tijolo",
    subsegment: "Híbrido (Log + Lajes)",
    target_weight: 7,
    phase_number: 4,
    unlock_patrimony_brl: 45_000,
    vp_per_share: 162.6,
    max_pvp: 1.05,
    status: "active",
  },
] as const;

export type AssetPlanItemInput = Pick<
  PortfolioPlanItem,
  | "ticker"
  | "asset_class"
  | "macro_group"
  | "subsegment"
  | "target_weight"
  | "unlock_patrimony_brl"
  | "phase_number"
  | "vp_per_share"
  | "max_pvp"
  | "status"
> & {
  id?: string;
  notes?: string | null;
  updated_at?: string | null;
};

export interface OwnedAssetSummary {
  quantity: number;
  currentValueBrl: number;
  currentPriceBrl?: number | null;
}

export type QuoteMapValue =
  | number
  | { priceBrl: number; updatedAt?: string | null }
  | null
  | undefined;

export type OwnedByTickerInput =
  | Map<string, OwnedAssetSummary>
  | Record<string, OwnedAssetSummary | undefined>
  | null
  | undefined;

export type QuotesByTickerInput =
  | Map<string, QuoteMapValue>
  | Record<string, QuoteMapValue>
  | null
  | undefined;

export interface EvaluatedPlanItem {
  id: string;
  ticker: string;
  asset_class: AssetClass;
  macro_group: PlanMacroGroup;
  subsegment: string | null;
  target_weight: number;
  unlock_patrimony_brl: number;
  phase_number: number;
  vp_per_share: number | null;
  max_pvp: number | null;
  status: PlanItemStatus;
  notes: string | null;
  updated_at: string | null;
  unlocked: boolean;
  currentQty: number;
  currentValueBrl: number;
  currentPct: number;
  effectiveTargetPct: number;
  livePriceBrl: number | null;
  quoteUpdatedAt: string | null;
  currentPvp: number | null;
  isOverPvpCap: boolean;
}

export interface PlanNextMilestone {
  ticker: string;
  subsegment: string | null;
  phaseNumber: number;
  unlockPatrimonyBrl: number;
  missingToUnlockBrl: number;
}

export interface MacroGroupSummary {
  currentBrl: number;
  currentPct: number;
  targetPct: number;
}

export interface AssetPlanEvaluation {
  planPatrimonyBrl: number;
  currentPhase: number;
  unlockedCount: number;
  totalCount: number;
  items: EvaluatedPlanItem[];
  nextMilestone: PlanNextMilestone | null;
  macroSummary: {
    papel: MacroGroupSummary;
    tijolo: MacroGroupSummary;
    outros: MacroGroupSummary;
  };
  goalProgress: {
    goalBrl: number;
    currentBrl: number;
    progressPct: number;
    missingBrl: number;
  };
}

export interface Day10OrderSuggestion {
  ticker: string;
  assetClass: AssetClass;
  subsegment: string | null;
  macroGroup: PlanMacroGroup;
  quantity: number;
  unitPriceBrl: number;
  totalBrl: number;
  currentPvp: number | null;
  reason: string;
}

export interface SkippedPvpItem {
  ticker: string;
  subsegment: string | null;
  livePriceBrl: number;
  currentPvp: number;
  maxPvp: number;
}

export interface FrozenPlanItem {
  ticker: string;
  subsegment: string | null;
}

export interface Day10OrdersResult {
  availableBrl: number;
  orders: Day10OrderSuggestion[];
  totalAllocatedBrl: number;
  cashCarryoverBrl: number;
  skippedByPvp: SkippedPvpItem[];
  frozenItems: FrozenPlanItem[];
  missingQuoteTickers: string[];
}

function normalizeZero(n: number): number {
  if (!Number.isFinite(n) || Object.is(n, -0) || n === 0) return 0;
  return n;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return normalizeZero(Math.round(n * 100) / 100);
}

function round4(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return normalizeZero(Math.round(n * 10_000) / 10_000);
}

function safeNonNegative(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function safeNullablePositive(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function readMapOrRecord<T>(
  source: Map<string, T> | Record<string, T | undefined> | null | undefined,
  ticker: string,
): T | undefined {
  if (!source) return undefined;
  const key = ticker.trim().toUpperCase();
  if (source instanceof Map) {
    return source.get(key);
  }
  return source[key];
}

function extractQuoteEntry(raw: QuoteMapValue): {
  priceBrl: number | null;
  updatedAt: string | null;
} {
  if (typeof raw === "number") {
    return {
      priceBrl: Number.isFinite(raw) && raw > 0 ? raw : null,
      updatedAt: null,
    };
  }
  if (raw && typeof raw === "object") {
    const p = safeNullablePositive(raw.priceBrl);
    return {
      priceBrl: p,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
    };
  }
  return { priceBrl: null, updatedAt: null };
}

/**
 * Extrai posições em BRL indexadas por ticker a partir de um `PortfolioSnapshot`.
 */
export function buildOwnedByTickerFromSnapshot(
  snapshot: PortfolioSnapshot,
): Record<string, OwnedAssetSummary> {
  const map: Record<string, OwnedAssetSummary> = {};
  const fxRate =
    snapshot.usdBrlRate !== null && Number.isFinite(snapshot.usdBrlRate) && snapshot.usdBrlRate > 0
      ? snapshot.usdBrlRate
      : null;

  for (const group of snapshot.groups) {
    if (group.kind !== "variable") continue;
    for (const pos of group.items) {
      const ticker = pos.ticker.trim().toUpperCase();
      const qty = safeNonNegative(pos.quantity);
      const val = safeNonNegative(pos.currentValueBrl);
      let priceBrl: number | null = null;
      if (pos.currentPrice !== null && Number.isFinite(pos.currentPrice) && pos.currentPrice > 0) {
        if (pos.currency === "BRL") {
          priceBrl = pos.currentPrice;
        } else if (fxRate !== null) {
          priceBrl = pos.currentPrice * fxRate;
        }
      }

      const prev = map[ticker];
      if (prev) {
        map[ticker] = {
          quantity: prev.quantity + qty,
          currentValueBrl: prev.currentValueBrl + val,
          currentPriceBrl: priceBrl ?? prev.currentPriceBrl,
        };
      } else {
        map[ticker] = {
          quantity: qty,
          currentValueBrl: val,
          currentPriceBrl: priceBrl,
        };
      }
    }
  }

  return map;
}

/**
 * Soma o valor atual em BRL dos ativos que fazem parte do plano.
 */
export function calculatePlanPatrimonyBrl(
  items: readonly Pick<AssetPlanItemInput, "ticker">[],
  ownedByTicker: OwnedByTickerInput,
): number {
  let sum = 0;
  const seen = new Set<string>();
  for (const item of items) {
    const ticker = item.ticker.trim().toUpperCase();
    if (!ticker || seen.has(ticker)) continue;
    seen.add(ticker);
    const owned = readMapOrRecord(ownedByTicker, ticker);
    sum += safeNonNegative(owned?.currentValueBrl);
  }
  return round2(sum);
}

/**
 * Avalia o estado completo da Trilha por Ativo: fases liberadas, pesos efetivos,
 * P/VP atual vs. teto, resumo macro (Papel vs. Tijolo) e progresso até a meta.
 */
export function evaluateAssetPlan(
  items: readonly AssetPlanItemInput[],
  ownedByTicker: OwnedByTickerInput,
  quotesByTicker: QuotesByTickerInput,
  planPatrimonyBrl?: number | null,
  patrimonyGoalBrl?: number | null,
): AssetPlanEvaluation {
  const computedPatrimony = calculatePlanPatrimonyBrl(items, ownedByTicker);
  const safePatrimony =
    planPatrimonyBrl !== undefined &&
    planPatrimonyBrl !== null &&
    Number.isFinite(planPatrimonyBrl)
      ? round2(Math.max(0, planPatrimonyBrl))
      : computedPatrimony;

  const sortedRaw = [...items].sort((a, b) => {
    if (a.phase_number !== b.phase_number) {
      return a.phase_number - b.phase_number;
    }
    if (a.unlock_patrimony_brl !== b.unlock_patrimony_brl) {
      return a.unlock_patrimony_brl - b.unlock_patrimony_brl;
    }
    return a.ticker.localeCompare(b.ticker);
  });

  // Pesos totais do plano completo por grupo macro (ex.: 40% Papel / 60% Tijolo)
  const fullGroupWeight: Record<PlanMacroGroup, number> = {
    papel: 0,
    tijolo: 0,
    outros: 0,
  };
  for (const item of sortedRaw) {
    fullGroupWeight[item.macro_group] += safeNonNegative(item.target_weight);
  }

  interface DraftEvaluated {
    id: string;
    ticker: string;
    asset_class: AssetClass;
    macro_group: PlanMacroGroup;
    subsegment: string | null;
    target_weight: number;
    unlock_patrimony_brl: number;
    phase_number: number;
    vp_per_share: number | null;
    max_pvp: number | null;
    status: PlanItemStatus;
    notes: string | null;
    updated_at: string | null;
    unlocked: boolean;
    currentQty: number;
    currentValueBrl: number;
    currentPct: number;
    effectiveTargetPct: number;
    livePriceBrl: number | null;
    quoteUpdatedAt: string | null;
    currentPvp: number | null;
    isOverPvpCap: boolean;
  }

  const drafts: DraftEvaluated[] = sortedRaw.map((item, idx) => {
    const ticker = item.ticker.trim().toUpperCase();
    const owned = readMapOrRecord(ownedByTicker, ticker);
    const quote = extractQuoteEntry(readMapOrRecord(quotesByTicker, ticker));

    const currentQty = safeNonNegative(owned?.quantity);
    const currentValueBrl = round2(safeNonNegative(owned?.currentValueBrl));
    const livePriceBrl =
      quote.priceBrl ?? safeNullablePositive(owned?.currentPriceBrl);
    const vp = safeNullablePositive(item.vp_per_share);
    const maxPvp = safeNullablePositive(item.max_pvp);

    const currentPvp =
      livePriceBrl !== null && livePriceBrl > 0 && vp !== null && vp > 0
        ? round2(livePriceBrl / vp)
        : null;

    const isOverPvpCap =
      currentPvp !== null && maxPvp !== null && currentPvp > maxPvp;

    const unlockThreshold = safeNonNegative(item.unlock_patrimony_brl);
    const unlocked = safePatrimony >= unlockThreshold;
    const currentPct =
      safePatrimony > 0 ? round2((currentValueBrl / safePatrimony) * 100) : 0;

    return {
      id: item.id ?? `plan-${idx}-${ticker}`,
      ticker,
      asset_class: item.asset_class,
      macro_group: item.macro_group,
      subsegment: item.subsegment ?? null,
      target_weight: safeNonNegative(item.target_weight),
      unlock_patrimony_brl: unlockThreshold,
      phase_number: Math.max(1, Math.round(safeNonNegative(item.phase_number) || 1)),
      vp_per_share: vp,
      max_pvp: maxPvp,
      status: item.status,
      notes: item.notes ?? null,
      updated_at: item.updated_at ?? null,
      unlocked,
      currentQty,
      currentValueBrl,
      currentPct,
      effectiveTargetPct: 0,
      livePriceBrl,
      quoteUpdatedAt: quote.updatedAt,
      currentPvp,
      isOverPvpCap,
    };
  });

  // Cálculo dos pesos efetivos da fase atual
  const unlockedDrafts = drafts.filter((d) => d.unlocked);
  const unlockedGroupWeight: Record<PlanMacroGroup, number> = {
    papel: 0,
    tijolo: 0,
    outros: 0,
  };
  for (const d of unlockedDrafts) {
    unlockedGroupWeight[d.macro_group] += d.target_weight;
  }

  const hasBothPapelAndTijolo =
    unlockedGroupWeight.papel > 0 && unlockedGroupWeight.tijolo > 0;

  if (hasBothPapelAndTijolo) {
    // Preserva a proporção macro do plano completo entre os grupos presentes nos itens liberados
    const activeFullGroupSum =
      fullGroupWeight.papel +
      fullGroupWeight.tijolo +
      (unlockedGroupWeight.outros > 0 ? fullGroupWeight.outros : 0);

    if (activeFullGroupSum > 0) {
      for (const d of unlockedDrafts) {
        const groupShare =
          (fullGroupWeight[d.macro_group] / activeFullGroupSum) * 100;
        const withinGroupWeight = unlockedGroupWeight[d.macro_group];
        d.effectiveTargetPct =
          withinGroupWeight > 0
            ? round4(groupShare * (d.target_weight / withinGroupWeight))
            : 0;
      }
    }
  } else {
    const unlockedWeightSum = unlockedDrafts.reduce(
      (sum, d) => sum + d.target_weight,
      0,
    );
    if (unlockedWeightSum > 0) {
      for (const d of unlockedDrafts) {
        d.effectiveTargetPct = round4((d.target_weight / unlockedWeightSum) * 100);
      }
    } else if (unlockedDrafts.length > 0) {
      const equalPct = round4(100 / unlockedDrafts.length);
      for (const d of unlockedDrafts) {
        d.effectiveTargetPct = equalPct;
      }
    }
  }

  // Garante que os pesos efetivos somem exatamente 100% quando há itens liberados
  if (unlockedDrafts.length > 0) {
    const sumEffective = unlockedDrafts.reduce(
      (sum, d) => sum + d.effectiveTargetPct,
      0,
    );
    const diff = round4(100 - sumEffective);
    if (sumEffective > 0 && Math.abs(diff) > 0 && Math.abs(diff) <= 0.1) {
      unlockedDrafts[0].effectiveTargetPct = round4(
        unlockedDrafts[0].effectiveTargetPct + diff,
      );
    }
  }

  let currentPhase = 1;
  for (const d of unlockedDrafts) {
    if (d.phase_number > currentPhase) {
      currentPhase = d.phase_number;
    }
  }

  // Próximo gatilho (menor unlock_patrimony_brl entre os ainda travados)
  const lockedDrafts = drafts
    .filter((d) => !d.unlocked)
    .sort((a, b) => {
      if (a.unlock_patrimony_brl !== b.unlock_patrimony_brl) {
        return a.unlock_patrimony_brl - b.unlock_patrimony_brl;
      }
      if (a.phase_number !== b.phase_number) {
        return a.phase_number - b.phase_number;
      }
      return a.ticker.localeCompare(b.ticker);
    });

  const nextLocked = lockedDrafts[0] ?? null;
  const nextMilestone: PlanNextMilestone | null = nextLocked
    ? {
        ticker: nextLocked.ticker,
        subsegment: nextLocked.subsegment,
        phaseNumber: nextLocked.phase_number,
        unlockPatrimonyBrl: nextLocked.unlock_patrimony_brl,
        missingToUnlockBrl: Math.max(
          0,
          round2(nextLocked.unlock_patrimony_brl - safePatrimony),
        ),
      }
    : null;

  // Resumo macro (Papel / Tijolo / Outros)
  const fullTotalWeight =
    fullGroupWeight.papel + fullGroupWeight.tijolo + fullGroupWeight.outros;
  const macroCurrentBrl: Record<PlanMacroGroup, number> = {
    papel: 0,
    tijolo: 0,
    outros: 0,
  };
  for (const d of drafts) {
    macroCurrentBrl[d.macro_group] += d.currentValueBrl;
  }

  const buildMacroSummary = (group: PlanMacroGroup): MacroGroupSummary => {
    const currentBrl = round2(macroCurrentBrl[group]);
    const currentPct =
      safePatrimony > 0 ? round2((currentBrl / safePatrimony) * 100) : 0;
    const targetPct =
      fullTotalWeight > 0
        ? round2((fullGroupWeight[group] / fullTotalWeight) * 100)
        : 0;
    return { currentBrl, currentPct, targetPct };
  };

  const safeGoal = safeNonNegative(patrimonyGoalBrl);
  const progressPct =
    safeGoal > 0
      ? Math.min(100, round2((safePatrimony / safeGoal) * 100))
      : 0;
  const missingBrl =
    safeGoal > 0 ? Math.max(0, round2(safeGoal - safePatrimony)) : 0;

  return {
    planPatrimonyBrl: safePatrimony,
    currentPhase,
    unlockedCount: unlockedDrafts.length,
    totalCount: drafts.length,
    items: drafts,
    nextMilestone,
    macroSummary: {
      papel: buildMacroSummary("papel"),
      tijolo: buildMacroSummary("tijolo"),
      outros: buildMacroSummary("outros"),
    },
    goalProgress: {
      goalBrl: round2(safeGoal),
      currentBrl: safePatrimony,
      progressPct,
      missingBrl,
    },
  };
}

/**
 * Motor do Piloto do Dia 10 (Regra das 4 Travas + Cotas Inteiras + Regra do Troco).
 * Nunca sugere venda nem fração de cota; funciona desde o Mês 1 com R$ 0 investido.
 */
export function calculateDay10Orders(
  planEvaluation: AssetPlanEvaluation,
  availableBrl: number,
  options: { maxAssetsPerMonth?: number; minLeftoverToTopUp?: number } = {},
): Day10OrdersResult {
  const safeAvailableBrl = round2(safeNonNegative(availableBrl));
  const maxAssetsPerMonth = Math.max(
    1,
    Math.round(options.maxAssetsPerMonth ?? 3),
  );
  const minLeftoverToTopUp = safeNonNegative(
    options.minLeftoverToTopUp ?? 20,
  );

  const frozenItems: FrozenPlanItem[] = [];
  const missingQuoteTickers: string[] = [];
  const skippedByPvp: SkippedPvpItem[] = [];

  interface Candidate {
    item: EvaluatedPlanItem;
    livePriceBrl: number;
    projectedTargetBrl: number;
    deficitBrl: number;
    isNewlyUnlockedEmpty: boolean;
    qty: number;
    initialQty: number;
    trocoQty: number;
  }

  const eligible: Candidate[] = [];
  const projectedTotal = planEvaluation.planPatrimonyBrl + safeAvailableBrl;

  for (const item of planEvaluation.items) {
    if (!item.unlocked) continue;

    // Trava 1: Saúde (congelado ou sem cotação)
    if (item.status === "frozen") {
      frozenItems.push({ ticker: item.ticker, subsegment: item.subsegment });
      continue;
    }

    if (
      item.livePriceBrl === null ||
      !Number.isFinite(item.livePriceBrl) ||
      item.livePriceBrl <= 0
    ) {
      missingQuoteTickers.push(item.ticker);
      continue;
    }

    // Trava 3: Teto de P/VP
    if (item.isOverPvpCap && item.currentPvp !== null && item.max_pvp !== null) {
      skippedByPvp.push({
        ticker: item.ticker,
        subsegment: item.subsegment,
        livePriceBrl: item.livePriceBrl,
        currentPvp: item.currentPvp,
        maxPvp: item.max_pvp,
      });
      continue;
    }

    // Trava 2: Fase & Atraso
    const projectedTargetBrl = projectedTotal * (item.effectiveTargetPct / 100);
    const deficitBrl = Math.max(0, projectedTargetBrl - item.currentValueBrl);
    const isNewlyUnlockedEmpty =
      planEvaluation.planPatrimonyBrl > 0 && item.currentQty === 0;

    eligible.push({
      item,
      livePriceBrl: item.livePriceBrl,
      projectedTargetBrl,
      deficitBrl,
      isNewlyUnlockedEmpty,
      qty: 0,
      initialQty: 0,
      trocoQty: 0,
    });
  }

  if (safeAvailableBrl <= 0 || eligible.length === 0) {
    return {
      availableBrl: safeAvailableBrl,
      orders: [],
      totalAllocatedBrl: 0,
      cashCarryoverBrl: safeAvailableBrl,
      skippedByPvp,
      frozenItems,
      missingQuoteTickers,
    };
  }

  // Ordenação da Trava 3:
  // 1º: recém-desbloqueado com posição zerada (quando já há patrimônio)
  // 2º: maior déficit decrescente
  // 3º: menor P/VP (mais descontado)
  const sortCandidates = (a: Candidate, b: Candidate) => {
    if (a.isNewlyUnlockedEmpty !== b.isNewlyUnlockedEmpty) {
      return a.isNewlyUnlockedEmpty ? -1 : 1;
    }
    if (Math.abs(b.deficitBrl - a.deficitBrl) > 0.005) {
      return b.deficitBrl - a.deficitBrl;
    }
    const pvpA = a.item.currentPvp ?? Number.POSITIVE_INFINITY;
    const pvpB = b.item.currentPvp ?? Number.POSITIVE_INFINITY;
    if (pvpA !== pvpB) {
      return pvpA - pvpB;
    }
    if (b.item.effectiveTargetPct !== a.item.effectiveTargetPct) {
      return b.item.effectiveTargetPct - a.item.effectiveTargetPct;
    }
    return a.item.ticker.localeCompare(b.item.ticker);
  };

  const sortedEligible = [...eligible].sort(sortCandidates);

  // Trava 4: concentração em até `maxAssetsPerMonth` ativos
  const withDeficit = sortedEligible.filter((c) => c.deficitBrl > 0.005);
  const selected = (
    withDeficit.length > 0 ? withDeficit : sortedEligible
  ).slice(0, maxAssetsPerMonth);

  const newlyUnlockedSelected = selected.filter((c) => c.isNewlyUnlockedEmpty);
  let remainingBudgetToDistribute = safeAvailableBrl;

  // Quando há fundo recém-liberado com posição zerada, prioriza preencher seu déficit primeiro.
  if (newlyUnlockedSelected.length > 0) {
    const newlyDeficitSum = newlyUnlockedSelected.reduce(
      (sum, c) => sum + c.deficitBrl,
      0,
    );

    if (newlyDeficitSum > 0) {
      if (remainingBudgetToDistribute <= newlyDeficitSum) {
        for (const c of newlyUnlockedSelected) {
          const share = remainingBudgetToDistribute * (c.deficitBrl / newlyDeficitSum);
          c.initialQty = Math.floor(share / c.livePriceBrl);
          c.qty = c.initialQty;
        }
        remainingBudgetToDistribute = 0;
      } else {
        for (const c of newlyUnlockedSelected) {
          c.initialQty = Math.floor(c.deficitBrl / c.livePriceBrl);
          c.qty = c.initialQty;
          remainingBudgetToDistribute = Math.max(
            0,
            remainingBudgetToDistribute - c.initialQty * c.livePriceBrl,
          );
        }
      }
    }
  }

  // Distribui o saldo restante proporcionalmente aos déficits dos demais selecionados
  const remainingPool =
    newlyUnlockedSelected.length > 0
      ? selected.filter((c) => !c.isNewlyUnlockedEmpty)
      : selected;

  if (remainingBudgetToDistribute > 0 && remainingPool.length > 0) {
    const poolDeficitSum = remainingPool.reduce(
      (sum, c) => sum + c.deficitBrl,
      0,
    );

    if (poolDeficitSum > 0) {
      for (const c of remainingPool) {
        const allocated =
          remainingBudgetToDistribute * (c.deficitBrl / poolDeficitSum);
        c.initialQty = Math.floor(allocated / c.livePriceBrl);
        c.qty = c.initialQty;
      }
    } else {
      const poolWeightSum = remainingPool.reduce(
        (sum, c) => sum + c.item.effectiveTargetPct,
        0,
      );
      for (const c of remainingPool) {
        const ratio =
          poolWeightSum > 0
            ? c.item.effectiveTargetPct / poolWeightSum
            : 1 / remainingPool.length;
        const allocated = remainingBudgetToDistribute * ratio;
        c.initialQty = Math.floor(allocated / c.livePriceBrl);
        c.qty = c.initialQty;
      }
    }
  }

  const computeAllocatedTotal = () =>
    round2(
      eligible.reduce((sum, c) => sum + c.qty * c.livePriceBrl, 0),
    );

  let remainingCash = round2(safeAvailableBrl - computeAllocatedTotal());

  // Regra do Troco: enquanto sobra > R$ 20, adiciona +1 cota do ativo elegível mais acessível
  while (remainingCash > minLeftoverToTopUp) {
    const affordableSelected = selected.filter(
      (c) => c.livePriceBrl <= remainingCash + 1e-9,
    );
    const affordablePool =
      affordableSelected.length > 0
        ? affordableSelected
        : sortedEligible.filter((c) => c.livePriceBrl <= remainingCash + 1e-9);

    if (affordablePool.length === 0) {
      break;
    }

    affordablePool.sort((a, b) => {
      const remDeficitA = Math.max(
        0,
        a.projectedTargetBrl - (a.item.currentValueBrl + a.qty * a.livePriceBrl),
      );
      const remDeficitB = Math.max(
        0,
        b.projectedTargetBrl - (b.item.currentValueBrl + b.qty * b.livePriceBrl),
      );
      const hasDeficitA = remDeficitA > 0.01;
      const hasDeficitB = remDeficitB > 0.01;
      if (hasDeficitA !== hasDeficitB) {
        return hasDeficitA ? -1 : 1;
      }
      const pvpA = a.item.currentPvp ?? Number.POSITIVE_INFINITY;
      const pvpB = b.item.currentPvp ?? Number.POSITIVE_INFINITY;
      if (pvpA !== pvpB) {
        return pvpA - pvpB;
      }
      if (Math.abs(remDeficitB - remDeficitA) > 0.01) {
        return remDeficitB - remDeficitA;
      }
      if (a.livePriceBrl !== b.livePriceBrl) {
        return a.livePriceBrl - b.livePriceBrl;
      }
      return a.item.ticker.localeCompare(b.item.ticker);
    });

    const chosen = affordablePool[0];
    if (!chosen) break;

    chosen.qty += 1;
    chosen.trocoQty += 1;
    remainingCash = round2(remainingCash - chosen.livePriceBrl);
  }

  const orderedCandidates = eligible
    .filter((c) => c.qty > 0)
    .sort((a, b) => {
      if (a.isNewlyUnlockedEmpty !== b.isNewlyUnlockedEmpty) {
        return a.isNewlyUnlockedEmpty ? -1 : 1;
      }
      const totalA = a.qty * a.livePriceBrl;
      const totalB = b.qty * b.livePriceBrl;
      if (totalB !== totalA) {
        return totalB - totalA;
      }
      return a.item.ticker.localeCompare(b.item.ticker);
    });

  const orders: Day10OrderSuggestion[] = orderedCandidates.map((c) => {
    let reason: string;
    if (c.initialQty === 0 && c.trocoQty > 0) {
      reason = "Ajuste de troco";
    } else if (planEvaluation.planPatrimonyBrl === 0) {
      reason = `Fase ${planEvaluation.currentPhase} · 1º aporte`;
    } else if (c.isNewlyUnlockedEmpty) {
      reason = "Recém-liberado";
    } else {
      reason = "Mais abaixo da meta";
    }

    return {
      ticker: c.item.ticker,
      assetClass: c.item.asset_class,
      subsegment: c.item.subsegment,
      macroGroup: c.item.macro_group,
      quantity: c.qty,
      unitPriceBrl: round2(c.livePriceBrl),
      totalBrl: round2(c.qty * c.livePriceBrl),
      currentPvp: c.item.currentPvp,
      reason,
    };
  });

  const totalAllocatedBrl = round2(
    orders.reduce((sum, order) => sum + order.totalBrl, 0),
  );
  const cashCarryoverBrl = round2(
    Math.max(0, safeAvailableBrl - totalAllocatedBrl),
  );

  return {
    availableBrl: safeAvailableBrl,
    orders,
    totalAllocatedBrl,
    cashCarryoverBrl,
    skippedByPvp,
    frozenItems,
    missingQuoteTickers,
  };
}
