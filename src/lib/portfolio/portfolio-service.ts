import "server-only";

import { calculateFixedIncomePosition } from "@/lib/market/fixed-income-calc";
import { isMarketOpen, shouldRefreshQuote } from "@/lib/market/market-hours";
import { classifyQuoteSymbol, FX_USDBRL_SYMBOL } from "@/lib/market/symbols";
import {
  type AllocationTargetsMap,
  parseStoredAllocationTargets,
  resolveMatchingPresetId,
} from "@/lib/portfolio/allocation-targets";
import {
  ASSET_CLASS_META,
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
  FixedIncomeAsset,
  MacroRatesCache,
  QuoteCacheRow,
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

  const rows: MacroRatesCache[] = [];

  for (let page = 0; page < MACRO_MAX_PAGES; page++) {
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

  // Garante a meta Selic vigente antes de `minDate` apenas quando a série 432 é usada.
  if (seriesCodes.includes(432)) {
    const { data: priorTarget } = await supabase
      .from("macro_rates_cache")
      .select("series_code, ref_date, rate_value, updated_at")
      .eq("series_code", 432)
      .lte("ref_date", minDate)
      .order("ref_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (priorTarget) {
      rows.unshift(priorTarget as MacroRatesCache);
    }
  }

  return rows;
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

export interface UserAllocationSettings {
  preset: AllocationPresetId | null;
  targets: AllocationTargetsMap | null;
}

export async function getUserAllocationSettings(
  userId: string,
): Promise<UserAllocationSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_settings")
    .select("allocation_preset, allocation_targets")
    .eq("user_id", userId)
    .limit(1);

  if (error || !data || data.length === 0) {
    return { preset: null, targets: null };
  }

  const row = data[0];
  const targets = parseStoredAllocationTargets(
    row.allocation_targets as Record<string, number> | null | undefined,
  );
  if (!targets) {
    return { preset: null, targets: null };
  }

  const rawPreset = row.allocation_preset;
  const preset: AllocationPresetId =
    rawPreset === "all_weather" ||
    rawPreset === "renda_br" ||
    rawPreset === "crescimento_global" ||
    rawPreset === "custom"
      ? rawPreset
      : resolveMatchingPresetId(targets);

  return { preset, targets };
}
