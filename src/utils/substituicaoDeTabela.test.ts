import { describe, it, expect } from 'bun:test';
import { substituirTabela, type Documento, type Operacao } from './substituicaoDeTabela';

// Banco em memória: cada lote é aplicado inteiro ou rejeitado inteiro, como o WriteBatch.
const cenario = (opcoes: { falharNosLotes?: number[]; falharArquivo?: boolean; falharLeitura?: boolean; maximoPorLote?: number } = {}) => {
  const banco = new Map<string, Documento>([['u1', { preco: 100 }], ['u2', { preco: 100 }], ['u3', { preco: 100 }]]);
  const empreendimento: Documento = {};
  const lotes: Operacao[][] = [];
  const rodar = () => substituirTabela({
    lerAtuais: async () => {
      if (opcoes.falharLeitura) throw new Error('sem conexão');
      return [...banco].map(([id, dados]) => ({ id, dados }));
    },
    arquivar: async () => { if (opcoes.falharArquivo) throw new Error('sem permissão'); },
    novas: ['u1', 'u2', 'u4'].map(id => ({ id, dados: { preco: 200 } })),
    empreendimento: { id: 'emp', dados: { total: 3 } },
    gravarLote: async ops => {
      lotes.push(ops);
      if (opcoes.falharNosLotes?.includes(lotes.length)) throw new Error('cota excedida');
      for (const op of ops) {
        if (op.colecao === 'empreendimentos') Object.assign(empreendimento, op.dados);
        else if (op.dados) banco.set(op.id, op.dados);
        else banco.delete(op.id);
      }
    },
    maximoPorLote: opcoes.maximoPorLote
  });
  const precos = () => [...banco].map(([id, d]) => `${id}=${d.preco}`).sort();
  return { rodar, precos, lotes, empreendimento };
};

const ANTIGA = ['u1=100', 'u2=100', 'u3=100'];
const NOVA = ['u1=200', 'u2=200', 'u4=200'];
const erroDe = async (p: Promise<unknown>) => {
  const original = console.error;
  console.error = () => {};
  try { await p; return ''; } catch (e) { return (e as Error).message; } finally { console.error = original; }
};

describe('substituição da tabela', () => {
  it('tabela que cabe em um lote vai inteira de uma vez', async () => {
    const c = cenario();
    const { removidas } = await c.rodar();
    expect(c.lotes.length).toBe(1);
    expect(removidas).toBe(1);
    expect(c.precos()).toEqual(NOVA);
    expect(c.empreendimento.total).toBe(3);
  });

  for (const [nome, falha] of [['arquivamento', { falharArquivo: true }], ['leitura da tabela atual', { falharLeitura: true }]] as const) {
    it(`falha no ${nome} não grava nada`, async () => {
      const c = cenario(falha);
      expect((await erroDe(c.rodar())).includes('Nada foi alterado')).toBe(true);
      expect(c.lotes.length).toBe(0);
      expect(c.precos()).toEqual(ANTIGA);
    });
  }

  it('falha no lote único mantém a tabela antiga', async () => {
    const c = cenario({ falharNosLotes: [1] });
    expect((await erroDe(c.rodar())).includes('A tabela em vigor não mudou')).toBe(true);
    expect(c.precos()).toEqual(ANTIGA);
  });

  it('em vários lotes, falha no meio restaura a tabela anterior', async () => {
    const c = cenario({ maximoPorLote: 2, falharNosLotes: [2] });
    expect((await erroDe(c.rodar())).includes('foi restaurada')).toBe(true);
    expect(c.precos()).toEqual(ANTIGA);
    expect(c.empreendimento.total).toBe(undefined);
  });

  it('falha no último lote também desfaz a unidade que era nova', async () => {
    const c = cenario({ maximoPorLote: 2, falharNosLotes: [3] });
    await erroDe(c.rodar());
    expect(c.precos()).toEqual(ANTIGA);
  });

  it('se nem restaurar for possível, avisa que pode haver mistura', async () => {
    const c = cenario({ maximoPorLote: 2, falharNosLotes: [2, 3] });
    expect((await erroDe(c.rodar())).includes('ATENÇÃO')).toBe(true);
  });
});
