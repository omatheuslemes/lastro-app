import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PrivacySync } from "@/components/providers/privacy-sync";
import { ThemeSync } from "@/components/providers/theme-sync";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import type { ThemePreference } from "@/types/database";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getAuthenticatedUser();

  // Defesa em profundidade: o proxy já redireciona, mas nunca renderize sem usuário.
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: settingsRows } = await supabase
    .from("user_settings")
    .select("theme, hide_balances")
    .eq("user_id", user.id)
    .limit(1);

  const settings = settingsRows?.[0] ?? null;

  return (
    <AppShell email={user.email ?? ""}>
      <ThemeSync theme={(settings?.theme as ThemePreference | undefined) ?? null} />
      <PrivacySync
        hideBalances={
          typeof settings?.hide_balances === "boolean" ? settings.hide_balances : null
        }
      />
      {children}
    </AppShell>
  );
}
