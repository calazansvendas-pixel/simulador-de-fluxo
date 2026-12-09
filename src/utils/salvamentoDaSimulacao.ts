// Gravação de uma proposta (manual ou automática): falha nunca passa em silêncio nem parece sucesso.
// Sem importar o Firebase, para poder ser testado.

export const MS_PARA_AVISAR_DEMORA = 20000;

export const mensagemPropostaNaoSalva = (erro?: string): string =>
  `A proposta NÃO foi salva: ${erro || 'falha na conexão com o banco'}.`;

export const MENSAGEM_SEM_CONFIRMACAO_DA_PROPOSTA =
  'A proposta ainda NÃO foi confirmada pelo banco. Verifique a internet antes de fechar o app.';

export interface ResultadoDoSalvamento {
  salva: boolean;
  id?: string;    // id gravado, quando salva
  aviso?: string; // mensagem para a tela, quando não salva
}

// Sem internet o Firestore não responde nem falha: `aoDemorar` avisa, mas a gravação NÃO é abandonada
// (abandonar e tentar de novo criaria a mesma proposta duas vezes).
export async function salvarProposta(
  gravar: () => Promise<{ success: boolean; error?: string; data?: unknown }>,
  aoDemorar: (aviso: string) => void,
  ms: number = MS_PARA_AVISAR_DEMORA
): Promise<ResultadoDoSalvamento> {
  const relogio = setTimeout(() => aoDemorar(MENSAGEM_SEM_CONFIRMACAO_DA_PROPOSTA), ms);
  try {
    const res = await gravar();
    if (!res.success) return { salva: false, aviso: mensagemPropostaNaoSalva(res.error) };
    return { salva: true, id: (res.data as { id?: string }[] | undefined)?.[0]?.id };
  } catch (e) {
    return { salva: false, aviso: mensagemPropostaNaoSalva((e as { message?: string })?.message) };
  } finally {
    clearTimeout(relogio);
  }
}
