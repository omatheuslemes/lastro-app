import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { syncDividendsForUser } from "@/lib/dividends/dividend-sync";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const summary = await syncDividendsForUser(user.id);

    if (summary.newPendingCount > 0) {
      revalidatePath("/proventos");
      revalidatePath("/");
    }

    return NextResponse.json(summary, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível buscar proventos no momento." },
      { status: 500 },
    );
  }
}
