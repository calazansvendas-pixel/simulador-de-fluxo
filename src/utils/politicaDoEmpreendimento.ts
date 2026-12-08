// Só simula quem tem política comercial salva no Firestore. `politicaSalva`:
//   true      = salva (confirmada pelo banco);
//   false     = o banco confirmou que não há (ou que só existe um rascunho não salvo);
//   undefined = ainda não confirmada (carregando ou falha de leitura).

import { CommercialCondition } from '../types';
import { confirmarNoBanco, TEMPO_LIMITE_GRAVACAO_MS } from './gravacaoEmLote';

export type SituacaoDaPolitica = 'ok' | 'carregando' | 'sem-politica' | 'nao-confirmada';

// Lê a política do documento do empreendimento. Sem conditions no banco, devolve lista vazia:
// nunca herda condições de outro empreendimento nem de cópia local antiga.
export function lerPoliticaDoBanco(dbEmp: { conditions?: unknown; politica_pendente?: unknown }): {
  conditions: CommercialCondition[];
  politicaSalva: boolean;
} {
  const conditions = Array.isArray(dbEmp.conditions) ? (dbEmp.conditions as CommercialCondition[]) : [];
  return { conditions, politicaSalva: conditions.length > 0 && dbEmp.politica_pendente !== true };
}

// Empreendimento restaurado do navegador: a marca de "política salva" só vale depois de o banco
// confirmar de novo nesta sessão, então a antiga é descartada.
export function semMarcaDePoliticaSalva<T extends { politicaSalva?: boolean }>(produto: T): T {
  const copia = { ...produto };
  delete copia.politicaSalva;
  return copia;
}

// "Salvar Alterações": um único aviso, e o de sucesso só depois de o banco confirmar a gravação.
export async function salvarPoliticaComAviso(
  gravacao: Promise<{ success: boolean; error?: string }>,
  avisar: (mensagem: string) => void,
  ms: number = TEMPO_LIMITE_GRAVACAO_MS
): Promise<boolean> {
  let erro: string | undefined;
  try {
    const resultado = await confirmarNoBanco(gravacao, ms);
    if (resultado.success) {
      avisar('✓ Alterações salvas com sucesso!');
      return true;
    }
    erro = resultado.error;
  } catch (e) {
    erro = e instanceof Error ? e.message : undefined;
  }
  avisar(`Falha ao salvar a política: ${erro || 'o banco não aceitou a gravação'}. Confira a internet e salve novamente.`);
  return false;
}

export function situacaoDaPolitica(politicaSalva: boolean | undefined, cargaConcluida: boolean): SituacaoDaPolitica {
  if (politicaSalva === true) return 'ok';
  if (!cargaConcluida) return 'carregando';
  return politicaSalva === false ? 'sem-politica' : 'nao-confirmada';
}

// O que uma gravação vinda da tela de Políticas faz no banco. `salvarExplicito` = botão "Salvar
// Alterações"; as demais são as gravações automáticas da tela, que nunca liberam o simulador.
export function gravacaoDaPolitica(
  politicaSalva: boolean | undefined,
  salvarExplicito: boolean
): { gravar: boolean; politica_pendente?: boolean } {
  if (salvarExplicito) return { gravar: true, politica_pendente: false };
  if (politicaSalva === true) return { gravar: true };
  if (politicaSalva === false) return { gravar: true, politica_pendente: true };
  return { gravar: false }; // sem confirmação do banco: não arrisca sobrescrever a política real
}

export const AVISOS_DA_POLITICA: Record<Exclude<SituacaoDaPolitica, 'ok'>, { titulo: string; texto: string }> = {
  carregando: {
    titulo: 'Conferindo a política comercial',
    texto: 'Aguarde a política deste empreendimento ser carregada.'
  },
  'sem-politica': {
    titulo: 'Empreendimento sem política comercial salva',
    texto: 'A simulação fica bloqueada até a política ser configurada e salva em Políticas & Empreendimentos.'
  },
  'nao-confirmada': {
    titulo: 'Política comercial não confirmada',
    texto: 'Não foi possível ler a política deste empreendimento no banco. Verifique a internet e recarregue a página.'
  }
};
