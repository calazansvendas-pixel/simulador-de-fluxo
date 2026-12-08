import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { isTabelaFutura, isTabelaVencida } from './formatters';
import { contarSemestraisJunhoDezembro, itbiNegociado, vencimentoDasChaves } from './calculations';
import { ehZeroExplicito, isentoNoSegundoImovel, lerLinhasDaTabela } from './colunasDaTabela';

const ficha = readFileSync('src/components/FichaMorar.tsx', 'utf8');
const detalhes = readFileSync('src/components/DetailsView.tsx', 'utf8');
const servico = readFileSync('src/services/imoveisService.ts', 'utf8');

describe('vigência futura', () => {
  it('tabela que ainda não começou é futura; no dia inicial já vale', () => {
    expect(isTabelaFutura('2027-01-01', '2026-12-08')).toBe(true);
    expect(isTabelaFutura('2026-12-08', '2026-12-08')).toBe(false);
    expect(isTabelaFutura('2026-12-01', '2026-12-08')).toBe(false);
    expect(isTabelaFutura('', '2026-12-08')).toBe(false);
    expect(isTabelaVencida('2027-01-31', '2026-12-08')).toBe(false);
  });
  it('as duas fichas escondem as unidades da tabela futura', () => {
    expect(ficha.includes('dbUnitsEfetivos = tabelaForaDaVigencia ? [] : dbUnits')).toBe(true);
    expect(detalhes.includes('tableRows = tabelaForaDaVigencia ? [] :')).toBe(true);
  });
});

describe('parcela de chaves com entrega próxima', () => {
  it('não vence antes da data-base', () => {
    expect(vencimentoDasChaves('2027-01-31', 2, '2026-12-08')).toBe('2026-12-08');
    expect(vencimentoDasChaves('2026-10-31', 2, '2026-12-08')).toBe('2026-12-08');
    expect(vencimentoDasChaves('2027-02-28', 2, '2026-12-08')).toBe('2026-12-08');
  });
  it('com entrega distante continua N meses antes', () => {
    expect(vencimentoDasChaves('2027-03-31', 2, '2026-12-08')).toBe('2027-01-01');
    expect(vencimentoDasChaves('2028-06-30', 2, '2026-12-08')).toBe('2028-04-01');
    expect(vencimentoDasChaves('', 2, '2026-12-08')).toBe('');
  });
  it('o ajuste não cria intermediária semestral', () => {
    for (const base of ['2026-06-01', '2026-06-15', '2026-12-08', '2027-03-10']) {
      expect(contarSemestraisJunhoDezembro(base, vencimentoDasChaves('2026-01-31', 2, base))).toBe(0);
    }
  });
});

const CABECALHO = ['Fase', 'Torre', 'Unidade', 'Área', 'Quintal', 'Tipologia', 'Avaliação', 'Preço', 'ITBI 1', 'ITBI 2'];
const COLUNAS = {
  'Fase': 0, 'TORRE': 1, 'UNIDADE': 2, 'ÁREA PRIVATIVA M² - APTO': 3, 'ÁREA QUINTAL M²': 4,
  'TIPOLOGIA': 5, 'AVALIAÇÃO': 6, 'PREÇO': 7, 'ITBI + Registro 1º Imóvel': 8, 'ITBI + Registro 2º Imóvel': 9
};
const ler = (itbi2: unknown) =>
  lerLinhasDaTabela([CABECALHO, [1, 'A', '101', 45, 0, '2 Quartos', 260000, 240000, 11025, itbi2]], 0, COLUNAS).linhas[0];

describe('ITBI zero no 2º imóvel', () => {
  it('zero digitado é preservado na leitura da planilha', () => {
    for (const zero of [0, '0', '0,00', 'R$ 0,00', '0.00']) expect(ler(zero)[9]).toBe(0);
  });
  it('o salvamento no banco usa a mesma regra', () => {
    expect(servico.includes('ehZeroExplicito(row[9]) ? 0 : (parseCurrency(row[9]) || itbi1)')).toBe(true);
  });
  it('vazio ou traço continua copiando o do 1º imóvel', () => {
    for (const vazio of ['', undefined, null, '-', 'R$ -']) {
      expect(ehZeroExplicito(vazio)).toBe(false);
      expect(ler(vazio)[9]).toBe(11025);
    }
  });
  it('nas fichas, o isento vale zero em vez da estimativa de 4,41%', () => {
    expect(isentoNoSegundoImovel(11025, 0)).toBe(true);
    expect(isentoNoSegundoImovel(11025, '')).toBe(false);
    expect(isentoNoSegundoImovel(0, 0)).toBe(false);
    const base = { pagamentoAVista: false, totalManual: null, preco: 240000 };
    expect(itbiNegociado({ ...base, tabela: 0, isento: true })).toBe(0);
    expect(itbiNegociado({ ...base, tabela: 0, isento: false })).toBeCloseTo(10584, 2);
  });
});

describe('histórico da Ficha Morar', () => {
  const base = { pagamentoAVista: false, totalManual: null, tabela: 11025, isento: false, preco: 240000 };
  it('o ITBI efetivo segue o ajuste manual e o pagamento à vista', () => {
    expect(itbiNegociado(base)).toBe(11025);
    expect(itbiNegociado({ ...base, totalManual: 8000 })).toBe(8000);
    expect(itbiNegociado({ ...base, totalManual: 0 })).toBe(0);
    expect(itbiNegociado({ ...base, pagamentoAVista: true, totalManual: 8000 })).toBe(0);
  });
  it('é esse valor que vai para o registro salvo, e mudá-lo dispara o salvamento', () => {
    expect(ficha.includes('itbi_total: valorTotalITBI,')).toBe(true);
    expect(ficha.includes('const valorTotalITBI = itbiNegociado({')).toBe(true);
    expect(ficha.includes('itbiValTabela, valorTotalITBI, maxFinancEfetivo')).toBe(true);
  });
});
