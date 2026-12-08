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
 * Remove o "55" do país de número colado: com "+55", ou sem o "+" quando sobra um telefone válido depois
 * dele (12 ou 13 dígitos). Texto que começa com "(" é digitação no campo mascarado: ali o 55 é o DDD.
 */
export function mascararTelefoneBR(valor: unknown): string {
  const texto = String(valor ?? '').replace(/^\s*\+55/, '');
  let digitos = texto.replace(/\D/g, '');
  const colado = !texto.trimStart().startsWith('(');
  if (colado && (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55') && telefoneBRValido(digitos.slice(2))) {
    digitos = digitos.slice(2);
  }
  const d = digitos.slice(0, 11);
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
