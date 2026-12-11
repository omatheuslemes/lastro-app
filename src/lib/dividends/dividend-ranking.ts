import type { AssetClass, Currency } from "@/types/database";

import { round2 } from "./dividend-meta";
import type {
  DividendAssetRankingByPeriod,
  DividendAssetRankingRow,
  DividendItem,
  DividendRankingPeriod,
} from "./types";

export interface CustodyAssetForDividends {
  ticker: string;
  assetClass: AssetClass;
  currency: Currency;
  quantity: number;
  averagePrice: number;
  totalInvested?: number | null;
}

export interface DividendsAnalyticsResult {
  eligibleInvestedBrl: number;
  portfolioYoC12m: number | null;
  assetRanking: DividendAssetRankingByPeriod;
}

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Calcula de forma pura (sem I/O):
 * - Custo elegível em BRL das posições ativas de RV (`quantity > 0`, excluindo `cripto`);
 * - Yield on Cost (12m) consolidado da carteira;
 * - Ranking de pagadores por ativo para os períodos `12m`, `year` e `all`.
 */
export function computeDividendsAnalytics(params: {
  confirmedList: readonly Pick<
    DividendItem,
    "ticker" | "assetClass" | "paymentDate" | "totalNetAmountBrl"
  >[];
  custodyAssets: readonly CustodyAssetForDividends[];
  last12MonthKeys: ReadonlySet<string>;
  currentYear: string;
  last12MonthsTotalBrl: number;
  usdBrlRate: number | null;
}): DividendsAnalyticsResult {
  const {
    confirmedList,
    custodyAssets,
    last12MonthKeys,
    currentYear,
    last12MonthsTotalBrl,
    usdBrlRate,
  } = params;

  const activeCustodyByTicker = new Map<
    string,
    { investedBrl: number; assetClass: AssetClass }
  >();
  let eligibleInvestedSum = 0;

  for (const asset of custodyAssets) {
    const qty = safeFinite(asset.quantity, 0);
    if (qty <= 0) continue;

    const tickerKey = asset.ticker.trim().toUpperCase();
    if (!tickerKey) continue;

    const avgPrice = Math.max(0, safeFinite(asset.averagePrice, 0));
    const explicitInvested =
      asset.totalInvested !== null && asset.totalInvested !== undefined
        ? safeFinite(asset.totalInvested, Number.NaN)
        : Number.NaN;
    const investedNative =
      Number.isFinite(explicitInvested) && explicitInvested > 0
        ? explicitInvested
        : qty * avgPrice;

    const fxMultiplier = asset.currency === "USD" ? (usdBrlRate ?? 0) : 1;
    const investedBrl = Math.max(0, investedNative * fxMultiplier);

    if (asset.assetClass !== "cripto") {
      eligibleInvestedSum += investedBrl;
    }

    const existing = activeCustodyByTicker.get(tickerKey);
    if (existing) {
      existing.investedBrl += investedBrl;
    } else {
      activeCustodyByTicker.set(tickerKey, {
        investedBrl,
        assetClass: asset.assetClass,
      });
    }
  }

  const eligibleInvestedBrl = round2(eligibleInvestedSum);
  const safeLast12m = Math.max(0, safeFinite(last12MonthsTotalBrl, 0));
  const rawPortfolioYoC =
    eligibleInvestedBrl > 0 ? (safeLast12m / eligibleInvestedBrl) * 100 : null;
  const portfolioYoC12m =
    rawPortfolioYoC !== null && Number.isFinite(rawPortfolioYoC)
      ? round2(rawPortfolioYoC)
      : null;

  interface BucketAccumulator {
    ticker: string;
    assetClass: AssetClass;
    paymentsCount: number;
    totalBrl: number;
  }

  const accumulators: Record<
    DividendRankingPeriod,
    Map<string, BucketAccumulator>
  > = {
    "12m": new Map(),
    year: new Map(),
    all: new Map(),
  };

  const addToPeriod = (
    period: DividendRankingPeriod,
    tickerKey: string,
    displayTicker: string,
    assetClass: AssetClass,
    amountBrl: number,
  ) => {
    const map = accumulators[period];
    const current = map.get(tickerKey);
    if (current) {
      current.paymentsCount += 1;
      current.totalBrl = round2(current.totalBrl + amountBrl);
    } else {
      map.set(tickerKey, {
        ticker: displayTicker,
        assetClass,
        paymentsCount: 1,
        totalBrl: round2(amountBrl),
      });
    }
  };

  for (const item of confirmedList) {
    const displayTicker = item.ticker.trim().toUpperCase() || "ATIVO";
    const amountBrl = Math.max(0, safeFinite(item.totalNetAmountBrl, 0));
    const monthKey = item.paymentDate.slice(0, 7);
    const yearKey = item.paymentDate.slice(0, 4);
    const resolvedClass =
      activeCustodyByTicker.get(displayTicker)?.assetClass ?? item.assetClass;

    addToPeriod("all", displayTicker, displayTicker, resolvedClass, amountBrl);
    if (yearKey === currentYear) {
      addToPeriod(
        "year",
        displayTicker,
        displayTicker,
        resolvedClass,
        amountBrl,
      );
    }
    if (last12MonthKeys.has(monthKey)) {
      addToPeriod(
        "12m",
        displayTicker,
        displayTicker,
        resolvedClass,
        amountBrl,
      );
    }
  }

  const total12mByTicker = new Map<string, number>();
  for (const [tickerKey, entry] of accumulators["12m"].entries()) {
    total12mByTicker.set(tickerKey, entry.totalBrl);
  }

  const buildPeriodRows = (
    period: DividendRankingPeriod,
  ): DividendAssetRankingRow[] => {
    const entries = Array.from(accumulators[period].entries());
    const periodTotalBrl = entries.reduce(
      (sum, [, acc]) => sum + acc.totalBrl,
      0,
    );

    const rows: DividendAssetRankingRow[] = entries.map(([tickerKey, acc]) => {
      const custody = activeCustodyByTicker.get(tickerKey);
      const investedBrl =
        custody !== undefined ? round2(custody.investedBrl) : null;
      const total12mBrl = total12mByTicker.get(tickerKey) ?? 0;

      const rawYoc12m =
        investedBrl !== null && investedBrl > 0
          ? (total12mBrl / investedBrl) * 100
          : null;
      const yoc12m =
        rawYoc12m !== null && Number.isFinite(rawYoc12m)
          ? round2(rawYoc12m)
          : null;

      const rawShare =
        periodTotalBrl > 0 ? (acc.totalBrl / periodTotalBrl) * 100 : 0;
      const sharePercent = Number.isFinite(rawShare) ? round2(rawShare) : 0;

      return {
        ticker: acc.ticker,
        assetClass: acc.assetClass,
        paymentsCount: acc.paymentsCount,
        totalBrl: acc.totalBrl,
        sharePercent,
        investedBrl,
        yoc12m,
      };
    });

    rows.sort((a, b) => {
      if (b.totalBrl !== a.totalBrl) {
        return b.totalBrl - a.totalBrl;
      }
      if (b.paymentsCount !== a.paymentsCount) {
        return b.paymentsCount - a.paymentsCount;
      }
      return a.ticker.localeCompare(b.ticker);
    });

    return rows;
  };

  return {
    eligibleInvestedBrl,
    portfolioYoC12m,
    assetRanking: {
      "12m": buildPeriodRows("12m"),
      year: buildPeriodRows("year"),
      all: buildPeriodRows("all"),
    },
  };
}
