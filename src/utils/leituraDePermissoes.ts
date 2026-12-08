// Leitura "fail-closed" das configurações de permissão: quando não dá para saber o que o
// Administrador configurou, o resultado é `null` (quem chama bloqueia), nunca o padrão "mostra tudo".
// Fica separado dos services (sem importar o Firebase) para poder ser testado.

export const TEMPO_LIMITE_PERMISSOES_MS = 10000;

export interface DocumentoDePermissao {
  exists(): boolean;
  data(): unknown;
  metadata?: { fromCache: boolean };
}

// "Não existe" só vale como resposta quando veio do servidor: sem conexão, o cache local não
// sabe se há uma restrição cadastrada.
export const respostaIncerta = (snap: DocumentoDePermissao): boolean => !snap.exists() && !!snap.metadata?.fromCache;

// Na exportação do PDF nada do cache vale, nem restrição existente: ela pode estar desatualizada.
export const veioDoCache = (snap: DocumentoDePermissao): boolean => !!snap.metadata?.fromCache;

export function comLimiteDeTempo<T>(
  promessa: Promise<T>,
  ms: number = TEMPO_LIMITE_PERMISSOES_MS,
  mensagem: string = 'Tempo esgotado ao ler as permissões.'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(mensagem)), ms);
    promessa.then(
      valor => { clearTimeout(id); resolve(valor); },
      erro => { clearTimeout(id); reject(erro); }
    );
  });
}

// Usada pela exportação do PDF: só aceita resposta do servidor. `padrao` só é usado quando o
// servidor confirma que não há configuração para o cargo.
export async function lerPermissaoOuNull<T>(
  ler: () => Promise<DocumentoDePermissao>,
  converter: (dados: unknown) => T,
  padrao: T,
  ms: number = TEMPO_LIMITE_PERMISSOES_MS
): Promise<T | null> {
  try {
    const snap = await comLimiteDeTempo(ler(), ms);
    if (veioDoCache(snap)) return null;
    return snap.exists() ? converter(snap.data()) : { ...padrao };
  } catch {
    return null;
  }
}
