// Sobra de recursos x Financiamento (Sinal c/ Banco Direto / Banco Direto).
//
// O Sinal Total (preço − recursos − desconto do Ato) é o que o cliente paga do próprio bolso: Ato (Imóvel),
// mensais e Comissão Apartada. Quando essas peças somam MAIS que o Sinal Total, o Pró-Soluto já está em R$ 0,00
// e o que passa dele aparecia como "Diferença não alocada". Enquanto houver financiamento, essa sobra abate o
// próprio financiamento (nunca abaixo de R$ 0,00) — a conta fecha sem resíduo.
// Só se mesmo zerado o financiamento o cliente ainda pagar a mais é que a diferença continua aparecendo.

const r2 = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;

export interface EntradaSobraDoSinal {
  /** Preço da operação (já líquido dos descontos de Construtora / Carta na Manga / À Vista). */
  price: number;
  /** Desconto do Ato Premiado. */
  descontoAto: number;
  /** Financiamento + Subsídio + FGTS já considerados. */
  totalNegociado: number;
  /** Ato (Imóvel) depois de absorver as mensais (a mesma conta do Pró-Soluto). */
  ato: number;
  /** 1ª + 2ª mensal. */
  mensais: number;
  /** Comissão Apartada (paga por fora, mas sai do Sinal). */
  comissao: number;
}

/** Quanto o Ato + mensais + comissão passam do Sinal Total (≥ 0). É a "Diferença não alocada" positiva. */
export function sobraSobreOSinal(e: EntradaSobraDoSinal): number {
  const sinalTotal = Math.max(0, r2(e.price - e.totalNegociado - e.descontoAto));
  return Math.max(0, r2(e.ato + e.mensais + e.comissao - sinalTotal));
}

export interface EntradaAbatimentoDaSobra extends Omit<EntradaSobraDoSinal, 'totalNegociado'> {
  financiamento: number;
  subsidio: number;
  fgts: number;
}

export interface ResultadoAbatimentoDaSobra {
  financiamento: number;
  abatido: number;
  /** O que ainda sobra mesmo com o financiamento em R$ 0,00 (continua como aviso). */
  sobraRestante: number;
}

export function abaterSobraNoFinanciamento(e: EntradaAbatimentoDaSobra): ResultadoAbatimentoDaSobra {
  const financiamento = Math.max(0, r2(e.financiamento));
  const sobra = sobraSobreOSinal({ ...e, totalNegociado: financiamento + e.subsidio + e.fgts });
  const abatido = Math.min(financiamento, sobra);
  return {
    financiamento: Math.max(0, r2(financiamento - abatido)),
    abatido: r2(abatido),
    sobraRestante: Math.max(0, r2(sobra - abatido)),
  };
}
