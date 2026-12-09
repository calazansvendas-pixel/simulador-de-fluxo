// Empreendimentos liberados por usuário, "fail-closed": enquanto a lista não for confirmada pelo
// servidor (carregando ou falha), ninguém além do Administrador vê empreendimento algum.
// Fica separado dos services (sem importar o Firebase) para poder ser testado.

export type EstadoDosLiberados =
  | { status: 'carregando' }
  | { status: 'falha' }
  | { status: 'ok'; ids: string[] | null }; // null = confirmado que não há restrição

// `null` devolvido pelas leituras = documento que o servidor confirmou não existir.
export type LeitorDeDocumento = (id: string) => Promise<Record<string, unknown> | null>;

// Sobe a árvore de `superior_id` até a primeira trava manual; sem nenhuma, vale o padrão do cargo
// de quem está no topo. Qualquer falha de leitura é propagada (nunca vira "sem restrição"), e um
// perfil que não existe mais na cadeia (superior excluído) não libera nenhum empreendimento.
export async function resolverEmpreendimentosLiberados(
  usuarioId: string,
  lerPerfil: LeitorDeDocumento,
  lerPadraoDoCargo: LeitorDeDocumento
): Promise<string[] | null> {
  let atualId: string | null = usuarioId;
  for (let profundidade = 0; atualId && profundidade < 20; profundidade++) {
    const dados = await lerPerfil(atualId);
    if (!dados) return [];
    if (dados.empreendimentos_liberados != null) return dados.empreendimentos_liberados as string[];
    if (!dados.superior_id) {
      const padrao = await lerPadraoDoCargo(String(dados.cargo));
      return (padrao?.empreendimentos_liberados as string[] | undefined) ?? null;
    }
    atualId = dados.superior_id as string;
  }
  throw new Error('Hierarquia de superiores inválida (ciclo ou profundidade excessiva).');
}

export function filtrarProdutosLiberados<T extends { id: string }>(
  produtos: T[],
  estado: EstadoDosLiberados,
  ehAdministrador: boolean
): T[] {
  if (ehAdministrador) return produtos;
  if (estado.status !== 'ok') return [];
  if (estado.ids === null) return produtos;
  const liberados = new Set(estado.ids);
  return produtos.filter(p => liberados.has(p.id));
}

// Reabrir uma simulação salva: devolve o motivo do bloqueio, ou null se pode abrir.
export function bloqueioDaReabertura(
  empreendimento: { id: string; name: string },
  estado: EstadoDosLiberados,
  ehAdministrador: boolean
): string | null {
  if (filtrarProdutosLiberados([empreendimento], estado, ehAdministrador).length > 0) return null;
  if (estado.status === 'carregando') return AVISO_LIBERADOS_CARREGANDO;
  if (estado.status === 'falha') return AVISO_LIBERADOS_FALHA;
  return `Sem permissão: o empreendimento ${empreendimento.name} não está liberado para o seu usuário.`;
}

export const AVISO_LIBERADOS_CARREGANDO ='Conferindo os empreendimentos liberados para o seu usuário...';
export const AVISO_LIBERADOS_FALHA =
  'Não foi possível conferir os empreendimentos liberados para o seu usuário. Verifique a internet e tente novamente.';
