// Cores do gráfico "Percentuais de Comprometimento" do Parcelamento Morar — a mesma regra na tela e no PDF.

export interface BarraDeComprometimento {
  base: 'Imóvel' | 'Renda';
  /** A parcela passou do teto da Política de Crédito. */
  excede?: boolean;
}

export interface PosObraNoGrafico {
  qtdParcelas: number;
  total: number;
  parcela: number;
  /** Valor do imóvel líquido do Desconto do Ato Premiado: base do "% do Imóvel" no gráfico. */
  valorImovel: number;
  /** Teto do total do Pós-Obra em reais (% máx. do imóvel na Política de Crédito). */
  tetoTotal: number;
  renda: number;
  /** % máximo da renda por parcela na Política de Crédito. */
  pctRendaMax: number;
}

/**
 * Pós-Obra tem duas barras: o total sobre o Imóvel e a parcela mensal sobre a Renda, cada uma comparada com o
 * seu próprio limite. Sem Pós-Obra (0x) não há barra, como nas demais séries.
 */
export function barrasDoPosObra(p: PosObraNoGrafico): (BarraDeComprometimento & { name: string; value: number })[] {
  if (p.qtdParcelas <= 0) return [];
  const tetoParcela = p.renda > 0 ? p.renda * (p.pctRendaMax / 100) : 0;
  return [
    {
      name: 'Pós-Obra',
      value: p.valorImovel > 0 ? (p.total / p.valorImovel) * 100 : 0,
      base: 'Imóvel',
      excede: p.total > p.tetoTotal + 0.01
    },
    {
      name: 'Mensal Pós-Obra',
      value: p.renda > 0 ? (p.parcela / p.renda) * 100 : 0,
      base: 'Renda',
      excede: tetoParcela > 0 && p.parcela > tetoParcela + 0.01
    }
  ];
}

export const COR_ACIMA_DA_POLITICA = '#e11d48';

export const corDaBarra = (barra: BarraDeComprometimento): string =>
  barra.excede ? COR_ACIMA_DA_POLITICA : barra.base === 'Renda' ? '#0284c7' : '#7c3aed';

export const temBarraAcimaDaPolitica = (barras: BarraDeComprometimento[]): boolean => barras.some(b => !!b.excede);
