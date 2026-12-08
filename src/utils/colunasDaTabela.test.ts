import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { avisoDeBloqueio, avisoDePrecoInvalido, identificarColunas, lerLinhasDaTabela, lerValorDaPlanilha, mapearColunas, precoDeTabelaValido } from './colunasDaTabela';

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
    const bloqueio = tela.indexOf('if (aviso) {');
    expect(bloqueio > 0 && bloqueio < tela.indexOf('headers: mappedHeaders')).toBe(true);
  });
});

const CABECALHO = ['Fase', 'Torre', 'Unidade', 'Área Privativa', 'Quintal', 'Tipologia', 'Avaliação', 'Preço', 'ITBI 1º Imóvel', 'ITBI 2º Imóvel'];
const linha = (torre: string, unidade: string, preco: unknown, area: unknown = 45, avaliacao: unknown = 260000) =>
  [1, torre, unidade, area, 0, '2 Quartos', avaliacao, preco, 11025, 12000];
const importar = (...linhas: unknown[][]) => {
  const planilha = [CABECALHO, ...linhas];
  const { linhaCabecalho, colunas } = identificarColunas(planilha);
  const r = lerLinhasDaTabela(planilha, linhaCabecalho, colunas);
  return { ...r, aviso: avisoDeBloqueio(r.semPreco, r.duplicadas) };
};

describe('valor em texto: padrão brasileiro e americano', () => {
  it('"240,000.00" vale 240000, nunca 240', () => {
    expect(lerValorDaPlanilha('240,000.00')).toBe(240000);
    expect(importar(linha('A', '101', '240,000.00')).linhas[0][7]).toBe(240000);
  });
  it('lê as duas notações', () => {
    const casos: [string, number][] = [
      ['240.000,00', 240000], ['R$ 240.000,00', 240000], ['R$240,000.00', 240000], ['1,234,567.89', 1234567.89],
      ['1.234.567,89', 1234567.89], ['240,000', 240000], ['240.000', 240000], ['1,500,000', 1500000],
      ['240000', 240000], ['240000,5', 240000.5], ['240000.50', 240000.5], ['950,50', 950.5], ['950.50', 950.5]
    ];
    for (const [texto, valor] of casos) expect(lerValorDaPlanilha(texto)).toBe(valor);
  });
  it('número mal formado não é lido pela metade: vale 0', () => {
    for (const texto of ['240.000.00', '240,000,00', '24,00,000.00', '240.000,00.5', '240 mil', '-240000', 'R$ -']) {
      expect(lerValorDaPlanilha(texto)).toBe(0);
    }
  });
  it('vale também para avaliação e ITBI', () => {
    const r = importar([1, 'A', '101', 45, 0, '2 Quartos', '260,000.00', '240,000.00', '11,025.00', '12.000,00']);
    expect(r.linhas[0].slice(6)).toEqual([260000, 240000, 11025, 12000]);
  });
});

describe('linha com torre e unidade nunca é descartada em silêncio', () => {
  it('sem preço, metragem e avaliação: bloqueia', () => {
    const r = importar(linha('A', '101', 240000), linha('A', '102', '', '', ''));
    expect(r.semPreco).toEqual(['A-102']);
    expect(r.aviso !== null && r.aviso.includes('A-102')).toBe(true);
  });
  it('sem preço, mas com metragem e avaliação: bloqueia', () => {
    expect(importar(linha('B', '201', '')).semPreco).toEqual(['B-201']);
  });
  it('linha em branco ou sem unidade continua ignorada', () => {
    const r = importar(linha('A', '101', 240000), ['', '', '', '', '', '', '', '', '', ''], linha('A', '', ''));
    expect(r.aviso).toBe(null);
    expect(r.linhas.length).toBe(1);
  });
});

describe('torre + unidade repetidas', () => {
  it('bloqueia e lista cada duplicada uma vez', () => {
    const r = importar(linha('A', '101', 240000), linha('Torre A', '101', 250000), linha('A', '101', 260000), linha('B', '101', 240000));
    expect(r.duplicadas).toEqual(['A-101']);
    expect(r.aviso !== null && r.aviso.includes('mesma torre e unidade') && r.aviso.includes('A-101')).toBe(true);
  });
  it('mesma unidade em torres diferentes não é duplicata', () => {
    expect(importar(linha('A', '101', 240000), linha('B', '101', 240000)).aviso).toBe(null);
  });
  it('preço faltando e duplicata aparecem no mesmo aviso', () => {
    const aviso = importar(linha('A', '101', 240000), linha('A', '101', '')).aviso || '';
    expect(aviso.includes('sem preço válido') && aviso.includes('mais de uma linha')).toBe(true);
  });
});
