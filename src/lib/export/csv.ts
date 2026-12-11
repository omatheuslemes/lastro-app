/**
 * Utilitários puros para geração segura de arquivos CSV (padrão brasileiro).
 *
 * - Separador `;` para abertura direta em colunas no Microsoft Excel (pt-BR)
 *   e no Apple Numbers (iPhone / macOS).
 * - UTF-8 com BOM (`\uFEFF`) para preservar acentuação no Windows e iOS.
 * - Proteção contra CSV Injection (Formula Injection) em células de texto.
 * - Células numéricas formatadas sem símbolo de moeda nem separador de milhar
 *   para permitir soma direta na planilha.
 */

export const CSV_BOM = "\uFEFF";
export const CSV_SEPARATOR = ";";
export const CSV_LINE_BREAK = "\r\n";

export interface CsvNumericCell {
  readonly __csvNumeric: true;
  readonly formatted: string;
}

export type CsvCell =
  | CsvNumericCell
  | string
  | number
  | boolean
  | null
  | undefined;

export interface CsvNumberOptions {
  minDecimals?: number;
  maxDecimals?: number;
}

function isCsvNumericCell(value: unknown): value is CsvNumericCell {
  return (
    typeof value === "object" &&
    value !== null &&
    "__csvNumeric" in value &&
    (value as CsvNumericCell).__csvNumeric === true
  );
}

/**
 * Formata um número real para célula numérica CSV (decimal com vírgula, sem
 * agrupamento de milhar e sem símbolo monetário), permitindo soma direta.
 */
export function csvNumber(
  value: number | null | undefined,
  options: CsvNumberOptions = {},
): CsvNumericCell | "" {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }

  const minDecimals = options.minDecimals ?? 2;
  const maxDecimals = Math.max(minDecimals, options.maxDecimals ?? minDecimals);

  const normalized = Math.abs(value) < 1e-12 ? 0 : value;
  const rawFormatted = new Intl.NumberFormat("pt-BR", {
    useGrouping: false,
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  }).format(normalized);

  // Evita "-0" ou "-0,00" após arredondamento de valores residuais negativos.
  const formatted = rawFormatted.replace(/^-0(,(?:0+))?$/, "0$1");

  return {
    __csvNumeric: true,
    formatted,
  };
}

/**
 * Normaliza datas ISO/timestamps para `YYYY-MM-DD`.
 */
export function csvDate(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return isoMatch[1];
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  const yyyy = parsed.getUTCFullYear();
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(parsed.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Previne CSV/Formula Injection prefixando `'` em textos que comecem por
 * `=`, `+`, `-`, `@` (mesmo após espaços/tabs/quebras iniciais) ou por `\t`/`\r`.
 */
export function sanitizeCsvText(value: string): string {
  if (value.length === 0) return "";

  if (/^[\t\r]/.test(value) || /^[\s\u0000-\u001F]*[=+\-@]/.test(value)) {
    return `'${value}`;
  }

  return value;
}

/**
 * Formata e escapa uma célula individual para CSV separado por `;`.
 * Aspas duplas são duplicadas (`""`) e campos contendo `;`, `,`, `"`,
 * quebras de linha ou espaços nas extremidades são envolvidos em aspas duplas.
 */
export function formatCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) {
    return "";
  }

  if (isCsvNumericCell(cell)) {
    return cell.formatted;
  }

  if (typeof cell === "number") {
    const numCell = csvNumber(cell, { minDecimals: 0, maxDecimals: 8 });
    return numCell === "" ? "" : numCell.formatted;
  }

  if (typeof cell === "boolean") {
    return cell ? "Sim" : "Não";
  }

  if (cell.length === 0) {
    return "";
  }

  const safeText = sanitizeCsvText(cell).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const mustQuote = /[";,\n]|^\s|\s$/.test(safeText);

  if (!mustQuote) {
    return safeText;
  }

  return `"${safeText.replace(/"/g, '""')}"`;
}

/**
 * Monta o conteúdo completo do CSV com BOM UTF-8 (`\uFEFF`), separador `;`
 * e quebras de linha CRLF (`\r\n`).
 */
export function buildCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[],
): string {
  const headerLine = headers.map((header) => formatCsvCell(header)).join(CSV_SEPARATOR);
  const bodyLines = rows.map((row) =>
    row.map((cell) => formatCsvCell(cell)).join(CSV_SEPARATOR),
  );

  return `${CSV_BOM}${[headerLine, ...bodyLines].join(CSV_LINE_BREAK)}${CSV_LINE_BREAK}`;
}
