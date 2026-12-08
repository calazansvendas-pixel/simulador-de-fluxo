// Consulta de listas: falha (erro, sem conexão, demora) é diferente de lista vazia. Quem chama
// recebe `error` preenchido e não pode tratar `dados: []` como "não há ninguém".
import { comLimiteDeTempo } from './leituraDePermissoes';

export interface ResultadoDaLista<T> {
  dados: T[];
  error?: string;
}

export async function consultarLista<T>(
  ler: () => Promise<T[]>,
  descreverErro: (e: unknown) => string,
  ms?: number
): Promise<ResultadoDaLista<T>> {
  try {
    return { dados: await comLimiteDeTempo(ler(), ms, 'o banco não respondeu a tempo') };
  } catch (e) {
    return { dados: [], error: descreverErro(e) };
  }
}
