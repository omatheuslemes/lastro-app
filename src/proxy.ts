import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

// Next.js 16: `proxy.ts` substitui `middleware.ts`.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Ignora arquivos estáticos, PWA (manifest, ícones, service worker) e prefetches
     * do Next.js para evitar chamadas redundantes de `getUser()` no proxy.
     * Rotas privadas continuam protegidas em `(app)/layout.tsx` + RLS.
     */
    {
      source:
        "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|manifest\\.json|robots\\.txt|sitemap\\.xml|icons/|sw\\.js|apple-touch-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|css|js|map|txt|xml|webmanifest)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
