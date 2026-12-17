"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/actions/portfolio";
import {
  type AllocationTargetsMap,
  validateAllocationTargets,
} from "@/lib/portfolio/allocation-targets";
import { createClient } from "@/lib/supabase/server";
import type { AllocationPresetId } from "@/types/database";

const VALID_PRESETS = new Set<AllocationPresetId>([
  "all_weather",
  "renda_br",
  "crescimento_global",
  "custom",
]);

export interface SaveAllocationPlanInput {
  preset: AllocationPresetId;
  targets: Record<string, number>;
}

export async function saveAllocationPlan(
  input: SaveAllocationPlanInput,
): Promise<
  ActionResult<{
    preset: AllocationPresetId;
    targets: AllocationTargetsMap;
  }>
> {
  try {
    if (!input || !VALID_PRESETS.has(input.preset)) {
      return { ok: false, error: "Estratégia de alocação inválida." };
    }

    const validation = validateAllocationTargets(input.targets);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        ok: false,
        error: "Sessão expirada. Faça login novamente.",
      };
    }

    const { error: upsertError } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          strategy_mode: "classes",
          allocation_preset: input.preset,
          allocation_targets: validation.targets,
        },
        { onConflict: "user_id" },
      );

    if (upsertError) {
      console.error("[allocation:save-plan]", {
        code: upsertError.code ?? null,
        message: upsertError.message ?? null,
        details: upsertError.details ?? null,
      });
      return {
        ok: false,
        error: "Não foi possível salvar suas metas de alocação.",
      };
    }

    revalidatePath("/carteira");
    revalidatePath("/");

    return {
      ok: true,
      data: {
        preset: input.preset,
        targets: validation.targets,
      },
    };
  } catch (err) {
    console.error("[allocation:save-plan:unexpected]", err);
    return {
      ok: false,
      error: "Erro inesperado ao salvar metas de alocação.",
    };
  }
}
