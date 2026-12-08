export function parseCurrency(val: any): number {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  
  // Limpeza de caracteres não numéricos, NBSP (\u00A0), R$, espaços e quebras de linha
  let str = String(val)
    .replace(/\u00A0/g, ' ')
    .replace(/R\$\s*/gi, '')
    .trim();
  if (!str) return 0;

  // Se possui vírgula (formato brasileiro padrão, ex: "13.510,00", "19.230,50", "13510,00")
  if (str.includes(',')) {
    const clean = str.replace(/\./g, '').replace(',', '.').replace(/\s+/g, '');
    const floatVal = parseFloat(clean);
    return isNaN(floatVal) ? 0 : Math.round(floatVal * 100) / 100;
  }

  // Se possui ponto
  if (str.includes('.')) {
    const parts = str.split('.');
    // Caso de múltiplos pontos ("1.500.000") ou ponto como milhar ("19.000" sem decimais):
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3)) {
      const clean = str.replace(/\./g, '').replace(/\s+/g, '');
      const floatVal = parseFloat(clean);
      return isNaN(floatVal) ? 0 : Math.round(floatVal * 100) / 100;
    }
    const clean = str.replace(/\s+/g, '');
    const floatVal = parseFloat(clean);
    return isNaN(floatVal) ? 0 : Math.round(floatVal * 100) / 100;
  }

  // String apenas com inteiros (ex: "13510", "19230")
  const floatVal = parseFloat(str.replace(/\s+/g, ''));
  return isNaN(floatVal) ? 0 : Math.round(floatVal * 100) / 100;
}

export function formatCurrency(val: number): string {
  if (typeof val !== 'number' || isNaN(val)) val = 0;
  return val.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Texto exibido em um campo numérico enquanto a pessoa o edita (ao clicar/focar).
 *
 * Os valores calculados pelo app são floats de ponto flutuante e podem carregar
 * muitas casas decimais (ex.: 12455.358127065). Mostrar esse número cru no campo
 * durante a digitação fica visualmente ruim, então aqui ele é arredondado para
 * centavos, sem separador de milhar e sem casas decimais supérfluas
 * ("12455,36", "8000", "3200,5"). O separador é a vírgula, que é o que
 * parseCurrency/parseFlexibleCurrency já leem — o valor digitado continua sendo
 * interpretado exatamente como antes.
 *
 * Não aplica política de campo vazio: 0 vira "0". Cada campo mantém a própria
 * regra de quando mostrar texto vazio.
 */
export function formatForEdit(val: number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const num = Number(val);
  if (!isFinite(num)) return '';

  let txt = (Math.round(num * 100) / 100).toFixed(2);
  if (txt.endsWith('.00')) {
    txt = txt.slice(0, -3);
  } else if (txt.endsWith('0')) {
    txt = txt.slice(0, -1);
  }
  return txt.replace('.', ',');
}

export const formatArea = (val: number | string | undefined | null): string => {
  if (val === null || val === undefined || val === '') return '0,00 m²';
  let num = typeof val === 'string' 
    ? parseFloat(val.toString().replace(/m²|m2/gi, '').trim().replace(',', '.')) 
    : Number(val);
  
  if (isNaN(num)) return '0,00 m²';
  
  // Tratamento preventivo para valores importados sem ponto decimal (ex: 435 -> 43.5, 4350 -> 43.5)
  if (num >= 250 && num < 1000) {
    num = num / 10;
  } else if (num >= 1000 && num <= 15000) {
    num = num / 100;
  }

  return `${num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
};

export function formatM2(val: any): string {
  return formatArea(val);
}

export function parseM2Number(val: any): number {
  if (val === null || val === undefined || val === '') return 0;
  
  let num: number;
  if (typeof val === 'number') {
    num = isNaN(val) ? 0 : val;
  } else {
    const str = String(val).replace(/m²|m2/gi, '').trim();
    if (!str) return 0;
    // Substitui vírgula por ponto (ex: "43,50" -> "43.50")
    num = parseFloat(str.replace(',', '.'));
    if (isNaN(num)) return 0;
  }

  // Tratamento preventivo para valores importados sem ponto decimal (ex: 435 -> 43.5)
  if (num >= 250 && num < 1000) {
    num = num / 10;
  } else if (num >= 1000 && num <= 15000) {
    num = num / 100;
  }

  return Math.round(num * 100) / 100;
}

export function normalizeHeader(str: any): string {
  if (!str) return '';
  return String(str)
    .replace(/[\r\n\t]+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/º|°|ª/g, '')
    .replace(/[^A-Z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ColumnDef {
  key: string;
  label: string;
  match: (norm: string) => boolean;
  // Quando há mais de uma coluna candidata, vence a de menor número (empate: a mais à esquerda).
  // Sem isto, vale a primeira que casar.
  prioridade?: (norm: string) => number;
}

// Título de medida (área, metragem, m²): nunca é a coluna da unidade nem a do preço.
const ehTituloDeMedida = (norm: string) => /AREA|PRIVATIVA|METRAGEM|QUINTAL|GARDEN|TERRACO|\bM2?\b/.test(norm);

const TITULOS_EXATOS_UNIDADE = ['UNIDADE', 'APTO', 'APARTAMENTO', 'APT', 'UNID'];
const TITULOS_EXATOS_PRECO = [
  'PRECO', 'PRECO DE VENDA', 'PRECO VENDA', 'PRECO DE TABELA', 'PRECO TABELA',
  'VALOR DE VENDA', 'VALOR VENDA', 'VALOR DE TABELA', 'VALOR TABELA'
];

export const COLUMN_DEFINITIONS: ColumnDef[] = [
  { key: "Fase", label: "Fase", match: norm => norm.includes("FASE") },
  { key: "TORRE", label: "TORRE", match: norm => norm.includes("TORRE") || norm.includes("BLOCO") },
  {
    key: "UNIDADE",
    label: "UNIDADE",
    match: norm => (TITULOS_EXATOS_UNIDADE.includes(norm) || norm.includes("UNIDADE") || norm.includes("APT") || norm.includes("APARTAMENTO"))
      && !ehTituloDeMedida(norm) && !/PRECO|VALOR|AVALIAC|STATUS|SITUACAO|TIPO/.test(norm),
    prioridade: norm => TITULOS_EXATOS_UNIDADE.includes(norm) ? 0 : 1
  },
  { key: "ÁREA PRIVATIVA M² - APTO", label: "ÁREA PRIVATIVA M² - APTO", match: norm => (norm.includes("PRIVATIVA") || norm.includes("METRAGEM") || (norm.includes("AREA") && !norm.includes("QUINTAL") && !norm.includes("GARDEN") && !norm.includes("TERRACO"))) },
  { key: "ÁREA QUINTAL M²", label: "ÁREA QUINTAL M²", match: norm => norm.includes("QUINTAL") || norm.includes("GARDEN") || norm.includes("TERRACO") },
  { key: "TIPOLOGIA", label: "TIPOLOGIA", match: norm => norm.includes("TIPOLOGIA") || norm.includes("TIPOLOG") || norm.includes("QUARTO") || norm.includes("DORM") },
  { key: "AVALIAÇÃO", label: "AVALIAÇÃO", match: norm => (norm.includes("AVALIAC") || norm.includes("AVAL")) && !norm.includes("ITBI") && !norm.includes("REGISTRO") },
  {
    key: "PREÇO",
    label: "PREÇO",
    match: norm => (norm.includes("PRECO") || norm.includes("VALOR") || norm.includes("TABELA") || norm.includes("VENDA")) && !norm.includes("AVALIAC") && !norm.includes("ITBI") && !norm.includes("REGISTRO") && !norm.includes("CARTOR") && !norm.includes("SINAL") && !norm.includes("FINANC")
      && !ehTituloDeMedida(norm) && !/STATUS|SITUACAO|\bDATA\b/.test(norm),
    prioridade: norm => TITULOS_EXATOS_PRECO.includes(norm) ? 0 : norm.includes("PRECO") ? 1 : 2
  },
  {
    key: "ITBI + Registro 1º Imóvel",
    label: "ITBI + Registro 1º Imóvel",
    match: norm => {
      // Exclui estritamente colunas compostas que embutem preço do imóvel ou parcelas
      if (norm.includes("PRECO") || norm.includes("VALOR TOTAL") || norm.includes("TOTAL C ITBI") || norm.includes("SOMA") || norm.includes("FINANC") || norm.includes("SINAL") || norm.includes("PARCELA") || norm.includes("ENTRADA") || norm.includes("FLUXO") || norm.includes("AVALIAC")) {
        return false;
      }
      const isTax = norm.includes("ITBI") || norm.includes("REGISTRO") || norm.includes("CARTOR") || norm.includes("DESP CARTORIAS") || norm.includes("DESPESAS CARTOR") || norm.includes("EMOLUMENT") || norm.includes("CUSTAS");
      const is1st = norm.includes("1") || norm.includes("PRIMEIRO") || norm.includes("1O") || norm.includes("1A") || norm.includes("PRIMEIRA");
      const is2nd = norm.includes("2") || norm.includes("SEGUNDO") || norm.includes("2O") || norm.includes("2A") || norm.includes("SEGUNDA");
      // Uma coluna com "ITBI" E "REGISTRO" juntos (ex.: "ITBI + Registro") e sem
      // marca de "2º" é a composta do 1º imóvel — algumas planilhas (como a do Vista
      // Tropical) não escrevem "1º" no título dessa coluna, deixando o "1º" implícito
      // por contraste com a coluna "2º Imóvel" que vem depois. Sem essa alternativa,
      // a coluna acabava sem casar com nada e o valor caía para 0.
      const hasItbiAndRegistro = norm.includes("ITBI") && (norm.includes("REGISTRO") || norm.includes("REG"));
      return (isTax && is1st && !is2nd) || (norm.startsWith("1") && norm.includes("IMOVEL") && isTax) || (hasItbiAndRegistro && !is2nd);
    }
  },
  { 
    key: "ITBI + Registro 2º Imóvel", 
    label: "ITBI + Registro 2º Imóvel", 
    match: norm => {
      // Exclui estritamente colunas compostas que embutem preço do imóvel ou parcelas
      if (norm.includes("PRECO") || norm.includes("VALOR TOTAL") || norm.includes("TOTAL C ITBI") || norm.includes("SOMA") || norm.includes("FINANC") || norm.includes("SINAL") || norm.includes("PARCELA") || norm.includes("ENTRADA") || norm.includes("FLUXO") || norm.includes("AVALIAC")) {
        return false;
      }
      const isTax = norm.includes("ITBI") || norm.includes("REGISTRO") || norm.includes("CARTOR") || norm.includes("DESP CARTORIAS") || norm.includes("DESPESAS CARTOR") || norm.includes("EMOLUMENT") || norm.includes("CUSTAS");
      const is2nd = norm.includes("2") || norm.includes("SEGUNDO") || norm.includes("2O") || norm.includes("2A") || norm.includes("SEGUNDA");
      // Não usar um "coringa" tipo (isTax && !is1st): colunas auxiliares sem relação com ITBI
      // (ex: "Referência para peso/registro") também contêm "registro" e não contêm "1",
      // e acabavam sendo confundidas com esta coluna antes de o algoritmo chegar na real.
      return (isTax && is2nd) || (norm.startsWith("2") && norm.includes("IMOVEL") && isTax);
    }
  }
];

export function formatDateMonthYear(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length >= 2) {
    const year = parts[0];
    const monthIdx = parseInt(parts[1], 10) - 1;
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${months[monthIdx]}/${year}`;
    }
  }
  return dateStr;
}

export function formatDeliveryText(p1?: string, p2?: string, legacyDate?: string): string {
  const date1 = p1 || (!p2 ? legacyDate : '');
  const date2 = p2;

  const fmt1 = formatDateMonthYear(date1);
  const fmt2 = formatDateMonthYear(date2);

  if (fmt1 && fmt2) {
    return `1ª Etapa: ${fmt1} | 2ª Etapa: ${fmt2}`;
  } else if (fmt1) {
    return `1ª Etapa: ${fmt1}`;
  } else if (fmt2) {
    return `2ª Etapa: ${fmt2}`;
  }
  return '';
}

export function formatDateBr(dateStr?: string): string {
  if (!dateStr) {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  }
  if (dateStr.includes('/')) return dateStr;
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return dateStr;
}

// Uma tabela de vendas é considerada vencida quando a data "final da validade"
// (validTo) já passou em relação ao "Hoje é" configurado no cabeçalho do app
// (currentDate) — não a data real do dispositivo, para respeitar simulações
// feitas "como se fosse" outra data. Ambas as datas são strings ISO
// (YYYY-MM-DD), então a comparação lexicográfica já é cronologicamente
// correta, sem precisar converter para objeto Date.
/** Data de HOJE no horário LOCAL (YYYY-MM-DD) — nunca use toISOString(), que é UTC e vira o dia/mês após as 21h no Brasil. */
export function getTodayLocalISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Soma meses a uma data YYYY-MM-DD (ou a hoje) sem shift de fuso; o dia é limitado ao último dia do mês de destino. */
export function addMonthsLocalISO(iso: string | undefined, meses: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  const dia = base.getDate();
  const alvo = new Date(base.getFullYear(), base.getMonth() + meses, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(dia, ultimo));
  return getTodayLocalISO(alvo);
}

export function isTabelaVencida(validTo: string | undefined, currentDate: string | undefined): boolean {
  if (!validTo || !currentDate) return false;
  return validTo < currentDate;
}

// Vigência que ainda não começou: a tabela só vale a partir do próprio dia inicial (validFrom).
export function isTabelaFutura(validFrom: string | undefined, currentDate: string | undefined): boolean {
  if (!validFrom || !currentDate) return false;
  return validFrom > currentDate;
}

// --- Datas de parcelamento no formato "dezembro, 2026" ---------------------------------
const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Índice absoluto de meses (ano * 12 + mês 0-11) -> "dezembro, 2026". */
export function formatMesAno(indiceMes: number): string {
  const ano = Math.floor(indiceMes / 12);
  return `${MESES_PT[indiceMes - ano * 12]}, ${ano}`;
}

/** "YYYY-MM-DD" (ex.: o "Hoje é" do cabeçalho) -> índice absoluto de meses; null se inválido. */
export function indiceMesDeDataIso(iso: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? Number(m[1]) * 12 + (mes - 1) : null;
}

/** "dezembro, 2026" (ou "dez/2026", "12/2026") -> índice absoluto de meses; null se não reconhecer. */
export function indiceMesDeTexto(texto: string | undefined): number | null {
  const t = (texto || '').trim().toLowerCase();
  const ano = /(\d{4})/.exec(t);
  if (!ano) return null;
  const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const nome = semAcento(t.replace(ano[1], ''));
  const porNome = MESES_PT.findIndex(mes => nome.includes(semAcento(mes).slice(0, 3)));
  if (porNome >= 0) return Number(ano[1]) * 12 + porNome;
  const num = /(\d{1,2})/.exec(nome);
  return num && Number(num[1]) >= 1 && Number(num[1]) <= 12 ? Number(ano[1]) * 12 + Number(num[1]) - 1 : null;
}
