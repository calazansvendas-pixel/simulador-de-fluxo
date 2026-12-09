import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { calcularParcelamentoMorar } from './calculations';
import { salvarProposta, MENSAGEM_SEM_CONFIRMACAO_DA_PROPOSTA } from './salvamentoDaSimulacao';
import { criarEmpreendimentoConfirmado, mensagemErroNovoEmpreendimento } from './novoEmpreendimento';
import { consultarLista } from './consultaDeLista';

const ler = (caminho: string) => readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n');
const r2 = (n: number) => Math.round(n * 100) / 100;

type Params = Parameters<typeof calcularParcelamentoMorar>[0];
const params = (extra: Partial<Params> = {}): Params => ({
  price: 280000, renda: 12000, recursos: 0, valAtoManual: 28500, atoTravado: true, isAtoPremiadoEnabled: false,
  pctSinalMinimo: 10, pctRiscoRenda: 40, mesesObraQtd: 27, semestraisQtd: 2, posObraQtd: 12,
  pctSemestralMax: 4, pctChavesMax: 15, pctPosObraMax: 5,
  parcelaMinimaMensalObra: 200, parcelaMinimaSemestral: 200, parcelaMinimaPosObra: 200,
  mensalObraValorManual: null, semestraisValoresManuais: [], chavesValorManual: null, posObraValorManual: null,
  ...extra
});

describe('ID-005: Ato travado quando o piso sobe', () => {
  it('antes do piso subir, vale o valor travado', () => {
    const pm = calcularParcelamentoMorar(params());
    expect(pm.atoEfetivo).toBe(28500);
    expect(pm.atoElevadoAoPiso).toBe(false);
  });

  it('desligado o Desconto Construtora (preço sobe), o Ato sobe só até o novo piso', () => {
    const pm = calcularParcelamentoMorar(params({ price: 293016.49 }));
    expect(pm.sinalMinimoCalculado).toBe(29301.65);
    expect(pm.atoEfetivo).toBe(29301.65);
    expect(pm.atoElevadoAoPiso).toBe(true);
  });

  it('o valor travado volta quando o piso desce de novo', () => {
    expect(calcularParcelamentoMorar(params()).atoEfetivo).toBe(28500);
  });

  it('a 1ª/2ª Mensal não abate o Ato que está no piso', () => {
    const pm = calcularParcelamentoMorar(params({ price: 293016.49, renda: 30000, mensaisAntecipadas: 2000 }));
    expect(pm.atoEfetivo).toBe(29301.65);
    expect(r2(Math.abs(293016.49 - pm.atoEfetivo - 2000 - pm.saldoAPagarDireto)) < 1).toBe(true);
  });

  it('sem cadeado nada muda e não há aviso', () => {
    const pm = calcularParcelamentoMorar(params({ price: 293016.49, atoTravado: false }));
    expect(pm.atoElevadoAoPiso).toBe(false);
  });

  it('a ficha avisa e não sobrescreve o valor travado', () => {
    const ficha = ler('src/components/DetailsView.tsx');
    expect(ficha.includes('Ato (Imóvel) ajustado ao piso mínimo')).toBe(true);
    expect(ficha.includes('!(pm.atoElevadoAoPiso && atoSegueTravado')).toBe(true);
  });
});

describe('ID-007: falha ao salvar a proposta', () => {
  const semAviso = () => {};

  it('sucesso devolve o id gravado', async () => {
    const res = await salvarProposta(async () => ({ success: true, data: [{ id: 'abc' }] }), semAviso);
    expect(res).toEqual({ salva: true, id: 'abc' });
  });

  it('erro do banco diz que NÃO foi salva', async () => {
    const res = await salvarProposta(async () => ({ success: false, error: 'sem permissão' }), semAviso);
    expect(res.salva).toBe(false);
    expect(res.aviso).toBe('A proposta NÃO foi salva: sem permissão.');
  });

  it('exceção também vira aviso', async () => {
    const res = await salvarProposta(async () => { throw new Error('rede'); }, semAviso);
    expect(res.aviso).toBe('A proposta NÃO foi salva: rede.');
  });

  it('banco sem responder avisa, sem abandonar a gravação', async () => {
    const avisos: string[] = [];
    let responder: (v: { success: boolean }) => void = () => {};
    const andamento = salvarProposta(() => new Promise(r => { responder = r; }), a => avisos.push(a), 5);
    await new Promise(r => setTimeout(r, 30));
    expect(avisos).toEqual([MENSAGEM_SEM_CONFIRMACAO_DA_PROPOSTA]);
    responder({ success: true });
    expect((await andamento).salva).toBe(true);
  });

  it('as duas fichas mostram o aviso, também no salvamento automático', () => {
    ['src/components/DetailsView.tsx', 'src/components/FichaMorar.tsx'].forEach(arquivo => {
      const ficha = ler(arquivo);
      expect(ficha.includes('Proposta registrada')).toBe(false);
      expect(ficha.includes('<AvisoPropostaNaoSalva aviso={avisoNaoSalva}')).toBe(true);
      expect(ficha.includes('setAvisoNaoSalva(aviso);\n        if (!silencioso)')).toBe(true);
    });
  });
});

describe('ID-008: erro ao criar empreendimento', () => {
  it('só é sucesso com a confirmação do banco', async () => {
    expect(await criarEmpreendimentoConfirmado(async () => ({ success: true }))).toEqual({ success: true });
  });

  it('erro, exceção e demora são falha', async () => {
    expect(await criarEmpreendimentoConfirmado(async () => ({ success: false, error: 'sem permissão' }))).toEqual({ success: false, error: 'sem permissão' });
    expect((await criarEmpreendimentoConfirmado(async () => { throw new Error('rede'); })).error).toBe('rede');
    expect((await criarEmpreendimentoConfirmado(() => new Promise(() => {}), 5)).success).toBe(false);
    expect(mensagemErroNovoEmpreendimento('X', 'rede')).toBe('O empreendimento "X" NÃO foi criado: rede.');
  });

  it('o App só insere na lista depois de confirmar', () => {
    const app = ler('src/App.tsx');
    const fn = app.slice(app.indexOf('const handleSaveNewProduct'), app.indexOf('// Trava das fichas de cálculo'));
    expect(fn.indexOf('if (!criacao.success)') < fn.indexOf('setProducts(')).toBe(true);
    expect(fn.indexOf('await criarEmpreendimentoConfirmado') < fn.indexOf('cadastrado com sucesso')).toBe(true);
  });
});

describe('ID-017: erro ao listar tabelas arquivadas', () => {
  it('falha de leitura não vira lista vazia sem erro', async () => {
    const res = await consultarLista(async () => { throw new Error('offline'); }, e => (e as Error).message);
    expect(res).toEqual({ dados: [], error: 'offline' });
  });

  it('o serviço lê do servidor e a tela mostra o erro', () => {
    const servico = ler('src/services/imoveisService.ts');
    const metodo = servico.slice(servico.indexOf('async listarTabelasArquivadas'), servico.indexOf('async excluirTabelaArquivada'));
    expect(metodo.includes('consultarLista')).toBe(true);
    expect(metodo.includes('getDocsFromServer')).toBe(true);
    expect(ler('src/components/ImportTableView.tsx').includes('Não foi possível listar as tabelas arquivadas')).toBe(true);
  });
});

describe('ID-013: janela de destino', () => {
  it('não fala em "para aumentar o Sinal"', () => {
    expect(ler('src/components/DetailsView.tsx').includes('para aumentar o Sinal')).toBe(false);
  });
});
