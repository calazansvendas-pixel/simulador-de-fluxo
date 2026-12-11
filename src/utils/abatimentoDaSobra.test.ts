import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { abaterSobraNoFinanciamento, sobraSobreOSinal } from './abatimentoDaSobra';

// Vista Tropical, Torre C, unidade 403: tabela R$ 337.075,05 − Desconto Construtora R$ 10.000,00 = R$ 327.075,05.
const UNIDADE_403 = {
  price: 327075.05,
  descontoAto: 0,
  financiamento: 274000,
  subsidio: 0,
  fgts: 40000,
  ato: 2000,
  mensais: 0,
  comissao: 13083,
};

// Mesma conta do motor: Sinal Total e Pró-Soluto a partir do financiamento já abatido.
const fecha = (e: typeof UNIDADE_403, financiamento: number) => {
  const sinalTotal = Math.max(0, Math.round((e.price - (financiamento + e.subsidio + e.fgts) - e.descontoAto) * 100) / 100);
  const proSoluto = Math.max(0, Math.round((sinalTotal - e.ato - e.mensais - e.comissao) * 100) / 100);
  const distribuido = Math.round((e.ato + e.mensais + e.comissao + proSoluto) * 100) / 100;
  return { sinalTotal, proSoluto, diferenca: Math.round((distribuido - sinalTotal) * 100) / 100 };
};

describe('Sobra de recursos abate o financiamento (Banco Direto)', () => {
  it('sem o abatimento a unidade 403 sobrava R$ 2.007,95', () => {
    expect(sobraSobreOSinal({ ...UNIDADE_403, totalNegociado: 274000 + 40000 })).toBeCloseTo(2007.95, 2);
    expect(fecha(UNIDADE_403, 274000).diferenca).toBeCloseTo(2007.95, 2);
  });

  it('unidade 403: financiamento cai de 274.000,00 para 271.992,05 e a diferença zera', () => {
    const r = abaterSobraNoFinanciamento(UNIDADE_403);
    expect(r.financiamento).toBeCloseTo(271992.05, 2);
    expect(r.abatido).toBeCloseTo(2007.95, 2);
    expect(r.sobraRestante).toBe(0);
    const c = fecha(UNIDADE_403, r.financiamento);
    expect(c.sinalTotal).toBeCloseTo(15083, 2); // Ato 2.000,00 + Comissão 13.083,00
    expect(c.proSoluto).toBe(0);
    expect(c.diferenca).toBe(0);
  });

  it('sem sobra, o financiamento não muda', () => {
    const r = abaterSobraNoFinanciamento({ ...UNIDADE_403, comissao: 0, ato: 2000 });
    expect(r.financiamento).toBe(274000);
    expect(r.abatido).toBe(0);
  });

  it('com Pró-Soluto positivo (Sinal maior que Ato + comissão) nada é abatido', () => {
    const r = abaterSobraNoFinanciamento({ ...UNIDADE_403, financiamento: 250000 });
    expect(r.financiamento).toBe(250000);
    expect(r.abatido).toBe(0);
  });

  it('inclui as mensais 30d/60d na sobra', () => {
    const e = { ...UNIDADE_403, comissao: 0, mensais: 14000 };
    const r = abaterSobraNoFinanciamento(e);
    // Sinal Total 13.075,05 contra Ato 2.000,00 + mensais 14.000,00 → sobra 2.924,95
    expect(r.abatido).toBeCloseTo(2924.95, 2);
    expect(fecha(e, r.financiamento).diferenca).toBe(0);
  });

  it('considera o Desconto do Ato Premiado no Sinal', () => {
    const e = { ...UNIDADE_403, descontoAto: 1000 };
    const r = abaterSobraNoFinanciamento(e);
    // O desconto reduz o Sinal Total (12.075,05) → sobra de 15.083,00 − 12.075,05 = 3.007,95
    expect(r.abatido).toBeCloseTo(3007.95, 2);
    expect(fecha(e, r.financiamento).diferenca).toBe(0);
  });

  it('nunca abate abaixo de R$ 0,00: o que passar do financiamento segue como aviso', () => {
    const e = { ...UNIDADE_403, financiamento: 1000, comissao: 300000 };
    const r = abaterSobraNoFinanciamento(e);
    expect(r.financiamento).toBe(0);
    expect(r.abatido).toBe(1000);
    expect(r.sobraRestante).toBeCloseTo(14924.95, 2);
  });

  it('sem financiamento não há o que abater e o aviso permanece', () => {
    const r = abaterSobraNoFinanciamento({ ...UNIDADE_403, financiamento: 0, comissao: 300000 });
    expect(r.financiamento).toBe(0);
    expect(r.abatido).toBe(0);
    expect(r.sobraRestante).toBeCloseTo(14924.95, 2);
  });

  it('é estável: aplicar de novo ao resultado não abate mais nada', () => {
    const a = abaterSobraNoFinanciamento(UNIDADE_403);
    const b = abaterSobraNoFinanciamento({ ...UNIDADE_403, financiamento: a.financiamento });
    expect(b.abatido).toBe(0);
    expect(b.financiamento).toBe(a.financiamento);
  });

  it('o subsídio e o FGTS entram na conta e ficam intactos', () => {
    const e = { ...UNIDADE_403, financiamento: 200000, subsidio: 30000, fgts: 40000, comissao: 20000 };
    // Sinal Total = 327.075,05 − 270.000,00 = 57.075,05 contra Ato + comissão = 22.000,00 → sem sobra
    expect(abaterSobraNoFinanciamento(e).abatido).toBe(0);
    const f = { ...e, comissao: 60000 }; // 62.000,00 contra 57.075,05 → sobra 4.924,95
    expect(abaterSobraNoFinanciamento(f).abatido).toBeCloseTo(4924.95, 2);
  });

  it('o motor do Banco Direto usa o abatimento depois da cascata e antes do Sinal Total', () => {
    const fonte = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(fonte.includes("from '../utils/abatimentoDaSobra'")).toBe(true);
    const iAbate = fonte.indexOf('abaterSobraNoFinanciamento({');
    const iTotal = fonte.indexOf('const totalNegocEfetivo = hasUnitSelected');
    expect(iAbate).toBeGreaterThan(0);
    expect(iAbate).toBeLessThan(iTotal);
  });
});
