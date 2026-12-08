import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { tabelaSemUnidades, unidadesLidas } from './unidadesDoBanco';

const metodo = () => {
  const servico = readFileSync('src/services/imoveisService.ts', 'utf8');
  const inicio = servico.indexOf('async listarUnidadesPorEmpreendimento(');
  return servico.slice(inicio, servico.indexOf('// Salvar Simulação'));
};

describe('empreendimento sem unidades', () => {
  it('vazio confirmado pelo servidor devolve []', () => {
    expect(unidadesLidas([], false)).toEqual([]);
  });
  it('vazio vindo só do cache é erro, não "sem unidades"', () => {
    let erro = false;
    try { unidadesLidas([], true); } catch { erro = true; }
    expect(erro).toBe(true);
  });
  it('com unidades, devolve as próprias, também do cache', () => {
    expect(unidadesLidas(['A-101'], true)).toEqual(['A-101']);
  });
  it('o serviço não injeta unidades de exemplo', () => {
    expect(metodo().includes('unidadesLidas(snap.docs, snap.metadata.fromCache)')).toBe(true);
    expect(metodo().includes('INITIAL_PRODUCTS')).toBe(false);
  });
  it('a tabela fica inativa e sem linhas', () => {
    const tabela = tabelaSemUnidades();
    expect(tabela.active).toBe(false);
    expect(tabela.rows).toEqual([]);
  });
});
