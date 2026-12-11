import { NextResponse, type NextRequest } from "next/server";

import { searchYahooTickers } from "@/lib/market/providers/yahoo";
import {
  searchLocalTickerCatalog,
  type TickerCatalogItem,
} from "@/lib/market/ticker-catalog";
import { createClient } from "@/lib/supabase/server";
import type { AssetClass } from "@/types/database";

export const runtime = "nodejs";

const VALID_ASSET_CLASSES = new Set<AssetClass>([
  "acao_br",
  "fii",
  "etf_br",
  "bdr",
  "stock_us",
  "etf_us",
  "cripto",
]);

const BINANCE_PRICES_URL = "https://data-api.binance.vision/api/v3/ticker/price";
const BINANCE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora em memória no servidor
const BINANCE_FETCH_TIMEOUT_MS = 4_000;
const LEVERAGED_TOKEN_SUFFIX_RE = /(UP|DOWN|BULL|BEAR)$/;
const MAX_RESULTS = 24;

let binanceUsdtBasesCache: { bases: string[]; expiresAt: number } | null = null;
let binanceInFlightPromise: Promise<string[]> | null = null;

async function getBinanceUsdtBaseSymbols(): Promise<string[]> {
  const now = Date.now();
  if (binanceUsdtBasesCache && binanceUsdtBasesCache.expiresAt > now) {
    return binanceUsdtBasesCache.bases;
  }

  if (binanceInFlightPromise) {
    return binanceInFlightPromise;
  }

  binanceInFlightPromise = (async () => {
    try {
      const response = await fetch(BINANCE_PRICES_URL, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(BINANCE_FETCH_TIMEOUT_MS),
        next: { revalidate: 3600 },
      });

      if (!response.ok) {
        return binanceUsdtBasesCache?.bases ?? [];
      }

      const payload = (await response.json()) as unknown;
      if (!Array.isArray(payload)) {
        return binanceUsdtBasesCache?.bases ?? [];
      }

      const uniqueBases = new Set<string>();
      for (const item of payload) {
        if (!item || typeof item !== "object") continue;
        const rawSymbol = (item as { symbol?: unknown }).symbol;
        if (typeof rawSymbol !== "string" || !rawSymbol.endsWith("USDT")) continue;
        const base = rawSymbol.slice(0, -4).toUpperCase();
        if (
          base.length < 2 ||
          base.length > 12 ||
          !/^[A-Z0-9]+$/.test(base) ||
          LEVERAGED_TOKEN_SUFFIX_RE.test(base)
        ) {
          continue;
        }
        uniqueBases.add(base);
      }

      const bases = Array.from(uniqueBases).sort();
      if (bases.length > 0) {
        binanceUsdtBasesCache = {
          bases,
          expiresAt: Date.now() + BINANCE_CACHE_TTL_MS,
        };
      }
      return bases;
    } catch {
      return binanceUsdtBasesCache?.bases ?? [];
    } finally {
      binanceInFlightPromise = null;
    }
  })();

  return binanceInFlightPromise;
}

async function searchCryptoRemote(query: string): Promise<TickerCatalogItem[]> {
  const cleaned = query
    .trim()
    .toUpperCase()
    .replace(/[-_/](USDT|USD)$/, "")
    .replace(/\s+/g, "");

  if (!cleaned) {
    return [];
  }

  const bases = await getBinanceUsdtBaseSymbols();
  if (bases.length === 0) {
    return [];
  }

  const exactAndPrefix: string[] = [];
  const contains: string[] = [];

  for (const base of bases) {
    if (base === cleaned) {
      exactAndPrefix.unshift(base);
    } else if (base.startsWith(cleaned)) {
      exactAndPrefix.push(base);
    } else if (cleaned.length >= 2 && base.includes(cleaned)) {
      contains.push(base);
    }
  }

  return [...exactAndPrefix, ...contains].slice(0, 16).map((base) => ({
    ticker: base,
    name: `${base} / USDT`,
    assetClass: "cripto",
  }));
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = request.nextUrl;
    const rawQuery = (searchParams.get("q") ?? "").trim().slice(0, 48);
    const rawAssetClass = (searchParams.get("assetClass") ?? "").trim() as AssetClass;

    if (!VALID_ASSET_CLASSES.has(rawAssetClass)) {
      return NextResponse.json(
        { error: "Informe um 'assetClass' válido." },
        { status: 400 },
      );
    }

    const localMatches = searchLocalTickerCatalog(rawAssetClass, rawQuery, MAX_RESULTS);

    if (!rawQuery) {
      return NextResponse.json({ items: localMatches }, { status: 200 });
    }

    const remoteMatches =
      rawAssetClass === "cripto"
        ? await searchCryptoRemote(rawQuery)
        : await searchYahooTickers(rawQuery, rawAssetClass);

    const merged: TickerCatalogItem[] = [];
    const seen = new Set<string>();

    for (const item of localMatches) {
      const key = item.ticker.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    for (const item of remoteMatches) {
      if (merged.length >= MAX_RESULTS) break;
      const key = item.ticker.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    return NextResponse.json({ items: merged }, { status: 200 });
  } catch {
    return NextResponse.json({ items: [] }, { status: 200 });
  }
}
