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
  FII_100K_DEFAULTS,
  FII_100K_PRESET,
  calculateDay10Orders,
  calculatePlanPatrimonyBrl,
  evaluateAssetPlan,
} = await import("../src/lib/portfolio/asset-plan");

function assertEvaluationFinite(
  evaluation: ReturnType<typeof evaluateAssetPlan>,
  label: string,
) {
  for (const key of [
    "planPatrimonyBrl",
    "currentPhase",
    "unlockedCount",
    "totalCount",
  ] as const) {
    assert.equal(
      Number.isFinite(evaluation[key]),
      true,
      `[${label}] evaluation.${key} não é finito`,
    );
  }
  for (const key of ["goalBrl", "currentBrl", "progressPct", "missingBrl"] as const) {
    assert.equal(
      Number.isFinite(evaluation.goalProgress[key]),
      true,
      `[${label}] goalProgress.${key} não é finito`,
    );
  }
  for (const item of evaluation.items) {
    for (const key of [
      "currentQty",
      "currentValueBrl",
      "currentPct",
      "effectiveTargetPct",
    ] as const) {
      assert.equal(
        Number.isFinite(item[key]),
        true,
        `[${label}:${item.ticker}] item.${key} não é finito`,
      );
    }
    if (item.livePriceBrl !== null) {
      assert.equal(Number.isFinite(item.livePriceBrl), true);
    }
    if (item.currentPvp !== null) {
      assert.equal(Number.isFinite(item.currentPvp), true);
    }
  }
}

function assertDay10Finite(
  result: ReturnType<typeof calculateDay10Orders>,
  label: string,
) {
  for (const key of [
    "availableBrl",
    "totalAllocatedBrl",
    "cashCarryoverBrl",
  ] as const) {
    assert.equal(
      Number.isFinite(result[key]),
      true,
      `[${label}] day10.${key} não é finito`,
    );
  }
  for (const order of result.orders) {
    assert.equal(Number.isInteger(order.quantity), true);
    assert.equal(order.quantity > 0, true);
    assert.equal(Number.isFinite(order.unitPriceBrl), true);
    assert.equal(Number.isFinite(order.totalBrl), true);
  }
}

const REFERENCE_QUOTES: Record<string, number> = {
  KNSC11: 8.65,
  BTLG11: 103.5,
  HGBS11: 20.4,
  KNCR11: 101.8,
  HGRU11: 127.0,
  HGLG11: 161.0,
  HGCR11: 97.5,
  VISC11: 112.0,
  MXRF11: 9.1,
  BRCO11: 111.0,
  KNRI11: 158.0,
};

// ---------------------------------------------------------------------------
// 1. Integridade do Preset Oficial "Trilha FIIs R$ 100k"
// ---------------------------------------------------------------------------
{
  assert.equal(FII_100K_PRESET.length, 11);
  assert.equal(FII_100K_DEFAULTS.patrimonyGoalBrl, 100_000);
  assert.equal(FII_100K_DEFAULTS.monthlyContributionBrl, 1_250);
  assert.equal(FII_100K_DEFAULTS.strategyMode, "assets");

  const totalWeight = FII_100K_PRESET.reduce(
    (sum, item) => sum + item.target_weight,
    0,
  );
  assert.equal(totalWeight, 100);

  const papelWeight = FII_100K_PRESET.filter(
    (item) => item.macro_group === "papel",
  ).reduce((sum, item) => sum + item.target_weight, 0);
  const tijoloWeight = FII_100K_PRESET.filter(
    (item) => item.macro_group === "tijolo",
  ).reduce((sum, item) => sum + item.target_weight, 0);

  assert.equal(papelWeight, 40);
  assert.equal(tijoloWeight, 60);

  const phases = new Set(FII_100K_PRESET.map((i) => i.phase_number));
  assert.deepEqual(Array.from(phases).sort(), [1, 2, 3, 4]);
}

// ---------------------------------------------------------------------------
// 2. Cenário Mês 1: R$ 0 investido e R$ 1.250 disponíveis
// ---------------------------------------------------------------------------
{
  const evalM1 = evaluateAssetPlan(
    FII_100K_PRESET,
    {},
    REFERENCE_QUOTES,
    0,
    100_000,
  );
  assertEvaluationFinite(evalM1, "Mês 1");

  assert.equal(evalM1.planPatrimonyBrl, 0);
  assert.equal(evalM1.currentPhase, 1);
  assert.equal(evalM1.unlockedCount, 3);
  assert.equal(evalM1.totalCount, 11);
  assert.equal(evalM1.goalProgress.progressPct, 0);
  assert.equal(evalM1.goalProgress.missingBrl, 100_000);
  assert.equal(evalM1.nextMilestone?.ticker, "KNCR11");
  assert.equal(evalM1.nextMilestone?.unlockPatrimonyBrl, 5_000);
  assert.equal(evalM1.nextMilestone?.missingToUnlockBrl, 5_000);

  const unlocked = evalM1.items.filter((i) => i.unlocked);
  assert.deepEqual(
    unlocked.map((i) => i.ticker),
    ["BTLG11", "HGBS11", "KNSC11"].sort((a, b) =>
      a.localeCompare(b),
    ),
  );

  const knsc = evalM1.items.find((i) => i.ticker === "KNSC11");
  const btlg = evalM1.items.find((i) => i.ticker === "BTLG11");
  const hgbs = evalM1.items.find((i) => i.ticker === "HGBS11");
  assert.ok(knsc && btlg && hgbs);
  assert.equal(knsc.effectiveTargetPct, 40);
  assert.equal(btlg.effectiveTargetPct, 30);
  assert.equal(hgbs.effectiveTargetPct, 30);
  assert.equal(knsc.livePriceBrl, 8.65);

  const day10M1 = calculateDay10Orders(evalM1, 1_250);
  assertDay10Finite(day10M1, "Mês 1 Dia 10");

  assert.equal(day10M1.orders.length, 3);
  const orderedTickers = new Set(day10M1.orders.map((o) => o.ticker));
  assert.equal(orderedTickers.has("KNSC11"), true);
  assert.equal(orderedTickers.has("BTLG11"), true);
  assert.equal(orderedTickers.has("HGBS11"), true);

  // Cotas inteiras e regra do troco <= 20 (já que KNSC11 custa 8,65 < 20)
  for (const order of day10M1.orders) {
    assert.equal(Number.isInteger(order.quantity), true);
    assert.equal(order.quantity > 0, true);
  }
  assert.equal(day10M1.cashCarryoverBrl <= 20, true);
  assert.equal(
    Math.round((day10M1.totalAllocatedBrl + day10M1.cashCarryoverBrl) * 100),
    125_000,
  );
}

// ---------------------------------------------------------------------------
// 3. Cenário Fase 2 (Patrimônio R$ 5.100): KNCR11 recém-desbloqueado com 0 cotas
// ---------------------------------------------------------------------------
{
  const ownedPhase2 = {
    KNSC11: { quantity: 236, currentValueBrl: 2040 },
    BTLG11: { quantity: 15, currentValueBrl: 1530 },
    HGBS11: { quantity: 75, currentValueBrl: 1530 },
  };
  const planPatrimony = calculatePlanPatrimonyBrl(FII_100K_PRESET, ownedPhase2);
  assert.equal(planPatrimony, 5_100);

  const evalP2 = evaluateAssetPlan(
    FII_100K_PRESET,
    ownedPhase2,
    REFERENCE_QUOTES,
    planPatrimony,
    100_000,
  );
  assertEvaluationFinite(evalP2, "Fase 2 R$ 5.100");
  assert.equal(evalP2.currentPhase, 2);
  assert.equal(evalP2.unlockedCount, 4); // KNSC11, BTLG11, HGBS11, KNCR11

  const kncr = evalP2.items.find((i) => i.ticker === "KNCR11");
  assert.ok(kncr && kncr.unlocked);
  assert.equal(kncr.currentQty, 0);

  const day10P2 = calculateDay10Orders(evalP2, 1_250);
  assertDay10Finite(day10P2, "Fase 2 Dia 10");

  // KNCR11 recebe prioridade total no aporte
  assert.equal(day10P2.orders[0]?.ticker, "KNCR11");
  assert.equal(day10P2.orders[0]?.reason, "Recém-liberado");
  assert.equal(day10P2.orders[0]?.quantity >= 12, true);
  assert.equal(day10P2.cashCarryoverBrl <= 20, true);
}

// ---------------------------------------------------------------------------
// 4. Trava 1 (Congelado): fundo com status = 'frozen' nunca recebe compra
// ---------------------------------------------------------------------------
{
  const itemsWithFrozen = FII_100K_PRESET.map((item) =>
    item.ticker === "KNSC11" ? { ...item, status: "frozen" as const } : item,
  );

  const evalFrozen = evaluateAssetPlan(
    itemsWithFrozen,
    {},
    REFERENCE_QUOTES,
    0,
    100_000,
  );
  assertEvaluationFinite(evalFrozen, "Trava 1 Congelado");

  const day10Frozen = calculateDay10Orders(evalFrozen, 1_250);
  assertDay10Finite(day10Frozen, "Trava 1 Congelado Dia 10");

  assert.equal(
    day10Frozen.orders.some((o) => o.ticker === "KNSC11"),
    false,
  );
  assert.equal(
    day10Frozen.frozenItems.some((f) => f.ticker === "KNSC11"),
    true,
  );
  assert.equal(day10Frozen.orders.length > 0, true);
}

// ---------------------------------------------------------------------------
// 5. Trava 3 (Teto P/VP): MXRF11 acima de 1.02 * VP vai para skippedByPvp
// ---------------------------------------------------------------------------
{
  // Patrimônio R$ 30.000 => Fase 3 liberada (inclui MXRF11 com gatilho 28.000)
  const ownedPhase3 = {
    KNSC11: { quantity: 500, currentValueBrl: 4_500 },
    BTLG11: { quantity: 40, currentValueBrl: 4_200 },
    HGBS11: { quantity: 200, currentValueBrl: 4_100 },
    KNCR11: { quantity: 50, currentValueBrl: 5_100 },
    HGRU11: { quantity: 30, currentValueBrl: 3_800 },
    HGLG11: { quantity: 25, currentValueBrl: 4_000 },
    HGCR11: { quantity: 25, currentValueBrl: 2_400 },
    VISC11: { quantity: 17, currentValueBrl: 1_900 },
    // MXRF11 com 0 cotas e cotação esticada: VP = 9.17, max_pvp = 1.02 => 9.60 dá P/VP 1.05
    MXRF11: { quantity: 1, currentValueBrl: 9.6 },
  };

  const quotesStretchedMxrf = {
    ...REFERENCE_QUOTES,
    MXRF11: 9.6, // 9.60 / 9.17 = 1.05 > 1.02
  };

  const planPatrimony = calculatePlanPatrimonyBrl(FII_100K_PRESET, ownedPhase3);
  const evalPvp = evaluateAssetPlan(
    FII_100K_PRESET,
    ownedPhase3,
    quotesStretchedMxrf,
    planPatrimony,
    100_000,
  );
  assertEvaluationFinite(evalPvp, "Trava 3 Teto P/VP");

  const mxrf = evalPvp.items.find((i) => i.ticker === "MXRF11");
  assert.ok(mxrf);
  assert.equal(mxrf.unlocked, true);
  assert.equal(mxrf.currentPvp, 1.05);
  assert.equal(mxrf.isOverPvpCap, true);

  const day10Pvp = calculateDay10Orders(evalPvp, 1_250);
  assertDay10Finite(day10Pvp, "Trava 3 Teto P/VP Dia 10");

  assert.equal(
    day10Pvp.skippedByPvp.some((s) => s.ticker === "MXRF11"),
    true,
  );
  assert.equal(
    day10Pvp.orders.some((o) => o.ticker === "MXRF11"),
    false,
  );
  assert.equal(day10Pvp.orders.length > 0, true);
  assert.equal(day10Pvp.totalAllocatedBrl > 0, true);
}

// ---------------------------------------------------------------------------
// 6. Edge cases (plano vazio, aporte zero, sem cotações) => zero NaN/Infinity
// ---------------------------------------------------------------------------
{
  const emptyEval = evaluateAssetPlan([], {}, {}, 0, 0);
  assertEvaluationFinite(emptyEval, "Plano vazio");
  const emptyDay10 = calculateDay10Orders(emptyEval, 0);
  assertDay10Finite(emptyDay10, "Dia 10 vazio");

  const noQuotesEval = evaluateAssetPlan(FII_100K_PRESET, {}, {}, 0, 100_000);
  assertEvaluationFinite(noQuotesEval, "Sem cotações");
  const noQuotesDay10 = calculateDay10Orders(noQuotesEval, 1_250);
  assertDay10Finite(noQuotesDay10, "Dia 10 sem cotações");
  assert.deepEqual(
    noQuotesDay10.missingQuoteTickers.sort(),
    ["BTLG11", "HGBS11", "KNSC11"],
  );
  assert.equal(noQuotesDay10.orders.length, 0);
  assert.equal(noQuotesDay10.cashCarryoverBrl, 1_250);
}

console.log(
  "OK: todos os testes da Trilha por Ativo e Piloto do Dia 10 passaram!",
);
