import { COLUMN_DEFINITIONS, normalizeHeader, parseCurrency } from './formatters';

// Casa os títulos de uma linha com as colunas conhecidas. As colunas com `prioridade`
// (Unidade e Preço) escolhem primeiro a melhor candidata da linha inteira; as demais ficam
// com a primeira que casar, da esquerda para a direita.
export function mapearColunas(linha: unknown[]): Record<string, number> {
  const titulos = Array.from(linha, normalizeHeader);
  const colunas: Record<string, number> = {};
  const usadas = new Set<number>();

  for (const def of COLUMN_DEFINITIONS) {
    const prioridade = def.prioridade;
    if (!prioridade) continue;
    let melhor = -1;
    titulos.forEach((titulo, idx) => {
      if (!titulo || usadas.has(idx) || !def.match(titulo)) return;
      if (melhor === -1 || prioridade(titulo) < prioridade(titulos[melhor])) melhor = idx;
    });
    if (melhor >= 0) {
      colunas[def.key] = melhor;
      usadas.add(melhor);
    }
  }

  titulos.forEach((titulo, idx) => {
    if (!titulo || usadas.has(idx)) return;
    const def = COLUMN_DEFINITIONS.find(d => colunas[d.key] === undefined && d.match(titulo));
    if (def) colunas[def.key] = idx;
  });

  return colunas;
}

// Detecta a linha de cabeçalho e o índice de cada coluna PELO NOME (não por posição fixa):
// testa as primeiras linhas e usa a que casar com mais colunas conhecidas.
export function identificarColunas(linhas: unknown[][]): {
  linhaCabecalho: number;
  colunas: Record<string, number>;
  reconhecidas: number;
} {
  let linhaCabecalho = -1;
  let colunas: Record<string, number> = {};
  let reconhecidas = -1;

  for (let r = 0; r < Math.min(linhas.length, 6); r++) {
    const linha = linhas[r];
    if (!linha || !Array.isArray(linha)) continue;
    const encontradas = mapearColunas(linha);
    const total = Object.keys(encontradas).length;
    if (total > reconhecidas) {
      reconhecidas = total;
      colunas = encontradas;
      linhaCabecalho = r;
    }
  }

  // Cabeçalho mesclado verticalmente (ex.: "ITBI+Registro" numa linha e "1º Imóvel" na outra):
  // o texto só existe na célula-âncora do Excel. Para as colunas ainda não reconhecidas, tenta
  // de novo juntando o texto da coluna nas linhas acima e abaixo do cabeçalho.
  const vizinhas = [linhaCabecalho - 1, linhaCabecalho, linhaCabecalho + 1].filter(r => r >= 0 && r < linhas.length);
  const totalColunas = vizinhas.reduce((max, r) => Math.max(max, linhas[r]?.length || 0), 0);
  const usadas = new Set(Object.values(colunas));
  for (let idx = 0; idx < totalColunas; idx++) {
    if (usadas.has(idx)) continue;
    const titulo = normalizeHeader(vizinhas.map(r => String(linhas[r]?.[idx] ?? '')).join(' '));
    if (!titulo) continue;
    const def = COLUMN_DEFINITIONS.find(d => colunas[d.key] === undefined && d.match(titulo));
    if (def) {
      colunas[def.key] = idx;
      usadas.add(idx);
    }
  }

  return { linhaCabecalho, colunas, reconhecidas };
}

// Preço aceito na importação: número maior que zero. Texto só vale se for um valor em reais
// ("R$ 250.000,00"), para um "Disponível" ou "2 quartos" não passar como preço.
export function precoDeTabelaValido(valor: unknown): boolean {
  if (typeof valor === 'string' && !/^\s*(R\$)?[\d.,\s]+$/i.test(valor)) return false;
  return parseCurrency(valor) > 0;
}

export function avisoDePrecoInvalido(unidades: string[]): string {
  const LIMITE = 8;
  const lista = unidades.slice(0, LIMITE).join(', ') + (unidades.length > LIMITE ? ` e mais ${unidades.length - LIMITE}` : '');
  const quantas = unidades.length === 1 ? '1 unidade está' : `${unidades.length} unidades estão`;
  return `Importação bloqueada: ${quantas} sem preço válido (R$ 0,00, vazio ou texto): ${lista}. Corrija a coluna de preço na planilha e importe novamente.`;
}
