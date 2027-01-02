import "server-only";

import { cache } from "react";

import { calculateFixedIncomePosition } from "@/lib/market/fixed-income-calc";
import { isMarketOpen, shouldRefreshQuote } from "@/lib/market/market-hours";
import {
  classifyQuoteSymbol,
  FX_USDBRL_SYMBOL,
  normalizeAssetSymbol,
} from "@/lib/market/symbols";
import {
  type AllocationTargetsMap,
  parseStoredAllocationTargets,
  resolveMatchingPresetId,
} from "@/lib/portfolio/allocation-targets";
import {
  type NormalizedChecklistState,
  normalizeChecklistState,
} from "@/lib/portfolio/ritual-checklist";
import { calculateMonthBrazilStockSalesBrl } from "@/lib/fiscal/irpf-engine";
import {
  ASSET_CLASS_META,
  getTodayIsoSaoPaulo,
  inferFixedIncomeType,
  PORTFOLIO_CLASS_ORDER,
  type FixedIncomePosition,
  type PortfolioClassKey,
  type PortfolioGroup,
  type PortfolioSnapshot,
  type VariableAssetPosition,
} from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type {
  AllocationPresetId,
  AssetClass,
  BcbSeriesCode,
  ChecklistState,
  FixedIncomeAsset,
  MacroRatesCache,
  PortfolioPlanItem,
  QuoteCacheRow,
  StrategyMode,
  VariableAsset,
} from "@/types/database";

const MACRO_PAGE_SIZE = 1_000;
const MACRO_MAX_PAGES = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

type VariableAssetSnapshotRow = Pick<
  VariableAsset,
  | "id"
  | "ticker"
  | "quote_symbol"
  | "name"
  | "asset_class"
  | "currency"
  | "quantity"
  | "average_price"
>;

type FixedIncomeSnapshotRow = Pick<
  FixedIncomeAsset,
  | "id"
  | "name"
  | "issuer"
  | "indexer"
  | "rate"
  | "invested_amount"
  | "applied_at"
  | "maturity_at"
  | "is_tax_exempt"
  | "is_emergency_fund"
  | "status"
  | "redeemed_amount"
  | "redeemed_at"
  | "notes"
>;

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function getDefaultMacroStartDate(now: Date = new Date()): string {
  const past = new Date(now.getTime() - 60 * DAY_MS);
  const yyyy = past.getUTCFullYear();
  const mm = String(past.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(past.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function resolveMacroStartDate(fixedAssets: readonly Pick<FixedIncomeAsset, "applied_at">[]): string {
  if (fixedAssets.length === 0) {
    return getDefaultMacroStartDate();
  }

  let earliest: string | null = null;
  for (const asset of fixedAssets) {
    const raw = typeof asset.applied_at === "string" ? asset.applied_at.slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
    if (!earliest || raw < earliest) {
      earliest = raw;
    }
  }

  if (!earliest) {
    return getDefaultMacroStartDate();
  }

  // Inclui o 1º dia do mês de aplicação para não perder o IPCA mensal (série 433).
  return `${earliest.slice(0, 7)}-01`;
}

/**
 * Determina apenas as séries SGS efetivamente necessárias para os indexadores
 * ativos na carteira do usuário.
 */
function resolveRequiredMacroSeries(
  fixedAssets: readonly Pick<FixedIncomeAsset, "indexer">[],
): BcbSeriesCode[] {
  const codes = new Set<BcbSeriesCode>();

  for (const asset of fixedAssets) {
    switch (asset.indexer) {
      case "cdi":
      case "prefixado":
        codes.add(12);
        break;
      case "selic":
        codes.add(11);
        codes.add(12);
        codes.add(432);
        break;
      case "ipca":
        codes.add(12);
        codes.add(433);
        break;
    }
  }

  return Array.from(codes);
}

async function fetchMacroRatesSince(
  supabase: Awaited<ReturnType<typeof createClient>>,
  minDate: string,
  seriesCodes: readonly BcbSeriesCode[],
): Promise<MacroRatesCache[]> {
  if (seriesCodes.length === 0) {
    return [];
  }

  const needsPriorTarget = seriesCodes.includes(432);

  // Dispara a página 0 e (quando necessário) a meta Selic vigente anterior em paralelo.
  const [firstPageRes, priorTargetRes] = await Promise.all([
    supabase
      .from("macro_rates_cache")
      .select("series_code, ref_date, rate_value, updated_at")
      .in("series_code", [...seriesCodes])
      .gte("ref_date", minDate)
      .order("ref_date", { ascending: true })
      .order("series_code", { ascending: true })
      .range(0, MACRO_PAGE_SIZE - 1),
    needsPriorTarget
      ? supabase
          .from("macro_rates_cache")
          .select("series_code, ref_date, rate_value, updated_at")
          .eq("series_code", 432)
          .lte("ref_date", minDate)
          .order("ref_date", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const rows: MacroRatesCache[] = [];
  if (priorTargetRes.data) {
    rows.push(priorTargetRes.data as MacroRatesCache);
  }

  if (
    !firstPageRes.error &&
    Array.isArray(firstPageRes.data) &&
    firstPageRes.data.length > 0
  ) {
    rows.push(...(firstPageRes.data as MacroRatesCache[]));

    if (firstPageRes.data.length >= MACRO_PAGE_SIZE) {
      for (let page = 1; page < MACRO_MAX_PAGES; page++) {
        const from = page * MACRO_PAGE_SIZE;
        const to = from + MACRO_PAGE_SIZE - 1;

        const { data, error } = await supabase
          .from("macro_rates_cache")
          .select("series_code, ref_date, rate_value, updated_at")
          .in("series_code", [...seriesCodes])
          .gte("ref_date", minDate)
          .order("ref_date", { ascending: true })
          .order("series_code", { ascending: true })
          .range(from, to);

        if (error || !Array.isArray(data) || data.length === 0) {
          break;
        }

        rows.push(...(data as MacroRatesCache[]));
        if (data.length < MACRO_PAGE_SIZE) {
          break;
        }
      }
    }
  }

  return rows;
}

function buildPortfolioSnapshotFromRows(
  variableAssets: readonly VariableAssetSnapshotRow[],
  fixedAssets: readonly FixedIncomeSnapshotRow[],
  quotesBySymbol: ReadonlyMap<string, QuoteCacheRow>,
  macroRates: readonly MacroRatesCache[],
  hasUsdAsset: boolean,
): PortfolioSnapshot {

  // NUNCA fazemos fetch externo bloqueante (Yahoo/AwesomeAPI/BCB) no SSR:
  // renderizamos imediatamente com o cache disponível e deixamos o
  // <PortfolioAutoRefresh /> atualizar em background no cliente.
  const fxQuote = hasUsdAsset ? (quotesBySymbol.get(FX_USDBRL_SYMBOL) ?? null) : null;
  const rawFxPrice = fxQuote ? safeFinite(fxQuote.price, 0) : 0;
  const usdBrlRate = rawFxPrice > 0 ? rawFxPrice : null;
  const usdBrlUpdatedAt = fxQuote?.updated_at ?? null;
  const missingFxRate = hasUsdAsset && usdBrlRate === null;

  let lastQuoteUpdateAt: string | null = null;
  let lastQuoteUpdateMs = -1;
  let isAnyMarketOpen = false;

  const trackQuoteTimestamp = (iso: string | null | undefined) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > lastQuoteUpdateMs) {
      lastQuoteUpdateMs = ms;
      lastQuoteUpdateAt = iso;
    }
  };

  if (hasUsdAsset && usdBrlUpdatedAt) {
    trackQuoteTimestamp(usdBrlUpdatedAt);
  }

  const now = new Date();
  const variableByClass = new Map<AssetClass, VariableAssetPosition[]>();

  for (const asset of variableAssets) {
    const symbolKey = asset.quote_symbol.trim().toUpperCase();
    const quote = quotesBySymbol.get(symbolKey) ?? null;
    const segment = classifyQuoteSymbol(symbolKey);

    if (isMarketOpen(segment, now)) {
      isAnyMarketOpen = true;
    }

    const quantity = Math.max(0, safeFinite(asset.quantity, 0));
    const averagePrice = Math.max(0, safeFinite(asset.average_price, 0));

    const quotePrice = quote ? safeFinite(quote.price, 0) : 0;
    const isQuoteMissing = !quote || quotePrice <= 0;
    const currentPrice = isQuoteMissing ? null : quotePrice;

    const rawPrevClose =
      quote && quote.previous_close !== null && quote.previous_close !== undefined
        ? safeFinite(quote.previous_close, 0)
        : 0;
    const previousClose = !isQuoteMissing && rawPrevClose > 0 ? rawPrevClose : null;

    let changePercent: number | null = null;
    if (!isQuoteMissing) {
      if (quote.change_percent !== null && quote.change_percent !== undefined) {
        const parsedChange = safeFinite(quote.change_percent, Number.NaN);
        if (Number.isFinite(parsedChange)) {
          changePercent = parsedChange;
        }
      }
      if (changePercent === null && currentPrice !== null && previousClose !== null && previousClose > 0) {
        changePercent = ((currentPrice - previousClose) / previousClose) * 100;
      }
    }

    const quoteUpdatedAt = quote?.updated_at ?? null;
    if (!isQuoteMissing) {
      trackQuoteTimestamp(quoteUpdatedAt);
    }

    const isQuoteStale = quote ? shouldRefreshQuote(symbolKey, quote, false, now) : false;

    const totalInvestedNative = quantity * averagePrice;
    const valuationUnitPrice = currentPrice ?? averagePrice;
    const currentValueNative = quantity * valuationUnitPrice;
    const gainNative = currentValueNative - totalInvestedNative;
    const gainPercent =
      totalInvestedNative > 0 ? (gainNative / totalInvestedNative) * 100 : 0;

    const fxMultiplier = asset.currency === "USD" ? (usdBrlRate ?? 0) : 1;
    const totalInvestedBrl = totalInvestedNative * fxMultiplier;
    const currentValueBrl = currentValueNative * fxMultiplier;
    const gainBrl = gainNative * fxMultiplier;
    const dayChangeBrl =
      currentPrice !== null && previousClose !== null
        ? quantity * (currentPrice - previousClose) * fxMultiplier
        : 0;

    const position: VariableAssetPosition = {
      id: asset.id,
      ticker: asset.ticker,
      quoteSymbol: asset.quote_symbol,
      name: asset.name,
      assetClass: asset.asset_class,
      currency: asset.currency,
      quantity,
      averagePrice,
      notes: null,
      currentPrice,
      previousClose,
      changePercent,
      quoteUpdatedAt,
      isQuoteMissing,
      isQuoteStale,
      totalInvestedNative,
      currentValueNative,
      gainNative,
      gainPercent,
      totalInvestedBrl,
      currentValueBrl,
      gainBrl,
      dayChangeBrl,
    };

    const list = variableByClass.get(asset.asset_class);
    if (list) {
      list.push(position);
    } else {
      variableByClass.set(asset.asset_class, [position]);
    }
  }

  const fixedPositions: FixedIncomePosition[] = fixedAssets.map((asset) => {
    const investedAmount = Math.max(0, safeFinite(asset.invested_amount, 0));
    const rate = safeFinite(asset.rate, 0);
    const isTaxExempt = Boolean(asset.is_tax_exempt);
    const isEmergencyFund = Boolean(asset.is_emergency_fund);
    const calc = calculateFixedIncomePosition(
      {
        indexer: asset.indexer,
        rate,
        invested_amount: investedAmount,
        applied_at: asset.applied_at,
        maturity_at: asset.maturity_at,
        is_tax_exempt: isTaxExempt,
        is_emergency_fund: isEmergencyFund,
        status: asset.status,
        redeemed_amount: asset.redeemed_amount,
        redeemed_at: asset.redeemed_at,
      },
      macroRates,
    );

    const trimmedIssuer = asset.issuer?.trim() ? asset.issuer.trim() : null;

    return {
      id: asset.id,
      name: asset.name,
      issuer: trimmedIssuer,
      type: inferFixedIncomeType(asset.name, asset.indexer),
      indexer: asset.indexer,
      rate,
      investedAmount,
      appliedAt: asset.applied_at,
      maturityDate: asset.maturity_at,
      isTaxExempt,
      isEmergencyFund,
      status: asset.status,
      notes: asset.notes,
      grossBalance: calc.grossBalance,
      grossAmount: calc.grossAmount,
      grossYield: calc.grossYield,
      elapsedDays: calc.elapsedDays,
      iofRate: calc.iofRate,
      iofAmount: calc.iofAmount,
      irRate: calc.irRate,
      irAmount: calc.irAmount,
      totalTaxAmount: calc.totalTaxAmount,
      netAmount: calc.netAmount,
      netYield: calc.netYield,
      netGainPercent: calc.netGainPercent,
      totalGain: calc.totalGain,
      totalGainPercent: calc.totalGainPercent,
      dailyGain: calc.dailyGain,
      dailyGainPercent: calc.dailyGainPercent,
      usedRatesUntil: calc.usedRatesUntil,
      daysToMaturity: calc.daysToMaturity,
      maturityStatus: calc.maturityStatus,
    };
  });

  // Consolida totais gerais em BRL (RF considerada pelo valor líquido estimado).
  let totalPatrimonyBrl = 0;
  let totalInvestedBrl = 0;
  let totalDayChangeBrl = 0;
  let totalFixedIncomeGrossBrl = 0;
  let totalFixedIncomeNetBrl = 0;
  let emergencyFundGrossBrl = 0;
  let emergencyFundNetBrl = 0;

  const strategyClassTotals: Record<PortfolioClassKey, number> = {
    acao_br: 0,
    fii: 0,
    etf_br: 0,
    bdr: 0,
    stock_us: 0,
    etf_us: 0,
    cripto: 0,
    renda_fixa: 0,
  };

  for (const [assetClass, positions] of variableByClass.entries()) {
    let classSum = 0;
    for (const item of positions) {
      totalPatrimonyBrl += item.currentValueBrl;
      totalInvestedBrl += item.totalInvestedBrl;
      totalDayChangeBrl += item.dayChangeBrl;
      classSum += item.currentValueBrl;
    }
    strategyClassTotals[assetClass] = classSum;
  }

  for (const item of fixedPositions) {
    totalPatrimonyBrl += item.netAmount;
    totalInvestedBrl += item.investedAmount;
    totalDayChangeBrl += item.dailyGain;
    totalFixedIncomeGrossBrl += item.grossAmount;
    totalFixedIncomeNetBrl += item.netAmount;

    if (item.isEmergencyFund) {
      emergencyFundGrossBrl += item.grossAmount;
      emergencyFundNetBrl += item.netAmount;
    } else {
      strategyClassTotals.renda_fixa += item.netAmount;
    }
  }

  const emergencyFundBrl = emergencyFundNetBrl;
  const strategyPatrimonyBrl = Math.max(0, totalPatrimonyBrl - emergencyFundBrl);

  const totalGainBrl = totalPatrimonyBrl - totalInvestedBrl;
  const totalGainPercent =
    totalInvestedBrl > 0 ? (totalGainBrl / totalInvestedBrl) * 100 : 0;

  const previousPatrimonyBrl = totalPatrimonyBrl - totalDayChangeBrl;
  const totalDayChangePercent =
    previousPatrimonyBrl > 0 ? (totalDayChangeBrl / previousPatrimonyBrl) * 100 : 0;

  // Monta os grupos na ordem canônica, ordenando itens por valor líquido/atual decrescente.
  const groups: PortfolioGroup[] = [];

  for (const classKey of PORTFOLIO_CLASS_ORDER) {
    if (classKey === "renda_fixa") {
      if (fixedPositions.length === 0) continue;

      const sortedFixed = [...fixedPositions].sort((a, b) => b.netAmount - a.netAmount);
      const groupValue = sortedFixed.reduce((sum, item) => sum + item.netAmount, 0);
      const groupInvested = sortedFixed.reduce((sum, item) => sum + item.investedAmount, 0);
      const groupGain = groupValue - groupInvested;
      const groupGainPercent = groupInvested > 0 ? (groupGain / groupInvested) * 100 : 0;
      const allocationPercent =
        totalPatrimonyBrl > 0 ? (groupValue / totalPatrimonyBrl) * 100 : 0;

      groups.push({
        kind: "fixed_income",
        assetClass: "renda_fixa",
        label: ASSET_CLASS_META.renda_fixa.label,
        totalValueBrl: groupValue,
        totalInvestedBrl: groupInvested,
        totalGainBrl: groupGain,
        totalGainPercent: groupGainPercent,
        allocationPercent,
        items: sortedFixed,
      });
      continue;
    }

    const items = variableByClass.get(classKey);
    if (!items || items.length === 0) continue;

    const sortedItems = [...items].sort((a, b) => b.currentValueBrl - a.currentValueBrl);
    const groupValue = sortedItems.reduce((sum, item) => sum + item.currentValueBrl, 0);
    const groupInvested = sortedItems.reduce((sum, item) => sum + item.totalInvestedBrl, 0);
    const groupGain = groupValue - groupInvested;
    const groupGainPercent = groupInvested > 0 ? (groupGain / groupInvested) * 100 : 0;
    const allocationPercent =
      totalPatrimonyBrl > 0 ? (groupValue / totalPatrimonyBrl) * 100 : 0;

    groups.push({
      kind: "variable",
      assetClass: classKey,
      label: ASSET_CLASS_META[classKey].label,
      totalValueBrl: groupValue,
      totalInvestedBrl: groupInvested,
      totalGainBrl: groupGain,
      totalGainPercent: groupGainPercent,
      allocationPercent,
      items: sortedItems,
    });
  }

  return {
    totalPatrimonyBrl,
    totalInvestedBrl,
    totalGainBrl,
    totalGainPercent,
    totalDayChangeBrl,
    totalDayChangePercent,
    totalFixedIncomeGrossBrl,
    totalFixedIncomeNetBrl,
    emergencyFundBrl,
    emergencyFundGrossBrl,
    emergencyFundNetBrl,
    strategyPatrimonyBrl,
    strategyClassTotals,
    usdBrlRate,
    usdBrlUpdatedAt,
    missingFxRate,
    lastQuoteUpdateAt,
    isAnyMarketOpen,
    hasVariableAssets: variableAssets.length > 0,
    hasFixedIncomeAssets: fixedPositions.length > 0,
    totalAssetsCount: variableAssets.length + fixedPositions.length,
    groups,
  };
}

export async function getPortfolioSnapshot(userId: string): Promise<PortfolioSnapshot> {
  const supabase = await createClient();

  const [variableRes, fixedRes] = await Promise.all([
    supabase
      .from("variable_assets")
      .select(
        "id, ticker, quote_symbol, name, asset_class, currency, quantity, average_price",
      )
      .eq("user_id", userId)
      .gt("quantity", 0)
      .order("ticker", { ascending: true }),
    supabase
      .from("fixed_income_assets")
      .select(
        "id, name, issuer, indexer, rate, invested_amount, applied_at, maturity_at, is_tax_exempt, is_emergency_fund, status, redeemed_amount, redeemed_at, notes",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("applied_at", { ascending: false }),
  ]);

  const variableAssets = (variableRes.data ?? []) as VariableAssetSnapshotRow[];
  const fixedAssets = (fixedRes.data ?? []) as FixedIncomeSnapshotRow[];

  const quoteSymbolsSet = new Set<string>();
  let hasUsdAsset = false;

  for (const asset of variableAssets) {
    if (asset.quote_symbol) {
      quoteSymbolsSet.add(asset.quote_symbol.trim().toUpperCase());
    }
    if (asset.currency === "USD") {
      hasUsdAsset = true;
    }
  }

  if (hasUsdAsset) {
    quoteSymbolsSet.add(FX_USDBRL_SYMBOL);
  }

  const quoteSymbols = Array.from(quoteSymbolsSet);
  const requiredMacroSeries =
    fixedAssets.length > 0 ? resolveRequiredMacroSeries(fixedAssets) : [];

  const [quotesRes, macroRates] = await Promise.all([
    quoteSymbols.length > 0
      ? supabase
          .from("quotes_cache")
          .select(
            "symbol, provider, currency, price, previous_close, change_amount, change_percent, market_state, updated_at",
          )
          .in("symbol", quoteSymbols)
      : Promise.resolve({ data: [] as QuoteCacheRow[] }),
    fixedAssets.length > 0 && requiredMacroSeries.length > 0
      ? fetchMacroRatesSince(
          supabase,
          resolveMacroStartDate(fixedAssets),
          requiredMacroSeries,
        )
      : Promise.resolve([] as MacroRatesCache[]),
  ]);

  const quotesBySymbol = new Map<string, QuoteCacheRow>();
  for (const row of (quotesRes.data ?? []) as QuoteCacheRow[]) {
    quotesBySymbol.set(row.symbol.trim().toUpperCase(), row);
  }

  return buildPortfolioSnapshotFromRows(
    variableAssets,
    fixedAssets,
    quotesBySymbol,
    macroRates,
    hasUsdAsset,
  );
}

export interface UserSettingsSnapshotRow {
  theme: string | null;
  hide_balances: boolean | null;
  allocation_preset: string | null;
  allocation_targets: Record<string, number> | null;
  strategy_mode: string | null;
  patrimony_goal_brl: number | null;
  monthly_contribution_brl: number | null;
  cash_carryover_brl: number | null;
  checklist_state: ChecklistState | Record<string, unknown> | null;
}

/**
 * Deduplica a leitura de `user_settings` dentro do mesmo ciclo de renderização RSC
 * (compartilhado entre `(app)/layout.tsx` e páginas filhas).
 */
export const getCachedUserSettings = cache(
  async (userId: string): Promise<UserSettingsSnapshotRow | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("user_settings")
      .select(
        "theme, hide_balances, allocation_preset, allocation_targets, strategy_mode, patrimony_goal_brl, monthly_contribution_brl, cash_carryover_brl, checklist_state",
      )
      .eq("user_id", userId)
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }

    return data[0] as UserSettingsSnapshotRow;
  },
);

export interface UserAllocationSettings {
  preset: AllocationPresetId | null;
  targets: AllocationTargetsMap | null;
  strategyMode: StrategyMode;
  patrimonyGoalBrl: number | null;
  monthlyContributionBrl: number | null;
  cashCarryoverBrl: number;
  checklistState: NormalizedChecklistState;
}

function buildUserAllocationSettingsFromRow(
  row: UserSettingsSnapshotRow | null,
  todayIso: string,
): UserAllocationSettings {
  if (!row) {
    return {
      preset: null,
      targets: null,
      strategyMode: "classes",
      patrimonyGoalBrl: null,
      monthlyContributionBrl: null,
      cashCarryoverBrl: 0,
      checklistState: normalizeChecklistState(null, todayIso),
    };
  }

  const strategyMode: StrategyMode =
    row.strategy_mode === "assets" ? "assets" : "classes";

  const rawGoal = safeFinite(row.patrimony_goal_brl, 0);
  const patrimonyGoalBrl = rawGoal > 0 ? rawGoal : null;

  const rawContribution = safeFinite(row.monthly_contribution_brl, 0);
  const monthlyContributionBrl = rawContribution > 0 ? rawContribution : null;

  const rawCarryover = safeFinite(row.cash_carryover_brl, 0);
  const cashCarryoverBrl = rawCarryover >= 0 ? rawCarryover : 0;

  const checklistState = normalizeChecklistState(row.checklist_state, todayIso);

  const targets = parseStoredAllocationTargets(row.allocation_targets);

  let preset: AllocationPresetId | null = null;
  if (targets) {
    const rawPreset = row.allocation_preset;
    preset =
      rawPreset === "all_weather" ||
      rawPreset === "renda_br" ||
      rawPreset === "crescimento_global" ||
      rawPreset === "custom"
        ? rawPreset
        : resolveMatchingPresetId(targets);
  }

  return {
    preset,
    targets,
    strategyMode,
    patrimonyGoalBrl,
    monthlyContributionBrl,
    cashCarryoverBrl,
    checklistState,
  };
}

export async function getUserAllocationSettings(
  userId: string,
): Promise<UserAllocationSettings> {
  const todayIso = getTodayIsoSaoPaulo();
  const row = await getCachedUserSettings(userId);
  return buildUserAllocationSettingsFromRow(row, todayIso);
}

export interface PlanQuoteEntry {
  priceBrl: number;
  updatedAt: string | null;
}

export interface AssetPlanServerData {
  items: PortfolioPlanItem[];
  quotesByTicker: Record<string, PlanQuoteEntry>;
  hasPlanItems: boolean;
  missingQuoteCount: number;
  lastPlanQuoteUpdateAt: string | null;
}

function normalizePlanItems(rawItems: readonly PortfolioPlanItem[]): PortfolioPlanItem[] {
  return rawItems.map((item) => ({
    ...item,
    ticker: item.ticker.trim().toUpperCase(),
    target_weight: safeFinite(item.target_weight, 0),
    unlock_patrimony_brl: Math.max(0, safeFinite(item.unlock_patrimony_brl, 0)),
    phase_number: Math.max(1, Math.round(safeFinite(item.phase_number, 1))),
    vp_per_share:
      item.vp_per_share !== null && item.vp_per_share !== undefined
        ? safeFinite(item.vp_per_share, 0) || null
        : null,
    max_pvp:
      item.max_pvp !== null && item.max_pvp !== undefined
        ? safeFinite(item.max_pvp, 0) || null
        : null,
  }));
}

function resolvePlanSymbols(items: readonly PortfolioPlanItem[]): {
  symbolByTicker: Map<string, { quoteSymbol: string; currency: "BRL" | "USD" }>;
  symbols: Set<string>;
  needsFx: boolean;
} {
  const symbolByTicker = new Map<string, { quoteSymbol: string; currency: "BRL" | "USD" }>();
  const symbols = new Set<string>();
  let needsFx = false;

  for (const item of items) {
    try {
      const normalized = normalizeAssetSymbol(item.ticker, item.asset_class);
      symbolByTicker.set(item.ticker, {
        quoteSymbol: normalized.quoteSymbol,
        currency: normalized.currency,
      });
      symbols.add(normalized.quoteSymbol);
      if (normalized.currency === "USD") {
        needsFx = true;
      }
    } catch {
      // Ignora ticker inválido sem interromper os demais itens do plano.
    }
  }

  return { symbolByTicker, symbols, needsFx };
}

function buildPortfolioPlanDataFromRows(
  items: PortfolioPlanItem[],
  symbolByTicker: ReadonlyMap<string, { quoteSymbol: string; currency: "BRL" | "USD" }>,
  quotesBySymbol: ReadonlyMap<
    string,
    Pick<QuoteCacheRow, "symbol" | "currency" | "price" | "updated_at">
  >,
  usdBrlRate?: number | null,
): AssetPlanServerData {
  if (items.length === 0) {
    return {
      items: [],
      quotesByTicker: {},
      hasPlanItems: false,
      missingQuoteCount: 0,
      lastPlanQuoteUpdateAt: null,
    };
  }

  const cachedFx = quotesBySymbol.get(FX_USDBRL_SYMBOL);
  const effectiveFxRate =
    usdBrlRate && Number.isFinite(usdBrlRate) && usdBrlRate > 0
      ? usdBrlRate
      : cachedFx && safeFinite(cachedFx.price, 0) > 0
        ? safeFinite(cachedFx.price, 0)
        : null;

  const quotesByTicker: Record<string, PlanQuoteEntry> = {};
  let missingQuoteCount = 0;
  let lastPlanQuoteUpdateAt: string | null = null;
  let lastPlanQuoteUpdateMs = -1;

  for (const item of items) {
    const info = symbolByTicker.get(item.ticker);
    if (!info) {
      missingQuoteCount += 1;
      continue;
    }

    const row = quotesBySymbol.get(info.quoteSymbol);
    const rawPrice = row ? safeFinite(row.price, 0) : 0;
    if (!row || rawPrice <= 0) {
      missingQuoteCount += 1;
      continue;
    }

    const priceBrl =
      row.currency === "USD" || info.currency === "USD"
        ? effectiveFxRate
          ? rawPrice * effectiveFxRate
          : 0
        : rawPrice;

    if (priceBrl <= 0) {
      missingQuoteCount += 1;
      continue;
    }

    quotesByTicker[item.ticker] = {
      priceBrl,
      updatedAt: row.updated_at ?? null,
    };

    if (row.updated_at) {
      const ms = Date.parse(row.updated_at);
      if (!Number.isNaN(ms) && ms > lastPlanQuoteUpdateMs) {
        lastPlanQuoteUpdateMs = ms;
        lastPlanQuoteUpdateAt = row.updated_at;
      }
    }
  }

  return {
    items,
    quotesByTicker,
    hasPlanItems: items.length > 0,
    missingQuoteCount,
    lastPlanQuoteUpdateAt,
  };
}

export async function getPortfolioPlanData(
  userId: string,
  usdBrlRate?: number | null,
): Promise<AssetPlanServerData> {
  const supabase = await createClient();
  const { data: rawItems, error } = await supabase
    .from("portfolio_plan_items")
    .select(
      "id, user_id, ticker, asset_class, macro_group, subsegment, target_weight, unlock_patrimony_brl, phase_number, vp_per_share, max_pvp, status, notes, created_at, updated_at",
    )
    .eq("user_id", userId)
    .order("phase_number", { ascending: true })
    .order("unlock_patrimony_brl", { ascending: true })
    .order("ticker", { ascending: true });

  if (error || !Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      items: [],
      quotesByTicker: {},
      hasPlanItems: false,
      missingQuoteCount: 0,
      lastPlanQuoteUpdateAt: null,
    };
  }

  const items = normalizePlanItems(rawItems as PortfolioPlanItem[]);
  const { symbolByTicker, symbols, needsFx } = resolvePlanSymbols(items);

  if (needsFx && (!usdBrlRate || usdBrlRate <= 0)) {
    symbols.add(FX_USDBRL_SYMBOL);
  }

  const symbolList = Array.from(symbols);
  const { data: quoteRows } =
    symbolList.length > 0
      ? await supabase
          .from("quotes_cache")
          .select("symbol, currency, price, updated_at")
          .in("symbol", symbolList)
      : { data: [] as Pick<QuoteCacheRow, "symbol" | "currency" | "price" | "updated_at">[] };

  const quotesBySymbol = new Map<
    string,
    Pick<QuoteCacheRow, "symbol" | "currency" | "price" | "updated_at">
  >();
  for (const row of quoteRows ?? []) {
    quotesBySymbol.set(row.symbol.trim().toUpperCase(), row);
  }

  return buildPortfolioPlanDataFromRows(items, symbolByTicker, quotesBySymbol, usdBrlRate);
}

export interface HomeOverviewData {
  snapshot: PortfolioSnapshot;
  monthDividendsBrl: number;
  pendingDividendsCount: number;
  missingDividendsFxRate: boolean;
  allocationSettings: UserAllocationSettings;
  assetPlanData: AssetPlanServerData;
}

/**
 * Carregamento consolidado da Home (`/`): executa todas as leituras em no máximo
 * 2 ondas paralelas (`Promise.all`), sem duplicar `variable_assets`, `user_settings`,
 * `quotes_cache` nem varrer o histórico completo de `dividends`.
 * Nenhuma chamada HTTP externa bloqueia o SSR.
 */
export async function getHomeOverviewData(userId: string): Promise<HomeOverviewData> {
  const supabase = await createClient();
  const todayIso = getTodayIsoSaoPaulo();
  const [yearStr, monthStr] = todayIso.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const monthStart = `${yearStr}-${monthStr}-01`;
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonthNum = month === 12 ? 1 : month + 1;
  const nextMonthStart = `${nextMonthYear}-${String(nextMonthNum).padStart(2, "0")}-01`;

  // Onda 1: todas as queries independentes em paralelo.
  const [
    variableRes,
    fixedRes,
    settingsRow,
    planRes,
    monthDividendsRes,
    pendingDividendsRes,
  ] = await Promise.all([
    supabase
      .from("variable_assets")
      .select(
        "id, ticker, quote_symbol, name, asset_class, currency, quantity, average_price",
      )
      .eq("user_id", userId)
      .gt("quantity", 0)
      .order("ticker", { ascending: true }),
    supabase
      .from("fixed_income_assets")
      .select(
        "id, name, issuer, indexer, rate, invested_amount, applied_at, maturity_at, is_tax_exempt, is_emergency_fund, status, redeemed_amount, redeemed_at, notes",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("applied_at", { ascending: false }),
    getCachedUserSettings(userId),
    supabase
      .from("portfolio_plan_items")
      .select(
        "id, user_id, ticker, asset_class, macro_group, subsegment, target_weight, unlock_patrimony_brl, phase_number, vp_per_share, max_pvp, status, notes, created_at, updated_at",
      )
      .eq("user_id", userId)
      .order("phase_number", { ascending: true })
      .order("unlock_patrimony_brl", { ascending: true })
      .order("ticker", { ascending: true }),
    supabase
      .from("dividends")
      .select("total_net_amount, currency")
      .eq("user_id", userId)
      .eq("status", "confirmed")
      .gte("payment_date", monthStart)
      .lt("payment_date", nextMonthStart),
    supabase
      .from("dividends")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "pending_confirmation"),
  ]);

  const variableAssets = (variableRes.data ?? []) as VariableAssetSnapshotRow[];
  const fixedAssets = (fixedRes.data ?? []) as FixedIncomeSnapshotRow[];
  const planItems =
    !planRes.error && Array.isArray(planRes.data)
      ? normalizePlanItems(planRes.data as PortfolioPlanItem[])
      : [];
  const monthDividendRows = (monthDividendsRes.data ?? []) as {
    total_net_amount: number | null;
    currency: string | null;
  }[];
  const pendingDividendsCount = pendingDividendsRes.count ?? 0;

  const quoteSymbolsSet = new Set<string>();
  let hasUsdVariableAsset = false;

  for (const asset of variableAssets) {
    if (asset.quote_symbol) {
      quoteSymbolsSet.add(asset.quote_symbol.trim().toUpperCase());
    }
    if (asset.currency === "USD") {
      hasUsdVariableAsset = true;
    }
  }

  const {
    symbolByTicker: planSymbolByTicker,
    symbols: planSymbols,
    needsFx: planNeedsFx,
  } = resolvePlanSymbols(planItems);
  for (const sym of planSymbols) {
    quoteSymbolsSet.add(sym);
  }

  const hasUsdMonthDividend = monthDividendRows.some((row) => row.currency === "USD");
  if (hasUsdVariableAsset || planNeedsFx || hasUsdMonthDividend) {
    quoteSymbolsSet.add(FX_USDBRL_SYMBOL);
  }

  const quoteSymbols = Array.from(quoteSymbolsSet);
  const requiredMacroSeries =
    fixedAssets.length > 0 ? resolveRequiredMacroSeries(fixedAssets) : [];

  // Onda 2: uma única consulta consolidada em `quotes_cache` + taxas macro em paralelo.
  const [quotesRes, macroRates] = await Promise.all([
    quoteSymbols.length > 0
      ? supabase
          .from("quotes_cache")
          .select(
            "symbol, provider, currency, price, previous_close, change_amount, change_percent, market_state, updated_at",
          )
          .in("symbol", quoteSymbols)
      : Promise.resolve({ data: [] as QuoteCacheRow[] }),
    fixedAssets.length > 0 && requiredMacroSeries.length > 0
      ? fetchMacroRatesSince(
          supabase,
          resolveMacroStartDate(fixedAssets),
          requiredMacroSeries,
        )
      : Promise.resolve([] as MacroRatesCache[]),
  ]);

  const quotesBySymbol = new Map<string, QuoteCacheRow>();
  for (const row of (quotesRes.data ?? []) as QuoteCacheRow[]) {
    quotesBySymbol.set(row.symbol.trim().toUpperCase(), row);
  }

  const snapshot = buildPortfolioSnapshotFromRows(
    variableAssets,
    fixedAssets,
    quotesBySymbol,
    macroRates,
    hasUsdVariableAsset,
  );

  const fxQuote = quotesBySymbol.get(FX_USDBRL_SYMBOL) ?? null;
  const rawFxPrice = fxQuote ? safeFinite(fxQuote.price, 0) : 0;
  const effectiveFxRate = rawFxPrice > 0 ? rawFxPrice : null;

  let monthDividendsTotal = 0;
  for (const row of monthDividendRows) {
    const amount = safeFinite(row.total_net_amount, 0);
    if (amount <= 0) continue;
    if (row.currency === "USD") {
      monthDividendsTotal += effectiveFxRate ? amount * effectiveFxRate : 0;
    } else {
      monthDividendsTotal += amount;
    }
  }

  const monthDividendsBrl = Math.round(monthDividendsTotal * 100) / 100;
  const missingDividendsFxRate = hasUsdMonthDividend && effectiveFxRate === null;

  const allocationSettings = buildUserAllocationSettingsFromRow(settingsRow, todayIso);
  const assetPlanData = buildPortfolioPlanDataFromRows(
    planItems,
    planSymbolByTicker,
    quotesBySymbol,
    effectiveFxRate,
  );

  return {
    snapshot,
    monthDividendsBrl,
    pendingDividendsCount,
    missingDividendsFxRate,
    allocationSettings,
    assetPlanData,
  };
}

export async function getCurrentMonthConfirmedDividendsBrl(
  userId: string,
  usdBrlRate?: number | null,
): Promise<number> {
  const supabase = await createClient();
  const todayIso = getTodayIsoSaoPaulo();
  const [yearStr, monthStr] = todayIso.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const monthStart = `${yearStr}-${monthStr}-01`;
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonthNum = month === 12 ? 1 : month + 1;
  const nextMonthStart = `${nextMonthYear}-${String(nextMonthNum).padStart(2, "0")}-01`;

  const { data, error } = await supabase
    .from("dividends")
    .select("total_net_amount, currency")
    .eq("user_id", userId)
    .eq("status", "confirmed")
    .gte("payment_date", monthStart)
    .lt("payment_date", nextMonthStart);

  if (error || !Array.isArray(data) || data.length === 0) {
    return 0;
  }

  const needsFx = data.some((d) => d.currency === "USD");
  let effectiveFx =
    usdBrlRate && Number.isFinite(usdBrlRate) && usdBrlRate > 0 ? usdBrlRate : null;

  if (needsFx && !effectiveFx) {
    const { data: fxRow } = await supabase
      .from("quotes_cache")
      .select("price")
      .eq("symbol", FX_USDBRL_SYMBOL)
      .maybeSingle();
    const parsed = fxRow ? safeFinite(fxRow.price, 0) : 0;
    if (parsed > 0) effectiveFx = parsed;
  }

  let total = 0;
  for (const row of data) {
    const amount = safeFinite(row.total_net_amount, 0);
    if (amount <= 0) continue;
    if (row.currency === "USD") {
      total += effectiveFx ? amount * effectiveFx : 0;
    } else {
      total += amount;
    }
  }

  return Math.round(total * 100) / 100;
}

export async function getCurrentMonthBrazilStockSalesBrl(
  userId: string,
): Promise<number> {
  const supabase = await createClient();
  const todayIso = getTodayIsoSaoPaulo();
  const currentMonth = todayIso.slice(0, 7);

  const { data: stockAssets, error: assetErr } = await supabase
    .from("variable_assets")
    .select("id")
    .eq("user_id", userId)
    .eq("asset_class", "acao_br");

  if (assetErr || !Array.isArray(stockAssets) || stockAssets.length === 0) {
    return 0;
  }

  const assetIds = stockAssets.map((a) => a.id);
  const { data: sellRows, error: txErr } = await supabase
    .from("transactions")
    .select("type, quantity, unit_price, executed_at")
    .eq("user_id", userId)
    .eq("type", "sell")
    .in("asset_id", assetIds)
    .gte("executed_at", `${currentMonth}-01T00:00:00.000Z`);

  if (txErr || !Array.isArray(sellRows) || sellRows.length === 0) {
    return 0;
  }

  return calculateMonthBrazilStockSalesBrl(
    sellRows.map((row) => ({
      asset_class: "acao_br" as const,
      type: row.type,
      quantity: safeFinite(row.quantity, 0),
      unit_price: safeFinite(row.unit_price, 0),
      executed_at: row.executed_at,
    })),
    currentMonth,
  );
}
