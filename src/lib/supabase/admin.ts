import "server-only";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

/**
 * Client Supabase com a `service_role` key — IGNORA RLS.
 *
 * - `import "server-only"` faz o build falhar se este módulo for importado
 *   (direta ou indiretamente) por um Client Component.
 * - A chave nunca tem prefixo `NEXT_PUBLIC_`, portanto o Next.js jamais a
 *   inlina no bundle do browser.
 * - Use apenas em Route Handlers / Server Actions / jobs (ex.: atualizar caches
 *   globais `quotes_cache` e `macro_rates_cache`). Nunca para ler dados de
 *   usuário em nome de outro sem validar a identidade antes.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Supabase admin client: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
