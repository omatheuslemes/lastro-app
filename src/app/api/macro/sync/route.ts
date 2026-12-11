import { NextResponse, type NextRequest } from "next/server";

import { syncMacroRates } from "@/lib/market/macro-service";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface MacroSyncRequestBody {
  force?: unknown;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    let body: MacroSyncRequestBody = {};
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        const parsed: unknown = JSON.parse(rawText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
        }
        body = parsed as MacroSyncRequestBody;
      } catch {
        return NextResponse.json({ error: "JSON malformado." }, { status: 400 });
      }
    }

    if (body.force !== undefined && typeof body.force !== "boolean") {
      return NextResponse.json(
        { error: "O campo 'force' deve ser booleano." },
        { status: 400 },
      );
    }

    const force = body.force === true;

    const { data: earliestFixedIncome } = await supabase
      .from("fixed_income_assets")
      .select("applied_at")
      .eq("user_id", user.id)
      .order("applied_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const summary = await syncMacroRates({
      force,
      startDate: earliestFixedIncome?.applied_at ?? undefined,
    });

    return NextResponse.json(
      {
        synced: summary.synced,
        latestCdiDate: summary.latestCdiDate,
        latestIpcaDate: summary.latestIpcaDate,
        stale: summary.stale,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Não foi possível sincronizar os indicadores do Banco Central." },
      { status: 500 },
    );
  }
}
