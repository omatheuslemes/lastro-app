"use client";

import { Loader2 } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";

import { signIn, signUp, type AuthFormState } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

const initialState: AuthFormState = { error: null };

const COPY: Record<Mode, { title: string; submit: string; pending: string }> = {
  signin: { title: "Acesse sua carteira", submit: "Entrar", pending: "Entrando…" },
  signup: { title: "Crie sua conta", submit: "Criar conta", pending: "Criando…" },
};

export function LoginForm() {
  const [mode, setMode] = useState<Mode>("signin");
  const [signInState, signInAction, signInPending] = useActionState(signIn, initialState);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, initialState);

  const state = mode === "signin" ? signInState : signUpState;
  const pending = mode === "signin" ? signInPending : signUpPending;
  const copy = COPY[mode];

  useEffect(() => {
    if (signUpState.notice) toast.success(signUpState.notice);
  }, [signUpState]);

  return (
    <Card className="w-full max-w-sm gap-6 p-6 sm:p-8">
      <div className="space-y-4 text-center">
        <Logo className="justify-center" />
        <p className="text-sm text-muted-foreground">{copy.title}</p>
      </div>

      <div
        role="tablist"
        aria-label="Modo de acesso"
        className="grid grid-cols-2 rounded-md border bg-background p-0.5"
      >
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "h-8 rounded-[5px] text-sm transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              mode === m
                ? "bg-secondary font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {m === "signin" ? "Entrar" : "Criar conta"}
          </button>
        ))}
      </div>

      <form
        key={mode}
        action={mode === "signin" ? signInAction : signUpAction}
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="voce@exemplo.com"
            required
            className="h-10 text-base sm:text-sm"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            minLength={mode === "signup" ? 6 : undefined}
            required
            className="h-10 text-base sm:text-sm"
          />
          {mode === "signup" && (
            <p className="text-xs text-muted-foreground">Mínimo de 6 caracteres.</p>
          )}
        </div>

        <p
          role="alert"
          aria-live="polite"
          className={cn("min-h-5 text-sm text-loss", !state.error && "sr-only")}
        >
          {state.error}
        </p>

        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? copy.pending : copy.submit}
        </Button>
      </form>
    </Card>
  );
}
