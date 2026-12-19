"use client";

import {
  Check,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  LogOut,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { signOut } from "@/app/actions/auth";
import { THEME_OPTIONS, useThemePreference } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/components/ui-lastro/page-header";
import { cn } from "@/lib/utils";

const subscribeNoop = () => () => {};

function formatSyncTimestamp(iso: string | null, mounted: boolean): string {
  if (!iso) return "Nenhuma sincronização manual realizada ainda.";
  if (!mounted) return "Última sincronização manual registrada.";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "Nenhuma sincronização manual realizada ainda.";
  }

  const formatted = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

  return `Última sincronização: ${formatted}`;
}

function SettingRow({
  title,
  description,
  meta,
  children,
}: {
  title: string;
  description: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        {meta && <p className="mt-1 text-xs text-muted-foreground font-numeric">{meta}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

interface RefreshApiResponse {
  updatedCount?: number;
  fromCacheCount?: number;
  staleSymbols?: string[];
  lastManualSync?: string;
  cooldownRemainingSeconds?: number;
  error?: string;
}

interface MacroSyncApiResponse {
  synced?: boolean;
  latestCdiDate?: string | null;
  latestIpcaDate?: string | null;
  stale?: boolean;
  error?: string;
}

type CsvExportDataset = "portfolio" | "transactions" | "dividends";

interface CsvExportOption {
  dataset: CsvExportDataset;
  label: string;
  successMessage: string;
}

const CSV_EXPORT_OPTIONS: readonly CsvExportOption[] = [
  {
    dataset: "portfolio",
    label: "Posição Atual (.csv)",
    successMessage: "Posição atual exportada com sucesso.",
  },
  {
    dataset: "transactions",
    label: "Movimentações (.csv)",
    successMessage: "Histórico de movimentações exportado.",
  },
  {
    dataset: "dividends",
    label: "Proventos (.csv)",
    successMessage: "Histórico de proventos exportado.",
  },
];

function resolveDownloadFilename(
  contentDisposition: string | null,
  dataset: CsvExportDataset,
): string {
  if (contentDisposition) {
    const match = contentDisposition.match(/filename="?([^";]+)"?/i);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const fallbackDate = new Date().toISOString().slice(0, 10);
  return `lastro-${dataset}-${fallbackDate}.csv`;
}

export function SettingsView({
  email,
  initialLastManualSync = null,
}: {
  email: string;
  initialLastManualSync?: string | null;
}) {
  const router = useRouter();
  const { current, select } = useThemePreference();
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [isSyncing, setIsSyncing] = useState(false);
  const [lastManualSync, setLastManualSync] = useState<string | null>(initialLastManualSync);
  const [exportingMap, setExportingMap] = useState<Record<CsvExportDataset, boolean>>({
    portfolio: false,
    transactions: false,
    dividends: false,
  });

  async function handleExportCsv(option: CsvExportOption) {
    if (exportingMap[option.dataset]) return;

    setExportingMap((prev) => ({ ...prev, [option.dataset]: true }));
    try {
      const res = await fetch(`/api/export/csv?dataset=${option.dataset}`, {
        method: "GET",
        cache: "no-store",
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(errBody.error ?? "Não foi possível gerar o arquivo CSV.");
        return;
      }

      const blob = await res.blob();
      const filename = resolveDownloadFilename(
        res.headers.get("Content-Disposition"),
        option.dataset,
      );

      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      // Atraso curto na revogação garante leitura completa do Blob no Safari iOS / PWA.
      window.setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
      }, 1500);

      toast.success(option.successMessage);
    } catch {
      toast.error("Falha de conexão ao baixar o arquivo CSV.");
    } finally {
      setExportingMap((prev) => ({ ...prev, [option.dataset]: false }));
    }
  }

  async function handleManualSync() {
    if (isSyncing) return;
    setIsSyncing(true);

    try {
      const [quotesRes, macroRes] = await Promise.all([
        fetch("/api/quotes/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
        }),
        fetch("/api/macro/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
        }),
      ]);

      const quotesData = (await quotesRes.json().catch(() => ({}))) as RefreshApiResponse;
      const macroData = (await macroRes.json().catch(() => ({}))) as MacroSyncApiResponse;

      if (quotesRes.status === 429) {
        const seconds = quotesData.cooldownRemainingSeconds ?? 60;
        toast.warning(`Aguarde ${seconds}s antes de atualizar novamente.`);
        return;
      }

      if (!quotesRes.ok) {
        toast.error(quotesData.error ?? "Não foi possível atualizar as cotações.");
        return;
      }

      const syncedIso = quotesData.lastManualSync ?? new Date().toISOString();
      setLastManualSync(syncedIso);
      router.refresh();

      const updatedCount = quotesData.updatedCount ?? 0;
      const fromCacheCount = quotesData.fromCacheCount ?? 0;
      const staleCount = quotesData.staleSymbols?.length ?? 0;
      const macroOk = macroRes.ok && !macroData.stale;

      if (updatedCount === 0 && fromCacheCount === 0 && staleCount === 0) {
        if (macroOk && macroData.synced) {
          toast.success("Taxas do BCB sincronizadas. Nenhum ativo variável na carteira ainda.");
        } else if (macroData.stale) {
          toast.warning("Nenhum ativo variável na carteira. Taxas do BCB mantidas do cache.");
        } else {
          toast.info("Sincronização concluída (dados do cache já estavam atualizados).");
        }
        return;
      }

      if (updatedCount > 0) {
        const quotesLabel =
          updatedCount === 1
            ? "1 cotação atualizada"
            : `${updatedCount} cotações atualizadas`;
        const cacheSuffix =
          fromCacheCount > 0 ? ` (${fromCacheCount} via cache)` : "";
        const macroSuffix = macroOk
          ? " e taxas BCB sincronizadas."
          : " (taxas BCB mantidas do cache).";

        if (staleCount > 0 || !macroOk) {
          toast.warning(`${quotesLabel}${cacheSuffix}${macroSuffix}`);
        } else {
          toast.success(`${quotesLabel}${cacheSuffix}${macroSuffix}`);
        }
        return;
      }

      if (fromCacheCount > 0) {
        toast.info(
          staleCount > 0
            ? `Provedor indisponível: ${fromCacheCount} ${fromCacheCount === 1 ? "cotação mantida" : "cotações mantidas"} do cache.`
            : `${fromCacheCount} ${fromCacheCount === 1 ? "cotação carregada" : "cotações carregadas"} do cache.`,
        );
        return;
      }

      toast.warning("Não foi possível obter novas cotações nos provedores externos.");
    } catch {
      toast.error("Falha de conexão ao sincronizar dados de mercado.");
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="space-y-8">
      <Section title="Aparência" description="Escolha como o Lastro se apresenta.">
        <Card className="gap-0 py-0">
          <div className="px-4 py-4 md:px-5">
            <p className="text-sm font-medium">Tema</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Salvo na sua conta e aplicado em todos os dispositivos.
            </p>
            {current === null ? (
              <div className="mt-4 grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((o) => (
                  <Skeleton key={o.value} className="h-[72px]" />
                ))}
              </div>
            ) : (
              <div role="radiogroup" aria-label="Tema" className="mt-4 grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                  const active = current === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => select(value)}
                      className={cn(
                        "relative flex h-[72px] flex-col items-center justify-center gap-2 rounded-lg border bg-background text-sm transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        active
                          ? "border-foreground font-medium text-foreground"
                          : "text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                      )}
                    >
                      <Icon className="size-[18px]" strokeWidth={1.75} />
                      {label}
                      {active && <Check className="absolute right-2 top-2 size-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </Section>

      <Section title="Dados" description="Cotações e exportação.">
        <Card className="gap-0 py-0">
          <SettingRow
            title="Atualizar cotações"
            description="Busca os preços mais recentes dos seus ativos e indicadores do BCB."
            meta={formatSyncTimestamp(lastManualSync, mounted)}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleManualSync}
              disabled={isSyncing}
            >
              <RefreshCw className={cn(isSyncing && "animate-spin")} />
              {isSyncing ? "Atualizando..." : "Atualizar"}
            </Button>
          </SettingRow>
          <Separator />
          <div className="px-4 py-4 md:px-5">
            <p className="text-sm font-medium">Exportar CSV</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Baixe sua posição atual, movimentações e proventos confirmados para Excel ou Numbers.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {CSV_EXPORT_OPTIONS.map((option) => {
                const isExporting = exportingMap[option.dataset];
                return (
                  <Button
                    key={option.dataset}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isExporting}
                    onClick={() => void handleExportCsv(option)}
                    className="justify-center sm:justify-start"
                  >
                    {isExporting ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Download />
                    )}
                    {option.label}
                  </Button>
                );
              })}
            </div>
          </div>
        </Card>
      </Section>

      <Section title="Fiscal & IRPF" description="Conferência anual para declaração e radar de DARF.">
        <Card className="gap-0 overflow-hidden py-0">
          <Link
            href="/configuracoes/fiscal"
            className="flex min-w-0 items-center justify-between gap-3 px-4 py-4 transition-colors hover:bg-muted/30 md:px-5"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/30">
                <FileText className="size-4 text-foreground" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">Resumo Fiscal & IRPF (31/12)</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Posição em 31/12 para Bens e Direitos, vendas mensais, DARF estimado e proventos do ano.
                </p>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </Card>
      </Section>

      <Section title="Conta">
        <Card className="gap-0 py-0">
          <SettingRow title="Sessão" description={email}>
            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm">
                <LogOut /> Sair da conta
              </Button>
            </form>
          </SettingRow>
        </Card>
      </Section>
    </div>
  );
}
