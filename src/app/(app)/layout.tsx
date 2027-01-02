import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PrivacySync } from "@/components/providers/privacy-sync";
import { ThemeSync } from "@/components/providers/theme-sync";
import { getCachedUserSettings } from "@/lib/portfolio/portfolio-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import type { ThemePreference } from "@/types/database";

async function UserPreferencesSync({ userId }: { userId: string }) {
  const settings = await getCachedUserSettings(userId);

  return (
    <>
      <ThemeSync theme={(settings?.theme as ThemePreference | undefined) ?? null} />
      <PrivacySync
        hideBalances={
          typeof settings?.hide_balances === "boolean" ? settings.hide_balances : null
        }
      />
    </>
  );
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getAuthenticatedUser();

  // Defesa em profundidade: o proxy já redireciona, mas nunca renderize sem usuário.
  if (!user) redirect("/login");

  return (
    <AppShell email={user.email ?? ""}>
      <Suspense fallback={null}>
        <UserPreferencesSync userId={user.id} />
      </Suspense>
      {children}
    </AppShell>
  );
}
