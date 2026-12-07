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
 * A menor entre (data de referência + 5 dias corridos) e o último dia do mês dela,
 * em DD/MM/AAAA. Sem data de referência válida ("Hoje é" vazio), usa hoje.
 */
export function calcularValidadeSimulacao(dataReferencia?: string, agora: Date = new Date()): string {
  const [ano, mes, dia] = dataReferenciaSimulacao(dataReferencia, agora).split('-');

  // Dia 0 do mês seguinte = último dia do mês (UTC, para o fuso não deslocar a data).
  const ultimoDiaDoMes = new Date(Date.UTC(Number(ano), Number(mes), 0)).getUTCDate();
  const diaFinal = Math.min(Number(dia) + DIAS_DE_VALIDADE, ultimoDiaDoMes);

  return `${String(diaFinal).padStart(2, '0')}/${mes}/${ano}`;
}
