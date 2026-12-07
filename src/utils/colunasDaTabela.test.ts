import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { avisoDePrecoInvalido, identificarColunas, mapearColunas, precoDeTabelaValido } from './colunasDaTabela';

const INICIO = ['Fase', 'Torre'];
const ITBI = ['ITBI 1º Imóvel', 'ITBI 2º Imóvel'];

describe('coluna de preço', () => {
  it('"Status de Venda" antes de "Preço" não vira preço', () => {
    const cabecalho = [...INICIO, 'Unidade', 'Área Privativa', 'Status de Venda', 'Preço', ...ITBI];
    expect(mapearColunas(cabecalho)['PREÇO']).toBe(5);
  });
  it('"Status de Venda" antes de "Preço de Venda" não vira preço', () => {
    const cabecalho = [...INICIO, 'Unidade', 'Status de Venda', 'Preço de Venda', ...ITBI];
    expect(mapearColunas(cabecalho)['PREÇO']).toBe(4);
  });
  it('"Preço" vence outras colunas com VENDA, VALOR ou TABELA à esquerda', () => {
    const cabecalho = [...INICIO, 'Unidade', 'Condição de Venda', 'Valor Parcela Obra', 'Data da Venda', 'Preço'];
    expect(mapearColunas(cabecalho)['PREÇO']).toBe(6);
  });
  it('preço por m² não é o preço da unidade', () => {
    const cabecalho = [...INICIO, 'Unidade', 'Preço/m²', 'Valor de Venda'];
    expect(mapearColunas(cabecalho)['PREÇO']).toBe(4);
  });
  it('só com "Status de Venda", não há coluna de preço (a importação para)', () => {
    expect(mapearColunas([...INICIO, 'Unidade', 'Status de Venda'])['PREÇO']).toBe(undefined);
  });
  it('títulos já usados continuam reconhecidos', () => {
    for (const titulo of ['PREÇO', 'Preço de Tabela', 'Valor de Venda', 'Valor', 'Tabela', 'Venda']) {
      expect(mapearColunas([...INICIO, 'Unidade', titulo])['PREÇO']).toBe(3);
    }
  });
});

describe('coluna da unidade', () => {
  it('"Área Privativa - Apto" antes de "Unidade" fica como área', () => {
    const colunas = mapearColunas([...INICIO, 'Área Privativa - Apto', 'Unidade', 'Preço', ...ITBI]);
    expect(colunas['UNIDADE']).toBe(3);
    expect(colunas['ÁREA PRIVATIVA M² - APTO']).toBe(2);
  });
  it('outros títulos de metragem com "Apto" também não são a unidade', () => {
    for (const titulo of ['ÁREA PRIVATIVA M² - APTO', 'Metragem Apto', 'Apto (m²)', 'Área do Apartamento']) {
      expect(mapearColunas([...INICIO, titulo, 'Apto'])['UNIDADE']).toBe(3);
    }
  });
  it('título exato vence título parecido à esquerda', () => {
    for (const exato of ['Unidade', 'Apto', 'Apartamento']) {
      expect(mapearColunas([...INICIO, 'Vaga da Unidade', exato])['UNIDADE']).toBe(3);
    }
  });
  it('"Preço da Unidade" é preço, não unidade', () => {
    const colunas = mapearColunas([...INICIO, 'Preço da Unidade', 'Nº Apto']);
    expect(colunas['UNIDADE']).toBe(3);
    expect(colunas['PREÇO']).toBe(2);
  });
});

describe('planilha com os dois problemas juntos', () => {
  it('acha cabeçalho, unidade, área e preço', () => {
    const { linhaCabecalho, colunas, reconhecidas } = identificarColunas([
      ['TABELA DE VENDAS'],
      [...INICIO, 'Área Privativa - Apto', 'Unidade', 'Tipologia', 'Avaliação', 'Status de Venda', 'Preço', ...ITBI],
      [1, 'A', 45, '101', '2 Quartos', 260000, 'Disponível', 250000, 11025, 12000]
    ]);
    expect(linhaCabecalho).toBe(1);
    expect(reconhecidas >= 5).toBe(true);
    expect([colunas['ÁREA PRIVATIVA M² - APTO'], colunas['UNIDADE'], colunas['PREÇO']]).toEqual([2, 3, 7]);
  });
});

describe('preço obrigatório', () => {
  it('recusa zero, vazio, negativo e texto', () => {
    for (const valor of [0, '', undefined, null, NaN, -1, 'R$ 0,00', 'Disponível', 'Vendido', '2 Quartos', '-']) {
      expect(precoDeTabelaValido(valor)).toBe(false);
    }
  });
  it('aceita número e texto em reais', () => {
    for (const valor of [250000, 250000.5, '250000', '250.000,00', 'R$ 250.000,00']) {
      expect(precoDeTabelaValido(valor)).toBe(true);
    }
  });
  it('o aviso identifica as unidades e resume quando são muitas', () => {
    expect(avisoDePrecoInvalido(['A-101']).includes('1 unidade está sem preço válido')).toBe(true);
    const muitas = avisoDePrecoInvalido(Array.from({ length: 11 }, (_, i) => `A-${101 + i}`));
    expect(muitas.includes('A-108 e mais 3')).toBe(true);
  });
  it('a tela de importação bloqueia antes de montar a prévia', () => {
    const tela = readFileSync('src/components/ImportTableView.tsx', 'utf8');
    const bloqueio = tela.indexOf('if (unidadesSemPreco.length > 0)');
    expect(bloqueio > 0 && bloqueio < tela.indexOf('headers: mappedHeaders')).toBe(true);
  });
});
