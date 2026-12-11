import type {
  FixedIncomeAsset,
  FixedIncomeIndexer,
  FixedIncomeStatus,
  MacroRatesCache,
} from "@/types/database";

const BUSINESS_DAYS_PER_YEAR = 252;
const DAY_MS = 24 * 60 * 60 * 1000;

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
  status?: FixedIncomeStatus | string | null;
  redeemed_amount?: number | null;
  redeemed_at?: string | null;
};

export interface FixedIncomeCalcResult {
  grossBalance: number;
  totalGain: number;
  totalGainPercent: number;
  dailyGain: number;
  dailyGainPercent: number;
  usedRatesUntil: string | null;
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
  return Math.round((value + Number.EPSILON) * factor) / factor;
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

function buildResultFromFactors(
  invested: number,
  totalFactor: number,
  lastDayFactor: number,
  usedRatesUntil: string | null,
): FixedIncomeCalcResult {
  const safeTotalFactor = Number.isFinite(totalFactor) && totalFactor >= 0 ? totalFactor : 1;
  const safeLastFactor = Number.isFinite(lastDayFactor) && lastDayFactor > 0 ? lastDayFactor : 1;

  const rawGross = invested * safeTotalFactor;
  const rawTotalGain = rawGross - invested;
  const rawTotalGainPct = invested > 0 ? (rawTotalGain / invested) * 100 : 0;

  const prevBalance = safeLastFactor > 0 ? rawGross / safeLastFactor : rawGross;
  const rawDailyGain = usedRatesUntil ? rawGross - prevBalance : 0;
  const rawDailyGainPct =
    usedRatesUntil && prevBalance > 0 ? ((rawGross / prevBalance) - 1) * 100 : 0;

  return {
    grossBalance: roundSafe(rawGross),
    totalGain: roundSafe(rawTotalGain),
    totalGainPercent: roundSafe(rawTotalGainPct),
    dailyGain: roundSafe(rawDailyGain),
    dailyGainPercent: roundSafe(rawDailyGainPct),
    usedRatesUntil,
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
 * Motor puro de cálculo de Renda Fixa (`cdi`, `selic`, `prefixado`, `ipca`).
 * Nunca produz `NaN` ou `Infinity`, mesmo com cache parcial ou vazio.
 */
export function calculateFixedIncome(
  asset: FixedIncomeCalcInput,
  macroRates: readonly MacroRatesCache[],
  options?: { asOfDate?: string },
): FixedIncomeCalcResult {
  const invested = Math.max(0, safeFinite(asset.invested_amount, 0));
  const rate = safeFinite(asset.rate, 0);

  if (invested <= 0) {
    return {
      grossBalance: 0,
      totalGain: 0,
      totalGainPercent: 0,
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: null,
    };
  }

  // Regra 1: Título já resgatado não continua rendendo.
  if (asset.status === "redeemed" && asset.redeemed_amount !== null && asset.redeemed_amount !== undefined) {
    const redeemed = Math.max(0, safeFinite(asset.redeemed_amount, invested));
    const totalGain = redeemed - invested;
    const totalGainPercent = invested > 0 ? (totalGain / invested) * 100 : 0;

    return {
      grossBalance: roundSafe(redeemed),
      totalGain: roundSafe(totalGain),
      totalGainPercent: roundSafe(totalGainPercent),
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: normalizeIsoDate(asset.redeemed_at),
    };
  }

  const appliedDate = normalizeIsoDate(asset.applied_at);
  const rawAsOfDate = normalizeIsoDate(options?.asOfDate) ?? getTodayIsoInSaoPaulo();
  const maturityDate = normalizeIsoDate(asset.maturity_at ?? asset.maturity_date);
  const effectiveEndDate =
    maturityDate && maturityDate < rawAsOfDate ? maturityDate : rawAsOfDate;

  if (!appliedDate || appliedDate >= effectiveEndDate) {
    return {
      grossBalance: roundSafe(invested),
      totalGain: 0,
      totalGainPercent: 0,
      dailyGain: 0,
      dailyGainPercent: 0,
      usedRatesUntil: null,
    };
  }

  const series = indexMacroRates(macroRates);
  const indexer: FixedIncomeIndexer = asset.indexer;

  switch (indexer) {
    case "cdi": {
      const points = series.cdiDaily.filter(
        (p) => p.refDate >= appliedDate && p.refDate <= effectiveEndDate,
      );
      if (points.length === 0) {
        return buildResultFromFactors(invested, 1, 1, null);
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
      return buildResultFromFactors(invested, totalFactor, lastDayFactor, usedUntil);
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
        return buildResultFromFactors(invested, totalFactor, lastDayFactor, usedUntil);
      }

      // Fallback para série 432 (Meta Selic % a.a. convertida para 252 dias úteis).
      if (series.selicTargetAnnual.length === 0) {
        return buildResultFromFactors(invested, 1, 1, null);
      }

      const cdiBusinessDates = series.cdiDaily
        .filter((p) => p.refDate > appliedDate && p.refDate <= effectiveEndDate)
        .map((p) => p.refDate);
      const businessDates =
        cdiBusinessDates.length > 0
          ? cdiBusinessDates
          : listWeekdaysAfter(appliedDate, effectiveEndDate);

      if (businessDates.length === 0) {
        return buildResultFromFactors(invested, 1, 1, null);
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
      return buildResultFromFactors(invested, totalFactor, lastDayFactor, usedUntil);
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
        return buildResultFromFactors(invested, 1, 1, null);
      }

      const dailyPreFactor = Math.pow(Math.max(0, 1 + rate / 100), 1 / BUSINESS_DAYS_PER_YEAR);
      const totalFactor = Math.pow(dailyPreFactor, businessDates.length);
      const usedUntil = businessDates[businessDates.length - 1];

      return buildResultFromFactors(invested, totalFactor, dailyPreFactor, usedUntil);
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
        return buildResultFromFactors(invested, totalFactor, 1, usedUntil);
      }

      const ipcaPerBusinessDay = Math.pow(ipcaAccumulated, 1 / businessDates.length);
      const lastDayFactor = dailyPreFactor * ipcaPerBusinessDay;

      return buildResultFromFactors(invested, totalFactor, lastDayFactor, usedUntil);
    }
  }
}

export const calculateFixedIncomePosition = calculateFixedIncome;
