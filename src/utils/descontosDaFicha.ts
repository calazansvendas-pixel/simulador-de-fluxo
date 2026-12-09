// Estado dos descontos antes de um clique: é para onde a ficha volta se o usuário cancelar a
// escolha de destino da diferença (Parcelamento Morar). As parcelas ainda não foram alteradas.
export interface DescontosDaFicha {
  atoPremiado: boolean;
  construtora: boolean;
  cartaNaManga: number;
  cartaNaMangaAtiva: boolean;
}

export function desfazerDescontos(
  anterior: DescontosDaFicha | undefined, // ausente = o modal não veio de um desconto
  definir: { [K in keyof DescontosDaFicha]: (valor: DescontosDaFicha[K]) => void }
): void {
  if (!anterior) return;
  definir.atoPremiado(anterior.atoPremiado);
  definir.construtora(anterior.construtora);
  definir.cartaNaManga(anterior.cartaNaManga);
  definir.cartaNaMangaAtiva(anterior.cartaNaMangaAtiva);
}
