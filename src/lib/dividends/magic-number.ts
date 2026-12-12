import type { AssetClass, Currency } from "@/types/database";

import type { DividendStatus } from "./types";

const FRACTIONAL_CLASSES = new Set<AssetClass>(["stock_us", "etf_us"]);

export interface MagicNumberAssetInput {
  id?: string | null;
  ticker: string;
  name?: string | null;
  asset_class?: AssetClass;
  assetClass?: AssetClass;
  currency?: Currency;
  quantity: number;
  currentPriceBrl: number;
}

export interface MagicNumberDividendInput {
  asset_id?: string | null;
  assetId?: string | null;
  ticker: string;
  status?: DividendStatus | string;
  amount_per_unit?: number | null;
  amountPerUnit?: number | null;
  payment_date?: string | null;
  paymentDate?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  currency?: Currency | null;
}

export interface MagicNumberRow {
  ticker: string;
  name: string | null;
  assetClass: AssetClass;
  currentPriceBrl: number;
  lastDividendPerUnitBrl: number;
  lastPaymentDate: string;
  magicNumber: number;
  currentQty: number;
  missingQty: number;
  progressPct: number;
  estimatedCostBrl: number;
  selfBuyingUnits: number;
  achieved: boolean;
}

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function roundDecimals(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const sign = value < 0 ? -1 : 1;
  const rounded =
    (sign * Math.round((Math.abs(value) + Number.EPSILON) * factor)) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value: number): number {
  return roundDecimals(value, 2);
}

function normalizeTicker(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().toUpperCase();
  return trimmed.endsWith(".SA") ? trimmed.slice(0, -3) : trimmed;
}

function normalizeDateIso(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

/**
 * Motor puro do Número Mágico (efeito Bola de Neve).
 * 100% blindado contra `NaN`, `Infinity` e divisão por zero.
 */
export function calculateMagicNumbers(
  activeVariableAssets: readonly MagicNumberAssetInput[],
  confirmedDividends: readonly MagicNumberDividendInput[],
  fxUsdBrl: number | null | undefined,
): MagicNumberRow[] {
  if (
    !Array.isArray(activeVariableAssets) ||
    activeVariableAssets.length === 0 ||
    !Array.isArray(confirmedDividends) ||
    confirmedDividends.length === 0
  ) {
    return [];
  }

  const safeFx = safeFinite(fxUsdBrl, 0);

  interface LatestDividendMatch {
    unitBrl: number;
    paymentDate: string;
    createdAt: string;
  }

  const latestByAssetId = new Map<string, LatestDividendMatch>();
  const latestByTicker = new Map<string, LatestDividendMatch>();

  const shouldReplace = (
    current: LatestDividendMatch | undefined,
    candidateDate: string,
    candidateCreatedAt: string,
  ): boolean => {
    if (!current) return true;
    const dateCmp = candidateDate.localeCompare(current.paymentDate);
    if (dateCmp !== 0) return dateCmp > 0;
    return candidateCreatedAt.localeCompare(current.createdAt) > 0;
  };

  for (const div of confirmedDividends) {
    if (!div) continue;
    if (div.status !== undefined && div.status !== "confirmed") {
      continue;
    }

    const rawUnit = safeFinite(div.amount_per_unit ?? div.amountPerUnit, 0);
    if (rawUnit <= 0) continue;

    const currency: Currency = div.currency === "USD" ? "USD" : "BRL";
    if (currency === "USD" && safeFx <= 0) {
      continue;
    }

    const unitBrl = roundDecimals(
      currency === "USD" ? rawUnit * safeFx : rawUnit,
      6,
    );
    if (!Number.isFinite(unitBrl) || unitBrl <= 0) {
      continue;
    }

    const paymentDate =
      normalizeDateIso(div.payment_date ?? div.paymentDate) ||
      normalizeDateIso(div.created_at ?? div.createdAt);
    const createdAt =
      typeof (div.created_at ?? div.createdAt) === "string"
        ? String(div.created_at ?? div.createdAt)
        : paymentDate;

    const assetId = (div.asset_id ?? div.assetId ?? "")?.trim();
    if (assetId) {
      const existingById = latestByAssetId.get(assetId);
      if (shouldReplace(existingById, paymentDate, createdAt)) {
        latestByAssetId.set(assetId, { unitBrl, paymentDate, createdAt });
      }
    }

    const tickerKey = normalizeTicker(div.ticker);
    if (tickerKey) {
      const existingByTicker = latestByTicker.get(tickerKey);
      if (shouldReplace(existingByTicker, paymentDate, createdAt)) {
        latestByTicker.set(tickerKey, { unitBrl, paymentDate, createdAt });
      }
    }
  }

  const results: MagicNumberRow[] = [];

  for (const asset of activeVariableAssets) {
    if (!asset) continue;
    const assetClass = asset.asset_class ?? asset.assetClass;
    if (!assetClass || assetClass === "cripto") continue;

    const currentQty = safeFinite(asset.quantity, 0);
    const currentPriceBrl = safeFinite(asset.currentPriceBrl, 0);
    if (currentQty <= 0 || currentPriceBrl <= 0) continue;

    const ticker = normalizeTicker(asset.ticker);
    if (!ticker) continue;

    const assetId = asset.id?.trim() ?? "";
    const latest =
      (assetId ? latestByAssetId.get(assetId) : undefined) ??
      latestByTicker.get(ticker);

    if (!latest || latest.unitBrl <= 0) continue;

    const lastDividendPerUnitBrl = latest.unitBrl;
    const rawRatio = roundDecimals(currentPriceBrl / lastDividendPerUnitBrl, 8);
    if (!Number.isFinite(rawRatio) || rawRatio <= 0) continue;

    const magicNumber = Math.max(1, Math.ceil(rawRatio));
    const rawDiff = roundDecimals(magicNumber - currentQty, 8);
    const missingQty = FRACTIONAL_CLASSES.has(assetClass)
      ? Math.max(0, round2(rawDiff))
      : Math.max(0, Math.ceil(rawDiff));

    const progressPct = round2((currentQty / magicNumber) * 100);
    const estimatedCostBrl = round2(missingQty * currentPriceBrl);
    const selfBuyingUnits = round2(
      (currentQty * lastDividendPerUnitBrl) / currentPriceBrl,
    );
    const achieved = currentQty >= magicNumber;

    results.push({
      ticker,
      name: asset.name ?? null,
      assetClass,
      currentPriceBrl: round2(currentPriceBrl),
      lastDividendPerUnitBrl,
      lastPaymentDate: latest.paymentDate,
      magicNumber,
      currentQty,
      missingQty,
      progressPct,
      estimatedCostBrl,
      selfBuyingUnits,
      achieved,
    });
  }

  results.sort((a, b) => {
    if (a.achieved !== b.achieved) {
      return a.achieved ? 1 : -1;
    }

    if (!a.achieved && !b.achieved) {
      if (b.progressPct !== a.progressPct) {
        return b.progressPct - a.progressPct;
      }
      if (a.estimatedCostBrl !== b.estimatedCostBrl) {
        return a.estimatedCostBrl - b.estimatedCostBrl;
      }
      return a.ticker.localeCompare(b.ticker);
    }

    if (b.selfBuyingUnits !== a.selfBuyingUnits) {
      return b.selfBuyingUnits - a.selfBuyingUnits;
    }
    if (b.progressPct !== a.progressPct) {
      return b.progressPct - a.progressPct;
    }
    return a.ticker.localeCompare(b.ticker);
  });

  return results;
}
