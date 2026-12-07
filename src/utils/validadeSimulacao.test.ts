import { describe, it, expect } from 'bun:test';
import { calcularValidadeSimulacao, dataReferenciaSimulacao } from './validadeSimulacao';

describe('calcularValidadeSimulacao', () => {
  it('soma 5 dias corridos no meio do mês', () => {
    expect(calcularValidadeSimulacao('2026-12-06')).toBe('11/12/2026');
  });

  it('limita no último dia do mês na virada do mês e do ano', () => {
    expect(calcularValidadeSimulacao('2026-12-29')).toBe('31/12/2026');
  });

  it('limita no fim de fevereiro, inclusive em ano bissexto', () => {
    expect(calcularValidadeSimulacao('2026-02-26')).toBe('28/02/2026');
    expect(calcularValidadeSimulacao('2026-02-28')).toBe('28/02/2026');
    expect(calcularValidadeSimulacao('2028-02-26')).toBe('29/02/2028');
  });

  it('respeita meses de 30 dias', () => {
    expect(calcularValidadeSimulacao('2026-04-28')).toBe('30/04/2026');
  });

  it('sem data limite (vazia ou ausente), o teto é o último dia do mês', () => {
    expect(calcularValidadeSimulacao('2026-12-07', '')).toBe('12/12/2026');
    expect(calcularValidadeSimulacao('2026-12-29', '')).toBe('31/12/2026');
    expect(calcularValidadeSimulacao('2026-12-29', undefined)).toBe('31/12/2026');
  });

  it('com data limite distante, vale base + 5 dias', () => {
    expect(calcularValidadeSimulacao('2026-12-07', '2026-12-15')).toBe('12/12/2026');
  });

  it('limita na data limite do empreendimento', () => {
    expect(calcularValidadeSimulacao('2026-12-13', '2026-12-15')).toBe('15/12/2026');
  });

  it('no próprio dia do vencimento, a data limite ainda vale', () => {
    expect(calcularValidadeSimulacao('2026-12-15', '2026-12-15')).toBe('15/12/2026');
  });

  it('data limite vencida é ignorada: vale base + 5 dias', () => {
    expect(calcularValidadeSimulacao('2026-12-20', '2026-12-15')).toBe('25/12/2026');
  });

  it('data limite vencida perto do fim do mês: limita no último dia do mês', () => {
    expect(calcularValidadeSimulacao('2026-12-29', '2026-12-15')).toBe('31/12/2026');
  });

  it('data limite em outro mês não passa do fim do mês da data base', () => {
    expect(calcularValidadeSimulacao('2026-12-29', '2027-01-10')).toBe('31/12/2026');
    expect(calcularValidadeSimulacao('2026-12-29', '2027-01-02')).toBe('31/12/2026');
  });

  it('"Data da Simulação" usa a mesma data base da validade', () => {
    const agora = new Date('2026-12-07T01:30:00Z');
    expect(dataReferenciaSimulacao('2026-12-29', agora)).toBe('2026-12-29');
    expect(dataReferenciaSimulacao('', agora)).toBe('2026-12-06');
  });

  it('sem "Hoje é", usa a data de São Paulo e não a de UTC', () => {
    // 01:30 UTC de 07/12 ainda é 22:30 de 06/12 em São Paulo.
    const agora = new Date('2026-12-07T01:30:00Z');
    expect(calcularValidadeSimulacao(undefined, undefined, agora)).toBe('11/12/2026');
    expect(calcularValidadeSimulacao('', undefined, agora)).toBe('11/12/2026');
  });
});
