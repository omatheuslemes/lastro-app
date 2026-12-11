import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { fetchAllBcbSeries } from "./providers/bcb";

const MACRO_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const UPSERT_CHUNK_SIZE = 1_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SyncMacroRatesResult {
  synced: boolean;
  latestCdiDate: string | null;
  latestIpcaDate: string | null;
  stale: boolean;
  error?: string;
}

async function readLatestSeriesDates(supabaseAdmin: ReturnType<typeof createAdminClient>) {
  const [cdiRes, ipcaRes] = await Promise.all([
    supabaseAdmin
      .from("macro_rates_cache")
      .select("ref_date")
      .eq("series_code", 12)
      .order("ref_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from("macro_rates_cache")
      .select("ref_date")
      .eq("series_code", 433)
      .order("ref_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    latestCdiDate: cdiRes.data?.ref_date ?? null,
    latestIpcaDate: ipcaRes.data?.ref_date ?? null,
  };
}

function needsHistoricalBackfill(
  earliestCachedDate: string | null,
  requestedStartDate?: string,
): boolean {
  if (!requestedStartDate) return false;
  if (!earliestCachedDate) return true;

  const earliestMs = Date.parse(`${earliestCachedDate}T12:00:00Z`);
  const requestedMs = Date.parse(`${requestedStartDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(earliestMs) || Number.isNaN(requestedMs)) {
    return false;
  }

  // Margem de 7 dias para acomodar fins de semana/feriados na primeira data útil do CDI.
  return requestedMs + 7 * DAY_MS < earliestMs;
}

/**
 * Sincroniza as séries `12` (CDI), `11` (Selic diária), `433` (IPCA) e `432` (Meta Selic)
 * do SGS/BCB em `macro_rates_cache`, respeitando cache de 12h quando `force === false`.
 */
export async function syncMacroRates(params?: {
  force?: boolean;
  startDate?: string;
  now?: Date;
}): Promise<SyncMacroRatesResult> {
  const force = params?.force ?? false;
  const startDate = params?.startDate;
  const now = params?.now ?? new Date();

  const supabaseAdmin = createAdminClient();

  try {
    if (!force) {
      const [latestUpdateRes, earliestCdiRes] = await Promise.all([
        supabaseAdmin
          .from("macro_rates_cache")
          .select("updated_at")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from("macro_rates_cache")
          .select("ref_date")
          .eq("series_code", 12)
          .order("ref_date", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);

      const latestUpdatedAt = latestUpdateRes.data?.updated_at ?? null;
      const earliestCdiDate = earliestCdiRes.data?.ref_date ?? null;

      if (latestUpdatedAt) {
        const ageMs = now.getTime() - Date.parse(latestUpdatedAt);
        const backfillRequired = needsHistoricalBackfill(earliestCdiDate, startDate);

        if (!Number.isNaN(ageMs) && ageMs < MACRO_CACHE_TTL_MS && !backfillRequired) {
          const { latestCdiDate, latestIpcaDate } = await readLatestSeriesDates(supabaseAdmin);
          return {
            synced: false,
            latestCdiDate,
            latestIpcaDate,
            stale: false,
          };
        }
      }
    }

    const bcbResult = await fetchAllBcbSeries({ startDate, now });

    if (bcbResult.rows.length > 0) {
      for (let i = 0; i < bcbResult.rows.length; i += UPSERT_CHUNK_SIZE) {
        const chunk = bcbResult.rows.slice(i, i + UPSERT_CHUNK_SIZE);
        const { error: upsertError } = await supabaseAdmin
          .from("macro_rates_cache")
          .upsert(chunk, { onConflict: "series_code,ref_date" });

        if (upsertError) {
          const { latestCdiDate, latestIpcaDate } = await readLatestSeriesDates(supabaseAdmin);
          return {
            synced: false,
            latestCdiDate,
            latestIpcaDate,
            stale: true,
            error: "Não foi possível gravar taxas do BCB no cache.",
          };
        }
      }
    }

    const { latestCdiDate, latestIpcaDate } = await readLatestSeriesDates(supabaseAdmin);

    return {
      synced: bcbResult.rows.length > 0,
      latestCdiDate,
      latestIpcaDate,
      stale: bcbResult.stale,
      ...(bcbResult.error ? { error: bcbResult.error } : {}),
    };
  } catch {
    const { latestCdiDate, latestIpcaDate } = await readLatestSeriesDates(supabaseAdmin).catch(
      () => ({ latestCdiDate: null, latestIpcaDate: null }),
    );
    return {
      synced: false,
      latestCdiDate,
      latestIpcaDate,
      stale: true,
      error: "Serviço do Banco Central temporariamente indisponível.",
    };
  }
}
