import { formatarTelefoneBR, mascararTelefoneBR } from './telefone';

/** Dados do corretor/imobiliária confirmados na janela "Antes de exportar" (valem só para o PDF atual). */
export interface DadosCorretorPdf {
  imobiliaria: string;
  corretor: string;
  email: string;
  telefone: string;
}

const SEPARADOR = ' / ';

/**
 * A ficha guarda "Imobiliária / Corretor" num único texto (`simulationData.agency`). O nome do corretor é
 * sempre a ÚLTIMA parte depois de " / "; sem separador, o texto inteiro é tratado como a imobiliária.
 */
export function separarImobiliariaECorretor(agency: string | null | undefined): { imobiliaria: string; corretor: string } {
  const texto = String(agency ?? '').trim();
  const i = texto.lastIndexOf('/');
  if (i < 0) return { imobiliaria: texto, corretor: '' };
  return { imobiliaria: texto.slice(0, i).trim(), corretor: texto.slice(i + 1).trim() };
}

/** Inverso de `separarImobiliariaECorretor`: junta as partes preenchidas com " / ". */
export function juntarImobiliariaECorretor(imobiliaria: string, corretor: string): string {
  return [imobiliaria, corretor].map(v => v.trim()).filter(Boolean).join(SEPARADOR);
}

/** Valores iniciais da janela, a partir do que já está preenchido na ficha (perfil do corretor logado ou do autor da proposta). */
export function dadosIniciaisDoPdf(sd: { agency?: string; agencyPhone?: string; corretorEmail?: string }): DadosCorretorPdf {
  const { imobiliaria, corretor } = separarImobiliariaECorretor(sd.agency);
  return {
    imobiliaria,
    corretor,
    email: String(sd.corretorEmail ?? '').trim(),
    // formatarTelefoneBR já remove o "55" do país; a máscara só reaplica o formato (XX) XXXXX-XXXX.
    telefone: mascararTelefoneBR(formatarTelefoneBR(sd.agencyPhone))
  };
}

/** Aplica os dados confirmados sobre a simulação, SÓ para alimentar o PDF (não altera o estado da ficha nem o cadastro). */
export function aplicarDadosCorretorNoPdf<T extends { agency: string; agencyPhone?: string; corretorEmail?: string }>(
  sd: T,
  dados: DadosCorretorPdf | null
): T {
  if (!dados) return sd;
  return {
    ...sd,
    agency: juntarImobiliariaECorretor(dados.imobiliaria, dados.corretor),
    agencyPhone: dados.telefone.trim(),
    corretorEmail: dados.email.trim()
  };
}
