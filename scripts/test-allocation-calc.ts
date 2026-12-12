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
  ALLOCATION_PRESETS,
  ALLOCATION_PRESET_LIST,
  calculateRebalancePlan,
  calculateStrategyGap,
  parseStoredAllocationTargets,
  validateAllocationTargets,
} = await import("../src/lib/portfolio/allocation-targets");

const { computeDividendsAnalytics } = await import(
  "../src/lib/dividends/dividend-ranking"
);

const { calculateMagicNumbers } = await import(
  "../src/lib/dividends/magic-number"
);

function assertPlanFinite(
  plan: ReturnType<typeof calculateRebalancePlan>,
  label: string,
) {
  for (const key of [
    "totalPatrimonyBrl",
    "contributionBrl",
    "projectedTotal",
    "totalDeficitBrl",
    "totalSuggestedBrl",
  ] as const) {
    assert.equal(
      Number.isFinite(plan[key]),
      true,
      `[${label}] Campo '${key}' não é finito: ${String(plan[key])}`,
    );
  }

  for (const row of plan.rows) {
    for (const key of [
      "currentValueBrl",
      "currentPct",
      "targetPct",
      "deviationPct",
      "targetValueAfter",
      "deficitBrl",
      "suggestedBrl",
      "projectedValueAfter",
      "projectedPctAfter",
    ] as const) {
      assert.equal(
        Number.isFinite(row[key]),
        true,
        `[${label}:${row.assetClass}] Campo '${key}' não é finito: ${String(row[key])}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Validação dos 3 Presets Oficiais + validateAllocationTargets
// ---------------------------------------------------------------------------
{
  assert.equal(ALLOCATION_PRESET_LIST.length, 3);

  for (const preset of ALLOCATION_PRESET_LIST) {
    const res = validateAllocationTargets(preset.targets);
    assert.equal(
      res.ok,
      true,
      `Preset '${preset.id}' deveria ser válido e somar 100%`,
    );
  }

  assert.equal(ALLOCATION_PRESETS.all_weather.targets.renda_fixa, 55);
  assert.equal(ALLOCATION_PRESETS.renda_br.targets.acao_br, 45);
  assert.equal(ALLOCATION_PRESETS.crescimento_global.targets.etf_us, 40);

  // Soma != 100 deve falhar
  const invalidSum = validateAllocationTargets({
    ...ALLOCATION_PRESETS.all_weather.targets,
    renda_fixa: 50,
  });
  assert.equal(invalidSum.ok, false);

  // Chave inválida deve falhar
  const invalidKey = validateAllocationTargets({
    ...ALLOCATION_PRESETS.all_weather.targets,
    coe: 0,
  });
  assert.equal(invalidKey.ok, false);

  // Decimal não-inteiro deve falhar
  const nonInteger = validateAllocationTargets({
    ...ALLOCATION_PRESETS.all_weather.targets,
    renda_fixa: 54.5,
    cripto: 5.5,
  });
  assert.equal(nonInteger.ok, false);

  // parseStoredAllocationTargets resiliente
  assert.equal(parseStoredAllocationTargets(null), null);
  assert.equal(parseStoredAllocationTargets({ renda_fixa: 40 }), null);
  assert.notEqual(
    parseStoredAllocationTargets(ALLOCATION_PRESETS.renda_br.targets),
    null,
  );
}

// ---------------------------------------------------------------------------
// 2. Carteira Vazia (zero NaN/Infinity com aporte = 0 e aporte > 0)
// ---------------------------------------------------------------------------
{
  const emptySnapshot = {
    totalPatrimonyBrl: 0,
    groups: [],
  };

  // Sem aporte
  const zeroPlan = calculateRebalancePlan(
    emptySnapshot,
    ALLOCATION_PRESETS.all_weather.targets,
    0,
  );
  assertPlanFinite(zeroPlan, "Carteira vazia sem aporte");
  assert.equal(zeroPlan.totalSuggestedBrl, 0);
  assert.equal(zeroPlan.rows.length, 5); // 5 classes com targetPct > 0
  for (const row of zeroPlan.rows) {
    assert.equal(row.currentPct, 0);
    assert.equal(row.suggestedBrl, 0);
    assert.equal(row.projectedPctAfter, 0);
  }

  // Com aporte de R$ 2.000,00 na carteira vazia
  const fundedPlan = calculateRebalancePlan(
    emptySnapshot,
    ALLOCATION_PRESETS.all_weather.targets,
    2000,
  );
  assertPlanFinite(fundedPlan, "Carteira vazia com R$ 2.000");
  assert.equal(fundedPlan.totalSuggestedBrl, 2000);
  assert.equal(fundedPlan.rows[0]?.assetClass, "renda_fixa");
  assert.equal(fundedPlan.rows[0]?.suggestedBrl, 1100); // 55%
  assert.equal(fundedPlan.rows[0]?.projectedPctAfter, 55);
}

// ---------------------------------------------------------------------------
// 3. Carteira Desbalanceada: 1 classe ACIMA da meta e 2 ABAIXO (somente compra)
// ---------------------------------------------------------------------------
{
  const targets = {
    acao_br: 45,
    fii: 30,
    etf_br: 0,
    bdr: 0,
    stock_us: 0,
    etf_us: 0,
    cripto: 0,
    renda_fixa: 25,
  };

  // Patrimônio atual = R$ 10.000:
  // - acao_br: R$ 6.000 (60% vs meta 45% => +15 p.p., ACIMA da meta)
  // - fii: R$ 2.000 (20% vs meta 30% => -10 p.p., ABAIXO da meta)
  // - renda_fixa: R$ 2.000 (20% vs meta 25% => -5 p.p., ABAIXO da meta)
  const unbalancedSnapshot = {
    totalPatrimonyBrl: 10_000,
    groups: [
      {
        kind: "variable" as const,
        assetClass: "acao_br" as const,
        label: "Ações BR",
        totalValueBrl: 6_000,
        totalInvestedBrl: 5_000,
        totalGainBrl: 1_000,
        totalGainPercent: 20,
        allocationPercent: 60,
        items: [],
      },
      {
        kind: "variable" as const,
        assetClass: "fii" as const,
        label: "FIIs",
        totalValueBrl: 2_000,
        totalInvestedBrl: 2_000,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 20,
        items: [],
      },
      {
        kind: "fixed_income" as const,
        assetClass: "renda_fixa" as const,
        label: "Renda Fixa",
        totalValueBrl: 2_000,
        totalInvestedBrl: 1_900,
        totalGainBrl: 100,
        totalGainPercent: 5.26,
        allocationPercent: 20,
        items: [],
      },
    ],
  };

  const plan = calculateRebalancePlan(unbalancedSnapshot, targets, 1_000);
  assertPlanFinite(plan, "Desbalanceada 1 acima + 2 abaixo");

  // Soma exata ao centavo
  const sumCents = plan.rows.reduce(
    (acc, r) => acc + Math.round(r.suggestedBrl * 100),
    0,
  );
  assert.equal(sumCents, 100_000); // R$ 1.000,00
  assert.equal(plan.totalSuggestedBrl, 1_000);

  const acaoRow = plan.rows.find((r) => r.assetClass === "acao_br");
  const fiiRow = plan.rows.find((r) => r.assetClass === "fii");
  const rfRow = plan.rows.find((r) => r.assetClass === "renda_fixa");

  assert.ok(acaoRow && fiiRow && rfRow);
  // NUNCA sugere venda nem aporte na classe já acima do targetValueAfter (4950 < 6000)
  assert.equal(acaoRow.suggestedBrl, 0);
  assert.equal(acaoRow.deviationPct, 15);

  // Prioridade: FIIs (-10 p.p., déficit 1.300) > Renda Fixa (-5 p.p., déficit 750) > Ações BR (0)
  assert.equal(plan.rows[0]?.assetClass, "fii");
  assert.equal(plan.rows[1]?.assetClass, "renda_fixa");
  assert.equal(plan.rows[2]?.assetClass, "acao_br");
  assert.equal(fiiRow.suggestedBrl > rfRow.suggestedBrl, true);
  assert.equal(fiiRow.suggestedBrl, 634.15);
  assert.equal(rfRow.suggestedBrl, 365.85);
}

// ---------------------------------------------------------------------------
// 4. Compensação exata dos centavos (diferença de R$ 0,01 em dízimas)
// ---------------------------------------------------------------------------
{
  const equalThreeWayTargets = {
    acao_br: 34,
    fii: 33,
    etf_br: 0,
    bdr: 0,
    stock_us: 0,
    etf_us: 0,
    cripto: 0,
    renda_fixa: 33,
  };

  // Força 3 déficits idênticos: cada um com déficit de R$ 1.000 => 1/3 exato do aporte
  const trickySnapshot = {
    totalPatrimonyBrl: 2_000,
    groups: [
      {
        kind: "variable" as const,
        assetClass: "acao_br" as const,
        label: "Ações BR",
        totalValueBrl: 700, // targetValueAfter em R$ 3.000 = 1.020 => déficit 320
        totalInvestedBrl: 700,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 35,
        items: [],
      },
      {
        kind: "variable" as const,
        assetClass: "fii" as const,
        label: "FIIs",
        totalValueBrl: 670, // targetValueAfter = 990 => déficit 320
        totalInvestedBrl: 670,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 33.5,
        items: [],
      },
      {
        kind: "fixed_income" as const,
        assetClass: "renda_fixa" as const,
        label: "Renda Fixa",
        totalValueBrl: 670, // targetValueAfter = 990 => déficit 320
        totalInvestedBrl: 670,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 33.5,
        items: [],
      },
    ],
  };

  for (const contribution of [1000, 100.01, 500, 333.33, 1234.57, 0.01, 0.02]) {
    const plan = calculateRebalancePlan(
      trickySnapshot,
      equalThreeWayTargets,
      contribution,
    );
    assertPlanFinite(plan, `Centavos exatos (${contribution})`);

    const expectedCents = Math.round(contribution * 100);
    const actualCents = plan.rows.reduce(
      (sum, row) => sum + Math.round(row.suggestedBrl * 100),
      0,
    );
    assert.equal(
      actualCents,
      expectedCents,
      `Soma dos centavos (${actualCents}) divergiu do aporte (${expectedCents})`,
    );
  }
}

// ---------------------------------------------------------------------------
// 5. Proventos v2: Yield on Cost (12m) + Ranking por Ativo (sem NaN/Infinity)
// ---------------------------------------------------------------------------
{
  const last12MonthKeys = new Set([
    "2026-01",
    "2026-02",
    "2026-03",
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-07",
    "2026-08",
    "2026-09",
    "2026-10",
    "2026-11",
    "2026-12",
  ]);

  const analytics = computeDividendsAnalytics({
    confirmedList: [
      {
        ticker: "PETR4",
        assetClass: "acao_br",
        paymentDate: "2026-05-20",
        totalNetAmountBrl: 600,
      },
      {
        ticker: "PETR4",
        assetClass: "acao_br",
        paymentDate: "2026-11-20",
        totalNetAmountBrl: 400,
      },
      {
        ticker: "HGLG11",
        assetClass: "fii",
        paymentDate: "2026-10-15",
        totalNetAmountBrl: 500,
      },
      // Ativo já encerrado (quantity = 0) com provento histórico em 2025
      {
        ticker: "VALE3",
        assetClass: "acao_br",
        paymentDate: "2025-08-10",
        totalNetAmountBrl: 300,
      },
    ],
    custodyAssets: [
      {
        ticker: "PETR4",
        assetClass: "acao_br",
        currency: "BRL",
        quantity: 200,
        averagePrice: 35,
        totalInvested: 7_000,
      },
      {
        ticker: "HGLG11",
        assetClass: "fii",
        currency: "BRL",
        quantity: 20,
        averagePrice: 150,
        totalInvested: 3_000,
      },
      // Cripto NÃO entra na base elegível de YoC de proventos
      {
        ticker: "BTC",
        assetClass: "cripto",
        currency: "USD",
        quantity: 0.1,
        averagePrice: 50_000,
        totalInvested: 5_000,
      },
      // Posição zerada => investedBrl = null, yoc12m = null
      {
        ticker: "VALE3",
        assetClass: "acao_br",
        currency: "BRL",
        quantity: 0,
        averagePrice: 0,
        totalInvested: 0,
      },
    ],
    last12MonthKeys,
    currentYear: "2026",
    last12MonthsTotalBrl: 1_500,
    usdBrlRate: 5.5,
  });

  // Base elegível = 7.000 (PETR4) + 3.000 (HGLG11) = 10.000 (exclui BTC!)
  assert.equal(analytics.eligibleInvestedBrl, 10_000);
  assert.equal(analytics.portfolioYoC12m, 15); // 1.500 / 10.000 = 15%

  // Ranking 12m: PETR4 (1.000, 2x, YoC 14.29%) > HGLG11 (500, 1x, YoC 16.67%)
  assert.equal(analytics.assetRanking["12m"].length, 2);
  assert.equal(analytics.assetRanking["12m"][0]?.ticker, "PETR4");
  assert.equal(analytics.assetRanking["12m"][0]?.paymentsCount, 2);
  assert.equal(analytics.assetRanking["12m"][0]?.totalBrl, 1_000);
  assert.equal(analytics.assetRanking["12m"][0]?.yoc12m, 14.29);

  // Ranking Tudo: inclui VALE3 com posição zerada => yoc12m === null (nunca Infinity/NaN)
  const valeAll = analytics.assetRanking.all.find((r) => r.ticker === "VALE3");
  assert.ok(valeAll);
  assert.equal(valeAll.investedBrl, null);
  assert.equal(valeAll.yoc12m, null);

  // Sem nenhum ativo em custódia => portfolioYoC12m === null
  const emptyCustodyAnalytics = computeDividendsAnalytics({
    confirmedList: [],
    custodyAssets: [],
    last12MonthKeys,
    currentYear: "2026",
    last12MonthsTotalBrl: 0,
    usdBrlRate: null,
  });
  assert.equal(emptyCustodyAnalytics.eligibleInvestedBrl, 0);
  assert.equal(emptyCustodyAnalytics.portfolioYoC12m, null);
}

// ---------------------------------------------------------------------------
// 6. Motor de Gap da Estratégia (calculateStrategyGap)
// ---------------------------------------------------------------------------
{
  function assertGapFinite(
    gap: ReturnType<typeof calculateStrategyGap>,
    label: string,
  ) {
    for (const key of [
      "totalPatrimonyBrl",
      "balancedTotalBrl",
      "totalMissingBrl",
    ] as const) {
      assert.equal(
        Number.isFinite(gap[key]),
        true,
        `[${label}] Campo '${key}' não é finito: ${String(gap[key])}`,
      );
    }

    for (const row of gap.rows) {
      for (const key of [
        "currentValueBrl",
        "currentPct",
        "targetPct",
        "deviationPct",
        "missingBrl",
      ] as const) {
        assert.equal(
          Number.isFinite(row[key]),
          true,
          `[${label}:${row.assetClass}] Campo '${key}' não é finito: ${String(row[key])}`,
        );
      }
    }
  }

  // 6a. Carteira vazia (totalPatrimonyBrl === 0)
  const emptyGap = calculateStrategyGap(
    { totalPatrimonyBrl: 0, groups: [] },
    ALLOCATION_PRESETS.renda_br.targets,
  );
  assertGapFinite(emptyGap, "Gap carteira vazia");
  assert.equal(emptyGap.balancedTotalBrl, 0);
  assert.equal(emptyGap.totalMissingBrl, 0);
  assert.equal(emptyGap.rows.length, 4); // acao_br 45, fii 30, renda_fixa 15, etf_us 10
  assert.deepEqual(
    emptyGap.rows.map((r) => r.assetClass),
    ["acao_br", "fii", "renda_fixa", "etf_us"],
  );
  for (const row of emptyGap.rows) {
    assert.equal(row.currentValueBrl, 0);
    assert.equal(row.currentPct, 0);
    assert.equal(row.deviationPct, -row.targetPct);
    assert.equal(row.missingBrl, 0);
    assert.equal(row.status, "empty");
  }

  // 6b. 1 classe acima da meta (R$ 1.000 em Ações BR com meta 45%) e 3 zeradas (FIIs 30%, RF 15%, ETFs EUA 10%)
  const singleClassSnapshot = {
    totalPatrimonyBrl: 1_000,
    groups: [
      {
        kind: "variable" as const,
        assetClass: "acao_br" as const,
        label: "Ações BR",
        totalValueBrl: 1_000,
        totalInvestedBrl: 1_000,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 100,
        items: [],
      },
    ],
  };

  const singleClassGap = calculateStrategyGap(
    singleClassSnapshot,
    ALLOCATION_PRESETS.renda_br.targets,
  );
  assertGapFinite(singleClassGap, "Gap 1 classe acima + 3 zeradas");
  assert.equal(singleClassGap.balancedTotalBrl, 2222.22);
  assert.equal(singleClassGap.totalMissingBrl, 1222.22);

  // Ordenação: underweight por missingBrl desc (FIIs > RF > ETFs EUA), depois overweight (Ações BR)
  assert.deepEqual(
    singleClassGap.rows.map((r) => r.assetClass),
    ["fii", "renda_fixa", "etf_us", "acao_br"],
  );

  const fiiGap = singleClassGap.rows.find((r) => r.assetClass === "fii");
  const rfGap = singleClassGap.rows.find((r) => r.assetClass === "renda_fixa");
  const etfUsGap = singleClassGap.rows.find((r) => r.assetClass === "etf_us");
  const acaoGap = singleClassGap.rows.find((r) => r.assetClass === "acao_br");

  assert.ok(fiiGap && rfGap && etfUsGap && acaoGap);
  assert.equal(fiiGap.missingBrl, 666.67);
  assert.equal(fiiGap.status, "underweight");
  assert.equal(rfGap.missingBrl, 333.33);
  assert.equal(rfGap.status, "underweight");
  assert.equal(etfUsGap.missingBrl, 222.22);
  assert.equal(etfUsGap.status, "underweight");
  assert.equal(acaoGap.missingBrl, 0);
  assert.equal(acaoGap.status, "overweight");
  assert.equal(acaoGap.deviationPct, 55);

  // 6c. Carteira com saldo em classe fora da meta (targetPct === 0) => zero NaN/Infinity e status 'outside' no fim
  const outsideTargetSnapshot = {
    totalPatrimonyBrl: 1_500,
    groups: [
      {
        kind: "variable" as const,
        assetClass: "acao_br" as const,
        label: "Ações BR",
        totalValueBrl: 1_000,
        totalInvestedBrl: 1_000,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 66.67,
        items: [],
      },
      {
        kind: "variable" as const,
        assetClass: "cripto" as const,
        label: "Cripto",
        totalValueBrl: 500,
        totalInvestedBrl: 500,
        totalGainBrl: 0,
        totalGainPercent: 0,
        allocationPercent: 33.33,
        items: [],
      },
    ],
  };

  const outsideGap = calculateStrategyGap(
    outsideTargetSnapshot,
    ALLOCATION_PRESETS.renda_br.targets,
  );
  assertGapFinite(outsideGap, "Gap com classe fora da meta");

  const criptoRow = outsideGap.rows.find((r) => r.assetClass === "cripto");
  assert.ok(criptoRow);
  assert.equal(criptoRow.targetPct, 0);
  assert.equal(criptoRow.missingBrl, 0);
  assert.equal(criptoRow.status, "outside");
  // Classe fora da meta deve aparecer por último na ordenação
  assert.equal(
    outsideGap.rows[outsideGap.rows.length - 1]?.assetClass,
    "cripto",
  );
}

// ---------------------------------------------------------------------------
// 7. Reserva de Emergência Separada (exclusão em StrategyGap e RebalancePlan)
// ---------------------------------------------------------------------------
{
  const targets = {
    acao_br: 50,
    fii: 0,
    etf_br: 0,
    bdr: 0,
    stock_us: 0,
    etf_us: 0,
    cripto: 0,
    renda_fixa: 50,
  };

  // Patrimônio total real = R$ 20.000:
  // - Ações BR: R$ 8.000
  // - RF Reserva de Emergência (is_emergency_fund = true): R$ 10.000 (excluída das metas!)
  // - RF Estratégia (is_emergency_fund = false): R$ 2.000
  // => strategyPatrimonyBrl = R$ 10.000 (80% Ações BR, 20% Renda Fixa)
  const snapshotWithEmergency = {
    totalPatrimonyBrl: 20_000,
    emergencyFundBrl: 10_000,
    strategyPatrimonyBrl: 10_000,
    strategyClassTotals: {
      acao_br: 8_000,
      fii: 0,
      etf_br: 0,
      bdr: 0,
      stock_us: 0,
      etf_us: 0,
      cripto: 0,
      renda_fixa: 2_000,
    },
    groups: [],
  };

  const gap = calculateStrategyGap(snapshotWithEmergency, targets);
  assert.equal(gap.totalPatrimonyBrl, 10_000);
  assert.equal(gap.balancedTotalBrl, 16_000); // 8.000 / 0.50
  assert.equal(gap.totalMissingBrl, 6_000); // faltam R$ 6.000 em RF (e não 0 como seria se somasse a reserva!)

  const rfGapRow = gap.rows.find((r) => r.assetClass === "renda_fixa");
  assert.ok(rfGapRow);
  assert.equal(rfGapRow.currentValueBrl, 2_000);
  assert.equal(rfGapRow.currentPct, 20);
  assert.equal(rfGapRow.missingBrl, 6_000);
  assert.equal(rfGapRow.status, "underweight");

  const plan = calculateRebalancePlan(snapshotWithEmergency, targets, 2_000);
  assertPlanFinite(plan, "Rebalance excluindo Reserva de Emergência");
  assert.equal(plan.totalPatrimonyBrl, 10_000);
  assert.equal(plan.projectedTotal, 12_000);
  assert.equal(plan.totalSuggestedBrl, 2_000);

  const rfPlanRow = plan.rows.find((r) => r.assetClass === "renda_fixa");
  const acaoPlanRow = plan.rows.find((r) => r.assetClass === "acao_br");
  assert.ok(rfPlanRow && acaoPlanRow);
  // 100% do aporte de R$ 2.000 vai para Renda Fixa da estratégia (pois Ações BR já tem R$ 8.000 > meta R$ 6.000)
  assert.equal(rfPlanRow.suggestedBrl, 2_000);
  assert.equal(acaoPlanRow.suggestedBrl, 0);

  // Carteira composta 100% por Reserva de Emergência => strategyPatrimonyBrl = 0 (sem NaN/Infinity)
  const onlyEmergencySnapshot = {
    totalPatrimonyBrl: 15_000,
    strategyPatrimonyBrl: 0,
    strategyClassTotals: {
      acao_br: 0,
      fii: 0,
      etf_br: 0,
      bdr: 0,
      stock_us: 0,
      etf_us: 0,
      cripto: 0,
      renda_fixa: 0,
    },
    groups: [],
  };
  const onlyEmergencyGap = calculateStrategyGap(onlyEmergencySnapshot, targets);
  assert.equal(onlyEmergencyGap.totalPatrimonyBrl, 0);
  assert.equal(onlyEmergencyGap.totalMissingBrl, 0);

  const onlyEmergencyPlan = calculateRebalancePlan(
    onlyEmergencySnapshot,
    targets,
    1_000,
  );
  assertPlanFinite(onlyEmergencyPlan, "100% Reserva de Emergência com aporte");
  assert.equal(onlyEmergencyPlan.totalSuggestedBrl, 1_000);
}

// ---------------------------------------------------------------------------
// 8. Número Mágico / Bola de Neve (calculateMagicNumbers)
// ---------------------------------------------------------------------------
{
  // Cenário do critério de aceite:
  // - MXRF11: cota R$ 10,00 pagando R$ 0,10 => magicNumber = 100, com 40 cotas =>
  //   missingQty = 60, progressPct = 40%, estimatedCostBrl = 600, achieved = false
  // - HGLG11: cota R$ 10,00 pagando R$ 0,10 => magicNumber = 100, com 120 cotas =>
  //   achieved = true, selfBuyingUnits = 1.2, missingQty = 0
  // - BBAS3: cota R$ 25,00 pagando R$ 0,50 (mais recente) vs R$ 0,25 (antigo) =>
  //   magicNumber = 50, com 40 cotas => progressPct = 80% (deve vir ANTES de MXRF11 40%!)
  // - BTC (cripto) e ativo sem provento confirmado => filtrados fora
  const magicRows = calculateMagicNumbers(
    [
      {
        ticker: "MXRF11",
        asset_class: "fii",
        quantity: 40,
        currentPriceBrl: 10,
      },
      {
        ticker: "HGLG11",
        asset_class: "fii",
        quantity: 120,
        currentPriceBrl: 10,
      },
      {
        ticker: "BBAS3",
        asset_class: "acao_br",
        quantity: 40,
        currentPriceBrl: 25,
      },
      {
        ticker: "BTC",
        asset_class: "cripto",
        quantity: 1,
        currentPriceBrl: 500_000,
      },
      {
        ticker: "WEGE3",
        asset_class: "acao_br",
        quantity: 30,
        currentPriceBrl: 40,
      },
    ],
    [
      {
        ticker: "MXRF11",
        status: "confirmed",
        amount_per_unit: 0.1,
        payment_date: "2026-11-15",
        currency: "BRL",
      },
      {
        ticker: "HGLG11",
        status: "confirmed",
        amount_per_unit: 0.1,
        payment_date: "2026-11-15",
        currency: "BRL",
      },
      {
        ticker: "BBAS3",
        status: "confirmed",
        amount_per_unit: 0.25,
        payment_date: "2026-08-20",
        currency: "BRL",
      },
      {
        ticker: "BBAS3",
        status: "confirmed",
        amount_per_unit: 0.5,
        payment_date: "2026-11-25",
        currency: "BRL",
      },
      // Provento pendente de WEGE3 não deve entrar até ser confirmado
      {
        ticker: "WEGE3",
        status: "pending_confirmation",
        amount_per_unit: 0.4,
        payment_date: "2026-11-28",
        currency: "BRL",
      },
    ],
    5.5,
  );

  // Ordem esperada: não atingidos por progressPct desc (BBAS3 80% > MXRF11 40%), depois atingidos (HGLG11)
  assert.deepEqual(
    magicRows.map((r) => r.ticker),
    ["BBAS3", "MXRF11", "HGLG11"],
  );

  const mxrf = magicRows.find((r) => r.ticker === "MXRF11");
  assert.ok(mxrf);
  assert.equal(mxrf.magicNumber, 100);
  assert.equal(mxrf.currentQty, 40);
  assert.equal(mxrf.missingQty, 60);
  assert.equal(mxrf.progressPct, 40);
  assert.equal(mxrf.estimatedCostBrl, 600);
  assert.equal(mxrf.achieved, false);
  assert.equal(mxrf.selfBuyingUnits, 0.4);

  const hglg = magicRows.find((r) => r.ticker === "HGLG11");
  assert.ok(hglg);
  assert.equal(hglg.magicNumber, 100);
  assert.equal(hglg.currentQty, 120);
  assert.equal(hglg.missingQty, 0);
  assert.equal(hglg.estimatedCostBrl, 0);
  assert.equal(hglg.achieved, true);
  assert.equal(hglg.selfBuyingUnits, 1.2);

  // Teste USD (stock_us fracionário) + proteção contra fxUsdBrl = null
  const usdRowsWithFx = calculateMagicNumbers(
    [
      {
        ticker: "SCHD",
        asset_class: "etf_us",
        quantity: 12.4,
        currentPriceBrl: 150, // US$ 30 * R$ 5,00
      },
    ],
    [
      {
        ticker: "SCHD",
        status: "confirmed",
        amount_per_unit: 0.6, // US$ 0.60 * R$ 5,00 = R$ 3,00 => magicNumber = 50
        payment_date: "2026-10-01",
        currency: "USD",
      },
    ],
    5.0,
  );
  assert.equal(usdRowsWithFx.length, 1);
  assert.equal(usdRowsWithFx[0]?.magicNumber, 50);
  assert.equal(usdRowsWithFx[0]?.missingQty, 37.6);

  const usdRowsWithoutFx = calculateMagicNumbers(
    [
      {
        ticker: "SCHD",
        asset_class: "etf_us",
        quantity: 12.4,
        currentPriceBrl: 150,
      },
    ],
    [
      {
        ticker: "SCHD",
        status: "confirmed",
        amount_per_unit: 0.6,
        payment_date: "2026-10-01",
        currency: "USD",
      },
    ],
    null,
  );
  assert.equal(usdRowsWithoutFx.length, 0);
}

console.log(
  "OK: todos os testes de metas, rebalanceamento, Reserva de Emergência, strategy gap, Proventos v2 e Número Mágico passaram!",
);
