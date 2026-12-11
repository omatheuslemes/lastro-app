"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

import type { ThemePreference } from "@/types/database";

/**
 * Aplica uma única vez, ao montar o app, o tema salvo em `user_settings`
 * (fonte da verdade entre dispositivos) sobre o `next-themes` local.
 */
export function ThemeSync({ theme }: { theme: ThemePreference | null }) {
  const { theme: current, setTheme } = useTheme();
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current || !theme || current === undefined) return;
    applied.current = true;
    if (theme !== current) setTheme(theme);
  }, [theme, current, setTheme]);

  return null;
}
