// Validade da SIMULAÇÃO exibida nas fichas e PDFs. Não confundir com a validade da
// tabela de vendas (validTo / isTabelaVencida, em formatters.ts).

const DIAS_DE_VALIDADE = 5;

/** Hoje (YYYY-MM-DD) em America/Sao_Paulo, independente do fuso do aparelho. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

/** Data base (YYYY-MM-DD) da simulação: o "Hoje é" se for válido; senão, hoje. */
export function dataReferenciaSimulacao(dataReferencia?: string, agora: Date = new Date()): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(dataReferencia || '') ? dataReferencia! : hojeEmSaoPaulo(agora);
}

/**
 * A menor entre (data de referência + 5 dias corridos) e o teto, em DD/MM/AAAA.
 * Teto: a "data limite de validade" do empreendimento (YYYY-MM-DD) enquanto vigente, ou seja, igual ou
 * posterior à data de referência (mesmo em outro mês); vazia ou vencida, o último dia do mês dela.
 * Sem data de referência válida ("Hoje é" vazio), usa hoje.
 */
export function calcularValidadeSimulacao(dataReferencia?: string, dataLimite?: string, agora: Date = new Date()): string {
  const base = dataReferenciaSimulacao(dataReferencia, agora);
  const [ano, mes, dia] = base.split('-').map(Number);

  // Contas em UTC, para o fuso não deslocar a data. Dia 0 do mês seguinte = último dia do mês.
  const prazo = new Date(Date.UTC(ano, mes - 1, dia + DIAS_DE_VALIDADE)).toISOString().slice(0, 10);

  // Datas YYYY-MM-DD comparam corretamente como texto.
  const limiteVigente = /^\d{4}-\d{2}-\d{2}$/.test(dataLimite || '') && dataLimite! >= base;
  const teto = limiteVigente ? dataLimite! : new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);

  return (prazo < teto ? prazo : teto).split('-').reverse().join('/');
}
