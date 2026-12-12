import type { FixedIncomeMaturityStatus } from "@/lib/market/fixed-income-calc";
import type {
  AssetClass,
  Currency,
  FixedIncomeIndexer,
  FixedIncomeStatus,
  FixedIncomeType,
} from "@/types/database";

export type PortfolioClassKey = AssetClass | "renda_fixa";

export const VARIABLE_ASSET_CLASSES: readonly AssetClass[] = [
  "acao_br",
  "fii",
  "etf_br",
  "bdr",
  "stock_us",
  "etf_us",
  "cripto",
] as const;

export const PORTFOLIO_CLASS_ORDER: readonly PortfolioClassKey[] = [
  ...VARIABLE_ASSET_CLASSES,
  "renda_fixa",
] as const;

export interface AssetClassMeta {
  label: string;
  singularLabel: string;
  placeholder: string;
  defaultCurrency: Currency;
}

export const ASSET_CLASS_META: Record<PortfolioClassKey, AssetClassMeta> = {
  acao_br: {
    label: "Ações BR",
    singularLabel: "Ação BR",
    placeholder: "PETR4",
    defaultCurrency: "BRL",
  },
  fii: {
    label: "FIIs",
    singularLabel: "FII",
    placeholder: "MXRF11",
    defaultCurrency: "BRL",
  },
  etf_br: {
    label: "ETFs BR",
    singularLabel: "ETF BR",
    placeholder: "BOVA11",
    defaultCurrency: "BRL",
  },
  bdr: {
    label: "BDRs",
    singularLabel: "BDR",
    placeholder: "AAPL34",
    defaultCurrency: "BRL",
  },
  stock_us: {
    label: "Stocks EUA",
    singularLabel: "Stock EUA",
    placeholder: "AAPL",
    defaultCurrency: "USD",
  },
  etf_us: {
    label: "ETFs EUA",
    singularLabel: "ETF EUA",
    placeholder: "VOO",
    defaultCurrency: "USD",
  },
  cripto: {
    label: "Cripto",
    singularLabel: "Cripto",
    placeholder: "BTC",
    defaultCurrency: "USD",
  },
  renda_fixa: {
    label: "Renda Fixa",
    singularLabel: "Renda Fixa",
    placeholder: "CDB Liquidez Diária",
    defaultCurrency: "BRL",
  },
};

export interface FixedIncomeIndexerMeta {
  label: string;
  rateLabel: string;
  ratePlaceholder: string;
  defaultRate: string;
}

export const FIXED_INCOME_INDEXER_META: Record<FixedIncomeIndexer, FixedIncomeIndexerMeta> = {
  cdi: {
    label: "% do CDI",
    rateLabel: "Taxa (% do CDI)",
    ratePlaceholder: "100",
    defaultRate: "100",
  },
  ipca: {
    label: "IPCA + %",
    rateLabel: "Taxa prefixada além do IPCA (% a.a.)",
    ratePlaceholder: "6,20",
    defaultRate: "",
  },
  prefixado: {
    label: "Prefixado",
    rateLabel: "Taxa (% a.a.)",
    ratePlaceholder: "12,50",
    defaultRate: "",
  },
  selic: {
    label: "% da Selic",
    rateLabel: "Taxa (% da Selic)",
    ratePlaceholder: "100",
    defaultRate: "100",
  },
};

export const FIXED_INCOME_TYPE_LABELS: Record<FixedIncomeType, string> = {
  cdb: "CDB",
  lci: "LCI",
  lca: "LCA",
  tesouro_selic: "Tesouro Selic",
  tesouro_ipca: "Tesouro IPCA+",
  tesouro_prefixado: "Tesouro Prefixado",
  debenture: "Debênture",
  outro: "Outro",
};

/**
 * O banco não possui coluna `type` em `fixed_income_assets`: o tipo exibido é
 * inferido do nome do título (ex.: "CDB Banco X", "Tesouro Selic 2029").
 */
export function inferFixedIncomeType(
  name: string,
  indexer: FixedIncomeIndexer,
): FixedIncomeType {
  const upper = name.toUpperCase();
  if (upper.includes("TESOURO")) {
    if (upper.includes("SELIC") || indexer === "selic") return "tesouro_selic";
    if (upper.includes("IPCA") || indexer === "ipca") return "tesouro_ipca";
    return "tesouro_prefixado";
  }
  if (/\bLCI\b/.test(upper)) return "lci";
  if (/\bLCA\b/.test(upper)) return "lca";
  if (upper.includes("DEBÊNTURE") || upper.includes("DEBENTURE")) return "debenture";
  if (/\bCDB\b/.test(upper)) return "cdb";
  return indexer === "cdi" ? "cdb" : "outro";
}

/**
 * Identifica se o tipo selecionado ou o prefixo do nome indica título isento de IR
 * (`LCI`, `LCA`, `CRI` ou `CRA`).
 */
export function isAutoTaxExemptFixedIncome(
  name: string,
  type?: FixedIncomeType | "auto" | null,
): boolean {
  if (type === "lci" || type === "lca") {
    return true;
  }
  const trimmed = name.trim();
  if (!trimmed) return false;
  return /^(LCI|LCA|CRI|CRA)(\b|[\s\-_/0-9]|$)/i.test(trimmed);
}

export interface VariableAssetPosition {
  id: string;
  ticker: string;
  quoteSymbol: string;
  name: string | null;
  assetClass: AssetClass;
  currency: Currency;
  quantity: number;
  averagePrice: number;
  notes: string | null;
  currentPrice: number | null;
  previousClose: number | null;
  changePercent: number | null;
  quoteUpdatedAt: string | null;
  isQuoteMissing: boolean;
  isQuoteStale: boolean;
  totalInvestedNative: number;
  currentValueNative: number;
  gainNative: number;
  gainPercent: number;
  totalInvestedBrl: number;
  currentValueBrl: number;
  gainBrl: number;
  dayChangeBrl: number;
}

export interface FixedIncomePosition {
  id: string;
  name: string;
  issuer: string | null;
  type: FixedIncomeType;
  indexer: FixedIncomeIndexer;
  rate: number;
  investedAmount: number;
  appliedAt: string;
  maturityDate: string | null;
  isTaxExempt: boolean;
  isEmergencyFund: boolean;
  status: FixedIncomeStatus;
  notes: string | null;
  grossBalance: number;
  grossAmount: number;
  grossYield: number;
  elapsedDays: number;
  iofRate: number;
  iofAmount: number;
  irRate: number;
  irAmount: number;
  totalTaxAmount: number;
  netAmount: number;
  netYield: number;
  netGainPercent: number;
  totalGain: number;
  totalGainPercent: number;
  dailyGain: number;
  dailyGainPercent: number;
  usedRatesUntil: string | null;
  daysToMaturity: number | null;
  maturityStatus: FixedIncomeMaturityStatus;
}

export interface VariablePortfolioGroup {
  kind: "variable";
  assetClass: AssetClass;
  label: string;
  totalValueBrl: number;
  totalInvestedBrl: number;
  totalGainBrl: number;
  totalGainPercent: number;
  allocationPercent: number;
  items: VariableAssetPosition[];
}

export interface FixedIncomePortfolioGroup {
  kind: "fixed_income";
  assetClass: "renda_fixa";
  label: string;
  totalValueBrl: number;
  totalInvestedBrl: number;
  totalGainBrl: number;
  totalGainPercent: number;
  allocationPercent: number;
  items: FixedIncomePosition[];
}

export type PortfolioGroup = VariablePortfolioGroup | FixedIncomePortfolioGroup;

export interface PortfolioSnapshot {
  totalPatrimonyBrl: number;
  totalInvestedBrl: number;
  totalGainBrl: number;
  totalGainPercent: number;
  totalDayChangeBrl: number;
  totalDayChangePercent: number;
  totalFixedIncomeGrossBrl: number;
  totalFixedIncomeNetBrl: number;
  emergencyFundBrl: number;
  emergencyFundGrossBrl: number;
  emergencyFundNetBrl: number;
  strategyPatrimonyBrl: number;
  strategyClassTotals: Record<PortfolioClassKey, number>;
  usdBrlRate: number | null;
  usdBrlUpdatedAt: string | null;
  missingFxRate: boolean;
  lastQuoteUpdateAt: string | null;
  isAnyMarketOpen: boolean;
  hasVariableAssets: boolean;
  hasFixedIncomeAssets: boolean;
  totalAssetsCount: number;
  groups: PortfolioGroup[];
}

export function formatFixedIncomeRate(indexer: FixedIncomeIndexer, rate: number): string {
  const safeRate = Number.isFinite(rate) ? rate : 0;
  const formatted = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: indexer === "cdi" || indexer === "selic" ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safeRate);

  switch (indexer) {
    case "cdi":
      return `${formatted}% CDI`;
    case "selic":
      return `${formatted}% Selic`;
    case "ipca":
      return `IPCA + ${formatted}%`;
    case "prefixado":
      return `${formatted}% Pré`;
  }
}

/**
 * Interpreta números decimais digitados em formato pt-BR ("1.234,56" / "12,5")
 * ou en-US ("1234.56" / "0.0025"), retornando `NaN` para entradas inválidas.
 */
export function parseLocaleDecimal(raw: string): number {
  const trimmed = raw.trim().replace(/\s+/g, "");
  if (!trimmed) return Number.NaN;

  let normalized = trimmed;
  if (trimmed.includes(",") && trimmed.includes(".")) {
    if (trimmed.lastIndexOf(",") > trimmed.lastIndexOf(".")) {
      // pt-BR: 1.234,56
      normalized = trimmed.replace(/\./g, "").replace(",", ".");
    } else {
      // en-US: 1,234.56
      normalized = trimmed.replace(/,/g, "");
    }
  } else if (trimmed.includes(",")) {
    normalized = trimmed.replace(",", ".");
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return Number.NaN;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function getTodayIsoSaoPaulo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  let y = "1970";
  let m = "01";
  let d = "01";
  for (const part of parts) {
    if (part.type === "year") y = part.value;
    if (part.type === "month") m = part.value;
    if (part.type === "day") d = part.value;
  }
  return `${y}-${m}-${d}`;
}

export function formatIsoDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}
