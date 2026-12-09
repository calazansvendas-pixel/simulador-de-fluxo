// Reserva por empreendimento no banco: impede que dois operadores troquem a tabela do mesmo
// empreendimento ao mesmo tempo. Fica separada do Firestore (o serviço injeta a transação).
// A reserva expira sozinha, para um navegador fechado no meio não travar o empreendimento.

export const VALIDADE_DA_TRAVA_MS = 5 * 60 * 1000;

export interface Trava {
  token: string; // identifica uma execução, não a pessoa
  operador: string;
  expira_em: number;
}

// Lê e grava a reserva atomicamente. `gravar`: null apaga; ausente não muda nada.
export type TransacaoDaTrava = <T>(
  decidir: (atual: Trava | null) => { gravar?: Trava | null; resultado: T }
) => Promise<T>;

export async function comTravaDeImportacao<T>(
  opcoes: {
    transacao: TransacaoDaTrava;
    token: string;
    operador: string;
    descreverErro: (e: unknown) => string;
    agora?: () => number;
  },
  trabalho: (renovar: () => Promise<void>) => Promise<T>
): Promise<T> {
  const { transacao, token, operador, descreverErro, agora = Date.now } = opcoes;
  const minha = (): Trava => ({ token, operador, expira_em: agora() + VALIDADE_DA_TRAVA_MS });

  let ocupadaPor: string | null;
  try {
    ocupadaPor = await transacao<string | null>(atual =>
      atual && atual.token !== token && atual.expira_em > agora()
        ? { resultado: atual.operador }
        : { gravar: minha(), resultado: null });
  } catch (e) {
    throw new Error(`Não foi possível reservar o empreendimento para a gravação (${descreverErro(e)}). Nada foi alterado.`);
  }
  if (ocupadaPor !== null) {
    throw new Error(`Outra gravação da tabela deste empreendimento está em andamento (${ocupadaPor}). Aguarde alguns minutos e tente de novo. Nada foi alterado.`);
  }

  // Antes de cada lote: estende a reserva, ou aborta se outra pessoa já a assumiu.
  const renovar = async () => {
    const aindaMinha = await transacao<boolean>(atual =>
      atual?.token === token ? { gravar: minha(), resultado: true } : { resultado: false });
    if (!aindaMinha) throw new Error('a reserva da importação expirou e outro operador assumiu');
  };

  try {
    return await trabalho(renovar);
  } finally {
    // Só apaga a própria reserva. Se falhar, ela expira sozinha.
    await transacao<void>(atual => (atual?.token === token ? { gravar: null, resultado: undefined } : { resultado: undefined }))
      .catch(e => console.warn('Aviso ao liberar a reserva da importação:', e));
  }
}
