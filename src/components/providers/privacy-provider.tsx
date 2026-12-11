"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { saveHideBalancesPreference } from "@/app/actions/auth";
import { HIDDEN_VALUE } from "@/lib/format";

const STORAGE_KEY = "lastro:hide-values";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

// No servidor (e na hidratação) valores sempre visíveis => sem mismatch.
const getServerSnapshot = () => false;

type SetHiddenOptions = {
  /** Quando `false`, atualiza apenas o estado local sem gravar no Supabase. */
  persist?: boolean;
};

type PrivacyContextValue = {
  hidden: boolean;
  toggle: () => void;
  setHidden: (hidden: boolean, options?: SetHiddenOptions) => void;
  /** Retorna a máscara se os valores estiverem ocultos. */
  mask: (formatted: string) => string;
};

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const hidden = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setHidden = useCallback((next: boolean, options?: SetHiddenOptions) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // storage indisponível (modo privado): ignora.
    }
    listeners.forEach((l) => l());

    if (options?.persist !== false) {
      void saveHideBalancesPreference(next).catch(() => {
        // Falha silenciosa de rede: mantém a resposta instantânea local sem travar a UI.
      });
    }
  }, []);

  const toggle = useCallback(() => {
    setHidden(!getSnapshot());
  }, [setHidden]);

  const value = useMemo<PrivacyContextValue>(
    () => ({
      hidden,
      setHidden,
      toggle,
      mask: (formatted) => (hidden ? HIDDEN_VALUE : formatted),
    }),
    [hidden, setHidden, toggle],
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) throw new Error("usePrivacy deve ser usado dentro de <PrivacyProvider>.");
  return ctx;
}
