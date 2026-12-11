import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

// Next.js 16: `proxy.ts` substitui `middleware.ts`.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Ignora arquivos estáticos e de PWA (manifest, ícones, service worker):
     * eles precisam ser públicos para o iOS instalar o app.
     */
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
