import type { ReactNode } from "react";

/** Título da página para telas >= md (no mobile o título fica no header fixo). */
export function PageHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}): ReactNode {
  return (
    <div className="mb-6 hidden md:block">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/** Seção com título pequeno + conteúdo (cards). */
export function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
