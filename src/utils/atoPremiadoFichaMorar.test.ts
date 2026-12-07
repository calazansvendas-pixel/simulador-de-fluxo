import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { calculateMorarFlowEngine, resolverDescontoEComissaoApartada } from './calculations';

const r2 = (v: number) => Math.round(v * 100) / 100;

// Imóvel de exemplo; Total com ITBI = preço - (financiamento + subsídio + FGTS) + ITBI = R$ 66.025,00.
const preco = 250000;
const financiamento = 180000;
const subsidio = 10000;
const fgts = 5000;
const itbi = r2(preco * 0.0441);
const totalComITBI = r2(preco - financiamento - subsidio - fgts + itbi);

/** Mesmos parâmetros e mesmo fechamento da Ficha Morar para o % de Ato Premiado da política. */
function simular(pct: number, mesesObra: number, mesesPos: number) {
  const fluxo = calculateMorarFlowEngine({
    precoTabela: preco,
    avaliacaoBanco: 260000,
    itbiRegistro: itbi,
    renda: 6000,
    financiamento,
    subsidio,
    fgts,
    percentualRiscoGeral: 17,
    percentualRiscoPos: 8,
    mesesObra,
    mesesPos,
    globalSeriesPct: [30, 25, 20, 15, 10, 5],
    sinalMinimo: 2000,
    atoITBI: 0,
    isAtoPremiadoEnabled: true,
    atoPremiadoPct: pct,
  });
  const ato = fluxo.atoResidual;
  const desconto = resolverDescontoEComissaoApartada(ato, true, pct, false, 0, preco).desconto;
  const series = [...fluxo.obraSeries, ...fluxo.posSeries].reduce((s, x) => s + x.qtd * x.parcelaLiquida, 0);
  // O ITBI no Ato somado ao ITBI parcelado é sempre o ITBI total.
  const distribuido = r2(ato + desconto + series + itbi);
  return { ato, desconto, diferenca: r2(totalComITBI - distribuido) };
}

describe('Ficha Morar — Ato Premiado diferente de 10%', () => {
  const casos = [
    { nome: '15%, prazo da política', pct: 0.15, obra: 33, pos: 27, ato: 19253.67 },
    { nome: '15%, Obra em 24 meses', pct: 0.15, obra: 24, pos: 0, ato: 22978.36 },
    { nome: '5%, prazo da política', pct: 0.05, obra: 33, pos: 27, ato: 20788.07 },
    { nome: '5%, Obra em 24 meses', pct: 0.05, obra: 24, pos: 0, ato: 25166.78 },
  ];

  for (const c of casos) {
    it(`${c.nome}: Ato, desconto e fechamento seguem a política`, () => {
      const r = simular(c.pct, c.obra, c.pos);
      expect(r.ato).toBe(c.ato);
      expect(r.desconto).toBe(r2(c.ato * c.pct));
      // Tolera só 1 centavo, do arredondamento das parcelas.
      expect(Math.abs(r.diferenca)).toBeLessThanOrEqual(0.01);
    });
  }

  // A falha estava em chamadas da tela que não repassavam o %, e o motor assumia 10%.
  it('toda chamada do motor na FichaMorar.tsx repassa o % da política', () => {
    const tela = readFileSync('src/components/FichaMorar.tsx', 'utf8');
    const chamadas = tela.split('calculateMorarFlowEngine({').slice(1).map(t => t.slice(0, t.indexOf('});')));
    expect(chamadas.length).toBeGreaterThan(0);
    expect(chamadas.filter(c => !c.includes('atoPremiadoPct: pctAtoPremiadoCond')).length).toBe(0);
  });
});
