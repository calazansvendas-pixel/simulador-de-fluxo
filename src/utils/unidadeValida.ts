// Salvar, PDF e salvamento automático só valem com uma unidade real da tabela vigente.
// Devolve o motivo do bloqueio, ou null quando pode.
export function motivoSemUnidadeValida(o: {
  tabelaVencida: boolean;
  tabelaFutura: boolean;
  carregando: boolean;
  unidadeEncontrada: boolean;
  preco: number;
}): string | null {
  if (o.tabelaVencida) return 'Tabela de vendas vencida: importe uma tabela vigente.';
  if (o.tabelaFutura) return 'A tabela de vendas ainda não está vigente.';
  if (o.carregando) return 'Aguarde as unidades serem carregadas.';
  if (!o.unidadeEncontrada) return 'Selecione a torre e a unidade.';
  if (!(o.preco > 0)) return 'A unidade selecionada está sem preço na tabela.';
  return null;
}
