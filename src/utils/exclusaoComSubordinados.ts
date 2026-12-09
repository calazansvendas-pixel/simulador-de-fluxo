// Excluir um superior sem deixar órfãos: os subordinados diretos são reatribuídos ANTES da
// exclusão. Se alguma reatribuição falhar, ninguém é excluído. Sem importar o Firebase.

export interface SubordinadoDireto {
  id: string;
  nome: string;
}

export async function excluirSemDeixarOrfaos(
  passos: {
    listarDiretos: () => Promise<SubordinadoDireto[]>;
    reatribuir: (subordinadoId: string, novoSuperiorId: string | null) => Promise<void>;
    excluir: () => Promise<void>;
  },
  // undefined = quem chamou não escolheu; null = escolheu deixar sem superior.
  novoSuperiorId?: string | null
): Promise<void> {
  const diretos = await passos.listarDiretos();
  if (diretos.length > 0 && novoSuperiorId === undefined) {
    const nomes = diretos.slice(0, 5).map(d => d.nome).join(', ') + (diretos.length > 5 ? '...' : '');
    throw new Error(`Reatribua antes de excluir: ${diretos.length} subordinado(s) direto(s) (${nomes}).`);
  }
  for (const direto of diretos) await passos.reatribuir(direto.id, novoSuperiorId ?? null);
  await passos.excluir();
}
