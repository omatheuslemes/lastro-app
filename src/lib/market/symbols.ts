import type { AssetClass, Currency } from "@/types/database";

export type MarketSegment = "b3" | "us" | "crypto" | "fx";

export interface NormalizedAssetSymbol {
  ticker: string;
  quoteSymbol: string;
  currency: Currency;
}

const STABLECOIN_TICKERS = new Set([
  "USDT",
  "USDC",
  "BUSD",
  "FDUSD",
  "TUSD",
  "PYUSD",
  "USDD",
  "LUSD",
  "SUSD",
]);

export const FX_USDBRL_SYMBOL = "USDBRL=X";

function extractCryptoBase(rawUpper: string): string {
  // Ex.: "BTC-USD", "BTC/USDT", "ETH_USD"
  const separatedMatch = rawUpper.match(/^([A-Z0-9]+)[-_/](USDT|USD)$/);
  if (separatedMatch) {
    return separatedMatch[1];
  }

  // Preserva stablecoins caso o usuário digite "USDT" ou "USDC" diretamente
  if (STABLECOIN_TICKERS.has(rawUpper)) {
    return rawUpper;
  }

  if (rawUpper.length > 4 && rawUpper.endsWith("USDT")) {
    return rawUpper.slice(0, -4);
  }

  if (rawUpper.length > 3 && rawUpper.endsWith("USD")) {
    return rawUpper.slice(0, -3);
  }

  return rawUpper;
}

/**
 * Normaliza o ticker digitado pelo usuário para o formato canônico de exibição (`ticker`),
 * o símbolo de consulta no provedor (`quoteSymbol`) e a moeda base (`currency`).
 */
export function normalizeAssetSymbol(
  ticker: string,
  assetClass: AssetClass,
): NormalizedAssetSymbol {
  const cleaned = ticker.trim().toUpperCase().replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Informe um código de ativo válido.");
  }

  switch (assetClass) {
    case "acao_br":
    case "fii":
    case "etf_br":
    case "bdr": {
      const baseTicker = cleaned.endsWith(".SA") ? cleaned.slice(0, -3) : cleaned;
      if (!baseTicker) {
        throw new Error("Informe um código B3 válido.");
      }
      return {
        ticker: baseTicker,
        quoteSymbol: `${baseTicker}.SA`,
        currency: "BRL",
      };
    }

    case "stock_us":
    case "etf_us": {
      return {
        ticker: cleaned,
        quoteSymbol: cleaned.replace(/\./g, "-"),
        currency: "USD",
      };
    }

    case "cripto": {
      const base = extractCryptoBase(cleaned);
      if (!base) {
        throw new Error("Informe um código de criptoativo válido.");
      }
      return {
        ticker: base,
        quoteSymbol: `${base}USDT`,
        currency: "USD",
      };
    }
  }
}

/**
 * Classifica um `quoteSymbol` normalizado de acordo com o mercado/pregão.
 */
export function classifyQuoteSymbol(symbol: string): MarketSegment {
  const normalized = symbol.trim().toUpperCase();

  if (normalized === FX_USDBRL_SYMBOL || normalized.endsWith("=X")) {
    return "fx";
  }
  if (normalized.endsWith(".SA")) {
    return "b3";
  }
  if (normalized.endsWith("USDT")) {
    return "crypto";
  }
  return "us";
}
