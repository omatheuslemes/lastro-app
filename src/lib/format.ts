/**
 * Formatadores financeiros. Use sempre junto com a classe `.font-numeric`
 * (tabular-nums) para que os dígitos se alinhem em colunas.
 */

const LOCALE = "pt-BR";

const brl = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "BRL" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export const EMPTY_VALUE = "—";

/** Máscara usada quando "ocultar valores" está ativo. */
export const HIDDEN_VALUE = "••••••";

export function formatBRL(value: number | null | undefined): string {
  return isFiniteNumber(value) ? brl.format(value) : EMPTY_VALUE;
}

export function formatUSD(value: number | null | undefined): string {
  return isFiniteNumber(value) ? usd.format(value) : EMPTY_VALUE;
}

/**
 * Formata um percentual. `value` é o percentual já em pontos (12.5 => "12,50%").
 * `signed` exibe "+" para valores positivos (útil para variações).
 */
export function formatPercent(
  value: number | null | undefined,
  options: { digits?: number; signed?: boolean } = {},
): string {
  if (!isFiniteNumber(value)) return EMPTY_VALUE;
  const { digits = 2, signed = false } = options;
  const formatted = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(value);
  return `${formatted}%`;
}

/**
 * Formata quantidades. Inteiros sem casas decimais; frações (cripto) até 8 casas.
 */
export function formatQuantity(
  value: number | null | undefined,
  options: { maxDigits?: number } = {},
): string {
  if (!isFiniteNumber(value)) return EMPTY_VALUE;
  const { maxDigits = 8 } = options;
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(value);
}
