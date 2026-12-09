import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { calcularParcelamentoMorar } from './calculations';
import {
  PmContexto,
  atoParaGravar,
  atoDaSimulacaoSalva,
  reequilibrarParcelamentoMorar,
  exigirAlocacaoTotal,
  aplicarDestinoParcelamentoMorar,
  destinosDisponiveis,
  diferencaNaoAlocada
} from './parcelamentoMorarRedistribuicao';
import { corDaBarra, temBarraAcimaDaPolitica, COR_ACIMA_DA_POLITICA } from './comprometimento';

const PRECO = 293016.49;
const ATO = 160000;
const PISO = 29301.65;
const MESES = 27;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Params = Parameters<typeof calcularParcelamentoMorar>[0];
const params = (extra: Partial<Params> = {}): Params => ({
  price: PRECO, renda: 12000, recursos: 0, valAtoManual: ATO, atoTravado: true, isAtoPremiadoEnabled: false,
  pctSinalMinimo: 10, pctRiscoRenda: 40, mesesObraQtd: MESES, semestraisQtd: 2, posObraQtd: 12,
  pctSemestralMax: 4, pctChavesMax: 15, pctPosObraMax: 5,
  parcelaMinimaMensalObra: 200, parcelaMinimaSemestral: 200, parcelaMinimaPosObra: 200,
  mensalObraValorManual: null, semestraisValoresManuais: [], chavesValorManual: null, posObraValorManual: null,
  ...extra
});
const falta = (p: Params) => {
  const pm = calcularParcelamentoMorar(p);
  return r2(PRECO - pm.descontoAtoPremiado - pm.atoEfetivo - (p.mensaisAntecipadas || 0) - pm.saldoAPagarDireto);
};
const MANUAIS: Partial<Params> = { mensalObraValorManual: 2000, semestraisValoresManuais: [9000, 9000], chavesValorManual: 20000, posObraValorManual: 1000 };

describe('Ato travado não é abatido pela 1ª/2ª Mensal', () => {
  it('o Ato exibido é o travado, com qualquer valor de 1ª/2ª Mensal', () => {
    [0, 200, 1000, 2500.55, 9000].forEach(mensaisAntecipadas => {
      expect(calcularParcelamentoMorar(params({ mensaisAntecipadas })).atoEfetivo).toBe(ATO);
      expect(calcularParcelamentoMorar(params({ mensaisAntecipadas, ...MANUAIS })).atoEfetivo).toBe(ATO);
    });
  });

  it('com as parcelas no automático, são elas que absorvem e o fluxo fecha', () => {
    [200, 1000, 9000].forEach(mensaisAntecipadas => {
      // Só os centavos do truncamento das mensais podem ficar (a ficha os resolve no reequilíbrio).
      expect(Math.abs(falta(params({ mensaisAntecipadas }))) < 1).toBe(true);
    });
  });

  it('parcelas ajustadas à mão não são abatidas duas vezes pelo motor', () => {
    const pm = calcularParcelamentoMorar(params({ ...MANUAIS, mensaisAntecipadas: 1000 }));
    expect(pm.valorMensalObra).toBe(2000);
    expect(pm.valorChaves).toBe(20000);
  });

  it('só fechar o cadeado não muda nenhum valor do fluxo', () => {
    // Ato acima do piso (renda baixa) e Ato no piso (renda alta), com e sem Ato digitado.
    [3000, 5091.31, 12000, 30000].forEach(renda => {
      [null, ATO].forEach(digitado => {
        [0, 1000, 9000].forEach(mensaisAntecipadas => {
          const valAtoManual = digitado === null ? null : atoParaGravar(digitado, mensaisAntecipadas, false, PISO);
          const aberto = calcularParcelamentoMorar(params({ renda, mensaisAntecipadas, valAtoManual, atoTravado: false }));
          const travado = calcularParcelamentoMorar(params({ renda, mensaisAntecipadas, valAtoManual: aberto.atoEfetivo }));
          expect(travado.atoEfetivo).toBe(aberto.atoEfetivo);
          // Com o Ato digitado e parcelas automáticas no teto, o travado ainda reparte a 1ª/2ª Mensal.
          if (digitado !== null) return;
          expect(travado.valorMensalObra).toBe(aberto.valorMensalObra);
          expect(travado.valorChaves).toBe(aberto.valorChaves);
          expect(travado.valorPosObraTotal).toBe(aberto.valorPosObraTotal);
          expect(travado.totalSemestrais).toBe(aberto.totalSemestrais);
          expect(Math.abs(falta(params({ renda, mensaisAntecipadas, valAtoManual: aberto.atoEfetivo })))).toBe(0);
        });
      });
    });
  });

  it('cadeado aberto continua abatendo a 1ª/2ª Mensal do Ato', () => {
    const pm = calcularParcelamentoMorar(params({ atoTravado: false, mensaisAntecipadas: 1000 }));
    expect(pm.atoEfetivo).toBe(ATO - 1000);
  });

  it('o valor guardado depende do cadeado', () => {
    expect(atoParaGravar(ATO, 1000, true, PISO)).toBe(ATO);
    expect(atoParaGravar(ATO, 1000, false, PISO)).toBe(ATO + 1000);
  });

  it('simulação salva antes da regra reabre com o Ato que era exibido', () => {
    expect(atoDaSimulacaoSalva(161000, 1000, true, false)).toBe(ATO);
    expect(atoDaSimulacaoSalva(ATO, 1000, true, true)).toBe(ATO);
    expect(atoDaSimulacaoSalva(161000, 1000, false, false)).toBe(161000);
    expect(atoDaSimulacaoSalva(null, 1000, true, false)).toBe(null);
  });
});

// Fluxo fechado antes de mexer na 1ª Mensal: Ato + 27 mensais + 2 semestrais + Chaves + Pós = preço.
const VALORES: Record<string, number> = { ato: ATO, mensal: 2000 * MESES, 'sem-0': 9000, 'sem-1': 9000, chaves: 37016.49, pos: 24000 };
const contexto = (antecipadas: number, travados: string[]): PmContexto => ({
  blocos: Object.entries(VALORES).map(([chave, valor]) => ({
    chave,
    valor,
    teto: chave === 'ato' ? Infinity : chave === 'mensal' ? 4800 * MESES : 45000,
    piso: chave === 'ato' ? PISO : 0,
    travado: travados.includes(chave),
    meses: chave === 'mensal' ? MESES : chave === 'pos' ? 12 : undefined
  })),
  totalPara: () => r2(PRECO - antecipadas)
});
const reequilibrar = (ctx: PmContexto) => exigirAlocacaoTotal(ctx, reequilibrarParcelamentoMorar(ctx));

describe('1ª/2ª Mensal com o Ato travado: redistribuição', () => {
  it('aumentar desconta das parcelas abertas, sem tocar no Ato e sem janela', () => {
    [200, 1000, 1234.56, 9000].forEach(antecipadas => {
      const ctx = contexto(antecipadas, ['ato', 'sem-0', 'sem-1']);
      const res = reequilibrar(ctx);
      expect(res?.tipo).toBe('aplicar');
      if (res?.tipo !== 'aplicar') return;
      expect(res.valores.ato).toBe(ATO);
      expect(Math.abs(diferencaNaoAlocada(ctx, res.valores))).toBe(0);
    });
  });

  it('sem parcela aberta, pergunta de onde descontar e fecha no destino escolhido', () => {
    const ctx = contexto(1000, Object.keys(VALORES));
    const res = reequilibrar(ctx);
    expect(res?.tipo).toBe('modal');
    if (res?.tipo !== 'modal') return;
    expect(res.modo).toBe('descontar');
    expect(res.diferenca).toBe(1000);
    expect(destinosDisponiveis(ctx, 'fluxo', res.modo).includes('chaves')).toBe(true);
    const final = aplicarDestinoParcelamentoMorar(ctx, res.valores, 'fluxo', res.modo, res.diferenca, 'chaves');
    expect(final.valores.ato).toBe(ATO);
    expect(final.valores.chaves).toBe(r2(VALORES.chaves - 1000));
    expect(Math.abs(diferencaNaoAlocada(ctx, final.valores))).toBe(0);
  });

  it('diminuir devolve o valor às abertas, sem tocar no Ato', () => {
    const ctx = contexto(-1000, ['ato']);
    const res = reequilibrar(ctx);
    expect(res?.tipo).toBe('aplicar');
    if (res?.tipo !== 'aplicar') return;
    expect(res.valores.ato).toBe(ATO);
    expect(Math.abs(diferencaNaoAlocada(ctx, res.valores))).toBe(0);
  });
});

describe('gráfico de percentuais: acima da política em vermelho, na tela e no PDF', () => {
  it('a barra acima do teto é vermelha; as demais mantêm a cor da base', () => {
    expect(corDaBarra({ base: 'Imóvel', excede: true })).toBe(COR_ACIMA_DA_POLITICA);
    expect(corDaBarra({ base: 'Renda', excede: true })).toBe(COR_ACIMA_DA_POLITICA);
    expect(corDaBarra({ base: 'Imóvel' })).toBe('#7c3aed');
    expect(corDaBarra({ base: 'Renda', excede: false })).toBe('#0284c7');
  });

  it('a legenda "Acima da política" só aparece quando há excesso', () => {
    expect(temBarraAcimaDaPolitica([{ base: 'Imóvel' }, { base: 'Renda' }])).toBe(false);
    expect(temBarraAcimaDaPolitica([{ base: 'Imóvel' }, { base: 'Renda', excede: true }])).toBe(true);
  });

  it('a tela e o PDF usam a mesma regra', () => {
    ['src/components/DetailsView.tsx', 'src/components/PdfExportModal.tsx'].forEach(arquivo => {
      const fonte = readFileSync(arquivo, 'utf8');
      expect(fonte.includes('fill={corDaBarra(entry)}')).toBe(true);
      expect(fonte.includes('temBarraAcimaDaPolitica(pmComprometimentoData)')).toBe(true);
      expect(fonte.includes('Acima da política')).toBe(true);
    });
  });
});
