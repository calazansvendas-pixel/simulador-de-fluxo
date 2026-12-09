import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  PmContexto,
  redistribuirParcelamentoMorar,
  redistribuirPorPasso,
  exigirAlocacaoTotal,
  diferencaNaoAlocada
} from './parcelamentoMorarRedistribuicao';
import { calcularDescontoAtoPremiado } from './calculations';

// Ato sendo editado, Mensal de Obra (27x) aberta; Semestrais, Chaves e Pós-Obra travadas.
const PRECO = 293016.49;
const MESES = 27;
const PISO = 29301.65;
const r2 = (n: number) => Math.round(n * 100) / 100;
const FIXOS = { 'sem-2': 5000, 'sem-3': 5000, chaves: 20000, pos: 6000 };

function ficha(atoTravado: boolean, premiado = false, abertos = ['mensal']): PmContexto {
  const total = (ato: number) => r2(PRECO - (premiado ? calcularDescontoAtoPremiado(ato, 0.1) : 0));
  const outros = Object.values(FIXOS).reduce((t, x) => t + x, 0);
  // Ato que fecha o fluxo com 27 x R$ 3.000,00.
  let ato = 100000;
  for (let i = 0; i < 20; i++) ato = r2(total(ato) - outros - 3000 * MESES);
  const valores: Record<string, number> = { ato, mensal: 3000 * MESES, ...FIXOS };
  return {
    blocos: Object.entries(valores).map(([chave, valor]) => ({
      chave,
      valor,
      teto: chave === 'ato' ? Infinity : chave === 'mensal' ? 4800 * MESES : 45000,
      piso: chave === 'ato' ? PISO : 0,
      travado: chave === 'ato' ? atoTravado : !abertos.includes(chave),
      meses: chave === 'mensal' ? MESES : chave === 'pos' ? 12 : undefined
    })),
    totalPara: total
  };
}
const valor = (ctx: PmContexto, chave: string) => ctx.blocos.find(b => b.chave === chave)!.valor;

// O mesmo caminho da ficha (pmEditarBloco): redistribui e passa por exigirAlocacaoTotal.
function editarAto(ctx: PmContexto, novo: number, porPasso: boolean) {
  const res = porPasso
    ? redistribuirPorPasso(ctx, 'ato', novo, 'piso')
    : redistribuirParcelamentoMorar(ctx, 'ato', novo, 'piso');
  return exigirAlocacaoTotal(ctx, res, 'ato');
}

describe('editar o Ato com só as 27 mensais abertas não abre janela de centavos', () => {
  [false, true].forEach(atoTravado => [false, true].forEach(premiado => {
    const nome = `Ato ${atoTravado ? 'travado' : 'aberto'}${premiado ? ', com Ato Premiado' : ''}`;
    it(`${nome}: + e − fecham em 100% e o Ato absorve só os centavos`, () => {
      [1000, 500, 100, -100, -1000, 1234.56, 7.77].forEach(passo => {
        [true, false].forEach(porPasso => {
          const ctx = ficha(atoTravado, premiado);
          const pedido = r2(valor(ctx, 'ato') + passo);
          const res = editarAto(ctx, pedido, porPasso);
          expect(res.tipo).toBe('aplicar');
          if (res.tipo !== 'aplicar') return;
          expect(Math.abs(diferencaNaoAlocada(ctx, res.valores))).toBe(0);
          expect(Math.abs(res.valores.ato - pedido) < 1).toBe(true);
          expect(res.valores.chaves).toBe(FIXOS.chaves);
          expect(res.valores['sem-2']).toBe(FIXOS['sem-2']);
          expect(res.valores.pos).toBe(FIXOS.pos);
          // A mensal continua dividindo em 27 parcelas de centavos inteiros.
          expect(r2(r2(res.valores.mensal / MESES) * MESES)).toBe(res.valores.mensal);
        });
      });
    });
  }));

  it('o resto do cenário relatado: o + de R$ 1.000 deixa o Ato alguns centavos acima', () => {
    const ctx = ficha(false);
    const res = editarAto(ctx, r2(valor(ctx, 'ato') + 1000), true);
    if (res.tipo !== 'aplicar') throw new Error('não deveria abrir janela');
    // R$ 1.000 / 27 = 37,037...: cada mensal desce R$ 37,04 e o Ato recebe os R$ 0,08 que sobram.
    expect(res.valores.mensal).toBe(r2(2962.96 * MESES));
    expect(res.valores.ato).toBe(r2(valor(ctx, 'ato') + 1000.08));
  });

  it('diferença real, sem parcela aberta para descontar, continua perguntando', () => {
    const ctx = ficha(false, false, []);
    const res = editarAto(ctx, r2(valor(ctx, 'ato') + 1000), false);
    expect(res.tipo).toBe('modal');
    if (res.tipo === 'modal') expect(res.diferenca).toBe(1000);
  });

  it('a ficha não tem mais a pergunta de centavos e informa qual campo foi editado', () => {
    const fonte = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(fonte.includes('Sobraram centavos')).toBe(false);
    expect(fonte.includes('pmMsgPisoSinal), chave);')).toBe(true);
  });
});
