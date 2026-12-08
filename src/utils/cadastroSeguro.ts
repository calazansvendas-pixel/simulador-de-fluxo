// Cadastro em duas etapas (conta no Auth + perfil no banco) sem deixar o e-mail travado:
//  - se o perfil não grava, a conta recém-criada é removida;
//  - se nem a remoção funciona (ou sobrou de antes), refazer o cadastro com o mesmo e-mail e senha
//    entra na conta e grava só o perfil que faltava.
// As operações vêm de fora, para poder testar sem o Firebase.

export interface PassosDoCadastro {
  criarConta: () => Promise<string>; // devolve o uid
  entrarNaConta: () => Promise<string>;
  perfilExiste: (uid: string) => Promise<boolean>; // tem de vir do servidor
  gravarPerfil: (uid: string) => Promise<unknown>;
  removerConta: () => Promise<unknown>;
  sair: () => Promise<unknown>;
  descreverErro: (e: unknown) => string;
}

const emailJaEmUso = (e: unknown): boolean => (e as { code?: string } | undefined)?.code === 'auth/email-already-in-use';

export async function cadastrarSemPerfilOrfao(passos: PassosDoCadastro): Promise<void> {
  let uid: string;
  let contaNova = true;
  try {
    uid = await passos.criarConta();
  } catch (erroDeCriacao) {
    if (!emailJaEmUso(erroDeCriacao)) throw erroDeCriacao;
    // Só recupera quem sabe a senha e realmente está sem perfil.
    try {
      uid = await passos.entrarNaConta();
    } catch {
      throw erroDeCriacao;
    }
    let existe: boolean;
    try {
      existe = await passos.perfilExiste(uid);
    } catch (e) {
      await passos.sair().catch(() => null);
      throw e;
    }
    if (existe) {
      await passos.sair().catch(() => null);
      throw erroDeCriacao;
    }
    contaNova = false;
  }

  try {
    await passos.gravarPerfil(uid);
  } catch (erroDoPerfil) {
    const motivo = passos.descreverErro(erroDoPerfil);
    let removida = false;
    if (contaNova) {
      removida = await passos.removerConta().then(() => true, () => false);
    }
    if (!removida) await passos.sair().catch(() => null);
    throw new Error(removida
      ? `Não foi possível gravar o cadastro (${motivo}). Nenhuma conta foi criada: tente novamente.`
      : `Não foi possível gravar o cadastro (${motivo}). Tente de novo com o mesmo e-mail e senha para concluir.`);
  }
}
