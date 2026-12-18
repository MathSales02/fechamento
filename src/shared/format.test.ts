import { describe, expect, it } from 'vitest';
import { grossCents, isValidDate, localDate, monthRange, parseDecimal, toCents } from './format';

describe('parseDecimal', () => {
  it.each([
    ['19,90', 19.9],
    ['1.234,56', 1234.56],
    ['1234.56', 1234.56],
    ['R$ 10', 10],
    ['1.234', 1234],
    ['0,5', 0.5],
    [' 3 ', 3],
  ])('%s -> %s', (input, expected) => expect(parseDecimal(input)).toBe(expected));

  it.each(['', 'abc', '1,2,3', '12a'])('inválido: %s', (input) => expect(parseDecimal(input)).toBeNaN());
});

describe('centavos', () => {
  it('converte sem erro de ponto flutuante', () => {
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(1.005)).toBe(101);
    expect(toCents(0.1 + 0.2)).toBe(30);
  });
  it('bruto sempre inteiro, mesmo com quantidade fracionária', () => {
    expect(grossCents(0.33, 1999)).toBe(660);
    expect(grossCents(3, 1999)).toBe(5997);
    expect(Number.isInteger(grossCents(1.7, 333))).toBe(true);
  });
});

describe('datas locais', () => {
  it('usa o dia local, não UTC (venda às 22h30 continua no mesmo dia)', () => {
    expect(localDate(new Date(2026, 11, 18, 22, 30))).toBe('2026-12-18');
    expect(localDate(new Date(2026, 11, 18, 0, 5))).toBe('2026-12-18');
  });
  it('valida datas', () => {
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('18/12/2026')).toBe(false);
  });
  it('intervalo do mês', () => {
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(monthRange('2026-12')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });
});
