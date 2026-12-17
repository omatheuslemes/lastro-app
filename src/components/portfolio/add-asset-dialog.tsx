"use client";

import { ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  createFixedIncomeAsset,
  recordVariableTransaction,
  updateFixedIncomeAsset,
} from "@/app/actions/portfolio";
import { TickerCombobox } from "@/components/portfolio/ticker-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBRL, formatQuantity, formatUSD } from "@/lib/format";
import {
  ASSET_CLASS_META,
  FIXED_INCOME_INDEXER_META,
  FIXED_INCOME_TYPE_LABELS,
  VARIABLE_ASSET_CLASSES,
  getTodayIsoSaoPaulo,
  isAutoTaxExemptFixedIncome,
  parseLocaleDecimal,
  type FixedIncomePosition,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type {
  AssetClass,
  Currency,
  FixedIncomeIndexer,
  FixedIncomeType,
  TransactionType,
} from "@/types/database";

export interface VariableTransactionPreset {
  assetClass?: AssetClass;
  ticker?: string;
  name?: string | null;
  type?: TransactionType;
  quantity?: number | null;
  unitPrice?: number | null;
  heldQuantity?: number | null;
  currency?: Currency;
  lockAsset?: boolean;
}

interface LookupApiResponse {
  ticker?: string;
  quoteSymbol?: string;
  name?: string | null;
  currency?: Currency;
  quote?: {
    price: number;
    change_percent: number | null;
    updated_at: string;
  } | null;
  error?: string;
}

type LookupState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "found";
      ticker: string;
      name: string | null;
      price: number;
      currency: Currency;
    }
  | { status: "not_found"; message: string };

const FIXED_INCOME_INDEXERS: readonly FixedIncomeIndexer[] = [
  "cdi",
  "ipca",
  "prefixado",
  "selic",
];

const FIXED_INCOME_TYPES: readonly FixedIncomeType[] = [
  "cdb",
  "lci",
  "lca",
  "tesouro_selic",
  "tesouro_ipca",
  "tesouro_prefixado",
  "debenture",
  "outro",
];

function formatPriceForInput(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "";
  return price >= 1
    ? price.toFixed(2).replace(".", ",")
    : price.toPrecision(6).replace(".", ",");
}

function formatQuantityForInput(quantity: number): string {
  if (!Number.isFinite(quantity) || quantity <= 0) return "";
  return Number.isInteger(quantity)
    ? String(quantity)
    : String(quantity).replace(".", ",");
}

export function AddAssetDialog({
  open,
  onOpenChange,
  defaultTab = "rv",
  initialTab,
  initialAssetClass,
  initialTicker,
  initialQuantity,
  initialUnitPrice,
  variablePreset = null,
  editingFixedIncome = null,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "rv" | "rf";
  initialTab?: "rv" | "rf";
  initialAssetClass?: AssetClass;
  initialTicker?: string;
  initialQuantity?: number | null;
  initialUnitPrice?: number | null;
  variablePreset?: VariableTransactionPreset | null;
  editingFixedIncome?: FixedIncomePosition | null;
  onSuccess?: () => void;
}) {
  const effectiveTab = initialTab ?? defaultTab;
  const effectivePreset: VariableTransactionPreset | null =
    variablePreset ||
    initialAssetClass !== undefined ||
    initialTicker !== undefined ||
    initialQuantity !== undefined ||
    initialUnitPrice !== undefined
      ? {
          ...variablePreset,
          assetClass: initialAssetClass ?? variablePreset?.assetClass,
          ticker: initialTicker ?? variablePreset?.ticker,
          quantity: initialQuantity ?? variablePreset?.quantity,
          unitPrice: initialUnitPrice ?? variablePreset?.unitPrice,
        }
      : null;

  const formKey = `${effectiveTab}:${editingFixedIncome?.id ?? "new"}:${effectivePreset?.assetClass ?? ""}:${effectivePreset?.ticker ?? ""}:${effectivePreset?.type ?? ""}:${effectivePreset?.quantity ?? ""}:${effectivePreset?.unitPrice ?? ""}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && (
          <AddAssetDialogBody
            key={formKey}
            defaultTab={effectiveTab}
            variablePreset={effectivePreset}
            editingFixedIncome={editingFixedIncome}
            onClose={() => onOpenChange(false)}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddAssetDialogBody({
  defaultTab,
  variablePreset,
  editingFixedIncome,
  onClose,
  onSuccess,
}: {
  defaultTab: "rv" | "rf";
  variablePreset: VariableTransactionPreset | null;
  editingFixedIncome: FixedIncomePosition | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const isEditingFixed = editingFixedIncome !== null;
  const isAssetLocked = Boolean(variablePreset?.lockAsset);

  const initialToday = getTodayIsoSaoPaulo();
  const presetClass = variablePreset?.assetClass ?? "acao_br";
  const presetTicker = (variablePreset?.ticker ?? "").toUpperCase();
  const presetQty = variablePreset?.quantity ?? null;
  const presetPrice = variablePreset?.unitPrice ?? null;

  const [activeTab, setActiveTab] = useState<"rv" | "rf">(
    isEditingFixed ? "rf" : defaultTab,
  );

  // Estado Renda Variável
  const [txType, setTxType] = useState<TransactionType>(
    variablePreset?.type ?? "buy",
  );
  const [assetClass, setAssetClass] = useState<AssetClass>(presetClass);
  const [ticker, setTicker] = useState(presetTicker);
  const [assetName, setAssetName] = useState<string | null>(
    variablePreset?.name ?? null,
  );
  const [quantityRaw, setQuantityRaw] = useState(() =>
    presetQty && presetQty > 0 ? formatQuantityForInput(presetQty) : "",
  );
  const [unitPriceRaw, setUnitPriceRaw] = useState(() =>
    presetPrice && presetPrice > 0 ? formatPriceForInput(presetPrice) : "",
  );
  const [executedAt, setExecutedAt] = useState(initialToday);
  const [feesRaw, setFeesRaw] = useState("");
  const [showRvAdvanced, setShowRvAdvanced] = useState(false);
  const [lookupState, setLookupState] = useState<LookupState>(() =>
    presetTicker && presetPrice && presetPrice > 0
      ? {
          status: "found",
          ticker: presetTicker,
          name: variablePreset?.name ?? null,
          price: presetPrice,
          currency:
            variablePreset?.currency ??
            ASSET_CLASS_META[presetClass].defaultCurrency,
        }
      : { status: "idle" },
  );
  const [rvError, setRvError] = useState<string | null>(null);
  const [isSubmittingRv, setIsSubmittingRv] = useState(false);

  // Estado Renda Fixa
  const [fiName, setFiName] = useState(editingFixedIncome?.name ?? "");
  const [fiIssuer, setFiIssuer] = useState(editingFixedIncome?.issuer ?? "");
  const [fiInvestedRaw, setFiInvestedRaw] = useState(() =>
    editingFixedIncome
      ? editingFixedIncome.investedAmount.toFixed(2).replace(".", ",")
      : "",
  );
  const [fiAppliedAt, setFiAppliedAt] = useState(
    editingFixedIncome ? editingFixedIncome.appliedAt.slice(0, 10) : initialToday,
  );
  const [fiIndexer, setFiIndexer] = useState<FixedIncomeIndexer>(
    editingFixedIncome?.indexer ?? "cdi",
  );
  const [fiRateRaw, setFiRateRaw] = useState(
    editingFixedIncome ? String(editingFixedIncome.rate).replace(".", ",") : "100",
  );
  const [fiType, setFiType] = useState<FixedIncomeType | "auto">(
    editingFixedIncome?.type ?? "auto",
  );
  const [fiMaturityAt, setFiMaturityAt] = useState(
    editingFixedIncome?.maturityDate?.slice(0, 10) ?? "",
  );
  const [fiIsTaxExempt, setFiIsTaxExempt] = useState<boolean>(
    editingFixedIncome?.isTaxExempt ?? false,
  );
  const [fiTaxExemptTouched, setFiTaxExemptTouched] = useState<boolean>(
    editingFixedIncome
      ? editingFixedIncome.isTaxExempt ||
          isAutoTaxExemptFixedIncome(
            editingFixedIncome.name,
            editingFixedIncome.type,
          )
      : false,
  );
  const [fiIsEmergencyFund, setFiIsEmergencyFund] = useState<boolean>(
    editingFixedIncome?.isEmergencyFund ?? false,
  );
  const [fiNotes, setFiNotes] = useState(editingFixedIncome?.notes ?? "");
  const [showRfAdvanced, setShowRfAdvanced] = useState(
    Boolean(editingFixedIncome?.maturityDate || editingFixedIncome?.notes),
  );
  const [rfError, setRfError] = useState<string | null>(null);
  const [isSubmittingRf, setIsSubmittingRf] = useState(false);

  const lookupAbortRef = useRef<AbortController | null>(null);
  const lastLookedUpKeyRef = useRef<string>(
    presetTicker ? `${presetClass}:${presetTicker}` : "",
  );

  const abortOngoingLookup = useCallback(() => {
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
      lookupAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortOngoingLookup();
    };
  }, [abortOngoingLookup]);

  const runLookup = useCallback(
    async (
      rawTicker: string,
      targetClass: AssetClass,
      options?: {
        forceRefresh?: boolean;
        skipIfAlreadyLookedUp?: boolean;
        fallbackName?: string | null;
      },
    ) => {
      const cleaned = rawTicker.trim().toUpperCase().replace(/\s+/g, "");
      if (!cleaned) {
        setLookupState({ status: "idle" });
        return;
      }

      const key = `${targetClass}:${cleaned}`;
      if (
        options?.skipIfAlreadyLookedUp &&
        lastLookedUpKeyRef.current === key
      ) {
        return;
      }

      abortOngoingLookup();
      const controller = new AbortController();
      lookupAbortRef.current = controller;

      setLookupState({ status: "loading" });

      try {
        const params = new URLSearchParams({
          ticker: cleaned,
          assetClass: targetClass,
          force: options?.forceRefresh === false ? "false" : "true",
        });

        const res = await fetch(`/api/quotes/lookup?${params.toString()}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const data = (await res.json().catch(() => ({}))) as LookupApiResponse;
        lastLookedUpKeyRef.current = key;

        if (!res.ok || !data.quote || !Number.isFinite(data.quote.price)) {
          setLookupState({
            status: "not_found",
            message:
              data.error ??
              "Ativo não encontrado na cotação ao vivo. Você pode informar o preço unitário manualmente.",
          });
          return;
        }

        const resolvedCurrency =
          data.currency ?? ASSET_CLASS_META[targetClass].defaultCurrency;
        const resolvedName = data.name || options?.fallbackName || null;

        setAssetName(resolvedName);
        setUnitPriceRaw(formatPriceForInput(data.quote.price));
        setLookupState({
          status: "found",
          ticker: data.ticker ?? cleaned,
          name: resolvedName,
          price: data.quote.price,
          currency: resolvedCurrency,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setLookupState({
          status: "not_found",
          message:
            "Não foi possível consultar a cotação agora. Informe o preço unitário manualmente.",
        });
      }
    },
    [abortOngoingLookup],
  );

  const rvCurrency: Currency =
    lookupState.status === "found"
      ? lookupState.currency
      : variablePreset?.currency ?? ASSET_CLASS_META[assetClass].defaultCurrency;

  const parsedQty = parseLocaleDecimal(quantityRaw);
  const parsedPrice = parseLocaleDecimal(unitPriceRaw);
  const parsedFees = feesRaw.trim() ? parseLocaleDecimal(feesRaw) : 0;

  const rvOperationSummary = useMemo(() => {
    if (
      !Number.isFinite(parsedQty) ||
      parsedQty <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      return null;
    }

    const subtotal = parsedQty * parsedPrice;
    const validFees = Number.isFinite(parsedFees) && parsedFees >= 0 ? parsedFees : 0;
    const totalWithFees =
      txType === "buy" ? subtotal + validFees : Math.max(0, subtotal - validFees);

    return {
      subtotal,
      fees: validFees,
      totalWithFees,
    };
  }, [parsedQty, parsedPrice, parsedFees, txType]);

  function formatMoneyValue(value: number, currency: Currency) {
    return currency === "USD" ? formatUSD(value) : formatBRL(value);
  }

  async function handleSubmitRv(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingRv) return;
    setRvError(null);

    const cleanedTicker = ticker.trim().toUpperCase();
    if (!cleanedTicker) {
      setRvError("Selecione ou informe o ticker do ativo.");
      return;
    }

    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setRvError("Informe uma quantidade válida maior que zero.");
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setRvError("Informe um preço unitário válido maior que zero.");
      return;
    }

    if (feesRaw.trim() && (!Number.isFinite(parsedFees) || parsedFees < 0)) {
      setRvError("Taxas e corretagem não podem ser negativas.");
      return;
    }

    setIsSubmittingRv(true);
    try {
      const res = await recordVariableTransaction({
        assetClass,
        ticker: cleanedTicker,
        name: assetName,
        type: txType,
        quantity: parsedQty,
        unitPrice: parsedPrice,
        fees: Number.isFinite(parsedFees) && parsedFees >= 0 ? parsedFees : 0,
        executedAt,
      });

      if (!res.ok) {
        setRvError(res.error ?? "Não foi possível salvar o lançamento.");
        return;
      }

      toast.success(
        txType === "buy"
          ? `Compra de ${cleanedTicker} registrada.`
          : `Venda de ${cleanedTicker} registrada.`,
      );
      onClose();
      onSuccess?.();
      router.refresh();
    } catch {
      setRvError("Erro de conexão ao salvar o lançamento.");
    } finally {
      setIsSubmittingRv(false);
    }
  }

  async function handleSubmitRf(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingRf) return;
    setRfError(null);

    const trimmedName = fiName.trim();
    if (!trimmedName) {
      setRfError("Informe o nome do título.");
      return;
    }

    const investedAmount = parseLocaleDecimal(fiInvestedRaw);
    if (!Number.isFinite(investedAmount) || investedAmount <= 0) {
      setRfError("Informe um valor aplicado maior que zero.");
      return;
    }

    const rate = parseLocaleDecimal(fiRateRaw);
    if (!Number.isFinite(rate) || (fiIndexer !== "ipca" && rate <= 0) || rate < 0) {
      setRfError("Informe uma taxa válida para o título.");
      return;
    }

    if (!fiAppliedAt) {
      setRfError("Informe a data da aplicação.");
      return;
    }

    setIsSubmittingRf(true);
    try {
      const payload = {
        name: trimmedName,
        issuer: fiIssuer.trim() || null,
        type: fiType === "auto" ? undefined : fiType,
        indexer: fiIndexer,
        rate,
        investedAmount,
        appliedAt: fiAppliedAt,
        maturityAt: fiMaturityAt.trim() || null,
        isTaxExempt: fiIsTaxExempt,
        isEmergencyFund: fiIsEmergencyFund,
        notes: fiNotes.trim() || null,
      };

      const res = editingFixedIncome
        ? await updateFixedIncomeAsset(editingFixedIncome.id, payload)
        : await createFixedIncomeAsset(payload);

      if (!res.ok) {
        setRfError(res.error ?? "Não foi possível salvar o título.");
        return;
      }

      if (res.warning) {
        toast.warning(res.warning);
      } else {
        toast.success(
          editingFixedIncome
            ? "Título de Renda Fixa atualizado."
            : "Título de Renda Fixa adicionado.",
        );
      }

      onClose();
      onSuccess?.();
      router.refresh();
    } catch {
      setRfError("Erro de conexão ao salvar o título.");
    } finally {
      setIsSubmittingRf(false);
    }
  }

  const indexerMeta = FIXED_INCOME_INDEXER_META[fiIndexer];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="truncate">
          {isEditingFixed
            ? "Editar Renda Fixa"
            : isAssetLocked
              ? `${txType === "buy" ? "Comprar" : "Vender"} ${ticker}`
              : "Novo lançamento"}
        </DialogTitle>
        <DialogDescription>
          {isEditingFixed
            ? "Atualize os dados do título para recalcular a rentabilidade."
            : "Registre operações em segundos com cotação automática."}
        </DialogDescription>
      </DialogHeader>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "rv" | "rf")}
        className="w-full min-w-0"
      >
        {!isEditingFixed && !isAssetLocked && (
          <TabsList className="grid w-full min-w-0 grid-cols-2">
            <TabsTrigger value="rv">Renda Variável</TabsTrigger>
            <TabsTrigger value="rf">Renda Fixa</TabsTrigger>
          </TabsList>
        )}

        {/* -------------------- RENDA VARIÁVEL -------------------- */}
        <TabsContent
          value="rv"
          className={cn("min-w-0", !isEditingFixed && !isAssetLocked && "mt-3")}
        >
          <form onSubmit={handleSubmitRv} className="w-full min-w-0 space-y-3.5">
            {/* Toggle segmentado Compra / Venda */}
            <div
              role="radiogroup"
              aria-label="Tipo de operação"
              className="grid w-full min-w-0 grid-cols-2 rounded-lg border bg-muted p-0.5"
            >
              {(
                [
                  { value: "buy", label: "Compra" },
                  { value: "sell", label: "Venda" },
                ] as const
              ).map((option) => {
                const active = txType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setTxType(option.value);
                      setRvError(null);
                    }}
                    className={cn(
                      "h-8 min-w-0 truncate rounded-md px-2 text-sm font-medium transition-colors",
                      active
                        ? "border border-border bg-card text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Classe do ativo */}
            <div className="w-full min-w-0 space-y-1.5">
              <Label htmlFor="rv-class">Classe</Label>
              <Select
                value={assetClass}
                disabled={isAssetLocked}
                onValueChange={(val) => {
                  const nextClass = val as AssetClass;
                  setAssetClass(nextClass);
                  abortOngoingLookup();
                  lastLookedUpKeyRef.current = "";
                  setTicker("");
                  setAssetName(null);
                  setUnitPriceRaw("");
                  setLookupState({ status: "idle" });
                  setRvError(null);
                }}
              >
                <SelectTrigger id="rv-class" className="h-9 w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VARIABLE_ASSET_CLASSES.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      {ASSET_CLASS_META[cls].singularLabel}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Ticker Combobox com catálogo instantâneo + busca remota */}
            <div className="w-full min-w-0 space-y-1.5">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <Label htmlFor="rv-ticker">Ticker / Ativo</Label>
                {ticker.trim() && (
                  <button
                    type="button"
                    disabled={lookupState.status === "loading"}
                    onClick={() =>
                      void runLookup(ticker, assetClass, {
                        forceRefresh: true,
                        fallbackName: assetName,
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                  >
                    {lookupState.status === "loading" ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3" />
                    )}
                    Atualizar cotação
                  </button>
                )}
              </div>

              <TickerCombobox
                id="rv-ticker"
                assetClass={assetClass}
                value={ticker}
                selectedName={assetName}
                disabled={isAssetLocked}
                placeholder={ASSET_CLASS_META[assetClass].placeholder}
                onSelect={({ ticker: nextTicker, name: nextName }) => {
                  setTicker(nextTicker);
                  setAssetName(nextName);
                  setRvError(null);
                  void runLookup(nextTicker, assetClass, {
                    forceRefresh: true,
                    fallbackName: nextName,
                  });
                }}
              />
            </div>

            {/* Feedback inline da cotação */}
            {lookupState.status === "loading" && (
              <div className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 shrink-0 animate-spin" />
                <span className="min-w-0 truncate">
                  Buscando cotação atual de {ticker.trim().toUpperCase()}...
                </span>
              </div>
            )}

            {lookupState.status === "found" && (
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="shrink-0 font-mono font-semibold text-foreground">
                    {lookupState.ticker}
                  </span>
                  {lookupState.name && (
                    <span className="min-w-0 truncate text-muted-foreground">
                      · {lookupState.name}
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-medium text-foreground font-numeric">
                  {formatMoneyValue(lookupState.price, lookupState.currency)}
                </span>
              </div>
            )}

            {lookupState.status === "not_found" && (
              <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs break-words text-muted-foreground">
                {lookupState.message}
              </div>
            )}

            {/* Quantidade e Preço unitário */}
            <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="w-full min-w-0 space-y-1.5">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <Label htmlFor="rv-quantity">Quantidade</Label>
                  {txType === "sell" &&
                    variablePreset?.heldQuantity !== null &&
                    variablePreset?.heldQuantity !== undefined &&
                    variablePreset.heldQuantity > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuantityRaw(
                            String(variablePreset.heldQuantity).replace(".", ","),
                          )
                        }
                        className="shrink-0 text-[11px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground font-numeric"
                      >
                        Máx: {formatQuantity(variablePreset.heldQuantity)}
                      </button>
                    )}
                </div>
                <Input
                  id="rv-quantity"
                  inputMode="decimal"
                  placeholder={assetClass === "cripto" ? "0,0025" : "100"}
                  value={quantityRaw}
                  onChange={(e) => setQuantityRaw(e.target.value)}
                  className="h-9 w-full min-w-0 font-numeric"
                />
              </div>

              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rv-price">
                  Preço unitário ({rvCurrency === "USD" ? "US$" : "R$"})
                </Label>
                <Input
                  id="rv-price"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={unitPriceRaw}
                  onChange={(e) => setUnitPriceRaw(e.target.value)}
                  className="h-9 w-full min-w-0 font-numeric"
                />
              </div>
            </div>

            {/* Total da operação em tempo real */}
            <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-xs">
              <span className="min-w-0 truncate text-muted-foreground">
                {rvOperationSummary && rvOperationSummary.fees > 0
                  ? txType === "buy"
                    ? "Total (com taxas)"
                    : "Total líquido (após taxas)"
                  : "Total da operação"}
              </span>
              <span className="shrink-0 text-sm font-semibold text-foreground font-numeric">
                {rvOperationSummary
                  ? formatMoneyValue(rvOperationSummary.totalWithFees, rvCurrency)
                  : "—"}
              </span>
            </div>

            {/* Opções avançadas colapsáveis */}
            <div className="w-full min-w-0 rounded-lg border">
              <button
                type="button"
                onClick={() => setShowRvAdvanced((v) => !v)}
                className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="min-w-0 truncate">
                  Opções avançadas (data / taxas)
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 transition-transform",
                    showRvAdvanced && "rotate-180",
                  )}
                />
              </button>
              {showRvAdvanced && (
                <div className="grid w-full min-w-0 grid-cols-1 gap-3 border-t px-3 py-3 sm:grid-cols-2">
                  <div className="w-full min-w-0 space-y-1.5">
                    <Label htmlFor="rv-date">Data da operação</Label>
                    <Input
                      id="rv-date"
                      type="date"
                      value={executedAt}
                      onChange={(e) => setExecutedAt(e.target.value)}
                      className="h-9 w-full max-w-full min-w-0 appearance-none font-numeric"
                    />
                  </div>
                  <div className="w-full min-w-0 space-y-1.5">
                    <Label htmlFor="rv-fees">
                      Taxas ({rvCurrency === "USD" ? "US$" : "R$"})
                    </Label>
                    <Input
                      id="rv-fees"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={feesRaw}
                      onChange={(e) => setFeesRaw(e.target.value)}
                      className="h-9 w-full min-w-0 font-numeric"
                    />
                  </div>
                </div>
              )}
            </div>

            {rvError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs break-words text-destructive">
                {rvError}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmittingRv}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmittingRv}>
                {isSubmittingRv && <Loader2 className="size-4 animate-spin" />}
                {txType === "buy" ? "Salvar compra" : "Salvar venda"}
              </Button>
            </DialogFooter>
          </form>
        </TabsContent>

        {/* -------------------- RENDA FIXA -------------------- */}
        <TabsContent
          value="rf"
          className={cn("min-w-0", !isEditingFixed && !isAssetLocked && "mt-3")}
        >
          <form onSubmit={handleSubmitRf} className="w-full min-w-0 space-y-3.5">
            <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-name">Nome do título</Label>
                <Input
                  id="rf-name"
                  value={fiName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setFiName(nextName);
                    if (!fiTaxExemptTouched) {
                      setFiIsTaxExempt(
                        isAutoTaxExemptFixedIncome(nextName, fiType),
                      );
                    }
                  }}
                  placeholder="CDB Liquidez Diária"
                  className="h-9 w-full min-w-0"
                />
              </div>
              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-issuer">Emissor</Label>
                <Input
                  id="rf-issuer"
                  value={fiIssuer}
                  onChange={(e) => setFiIssuer(e.target.value)}
                  placeholder="Nubank, Inter, Tesouro Nacional"
                  className="h-9 w-full min-w-0"
                />
              </div>
            </div>

            <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-amount">Valor aplicado (R$)</Label>
                <Input
                  id="rf-amount"
                  inputMode="decimal"
                  value={fiInvestedRaw}
                  onChange={(e) => setFiInvestedRaw(e.target.value)}
                  placeholder="5.000,00"
                  className="h-9 w-full min-w-0 font-numeric"
                />
              </div>
              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-applied-at">Data da aplicação</Label>
                <Input
                  id="rf-applied-at"
                  type="date"
                  value={fiAppliedAt}
                  onChange={(e) => setFiAppliedAt(e.target.value)}
                  className="h-9 w-full max-w-full min-w-0 appearance-none font-numeric"
                />
              </div>
            </div>

            <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-indexer">Indexador</Label>
                <Select
                  value={fiIndexer}
                  onValueChange={(val) => {
                    const nextIndexer = val as FixedIncomeIndexer;
                    setFiIndexer(nextIndexer);
                    if (!isEditingFixed) {
                      if (
                        (nextIndexer === "cdi" || nextIndexer === "selic") &&
                        !fiRateRaw.trim()
                      ) {
                        setFiRateRaw("100");
                      } else if (
                        (nextIndexer === "ipca" || nextIndexer === "prefixado") &&
                        fiRateRaw.trim() === "100"
                      ) {
                        setFiRateRaw("");
                      }
                    }
                  }}
                >
                  <SelectTrigger id="rf-indexer" className="h-9 w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FIXED_INCOME_INDEXERS.map((idx) => (
                      <SelectItem key={idx} value={idx}>
                        {FIXED_INCOME_INDEXER_META[idx].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-full min-w-0 space-y-1.5">
                <Label htmlFor="rf-rate" className="truncate">
                  {indexerMeta.rateLabel}
                </Label>
                <Input
                  id="rf-rate"
                  inputMode="decimal"
                  value={fiRateRaw}
                  onChange={(e) => setFiRateRaw(e.target.value)}
                  placeholder={indexerMeta.ratePlaceholder}
                  className="h-9 w-full min-w-0 font-numeric"
                />
              </div>
            </div>

            {/* Tributação e Reserva de Emergência */}
            <div className="w-full min-w-0 divide-y rounded-lg border">
              <label
                htmlFor="rf-tax-exempt"
                className="flex w-full min-w-0 cursor-pointer items-start justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground">
                    Isento de IR
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    LCI, LCA, CRI ou CRA (0% de IOF e IR)
                  </p>
                </div>
                <input
                  id="rf-tax-exempt"
                  type="checkbox"
                  checked={fiIsTaxExempt}
                  onChange={(e) => {
                    setFiTaxExemptTouched(true);
                    setFiIsTaxExempt(e.target.checked);
                  }}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-border accent-foreground"
                />
              </label>

              <label
                htmlFor="rf-emergency-fund"
                className="flex w-full min-w-0 cursor-pointer items-start justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground">
                    Reserva de Emergência
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    Soma no patrimônio, mas não entra na meta da estratégia
                  </p>
                </div>
                <input
                  id="rf-emergency-fund"
                  type="checkbox"
                  checked={fiIsEmergencyFund}
                  onChange={(e) => setFiIsEmergencyFund(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-border accent-foreground"
                />
              </label>
            </div>

            {/* Opções avançadas RF */}
            <div className="w-full min-w-0 rounded-lg border">
              <button
                type="button"
                onClick={() => setShowRfAdvanced((v) => !v)}
                className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="min-w-0 truncate">
                  Opções avançadas (tipo / vencimento / notas)
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 transition-transform",
                    showRfAdvanced && "rotate-180",
                  )}
                />
              </button>
              {showRfAdvanced && (
                <div className="w-full min-w-0 space-y-3 border-t px-3 py-3">
                  <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="w-full min-w-0 space-y-1.5">
                      <Label htmlFor="rf-type">Tipo do título</Label>
                      <Select
                        value={fiType}
                        onValueChange={(val) => {
                          const nextType = val as FixedIncomeType | "auto";
                          setFiType(nextType);
                          if (!fiTaxExemptTouched) {
                            setFiIsTaxExempt(
                              isAutoTaxExemptFixedIncome(fiName, nextType),
                            );
                          }
                        }}
                      >
                        <SelectTrigger id="rf-type" className="h-9 w-full min-w-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Automático</SelectItem>
                          {FIXED_INCOME_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {FIXED_INCOME_TYPE_LABELS[t]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="w-full min-w-0 space-y-1.5">
                      <Label htmlFor="rf-maturity">Vencimento</Label>
                      <Input
                        id="rf-maturity"
                        type="date"
                        value={fiMaturityAt}
                        onChange={(e) => setFiMaturityAt(e.target.value)}
                        className="h-9 w-full max-w-full min-w-0 appearance-none font-numeric"
                      />
                    </div>
                  </div>
                  <div className="w-full min-w-0 space-y-1.5">
                    <Label htmlFor="rf-notes">Observações</Label>
                    <Input
                      id="rf-notes"
                      value={fiNotes}
                      onChange={(e) => setFiNotes(e.target.value)}
                      placeholder="Liquidez diária, isento de IR, etc."
                      className="h-9 w-full min-w-0"
                    />
                  </div>
                </div>
              )}
            </div>

            {rfError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs break-words text-destructive">
                {rfError}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmittingRf}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmittingRf}>
                {isSubmittingRf && <Loader2 className="size-4 animate-spin" />}
                {isEditingFixed ? "Salvar alterações" : "Salvar título"}
              </Button>
            </DialogFooter>
          </form>
        </TabsContent>
      </Tabs>
    </>
  );
}
