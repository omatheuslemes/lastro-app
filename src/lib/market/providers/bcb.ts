import "server-only";

import type { BcbSeriesCode } from "@/types/database";

export const SUPPORTED_BCB_SERIES: readonly BcbSeriesCode[] = [12, 11, 433, 432] as const;

const DAILY_BCB_SERIES = new Set<BcbSeriesCode>([12, 11, 432]);
const REQUEST_TIMEOUT_MS = 8_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Blocos de no máximo 2 anos (~730 dias) para séries diárias no SGS do BCB. */
const MAX_DAILY_CHUNK_DAYS = 730;
const MIN_ALLOWED_YEAR = 2000;

export interface FetchedMacroRate {
  series_code: BcbSeriesCode;
  ref_date: string; // YYYY-MM-DD
  rate_value: number;
  updated_at: string;
}

export interface BcbFetchResult {
  ok: boolean;
  stale: boolean;
  rows: FetchedMacroRate[];
  error?: string;
}

interface BcbSgsRawPoint {
  data?: string;
  valor?: string;
}

function parseIsoDateToUtcNoon(isoDate: string): number | null {
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Math.max(MIN_ALLOWED_YEAR, Number(match[1]));
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day, 12, 0, 0);
}

function formatBrDateFromUtc(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function parseBrDateToIso(brDate: string): string | null {
  const match = brDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

function buildDateChunks(
  startMs: number,
  endMs: number,
  shouldChunk2Years: boolean,
): Array<{ dataInicial: string; dataFinal: string }> {
  if (startMs > endMs) {
    return [];
  }

  if (!shouldChunk2Years) {
    return [
      {
        dataInicial: formatBrDateFromUtc(startMs),
        dataFinal: formatBrDateFromUtc(endMs),
      },
    ];
  }

  const chunks: Array<{ dataInicial: string; dataFinal: string }> = [];
  const maxSpanMs = MAX_DAILY_CHUNK_DAYS * DAY_MS;
  let cursor = startMs;

  while (cursor <= endMs) {
    const chunkEnd = Math.min(endMs, cursor + maxSpanMs);
    chunks.push({
      dataInicial: formatBrDateFromUtc(cursor),
      dataFinal: formatBrDateFromUtc(chunkEnd),
    });
    cursor = chunkEnd + DAY_MS;
  }

  return chunks;
}

async function fetchBcbChunk(
  code: BcbSeriesCode,
  dataInicial: string,
  dataFinal: string,
  nowIso: string,
): Promise<FetchedMacroRate[]> {
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${dataInicial}&dataFinal=${dataFinal}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "LastroApp/1.0",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`BCB SGS ${code} respondeu HTTP ${response.status}.`);
  }

  const json = (await response.json()) as unknown;
  if (!Array.isArray(json)) {
    throw new Error(`Formato inesperado na resposta da série ${code} do BCB.`);
  }

  const parsed: FetchedMacroRate[] = [];
  for (const entry of json as BcbSgsRawPoint[]) {
    if (typeof entry?.data !== "string" || typeof entry?.valor !== "string") {
      continue;
    }
    const refDate = parseBrDateToIso(entry.data);
    const rateValue = Number(entry.valor.replace(",", "."));
    if (!refDate || !Number.isFinite(rateValue)) {
      continue;
    }
    parsed.push({
      series_code: code,
      ref_date: refDate,
      rate_value: rateValue,
      updated_at: nowIso,
    });
  }

  return parsed;
}

/**
 * Busca uma série individual do SGS/BCB respeitando blocos de até 2 anos para séries diárias.
 * Nunca lança erro não tratado.
 */
export async function fetchBcbSeries(
  code: BcbSeriesCode,
  options?: { startDate?: string; endDate?: string; now?: Date },
): Promise<BcbFetchResult> {
  try {
    const now = options?.now ?? new Date();
    const nowIso = now.toISOString();

    const endMs =
      (options?.endDate ? parseIsoDateToUtcNoon(options.endDate) : null) ??
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0);

    const defaultThreeYearsAgoMs = Date.UTC(
      now.getUTCFullYear() - 3,
      now.getUTCMonth(),
      now.getUTCDate(),
      12,
      0,
      0,
    );

    const requestedStartMs = options?.startDate ? parseIsoDateToUtcNoon(options.startDate) : null;
    let startMs =
      requestedStartMs !== null
        ? Math.min(requestedStartMs, defaultThreeYearsAgoMs)
        : defaultThreeYearsAgoMs;

    // Para IPCA mensal (433), recua ~35 dias extras para garantir o índice do mês de aplicação.
    if (code === 433) {
      startMs -= 35 * DAY_MS;
    }

    const chunks = buildDateChunks(startMs, endMs, DAILY_BCB_SERIES.has(code));
    const deduped = new Map<string, FetchedMacroRate>();

    for (const chunk of chunks) {
      const rows = await fetchBcbChunk(code, chunk.dataInicial, chunk.dataFinal, nowIso);
      for (const row of rows) {
        deduped.set(row.ref_date, row);
      }
    }

    return {
      ok: true,
      stale: false,
      rows: Array.from(deduped.values()),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Falha ao consultar API SGS do BCB.";
    return {
      ok: false,
      stale: true,
      rows: [],
      error: message,
    };
  }
}

/**
 * Busca todas as séries suportadas (`12`, `11`, `433`, `432`) em paralelo.
 * Nunca lança erro não tratado; caso alguma série falhe, sinaliza `stale: true`.
 */
export async function fetchAllBcbSeries(options?: {
  startDate?: string;
  endDate?: string;
  now?: Date;
}): Promise<BcbFetchResult> {
  try {
    const results = await Promise.all(
      SUPPORTED_BCB_SERIES.map((code) => fetchBcbSeries(code, options)),
    );

    const allRows: FetchedMacroRate[] = [];
    const errors: string[] = [];

    for (const res of results) {
      allRows.push(...res.rows);
      if (!res.ok && res.error) {
        errors.push(res.error);
      }
    }

    const anyFailed = errors.length > 0;
    const allFailed = errors.length === SUPPORTED_BCB_SERIES.length;

    return {
      ok: !allFailed,
      stale: anyFailed,
      rows: allRows,
      ...(anyFailed ? { error: errors.join(" | ") } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado ao consultar BCB.";
    return {
      ok: false,
      stale: true,
      rows: [],
      error: message,
    };
  }
}
