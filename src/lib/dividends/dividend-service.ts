import "server-only";

import { FX_USDBRL_SYMBOL } from "@/lib/market/symbols";
import { getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type { Dividend, QuoteCacheRow, VariableAsset } from "@/types/database";

import { round2, stripDividendMetaEnvelope } from "./dividend-meta";
import { computeDividendsAnalytics } from "./dividend-ranking";
import { calculateMagicNumbers } from "./magic-number";
import type {
  DividendAssetOption,
  DividendDisplayType,
  DividendItem,
  DividendsOverview,
  MonthlyDividendPoint,
} from "./types";

const MONTH_ABBR_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

const VALID_DISPLAY_TYPES = new Set<DividendDisplayType>([
  "dividendo",
  "rendimento_fii",
  "jcp",
  "bonificacao",
  "outro",
]);

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeDisplayType(raw: unknown): DividendDisplayType {
  if (typeof raw === "string" && VALID_DISPLAY_TYPES.has(raw as DividendDisplayType)) {
    return raw as DividendDisplayType;
  }
  return "dividendo";
}

function buildLast12MonthBuckets(todayIso: string): MonthlyDividendPoint[] {
  const [yearStr, monthStr] = todayIso.split("-");
  const baseYear = Number(yearStr);
  const baseMonth = Number(monthStr); // 1..12

  const buckets: MonthlyDividendPoint[] = [];
  for (let offset = 11; offset >= 0; offset--) {
    const totalMonths = baseYear * 12 + (baseMonth - 1) - offset;
    const year = Math.floor(totalMonths / 12);
    const monthIndex = ((totalMonths % 12) + 12) % 12; // 0..11
    const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    const label = MONTH_ABBR_PT[monthIndex];
    const shortYear = String(year).slice(-2);

    buckets.push({
      monthKey,
      label,
      fullLabel: `${label}/${shortYear}`,
      totalBrl: 0,
      count: 0,
    });
  }

  return buckets;
}

export async function getDividendsOverview(
  userId: string,
): Promise<DividendsOverview> {
  const supabase = await createClient();

  const [dividendsRes, assetsRes, settingsRes] = await Promise.all([
    supabase
      .from("dividends")
      .select(
        "id, asset_id, ticker, dividend_type, status, ex_date, payment_date, quantity_at_ex, amount_per_unit, total_net_amount, currency, source, notes, created_at",
      )
      .eq("user_id", userId)
      .neq("status", "dismissed")
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("variable_assets")
      .select(
        "id, ticker, quote_symbol, name, asset_class, currency, quantity, average_price, total_invested",
      )
      .eq("user_id", userId)
      .order("ticker", { ascending: true }),
    supabase
      .from("user_settings")
      .select("monthly_income_goal")
      .eq("user_id", userId)
      .limit(1),
  ]);

  const rawDividends = (dividendsRes.data ?? []) as Pick<
    Dividend,
    | "id"
    | "asset_id"
    | "ticker"
    | "dividend_type"
    | "status"
    | "ex_date"
    | "payment_date"
    | "quantity_at_ex"
    | "amount_per_unit"
    | "total_net_amount"
    | "currency"
    | "source"
    | "notes"
    | "created_at"
  >[];

  const assets = (assetsRes.data ?? []) as Pick<
    VariableAsset,
    | "id"
    | "ticker"
    | "quote_symbol"
    | "name"
    | "asset_class"
    | "currency"
    | "quantity"
    | "average_price"
    | "total_invested"
  >[];

  const rawGoal = settingsRes.data?.[0]?.monthly_income_goal;
  const parsedGoal =
    rawGoal !== null && rawGoal !== undefined ? safeFinite(rawGoal, 0) : 0;
  const monthlyIncomeGoal = parsedGoal > 0 ? round2(parsedGoal) : null;

  const eligibleActiveAssets = assets.filter(
    (a) => safeFinite(a.quantity, 0) > 0 && a.asset_class !== "cripto",
  );

  const quoteSymbolsSet = new Set<string>([FX_USDBRL_SYMBOL]);
  for (const asset of eligibleActiveAssets) {
    if (asset.quote_symbol?.trim()) {
      quoteSymbolsSet.add(asset.quote_symbol.trim().toUpperCase());
    }
  }

  const quotesRes = await supabase
    .from("quotes_cache")
    .select("symbol, price")
    .in("symbol", Array.from(quoteSymbolsSet));

  const quotesBySymbol = new Map<string, number>();
  for (const row of (quotesRes.data ?? []) as Pick<QuoteCacheRow, "symbol" | "price">[]) {
    const price = safeFinite(row.price, 0);
    if (row.symbol && price > 0) {
      quotesBySymbol.set(row.symbol.trim().toUpperCase(), price);
    }
  }

  const assetsById = new Map<string, (typeof assets)[number]>();
  const assetsByTicker = new Map<string, (typeof assets)[number]>();
  for (const asset of assets) {
    assetsById.set(asset.id, asset);
    assetsByTicker.set(asset.ticker.trim().toUpperCase(), asset);
  }

  const hasActiveUsdDividend = rawDividends.some(
    (row) => row.status !== "dismissed" && row.currency === "USD",
  );
  const hasActiveUsdEligibleAsset = assets.some(
    (asset) =>
      safeFinite(asset.quantity, 0) > 0 &&
      asset.asset_class !== "cripto" &&
      asset.currency === "USD",
  );

  // NUNCA chama API externa (refreshQuotes) no SSR: usa apenas o cache disponível.
  const rawFxPrice = quotesBySymbol.get(FX_USDBRL_SYMBOL) ?? 0;
  const usdBrlRate = rawFxPrice > 0 ? rawFxPrice : null;
  const missingFxRate =
    (hasActiveUsdDividend || hasActiveUsdEligibleAsset) && usdBrlRate === null;

  let missingAssetQuotes = false;
  for (const asset of eligibleActiveAssets) {
    const sym = asset.quote_symbol?.trim().toUpperCase() ?? "";
    if (!sym || !quotesBySymbol.has(sym)) {
      missingAssetQuotes = true;
      break;
    }
  }

  const pendingQueue: DividendItem[] = [];
  const confirmedList: DividendItem[] = [];

  for (const row of rawDividends) {
    if (row.status === "dismissed") continue;

    const asset =
      (row.asset_id ? assetsById.get(row.asset_id) : undefined) ??
      assetsByTicker.get((row.ticker ?? "").trim().toUpperCase());

    const currency = row.currency === "USD" ? "USD" : (asset?.currency ?? "BRL");
    const totalNetAmount = Math.max(0, safeFinite(row.total_net_amount, 0));
    const fxMultiplier = currency === "USD" ? (usdBrlRate ?? 0) : 1;
    const totalNetAmountBrl = round2(totalNetAmount * fxMultiplier);

    const quantityAtEx =
      row.quantity_at_ex !== null && row.quantity_at_ex !== undefined
        ? safeFinite(row.quantity_at_ex, 0)
        : null;

    const amountPerUnit =
      row.amount_per_unit !== null && row.amount_per_unit !== undefined
        ? safeFinite(row.amount_per_unit, 0)
        : null;

    const paymentDate =
      typeof row.payment_date === "string" && row.payment_date.trim()
        ? row.payment_date.slice(0, 10)
        : row.created_at.slice(0, 10);

    const exDate =
      typeof row.ex_date === "string" && row.ex_date.trim()
        ? row.ex_date.slice(0, 10)
        : null;

    const item: DividendItem = {
      id: row.id,
      assetId: row.asset_id ?? asset?.id ?? "",
      ticker: row.ticker?.trim() || asset?.ticker || "ATIVO",
      assetName: asset?.name ?? null,
      assetClass: asset?.asset_class ?? "acao_br",
      dividendType: normalizeDisplayType(row.dividend_type),
      status: row.status,
      source: row.source === "auto" ? "auto" : "manual",
      exDate,
      paymentDate,
      quantityAtEx: quantityAtEx && quantityAtEx > 0 ? quantityAtEx : null,
      amountPerUnit: amountPerUnit && amountPerUnit > 0 ? amountPerUnit : null,
      totalNetAmount,
      totalNetAmountBrl,
      currency,
      notes: stripDividendMetaEnvelope(row.notes),
      createdAt: row.created_at,
    };

    if (row.status === "pending_confirmation") {
      pendingQueue.push(item);
    } else {
      confirmedList.push(item);
    }
  }

  const sortDesc = (a: DividendItem, b: DividendItem) => {
    const dateCmp = b.paymentDate.localeCompare(a.paymentDate);
    return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
  };
  pendingQueue.sort(sortDesc);
  confirmedList.sort(sortDesc);

  const todayIso = getTodayIsoSaoPaulo();
  const currentMonthKey = todayIso.slice(0, 7);
  const currentYear = todayIso.slice(0, 4);

  const monthlySeries = buildLast12MonthBuckets(todayIso);
  const seriesByMonthKey = new Map<string, MonthlyDividendPoint>();
  for (const point of monthlySeries) {
    seriesByMonthKey.set(point.monthKey, point);
  }

  let monthTotalBrl = 0;
  let yearTotalBrl = 0;

  for (const item of confirmedList) {
    const monthKey = item.paymentDate.slice(0, 7);
    const yearKey = item.paymentDate.slice(0, 4);

    if (monthKey === currentMonthKey) {
      monthTotalBrl += item.totalNetAmountBrl;
    }
    if (yearKey === currentYear) {
      yearTotalBrl += item.totalNetAmountBrl;
    }

    const bucket = seriesByMonthKey.get(monthKey);
    if (bucket) {
      bucket.totalBrl = round2(bucket.totalBrl + item.totalNetAmountBrl);
      bucket.count += 1;
    }
  }

  let last12MonthsTotalBrl = 0;
  for (const point of monthlySeries) {
    last12MonthsTotalBrl += point.totalBrl;
  }

  monthTotalBrl = round2(monthTotalBrl);
  yearTotalBrl = round2(yearTotalBrl);
  last12MonthsTotalBrl = round2(last12MonthsTotalBrl);
  const monthlyAverage12mBrl = round2(last12MonthsTotalBrl / 12);

  const last12MonthKeys = new Set<string>(
    monthlySeries.map((point) => point.monthKey),
  );

  const analytics = computeDividendsAnalytics({
    confirmedList,
    custodyAssets: assets.map((a) => ({
      ticker: a.ticker,
      assetClass: a.asset_class,
      currency: a.currency,
      quantity: safeFinite(a.quantity, 0),
      averagePrice: safeFinite(a.average_price, 0),
      totalInvested: safeFinite(a.total_invested, Number.NaN),
    })),
    last12MonthKeys,
    currentYear,
    last12MonthsTotalBrl,
    usdBrlRate,
  });

  const magicNumbers = calculateMagicNumbers(
    eligibleActiveAssets.map((a) => {
      const sym = a.quote_symbol?.trim().toUpperCase() ?? "";
      const nativePrice = sym ? (quotesBySymbol.get(sym) ?? 0) : 0;
      const currentPriceBrl =
        a.currency === "USD"
          ? usdBrlRate && usdBrlRate > 0
            ? nativePrice * usdBrlRate
            : 0
          : nativePrice;

      return {
        id: a.id,
        ticker: a.ticker,
        name: a.name,
        asset_class: a.asset_class,
        currency: a.currency,
        quantity: safeFinite(a.quantity, 0),
        currentPriceBrl,
      };
    }),
    confirmedList,
    usdBrlRate,
  );

  // Opções para o modal rápido: prioriza ativos em custódia, com fallback para todos cadastrados.
  const activeOptions = assets.filter((a) => safeFinite(a.quantity, 0) > 0);
  const optionSource = activeOptions.length > 0 ? activeOptions : assets;
  const assetOptions: DividendAssetOption[] = optionSource.map((a) => ({
    id: a.id,
    ticker: a.ticker,
    name: a.name,
    assetClass: a.asset_class,
    currency: a.currency,
    quantity: Math.max(0, safeFinite(a.quantity, 0)),
  }));

  return {
    pendingQueue,
    confirmedList,
    monthTotalBrl,
    yearTotalBrl,
    last12MonthsTotalBrl,
    monthlyAverage12mBrl,
    monthlyIncomeGoal,
    eligibleInvestedBrl: analytics.eligibleInvestedBrl,
    portfolioYoC12m: analytics.portfolioYoC12m,
    assetRanking: analytics.assetRanking,
    magicNumbers,
    monthlySeries,
    usdBrlRate,
    missingFxRate,
    missingAssetQuotes,
    assetOptions,
  };
}
