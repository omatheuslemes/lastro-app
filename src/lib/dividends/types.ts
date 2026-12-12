import type { AssetClass, Currency } from "@/types/database";

import type { MagicNumberRow } from "./magic-number";

export type DividendStatus = "pending_confirmation" | "confirmed" | "dismissed";

export type DividendSource = "auto" | "manual";

export type DividendDisplayType =
  | "dividendo"
  | "rendimento_fii"
  | "jcp"
  | "bonificacao"
  | "outro";

export const DIVIDEND_DISPLAY_TYPES: readonly DividendDisplayType[] = [
  "dividendo",
  "rendimento_fii",
  "jcp",
  "bonificacao",
  "outro",
] as const;

export const DIVIDEND_TYPE_LABELS: Record<DividendDisplayType, string> = {
  dividendo: "Dividendo",
  rendimento_fii: "Rendimento FII",
  jcp: "JCP",
  bonificacao: "Bonificação",
  outro: "Outro",
};

export const DIVIDEND_TYPE_SHORT_LABELS: Record<DividendDisplayType, string> = {
  dividendo: "Dividendo",
  rendimento_fii: "FII",
  jcp: "JCP",
  bonificacao: "Bonif.",
  outro: "Outro",
};

export interface DividendItem {
  id: string;
  assetId: string;
  ticker: string;
  assetName: string | null;
  assetClass: AssetClass;
  dividendType: DividendDisplayType;
  status: DividendStatus;
  source: DividendSource;
  exDate: string | null;
  paymentDate: string;
  quantityAtEx: number | null;
  amountPerUnit: number | null;
  totalNetAmount: number;
  totalNetAmountBrl: number;
  currency: Currency;
  notes: string | null;
  createdAt: string;
}

export interface MonthlyDividendPoint {
  monthKey: string;
  label: string;
  fullLabel: string;
  totalBrl: number;
  count: number;
}

export interface DividendAssetOption {
  id: string;
  ticker: string;
  name: string | null;
  assetClass: AssetClass;
  currency: Currency;
  quantity: number;
}

export type DividendRankingPeriod = "12m" | "year" | "all";

export interface DividendAssetRankingRow {
  ticker: string;
  assetClass: AssetClass;
  paymentsCount: number;
  totalBrl: number;
  sharePercent: number;
  investedBrl: number | null;
  yoc12m: number | null;
}

export type DividendAssetRankingByPeriod = Record<
  DividendRankingPeriod,
  DividendAssetRankingRow[]
>;

export interface DividendsOverview {
  pendingQueue: DividendItem[];
  confirmedList: DividendItem[];
  monthTotalBrl: number;
  yearTotalBrl: number;
  last12MonthsTotalBrl: number;
  monthlyAverage12mBrl: number;
  monthlyIncomeGoal: number | null;
  eligibleInvestedBrl: number;
  portfolioYoC12m: number | null;
  assetRanking: DividendAssetRankingByPeriod;
  magicNumbers: MagicNumberRow[];
  monthlySeries: MonthlyDividendPoint[];
  usdBrlRate: number | null;
  missingFxRate: boolean;
  missingAssetQuotes: boolean;
  assetOptions: DividendAssetOption[];
}

export interface DividendSyncSummary {
  checkedAssets: number;
  newPendingCount: number;
  skippedCount: number;
  failedSymbols: string[];
}
