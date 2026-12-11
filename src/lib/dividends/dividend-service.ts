import "server-only";

import { refreshQuotes } from "@/lib/market/quote-service";
import { FX_USDBRL_SYMBOL } from "@/lib/market/symbols";
import { getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type { Dividend, QuoteCacheRow, VariableAsset } from "@/types/database";

import { parseDividendNotes, round2 } from "./dividend-meta";
import type {
  DividendAssetOption,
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

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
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

  const [dividendsRes, assetsRes, fxRes] = await Promise.all([
    supabase
      .from("dividends")
      .select("*")
      .eq("user_id", userId)
      .order("paid_at", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("variable_assets")
      .select("id, ticker, name, asset_class, currency, quantity")
      .eq("user_id", userId)
      .order("ticker", { ascending: true }),
    supabase
      .from("quotes_cache")
      .select("*")
      .eq("symbol", FX_USDBRL_SYMBOL)
      .maybeSingle(),
  ]);

  const rawDividends = (dividendsRes.data ?? []) as Dividend[];
  const assets = (assetsRes.data ?? []) as Pick<
    VariableAsset,
    "id" | "ticker" | "name" | "asset_class" | "currency" | "quantity"
  >[];

  const assetsById = new Map<string, (typeof assets)[number]>();
  for (const asset of assets) {
    assetsById.set(asset.id, asset);
  }

  // Verifica se há proventos ativos (não descartados) em USD para decidir busca de FX.
  let hasActiveUsdDividend = false;
  const parsedRows = rawDividends.map((row) => {
    const asset = assetsById.get(row.asset_id);
    const fallbackCurrency = asset?.currency ?? "BRL";
    const meta = parseDividendNotes(
      row.notes,
      row.type,
      fallbackCurrency,
      asset?.asset_class,
    );
    if (meta.status !== "dismissed" && meta.currency === "USD") {
      hasActiveUsdDividend = true;
    }
    return { row, asset, meta };
  });

  let fxRow = (fxRes.data as QuoteCacheRow | null) ?? null;
  if (
    hasActiveUsdDividend &&
    (!fxRow || !Number.isFinite(Number(fxRow.price)) || Number(fxRow.price) <= 0)
  ) {
    try {
      const refreshed = await refreshQuotes({
        symbols: [FX_USDBRL_SYMBOL],
        force: false,
      });
      const nextFx = refreshed.quotes[FX_USDBRL_SYMBOL];
      if (nextFx && Number.isFinite(Number(nextFx.price)) && Number(nextFx.price) > 0) {
        fxRow = nextFx;
      }
    } catch {
      // Sem fallback rígido: marca missingFxRate se indisponível.
    }
  }

  const rawFxPrice = fxRow ? safeFinite(fxRow.price, 0) : 0;
  const usdBrlRate = rawFxPrice > 0 ? rawFxPrice : null;
  const missingFxRate = hasActiveUsdDividend && usdBrlRate === null;

  const pendingQueue: DividendItem[] = [];
  const confirmedList: DividendItem[] = [];

  for (const { row, asset, meta } of parsedRows) {
    if (meta.status === "dismissed") continue;

    const totalNetAmount = Math.max(0, safeFinite(row.amount, 0));
    const fxMultiplier = meta.currency === "USD" ? (usdBrlRate ?? 0) : 1;
    const totalNetAmountBrl = round2(totalNetAmount * fxMultiplier);

    const quantityAtEx =
      row.quantity !== null && row.quantity !== undefined
        ? safeFinite(row.quantity, 0)
        : null;

    const paymentDate =
      typeof row.paid_at === "string" && row.paid_at.trim()
        ? row.paid_at.slice(0, 10)
        : row.created_at.slice(0, 10);

    const exDate =
      typeof row.ex_date === "string" && row.ex_date.trim()
        ? row.ex_date.slice(0, 10)
        : null;

    const item: DividendItem = {
      id: row.id,
      assetId: row.asset_id,
      ticker: asset?.ticker ?? "ATIVO",
      assetName: asset?.name ?? null,
      assetClass: asset?.asset_class ?? "acao_br",
      dividendType: meta.displayType,
      status: meta.status,
      source: meta.source,
      exDate,
      paymentDate,
      quantityAtEx: quantityAtEx && quantityAtEx > 0 ? quantityAtEx : null,
      amountPerUnit: meta.amountPerUnit,
      totalNetAmount,
      totalNetAmountBrl,
      currency: meta.currency,
      notes: meta.userNotes,
      createdAt: row.created_at,
    };

    if (meta.status === "pending_confirmation") {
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
    monthlySeries,
    usdBrlRate,
    missingFxRate,
    assetOptions,
  };
}
