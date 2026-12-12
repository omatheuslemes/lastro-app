import {
  ASSET_CLASS_META,
  PORTFOLIO_CLASS_ORDER,
  type PortfolioClassKey,
  type PortfolioGroup,
} from "./types";
import type { AllocationPresetId } from "@/types/database";

export type OfficialAllocationPresetId = Exclude<AllocationPresetId, "custom">;

export type AllocationTargetsMap = Record<PortfolioClassKey, number>;

export interface AllocationPresetDefinition {
  id: OfficialAllocationPresetId;
  title: string;
  subtitle: string;
  targets: AllocationTargetsMap;
}

export const ALLOCATION_PRESETS_DISCLAIMER =
  "Modelos de referência educacional adaptados às classes do Lastro. Você pode ajustar os percentuais a qualquer momento.";

export const ALLOCATION_PRESET_ORDER: readonly OfficialAllocationPresetId[] = [
  "all_weather",
  "renda_br",
  "crescimento_global",
] as const;

export const ALLOCATION_PRESETS: Record<
  OfficialAllocationPresetId,
  AllocationPresetDefinition
> = {
  all_weather: {
    id: "all_weather",
    title: "Blindada (All Weather)",
    subtitle: "Inspirada em Ray Dalio · Foco em estabilidade em qualquer ciclo",
    targets: {
      acao_br: 15,
      fii: 10,
      etf_br: 0,
      bdr: 0,
      stock_us: 0,
      etf_us: 15,
      cripto: 5,
      renda_fixa: 55,
    },
  },
  renda_br: {
    id: "renda_br",
    title: "Renda Passiva BR",
    subtitle: "Inspirada em Luiz Barsi + FIIs · Foco em dividendos e fluxo mensal",
    targets: {
      acao_br: 45,
      fii: 30,
      etf_br: 0,
      bdr: 0,
      stock_us: 0,
      etf_us: 10,
      cripto: 0,
      renda_fixa: 15,
    },
  },
  crescimento_global: {
    id: "crescimento_global",
    title: "Crescimento Global",
    subtitle: "Inspirada em Buffett & Bogleheads · Foco em ações globais e dólar",
    targets: {
      acao_br: 20,
      fii: 0,
      etf_br: 0,
      bdr: 0,
      stock_us: 15,
      etf_us: 40,
      cripto: 10,
      renda_fixa: 15,
    },
  },
};

export const ALLOCATION_PRESET_LIST: readonly AllocationPresetDefinition[] =
  ALLOCATION_PRESET_ORDER.map((id) => ALLOCATION_PRESETS[id]);

const VALID_CLASS_SET = new Set<string>(PORTFOLIO_CLASS_ORDER);

function normalizeZero(n: number): number {
  if (!Number.isFinite(n) || Object.is(n, -0) || n === 0) return 0;
  return n;
}

function roundCurrency(n: number): number {
  return normalizeZero(Math.round(n * 100) / 100);
}

function roundPct(n: number): number {
  return normalizeZero(Math.round(n * 10_000) / 10_000);
}

function safeNonNegative(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Valida estritamente um mapa de metas vindo do cliente/formulário:
 * - todas as chaves devem pertencer às 8 classes válidas do portfólio;
 * - cada valor deve ser inteiro entre 0 e 100;
 * - a soma exata deve ser 100.
 */
export function validateAllocationTargets(
  raw: unknown,
): { ok: true; targets: AllocationTargetsMap } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Formato de metas inválido." };
  }

  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!VALID_CLASS_SET.has(key)) {
      return { ok: false, error: `Classe de ativo inválida: ${key}.` };
    }
  }

  const normalized = {} as AllocationTargetsMap;
  let total = 0;

  for (const classKey of PORTFOLIO_CLASS_ORDER) {
    const rawVal = record[classKey] ?? 0;
    if (
      typeof rawVal !== "number" ||
      !Number.isFinite(rawVal) ||
      !Number.isInteger(rawVal) ||
      rawVal < 0 ||
      rawVal > 100
    ) {
      return {
        ok: false,
        error: `O percentual de ${ASSET_CLASS_META[classKey].label} deve ser um número inteiro entre 0 e 100.`,
      };
    }
    normalized[classKey] = rawVal;
    total += rawVal;
  }

  if (total !== 100) {
    return {
      ok: false,
      error: `A soma das metas deve ser exatamente 100% (atual: ${total}%).`,
    };
  }

  return { ok: true, targets: normalized };
}

/**
 * Normaliza o JSONB `allocation_targets` lido do banco de forma resiliente,
 * retornando `null` caso o usuário ainda não tenha meta configurada ou o JSON seja inválido.
 */
export function parseStoredAllocationTargets(
  raw: Record<string, number> | null | undefined,
): AllocationTargetsMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const normalized = {} as AllocationTargetsMap;
  let sum = 0;

  for (const classKey of PORTFOLIO_CLASS_ORDER) {
    const val = raw[classKey];
    if (val === undefined || val === null) {
      normalized[classKey] = 0;
      continue;
    }
    const num = typeof val === "number" ? val : Number(val);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      return null;
    }
    const rounded = Math.round(num);
    normalized[classKey] = rounded;
    sum += rounded;
  }

  if (sum !== 100) {
    return null;
  }

  return normalized;
}

export function resolveMatchingPresetId(
  targets: AllocationTargetsMap,
): AllocationPresetId {
  for (const id of ALLOCATION_PRESET_ORDER) {
    const presetTargets = ALLOCATION_PRESETS[id].targets;
    const matches = PORTFOLIO_CLASS_ORDER.every(
      (cls) => presetTargets[cls] === targets[cls],
    );
    if (matches) return id;
  }
  return "custom";
}

export function getAllocationPresetLabel(
  preset: AllocationPresetId | null | undefined,
): string {
  if (!preset || preset === "custom") return "Personalizada";
  return ALLOCATION_PRESETS[preset]?.title ?? "Personalizada";
}

export interface RebalanceClassRow {
  assetClass: PortfolioClassKey;
  label: string;
  currentValueBrl: number;
  currentPct: number;
  targetPct: number;
  deviationPct: number;
  targetValueAfter: number;
  deficitBrl: number;
  suggestedBrl: number;
  projectedValueAfter: number;
  projectedPctAfter: number;
}

export interface RebalancePlanResult {
  totalPatrimonyBrl: number;
  contributionBrl: number;
  projectedTotal: number;
  totalDeficitBrl: number;
  totalSuggestedBrl: number;
  rows: RebalanceClassRow[];
}

export interface RebalanceSnapshotInput {
  totalPatrimonyBrl?: number;
  groups?: readonly PortfolioGroup[];
  strategyPatrimonyBrl?: number;
  strategyClassTotals?: Partial<Record<PortfolioClassKey, number>>;
}

function resolveStrategyBase(snapshot: RebalanceSnapshotInput | null | undefined): {
  safePatrimony: number;
  currentByClass: Map<PortfolioClassKey, number>;
} {
  const currentByClass = new Map<PortfolioClassKey, number>();

  if (snapshot?.strategyClassTotals) {
    let sumByClass = 0;
    for (const classKey of PORTFOLIO_CLASS_ORDER) {
      const value = safeNonNegative(snapshot.strategyClassTotals[classKey]);
      if (value > 0) {
        currentByClass.set(classKey, value);
        sumByClass += value;
      }
    }
    const safePatrimony =
      snapshot.strategyPatrimonyBrl !== undefined
        ? safeNonNegative(snapshot.strategyPatrimonyBrl)
        : sumByClass;
    return { safePatrimony, currentByClass };
  }

  let excludedEmergencyBrl = 0;
  for (const group of snapshot?.groups ?? []) {
    if (group.kind === "fixed_income" && Array.isArray(group.items) && group.items.length > 0) {
      let strategyFixedValue = 0;
      for (const item of group.items) {
        const itemValue = safeNonNegative(item.netAmount ?? item.grossBalance);
        if (item.isEmergencyFund) {
          excludedEmergencyBrl += itemValue;
        } else {
          strategyFixedValue += itemValue;
        }
      }
      const prev = currentByClass.get("renda_fixa") ?? 0;
      currentByClass.set("renda_fixa", prev + strategyFixedValue);
    } else {
      const prev = currentByClass.get(group.assetClass) ?? 0;
      currentByClass.set(group.assetClass, prev + safeNonNegative(group.totalValueBrl));
    }
  }

  const safePatrimony =
    snapshot?.strategyPatrimonyBrl !== undefined
      ? safeNonNegative(snapshot.strategyPatrimonyBrl)
      : Math.max(0, safeNonNegative(snapshot?.totalPatrimonyBrl) - excludedEmergencyBrl);

  return { safePatrimony, currentByClass };
}

/**
 * Calcula o plano de rebalanceamento **somente por compra** (nunca sugere venda),
 * operando sobre `strategyPatrimonyBrl` e `strategyClassTotals` (excluindo Reserva de Emergência).
 * Zero `NaN` ou `Infinity` mesmo com carteira vazia (`strategyPatrimonyBrl === 0`),
 * e soma dos aportes sugeridos igual ao centavo a `contributionBrl`.
 */
export function calculateRebalancePlan(
  snapshot: RebalanceSnapshotInput,
  targets: Partial<Record<PortfolioClassKey, number>> | Record<string, number>,
  contributionBrl: number,
): RebalancePlanResult {
  const { safePatrimony, currentByClass } = resolveStrategyBase(snapshot);
  const rawContribution = safeNonNegative(contributionBrl);
  const contributionCents = Math.round(rawContribution * 100);
  const safeContribution = contributionCents / 100;
  const projectedTotal = safePatrimony + safeContribution;

  interface DraftRow {
    assetClass: PortfolioClassKey;
    label: string;
    currentValueBrl: number;
    currentPct: number;
    targetPct: number;
    deviationPct: number;
    targetValueAfter: number;
    deficitBrl: number;
    rawSuggestedBrl: number;
    suggestedCents: number;
    orderIndex: number;
  }

  const draftRows: DraftRow[] = [];

  PORTFOLIO_CLASS_ORDER.forEach((classKey, orderIndex) => {
    const currentValueBrl = currentByClass.get(classKey) ?? 0;
    const targetPct = safeNonNegative(targets?.[classKey]);

    if (targetPct <= 0 && currentValueBrl <= 0) {
      return;
    }

    const currentPct =
      safePatrimony > 0 ? (currentValueBrl / safePatrimony) * 100 : 0;
    const deviationPct = currentPct - targetPct;
    const targetValueAfter = projectedTotal * (targetPct / 100);
    const deficitBrl = Math.max(0, targetValueAfter - currentValueBrl);

    draftRows.push({
      assetClass: classKey,
      label: ASSET_CLASS_META[classKey].label,
      currentValueBrl,
      currentPct,
      targetPct,
      deviationPct,
      targetValueAfter,
      deficitBrl,
      rawSuggestedBrl: 0,
      suggestedCents: 0,
      orderIndex,
    });
  });

  const totalDeficitBrl = draftRows.reduce((sum, r) => sum + r.deficitBrl, 0);
  const totalTargetPct = draftRows.reduce((sum, r) => sum + r.targetPct, 0);

  if (contributionCents > 0 && draftRows.length > 0) {
    if (totalDeficitBrl > 0) {
      for (const row of draftRows) {
        row.rawSuggestedBrl =
          safeContribution * (row.deficitBrl / totalDeficitBrl);
        row.suggestedCents = Math.round(row.rawSuggestedBrl * 100);
      }
    } else if (totalTargetPct > 0) {
      const divisor = totalTargetPct === 100 ? 100 : totalTargetPct;
      for (const row of draftRows) {
        row.rawSuggestedBrl = safeContribution * (row.targetPct / divisor);
        row.suggestedCents = Math.round(row.rawSuggestedBrl * 100);
      }
    }

    if (totalDeficitBrl > 0 || totalTargetPct > 0) {
      const sumCents = draftRows.reduce((sum, r) => sum + r.suggestedCents, 0);
      let diffCents = contributionCents - sumCents;

      if (diffCents !== 0) {
        const rankedIndices = draftRows
          .map((_, idx) => idx)
          .sort((a, b) => {
            const ra = draftRows[a];
            const rb = draftRows[b];
            if (rb.suggestedCents !== ra.suggestedCents) {
              return rb.suggestedCents - ra.suggestedCents;
            }
            if (rb.rawSuggestedBrl !== ra.rawSuggestedBrl) {
              return rb.rawSuggestedBrl - ra.rawSuggestedBrl;
            }
            if (rb.deficitBrl !== ra.deficitBrl) {
              return rb.deficitBrl - ra.deficitBrl;
            }
            if (rb.targetPct !== ra.targetPct) {
              return rb.targetPct - ra.targetPct;
            }
            return ra.orderIndex - rb.orderIndex;
          });

        const topIdx = rankedIndices[0];
        if (
          topIdx !== undefined &&
          draftRows[topIdx].suggestedCents + diffCents >= 0
        ) {
          // Compensa a diferença de arredondamento (ex.: R$ 0,01) na classe com maior sugestão.
          draftRows[topIdx].suggestedCents += diffCents;
        } else if (diffCents < 0) {
          // Proteção adicional caso o aporte seja de poucos centavos e diffCents < -suggestedCents[topIdx].
          for (const idx of rankedIndices) {
            while (diffCents < 0 && draftRows[idx].suggestedCents > 0) {
              draftRows[idx].suggestedCents -= 1;
              diffCents += 1;
            }
            if (diffCents === 0) break;
          }
        }
      }
    }
  }

  const rows: RebalanceClassRow[] = draftRows.map((row) => {
    const suggestedBrl = row.suggestedCents / 100;
    const projectedValueAfter = row.currentValueBrl + suggestedBrl;
    const projectedPctAfter =
      projectedTotal > 0 ? (projectedValueAfter / projectedTotal) * 100 : 0;

    return {
      assetClass: row.assetClass,
      label: row.label,
      currentValueBrl: roundCurrency(row.currentValueBrl),
      currentPct: roundPct(row.currentPct),
      targetPct: roundPct(row.targetPct),
      deviationPct: roundPct(row.deviationPct),
      targetValueAfter: roundCurrency(row.targetValueAfter),
      deficitBrl: roundCurrency(row.deficitBrl),
      suggestedBrl: roundCurrency(suggestedBrl),
      projectedValueAfter: roundCurrency(projectedValueAfter),
      projectedPctAfter: roundPct(projectedPctAfter),
    };
  });

  rows.sort((a, b) => {
    if (b.suggestedBrl !== a.suggestedBrl) {
      return b.suggestedBrl - a.suggestedBrl;
    }
    if (a.deviationPct !== b.deviationPct) {
      return a.deviationPct - b.deviationPct;
    }
    if (b.deficitBrl !== a.deficitBrl) {
      return b.deficitBrl - a.deficitBrl;
    }
    if (b.targetPct !== a.targetPct) {
      return b.targetPct - a.targetPct;
    }
    return (
      PORTFOLIO_CLASS_ORDER.indexOf(a.assetClass) -
      PORTFOLIO_CLASS_ORDER.indexOf(b.assetClass)
    );
  });

  const totalSuggestedCents = draftRows.reduce(
    (sum, r) => sum + r.suggestedCents,
    0,
  );

  return {
    totalPatrimonyBrl: normalizeZero(safePatrimony),
    contributionBrl: normalizeZero(safeContribution),
    projectedTotal: normalizeZero(projectedTotal),
    totalDeficitBrl: normalizeZero(totalDeficitBrl),
    totalSuggestedBrl: normalizeZero(totalSuggestedCents / 100),
    rows,
  };
}

export type StrategyGapStatus =
  | "empty"
  | "underweight"
  | "on_target"
  | "overweight"
  | "outside";

export interface StrategyGapRow {
  assetClass: PortfolioClassKey;
  label: string;
  currentValueBrl: number;
  currentPct: number;
  targetPct: number;
  deviationPct: number;
  missingBrl: number;
  status: StrategyGapStatus;
}

export interface StrategyGapResult {
  totalPatrimonyBrl: number;
  balancedTotalBrl: number;
  totalMissingBrl: number;
  rows: StrategyGapRow[];
}

function getStrategyGapPriority(status: StrategyGapStatus): number {
  switch (status) {
    case "underweight":
    case "empty":
      return 0;
    case "on_target":
    case "overweight":
      return 1;
    case "outside":
      return 2;
  }
}

/**
 * Calcula o gap da estratégia ativa **sem vender ativos**:
 * determina o patrimônio total necessário (`balancedTotalBrl`) para que todas
 * as classes com meta > 0 atinjam seus percentuais-alvo apenas via aportes,
 * retornando o valor faltante (`missingBrl`) e o status de cada classe.
 */
export function calculateStrategyGap(
  snapshot: RebalanceSnapshotInput,
  targets: Partial<Record<PortfolioClassKey, number>> | Record<string, number>,
): StrategyGapResult {
  const { safePatrimony, currentByClass } = resolveStrategyBase(snapshot);

  if (safePatrimony <= 0) {
    const emptyRows: StrategyGapRow[] = [];

    for (const classKey of PORTFOLIO_CLASS_ORDER) {
      const targetPct = roundPct(safeNonNegative(targets?.[classKey]));
      if (targetPct <= 0) continue;

      emptyRows.push({
        assetClass: classKey,
        label: ASSET_CLASS_META[classKey].label,
        currentValueBrl: 0,
        currentPct: 0,
        targetPct,
        deviationPct: normalizeZero(-targetPct),
        missingBrl: 0,
        status: "empty",
      });
    }

    emptyRows.sort((a, b) => {
      if (a.deviationPct !== b.deviationPct) {
        return a.deviationPct - b.deviationPct;
      }
      return (
        PORTFOLIO_CLASS_ORDER.indexOf(a.assetClass) -
        PORTFOLIO_CLASS_ORDER.indexOf(b.assetClass)
      );
    });

    return {
      totalPatrimonyBrl: 0,
      balancedTotalBrl: 0,
      totalMissingBrl: 0,
      rows: emptyRows,
    };
  }

  let rawBalancedTotalBrl = safePatrimony;
  for (const classKey of PORTFOLIO_CLASS_ORDER) {
    const targetPct = safeNonNegative(targets?.[classKey]);
    if (targetPct <= 0) continue;

    const currentValueBrl = currentByClass.get(classKey) ?? 0;
    const impliedTotal = currentValueBrl / (targetPct / 100);
    if (Number.isFinite(impliedTotal) && impliedTotal > rawBalancedTotalBrl) {
      rawBalancedTotalBrl = impliedTotal;
    }
  }

  const rows: StrategyGapRow[] = [];
  let rawTotalMissingBrl = 0;

  for (const classKey of PORTFOLIO_CLASS_ORDER) {
    const currentValueBrl = currentByClass.get(classKey) ?? 0;
    const targetPct = safeNonNegative(targets?.[classKey]);

    if (targetPct <= 0 && currentValueBrl <= 0) {
      continue;
    }

    const rawCurrentPct = (currentValueBrl / safePatrimony) * 100;
    const rawDeviationPct = rawCurrentPct - targetPct;
    const missingBrl =
      targetPct > 0
        ? Math.max(
            0,
            roundCurrency(rawBalancedTotalBrl * (targetPct / 100) - currentValueBrl),
          )
        : 0;

    let status: StrategyGapStatus;
    if (targetPct === 0 && currentValueBrl > 0) {
      status = "outside";
    } else if (missingBrl >= 1 || rawDeviationPct <= -0.5) {
      status = "underweight";
    } else if (rawDeviationPct >= 0.5) {
      status = "overweight";
    } else {
      status = "on_target";
    }

    rawTotalMissingBrl += missingBrl;

    rows.push({
      assetClass: classKey,
      label: ASSET_CLASS_META[classKey].label,
      currentValueBrl: roundCurrency(currentValueBrl),
      currentPct: roundPct(rawCurrentPct),
      targetPct: roundPct(targetPct),
      deviationPct: roundPct(rawDeviationPct),
      missingBrl,
      status,
    });
  }

  rows.sort((a, b) => {
    const prioA = getStrategyGapPriority(a.status);
    const prioB = getStrategyGapPriority(b.status);
    if (prioA !== prioB) {
      return prioA - prioB;
    }

    if (prioA === 0) {
      if (b.missingBrl !== a.missingBrl) {
        return b.missingBrl - a.missingBrl;
      }
      if (a.deviationPct !== b.deviationPct) {
        return a.deviationPct - b.deviationPct;
      }
    } else if (prioA === 1) {
      if (b.targetPct !== a.targetPct) {
        return b.targetPct - a.targetPct;
      }
    } else {
      if (b.currentValueBrl !== a.currentValueBrl) {
        return b.currentValueBrl - a.currentValueBrl;
      }
    }

    return (
      PORTFOLIO_CLASS_ORDER.indexOf(a.assetClass) -
      PORTFOLIO_CLASS_ORDER.indexOf(b.assetClass)
    );
  });

  return {
    totalPatrimonyBrl: roundCurrency(safePatrimony),
    balancedTotalBrl: roundCurrency(rawBalancedTotalBrl),
    totalMissingBrl: roundCurrency(rawTotalMissingBrl),
    rows,
  };
}
