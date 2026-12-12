import assert from "node:assert/strict";
import fs from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { MacroRatesCache, QuoteCacheRow } from "../src/types/database";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");

interface ResolveContext {
  parentURL?: string;
}

type NextResolveFn = (specifier: string, context: ResolveContext) => unknown;

type RegisterHooksFn = (hooks: {
  resolve: (
    specifier: string,
    context: ResolveContext,
    nextResolve: NextResolveFn,
  ) => unknown;
}) => void;

const registerHooks = (
  nodeModule as unknown as { registerHooks?: RegisterHooksFn }
).registerHooks;

registerHooks?.({
  resolve(
    specifier: string,
    context: ResolveContext,
    nextResolve: NextResolveFn,
  ) {
    if (specifier.startsWith("@/")) {
      const mapped = path.join(PROJECT_ROOT, "src", specifier.slice(2));
      for (const candidate of [mapped, `${mapped}.ts`, `${mapped}.tsx`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolvedBase = path.resolve(parentDir, specifier);
      if (!fs.existsSync(resolvedBase)) {
        for (const ext of [".ts", ".tsx"]) {
          const withExt = `${resolvedBase}${ext}`;
          if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) {
            return nextResolve(pathToFileURL(withExt).href, context);
          }
        }
      }
    }

    return nextResolve(specifier, context);
  },
});

const {
  calculateFixedIncome,
  calculateFixedIncomeTaxes,
  calculateMaturityStatus,
} = await import("../src/lib/market/fixed-income-calc");
const { shouldRefreshQuote } = await import("../src/lib/market/market-hours");
const {
  classifyQuoteSymbol,
  FX_USDBRL_SYMBOL,
  normalizeAssetSymbol,
} = await import("../src/lib/market/symbols");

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
    "elapsedDays",
    "grossAmount",
    "grossYield",
    "iofRate",
    "iofAmount",
    "irRate",
    "irAmount",
    "totalTaxAmount",
    "netAmount",
    "netYield",
    "netGainPercent",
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

// ---------------------------------------------------------------------------
// 4. Renda Fixa Líquida (IOF Regressivo, IR Regressivo, Isentos e Vencimento)
// ---------------------------------------------------------------------------
{
  // Dia 15: IOF 50% (0.50) + IR 22,5% (0.225) sobre (rendimentoBruto - iof)
  const day15Tax = calculateFixedIncomeTaxes({
    investedAmount: 1_000,
    grossAmount: 1_100,
    elapsedDays: 15,
    isTaxExempt: false,
  });
  assert.equal(day15Tax.iofRate, 0.5);
  assert.equal(day15Tax.iofAmount, 50);
  assert.equal(day15Tax.irRate, 0.225);
  assert.equal(day15Tax.irAmount, 11.25);
  assert.equal(day15Tax.totalTaxAmount, 61.25);
  assert.equal(day15Tax.netAmount, 1_038.75);
  assert.equal(day15Tax.netYield, 38.75);

  // Dia 200: IOF 0% + IR 20% (0.20)
  const day200Tax = calculateFixedIncomeTaxes({
    investedAmount: 1_000,
    grossAmount: 1_200,
    elapsedDays: 200,
    isTaxExempt: false,
  });
  assert.equal(day200Tax.iofRate, 0);
  assert.equal(day200Tax.iofAmount, 0);
  assert.equal(day200Tax.irRate, 0.2);
  assert.equal(day200Tax.irAmount, 40);
  assert.equal(day200Tax.netAmount, 1_160);
  assert.equal(day200Tax.netYield, 160);

  // Dia 800: IOF 0% + IR 15% (0.15)
  const day800Tax = calculateFixedIncomeTaxes({
    investedAmount: 1_000,
    grossAmount: 1_300,
    elapsedDays: 800,
    isTaxExempt: false,
  });
  assert.equal(day800Tax.iofRate, 0);
  assert.equal(day800Tax.iofAmount, 0);
  assert.equal(day800Tax.irRate, 0.15);
  assert.equal(day800Tax.irAmount, 45);
  assert.equal(day800Tax.netAmount, 1_255);
  assert.equal(day800Tax.netYield, 255);

  // Título isento (LCI/LCA/CRI/CRA): is_tax_exempt = true => 0% IOF e 0% IR
  const exemptTax = calculateFixedIncomeTaxes({
    investedAmount: 1_000,
    grossAmount: 1_150,
    elapsedDays: 15,
    isTaxExempt: true,
  });
  assert.equal(exemptTax.iofRate, 0);
  assert.equal(exemptTax.iofAmount, 0);
  assert.equal(exemptTax.irRate, 0);
  assert.equal(exemptTax.irAmount, 0);
  assert.equal(exemptTax.totalTaxAmount, 0);
  assert.equal(exemptTax.netAmount, 1_150);
  assert.equal(exemptTax.netYield, 150);

  // Integração ponta a ponta em calculateFixedIncome (dias 15, 200, 800, isento e vencimento)
  const preDay15 = calculateFixedIncome(
    {
      indexer: "prefixado",
      rate: 12,
      invested_amount: 10_000,
      applied_at: "2026-01-01",
      maturity_at: "2026-01-30", // 14 dias após asOfDate => soon
      is_tax_exempt: false,
    },
    [],
    { asOfDate: "2026-01-16" },
  );
  assertAllFinite(preDay15, "Prefixado dia 15");
  assert.equal(preDay15.elapsedDays, 15);
  assert.equal(preDay15.iofRate, 0.5);
  assert.equal(preDay15.irRate, 0.225);
  assert.equal(preDay15.netAmount < preDay15.grossAmount, true);
  assert.equal(preDay15.daysToMaturity, 14);
  assert.equal(preDay15.maturityStatus, "soon");

  const preDay200 = calculateFixedIncome(
    {
      indexer: "prefixado",
      rate: 12,
      invested_amount: 10_000,
      applied_at: "2026-01-01",
      maturity_at: "2027-01-01",
      is_tax_exempt: false,
    },
    [],
    { asOfDate: "2026-07-20" }, // 200 dias corridos
  );
  assertAllFinite(preDay200, "Prefixado dia 200");
  assert.equal(preDay200.elapsedDays, 200);
  assert.equal(preDay200.iofRate, 0);
  assert.equal(preDay200.irRate, 0.2);
  assert.equal(preDay200.maturityStatus, "ok");

  const preDay800 = calculateFixedIncome(
    {
      indexer: "prefixado",
      rate: 12,
      invested_amount: 10_000,
      applied_at: "2024-01-01",
      is_tax_exempt: false,
    },
    [],
    { asOfDate: "2026-03-11" }, // 800 dias corridos
  );
  assertAllFinite(preDay800, "Prefixado dia 800");
  assert.equal(preDay800.elapsedDays, 800);
  assert.equal(preDay800.iofRate, 0);
  assert.equal(preDay800.irRate, 0.15);
  assert.equal(preDay800.daysToMaturity, null);
  assert.equal(preDay800.maturityStatus, "ok");

  const lciExempt = calculateFixedIncome(
    {
      indexer: "prefixado",
      rate: 12,
      invested_amount: 10_000,
      applied_at: "2026-01-01",
      is_tax_exempt: true,
    },
    [],
    { asOfDate: "2026-01-16" },
  );
  assertAllFinite(lciExempt, "LCI Isenta dia 15");
  assert.equal(lciExempt.iofRate, 0);
  assert.equal(lciExempt.irRate, 0);
  assert.equal(lciExempt.totalTaxAmount, 0);
  assert.equal(lciExempt.netAmount, lciExempt.grossAmount);

  assert.deepEqual(calculateMaturityStatus("2026-05-01", "2026-05-05"), {
    daysToMaturity: -4,
    maturityStatus: "expired",
  });
  assert.deepEqual(calculateMaturityStatus("2026-05-30", "2026-05-01"), {
    daysToMaturity: 29,
    maturityStatus: "soon",
  });
  assert.deepEqual(calculateMaturityStatus("2026-07-01", "2026-05-01"), {
    daysToMaturity: 61,
    maturityStatus: "ok",
  });
}

console.log(
  "OK: todos os testes de símbolos, pregão/cache, renda fixa líquida (IOF/IR/Isentos) e vencimento passaram!",
);
