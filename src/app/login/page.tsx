import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center overflow-x-clip px-4 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <LoginForm />
    </main>
  );
}
