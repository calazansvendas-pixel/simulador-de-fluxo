import { describe, it, expect } from 'bun:test';
import { addMonthsLocalISO, getTodayLocalISO } from './formatters';

// Datas fixas e distantes de hoje: se a função ignorar o parâmetro, os testes falham.
describe('addMonthsLocalISO', () => {
  it('soma meses à data recebida', () => {
    expect(addMonthsLocalISO('2020-03-15', 3)).toBe('2020-06-15');
    expect(addMonthsLocalISO('2020-03-15', 0)).toBe('2020-03-15');
  });

  it('vira o mês limitando ao último dia do mês de destino', () => {
    expect(addMonthsLocalISO('2021-01-31', 1)).toBe('2021-02-28');
    expect(addMonthsLocalISO('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsLocalISO('2021-03-31', 1)).toBe('2021-04-30');
  });

  it('vira o ano', () => {
    expect(addMonthsLocalISO('2020-12-31', 1)).toBe('2021-01-31');
    expect(addMonthsLocalISO('2020-11-30', 3)).toBe('2021-02-28');
    expect(addMonthsLocalISO('2020-05-10', 24)).toBe('2022-05-10');
  });

  it('sem data válida, parte de hoje', () => {
    expect(addMonthsLocalISO(undefined, 0)).toBe(getTodayLocalISO());
    expect(addMonthsLocalISO('', 0)).toBe(getTodayLocalISO());
  });
});
