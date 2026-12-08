// Operações em vários documentos que podem dar certo só em parte. Cada uma informa exatamente o que
// foi confirmado pelo banco, para a tela nunca reportar sucesso total sem ter. Sem importar o Firebase.
import { comLimiteDeTempo } from './leituraDePermissoes';

export const TEMPO_LIMITE_GRAVACAO_MS = 20000;
export const MENSAGEM_SEM_CONFIRMACAO = 'o banco não confirmou a tempo (verifique a internet)';

export const confirmarNoBanco = <T>(promessa: Promise<T>, ms: number = TEMPO_LIMITE_GRAVACAO_MS): Promise<T> =>
  comLimiteDeTempo(promessa, ms, MENSAGEM_SEM_CONFIRMACAO);

// Exclui item a item: a falha de um não impede os demais.
export async function excluirUmAUm(
  ids: string[],
  excluir: (id: string) => Promise<unknown>,
  ms: number = TEMPO_LIMITE_GRAVACAO_MS
): Promise<{ excluidos: string[]; falhas: string[] }> {
  const resultados = await Promise.allSettled(ids.map(id => confirmarNoBanco(excluir(id), ms)));
  return {
    excluidos: ids.filter((_, i) => resultados[i].status === 'fulfilled'),
    falhas: ids.filter((_, i) => resultados[i].status === 'rejected')
  };
}

// Grava em lotes: um lote que falha não impede os seguintes. Devolve os itens que não entraram.
export async function gravarEmLotesComFalhas<T>(
  itens: T[],
  tamanho: number,
  gravarLote: (lote: T[]) => Promise<unknown>,
  ms: number = TEMPO_LIMITE_GRAVACAO_MS
): Promise<T[]> {
  const falhas: T[] = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    const lote = itens.slice(i, i + tamanho);
    try {
      await confirmarNoBanco(gravarLote(lote), ms);
    } catch (e) {
      console.warn('Falha ao gravar um lote:', e);
      falhas.push(...lote);
    }
  }
  return falhas;
}

export function mensagemDaExclusaoEmLote(excluidas: number, falhas: number): string {
  const total = excluidas + falhas;
  if (falhas === 0) return `${excluidas} simulaç${excluidas === 1 ? 'ão excluída' : 'ões excluídas'} com sucesso.`;
  return `Atenção: ${excluidas} de ${total} simulações excluídas. ${falhas} não ${falhas === 1 ? 'foi excluída e continua' : 'foram excluídas e continuam'} na lista (sem permissão ou sem conexão).`;
}
