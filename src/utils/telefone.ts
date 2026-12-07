/**
 * Formata um telefone brasileiro no padrão "DD XXXXX-XXXX" (celular, 11 dígitos) ou "DD XXXX-XXXX" (fixo, 10 dígitos).
 * Limpa qualquer caractere não numérico e remove o código do país (55) quando vier na frente.
 * Vazio/indefinido/inválido nunca quebra o layout: devolve '' (ou os dígitos soltos, quando não fecha 10/11).
 */
export function formatarTelefoneBR(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  let d = String(valor).replace(/\D/g, '');
  if (!d) return '';
  d = d.replace(/^0+/, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11) return `${d.slice(0, 2)} ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

/**
 * Máscara de digitação do telefone brasileiro: "(XX) XXXX-XXXX" (fixo, 10 dígitos) ou "(XX) XXXXX-XXXX"
 * (celular, 11 dígitos). Aceita texto parcial enquanto o usuário digita e ignora o que passar de 11 dígitos.
 * Só remove o "55" do país quando o texto começa com "+55" (número colado); nos demais casos, passe antes
 * por formatarTelefoneBR.
 */
export function mascararTelefoneBR(valor: unknown): string {
  const d = String(valor ?? '').replace(/^\s*\+55/, '').replace(/\D/g, '').slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Telefone brasileiro completo: DDD sem zero + 8 dígitos (fixo) ou 9 dígitos começando em 9 (celular). */
export function telefoneBRValido(valor: unknown): boolean {
  const d = String(valor ?? '').replace(/\D/g, '');
  return /^[1-9]{2}(?:9\d{8}|[2-9]\d{7})$/.test(d);
}
