// Criação de empreendimento: só é sucesso depois de o banco confirmar a gravação.
import { confirmarNoBanco, TEMPO_LIMITE_GRAVACAO_MS } from './gravacaoEmLote';

export async function criarEmpreendimentoConfirmado(
  gravar: () => Promise<{ success: boolean; error?: string }>,
  ms: number = TEMPO_LIMITE_GRAVACAO_MS
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await confirmarNoBanco(gravar(), ms);
    return res.success ? { success: true } : { success: false, error: res.error || 'erro ao gravar no banco' };
  } catch (e) {
    return { success: false, error: (e as { message?: string })?.message || 'erro ao gravar no banco' };
  }
}

export const mensagemErroNovoEmpreendimento = (nome: string, erro?: string): string =>
  `O empreendimento "${nome}" NÃO foi criado: ${erro || 'erro ao gravar no banco'}.`;
