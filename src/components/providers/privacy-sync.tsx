"use client";

import { useEffect, useRef } from "react";

import { usePrivacy } from "@/components/providers/privacy-provider";

/**
 * Aplica uma única vez, ao montar a área autenticada, a preferência
 * `hide_balances` salva em `user_settings` (fonte da verdade entre dispositivos)
 * sobre o `localStorage` local, sem disparar regravação no banco.
 */
export function PrivacySync({ hideBalances }: { hideBalances: boolean | null }) {
  const { setHidden } = usePrivacy();
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current || hideBalances === null) return;
    applied.current = true;
    setHidden(hideBalances, { persist: false });
  }, [hideBalances, setHidden]);

  return null;
}
