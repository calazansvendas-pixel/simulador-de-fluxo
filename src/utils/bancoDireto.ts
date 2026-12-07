// Travas de teto do "Sinal c/ Banco Direto" (e da Comissão Apartada), usadas pela DetailsView.

/**
 * Quanto do ITBI ainda sem alocação pode ficar parcelado; o restante vai para o "ITBI no Ato".
 * O limite é o teto da política MENOS a Taxa Bancária: a parcela é calculada sobre o valor com a taxa
 * reconstruída, então parcelar o teto cheio de ITBI faz a parcela passar do comprometimento de renda.
 */
export function itbiParcelavelNoTeto(saldoITBI: number, riscoMaximo: number, taxaBancaria: number): number {
  // Sem arredondar: o Ato é calculado sobre o mesmo teto exato, e um corte em centavos aqui deixaria sobra.
  return Math.max(0, Math.min(saldoITBI, riscoMaximo - taxaBancaria));
}

export interface TravaDaParcelaParams {
  proSolutoSinalRestante: number; // antes da trava, sem ITBI
  itbiRestante: number;           // ITBI parcelado
  riscoMaximoBruto: number;       // 0 = sem teto de risco
  riscoMaximoSemTaxa: number;
  vpRiscoRenda: number;           // valor presente da parcela máxima da renda
  renda: number;
  taxaAssinaturaContratoPct: number;
}

/**
 * Valor que passa do teto de risco ou do teto de renda e precisa ir para o Ato (Imóvel).
 * Sai do Pró-Soluto; o ITBI parcelado já chega limitado por itbiParcelavelNoTeto.
 */
export function extraNoAtoPorTravaDaParcela(p: TravaDaParcelaParams): number {
  const totalParcelado = Math.max(0, p.proSolutoSinalRestante + p.itbiRestante);

  // 1ª trava: teto de risco com a taxa subentendida (MIN(imóvel, renda) − Taxa Bancária).
  const excessoRisco = p.riscoMaximoBruto > 0 ? Math.max(0, totalParcelado - p.riscoMaximoSemTaxa) : 0;
  const extraRisco = Math.round(excessoRisco * 100) / 100;

  // 2ª trava: a base BRUTA (÷ (1 − taxa)) da parcela não passa do valor presente do teto de renda.
  const fatorLiquido = p.taxaAssinaturaContratoPct < 100 ? (1 - p.taxaAssinaturaContratoPct / 100) : 1;
  const aposRisco = Math.max(0, totalParcelado - extraRisco);
  const baseBruta = fatorLiquido > 0 ? aposRisco / fatorLiquido : aposRisco;
  const excessoRenda = p.renda > 0 ? Math.max(0, baseBruta - Math.max(0, p.vpRiscoRenda)) : 0;
  const extraRenda = Math.ceil(excessoRenda * fatorLiquido * 100) / 100;

  // Só migra o que existe no Pró-Soluto: passar disso aumentaria o Distribuído além do Total com ITBI.
  return Math.min(Math.round((extraRisco + extraRenda) * 100) / 100, Math.max(0, p.proSolutoSinalRestante));
}
