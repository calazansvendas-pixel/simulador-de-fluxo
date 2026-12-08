import type { TableInfo } from '../types';

/**
 * Documentos de `unidades` lidos do Firestore. Vazio confirmado pelo servidor é um empreendimento sem
 * unidades (lista vazia, nunca dados de exemplo). Vazio vindo só do cache (sem conexão) não confirma
 * nada: vira erro, para quem chamou manter o que já tinha.
 */
export function unidadesLidas<T>(documentos: T[], somenteDoCache: boolean): T[] {
  if (documentos.length === 0 && somenteDoCache) {
    throw new Error('Sem resposta do servidor para confirmar as unidades do empreendimento.');
  }
  return documentos;
}

/** Tabela de um empreendimento sem unidades no banco (mesmo formato de uma tabela excluída). */
export const tabelaSemUnidades = (): TableInfo => ({
  validFrom: '', validTo: '', fileName: '', headers: [], rows: [], active: false
});
