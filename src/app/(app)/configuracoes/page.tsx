import { redirect } from "next/navigation";

import { SettingsView } from "@/components/settings/settings-view";
import { PageHeader } from "@/components/ui-lastro/page-header";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";

export default async function ConfiguracoesPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: settingsRows } = await supabase
    .from("user_settings")
    .select("last_manual_sync")
    .eq("user_id", user.id)
    .limit(1);

  const settings = settingsRows?.[0] ?? null;

  return (
    <div className="space-y-8">
      <PageHeader title="Configurações" description="Preferências da conta e do aplicativo." />
      <SettingsView
        email={user.email ?? ""}
        initialLastManualSync={settings?.last_manual_sync ?? null}
      />
    </div>
  );
}
