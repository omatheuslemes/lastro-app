"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import type { ThemePreference } from "@/types/database";

export type AuthFormState = { error: string | null; notice?: string | null };

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar.";
  if (m.includes("user already registered")) return "Este e-mail já possui uma conta.";
  if (m.includes("password should be at least"))
    return "A senha deve ter pelo menos 6 caracteres.";
  if (m.includes("rate limit")) return "Muitas tentativas. Aguarde um momento.";
  if (m.includes("invalid email") || m.includes("unable to validate email"))
    return "Informe um e-mail válido.";
  if (m.includes("fetch failed")) return "Não foi possível conectar ao servidor.";
  return "Não foi possível concluir a operação. Tente novamente.";
}

function readCredentials(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  return { email, password };
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const { email, password } = readCredentials(formData);
  if (!email || !password) return { error: "Informe e-mail e senha." };

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: translateAuthError(error.message) };
  } catch (e) {
    return { error: translateAuthError(e instanceof Error ? e.message : "") };
  }

  redirect("/");
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const { email, password } = readCredentials(formData);
  if (!email || !password) return { error: "Informe e-mail e senha." };
  if (password.length < 6) return { error: "A senha deve ter pelo menos 6 caracteres." };

  let hasSession = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: translateAuthError(error.message) };
    hasSession = Boolean(data.session);
  } catch (e) {
    return { error: translateAuthError(e instanceof Error ? e.message : "") };
  }

  if (hasSession) redirect("/");
  // Projeto com confirmação de e-mail ativa: não há sessão até confirmar.
  return {
    error: null,
    notice: "Conta criada. Verifique seu e-mail para confirmar o cadastro e depois entre.",
  };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Persiste a preferência de tema em `user_settings` (upsert por user_id). */
export async function saveThemePreference(theme: ThemePreference): Promise<{ error: string | null }> {
  if (!["system", "light", "dark"].includes(theme)) return { error: "Tema inválido." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sessão expirada." };

  const { error } = await supabase
    .from("user_settings")
    .upsert({ user_id: user.id, theme }, { onConflict: "user_id" });

  return { error: error ? error.message : null };
}

/** Persiste a preferência de ocultar valores em `user_settings` (upsert por user_id). */
export async function saveHideBalancesPreference(
  hideBalances: boolean,
): Promise<{ error: string | null }> {
  if (typeof hideBalances !== "boolean") return { error: "Preferência inválida." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sessão expirada." };

  const { error } = await supabase
    .from("user_settings")
    .upsert(
      {
        user_id: user.id,
        hide_balances: hideBalances,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );

  return { error: error ? error.message : null };
}
