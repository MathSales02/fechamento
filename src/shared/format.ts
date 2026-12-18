// Funções puras compartilhadas entre o processo principal e a interface.
// Todos os valores monetários são inteiros em centavos.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const qtyFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const money = (cents: number): string => brl.format((cents || 0) / 100);
export const formatQty = (q: number): string => qtyFmt.format(q || 0);

/** Converte reais (número) em centavos inteiros, sem erro de ponto flutuante. */
export const toCents = (reais: number): number => Math.round(Number(((reais || 0) * 100).toFixed(6)));

/** Valor bruto em centavos de uma linha (quantidade × preço unitário em centavos), arredondado. */
export const grossCents = (quantity: number, unitPriceCents: number): number => Math.round(Number((quantity * unitPriceCents).toFixed(6)));

/**
 * Interpreta um número digitado no padrão brasileiro ou internacional.
 * Aceita "19,90", "1.234,56", "1234.56", "R$ 10", "3". Retorna NaN se inválido.
 */
export function parseDecimal(input: string | number | null | undefined): number {
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN;
  if (input == null) return NaN;
  let s = String(input).trim().replace(/R\$\s?/i, '').replace(/\s/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const dots = (s.match(/\./g) || []).length;
  if (hasComma) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (dots > 1 || /^\d{1,3}(\.\d{3})+$/.test(s)) {
    // "1.234" ou "1.234.567" => separador de milhar
    s = s.replace(/\./g, '');
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

/** Formata número para exibição em campo de texto ("19,9" -> "19,90"). */
export const toInputDecimal = (n: number, digits = 2): string =>
  Number.isFinite(n) ? n.toFixed(digits).replace('.', ',') : '';

const pad = (n: number) => String(n).padStart(2, '0');

/** Data local no formato AAAA-MM-DD (NUNCA usar toISOString, que é UTC). */
export const localDate = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const localMonth = (d: Date = new Date()): string => localDate(d).slice(0, 7);

export const localTime = (d: Date = new Date()): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const isValidTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export const isValidDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
};

export const isValidMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Primeiro e último dia do mês (AAAA-MM). */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${pad(last)}` };
}

export const brDate = (iso: string): string => (iso ? iso.split('-').reverse().join('/') : '');

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const monthLabel = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} de ${y}`;
};
