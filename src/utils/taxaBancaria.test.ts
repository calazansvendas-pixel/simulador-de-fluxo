import { describe, it, expect } from 'bun:test';
import { calcularPricePMT, calcularSimulacaoFluxo, calculatePolicyRiskValues } from './calculations';
import type { CommercialCondition, Product } from '../types';

const params = {
  precoTabela: 250000,
  avaliacaoBanco: 260000,
  renda: 6000,
  financiamentoAprovado: 200000,
  itbiRegistro: 8000,
  percentualRiscoImovel: 20,
  prazoMeses: 60,
  taxaJurosMensal: 1.9,
};

const simular = (taxa?: number) => calcularSimulacaoFluxo({ ...params, taxaAssinaturaContratoPct: taxa });

describe('taxa bancária de calcularSimulacaoFluxo', () => {
  it('sem taxa cadastrada, usa 0,2003% (igual a cadastrar 0,2003%)', () => {
    const r = simular(undefined);
    expect(r.proSolutoTotal).toBeGreaterThan(0);
    expect(r.taxaBancaria).toBeCloseTo(r.proSolutoTotal * 0.002003, 8);
    expect(simular(0.2003).taxaBancaria).toBe(r.taxaBancaria);
    expect(simular(0.2003).valorParcela).toBe(r.valorParcela);
  });

  it('reflete a taxa cadastrada (0,35% e 0,50%)', () => {
    for (const pct of [0.35, 0.5]) {
      const r = simular(pct);
      expect(r.taxaBancaria).toBeCloseTo(r.proSolutoTotal * (pct / 100), 8);
      expect(r.baseLiquida).toBeCloseTo(r.proSolutoTotal - r.taxaBancaria, 8);
      expect(r.valorParcela).toBeCloseTo(calcularPricePMT(r.baseLiquida, 0.019, 60), 8);
    }
  });

  it('taxa 0 cadastrada é respeitada, sem cair no padrão', () => {
    expect(simular(0).taxaBancaria).toBe(0);
  });

  it('a taxa não altera Ato, Pró-Soluto, teto de renda nem Ato Premiado', () => {
    const a = simular(0.2003);
    const b = simular(0.5);
    expect(b.atoEfetivo).toBe(a.atoEfetivo);
    expect(b.proSolutoTotal).toBe(a.proSolutoTotal);
    expect(b.tetoRenda).toBe(a.tetoRenda);
    expect(b.descontoAtoPremiado).toBe(a.descontoAtoPremiado);
  });

  it('calculatePolicyRiskValues lê a taxa da condição selecionada', () => {
    const produto = { id: 'p', name: 'Produto', conditions: [] } as unknown as Product;
    const calcular = (taxa?: number) => calculatePolicyRiskValues(
      produto,
      { id: 'c', name: 'Sinal c/ Banco Direto', riscoImovelPct: 20, taxaAssinaturaContratoPct: taxa } as CommercialCondition,
      6000, 60, 250000, 8000, 260000, undefined, 200000,
    );
    for (const [taxa, esperada] of [[undefined, 0.2003], [0.35, 0.35], [0.5, 0.5]]) {
      const r = calcular(taxa);
      expect(r.taxaBancaria).toBeCloseTo(r.proSolutoTotal * (esperada! / 100), 8);
    }
  });
});
