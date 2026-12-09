// Ordem de gravação da substituição de uma tabela de vendas, sem depender do Firestore
// (o serviço injeta as leituras e os lotes).

export type Documento = Record<string, unknown>;

export interface Operacao {
  colecao: 'unidades' | 'empreendimentos';
  id: string;
  dados?: Documento; // ausente = excluir
  mesclar?: boolean;
}

// Máximo de operações de um WriteBatch: até aqui a troca inteira é atômica (tudo ou nada).
export const MAXIMO_POR_LOTE = 500;

const emLotes = <T,>(itens: T[], tamanho: number): T[][] => {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
};

export async function substituirTabela(opcoes: {
  // Unidades gravadas hoje. Precisa vir do servidor: uma leitura parcial deixaria unidades antigas.
  lerAtuais: () => Promise<{ id: string; dados: Documento }[]>;
  // Ausente quando não há tabela anterior a guardar. Se falhar, nada é gravado.
  arquivar?: () => Promise<void>;
  novas: { id: string; dados: Documento }[];
  empreendimento: { id: string; dados: Documento };
  gravarLote: (operacoes: Operacao[]) => Promise<void>;
  maximoPorLote?: number;
}): Promise<{ removidas: number }> {
  const { lerAtuais, arquivar, novas, empreendimento, gravarLote, maximoPorLote = MAXIMO_POR_LOTE } = opcoes;
  const motivo = (e: unknown) => (e as Error)?.message || 'erro desconhecido';

  let atuais: { id: string; dados: Documento }[];
  try {
    atuais = await lerAtuais();
  } catch (e) {
    throw new Error(`Não foi possível ler a tabela atual no banco (${motivo(e)}). Nada foi alterado.`);
  }

  if (arquivar) {
    try {
      await arquivar();
    } catch (e) {
      throw new Error(`Não foi possível arquivar a tabela anterior (${motivo(e)}). Nada foi alterado.`);
    }
  }

  // Depois do arquivamento já existe uma gravação no banco: não dá para dizer "nada foi alterado".
  const copia = arquivar ? ' Uma cópia da tabela anterior ficou em Tabelas Arquivadas.' : '';
  const semTroca = arquivar ? `A tabela em vigor não mudou.${copia}` : 'Nada foi alterado.';

  const idsNovos = new Set(novas.map(u => u.id));
  const obsoletas = atuais.filter(u => !idsNovos.has(u.id));
  const operacoes: Operacao[] = [
    ...novas.map(u => ({ colecao: 'unidades' as const, id: u.id, dados: u.dados })),
    ...obsoletas.map(u => ({ colecao: 'unidades' as const, id: u.id })),
    // Por último: a vigência só muda quando todas as unidades mudaram.
    { colecao: 'empreendimentos' as const, id: empreendimento.id, dados: empreendimento.dados, mesclar: true }
  ];

  const aplicadas: Operacao[] = [];
  try {
    for (const lote of emLotes(operacoes, maximoPorLote)) {
      await gravarLote(lote);
      aplicadas.push(...lote);
    }
  } catch (e) {
    if (aplicadas.length === 0) throw new Error(`Falha ao gravar (${motivo(e)}). ${semTroca}`);

    // Tabela grande (vários lotes): devolve as unidades já trocadas ao estado anterior.
    const anteriores = new Map(atuais.map(u => [u.id, u.dados]));
    const desfazer: Operacao[] = aplicadas.map(op => ({ colecao: op.colecao, id: op.id, dados: anteriores.get(op.id) }));
    try {
      for (const lote of emLotes(desfazer, maximoPorLote)) await gravarLote(lote);
    } catch (erroAoDesfazer) {
      console.error('Falha ao restaurar a tabela anterior:', erroAoDesfazer);
      throw new Error(`Falha no meio da gravação (${motivo(e)}) e não foi possível restaurar a anterior. ATENÇÃO: o banco pode estar com preços antigos e novos misturados; envie a planilha novamente.`);
    }
    throw new Error(`Falha no meio da gravação (${motivo(e)}). A tabela anterior foi restaurada.${copia}`);
  }

  return { removidas: obsoletas.length };
}
