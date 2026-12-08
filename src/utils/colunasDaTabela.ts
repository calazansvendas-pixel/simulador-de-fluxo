import { COLUMN_DEFINITIONS, formatArea, normalizeHeader, parseCurrency, parseM2Number } from './formatters';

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

// Valor em dinheiro vindo da planilha. Texto é aceito no padrão brasileiro ("240.000,00") ou
// americano ("240,000.00"); o que não for um número bem formado vale 0, para nunca ser lido pela metade.
export function lerValorDaPlanilha(valor: unknown): number {
  if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
  const texto = String(valor ?? '').replace(/R\$/gi, '').replace(/\s+/g, '');

  let normalizado: string;
  if (/^\d+$/.test(texto)) normalizado = texto;
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(texto)) normalizado = texto.replace(/\./g, '');          // 240.000
  else if (/^[1-9]\d{0,2}(,\d{3})+$/.test(texto)) normalizado = texto.replace(/,/g, '');             // 240,000
  else if (/^(\d{1,3}(\.\d{3})+|\d+),\d+$/.test(texto)) normalizado = texto.replace(/\./g, '').replace(',', '.'); // 240.000,00
  else if (/^(\d{1,3}(,\d{3})+|\d+)\.\d+$/.test(texto)) normalizado = texto.replace(/,/g, '');         // 240,000.00
  else return 0;

  return Math.round(parseFloat(normalizado) * 100) / 100;
}

// Preço aceito na importação: número ou valor em reais maior que zero ("Disponível" não passa).
export function precoDeTabelaValido(valor: unknown): boolean {
  return lerValorDaPlanilha(valor) > 0;
}

const listarUnidades = (unidades: string[]): string => {
  const LIMITE = 8;
  return unidades.slice(0, LIMITE).join(', ') + (unidades.length > LIMITE ? ` e mais ${unidades.length - LIMITE}` : '');
};

export function avisoDePrecoInvalido(unidades: string[]): string {
  const quantas = unidades.length === 1 ? '1 unidade está' : `${unidades.length} unidades estão`;
  return `Importação bloqueada: ${quantas} sem preço válido (R$ 0,00, vazio ou texto): ${listarUnidades(unidades)}. Corrija a coluna de preço na planilha e importe novamente.`;
}

export function avisoDeDuplicadas(unidades: string[]): string {
  const quantas = unidades.length === 1 ? '1 unidade aparece' : `${unidades.length} unidades aparecem`;
  return `Importação bloqueada: ${quantas} em mais de uma linha (mesma torre e unidade): ${listarUnidades(unidades)}. Deixe uma linha por unidade na planilha e importe novamente.`;
}

// Aviso que impede a importação, ou null quando a planilha pode seguir.
export function avisoDeBloqueio(semPreco: string[], duplicadas: string[]): string | null {
  const avisos = [
    ...(semPreco.length > 0 ? [avisoDePrecoInvalido(semPreco)] : []),
    ...(duplicadas.length > 0 ? [avisoDeDuplicadas(duplicadas)] : [])
  ];
  return avisos.length > 0 ? avisos.join(' ') : null;
}

// "0", "0,00" ou "R$ 0,00" digitados — diferente de célula vazia, traço ou texto.
export function ehZeroExplicito(valor: unknown): boolean {
  if (valor === 0) return true;
  return typeof valor === 'string' && /^0+([.,]0+)*$/.test(valor.replace(/R\$|\s/g, ''));
}

// 2º imóvel isento: zero na coluna dele com o 1º preenchido. Célula vazia na planilha é gravada
// como cópia do 1º, então este par só existe quando o zero foi digitado.
export function isentoNoSegundoImovel(primeiro: unknown, segundo: unknown): boolean {
  return ehZeroExplicito(segundo) && parseCurrency(primeiro as string | number) > 0;
}

// Converte as linhas abaixo do cabeçalho nas linhas da tabela de vendas e aponta o que bloqueia a importação.
export function lerLinhasDaTabela(
  jsonData: unknown[][],
  headerRowIndex: number,
  colIndices: Record<string, number>
): { linhas: (string | number)[][]; semPreco: string[]; duplicadas: string[] } {
  const colFase = colIndices["Fase"];
  const colTorre = colIndices["TORRE"];
  const colUnidade = colIndices["UNIDADE"];
  const colAreaPriv = colIndices["ÁREA PRIVATIVA M² - APTO"];
  const colQuintal = colIndices["ÁREA QUINTAL M²"];
  const colTipologia = colIndices["TIPOLOGIA"];
  const colAvaliacao = colIndices["AVALIAÇÃO"];
  const colPreco = colIndices["PREÇO"];
  const colItbi1 = colIndices["ITBI + Registro 1º Imóvel"];
  const colItbi2 = colIndices["ITBI + Registro 2º Imóvel"];

  // Conjunto estrito de torres residenciais válidas ("A" a "H")
  const VALID_RESIDENTIAL_TOWERS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

  // Palavras-chave para descarte de rodapés, resumos, viabilidade e totais
  const blacklistedKeywords = [
    'viabilidade',
    'falta de',
    'falta',
    'total geral',
    'quadro de resumo',
    'saldo devedor',
    'estoque total',
    'resumo geral',
    'tabela de precos',
    'tabela de preços',
    'media ponderada',
    'somatorio',
    'somatório',
    'resultado final'
  ];

  const filteredRows: (string | number)[][] = [];
  const unidadesSemPreco: string[] = [];
  const vistas = new Set<string>();
  const duplicadas = new Set<string>();

  // Itera a partir da linha de dados (Linha 3 / índice 2 até o fim das unidades)
  for (let r = headerRowIndex + 1; r < jsonData.length; r++) {
    const rawRow = jsonData[r];
    if (!rawRow || !Array.isArray(rawRow)) continue;

    // 1. Filtro contra textos de rodapés, resumos, viabilidade e totais gerais (linhas 514+)
    const fullRowText = rawRow.map(c => String(c ?? '').toLowerCase()).join(' ');
    if (blacklistedKeywords.some(kw => fullRowText.includes(kw))) {
      continue;
    }

    // 2. Validação da Coluna TORRE (Coluna B / índice 1): Deve ser torre residencial ("A" a "H")
    const rawTorre = rawRow[colTorre];
    const cleanTorre = String(rawTorre ?? '')
      .trim()
      .toUpperCase()
      .replace(/^(TORRE|BLOCO)\s*/i, '')
      .trim();

    if (!cleanTorre || !VALID_RESIDENTIAL_TOWERS.has(cleanTorre)) {
      continue;
    }

    // 3. Validação da Coluna UNIDADE (Coluna E / índice 4): Descarte se for "LOJA", cabeçalho ou sem dígitos
    const rawUnidade = rawRow[colUnidade];
    const unidadeStr = String(rawUnidade ?? '').trim();
    if (!unidadeStr) continue;

    const upperUnidade = unidadeStr.toUpperCase();
    if (
      upperUnidade.includes('LOJA') ||
      upperUnidade.includes('COMERCIAL') ||
      upperUnidade.includes('ADM') ||
      upperUnidade.includes('UNIDADE') ||
      upperUnidade.includes('APTO') ||
      upperUnidade.includes('APT') ||
      upperUnidade.includes('TOTAL')
    ) {
      continue;
    }

    const hasDigits = /\d+/.test(unidadeStr);
    if (!hasDigits || unidadeStr.length > 8) {
      continue;
    }

    // 4. Extração e sanitização dos valores
    const preco = lerValorDaPlanilha(rawRow[colPreco]);
    const avaliacao = lerValorDaPlanilha(rawRow[colAvaliacao]);
    let itbi1 = lerValorDaPlanilha(rawRow[colItbi1]);
    let itbi2 = ehZeroExplicito(rawRow[colItbi2]) ? 0 : (lerValorDaPlanilha(rawRow[colItbi2]) || itbi1);
    const areaPriv = parseM2Number(rawRow[colAreaPriv]);
    const areaQuintal = parseM2Number(rawRow[colQuintal]);
    const tipologia = String(rawRow[colTipologia] ?? '').trim() || '2 Quartos';
    
    // Fase (Coluna A / índice 0)
    const rawFase = rawRow[colFase];
    let fase = '1ª Fase';
    if (rawFase !== undefined && rawFase !== null && String(rawFase).trim() !== '') {
      const fStr = String(rawFase).trim();
      if (/^\d+$/.test(fStr)) {
        fase = `${fStr}ª Fase`;
      } else {
        fase = fStr;
      }
    }

    // Linha com torre e unidade nunca é descartada por falta de valores: sem preço, bloqueia a planilha.
    if (!precoDeTabelaValido(rawRow[colPreco])) {
      unidadesSemPreco.push(`${cleanTorre}-${unidadeStr}`);
    }

    // Mesma torre + unidade viram o mesmo documento no banco: uma linha apagaria a outra.
    const chave = `${cleanTorre}-${unidadeStr.toUpperCase().replace(/\//g, '-')}`;
    if (vistas.has(chave)) duplicadas.add(`${cleanTorre}-${unidadeStr}`);
    vistas.add(chave);

    // Validação e isolamento do ITBI (manter estritamente a taxa de registro, sem embutir o preço do imóvel)
    if (preco > 50000 && itbi1 > preco) {
      itbi1 = Math.max(0, Math.round((itbi1 - preco) * 100) / 100);
    }
    if (preco > 50000 && itbi2 > preco) {
      itbi2 = Math.max(0, Math.round((itbi2 - preco) * 100) / 100);
    }

    filteredRows.push([
      fase,
      cleanTorre,
      unidadeStr,
      formatArea(areaPriv),
      formatArea(areaQuintal),
      tipologia,
      avaliacao,
      preco,
      itbi1,
      itbi2
    ]);
  }

  return { linhas: filteredRows, semPreco: unidadesSemPreco, duplicadas: Array.from(duplicadas) };
}
