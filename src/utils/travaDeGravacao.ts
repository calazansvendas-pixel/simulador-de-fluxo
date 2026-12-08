// Trava de gravação: a mensagem diferente de null significa "há um envio em curso".
// Fica fora do componente porque sair da tela e voltar recriaria um useRef e liberaria o botão.
export function criarTravaDeGravacao() {
  let mensagem: string | null = null;
  const ouvintes = new Set<() => void>();
  const definir = (nova: string | null) => {
    mensagem = nova;
    ouvintes.forEach(avisar => avisar());
  };

  return {
    mensagem: () => mensagem,
    assinar(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      return () => { ouvintes.delete(ouvinte); };
    },
    atualizar(nova: string) {
      if (mensagem !== null) definir(nova);
    },
    // Executa a gravação se não houver outra em curso. A trava só é solta quando a gravação
    // termina de verdade (sucesso ou erro) — nunca por tempo: `aoDemorar` apenas avisa.
    // Devolve null quando a chamada é recusada.
    executar<T>(
      inicial: string,
      gravacao: () => Promise<T>,
      demora?: { ms: number; aoDemorar: () => void }
    ): Promise<T> | null {
      if (mensagem !== null) return null;
      definir(inicial); // síncrono: um segundo clique no mesmo instante já encontra a trava
      return (async () => {
        const aviso = demora ? setTimeout(demora.aoDemorar, demora.ms) : undefined;
        try {
          return await gravacao();
        } finally {
          clearTimeout(aviso);
          definir(null);
        }
      })();
    }
  };
}

export const travaDaImportacao = criarTravaDeGravacao();
