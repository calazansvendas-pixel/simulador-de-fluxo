import { formatarTelefoneBR, mascararTelefoneBR, telefoneBRValido } from './telefone';

/** Dados do corretor/imobiliária confirmados na janela "Antes de exportar" (valem só para o PDF atual). */
export interface DadosCorretorPdf {
  imobiliaria: string;
  corretor: string;
  email: string;
  telefone: string;
}

const SEPARADOR = ' / ';
const SEM_IMOBILIARIA = 'Não informada';

/** Cadastro do usuário logado usado para preencher o campo Imobiliária. */
export interface VinculoUsuario {
  nome?: string;
  imobiliaria?: string;
}

const mesmoTexto = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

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

/**
 * Valores iniciais da janela, a partir do que já está preenchido na ficha (perfil do corretor logado ou do autor da
 * proposta). Com o texto da ficha vazio, ou contendo só o nome do usuário logado, a Imobiliária vem do cadastro dele
 * (vazia quando não há vínculo) e o nome vai para o campo Corretor.
 */
export function dadosIniciaisDoPdf(
  sd: { agency?: string; agencyPhone?: string; corretorEmail?: string },
  usuario?: VinculoUsuario
): DadosCorretorPdf {
  let { imobiliaria, corretor } = separarImobiliariaECorretor(sd.agency);
  const soONome = !corretor && !!usuario?.nome?.trim() && mesmoTexto(imobiliaria, usuario.nome);
  if (soONome || (!imobiliaria && !corretor)) {
    corretor = soONome ? imobiliaria : '';
    imobiliaria = usuario?.imobiliaria?.trim() ?? '';
  }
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
  // Sem imobiliária, o PDF não pode apresentar o nome do corretor como se fosse a imobiliária.
  const imobiliaria = dados.imobiliaria.trim() || (dados.corretor.trim() ? SEM_IMOBILIARIA : '');
  return {
    ...sd,
    agency: juntarImobiliariaECorretor(imobiliaria, dados.corretor),
    agencyPhone: dados.telefone.trim(),
    corretorEmail: dados.email.trim()
  };
}

/** E-mail no formato nome@dominio.com (sem espaços, com ponto no domínio). */
export function emailValido(valor: string): boolean {
  const v = valor.trim();
  return !v.includes('..') && /^[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(v);
}

/** Mensagens dos campos que impedem a exportação; objeto vazio = pode exportar. */
export function validarDadosCorretor(dados: DadosCorretorPdf): { email?: string; telefone?: string } {
  const erros: { email?: string; telefone?: string } = {};
  if (!dados.email.trim()) erros.email = 'Informe o e-mail do corretor.';
  else if (!emailValido(dados.email)) erros.email = 'E-mail inválido. Use o formato nome@dominio.com.';
  if (!dados.telefone.trim()) erros.telefone = 'Informe o telefone do corretor.';
  else if (!telefoneBRValido(dados.telefone)) erros.telefone = 'Telefone inválido. Informe DDD + número: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX.';
  return erros;
}
