import { redirect } from "next/navigation";

import { SettingsView } from "@/components/settings/settings-view";
import { PageHeader } from "@/components/ui-lastro/page-header";
import { createClient } from "@/lib/supabase/server";

export default async function ConfiguracoesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: settings } = await supabase
    .from("user_settings")
    .select("last_manual_sync")
    .eq("user_id", user.id)
    .maybeSingle();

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
