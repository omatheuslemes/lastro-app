import type {
  FixedIncomeAsset,
  FixedIncomeIndexer,
  FixedIncomeStatus,
  MacroRatesCache,
} from "@/types/database";

const BUSINESS_DAYS_PER_YEAR = 252;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Tabela oficial de IOF regressivo (Decreto nº 6.306/2007).
 * Dias corridos 1..29 sobre o rendimento bruto (índice `elapsedDays - 1`).
 * A partir do 30º dia corrido (`elapsedDays >= 30`), a alíquota é 0%.
 */
export const IOF_REGRESSIVE_RATES: readonly number[] = [
  0.96, 0.93, 0.90, 0.86, 0.83, 0.80, 0.76, 0.73, 0.70, 0.66,
  0.63, 0.60, 0.56, 0.53, 0.50, 0.46, 0.43, 0.40, 0.36, 0.33,
  0.30, 0.26, 0.23, 0.20, 0.16, 0.13, 0.10, 0.06, 0.03,
] as const;

export type FixedIncomeMaturityStatus = "expired" | "soon" | "ok";

/**
 * Subconjunto mínimo de `FixedIncomeAsset` necessário para o cálculo puro.
 * Aceita tanto uma linha completa de `fixed_income_assets` quanto objetos de simulação/teste.
 */
export type FixedIncomeCalcInput = Pick<
  FixedIncomeAsset,
  "indexer" | "rate" | "invested_amount" | "applied_at"
> & {
  maturity_at?: string | null;
  maturity_date?: string | null;
  is_tax_exempt?: boolean | null;
  is_emergency_fund?: boolean | null;
  status?: FixedIncomeStatus | string | null;
  redeemed_amount?: number | null;
  redeemed_at?: string | null;
};

export interface FixedIncomeTaxBreakdown {
  elapsedDays: number;
  grossAmount: number;
  grossYield: number;
  iofRate: number;
  iofAmount: number;
  irRate: number;
  irAmount: number;
  totalTaxAmount: number;
  netAmount: number;
  netYield: number;
  netGainPercent: number;
}

export interface FixedIncomeCalcResult extends FixedIncomeTaxBreakdown {
  grossBalance: number;
  totalGain: number;
  totalGainPercent: number;
  dailyGain: number;
  dailyGainPercent: number;
  usedRatesUntil: string | null;
  daysToMaturity: number | null;
  maturityStatus: FixedIncomeMaturityStatus;
}

interface NormalizedRatePoint {
  refDate: string; // YYYY-MM-DD
  value: number;
}

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function roundSafe(value: number, decimals = 6): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(value) + Number.EPSILON) * factor)) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value: number): number {
  return roundSafe(value, 2);
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function getTodayIsoInSaoPaulo(now: Date = new Date()): string {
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

function isoDateToUtcNoonMs(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

function utcNoonMsToIsoDate(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function getRegressiveIofRate(elapsedDays: number): number {
  const safeDays = Math.floor(safeFinite(elapsedDays, 0));
  if (safeDays < 1 || safeDays >= 30) return 0;
  return IOF_REGRESSIVE_RATES[safeDays - 1] ?? 0;
}

export function getRegressiveIrRate(elapsedDays: number): number {
  const safeDays = Math.max(0, Math.floor(safeFinite(elapsedDays, 0)));
  if (safeDays <= 180) return 0.225;
  if (safeDays <= 360) return 0.2;
  if (safeDays <= 720) return 0.175;
  return 0.15;
}

/**
 * Calcula IOF regressivo, IR regressivo e saldo líquido estimado de um título de Renda Fixa.
 * 100% puro e blindado contra `NaN`/`Infinity`.
 */
export function calculateFixedIncomeTaxes(params: {
  investedAmount: number;
  grossAmount: number;
  elapsedDays: number;
  isTaxExempt?: boolean | null;
}): FixedIncomeTaxBreakdown {
  const investedAmount = round2(Math.max(0, safeFinite(params.investedAmount, 0)));
  const grossAmount = round2(Math.max(0, safeFinite(params.grossAmount, 0)));
  const elapsedDays = Math.max(0, Math.floor(safeFinite(params.elapsedDays, 0)));
  const isTaxExempt = params.isTaxExempt === true;

  const grossYield = round2(Math.max(0, grossAmount - investedAmount));

  if (isTaxExempt) {
    const netAmount = grossAmount;
    const netYield = round2(netAmount - investedAmount);
    const netGainPercent =
      investedAmount > 0 ? roundSafe((netYield / investedAmount) * 100) : 0;

    return {
      elapsedDays,
      grossAmount,
      grossYield,
      iofRate: 0,
      iofAmount: 0,
      irRate: 0,
      irAmount: 0,
      totalTaxAmount: 0,
      netAmount,
      netYield,
      netGainPercent,
    };
  }

  const iofRate = getRegressiveIofRate(elapsedDays);
  const irRate = getRegressiveIrRate(elapsedDays);
  const iofAmount = round2(grossYield * iofRate);
  const irBase = Math.max(0, grossYield - iofAmount);
  const irAmount = round2(irBase * irRate);
  const totalTaxAmount = round2(iofAmount + irAmount);
  const netAmount = round2(grossAmount - iofAmount - irAmount);
  const netYield = round2(netAmount - investedAmount);
  const netGainPercent =
    investedAmount > 0 ? roundSafe((netYield / investedAmount) * 100) : 0;

  return {
    elapsedDays,
    grossAmount,
    grossYield,
    iofRate,
    iofAmount,
    irRate,
    irAmount,
    totalTaxAmount,
    netAmount,
    netYield,
    netGainPercent,
  };
}

export function calculateMaturityStatus(
  maturityAt: string | null | undefined,
  asOfDate?: string | null,
): {
  daysToMaturity: number | null;
  maturityStatus: FixedIncomeMaturityStatus;
} {
  const maturityIso = normalizeIsoDate(maturityAt);
  if (!maturityIso) {
    return { daysToMaturity: null, maturityStatus: "ok" };
  }

  const refIso = normalizeIsoDate(asOfDate) ?? getTodayIsoInSaoPaulo();
  const diffDays = Math.round(
    (isoDateToUtcNoonMs(maturityIso) - isoDateToUtcNoonMs(refIso)) / DAY_MS,
  );

  if (!Number.isFinite(diffDays)) {
    return { daysToMaturity: null, maturityStatus: "ok" };
  }

  if (diffDays < 0) {
    return { daysToMaturity: diffDays, maturityStatus: "expired" };
  }
  if (diffDays <= 30) {
    return { daysToMaturity: diffDays, maturityStatus: "soon" };
  }
  return { daysToMaturity: diffDays, maturityStatus: "ok" };
}

/**
 * Gera datas úteis (seg–sex) no intervalo `(startIso, endIso]` como fallback
 * quando a série `12` do BCB não estiver preenchida.
 */
function listWeekdaysAfter(startIso: string, endIso: string): string[] {
  if (startIso >= endIso) return [];
  const startMs = isoDateToUtcNoonMs(startIso);
  const endMs = isoDateToUtcNoonMs(endIso);
  const dates: string[] = [];

  for (let cursor = startMs + DAY_MS; cursor <= endMs; cursor += DAY_MS) {
    const dow = new Date(cursor).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      dates.push(utcNoonMsToIsoDate(cursor));
    }
  }

  return dates;
}

function indexMacroRates(macroRates: readonly MacroRatesCache[]) {
  const bySeries = new Map<number, Map<string, number>>();

  for (const row of macroRates) {
    if (!row) continue;
    const code = Number(row.series_code);
    const refDate = normalizeIsoDate(row.ref_date);
    const val = safeFinite(row.rate_value, Number.NaN);

    if (!Number.isFinite(code) || !refDate || !Number.isFinite(val)) {
      continue;
    }

    let seriesMap = bySeries.get(code);
    if (!seriesMap) {
      seriesMap = new Map<string, number>();
      bySeries.set(code, seriesMap);
    }
    seriesMap.set(refDate, val);
  }

  const getSortedSeries = (code: number): NormalizedRatePoint[] => {
    const seriesMap = bySeries.get(code);
    if (!seriesMap || seriesMap.size === 0) return [];
    return Array.from(seriesMap.entries())
      .map(([refDate, value]) => ({ refDate, value }))
      .sort((a, b) => (a.refDate < b.refDate ? -1 : a.refDate > b.refDate ? 1 : 0));
  };

  return {
    cdiDaily: getSortedSeries(12),
    selicDaily: getSortedSeries(11),
    ipcaMonthly: getSortedSeries(433),
    selicTargetAnnual: getSortedSeries(432),
  };
}

function buildResultFromFactors(params: {
  invested: number;
  totalFactor: number;
  lastDayFactor: number;
  usedRatesUntil: string | null;
  elapsedDays: number;
  isTaxExempt: boolean;
  daysToMaturity: number | null;
  maturityStatus: FixedIncomeMaturityStatus;
}): FixedIncomeCalcResult {
  const {
    invested,
    totalFactor,
    lastDayFactor,
    usedRatesUntil,
    elapsedDays,
    isTaxExempt,
    daysToMaturity,
    maturityStatus,
  } = params;

  const safeTotalFactor = Number.isFinite(totalFactor) && totalFactor >= 0 ? totalFactor : 1;
  const safeLastFactor = Number.isFinite(lastDayFactor) && lastDayFactor > 0 ? lastDayFactor : 1;

  const rawGross = invested * safeTotalFactor;
  const rawTotalGain = rawGross - invested;
  const rawTotalGainPct = invested > 0 ? (rawTotalGain / invested) * 100 : 0;

  const prevBalance = safeLastFactor > 0 ? rawGross / safeLastFactor : rawGross;
  const rawDailyGain = usedRatesUntil ? rawGross - prevBalance : 0;
  const rawDailyGainPct =
    usedRatesUntil && prevBalance > 0 ? ((rawGross / prevBalance) - 1) * 100 : 0;

  const grossBalance = roundSafe(rawGross);
  const taxes = calculateFixedIncomeTaxes({
    investedAmount: invested,
    grossAmount: round2(rawGross),
    elapsedDays,
    isTaxExempt,
  });

  return {
    grossBalance,
    totalGain: roundSafe(rawTotalGain),
    totalGainPercent: roundSafe(rawTotalGainPct),
    dailyGain: roundSafe(rawDailyGain),
    dailyGainPercent: roundSafe(rawDailyGainPct),
    usedRatesUntil,
    daysToMaturity,
    maturityStatus,
    ...taxes,
  };
}

function computeIpcaFactor(
  ipcaSeries: readonly NormalizedRatePoint[],
  appliedDate: string,
  effectiveEndDate: string,
): { factor: number; latestIpcaRefDate: string | null } {
  if (ipcaSeries.length === 0 || appliedDate >= effectiveEndDate) {
    return { factor: 1, latestIpcaRefDate: null };
  }

  const appliedYm = appliedDate.slice(0, 7);
  const endYm = effectiveEndDate.slice(0, 7);
  const appliedDay = Number(appliedDate.slice(8, 10));
  const endDay = Number(effectiveEndDate.slice(8, 10));

  let factor = 1;
  let latestIpcaRefDate: string | null = null;

  for (const point of ipcaSeries) {
    const ym = point.refDate.slice(0, 7);
    if (ym < appliedYm || ym > endYm) continue;

    const [yearStr, monthStr] = ym.split("-");
    const daysInMonth = getDaysInMonth(Number(yearStr), Number(monthStr));
    const monthBase = Math.max(0, 1 + point.value / 100);

    let fraction = 1;
    if (ym === appliedYm && ym === endYm) {
      fraction = Math.max(0, endDay - appliedDay) / daysInMonth;
    } else if (ym === appliedYm) {
      fraction = Math.max(0, daysInMonth - appliedDay + 1) / daysInMonth;
    } else if (ym === endYm && endDay < daysInMonth) {
      fraction = Math.min(1, Math.max(0, endDay) / daysInMonth);
    }

    const monthFactor = Math.pow(monthBase, fraction);
    if (Number.isFinite(monthFactor) && monthFactor > 0) {
      factor *= monthFactor;
      latestIpcaRefDate = point.refDate;
    }
  }

  return {
    factor: Number.isFinite(factor) && factor > 0 ? factor : 1,
    latestIpcaRefDate,
  };
}

/**
 * Motor puro de cálculo de Renda Fixa (`cdi`, `selic`, `prefixado`, `ipca`),
 * incluindo IOF regressivo, IR regressivo, isenção fiscal e status de vencimento.
 * Nunca produz `NaN` ou `Infinity`, mesmo com cache parcial ou vazio.
 */
export function calculateFixedIncome(
  asset: FixedIncomeCalcInput,
  macroRates: readonly MacroRatesCache[],
  options?: { asOfDate?: string },
): FixedIncomeCalcResult {
  const invested = Math.max(0, safeFinite(asset.invested_amount, 0));
  const rate = safeFinite(asset.rate, 0);
  const isTaxExempt = asset.is_tax_exempt === true;
  const rawAsOfDate = normalizeIsoDate(options?.asOfDate) ?? getTodayIsoInSaoPaulo();
  const maturityDate = normalizeIsoDate(asset.maturity_at ?? asset.maturity_date);

  if (invested <= 0) {
    return {
      grossBalance: 0,
      totalGain: 0,
      totalGainPercent: 0,
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: null,
      daysToMaturity: null,
      maturityStatus: "ok",
      elapsedDays: 0,
      grossAmount: 0,
      grossYield: 0,
      iofRate: 0,
      iofAmount: 0,
      irRate: 0,
      irAmount: 0,
      totalTaxAmount: 0,
      netAmount: 0,
      netYield: 0,
      netGainPercent: 0,
    };
  }

  // Regra 1: Título já resgatado não continua rendendo.
  if (
    asset.status === "redeemed" &&
    asset.redeemed_amount !== null &&
    asset.redeemed_amount !== undefined
  ) {
    const redeemed = Math.max(0, safeFinite(asset.redeemed_amount, invested));
    const totalGain = redeemed - invested;
    const totalGainPercent = invested > 0 ? (totalGain / invested) * 100 : 0;
    const appliedIso = normalizeIsoDate(asset.applied_at);
    const redeemedIso = normalizeIsoDate(asset.redeemed_at) ?? rawAsOfDate;
    const elapsedDays =
      appliedIso && redeemedIso > appliedIso
        ? Math.max(
            0,
            Math.round(
              (isoDateToUtcNoonMs(redeemedIso) - isoDateToUtcNoonMs(appliedIso)) /
                DAY_MS,
            ),
          )
        : 0;
    const netAmount = round2(redeemed);
    const netYield = round2(netAmount - round2(invested));
    const netGainPercent = invested > 0 ? roundSafe((netYield / invested) * 100) : 0;

    return {
      grossBalance: roundSafe(redeemed),
      totalGain: roundSafe(totalGain),
      totalGainPercent: roundSafe(totalGainPercent),
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: normalizeIsoDate(asset.redeemed_at),
      daysToMaturity: null,
      maturityStatus: "ok",
      elapsedDays,
      grossAmount: netAmount,
      grossYield: round2(Math.max(0, netAmount - round2(invested))),
      iofRate: 0,
      iofAmount: 0,
      irRate: 0,
      irAmount: 0,
      totalTaxAmount: 0,
      netAmount,
      netYield,
      netGainPercent,
    };
  }

  const { daysToMaturity, maturityStatus } = calculateMaturityStatus(
    maturityDate,
    rawAsOfDate,
  );

  const appliedDate = normalizeIsoDate(asset.applied_at);
  const effectiveEndDate =
    maturityDate && maturityDate < rawAsOfDate ? maturityDate : rawAsOfDate;

  if (!appliedDate || appliedDate >= effectiveEndDate) {
    const taxes = calculateFixedIncomeTaxes({
      investedAmount: invested,
      grossAmount: round2(invested),
      elapsedDays: 0,
      isTaxExempt,
    });

    return {
      grossBalance: roundSafe(invested),
      totalGain: 0,
      totalGainPercent: 0,
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: null,
      daysToMaturity,
      maturityStatus,
      ...taxes,
    };
  }

  const elapsedDays = Math.max(
    0,
    Math.round(
      (isoDateToUtcNoonMs(effectiveEndDate) - isoDateToUtcNoonMs(appliedDate)) /
        DAY_MS,
    ),
  );

  const series = indexMacroRates(macroRates);
  const indexer: FixedIncomeIndexer = asset.indexer;

  switch (indexer) {
    case "cdi": {
      const points = series.cdiDaily.filter(
        (p) => p.refDate >= appliedDate && p.refDate <= effectiveEndDate,
      );
      if (points.length === 0) {
        return buildResultFromFactors({
          invested,
          totalFactor: 1,
          lastDayFactor: 1,
          usedRatesUntil: null,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      const rateMultiplier = rate / 100;
      let totalFactor = 1;
      let lastDayFactor = 1;

      for (const p of points) {
        const dayFactor = Math.max(0, 1 + (p.value / 100) * rateMultiplier);
        totalFactor *= dayFactor;
        lastDayFactor = dayFactor;
      }

      const usedUntil = points[points.length - 1].refDate;
      return buildResultFromFactors({
        invested,
        totalFactor,
        lastDayFactor,
        usedRatesUntil: usedUntil,
        elapsedDays,
        isTaxExempt,
        daysToMaturity,
        maturityStatus,
      });
    }

    case "selic": {
      const dailyPoints = series.selicDaily.filter(
        (p) => p.refDate >= appliedDate && p.refDate <= effectiveEndDate,
      );
      const rateMultiplier = rate / 100;

      if (dailyPoints.length > 0) {
        let totalFactor = 1;
        let lastDayFactor = 1;

        for (const p of dailyPoints) {
          const dayFactor = Math.max(0, 1 + (p.value / 100) * rateMultiplier);
          totalFactor *= dayFactor;
          lastDayFactor = dayFactor;
        }

        const usedUntil = dailyPoints[dailyPoints.length - 1].refDate;
        return buildResultFromFactors({
          invested,
          totalFactor,
          lastDayFactor,
          usedRatesUntil: usedUntil,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      // Fallback para série 432 (Meta Selic % a.a. convertida para 252 dias úteis).
      if (series.selicTargetAnnual.length === 0) {
        return buildResultFromFactors({
          invested,
          totalFactor: 1,
          lastDayFactor: 1,
          usedRatesUntil: null,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      const cdiBusinessDates = series.cdiDaily
        .filter((p) => p.refDate > appliedDate && p.refDate <= effectiveEndDate)
        .map((p) => p.refDate);
      const businessDates =
        cdiBusinessDates.length > 0
          ? cdiBusinessDates
          : listWeekdaysAfter(appliedDate, effectiveEndDate);

      if (businessDates.length === 0) {
        return buildResultFromFactors({
          invested,
          totalFactor: 1,
          lastDayFactor: 1,
          usedRatesUntil: null,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      let totalFactor = 1;
      let lastDayFactor = 1;
      let targetIdx = 0;
      const targets = series.selicTargetAnnual;

      for (const bDate of businessDates) {
        while (targetIdx + 1 < targets.length && targets[targetIdx + 1].refDate <= bDate) {
          targetIdx += 1;
        }
        const annualRate = targets[targetIdx].value;
        const dailyEquivalent =
          Math.pow(Math.max(0, 1 + annualRate / 100), 1 / BUSINESS_DAYS_PER_YEAR) - 1;
        const dayFactor = Math.max(0, 1 + dailyEquivalent * rateMultiplier);
        totalFactor *= dayFactor;
        lastDayFactor = dayFactor;
      }

      const usedUntil = businessDates[businessDates.length - 1];
      return buildResultFromFactors({
        invested,
        totalFactor,
        lastDayFactor,
        usedRatesUntil: usedUntil,
        elapsedDays,
        isTaxExempt,
        daysToMaturity,
        maturityStatus,
      });
    }

    case "prefixado": {
      const cdiDatesAfter = series.cdiDaily
        .filter((p) => p.refDate > appliedDate && p.refDate <= effectiveEndDate)
        .map((p) => p.refDate);

      const businessDates =
        cdiDatesAfter.length > 0
          ? cdiDatesAfter
          : listWeekdaysAfter(appliedDate, effectiveEndDate);

      if (businessDates.length === 0) {
        return buildResultFromFactors({
          invested,
          totalFactor: 1,
          lastDayFactor: 1,
          usedRatesUntil: null,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      const dailyPreFactor = Math.pow(Math.max(0, 1 + rate / 100), 1 / BUSINESS_DAYS_PER_YEAR);
      const totalFactor = Math.pow(dailyPreFactor, businessDates.length);
      const usedUntil = businessDates[businessDates.length - 1];

      return buildResultFromFactors({
        invested,
        totalFactor,
        lastDayFactor: dailyPreFactor,
        usedRatesUntil: usedUntil,
        elapsedDays,
        isTaxExempt,
        daysToMaturity,
        maturityStatus,
      });
    }

    case "ipca": {
      const cdiDatesAfter = series.cdiDaily
        .filter((p) => p.refDate > appliedDate && p.refDate <= effectiveEndDate)
        .map((p) => p.refDate);

      const businessDates =
        cdiDatesAfter.length > 0
          ? cdiDatesAfter
          : listWeekdaysAfter(appliedDate, effectiveEndDate);

      const dailyPreFactor = Math.pow(Math.max(0, 1 + rate / 100), 1 / BUSINESS_DAYS_PER_YEAR);
      const preAccumulated = Math.pow(dailyPreFactor, businessDates.length);
      const { factor: ipcaAccumulated, latestIpcaRefDate } = computeIpcaFactor(
        series.ipcaMonthly,
        appliedDate,
        effectiveEndDate,
      );

      const totalFactor = preAccumulated * ipcaAccumulated;
      const lastBusinessDate =
        businessDates.length > 0 ? businessDates[businessDates.length - 1] : null;

      let usedUntil: string | null = lastBusinessDate;
      if (latestIpcaRefDate && (!usedUntil || latestIpcaRefDate > usedUntil)) {
        usedUntil = latestIpcaRefDate;
      }

      if (businessDates.length === 0) {
        return buildResultFromFactors({
          invested,
          totalFactor,
          lastDayFactor: 1,
          usedRatesUntil: usedUntil,
          elapsedDays,
          isTaxExempt,
          daysToMaturity,
          maturityStatus,
        });
      }

      const ipcaPerBusinessDay = Math.pow(ipcaAccumulated, 1 / businessDates.length);
      const lastDayFactor = dailyPreFactor * ipcaPerBusinessDay;

      return buildResultFromFactors({
        invested,
        totalFactor,
        lastDayFactor,
        usedRatesUntil: usedUntil,
        elapsedDays,
        isTaxExempt,
        daysToMaturity,
        maturityStatus,
      });
    }
  }
}

export const calculateFixedIncomePosition = calculateFixedIncome;
