import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { interpretarTabela, receberPlanilha, type LeituraDaPlanilha, type PreviaDaTabela } from './envioDaPlanilha';

const CABECALHO = ['Fase', 'Torre', 'Unidade', 'Área Privativa', 'Quintal', 'Tipologia', 'Avaliação', 'Preço', 'ITBI 1º Imóvel', 'ITBI 2º Imóvel'];
const linha = (unidade: string, preco: number | string = 240000) => [1, 'A', unidade, 45, 0, '2 Quartos', 260000, preco, 11025, 12000];
const VALIDA = [CABECALHO, linha('101'), linha('102')];

// Reproduz o estado da tela: a prévia e o aviso vermelho.
const tela = () => {
  const estado = { sequencia: { current: 0 }, previa: null as PreviaDaTabela | null, erro: null as string | null };
  const enviar = (ler: () => Promise<LeituraDaPlanilha>) => receberPlanilha({
    sequencia: estado.sequencia,
    ler,
    definirPrevia: p => { estado.previa = p; },
    definirErro: e => { estado.erro = e; },
    avisar: () => {}
  });
  const enviarLinhas = (linhas: (string | number)[][]) => enviar(async () => interpretarTabela(linhas, 'tabela.xlsx'));
  return { estado, enviar, enviarLinhas };
};

describe('planilha válida seguida de uma recusada', () => {
  const recusadas: [string, (string | number)[][]][] = [
    ['aba vazia', []],
    ['sem cabeçalho reconhecível', [['a', 'b'], ['1', '2']]],
    ['só o cabeçalho', [CABECALHO]],
    ['linha sem preço', [CABECALHO, linha('101', '')]],
    ['unidade repetida', [CABECALHO, linha('101'), linha('101')]]
  ];
  for (const [nome, linhas] of recusadas) {
    it(`${nome}: zera a prévia anterior e mostra o motivo`, async () => {
      const { estado, enviarLinhas } = tela();
      await enviarLinhas(VALIDA);
      expect(estado.previa?.rows.length).toBe(2);
      await enviarLinhas(linhas);
      expect(estado.previa).toBe(null);
      expect(typeof estado.erro).toBe('string');
    });
  }

  it('arquivo ilegível também zera a prévia', async () => {
    const { estado, enviar, enviarLinhas } = tela();
    await enviarLinhas(VALIDA);
    const original = console.error;
    console.error = () => {};
    await enviar(async () => { throw new Error('corrompido'); });
    console.error = original;
    expect(estado.previa).toBe(null);
    expect(estado.erro).toBe('Erro ao processar a planilha Excel.');
  });

  it('a prévia some já no início do envio, antes de o arquivo ser lido', async () => {
    const { estado, enviar, enviarLinhas } = tela();
    await enviarLinhas(VALIDA);
    let concluir!: (l: LeituraDaPlanilha) => void;
    const pendente = enviar(() => new Promise(resolve => { concluir = resolve; }));
    expect(estado.previa).toBe(null);
    concluir(interpretarTabela(VALIDA, 'nova.xlsx'));
    await pendente;
    expect(estado.previa?.fileName).toBe('nova.xlsx');
  });

  it('a leitura atrasada de um arquivo anterior é ignorada', async () => {
    const { estado, enviar, enviarLinhas } = tela();
    let concluir!: (l: LeituraDaPlanilha) => void;
    const antiga = enviar(() => new Promise(resolve => { concluir = resolve; }));
    await enviarLinhas([]);
    concluir(interpretarTabela(VALIDA, 'antiga.xlsx'));
    await antiga;
    expect(estado.previa).toBe(null);
  });

  it('a tela usa esse fluxo, e Limpar ou trocar de empreendimento cancelam a leitura', () => {
    const codigo = readFileSync('src/components/ImportTableView.tsx', 'utf8');
    expect(codigo.includes('receberPlanilha({')).toBe(true);
    expect(codigo.split('envioRef.current++').length - 1).toBe(2);
  });
});
