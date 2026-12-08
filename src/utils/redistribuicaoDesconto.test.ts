import { describe, it, expect } from 'bun:test';
import { calcularParcelamentoMorar, calcularDescontoAtoPremiado } from './calculations';
import {
  PmContexto,
  redistribuirParcelamentoMorar,
  reequilibrarParcelamentoMorar,
  aplicarDestinoParcelamentoMorar
} from './parcelamentoMorarRedistribuicao';

// Cenário do preview: Vista do Arvoredo C-203 (tabela R$ 301.242,82, Desconto Construtora R$ 5.000,00).
// A ficha é imitada aqui como o DetailsView a monta: motor + blocos + cadeados.
const TABELA = 301242.82;
const COM_CONSTRUTORA = 296242.82;
const MESES = 18;
const POS = 12;
const SEMESTRAIS = 3;
const RENDA = 30000; // Ato sugerido no piso e parcelas com folga até o teto, como no preview
const r2 = (n: number) => Math.round(n * 100) / 100;

interface Ficha {
  price: number;
  premiado: boolean;
  ato: number | null;
  mensal: number | null;
  semestrais: Record<number, number>;
  chaves: number | null;
  pos: number | null;
  travas: Record<string, boolean>;
}

const nova = (): Ficha => ({ price: COM_CONSTRUTORA, premiado: true, ato: null, mensal: null, semestrais: {}, chaves: null, pos: null, travas: {} });

const motor = (f: Ficha) => calcularParcelamentoMorar({
  price: f.price, renda: RENDA, recursos: 0, valAtoManual: f.ato, isAtoPremiadoEnabled: f.premiado,
  pctSinalMinimo: 10, pctRiscoRenda: 40, mesesObraQtd: MESES, semestraisQtd: SEMESTRAIS, posObraQtd: POS,
  pctSemestralMax: 4, pctChavesMax: 15, pctPosObraMax: 5,
  parcelaMinimaMensalObra: 200, parcelaMinimaSemestral: 200, parcelaMinimaPosObra: 200,
  mensalObraValorManual: f.mensal, chavesValorManual: f.chaves, posObraValorManual: f.pos,
  semestraisValoresManuais: Array.from({ length: SEMESTRAIS }, (_, i) => f.semestrais[i] ?? null)
});

const desconto = (f: Ficha, ato: number) => (f.premiado ? calcularDescontoAtoPremiado(ato, 0.1) : 0);

function contexto(f: Ficha): PmContexto {
  const pm = motor(f);
  const teto = (chave: string, base: number) => {
    if (chave === 'mensal') return RENDA * 0.4 * MESES;
    if (chave.startsWith('sem-')) return base * 0.04;
    if (chave === 'chaves') return base * 0.15;
    return Math.min(base * 0.05, RENDA * 0.4 * POS);
  };
  const valores: [string, number][] = [
    ['ato', pm.atoEfetivo],
    ['mensal', pm.valorMensalObraTotal],
    ...pm.valoresSemestrais.map((v, i) => [`sem-${i}`, v] as [string, number]),
    ['chaves', pm.valorChaves],
    ['pos', pm.valorPosObraTotal]
  ];
  return {
    blocos: valores.map(([chave, valor]) => ({
      chave,
      valor,
      teto: chave === 'ato' ? Infinity : teto(chave, f.price - desconto(f, pm.atoEfetivo)),
      piso: chave === 'ato' ? pm.sinalMinimoCalculado : 0,
      travado: !!f.travas[chave],
      meses: chave === 'mensal' ? MESES : chave === 'pos' ? POS : undefined
    })),
    totalPara: ato => r2(f.price - desconto(f, ato)),
    tetoPara: (chave, ato) => teto(chave, f.price - desconto(f, ato))
  };
}

const aplicar = (f: Ficha, v: Record<string, number>): Ficha => ({
  ...f,
  ato: v.ato,
  mensal: r2(v.mensal / MESES),
  semestrais: { 0: v['sem-0'], 1: v['sem-1'], 2: v['sem-2'] },
  chaves: v.chaves,
  pos: r2(v.pos / POS)
});

// O que o rodapé mostra: distribuído − (imóvel − Desconto do Ato Premiado).
const diferenca = (f: Ficha) => {
  const pm = motor(f);
  return r2(pm.atoEfetivo + pm.saldoAPagarDireto - (f.price - pm.descontoAtoPremiado));
};

function reequilibrar(f: Ficha): Ficha {
  const res = reequilibrarParcelamentoMorar(contexto(f));
  expect(res !== null && res.tipo).toBe('aplicar');
  return res && res.tipo === 'aplicar' ? aplicar(f, res.valores) : f;
}

// Passo 2 do cenário: o corretor digita R$ 37.000,00 no Ato, que fica travado.
function comAtoTravado(): Ficha {
  const f = nova();
  const res = redistribuirParcelamentoMorar(contexto(f), 'ato', 37000, 'piso');
  expect(res.tipo).toBe('aplicar');
  const editada = res.tipo === 'aplicar' ? aplicar(f, res.valores) : f;
  return { ...editada, travas: { ato: true } };
}

describe('Ato travado e Ato Premiado no Parcelamento Morar', () => {
  it('ponto de partida: Ato 37.000, Ato Premiado 3.700, líquido 292.542,82 e fluxo fechado', () => {
    const f = comAtoTravado();
    expect(motor(f).atoEfetivo).toBe(37000);
    expect(motor(f).descontoAtoPremiado).toBe(3700);
    expect(r2(f.price - 3700)).toBe(292542.82);
    expect(diferenca(f)).toBe(0);
    expect(reequilibrarParcelamentoMorar(contexto(f))).toBe(null);
  });

  it('zerar o Ato Premiado distribui os 3.700 nas parcelas abertas, com o Ato parado', () => {
    const antes = comAtoTravado();
    const zerado = { ...antes, premiado: false };
    expect(diferenca(zerado)).toBe(-3700); // era o defeito: sobrava sem alocar

    const depois = reequilibrar(zerado);
    const pm = motor(depois);
    expect(pm.atoEfetivo).toBe(37000);
    expect(pm.descontoAtoPremiado).toBe(0);
    expect(diferenca(depois)).toBe(0);
    expect(r2(pm.atoEfetivo + pm.saldoAPagarDireto)).toBe(296242.82);
    expect(pm.saldoAPagarDireto > motor(antes).saldoAPagarDireto).toBe(true);
  });

  it('reativar o Ato Premiado tira os 3.700 das parcelas abertas', () => {
    const zerado = reequilibrar({ ...comAtoTravado(), premiado: false });
    const depois = reequilibrar({ ...zerado, premiado: true });
    expect(motor(depois).atoEfetivo).toBe(37000);
    expect(diferenca(depois)).toBe(0);
    expect(r2(motor(depois).atoEfetivo + motor(depois).saldoAPagarDireto)).toBe(292542.82);
  });

  it('parcela travada também não se mexe', () => {
    const base = comAtoTravado();
    const f = { ...base, travas: { ato: true, chaves: true } };
    const depois = reequilibrar({ ...f, premiado: false });
    expect(motor(depois).valorChaves).toBe(motor(f).valorChaves);
    expect(motor(depois).atoEfetivo).toBe(37000);
    expect(diferenca(depois)).toBe(0);
  });

  it('Desconto Construtora desligado e religado mantém o Ato e fecha o fluxo', () => {
    const semConstrutora = reequilibrar({ ...comAtoTravado(), price: TABELA });
    expect(motor(semConstrutora).atoEfetivo).toBe(37000);
    expect(diferenca(semConstrutora)).toBe(0);
    const religado = reequilibrar({ ...semConstrutora, price: COM_CONSTRUTORA });
    expect(motor(religado).atoEfetivo).toBe(37000);
    expect(diferenca(religado)).toBe(0);
  });

  it('com o Ato destravado, o fluxo também fecha', () => {
    const depois = reequilibrar({ ...comAtoTravado(), travas: {}, premiado: false });
    expect(diferenca(depois)).toBe(0);
  });

  it('tudo travado: pergunta para onde vai a diferença inteira, e o destino fecha o fluxo', () => {
    const travas = { ato: true, mensal: true, 'sem-0': true, 'sem-1': true, 'sem-2': true, chaves: true, pos: true };
    const f = { ...comAtoTravado(), travas, premiado: false };
    const res = reequilibrarParcelamentoMorar(contexto(f));
    expect(res !== null && res.tipo).toBe('modal');
    if (!res || res.tipo !== 'modal') return;
    expect(res.modo).toBe('jogar');
    expect(res.diferenca).toBe(3700);
    const final = aplicarDestinoParcelamentoMorar(contexto(f), res.valores, 'ato', res.modo, res.diferenca, 'chaves');
    expect(diferenca(aplicar(f, final.valores))).toBe(0);
    expect(final.valores.ato).toBe(37000);
  });
});
