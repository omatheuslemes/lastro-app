import type { ReactNode } from "react";

import { BottomNav } from "@/components/layout/bottom-nav";
import { MobileHeader } from "@/components/layout/mobile-header";
import { NavigationFeedbackProvider } from "@/components/layout/navigation-feedback";
import { Sidebar } from "@/components/layout/sidebar";

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  return (
    <NavigationFeedbackProvider>
      <div className="min-h-dvh overflow-x-clip">
        <Sidebar email={email} />
        <div className="md:pl-60">
          <MobileHeader />
          <main className="mx-auto w-full max-w-5xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 md:px-8 md:pb-12 md:pt-8">
            {children}
          </main>
        </div>
        <BottomNav />
      </div>
    </NavigationFeedbackProvider>
  );
}
