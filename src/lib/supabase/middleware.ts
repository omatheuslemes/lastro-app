import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/types/database";

const AUTH_ROUTE = "/login";

/**
 * Renova a sessão do Supabase e aplica a proteção de rotas.
 * Chamado pelo `proxy.ts` (convenção do Next.js 16, antigo `middleware.ts`).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  let user = null;

  const { pathname } = request.nextUrl;
  const isAuthRoute = pathname === AUTH_ROUTE;
  const isApiRoute = pathname.startsWith("/api/");

  // Fast-path: sem cookie de sessão do Supabase (`sb-*`), não há JWT para validar
  // nem renovar. Falha fechada (redireciona rotas privadas direto para `/login`
  // sem pagar um round-trip de rede ao Supabase Auth).
  const hasSupabaseAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));

  if (hasSupabaseAuthCookie) {
    try {
      const supabase = createServerClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
              cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
              response = NextResponse.next({ request });
              cookiesToSet.forEach(({ name, value, options }) =>
                response.cookies.set(name, value, options),
              );
            },
          },
        },
      );

      // Não coloque lógica entre createServerClient e getUser(): getUser valida o
      // JWT no servidor do Supabase (getSession() não é confiável no servidor).
      const { data } = await supabase.auth.getUser();
      user = data.user;
    } catch {
      // Env inválida ou Supabase inacessível: falha fechada (trata como não autenticado).
      user = null;
    }
  }

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Preserva cookies de sessão renovados no redirect.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (!user && !isAuthRoute && !isApiRoute) return redirectTo(AUTH_ROUTE);
  if (user && isAuthRoute) return redirectTo("/");

  return response;
}
