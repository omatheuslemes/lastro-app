"use client";

import { Check, ChevronsUpDown, CornerDownLeft, Loader2, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  extractCustomTickerCandidate,
  searchLocalTickerCatalog,
  type TickerCatalogItem,
} from "@/lib/market/ticker-catalog";
import { cn } from "@/lib/utils";
import type { AssetClass } from "@/types/database";

interface SearchApiResponse {
  items?: TickerCatalogItem[];
}

export interface TickerComboboxProps {
  id?: string;
  assetClass: AssetClass;
  value: string;
  selectedName?: string | null;
  disabled?: boolean;
  placeholder?: string;
  onSelect: (selection: { ticker: string; name: string | null }) => void;
}

const REMOTE_DEBOUNCE_MS = 250;

export function TickerCombobox({
  id,
  assetClass,
  value,
  selectedName,
  disabled = false,
  placeholder = "PETR4",
  onSelect,
}: TickerComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remoteState, setRemoteState] = useState<{
    key: string;
    items: TickerCatalogItem[];
  }>({ key: "", items: [] });
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  // Busca local instantânea (0ms) por ticker ou nome da empresa.
  const localItems = useMemo(
    () => searchLocalTickerCatalog(assetClass, query, 35),
    [assetClass, query],
  );

  const trimmedQuery = query.trim();
  const currentRemoteKey = `${assetClass}:${trimmedQuery.toLowerCase()}`;
  const shouldSearchRemote = isOpen && !disabled && trimmedQuery.length >= 1;
  const isSearchingRemote =
    shouldSearchRemote && remoteState.key !== currentRemoteKey;

  // Busca remota (Yahoo Finance / Binance Vision) com debounce de 250ms.
  useEffect(() => {
    if (!shouldSearchRemote || remoteState.key === currentRemoteKey) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: trimmedQuery,
          assetClass,
        });
        const res = await fetch(`/api/quotes/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!res.ok) {
          setRemoteState({ key: currentRemoteKey, items: [] });
          return;
        }
        const data = (await res.json().catch(() => ({}))) as SearchApiResponse;
        if (!cancelled) {
          setRemoteState({
            key: currentRemoteKey,
            items: Array.isArray(data.items) ? data.items : [],
          });
        }
      } catch {
        // Silencioso: encerra o estado de busca mantendo o catálogo local sem erro na UI.
        if (!cancelled) {
          setRemoteState({ key: currentRemoteKey, items: [] });
        }
      }
    }, REMOTE_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [assetClass, currentRemoteKey, remoteState.key, shouldSearchRemote, trimmedQuery]);

  // Mescla catálogo local (0ms) + resultados remotos coerentes sem duplicatas.
  const mergedItems = useMemo(() => {
    const activeRemote =
      trimmedQuery.length >= 1 && remoteState.key === currentRemoteKey
        ? remoteState.items
        : [];

    if (activeRemote.length === 0) {
      return localItems;
    }

    const combined: TickerCatalogItem[] = [];
    const seen = new Set<string>();

    for (const item of localItems) {
      const key = item.ticker.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }

    for (const item of activeRemote) {
      const key = item.ticker.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }

    return combined;
  }, [currentRemoteKey, localItems, remoteState.items, remoteState.key, trimmedQuery.length]);

  const customCandidate = useMemo(() => {
    const candidate = extractCustomTickerCandidate(query, assetClass);
    if (!candidate) return null;
    const alreadyInList = mergedItems.some(
      (item) => item.ticker.toUpperCase() === candidate.toUpperCase(),
    );
    return alreadyInList ? null : candidate;
  }, [assetClass, mergedItems, query]);

  const totalOptionsCount = mergedItems.length + (customCandidate ? 1 : 0);
  const safeHighlightedIndex =
    totalOptionsCount > 0 ? Math.min(highlightedIndex, totalOptionsCount - 1) : -1;

  // Fecha o painel apenas ao tocar/clicar fora do componente (nunca ao rolar a lista no iOS).
  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDownOutside(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && containerRef.current && !containerRef.current.contains(target)) {
        setIsOpen(false);
        setQuery("");
      }
    }

    document.addEventListener("pointerdown", handlePointerDownOutside);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
    };
  }, [isOpen]);

  function commitSelection(ticker: string, name: string | null) {
    setIsOpen(false);
    setQuery("");
    onSelect({ ticker: ticker.trim().toUpperCase(), name });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        setQuery("");
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
        return;
      }
      if (totalOptionsCount > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalOptionsCount);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
        return;
      }
      if (totalOptionsCount > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalOptionsCount) % totalOptionsCount);
      }
      return;
    }

    if (e.key === "Enter") {
      if (!isOpen) return;
      e.preventDefault();
      if (safeHighlightedIndex >= 0 && safeHighlightedIndex < mergedItems.length) {
        const chosen = mergedItems[safeHighlightedIndex];
        commitSelection(chosen.ticker, chosen.name);
        return;
      }
      if (customCandidate) {
        commitSelection(customCandidate, null);
        return;
      }
      const fallback = extractCustomTickerCandidate(query, assetClass);
      if (fallback) {
        commitSelection(fallback, null);
      }
    }
  }

  if (disabled) {
    return (
      <div
        className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-input/50 px-2.5 text-sm opacity-70 dark:bg-input/80"
        aria-disabled="true"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 font-mono font-semibold text-foreground">
            {value || placeholder}
          </span>
          {selectedName && (
            <span className="truncate text-xs text-muted-foreground">
              · {selectedName}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full min-w-0 max-w-full">
      {/* Campo de busca / trigger do Combobox */}
      <div
        className={cn(
          "flex h-9 w-full min-w-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 transition-colors",
          "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        )}
      >
        <Search className="size-3.5 shrink-0 text-muted-foreground" />

        <div className="relative flex h-full min-w-0 flex-1 items-center gap-1.5">
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            value={isOpen ? query : value}
            onFocus={() => {
              if (!isOpen) {
                setIsOpen(true);
                setQuery("");
                setHighlightedIndex(0);
              }
            }}
            onClick={() => {
              if (!isOpen) {
                setIsOpen(true);
                setQuery("");
                setHighlightedIndex(0);
              }
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightedIndex(0);
              if (!isOpen) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              value
                ? `${value} — buscar ativo...`
                : `Ticker ou empresa (ex.: ${placeholder})`
            }
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className={cn(
              "h-full min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground outline-none sm:text-sm",
              !isOpen && value && "w-auto flex-none font-mono text-sm font-semibold",
            )}
            size={!isOpen && value ? Math.max(value.length, 4) : undefined}
          />
          {!isOpen && value && selectedName && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                setIsOpen(true);
                setQuery("");
                setHighlightedIndex(0);
                inputRef.current?.focus();
              }}
              className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground"
            >
              · {selectedName}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isOpen && isSearchingRemote && (
            <Loader2
              className="size-3.5 animate-spin text-muted-foreground"
              aria-label="Buscando ativos"
            />
          )}

          {isOpen && query && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                setHighlightedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Limpar busca"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setQuery("");
              } else {
                setIsOpen(true);
                setQuery("");
                setHighlightedIndex(0);
                inputRef.current?.focus();
              }
            }}
            aria-label={isOpen ? "Fechar lista de ativos" : "Abrir lista de ativos"}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <ChevronsUpDown className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Lista inline embutida no fluxo do modal (100% estável no iOS Safari) */}
      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Sugestões de ativos"
          className="mt-1.5 max-h-52 w-full min-w-0 max-w-full divide-y overflow-x-hidden overflow-y-auto overscroll-contain rounded-md border border-border bg-card touch-pan-y sm:max-h-56"
        >
          {mergedItems.length === 0 && !customCandidate ? (
            <div className="px-3 py-3 text-xs text-muted-foreground">
              {isSearchingRemote
                ? "Consultando mercado..."
                : "Nenhum ativo encontrado. Digite o código exato do ticker para usar."}
            </div>
          ) : (
            mergedItems.map((item, idx) => {
              const isSelected = value.toUpperCase() === item.ticker.toUpperCase();
              const isHighlighted = idx === safeHighlightedIndex;

              return (
                <button
                  key={`${item.assetClass}:${item.ticker}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => commitSelection(item.ticker, item.name)}
                  className={cn(
                    "flex w-full min-w-0 items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition-colors",
                    isHighlighted
                      ? "bg-muted/70 text-foreground"
                      : "text-foreground hover:bg-muted/50",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="shrink-0 font-mono text-xs font-semibold tracking-tight text-foreground">
                      {item.ticker}
                    </span>
                    <span className="min-w-0 truncate text-xs text-muted-foreground">
                      {item.name}
                    </span>
                  </div>
                  {isSelected && (
                    <Check className="size-3.5 shrink-0 text-emerald-500" />
                  )}
                </button>
              );
            })
          )}

          {customCandidate && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlightedIndex(mergedItems.length)}
              onClick={() => commitSelection(customCandidate, null)}
              className={cn(
                "flex w-full min-w-0 items-center justify-between gap-2 bg-muted/20 px-2.5 py-2 text-left text-xs transition-colors",
                safeHighlightedIndex === mergedItems.length
                  ? "bg-muted/70 text-foreground"
                  : "text-foreground hover:bg-muted/50",
              )}
            >
              <span className="min-w-0 truncate">
                Usar{" "}
                <span className="font-mono font-semibold">
                  &ldquo;{customCandidate}&rdquo;
                </span>
              </span>
              <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
