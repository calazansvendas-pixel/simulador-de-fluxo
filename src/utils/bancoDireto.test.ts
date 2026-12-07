import { describe, it, expect } from 'bun:test';
import { extraNoAtoPorTravaDaParcela, itbiParcelavelNoTeto } from './bancoDireto';
import { calcularParcelaPrice, calculatePolicyRiskValues } from './calculations';
import type { CommercialCondition, Product } from '../types';

const RENDA = 6000;
const TETO_PARCELA = 1800; // 30% da renda
const TAXA_PCT = 0.2003;
const PRECO = 250000;
const AVALIACAO = 260000;
const ITBI = 11025;
const FINANCIAMENTO = 180000;
const SINAL_SEM_ITBI = PRECO - FINANCIAMENTO;

const cond = {
  id: 'c1', name: 'Sinal c/ Banco Direto', riscoRendaPct: 30, riscoImovelPct: 25,
  mesesTabela1: 36, taxaJuros1: 0, taxaJuros2: 1.9, taxaAssinaturaContratoPct: TAXA_PCT
} as CommercialCondition;
const prod = { id: 'p1', name: 'Teste', conditions: [cond] } as unknown as Product;

// Mesma sequência da DetailsView (sem Ato Premiado, mensais 30/60 e comissão).
function simular(meses: number) {
  const vp = calculatePolicyRiskValues(prod, cond, RENDA, meses, PRECO, ITBI, AVALIACAO, 0, FINANCIAMENTO, 0, 0, 0.8).vpVal;
  const riscoMaximo = Math.min(vp, (AVALIACAO + ITBI) * 0.25);
  const taxa = riscoMaximo * (TAXA_PCT / 100);

  const itbiParcelado = itbiParcelavelNoTeto(ITBI, riscoMaximo, taxa);
  const atoITBI = ITBI - itbiParcelado;
  const ato = Math.max(2000, SINAL_SEM_ITBI + itbiParcelado - (riscoMaximo - taxa));
  const proSolutoAntes = Math.max(0, SINAL_SEM_ITBI - ato);
  const extra = extraNoAtoPorTravaDaParcela({
    proSolutoSinalRestante: proSolutoAntes,
    itbiRestante: itbiParcelado,
    riscoMaximoBruto: riscoMaximo,
    riscoMaximoSemTaxa: riscoMaximo - taxa,
    vpRiscoRenda: vp,
    renda: RENDA,
    taxaAssinaturaContratoPct: TAXA_PCT
  });
  const atoImovel = ato + extra;
  const proSoluto = Math.max(0, proSolutoAntes - extra);

  const juros = meses <= 36 ? 0 : 1.9;
  const parcela = calcularParcelaPrice(juros, meses, (proSoluto + itbiParcelado) / (1 - TAXA_PCT / 100));
  const distribuido = Math.round((atoImovel + atoITBI + proSoluto + itbiParcelado) * 100) / 100;
  const sobra = Math.round((distribuido - (SINAL_SEM_ITBI + ITBI)) * 100) / 100;

  return { parcela, atoImovel, atoITBI, itbiParcelado, proSoluto, sobra };
}

describe('Banco Direto: teto de renda e fechamento do total com ITBI', () => {
  for (const meses of [4, 5, 6, 7, 12, 24, 36, 48]) {
    it(`${meses} meses: parcela dentro de 30% da renda e sobra R$ 0,00`, () => {
      const r = simular(meses);
      expect(r.parcela).toBeLessThanOrEqual(TETO_PARCELA + 0.000001);
      expect(r.sobra).toBe(0);
    });
  }

  it('prazos curtos: o que não cabe vai para o ITBI no Ato, sem inflar o Ato (Imóvel)', () => {
    for (const [meses, atoITBI] of [[4, 3839.42], [5, 2043.03], [6, 246.63]]) {
      const r = simular(meses);
      expect(r.atoITBI).toBeCloseTo(atoITBI, 2);
      expect(r.atoImovel).toBeCloseTo(SINAL_SEM_ITBI, 2);
      expect(r.parcela).toBeCloseTo(TETO_PARCELA, 2);
    }
  });

  it('7 a 48 meses: o ITBI segue todo parcelado (valores iguais aos de antes da correção)', () => {
    const atoImovelAntes: Record<number, number> = { 7: 68450.24, 12: 59468.26, 24: 37911.53, 36: 16354.79, 48: 24785.72 };
    for (const [meses, valor] of Object.entries(atoImovelAntes)) {
      const r = simular(Number(meses));
      expect(r.itbiParcelado).toBe(ITBI);
      expect(r.atoImovel).toBeCloseTo(valor, 2);
    }
  });

  it('a trava não move para o Ato mais do que existe no Pró-Soluto', () => {
    const extra = extraNoAtoPorTravaDaParcela({
      proSolutoSinalRestante: 0, itbiRestante: 10800, riscoMaximoBruto: 10800,
      riscoMaximoSemTaxa: 10778.3676, vpRiscoRenda: 10800, renda: RENDA, taxaAssinaturaContratoPct: TAXA_PCT
    });
    expect(extra).toBe(0);
  });
});
