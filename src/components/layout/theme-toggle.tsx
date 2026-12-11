"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { saveThemePreference } from "@/app/actions/auth";
import { cn } from "@/lib/utils";
import type { ThemePreference } from "@/types/database";

export const THEME_OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "Sistema", icon: Monitor },
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
];

const subscribeNoop = () => () => {};

/**
 * Hook que sincroniza o tema entre `next-themes` (aplicação imediata, localStorage)
 * e `user_settings` (persistência entre dispositivos).
 */
export function useThemePreference() {
  const { theme, setTheme } = useTheme();
  // `theme` só é conhecido após a hidratação; evita mismatch de SSR.
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const current: ThemePreference | null = mounted ? ((theme as ThemePreference) ?? "system") : null;

  async function select(next: ThemePreference) {
    setTheme(next);
    const { error } = await saveThemePreference(next);
    if (error) {
      toast.error("Tema aplicado neste dispositivo, mas não foi possível salvar na sua conta.");
    }
  }

  return { current, select };
}

/** Controle segmentado compacto (ícones) — atalho de tema na sidebar. */
export function ThemeToggle({ className }: { className?: string }) {
  const { current, select } = useThemePreference();

  return (
    <div
      role="radiogroup"
      aria-label="Tema"
      className={cn("inline-flex rounded-md border bg-background p-0.5", className)}
    >
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = current === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => select(value)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-[5px] text-muted-foreground transition-colors",
              "hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active && "bg-secondary text-foreground",
            )}
          >
            <Icon className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}
