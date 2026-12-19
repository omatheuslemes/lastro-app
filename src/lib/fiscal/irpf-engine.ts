import {
  extractIsoDateOnly,
  reconstructPositionTimeline,
  type TimelineCorporateEventInput,
  type TimelineTransactionInput,
} from "@/lib/portfolio/corporate-events";
import type {
  AssetClass,
  CorporateEventType,
  Currency,
  DividendStatusDb,
  DividendType,
  FixedIncomeStatus,
  TransactionType,
} from "@/types/database";

const EPSILON = 1e-8;
const STOCK_BR_EXEMPTION_LIMIT_BRL = 20_000;
const FII_DARF_RATE = 0.2;
const STOCK_BR_DARF_RATE = 0.15;

export interface FiscalTransactionInput extends TimelineTransactionInput {
  ticker: string;
  asset_class: AssetClass;
  currency?: Currency;
}

export interface FiscalCorporateEventInput extends TimelineCorporateEventInput {
  ticker: string;
  asset_class: AssetClass;
  event_type: CorporateEventType;
}

export interface FiscalFixedIncomeInput {
  id: string;
  name: string;
  issuer: string | null;
  invested_amount: number;
  applied_at: string;
  maturity_at?: string | null;
  is_tax_exempt: boolean;
  status: FixedIncomeStatus;
  redeemed_at?: string | null;
  redeemed_amount?: number | null;
}

export interface FiscalDividendInput {
  id?: string;
  ticker: string;
  dividend_type: DividendType | "rendimento" | "amortizacao" | (string & {});
  status?: DividendStatusDb;
  payment_date: string;
  total_net_amount: number;
  currency?: Currency;
}

export interface AnnualTaxReportInput {
  year: number;
  transactions: readonly FiscalTransactionInput[];
  corporateEvents: readonly FiscalCorporateEventInput[];
  fixedIncomeAssets: readonly FiscalFixedIncomeInput[];
  dividends: readonly FiscalDividendInput[];
  fxUsdBrl?: number | null;
}

export interface FiscalVariablePosition {
  ticker: string;
  assetClass: AssetClass;
  currency: Currency;
  quantity: number;
  averagePrice: number;
  totalCost: number;
  totalCostBrl: number;
  discriminationText: string;
  fractionalRemainder: number;
}

export interface FiscalFixedIncomePosition {
  id: string;
  name: string;
  issuer: string | null;
  investedAmount: number;
  appliedAt: string;
  maturityAt: string | null;
  isTaxExempt: boolean;
  discriminationText: string;
}

export interface FiscalFiiMonthlyRow {
  monthKey: string;
  monthLabel: string;
  totalSoldBrl: number;
  netResultBrl: number;
  lossCompensatedBrl: number;
  taxableBaseBrl: number;
  estimatedDarfBrl: number;
  darfCode: "6015";
  accumulatedLossAfterBrl: number;
}

export interface FiscalStockBrMonthlyRow {
  monthKey: string;
  monthLabel: string;
  totalSoldBrl: number;
  netResultBrl: number;
  aboveExemptionLimit: boolean;
  isExempt: boolean;
  lossCompensatedBrl: number;
  taxableBaseBrl: number;
  estimatedDarfBrl: number;
  darfCode: "6015";
  accumulatedLossAfterBrl: number;
}

export interface FiscalOtherClassSaleRow {
  monthKey: string;
  monthLabel: string;
  assetClass: AssetClass;
  currency: Currency;
  totalSoldBrl: number;
  netResultBrl: number;
}

export interface FiscalDividendTickerRow {
  ticker: string;
  paymentsCount: number;
  totalBrl: number;
}

export interface AnnualTaxReport {
  year: number;
  cutoffDate: string;
  variablePositions: FiscalVariablePosition[];
  fixedIncomePositions: FiscalFixedIncomePosition[];
  totalVariableCostBrl: number;
  totalFixedIncomeCostBrl: number;
  totalCostBrl: number;
  fiiMonthlySales: FiscalFiiMonthlyRow[];
  stockBrMonthlySales: FiscalStockBrMonthlyRow[];
  otherClassSales: FiscalOtherClassSaleRow[];
  endingAccumulatedFiiLossBrl: number;
  endingAccumulatedStockLossBrl: number;
  totalFiiDarfBrl: number;
  totalStockDarfBrl: number;
  totalEstimatedDarfBrl: number;
  exemptDividendsByTicker: FiscalDividendTickerRow[];
  jcpDividendsByTicker: FiscalDividendTickerRow[];
  totalExemptDividendsBrl: number;
  totalJcpDividendsBrl: number;
  totalDividendsBrl: number;
  missingFxForUsd: boolean;
}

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

function normalizeZero(value: number): number {
  if (!Number.isFinite(value) || Object.is(value, -0) || value === 0) {
    return 0;
  }
  return value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return normalizeZero(Math.round(value * 100) / 100);
}

function safeNonNegative(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatMonthLabelPt(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const monthIdx = Number(m) - 1;
  const abbr = MONTH_ABBR_PT[monthIdx] ?? m;
  return `${abbr}/${y}`;
}

function formatCurrencyPlain(value: number, currency: Currency): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat(
    currency === "USD" ? "en-US" : "pt-BR",
    {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
  ).format(safe);
  // Remove NBSP para evitar problemas ao colar no programa IRPF da Receita Federal.
  return formatted.replace(/\u00A0/g, " ");
}

function formatQtyPlain(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  }).format(safe);
}

function defaultCurrencyForClass(assetClass: AssetClass): Currency {
  if (assetClass === "stock_us" || assetClass === "etf_us" || assetClass === "cripto") {
    return "USD";
  }
  return "BRL";
}

function unitNounForClass(assetClass: AssetClass, qty: number): string {
  const singular = Math.abs(qty - 1) < EPSILON;
  switch (assetClass) {
    case "fii":
      return singular ? "COTA" : "COTAS";
    case "acao_br":
    case "stock_us":
      return singular ? "AÇÃO" : "AÇÕES";
    case "etf_br":
    case "etf_us":
      return singular ? "COTA" : "COTAS";
    case "bdr":
      return singular ? "BDR" : "BDRS";
    case "cripto":
      return singular ? "UNIDADE" : "UNIDADES";
  }
}

function buildVariableDiscrimination(
  ticker: string,
  assetClass: AssetClass,
  quantity: number,
  averagePrice: number,
  totalCost: number,
  currency: Currency,
): string {
  const noun = unitNounForClass(assetClass, quantity);
  return `${formatQtyPlain(quantity)} ${noun} DE ${ticker} - PREÇO MÉDIO ${formatCurrencyPlain(averagePrice, currency)} - CUSTO TOTAL ${formatCurrencyPlain(totalCost, currency)}`;
}

function buildFixedIncomeDiscrimination(asset: FiscalFixedIncomeInput): string {
  const issuerPart = asset.issuer?.trim() ? ` - EMISSOR ${asset.issuer.trim().toUpperCase()}` : "";
  const exemptPart = asset.is_tax_exempt ? " - ISENTO DE IR" : "";
  return `${asset.name.trim().toUpperCase()}${issuerPart} - SALDO APLICADO ${formatCurrencyPlain(asset.invested_amount, "BRL")}${exemptPart}`;
}

function makeAssetKey(ticker: string, assetClass: AssetClass): string {
  return `${ticker.trim().toUpperCase()}::${assetClass}`;
}

/**
 * Calcula o volume bruto de vendas de Ações BR (`acao_br`) em um mês `YYYY-MM`.
 * Usado para o alerta preventivo (> R$ 15.000) na tela `/carteira`.
 */
export function calculateMonthBrazilStockSalesBrl(
  transactions: readonly Pick<
    FiscalTransactionInput,
    "asset_class" | "type" | "quantity" | "unit_price" | "executed_at"
  >[],
  yearMonth: string,
): number {
  const targetMonth = yearMonth.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(targetMonth)) return 0;

  let total = 0;
  for (const tx of transactions) {
    if (tx.asset_class !== "acao_br" || tx.type !== "sell") continue;
    const dateOnly = extractIsoDateOnly(tx.executed_at);
    if (!dateOnly || dateOnly.slice(0, 7) !== targetMonth) continue;
    const qty = safeNonNegative(tx.quantity);
    const price = safeNonNegative(tx.unit_price);
    total += qty * price;
  }

  return round2(total);
}

/**
 * Motor puro de apuração fiscal anual (IRPF / Bens e Direitos / Radar de DARF / Proventos).
 * Reconstrói posições em 31/12/{year} sem distorção por eventos corporativos posteriores.
 */
export function calculateAnnualTaxReport(
  input: AnnualTaxReportInput,
): AnnualTaxReport {
  const year =
    Number.isInteger(input.year) && input.year >= 1900 && input.year <= 2200
      ? input.year
      : new Date().getUTCFullYear();
  const cutoffDate = `${year}-12-31`;
  const yearPrefix = `${year}-`;
  const fxRate =
    typeof input.fxUsdBrl === "number" &&
    Number.isFinite(input.fxUsdBrl) &&
    input.fxUsdBrl > 0
      ? input.fxUsdBrl
      : null;

  let missingFxForUsd = false;

  const toBrl = (amount: number, currency: Currency): number => {
    if (currency === "USD") {
      if (fxRate === null) {
        missingFxForUsd = true;
        return 0;
      }
      return amount * fxRate;
    }
    return amount;
  };

  // Agrupa transações e eventos corporativos por (ticker, asset_class).
  const txByAsset = new Map<
    string,
    {
      ticker: string;
      assetClass: AssetClass;
      currency: Currency;
      transactions: FiscalTransactionInput[];
    }
  >();

  for (const tx of input.transactions) {
    const ticker = tx.ticker.trim().toUpperCase();
    if (!ticker) continue;
    const key = makeAssetKey(ticker, tx.asset_class);
    const existing = txByAsset.get(key);
    if (existing) {
      existing.transactions.push(tx);
    } else {
      txByAsset.set(key, {
        ticker,
        assetClass: tx.asset_class,
        currency: tx.currency ?? defaultCurrencyForClass(tx.asset_class),
        transactions: [tx],
      });
    }
  }

  const eventsByAsset = new Map<string, FiscalCorporateEventInput[]>();
  for (const ev of input.corporateEvents) {
    const ticker = ev.ticker.trim().toUpperCase();
    if (!ticker) continue;
    const key = makeAssetKey(ticker, ev.asset_class);
    const existing = eventsByAsset.get(key);
    if (existing) {
      existing.push(ev);
    } else {
      eventsByAsset.set(key, [ev]);
    }
  }

  const variablePositions: FiscalVariablePosition[] = [];

  // Acumuladores de vendas mensais para cálculo cronológico de prejuízo compensável
  const fiiByMonth = new Map<string, { soldBrl: number; resultBrl: number }>();
  const stockByMonth = new Map<string, { soldBrl: number; resultBrl: number }>();
  const otherSalesMap = new Map<
    string,
    {
      monthKey: string;
      assetClass: AssetClass;
      currency: Currency;
      soldBrl: number;
      resultBrl: number;
    }
  >();

  for (const [assetKey, bucket] of txByAsset.entries()) {
    const matchingEvents = eventsByAsset.get(assetKey) ?? [];
    const timeline = reconstructPositionTimeline(
      bucket.transactions,
      matchingEvents,
      {
        cutoffDate,
        assetClass: bucket.assetClass,
      },
    );

    if (timeline.quantity > EPSILON) {
      const avgPrice = round2(timeline.averagePrice);
      const totalCost = round2(timeline.totalInvested);
      const totalCostBrl = round2(toBrl(timeline.totalInvested, bucket.currency));

      variablePositions.push({
        ticker: bucket.ticker,
        assetClass: bucket.assetClass,
        currency: bucket.currency,
        quantity: timeline.quantity,
        averagePrice: timeline.averagePrice,
        totalCost,
        totalCostBrl,
        discriminationText: buildVariableDiscrimination(
          bucket.ticker,
          bucket.assetClass,
          timeline.quantity,
          avgPrice,
          totalCost,
          bucket.currency,
        ),
        fractionalRemainder: timeline.fractionalRemainder,
      });
    }

    for (const sale of timeline.realizedSales) {
      const soldBrl = toBrl(sale.grossProceeds, bucket.currency);
      const resultBrl = toBrl(sale.realizedGain, bucket.currency);

      if (bucket.assetClass === "fii") {
        const cur = fiiByMonth.get(sale.monthKey) ?? { soldBrl: 0, resultBrl: 0 };
        cur.soldBrl += soldBrl;
        cur.resultBrl += resultBrl;
        fiiByMonth.set(sale.monthKey, cur);
      } else if (bucket.assetClass === "acao_br") {
        const cur = stockByMonth.get(sale.monthKey) ?? { soldBrl: 0, resultBrl: 0 };
        cur.soldBrl += soldBrl;
        cur.resultBrl += resultBrl;
        stockByMonth.set(sale.monthKey, cur);
      } else if (sale.monthKey.startsWith(yearPrefix)) {
        const mapKey = `${sale.monthKey}::${bucket.assetClass}`;
        const cur = otherSalesMap.get(mapKey) ?? {
          monthKey: sale.monthKey,
          assetClass: bucket.assetClass,
          currency: bucket.currency,
          soldBrl: 0,
          resultBrl: 0,
        };
        cur.soldBrl += soldBrl;
        cur.resultBrl += resultBrl;
        otherSalesMap.set(mapKey, cur);
      }
    }
  }

  variablePositions.sort((a, b) => {
    if (a.assetClass !== b.assetClass) {
      return a.assetClass.localeCompare(b.assetClass);
    }
    return a.ticker.localeCompare(b.ticker);
  });

  // Renda Fixa em 31/12/{year}
  const fixedIncomePositions: FiscalFixedIncomePosition[] = [];
  for (const fi of input.fixedIncomeAssets) {
    const appliedDate = extractIsoDateOnly(fi.applied_at);
    if (!appliedDate || appliedDate > cutoffDate) continue;

    if (fi.status === "redeemed") {
      const redeemedDate = extractIsoDateOnly(fi.redeemed_at);
      if (redeemedDate && redeemedDate <= cutoffDate) {
        continue;
      }
    }

    const investedAmount = round2(safeNonNegative(fi.invested_amount));
    if (investedAmount <= 0) continue;

    fixedIncomePositions.push({
      id: fi.id,
      name: fi.name,
      issuer: fi.issuer?.trim() ? fi.issuer.trim() : null,
      investedAmount,
      appliedAt: appliedDate,
      maturityAt: extractIsoDateOnly(fi.maturity_at) || null,
      isTaxExempt: Boolean(fi.is_tax_exempt),
      discriminationText: buildFixedIncomeDiscrimination({
        ...fi,
        invested_amount: investedAmount,
      }),
    });
  }

  fixedIncomePositions.sort((a, b) => a.appliedAt.localeCompare(b.appliedAt));

  // Radar DARF — FIIs (20%, cód. 6015, sem isenção mensal, compensa prejuízo acumulado)
  let accumulatedFiiLossBrl = 0;
  const fiiMonthlySales: FiscalFiiMonthlyRow[] = [];
  let totalFiiDarfBrl = 0;

  for (const monthKey of Array.from(fiiByMonth.keys()).sort()) {
    const agg = fiiByMonth.get(monthKey)!;
    const totalSoldBrl = round2(agg.soldBrl);
    const netResultBrl = round2(agg.resultBrl);

    let lossCompensatedBrl = 0;
    let taxableBaseBrl = 0;
    let estimatedDarfBrl = 0;

    if (netResultBrl < 0) {
      accumulatedFiiLossBrl = round2(accumulatedFiiLossBrl + Math.abs(netResultBrl));
    } else if (netResultBrl > 0) {
      lossCompensatedBrl = round2(Math.min(netResultBrl, accumulatedFiiLossBrl));
      accumulatedFiiLossBrl = round2(Math.max(0, accumulatedFiiLossBrl - lossCompensatedBrl));
      taxableBaseBrl = round2(Math.max(0, netResultBrl - lossCompensatedBrl));
      estimatedDarfBrl = round2(taxableBaseBrl * FII_DARF_RATE);
    }

    if (monthKey.startsWith(yearPrefix)) {
      totalFiiDarfBrl = round2(totalFiiDarfBrl + estimatedDarfBrl);
      fiiMonthlySales.push({
        monthKey,
        monthLabel: formatMonthLabelPt(monthKey),
        totalSoldBrl,
        netResultBrl,
        lossCompensatedBrl,
        taxableBaseBrl,
        estimatedDarfBrl,
        darfCode: "6015",
        accumulatedLossAfterBrl: accumulatedFiiLossBrl,
      });
    }
  }

  // Radar DARF — Ações BR (isenção <= R$ 20.000/mês; 15% acima de R$ 20k)
  let accumulatedStockLossBrl = 0;
  const stockBrMonthlySales: FiscalStockBrMonthlyRow[] = [];
  let totalStockDarfBrl = 0;

  for (const monthKey of Array.from(stockByMonth.keys()).sort()) {
    const agg = stockByMonth.get(monthKey)!;
    const totalSoldBrl = round2(agg.soldBrl);
    const netResultBrl = round2(agg.resultBrl);
    const aboveExemptionLimit = totalSoldBrl > STOCK_BR_EXEMPTION_LIMIT_BRL;

    let isExempt = false;
    let lossCompensatedBrl = 0;
    let taxableBaseBrl = 0;
    let estimatedDarfBrl = 0;

    if (netResultBrl < 0) {
      // Prejuízo em operações comuns sempre acumula para compensação futura.
      accumulatedStockLossBrl = round2(accumulatedStockLossBrl + Math.abs(netResultBrl));
    } else if (netResultBrl > 0) {
      if (!aboveExemptionLimit) {
        isExempt = true;
      } else {
        lossCompensatedBrl = round2(Math.min(netResultBrl, accumulatedStockLossBrl));
        accumulatedStockLossBrl = round2(
          Math.max(0, accumulatedStockLossBrl - lossCompensatedBrl),
        );
        taxableBaseBrl = round2(Math.max(0, netResultBrl - lossCompensatedBrl));
        estimatedDarfBrl = round2(taxableBaseBrl * STOCK_BR_DARF_RATE);
      }
    }

    if (monthKey.startsWith(yearPrefix)) {
      totalStockDarfBrl = round2(totalStockDarfBrl + estimatedDarfBrl);
      stockBrMonthlySales.push({
        monthKey,
        monthLabel: formatMonthLabelPt(monthKey),
        totalSoldBrl,
        netResultBrl,
        aboveExemptionLimit,
        isExempt,
        lossCompensatedBrl,
        taxableBaseBrl,
        estimatedDarfBrl,
        darfCode: "6015",
        accumulatedLossAfterBrl: accumulatedStockLossBrl,
      });
    }
  }

  const otherClassSales: FiscalOtherClassSaleRow[] = Array.from(otherSalesMap.values())
    .sort((a, b) => {
      if (a.monthKey !== b.monthKey) return a.monthKey.localeCompare(b.monthKey);
      return a.assetClass.localeCompare(b.assetClass);
    })
    .map((entry) => ({
      monthKey: entry.monthKey,
      monthLabel: formatMonthLabelPt(entry.monthKey),
      assetClass: entry.assetClass,
      currency: entry.currency,
      totalSoldBrl: round2(entry.soldBrl),
      netResultBrl: round2(entry.resultBrl),
    }));

  // Proventos confirmados no ano (Isentos vs. JCP)
  const exemptMap = new Map<string, { count: number; totalBrl: number }>();
  const jcpMap = new Map<string, { count: number; totalBrl: number }>();

  for (const div of input.dividends) {
    if (div.status && div.status !== "confirmed") continue;
    const payDate = extractIsoDateOnly(div.payment_date);
    if (!payDate || !payDate.startsWith(yearPrefix)) continue;

    const ticker = div.ticker.trim().toUpperCase();
    if (!ticker) continue;

    const amount = safeNonNegative(div.total_net_amount);
    if (amount <= 0) continue;

    const currency: Currency = div.currency ?? "BRL";
    const amountBrl = toBrl(amount, currency);

    const targetMap = div.dividend_type === "jcp" ? jcpMap : exemptMap;
    const prev = targetMap.get(ticker) ?? { count: 0, totalBrl: 0 };
    prev.count += 1;
    prev.totalBrl += amountBrl;
    targetMap.set(ticker, prev);
  }

  const toDividendRows = (
    map: Map<string, { count: number; totalBrl: number }>,
  ): FiscalDividendTickerRow[] =>
    Array.from(map.entries())
      .map(([ticker, stats]) => ({
        ticker,
        paymentsCount: stats.count,
        totalBrl: round2(stats.totalBrl),
      }))
      .sort((a, b) => b.totalBrl - a.totalBrl || a.ticker.localeCompare(b.ticker));

  const exemptDividendsByTicker = toDividendRows(exemptMap);
  const jcpDividendsByTicker = toDividendRows(jcpMap);

  const totalExemptDividendsBrl = round2(
    exemptDividendsByTicker.reduce((sum, r) => sum + r.totalBrl, 0),
  );
  const totalJcpDividendsBrl = round2(
    jcpDividendsByTicker.reduce((sum, r) => sum + r.totalBrl, 0),
  );
  const totalDividendsBrl = round2(totalExemptDividendsBrl + totalJcpDividendsBrl);

  const totalVariableCostBrl = round2(
    variablePositions.reduce((sum, p) => sum + p.totalCostBrl, 0),
  );
  const totalFixedIncomeCostBrl = round2(
    fixedIncomePositions.reduce((sum, p) => sum + p.investedAmount, 0),
  );
  const totalCostBrl = round2(totalVariableCostBrl + totalFixedIncomeCostBrl);
  const totalEstimatedDarfBrl = round2(totalFiiDarfBrl + totalStockDarfBrl);

  return {
    year,
    cutoffDate,
    variablePositions,
    fixedIncomePositions,
    totalVariableCostBrl,
    totalFixedIncomeCostBrl,
    totalCostBrl,
    fiiMonthlySales,
    stockBrMonthlySales,
    otherClassSales,
    endingAccumulatedFiiLossBrl: accumulatedFiiLossBrl,
    endingAccumulatedStockLossBrl: accumulatedStockLossBrl,
    totalFiiDarfBrl,
    totalStockDarfBrl,
    totalEstimatedDarfBrl,
    exemptDividendsByTicker,
    jcpDividendsByTicker,
    totalExemptDividendsBrl,
    totalJcpDividendsBrl,
    totalDividendsBrl,
    missingFxForUsd,
  };
}

export type { TransactionType };
