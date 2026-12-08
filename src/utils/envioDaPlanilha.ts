import { avisoDeBloqueio, identificarColunas, lerLinhasDaTabela } from './colunasDaTabela';

export interface PreviaDaTabela {
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}

export type LeituraDaPlanilha =
  | { previa: PreviaDaTabela; erro?: undefined }
  | { previa?: undefined; erro: string };

const CABECALHOS_DA_PREVIA = [
  'Fase',
  'TORRE',
  'UNIDADE',
  'ÁREA PRIVATIVA M² - APTO',
  'ÁREA QUINTAL M²',
  'TIPOLOGIA',
  'AVALIAÇÃO',
  'PREÇO',
  'ITBI + Registro 1º Imóvel',
  'ITBI + Registro 2º Imóvel'
];

// Transforma as células da aba em prévia, ou no motivo da recusa.
export function interpretarTabela(jsonData: (string | number)[][], fileName: string): LeituraDaPlanilha {
  if (!jsonData || jsonData.length === 0) return { erro: 'A aba da planilha está vazia.' };

  // Colunas identificadas pelo nome do cabeçalho (ver utils/colunasDaTabela.ts).
  const { linhaCabecalho, colunas, reconhecidas } = identificarColunas(jsonData);

  // Exige um mínimo de colunas reconhecidas pelo nome para confiar no cabeçalho detectado
  if (linhaCabecalho === -1 || reconhecidas < 5) {
    return { erro: 'Não foi possível identificar as colunas pelo nome do cabeçalho. Confira se a planilha tem uma linha com os nomes das colunas (TORRE, UNIDADE, PREÇO, ITBI, etc).' };
  }
  if (colunas['TORRE'] === undefined || colunas['UNIDADE'] === undefined || colunas['PREÇO'] === undefined) {
    return { erro: 'Colunas essenciais (TORRE, UNIDADE, PREÇO) não foram encontradas pelo nome do cabeçalho. Verifique os títulos das colunas na planilha.' };
  }

  const { linhas, semPreco, duplicadas } = lerLinhasDaTabela(jsonData, linhaCabecalho, colunas);

  // Preço inválido ou unidade repetida bloqueiam a planilha inteira: nada vai para a prévia nem para o salvamento.
  const aviso = avisoDeBloqueio(semPreco, duplicadas);
  if (aviso) return { erro: aviso };
  if (linhas.length === 0) return { erro: 'Nenhuma unidade foi encontrada na planilha.' };

  return { previa: { headers: CABECALHOS_DA_PREVIA, rows: linhas, fileName } };
}

// Cada envio descarta a prévia anterior ANTES de ler o arquivo novo. `sequencia` faz a leitura
// atrasada de um arquivo anterior (ou cancelado por "Limpar") ser ignorada.
export async function receberPlanilha(opcoes: {
  sequencia: { current: number };
  ler: () => Promise<LeituraDaPlanilha>;
  definirPrevia: (previa: PreviaDaTabela | null) => void;
  definirErro: (erro: string | null) => void;
  avisar: (mensagem: string) => void;
}): Promise<void> {
  const { sequencia, ler, definirPrevia, definirErro, avisar } = opcoes;
  const envio = ++sequencia.current;
  definirPrevia(null);
  definirErro(null);

  let leitura: LeituraDaPlanilha;
  try {
    leitura = await ler();
  } catch (err) {
    console.error(err);
    leitura = { erro: 'Erro ao processar a planilha Excel.' };
  }
  if (envio !== sequencia.current) return;

  if (leitura.previa) {
    definirPrevia(leitura.previa);
    avisar(`Sucesso! ${leitura.previa.rows.length} unidades importadas da aba "Estudo (Status)".`);
  } else {
    definirPrevia(null);
    definirErro(leitura.erro);
    avisar(leitura.erro);
  }
}
