import assert from "node:assert/strict";

import { calculateFixedIncome } from "../src/lib/market/fixed-income-calc";
import { shouldRefreshQuote } from "../src/lib/market/market-hours";
import {
  classifyQuoteSymbol,
  FX_USDBRL_SYMBOL,
  normalizeAssetSymbol,
} from "../src/lib/market/symbols";
import type { MacroRatesCache, QuoteCacheRow } from "../src/types/database";

function makeCachedQuote(symbol: string, updatedAt: string): QuoteCacheRow {
  return {
    symbol,
    provider: "yahoo",
    currency: symbol.endsWith(".SA") || symbol === FX_USDBRL_SYMBOL ? "BRL" : "USD",
    price: 40,
    previous_close: 39.5,
    change_amount: 0.5,
    change_percent: 1.26,
    market_state: "REGULAR",
    updated_at: updatedAt,
  };
}

function assertAllFinite(result: ReturnType<typeof calculateFixedIncome>, label: string) {
  for (const key of [
    "grossBalance",
    "totalGain",
    "totalGainPercent",
    "dailyGain",
    "dailyGainPercent",
  ] as const) {
    assert.equal(
      Number.isFinite(result[key]),
      true,
      `[${label}] Campo '${key}' não é finito: ${String(result[key])}`,
    );
  }
}

// ---------------------------------------------------------------------------
// 1. Normalização e classificação de símbolos
// ---------------------------------------------------------------------------
{
  const petr = normalizeAssetSymbol(" petr4 ", "acao_br");
  assert.deepEqual(petr, { ticker: "PETR4", quoteSymbol: "PETR4.SA", currency: "BRL" });

  const fii = normalizeAssetSymbol("hglg11.sa", "fii");
  assert.deepEqual(fii, { ticker: "HGLG11", quoteSymbol: "HGLG11.SA", currency: "BRL" });

  const bdr = normalizeAssetSymbol("aapl34", "bdr");
  assert.deepEqual(bdr, { ticker: "AAPL34", quoteSymbol: "AAPL34.SA", currency: "BRL" });

  const brk = normalizeAssetSymbol(" brk.b ", "stock_us");
  assert.deepEqual(brk, { ticker: "BRK.B", quoteSymbol: "BRK-B", currency: "USD" });

  const voo = normalizeAssetSymbol("voo", "etf_us");
  assert.deepEqual(voo, { ticker: "VOO", quoteSymbol: "VOO", currency: "USD" });

  const btc = normalizeAssetSymbol(" btc ", "cripto");
  assert.deepEqual(btc, { ticker: "BTC", quoteSymbol: "BTCUSDT", currency: "USD" });

  const eth = normalizeAssetSymbol("eth-usd", "cripto");
  assert.deepEqual(eth, { ticker: "ETH", quoteSymbol: "ETHUSDT", currency: "USD" });

  const sol = normalizeAssetSymbol("SOLUSDT", "cripto");
  assert.deepEqual(sol, { ticker: "SOL", quoteSymbol: "SOLUSDT", currency: "USD" });

  const usdt = normalizeAssetSymbol("usdt", "cripto");
  assert.deepEqual(usdt, { ticker: "USDT", quoteSymbol: "USDTUSDT", currency: "USD" });

  assert.equal(classifyQuoteSymbol("PETR4.SA"), "b3");
  assert.equal(classifyQuoteSymbol("BRK-B"), "us");
  assert.equal(classifyQuoteSymbol("BTCUSDT"), "crypto");
  assert.equal(classifyQuoteSymbol("USDBRL=X"), "fx");
}

// ---------------------------------------------------------------------------
// 2. Regras de pregão e cache inteligente (`shouldRefreshQuote`)
// ---------------------------------------------------------------------------
{
  // Quarta-feira 2026-03-11 às 14:00 BRT (17:00 UTC) => B3 aberta
  const wedOpenBrt = new Date("2026-03-11T17:00:00Z");

  // Sem cache => true
  assert.equal(shouldRefreshQuote("PETR4.SA", null, false, wedOpenBrt), true);

  // Cache de 5 min atrás durante pregão => false (< 15 min)
  const cached5mAgo = makeCachedQuote("PETR4.SA", "2026-03-11T16:55:00Z");
  assert.equal(shouldRefreshQuote("PETR4.SA", cached5mAgo, false, wedOpenBrt), false);

  // Force === true ignora TTL => true
  assert.equal(shouldRefreshQuote("PETR4.SA", cached5mAgo, true, wedOpenBrt), true);

  // Cache de 20 min atrás durante pregão => true (>= 15 min)
  const cached20mAgo = makeCachedQuote("PETR4.SA", "2026-03-11T16:40:00Z");
  assert.equal(shouldRefreshQuote("PETR4.SA", cached20mAgo, false, wedOpenBrt), true);

  // Quarta-feira 2026-03-11 às 20:00 BRT (23:00 UTC) => B3 fechada (fechou às 18:20 BRT = 21:20 UTC)
  const wedNightBrt = new Date("2026-03-11T23:00:00Z");

  // Cache coletado às 17:00 BRT (20:00 UTC), ANTES do fechamento das 18:20 BRT => true (captura fechamento!)
  const cachedMidSession = makeCachedQuote("PETR4.SA", "2026-03-11T20:00:00Z");
  assert.equal(shouldRefreshQuote("PETR4.SA", cachedMidSession, false, wedNightBrt), true);

  // Cache coletado às 18:30 BRT (21:30 UTC), APÓS o fechamento das 18:20 BRT => false (100% cache à noite)
  const cachedAfterClose = makeCachedQuote("PETR4.SA", "2026-03-11T21:30:00Z");
  assert.equal(shouldRefreshQuote("PETR4.SA", cachedAfterClose, false, wedNightBrt), false);

  // Sábado 2026-03-14 às 15:00 UTC: cache de sexta após 18:20 BRT => false o fim de semana inteiro
  const satAfternoon = new Date("2026-03-14T15:00:00Z");
  const cachedFriAfterClose = makeCachedQuote("PETR4.SA", "2026-03-13T21:30:00Z");
  assert.equal(shouldRefreshQuote("PETR4.SA", cachedFriAfterClose, false, satAfternoon), false);

  // Cripto 24/7 no sábado: cache de 20 min atrás => true
  const btcCached20m = makeCachedQuote("BTCUSDT", "2026-03-14T14:35:00Z");
  assert.equal(shouldRefreshQuote("BTCUSDT", btcCached20m, false, satAfternoon), true);

  // US (EDT em março: 2026-03-11 é EDT UTC-4; fechamento 16:15 EDT = 20:15 UTC)
  const usAfterClose = new Date("2026-03-11T21:00:00Z");
  const aaplBeforeClose = makeCachedQuote("AAPL", "2026-03-11T19:50:00Z");
  const aaplAfterClose = makeCachedQuote("AAPL", "2026-03-11T20:20:00Z");
  assert.equal(shouldRefreshQuote("AAPL", aaplBeforeClose, false, usAfterClose), true);
  assert.equal(shouldRefreshQuote("AAPL", aaplAfterClose, false, usAfterClose), false);
}

// ---------------------------------------------------------------------------
// 3. Motor puro de Renda Fixa (`cdi`, `prefixado`, `ipca`, `selic`, `redeemed`)
// ---------------------------------------------------------------------------
{
  const sampleRates: MacroRatesCache[] = [
    // CDI diário (~0.05% a.d.)
    { series_code: 12, ref_date: "2026-01-05", rate_value: 0.05, updated_at: "2026-01-10T00:00:00Z" },
    { series_code: 12, ref_date: "2026-01-06", rate_value: 0.05, updated_at: "2026-01-10T00:00:00Z" },
    { series_code: 12, ref_date: "2026-01-07", rate_value: 0.05, updated_at: "2026-01-10T00:00:00Z" },
    { series_code: 12, ref_date: "2026-01-08", rate_value: 0.05, updated_at: "2026-01-10T00:00:00Z" },
    // Selic diária
    { series_code: 11, ref_date: "2026-01-05", rate_value: 0.052, updated_at: "2026-01-10T00:00:00Z" },
    { series_code: 11, ref_date: "2026-01-06", rate_value: 0.052, updated_at: "2026-01-10T00:00:00Z" },
    // Meta Selic anual (fallback)
    { series_code: 432, ref_date: "2026-01-05", rate_value: 14.25, updated_at: "2026-01-10T00:00:00Z" },
    // IPCA mensal
    { series_code: 433, ref_date: "2026-01-01", rate_value: 0.5, updated_at: "2026-02-10T00:00:00Z" },
    { series_code: 433, ref_date: "2026-02-01", rate_value: 0.6, updated_at: "2026-03-10T00:00:00Z" },
  ];

  // CDI 110%
  const cdiRes = calculateFixedIncome(
    {
      indexer: "cdi",
      rate: 110,
      invested_amount: 10_000,
      applied_at: "2026-01-05",
    },
    sampleRates,
    { asOfDate: "2026-01-09" },
  );
  assertAllFinite(cdiRes, "CDI 110%");
  assert.equal(cdiRes.grossBalance > 10_000, true);
  assert.equal(cdiRes.dailyGain > 0, true);
  assert.equal(cdiRes.usedRatesUntil, "2026-01-08");

  // Prefixado 12% a.a.
  const preRes = calculateFixedIncome(
    {
      indexer: "prefixado",
      rate: 12,
      invested_amount: 5_000,
      applied_at: "2026-01-05",
    },
    sampleRates,
    { asOfDate: "2026-01-09" },
  );
  assertAllFinite(preRes, "Prefixado 12%");
  assert.equal(preRes.grossBalance > 5_000, true);
  assert.equal(preRes.dailyGain > 0, true);

  // IPCA + 6.5% a.a. (aplicado no meio de janeiro com pró-rata)
  const ipcaRes = calculateFixedIncome(
    {
      indexer: "ipca",
      rate: 6.5,
      invested_amount: 10_000,
      applied_at: "2026-01-15",
    },
    sampleRates,
    { asOfDate: "2026-02-28" },
  );
  assertAllFinite(ipcaRes, "IPCA + 6.5%");
  assert.equal(ipcaRes.grossBalance > 10_000, true);
  assert.equal(ipcaRes.dailyGain > 0, true);

  // Selic com série 11
  const selicRes = calculateFixedIncome(
    {
      indexer: "selic",
      rate: 100,
      invested_amount: 8_000,
      applied_at: "2026-01-05",
    },
    sampleRates,
    { asOfDate: "2026-01-07" },
  );
  assertAllFinite(selicRes, "Selic série 11");
  assert.equal(selicRes.grossBalance > 8_000, true);

  // Selic com série 11 vazia => fallback automático para série 432 (Meta Selic / 252)
  const onlyTarget432 = sampleRates.filter((r) => Number(r.series_code) === 432);
  const selicFallbackRes = calculateFixedIncome(
    {
      indexer: "selic",
      rate: 100,
      invested_amount: 8_000,
      applied_at: "2026-01-05",
    },
    onlyTarget432,
    { asOfDate: "2026-01-09" },
  );
  assertAllFinite(selicFallbackRes, "Selic fallback 432");
  assert.equal(selicFallbackRes.grossBalance > 8_000, true);

  // Resgatado => trava no valor resgatado sem continuar rendendo
  const redeemedRes = calculateFixedIncome(
    {
      indexer: "cdi",
      rate: 100,
      invested_amount: 10_000,
      applied_at: "2025-01-02",
      status: "redeemed",
      redeemed_amount: 11_250,
      redeemed_at: "2026-01-08",
    },
    sampleRates,
    { asOfDate: "2026-06-01" },
  );
  assertAllFinite(redeemedRes, "Redeemed");
  assert.equal(redeemedRes.grossBalance, 11_250);
  assert.equal(redeemedRes.totalGain, 1_250);
  assert.equal(redeemedRes.totalGainPercent, 12.5);
  assert.equal(redeemedRes.dailyGain, 0);

  // Cache COMPLETAMENTE VAZIO => nenhum indexador pode produzir NaN ou Infinity!
  for (const indexer of ["cdi", "selic", "prefixado", "ipca"] as const) {
    const emptyCacheRes = calculateFixedIncome(
      {
        indexer,
        rate: 10,
        invested_amount: 1_000,
        applied_at: "2026-01-05",
      },
      [],
      { asOfDate: "2026-01-15" },
    );
    assertAllFinite(emptyCacheRes, `Cache vazio (${indexer})`);
  }
}

console.log("OK: todos os testes de símbolos, pregão/cache e renda fixa passaram!");
