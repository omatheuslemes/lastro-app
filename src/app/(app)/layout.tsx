import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PrivacySync } from "@/components/providers/privacy-sync";
import { ThemeSync } from "@/components/providers/theme-sync";
import { createClient } from "@/lib/supabase/server";
import type { ThemePreference } from "@/types/database";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Defesa em profundidade: o proxy já redireciona, mas nunca renderize sem usuário.
  if (!user) redirect("/login");

  const { data: settings } = await supabase
    .from("user_settings")
    .select("theme, hide_balances")
    .eq("user_id", user.id)
    .maybeSingle();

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
