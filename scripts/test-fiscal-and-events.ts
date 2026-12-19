import assert from "node:assert/strict";
import fs from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
  previewCorporateEvent,
  reconstructPositionTimeline,
} = await import("../src/lib/portfolio/corporate-events");

const {
  calculateAnnualTaxReport,
  calculateMonthBrazilStockSalesBrl,
} = await import("../src/lib/fiscal/irpf-engine");

const {
  isVpStale90Days,
  normalizeChecklistState,
} = await import("../src/lib/portfolio/ritual-checklist");

function assertFiniteDeep(value: unknown, label: string) {
  if (typeof value === "number") {
    assert.equal(Number.isFinite(value), true, `[${label}] número não finito: ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertFiniteDeep(item, `${label}[${idx}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      assertFiniteDeep(entry, `${label}.${key}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Desdobramento 1 -> 10: 10 cotas a R$ 100 -> 100 cotas a R$ 10, custo R$ 1.000
// ---------------------------------------------------------------------------
{
  const result = reconstructPositionTimeline(
    [
      {
        id: "tx-buy-1",
        type: "buy",
        quantity: 10,
        unit_price: 100,
        fees: 0,
        executed_at: "2026-03-10T12:00:00.000Z",
      },
    ],
    [
      {
        id: "ev-split-1",
        event_type: "split",
        ratio_from: 1,
        ratio_to: 10,
        event_date: "2026-06-15",
      },
    ],
    { assetClass: "fii" },
  );

  assertFiniteDeep(result, "split 1->10");
  assert.equal(result.quantity, 100);
  assert.equal(result.averagePrice, 10);
  assert.equal(result.totalInvested, 1_000);
  assert.equal(result.fractionalRemainder, 0);
  assert.equal(result.fractionalWarning, null);
}

// ---------------------------------------------------------------------------
// 2. Grupamento 10 -> 1: 100 cotas a R$ 10 -> 10 cotas a R$ 100, custo R$ 1.000
//    + fração residual em FII (15 cotas 10 -> 1 => 1.5)
// ---------------------------------------------------------------------------
{
  const result = reconstructPositionTimeline(
    [
      {
        id: "tx-buy-2",
        type: "buy",
        quantity: 100,
        unit_price: 10,
        fees: 0,
        executed_at: "2026-03-10T12:00:00.000Z",
      },
    ],
    [
      {
        id: "ev-inplit-1",
        event_type: "inplit",
        ratio_from: 10,
        ratio_to: 1,
        event_date: "2026-06-15",
      },
    ],
    { assetClass: "acao_br" },
  );

  assertFiniteDeep(result, "inplit 10->1 exato");
  assert.equal(result.quantity, 10);
  assert.equal(result.averagePrice, 100);
  assert.equal(result.totalInvested, 1_000);
  assert.equal(result.fractionalRemainder, 0);

  const frac = reconstructPositionTimeline(
    [
      {
        id: "tx-buy-frac",
        type: "buy",
        quantity: 15,
        unit_price: 10,
        fees: 0,
        executed_at: "2026-03-10T12:00:00.000Z",
      },
    ],
    [
      {
        id: "ev-inplit-frac",
        event_type: "inplit",
        ratio_from: 10,
        ratio_to: 1,
        event_date: "2026-06-15",
      },
    ],
    { assetClass: "fii" },
  );

  assertFiniteDeep(frac, "inplit 10->1 fracionário");
  assert.equal(frac.quantity, 1.5);
  assert.equal(frac.averagePrice, 100);
  assert.equal(frac.totalInvested, 150);
  assert.equal(frac.fractionalRemainder, 0.5);
  assert.ok(frac.fractionalWarning && frac.fractionalWarning.includes("0,5"));

  const preview = previewCorporateEvent({
    currentQuantity: 15,
    currentAveragePrice: 10,
    ratioFrom: 10,
    ratioTo: 1,
    assetClass: "fii",
  });
  assertFiniteDeep(preview, "preview inplit");
  assert.equal(preview.valid, true);
  assert.equal(preview.quantityAfter, 1.5);
  assert.equal(preview.totalInvested, 150);
}

// ---------------------------------------------------------------------------
// 3. Posição histórica em 31/12/2026 NÃO é distorcida por split em 2027-02-01
// ---------------------------------------------------------------------------
{
  const transactions = [
    {
      id: "tx-2026",
      ticker: "KNSC11",
      asset_class: "fii" as const,
      type: "buy" as const,
      quantity: 10,
      unit_price: 100,
      fees: 0,
      executed_at: "2026-04-01T12:00:00.000Z",
    },
  ];
  const corporateEvents = [
    {
      id: "ev-2027",
      ticker: "KNSC11",
      asset_class: "fii" as const,
      event_type: "split" as const,
      ratio_from: 1,
      ratio_to: 10,
      event_date: "2027-02-01",
    },
  ];

  const report2026 = calculateAnnualTaxReport({
    year: 2026,
    transactions,
    corporateEvents,
    fixedIncomeAssets: [],
    dividends: [],
  });
  assertFiniteDeep(report2026, "IRPF 2026");
  assert.equal(report2026.variablePositions.length, 1);
  assert.equal(report2026.variablePositions[0].quantity, 10);
  assert.equal(report2026.variablePositions[0].averagePrice, 100);
  assert.equal(report2026.variablePositions[0].totalCost, 1_000);
  assert.equal(
    report2026.variablePositions[0].discriminationText.includes("10 COTAS DE KNSC11"),
    true,
  );
  assert.equal(
    report2026.variablePositions[0].discriminationText.includes("\u00A0"),
    false,
  );

  const report2027 = calculateAnnualTaxReport({
    year: 2027,
    transactions,
    corporateEvents,
    fixedIncomeAssets: [],
    dividends: [],
  });
  assertFiniteDeep(report2027, "IRPF 2027");
  assert.equal(report2027.variablePositions[0].quantity, 100);
  assert.equal(report2027.variablePositions[0].averagePrice, 10);
  assert.equal(report2027.variablePositions[0].totalCost, 1_000);
}

// ---------------------------------------------------------------------------
// 4. FII: prejuízo de jan (-R$ 300) compensa lucro de fev (+R$ 500)
//    => base tributável R$ 200, DARF 20% = R$ 40,00
// ---------------------------------------------------------------------------
{
  const report = calculateAnnualTaxReport({
    year: 2026,
    transactions: [
      // Compra 200 cotas a R$ 100
      {
        id: "fii-buy",
        ticker: "HGLG11",
        asset_class: "fii",
        type: "buy",
        quantity: 200,
        unit_price: 100,
        fees: 0,
        executed_at: "2025-11-10T12:00:00.000Z",
      },
      // Venda jan: 100 cotas a R$ 97 => prejuízo -R$ 300
      {
        id: "fii-sell-jan",
        ticker: "HGLG11",
        asset_class: "fii",
        type: "sell",
        quantity: 100,
        unit_price: 97,
        fees: 0,
        executed_at: "2026-01-15T12:00:00.000Z",
      },
      // Venda fev: 100 cotas a R$ 105 => lucro +R$ 500
      {
        id: "fii-sell-feb",
        ticker: "HGLG11",
        asset_class: "fii",
        type: "sell",
        quantity: 100,
        unit_price: 105,
        fees: 0,
        executed_at: "2026-02-18T12:00:00.000Z",
      },
    ],
    corporateEvents: [],
    fixedIncomeAssets: [],
    dividends: [],
  });

  assertFiniteDeep(report, "FII DARF compensação");
  assert.equal(report.fiiMonthlySales.length, 2);

  const jan = report.fiiMonthlySales[0];
  const feb = report.fiiMonthlySales[1];
  assert.equal(jan.monthKey, "2026-01");
  assert.equal(jan.netResultBrl, -300);
  assert.equal(jan.estimatedDarfBrl, 0);
  assert.equal(jan.accumulatedLossAfterBrl, 300);

  assert.equal(feb.monthKey, "2026-02");
  assert.equal(feb.netResultBrl, 500);
  assert.equal(feb.lossCompensatedBrl, 300);
  assert.equal(feb.taxableBaseBrl, 200);
  assert.equal(feb.estimatedDarfBrl, 40);
  assert.equal(feb.darfCode, "6015");
  assert.equal(report.endingAccumulatedFiiLossBrl, 0);
  assert.equal(report.totalFiiDarfBrl, 40);
}

// ---------------------------------------------------------------------------
// 5. Ações BR: mês com R$ 18.000 vendidos -> Isento (<= R$ 20k)
//              mês com R$ 25.000 vendidos -> tributado a 15%
// ---------------------------------------------------------------------------
{
  const stockTransactions = [
    // Compra 1000 PETR4 a R$ 30 (custo R$ 30.000)
    {
      id: "st-buy-1",
      ticker: "PETR4",
      asset_class: "acao_br" as const,
      type: "buy" as const,
      quantity: 1000,
      unit_price: 30,
      fees: 0,
      executed_at: "2025-10-05T12:00:00.000Z",
    },
    // Março: venda 450 ações a R$ 40 = R$ 18.000 (lucro R$ 4.500) -> ISENTO
    {
      id: "st-sell-mar",
      ticker: "PETR4",
      asset_class: "acao_br" as const,
      type: "sell" as const,
      quantity: 450,
      unit_price: 40,
      fees: 0,
      executed_at: "2026-03-12T12:00:00.000Z",
    },
    // Abril: venda 500 ações a R$ 50 = R$ 25.000 (lucro R$ 10.000) -> DARF 15% = R$ 1.500
    {
      id: "st-sell-apr",
      ticker: "PETR4",
      asset_class: "acao_br" as const,
      type: "sell" as const,
      quantity: 500,
      unit_price: 50,
      fees: 0,
      executed_at: "2026-04-20T12:00:00.000Z",
    },
  ];

  const report = calculateAnnualTaxReport({
    year: 2026,
    transactions: stockTransactions,
    corporateEvents: [],
    fixedIncomeAssets: [],
    dividends: [],
  });

  assertFiniteDeep(report, "Ações BR regra 20k");
  assert.equal(report.stockBrMonthlySales.length, 2);

  const mar = report.stockBrMonthlySales[0];
  assert.equal(mar.monthKey, "2026-03");
  assert.equal(mar.totalSoldBrl, 18_000);
  assert.equal(mar.netResultBrl, 4_500);
  assert.equal(mar.aboveExemptionLimit, false);
  assert.equal(mar.isExempt, true);
  assert.equal(mar.estimatedDarfBrl, 0);

  const apr = report.stockBrMonthlySales[1];
  assert.equal(apr.monthKey, "2026-04");
  assert.equal(apr.totalSoldBrl, 25_000);
  assert.equal(apr.netResultBrl, 10_000);
  assert.equal(apr.aboveExemptionLimit, true);
  assert.equal(apr.isExempt, false);
  assert.equal(apr.taxableBaseBrl, 10_000);
  assert.equal(apr.estimatedDarfBrl, 1_500);

  assert.equal(calculateMonthBrazilStockSalesBrl(stockTransactions, "2026-03"), 18_000);
  assert.equal(calculateMonthBrazilStockSalesBrl(stockTransactions, "2026-04"), 25_000);
}

// ---------------------------------------------------------------------------
// 6. Proventos (Isentos vs JCP) + Renda Fixa em 31/12
// ---------------------------------------------------------------------------
{
  const report = calculateAnnualTaxReport({
    year: 2026,
    transactions: [],
    corporateEvents: [],
    fixedIncomeAssets: [
      {
        id: "fi-active",
        name: "CDB Liquidez Diária",
        issuer: "Itaú",
        invested_amount: 5_000,
        applied_at: "2026-02-01",
        is_tax_exempt: false,
        status: "active",
      },
      {
        id: "fi-redeemed-2027",
        name: "LCI Banco X",
        issuer: "Banco X",
        invested_amount: 3_000,
        applied_at: "2025-05-10",
        is_tax_exempt: true,
        status: "redeemed",
        redeemed_at: "2027-01-15",
      },
      {
        id: "fi-redeemed-2026",
        name: "CDB Antigo",
        issuer: "Banco Y",
        invested_amount: 2_000,
        applied_at: "2025-01-10",
        is_tax_exempt: false,
        status: "redeemed",
        redeemed_at: "2026-10-01",
      },
      {
        id: "fi-future-2027",
        name: "CDB Futuro",
        issuer: "Banco Z",
        invested_amount: 1_000,
        applied_at: "2027-01-05",
        is_tax_exempt: false,
        status: "active",
      },
    ],
    dividends: [
      {
        ticker: "KNSC11",
        dividend_type: "rendimento_fii",
        status: "confirmed",
        payment_date: "2026-03-13",
        total_net_amount: 120,
        currency: "BRL",
      },
      {
        ticker: "PETR4",
        dividend_type: "dividendo",
        status: "confirmed",
        payment_date: "2026-05-20",
        total_net_amount: 200,
        currency: "BRL",
      },
      {
        ticker: "ITUB4",
        dividend_type: "jcp",
        status: "confirmed",
        payment_date: "2026-07-01",
        total_net_amount: 85,
        currency: "BRL",
      },
      {
        ticker: "ITUB4",
        dividend_type: "jcp",
        status: "pending_confirmation",
        payment_date: "2026-08-01",
        total_net_amount: 50,
        currency: "BRL",
      },
      {
        ticker: "KNSC11",
        dividend_type: "rendimento_fii",
        status: "confirmed",
        payment_date: "2027-01-13",
        total_net_amount: 99,
        currency: "BRL",
      },
    ],
  });

  assertFiniteDeep(report, "Proventos e RF");
  assert.equal(report.fixedIncomePositions.length, 2);
  assert.equal(report.totalFixedIncomeCostBrl, 8_000);
  assert.equal(report.totalExemptDividendsBrl, 320);
  assert.equal(report.totalJcpDividendsBrl, 85);
  assert.equal(report.totalDividendsBrl, 405);
}

// ---------------------------------------------------------------------------
// 7. Checklist reset automático (mês/trimestre) + Alerta VP > 90 dias
// ---------------------------------------------------------------------------
{
  const saved = {
    monthlyPeriod: "2026-11",
    monthlyCompleted: ["m1-check-dividends-cash", "m2-validate-pvp-i10"],
    quarterlyPeriod: "2026-Q4",
    quarterlyCompleted: ["q1-read-report-fnet"],
  };

  // Mesmo trimestre (Q4), novo mês (dez/2026) -> reseta mensal e mantém trimestral
  const dec = normalizeChecklistState(saved, "2026-12-10");
  assert.equal(dec.monthlyPeriod, "2026-12");
  assert.equal(dec.monthlyCompleted.length, 0);
  assert.equal(dec.quarterlyPeriod, "2026-Q4");
  assert.deepEqual(dec.quarterlyCompleted, ["q1-read-report-fnet"]);

  // Novo ano e trimestre (jan/2027, Q1) -> reseta ambos
  const jan2027 = normalizeChecklistState(saved, "2027-01-05");
  assert.equal(jan2027.monthlyPeriod, "2027-01");
  assert.equal(jan2027.quarterlyPeriod, "2027-Q1");
  assert.equal(jan2027.monthlyCompleted.length, 0);
  assert.equal(jan2027.quarterlyCompleted.length, 0);

  // Alerta de VP > 90 dias
  assert.equal(isVpStale90Days("2026-09-22T12:00:00.000Z", "2026-12-19"), false); // 88d
  assert.equal(isVpStale90Days("2026-09-18T12:00:00.000Z", "2026-12-19"), true); // 92d
  assert.equal(isVpStale90Days(null, "2026-12-19"), false);
  assert.equal(isVpStale90Days("invalid-date", "2026-12-19"), false);
}

// ---------------------------------------------------------------------------
// 8. Edge cases vazios e inválidos => zero NaN/Infinity
// ---------------------------------------------------------------------------
{
  const emptyTimeline = reconstructPositionTimeline([], [], "2026-12-31");
  assertFiniteDeep(emptyTimeline, "empty timeline");

  const emptyReport = calculateAnnualTaxReport({
    year: 2026,
    transactions: [],
    corporateEvents: [],
    fixedIncomeAssets: [],
    dividends: [],
  });
  assertFiniteDeep(emptyReport, "empty report");
}

console.log(
  "OK: todos os testes de Eventos Corporativos, IRPF/DARF, Proventos e Checklist passaram!",
);
