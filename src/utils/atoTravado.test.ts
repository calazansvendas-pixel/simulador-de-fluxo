import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { calcularParcelamentoMorar } from './calculations';
import {
  PmContexto,
  redistribuirParcelamentoMorar,
  redistribuirPorPasso,
  reequilibrarParcelamentoMorar,
  aplicarDestinoParcelamentoMorar,
  exigirAlocacaoTotal,
  destinosDisponiveis,
  diferencaNaoAlocada,
  PmDestino
} from './parcelamentoMorarRedistribuicao';

// Vista do Arvoredo B-203: Ato travado em R$ 160.000,00, Semestrais 3 e 4, Chaves e Pós-Obra travadas,
// só a Mensal de Obra (27x) destravada.
const PRECO = 293016.49;
const ATO = 160000;
const MESES = 27;
const RENDA = 12000;
const r2 = (n: number) => Math.round(n * 100) / 100;

const TRAVADOS = { 'sem-2': 5000, 'sem-3': 5000, chaves: 19999.06, pos: 6000 };
// Com 27 × R$ 3.593,20 sobram exatamente R$ 1,03 sem alocar.
const MENSAL = r2(3593.2 * MESES);

function contexto(valores: Record<string, number> = {}, abertos = ['mensal']): PmContexto {
  const todos: Record<string, number> = { ato: ATO, mensal: MENSAL, ...TRAVADOS, ...valores };
  return {
    blocos: Object.entries(todos).map(([chave, valor]) => ({
      chave,
      valor,
      teto: chave === 'ato' ? Infinity : chave === 'mensal' ? RENDA * 0.4 * MESES : 40000,
      piso: chave === 'ato' ? 29301.65 : 0,
      travado: !abertos.includes(chave),
      meses: chave === 'mensal' ? MESES : chave === 'pos' ? 12 : undefined
    })),
    totalPara: ato => r2(PRECO - 0 * ato)
  };
}

const sobra = (v: Record<string, number>) => r2(PRECO - Object.values(v).reduce((t, x) => t + x, 0));

describe('Ato travado em R$ 160.000,00 com só as 27 mensais destravadas', () => {
  it('confirmar um campo travado não joga o R$ 1,03 no Ato', () => {
    const res = redistribuirParcelamentoMorar(contexto(), 'chaves', TRAVADOS.chaves, 'piso');
    expect(res.tipo).toBe('aplicar');
    if (res.tipo !== 'aplicar') return;
    expect(res.valores.ato).toBe(ATO);
    // 3 centavos a mais em cada mensal; o que não divide por 27 fica na própria parcela editada.
    expect(res.valores.mensal).toBe(r2(3593.23 * MESES));
    expect(res.valores.chaves).toBe(r2(TRAVADOS.chaves + 0.22));
    expect(sobra(res.valores) || 0).toBe(0);
    expect(res.aviso).toBe(undefined);
  });

  it('editando outro campo, passo ou reequilíbrio, o Ato não muda', () => {
    const ctx = contexto();
    const resultados = [
      redistribuirParcelamentoMorar(ctx, 'chaves', 21000, 'piso'),
      redistribuirParcelamentoMorar(ctx, 'sem-2', 4000, 'piso'),
      redistribuirParcelamentoMorar(ctx, 'pos', 6600, 'piso'),
      redistribuirPorPasso(ctx, 'chaves', 20999.06, 'piso'),
      reequilibrarParcelamentoMorar(ctx)
    ];
    resultados.forEach(res => {
      expect(res !== null && res.tipo).toBe('aplicar');
      if (res && res.tipo === 'aplicar') expect(res.valores.ato).toBe(ATO);
    });
  });

  it('sem nada destravado para receber, abre a janela de destino e o Ato não muda', () => {
    const res = redistribuirParcelamentoMorar(contexto(), 'mensal', MENSAL - 1000, 'piso');
    expect(res.tipo).toBe('modal');
    if (res.tipo !== 'modal') return;
    expect(res.valores.ato).toBe(ATO);
    const final = aplicarDestinoParcelamentoMorar(contexto(), res.valores, 'mensal', res.modo, res.diferenca, 'mensal');
    expect(final.valores.ato).toBe(ATO);
    expect(diferencaNaoAlocada(contexto(), final.valores) || 0).toBe(0);
  });

  it('o motor não soma os centavos do truncamento das mensais no Ato informado', () => {
    const pm = calcularParcelamentoMorar({
      price: PRECO, renda: RENDA, recursos: 0, valAtoManual: ATO, isAtoPremiadoEnabled: false,
      pctSinalMinimo: 10, pctRiscoRenda: 40, mesesObraQtd: MESES, semestraisQtd: 2, posObraQtd: 12,
      pctSemestralMax: 4, pctChavesMax: 15, pctPosObraMax: 5,
      parcelaMinimaMensalObra: 200, parcelaMinimaSemestral: 200, parcelaMinimaPosObra: 200,
      mensalObraValorManual: null, semestraisValoresManuais: [5000, 5000], chavesValorManual: 20000, posObraValorManual: 500
    });
    expect(pm.atoEfetivo).toBe(ATO);
    // R$ 97.016,49 a parcelar em 27x: parcela truncada e R$ 0,09 sem alocar.
    expect(pm.valorMensalObra).toBe(3593.2);
    expect(r2(PRECO - pm.atoEfetivo - pm.saldoAPagarDireto)).toBe(0.09);
  });
});

// ID-006: marcar ou desmarcar Semestral / Parcela Chaves redistribui como os descontos.
interface Ficha { sems: boolean[]; chavesAtiva: boolean; mensal: number; semestrais: number[]; chaves: number; pos: number }

const inicial = (): Ficha => ({
  sems: [true, true, true, true], chavesAtiva: true,
  mensal: 1800, semestrais: [9256.1, 9256.1, 9256.1, 9256.1], chaves: 30000, pos: 0
});
// Fecha o fluxo inicial no Pós-Obra (parcela × 12) e o resto na Chaves.
const fechada = (): Ficha => {
  const f = inicial();
  const restante = r2(PRECO - ATO - r2(f.mensal * MESES) - f.semestrais.reduce((t, x) => t + x, 0));
  f.pos = 500;
  f.chaves = r2(restante - 12 * f.pos);
  return f;
};

function contextoDaFicha(f: Ficha, renda = RENDA, abertos = true): PmContexto {
  const blocos: [string, number][] = [
    ['ato', ATO],
    ['mensal', r2(f.mensal * MESES)],
    ...f.semestrais.map((v, i) => [`sem-${i}`, v] as [string, number]).filter((_, i) => f.sems[i]),
    ...(f.chavesAtiva ? [['chaves', f.chaves] as [string, number]] : []),
    ['pos', r2(f.pos * 12)]
  ];
  const teto = (chave: string) =>
    chave === 'mensal' ? renda * 0.4 * MESES : chave === 'chaves' ? PRECO * 0.15 : chave === 'pos' ? PRECO * 0.05 : PRECO * 0.04;
  return {
    blocos: blocos.map(([chave, valor]) => ({
      chave,
      valor,
      teto: chave === 'ato' ? Infinity : teto(chave),
      piso: chave === 'ato' ? 29301.65 : 0,
      travado: chave === 'ato' || !abertos,
      meses: chave === 'mensal' ? MESES : chave === 'pos' ? 12 : undefined
    })),
    totalPara: () => PRECO
  };
}

const naoAlocado = (ctx: PmContexto, v?: Record<string, number>) =>
  r2(PRECO - ctx.blocos.reduce((t, b) => t + (v ? v[b.chave] : b.valor), 0)) || 0; // || 0: sem "-0"

describe('Desmarcar Semestral ou Chaves redistribui sem mexer no Ato travado', () => {
  const zerado = (ctx: PmContexto) => {
    const res = reequilibrarParcelamentoMorar(ctx);
    expect(res !== null && res.tipo).toBe('aplicar');
    if (!res || res.tipo !== 'aplicar') return;
    expect(res.valores.ato).toBe(ATO);
    expect(naoAlocado(ctx, res.valores)).toBe(0);
    ctx.blocos.filter(b => b.chave !== 'ato').forEach(b => expect(res.valores[b.chave] <= r2(b.teto)).toBe(true));
  };

  it('desmarcar Semestrais 1 e 2 zera a diferença não alocada', () => {
    const f = fechada();
    expect(naoAlocado(contextoDaFicha(f))).toBe(0);
    f.sems = [false, true, true, true];
    expect(naoAlocado(contextoDaFicha(f))).toBe(9256.1);
    f.sems = [false, false, true, true];
    expect(naoAlocado(contextoDaFicha(f))).toBe(18512.2);
    zerado(contextoDaFicha(f));
  });
  it('desmarcar a Parcela Chaves também zera', () => {
    const f = fechada();
    f.chavesAtiva = false;
    zerado(contextoDaFicha(f));
  });
  it('marcar de volta devolve o excesso e zera', () => {
    const f = fechada();
    f.sems = [false, true, true, true];
    const ctx = contextoDaFicha(f);
    const res = reequilibrarParcelamentoMorar(ctx);
    if (!res || res.tipo !== 'aplicar') throw new Error('deveria aplicar');
    f.mensal = r2(res.valores.mensal / MESES);
    f.semestrais = f.semestrais.map((v, i) => res.valores[`sem-${i}`] ?? v);
    f.chaves = res.valores.chaves;
    f.pos = r2(res.valores.pos / 12);
    f.sems = [true, true, true, true];
    zerado(contextoDaFicha(f));
  });
  it('Chaves e Semestrais no teto: os centavos que não dividem por 27 também fecham', () => {
    const ctx = contexto(
      { mensal: r2(3000 * MESES), 'sem-2': 11720.65, 'sem-3': 11720.65, chaves: r2(PRECO - ATO - r2(3000 * MESES) - 2 * 11720.65 - 6000 - 1000.1) },
      ['mensal', 'sem-2', 'sem-3']
    );
    ctx.blocos.forEach(b => { if (b.chave.startsWith('sem-')) b.teto = 11720.66; });
    const res = reequilibrarParcelamentoMorar(ctx);
    if (!res || res.tipo !== 'aplicar') throw new Error('deveria aplicar');
    expect(res.valores.ato).toBe(ATO);
    expect(naoAlocado(ctx, res.valores)).toBe(0);
  });
  it('sem espaço, abre a janela de destino com o Ato intacto', () => {
    const f = fechada();
    f.sems = [false, false, true, true];
    const res = reequilibrarParcelamentoMorar(contextoDaFicha(f, RENDA, false));
    expect(res !== null && res.tipo).toBe('modal');
    if (!res || res.tipo !== 'modal') return;
    expect(res.diferenca).toBe(18512.2);
    expect(res.valores.ato).toBe(ATO);
  });
  it('a ficha liga os checkboxes à redistribuição e ao desfazer do Cancelar', () => {
    const ficha = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(ficha.includes('onChange={(e) => pmAlternarSemestral(idx, e.target.checked)}')).toBe(true);
    expect(ficha.includes('onChange={(e) => pmAlternarChaves(e.target.checked)}')).toBe(true);
    expect(ficha.includes('setPmSemestralIndividualEnabled(anteriores);')).toBe(true);
    expect(ficha.includes('setPmSemestralValorManual(valoresAnteriores);')).toBe(true);
    expect(ficha.includes('setPmChavesEnabled(!ativa);')).toBe(true);
    expect(ficha.includes('setPmChavesValorManual(valorAnterior);')).toBe(true);
    expect(ficha.includes('pmDestinoPendente?.desfazer?.();')).toBe(true);
  });
});

// B-203, renda R$ 5.091,31: reduzir a Mensal de Obra de 27x para 26x zera o Pós-Obra e deixa a Mensal no teto
// de renda; Ato, Semestrais 3 e 4 e Chaves travados.
function prazo(meses: number, chaves = 42802.49): PmContexto {
  const blocos: [string, number, number, boolean, number?][] = [
    ['ato', ATO, Infinity, true],
    ['mensal', r2(1955.12 * meses), r2(1955.12 * meses), false, meses],
    ['sem-2', 11720.66, 11720.66, true],
    ['sem-3', 11720.66, 11720.66, true],
    ['chaves', chaves, 43952.47, true],
    ...(meses === MESES ? [['pos', 13984.44, 14650.82, false, 12] as [string, number, number, boolean, number]] : [])
  ];
  return {
    blocos: blocos.map(([chave, valor, teto, travado, n]) => ({ chave, valor, teto, travado, meses: n, piso: chave === 'ato' ? 29301.65 : 0 })),
    totalPara: () => PRECO
  };
}

describe('Reduzir 27x para 26x nunca deixa diferença sem alocação', () => {
  const abrir = (ctx: PmContexto) => {
    const res = exigirAlocacaoTotal(ctx, reequilibrarParcelamentoMorar(ctx));
    if (!res || res.tipo !== 'modal') throw new Error('deveria abrir a janela');
    return res;
  };
  const escolher = (ctx: PmContexto, valores: Record<string, number>, destino: PmDestino) =>
    aplicarDestinoParcelamentoMorar(ctx, valores, 'fluxo', 'jogar', 0, destino).valores;

  it('abre a janela com a diferença inteira, oferecendo inclusive o Ato travado', () => {
    expect(diferencaNaoAlocada(prazo(27), Object.fromEntries(prazo(27).blocos.map(b => [b.chave, b.valor]))) || 0).toBe(0);
    const ctx = prazo(26);
    const res = abrir(ctx);
    expect(res.modo).toBe('jogar');
    expect(res.diferenca).toBe(15939.56);
    expect(res.valores.ato).toBe(ATO);
    expect(destinosDisponiveis(ctx, 'fluxo', 'jogar').join()).toBe('ato,mensal,semestrais,chaves');
  });

  it('qualquer destino escolhido fecha o fluxo em 100%', () => {
    (['ato', 'mensal', 'semestrais', 'chaves'] as PmDestino[]).forEach(destino => {
      const ctx = prazo(26);
      const v = escolher(ctx, abrir(ctx).valores, destino);
      expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
      if (destino !== 'ato') expect(v.ato).toBe(ATO);
    });
  });

  it('os centavos que não dividem por 26 são absorvidos sem segunda pergunta', () => {
    const ctx = prazo(26, 42802.47);
    const v = escolher(ctx, abrir(ctx).valores, 'mensal');
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
    expect(v.ato).toBe(ATO);
  });

  it('só mensais editáveis e nenhuma Semestral/Chaves aberta: os centavos vão para a Chaves, sem janela', () => {
    const ctx = contexto();
    const res = exigirAlocacaoTotal(ctx, redistribuirParcelamentoMorar(ctx, 'pos', 6000, 'piso'), 'pos');
    expect(res.tipo).toBe('aplicar');
    if (res.tipo !== 'aplicar') return;
    expect(res.valores.ato).toBe(ATO);
    expect(res.valores.chaves).toBe(r2(TRAVADOS.chaves + 0.22));
    expect(diferencaNaoAlocada(ctx, res.valores) || 0).toBe(0);
  });

  it('Cancelar volta o prazo para 27x', () => {
    const ficha = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(ficha.includes('onCommit={pmAlterarMesesObra}')).toBe(true);
    expect(ficha.includes('onCommit={pmAlterarMesesPosObra}')).toBe(true);
    expect(ficha.includes('pmPedirReequilibrio(() => setPmMesesObraManual(obraAnterior));')).toBe(true);
    expect(ficha.includes('setPmQtdPosObraManual(posAnterior);')).toBe(true);
    expect(ficha.includes('pmDestinoPendente?.desfazer?.();')).toBe(true);
    expect(reequilibrarParcelamentoMorar(prazo(27))).toBe(null);
  });
});

// Antes de o saldo ir para o destino escolhido, tudo que está destravado sobe ao teto da Política.
describe('Janela de destino: eleva as destravadas ao teto e joga só o saldo', () => {
  const TETO = { mensal: r2(1955.12 * 26), sem: 11720.66, chaves: 43952.47 };
  function ctxAbertos(premiado = false): PmContexto {
    const blocos: [string, number, number, boolean, number?][] = [
      ['ato', premiado ? 150000 : ATO, Infinity, true],
      ['mensal', r2(1800 * 26), TETO.mensal, false, 26],
      ['sem-0', 8000, TETO.sem, false],
      ['sem-1', 8000, TETO.sem, false],
      ['sem-2', 5000, TETO.sem, true],
      ['chaves', 30000, TETO.chaves, false]
    ];
    return {
      blocos: blocos.map(([chave, valor, teto, travado, meses]) => ({ chave, valor, teto, travado, meses, piso: chave === 'ato' ? 29301.65 : 0 })),
      totalPara: ato => r2(PRECO - (premiado ? ato * 0.1 : 0)),
      ...(premiado ? { tetoPara: (chave: string, ato: number) => {
        const base = r2(PRECO - ato * 0.1);
        return chave === 'mensal' ? TETO.mensal : chave === 'chaves' ? base * 0.15 : base * 0.04;
      } } : {})
    };
  }
  const resolver = (destino: PmDestino) => {
    const ctx = ctxAbertos();
    const res = reequilibrarParcelamentoMorar(ctx);
    if (!res || res.tipo !== 'modal') throw new Error('deveria abrir a janela');
    return { ctx, res, v: aplicarDestinoParcelamentoMorar(ctx, res.valores, 'fluxo', res.modo, res.diferenca, destino).valores };
  };
  const SALDO = r2(PRECO - ATO - TETO.mensal - 2 * TETO.sem - 5000 - TETO.chaves);

  it('a janela mostra só o saldo que não coube nos tetos', () => {
    expect(resolver('ato').res.diferenca).toBe(SALDO);
  });

  it('saldo no Ato: abertas no teto, travada intacta, fluxo fechado', () => {
    const { ctx, v } = resolver('ato');
    expect(v.mensal).toBe(TETO.mensal);
    expect(v['sem-0']).toBe(TETO.sem);
    expect(v['sem-1']).toBe(TETO.sem);
    expect(v.chaves).toBe(TETO.chaves);
    expect(v['sem-2']).toBe(5000);
    expect(v.ato).toBe(r2(ATO + SALDO));
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
  });

  it('saldo na Chaves: só ela passa do teto', () => {
    const { ctx, v } = resolver('chaves');
    expect(v.chaves).toBe(r2(TETO.chaves + SALDO));
    expect(v.mensal).toBe(TETO.mensal);
    expect(v['sem-0']).toBe(TETO.sem);
    expect(v.ato).toBe(ATO);
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
  });

  it('saldo nas Semestrais: dividido igualmente em cima do teto', () => {
    const { ctx, v } = resolver('semestrais');
    expect(v['sem-0']).toBe(v['sem-1']);
    expect(v['sem-0'] > TETO.sem && v['sem-2'] > 5000).toBe(true);
    expect(r2(v['sem-0'] - TETO.sem)).toBe(r2(Math.floor((SALDO / 3) * 100) / 100));
    expect(v.chaves).toBe(TETO.chaves);
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
  });

  it('edição de um campo também eleva antes de jogar o saldo', () => {
    const ctx = ctxAbertos();
    ctx.blocos.find(b => b.chave === 'chaves')!.valor = 43000;
    const res = redistribuirParcelamentoMorar(ctx, 'chaves', 100, 'piso');
    if (res.tipo !== 'modal') throw new Error('deveria abrir a janela');
    const v = aplicarDestinoParcelamentoMorar(ctx, res.valores, 'chaves', res.modo, res.diferenca, 'ato').valores;
    expect(v.chaves).toBe(100);
    expect(v.mensal).toBe(TETO.mensal);
    expect(v['sem-0']).toBe(TETO.sem);
    expect(r2(v.ato - ATO)).toBe(res.diferenca);
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
  });

  it('com Ato Premiado, os tetos acompanham o Ato final', () => {
    const ctx = ctxAbertos(true);
    const res = reequilibrarParcelamentoMorar(ctx);
    if (!res || res.tipo !== 'modal') throw new Error('deveria abrir a janela');
    const v = aplicarDestinoParcelamentoMorar(ctx, res.valores, 'fluxo', res.modo, res.diferenca, 'ato').valores;
    expect(v.chaves <= r2(ctx.tetoPara!('chaves', v.ato))).toBe(true);
    expect(v['sem-0'] <= r2(ctx.tetoPara!('sem-0', v.ato))).toBe(true);
    expect(Math.abs(diferencaNaoAlocada(ctx, v)) <= 0.02).toBe(true);
  });

  it('o texto e os botões descrevem a ação combinada, e o gráfico marca o excesso', () => {
    const ficha = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(ficha.includes('Deseja elevar todas as parcelas destravadas ao máximo da Política de Crédito e jogar o saldo restante de')).toBe(true);
    ['no Ato (Imóvel)', 'na Mensal de Obra', 'nas Intermediárias Semestrais', 'na Parcela Chaves', 'no Pós-Obra'].forEach(d =>
      expect(ficha.includes('Elevar parcelas ao máximo da política e jogar saldo ' + d)).toBe(true));
    expect(ficha.includes('fill={corDaBarra(entry)}')).toBe(true);
  });
});

// AUMENTAR uma parcela desconta das destravadas e nunca abre a janela de "elevar ao máximo".
describe('Aumentar a Parcela Chaves com Mensal 27x e Pós-Obra 12x abertos', () => {
  const SEM = 11720.66;
  const TETO_CHAVES = 43952.47;
  const BASE = { mensal: r2(2000 * 27), pos: r2(1150 * 12) };
  const CHAVES = r2(PRECO - ATO - BASE.mensal - BASE.pos - 2 * SEM);
  function ficha(abertos = ['mensal', 'pos', 'chaves'], valores: Record<string, number> = {}): PmContexto {
    const todos: Record<string, number> = { ato: ATO, mensal: BASE.mensal, 'sem-2': SEM, 'sem-3': SEM, chaves: CHAVES, pos: BASE.pos, ...valores };
    return {
      blocos: Object.entries(todos).map(([chave, valor]) => ({
        chave, valor,
        teto: chave === 'ato' ? Infinity : chave === 'mensal' ? r2(2036.52 * 27) : chave === 'chaves' ? TETO_CHAVES : chave === 'pos' ? 14650.82 : SEM,
        piso: chave === 'ato' ? 29301.65 : 0,
        travado: !abertos.includes(chave),
        meses: chave === 'mensal' ? 27 : chave === 'pos' ? 12 : undefined
      })),
      totalPara: () => PRECO
    };
  }
  const conferir = (ctx: PmContexto, alvo: number, porPasso = false) => {
    const bruto = porPasso ? redistribuirPorPasso(ctx, 'chaves', alvo, 'piso') : redistribuirParcelamentoMorar(ctx, 'chaves', alvo, 'piso');
    const res = exigirAlocacaoTotal(ctx, bruto);
    expect(res.tipo).toBe('aplicar');
    if (res.tipo !== 'aplicar') return;
    const v = res.valores;
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
    expect(v.ato).toBe(ATO);
    expect(v['sem-2']).toBe(SEM);
    expect(v['sem-3']).toBe(SEM);
    expect(v.mensal < BASE.mensal && v.pos < BASE.pos).toBe(true);
    expect(Math.abs(v.chaves - alvo) < 1).toBe(true);
    expect(v.chaves <= TETO_CHAVES + 0.005).toBe(true);
    expect(r2(r2(v.mensal / 27) * 27)).toBe(v.mensal);
    expect(r2(r2(v.pos / 12) * 12)).toBe(v.pos);
  };

  it('fecha em 100% sem janela para qualquer valor digitado, inclusive no teto', () => {
    for (let i = 1; i <= 200; i++) conferir(ficha(), r2(CHAVES + i * 7.37));
    conferir(ficha(), TETO_CHAVES);
  });

  it('pelo botão + também', () => {
    conferir(ficha(), r2(CHAVES + 1000), true);
  });

  it('sem de onde descontar, pergunta de qual campo travado tirar', () => {
    const ctx = ficha(['chaves']);
    const res = exigirAlocacaoTotal(ctx, redistribuirParcelamentoMorar(ctx, 'chaves', r2(CHAVES + 1000), 'piso'));
    expect(res.tipo).toBe('modal');
    if (res.tipo !== 'modal') return;
    expect(res.modo).toBe('descontar');
    expect(res.diferenca).toBe(1000);
    expect(destinosDisponiveis(ctx, 'chaves', 'descontar').join()).toBe('ato,mensal,semestrais,pos');
  });

  it('abertas insuficientes: zera as abertas e tira só o resto do campo escolhido', () => {
    const ctx = ficha(['pos', 'chaves'], { pos: 570, mensal: r2(2490 * 27) });
    const res = redistribuirParcelamentoMorar(ctx, 'chaves', r2(CHAVES + 1000), 'piso');
    if (res.tipo !== 'modal') throw new Error('deveria perguntar');
    expect(res.diferenca).toBe(430);
    const v = aplicarDestinoParcelamentoMorar(ctx, res.valores, 'chaves', res.modo, res.diferenca, 'ato').valores;
    expect(v.pos).toBe(0);
    expect(v.ato).toBe(r2(ATO - 430));
    expect(diferencaNaoAlocada(ctx, v) || 0).toBe(0);
  });
});
