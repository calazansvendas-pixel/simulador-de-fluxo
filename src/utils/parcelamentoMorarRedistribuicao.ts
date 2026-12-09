// Redistribuição do fluxo do "Parcelamento Morar" — função PURA (sem React, sem estado oculto).
//
// Regras:
// - Quem participa da redistribuição é decidido SÓ pelo cadeado (`travado`). Cadeado aberto = pode ceder/receber.
// - Pisos: Ato >= sinal mínimo da política; demais parcelas >= 0.
// - Tetos: % da Política sobre a base LÍQUIDA (imóvel − Desconto do Ato Premiado), a mesma do gráfico de
//   Percentuais de Comprometimento. Como o desconto depende do Ato, os tetos são recalculados com o Ato final.
// - Identidade do fluxo: Ato + Σ demais = totalPara(Ato)   (o desconto do Ato Premiado entra só aqui).
// - Semestrais com cadeado aberto ficam sempre com o mesmo valor.
// - Centavos de arredondamento (parcela mensal × meses) fecham no Ato (se ele absorve) ou na Parcela Chaves.
// - Ato com cadeado fechado não muda sozinho, nem por centavos (só se não houver Chaves nem Semestral). O Ato que
//   está sendo editado absorve os centavos que não dividem pelas mensais. Diferença real que as parcelas abertas
//   não fecham vira pergunta (ver exigirAlocacaoTotal); centavos nunca.

export interface PmBloco {
  chave: string;        // 'ato' | 'mensal' | 'sem-<idx>' | 'chaves' | 'pos'
  valor: number;        // valor TOTAL atual do bloco
  teto: number;         // teto da política (Infinity para o Ato)
  piso: number;         // sinal mínimo para o Ato; 0 para as demais
  travado: boolean;     // cadeado fechado
  meses?: number;       // séries mensais (Mensal de Obra / Pós-Obra): quantidade de parcelas
}

export interface PmContexto {
  blocos: PmBloco[];                    // apenas blocos ativos, incluindo 'ato'
  totalPara: (ato: number) => number;   // quanto Ato + demais precisam somar com esse Ato
  tetoPara?: (chave: string, ato: number) => number; // teto do bloco para um dado Ato (base líquida)
}

export type PmResultado =
  | { tipo: 'aplicar'; valores: Record<string, number>; aviso?: string }
  // `base`: plano já quase fechado de onde a escolha deve partir (só o resto ainda precisa de destino).
  | { tipo: 'modal'; modo: 'jogar' | 'descontar'; diferenca: number; valores: Record<string, number>; aviso?: string; base?: Record<string, number> }
  | { tipo: 'bloqueado'; aviso?: string };

export type PmDestino = 'ato' | 'mensal' | 'semestrais' | 'chaves' | 'pos';

const r2 = (n: number) => Math.round(n * 100) / 100;
const MSG_NO_TETO = 'Esta parcela já atingiu o valor máximo permitido pela política de crédito.';
const ehSemestral = (k: string) => k.startsWith('sem-');

/**
 * Valor que o motor realmente produz: séries mensais guardam a parcela com 2 casas. A parcela é TRUNCADA
 * (nunca arredondada para cima): um bloco cheio até o teto da política (ex.: 5% = R$ 14.590,1745 em 12x)
 * fica em 12 × R$ 1.215,84 = R$ 14.590,08 — dentro do teto —, e não em 12 × R$ 1.215,85 = R$ 14.590,20,
 * que passaria do limite e pintaria o bloco de vermelho. Os centavos que sobram vão para o fechamento
 * (Ato absorvedor, ou o destino escolhido no modal).
 */
function realizado(b: PmBloco | undefined, v: number): number {
  if (b?.meses && b.meses > 0) return r2((Math.floor((v / b.meses) * 100 + 1e-6) / 100) * b.meses);
  return r2(v);
}

/** Unidades de redistribuição: cada parcela aberta, com as Semestrais abertas agrupadas numa só (ficam iguais). */
interface Unidade { chaves: string[]; valor: number; teto: number; piso: number }
function montarUnidades(blocos: PmBloco[], valores: Record<string, number>): Unidade[] {
  const unidades: Unidade[] = [];
  const sems = blocos.filter(b => ehSemestral(b.chave));
  blocos.filter(b => !ehSemestral(b.chave)).forEach(b => unidades.push({ chaves: [b.chave], valor: valores[b.chave], teto: b.teto, piso: b.piso }));
  if (sems.length > 0) {
    unidades.push({
      chaves: sems.map(b => b.chave),
      valor: sems.reduce((t, b) => t + valores[b.chave], 0),
      teto: sems.reduce((t, b) => t + b.teto, 0),
      piso: 0
    });
  }
  return unidades;
}

/** Grava o valor de cada unidade de volta em `valores` (Semestrais divididas em partes iguais, centavo para baixo). */
function gravarUnidades(unidades: Unidade[], valores: Record<string, number>) {
  unidades.forEach(u => {
    if (u.chaves.length === 1) { valores[u.chaves[0]] = r2(u.valor); return; }
    const cada = Math.floor((u.valor / u.chaves.length) * 100 + 1e-6) / 100;
    u.chaves.forEach(k => { valores[k] = cada; });
  });
}

/** Enche as unidades proporcionalmente à MARGEM até o teto (water-filling). Devolve o que não coube. */
function encherPorMargem(unidades: Unidade[], extra: number): number {
  let sobra = extra;
  for (let i = 0; i < 20 && sobra > 0.004; i++) {
    const comMargem = unidades.filter(u => u.teto - u.valor > 0.005);
    if (comMargem.length === 0) break;
    const somaMargem = comMargem.reduce((t, u) => t + (u.teto - u.valor), 0);
    let usado = 0;
    comMargem.forEach(u => {
      const margem = u.teto - u.valor;
      const add = Math.min(margem, sobra * (margem / somaMargem));
      u.valor += add;
      usado += add;
    });
    sobra -= usado;
  }
  return Math.max(0, r2(sobra));
}

/** Retira das unidades proporcionalmente ao que cada uma tem acima do piso. Devolve o que faltou. */
function reduzirAtePiso(unidades: Unidade[], corte: number): number {
  let falta = corte;
  for (let i = 0; i < 20 && falta > 0.004; i++) {
    const comSaldo = unidades.filter(u => u.valor - u.piso > 0.005);
    if (comSaldo.length === 0) break;
    const somaSaldo = comSaldo.reduce((t, u) => t + (u.valor - u.piso), 0);
    let usado = 0;
    comSaldo.forEach(u => {
      const saldo = u.valor - u.piso;
      const cut = Math.min(saldo, falta * (saldo / somaSaldo));
      u.valor -= cut;
      usado += cut;
    });
    falta -= usado;
  }
  return Math.max(0, r2(falta));
}

/** Teto absoluto do Ato: todas as demais parcelas em R$ 0 (ponto fixo com o desconto do Ato Premiado). */
function tetoAbsolutoAto(ctx: PmContexto): number {
  let t = ctx.totalPara(0);
  let menor = Infinity;
  for (let i = 0; i < 12; i++) { t = Math.max(0, ctx.totalPara(t)); menor = Math.min(menor, t); }
  return r2(menor);
}

const gapDe = (ctx: PmContexto, v: Record<string, number>) =>
  r2(ctx.totalPara(v.ato) - v.ato - ctx.blocos.filter(b => b.chave !== 'ato').reduce((t, b) => t + v[b.chave], 0));

/**
 * Como o Ato exibido é guardado. Cadeado aberto: exibido + 1ª/2ª Mensal (o motor as abate). Cadeado fechado:
 * o próprio valor exibido, para que a 1ª/2ª Mensal não o alterem. Abaixo do piso o motor não considera o valor.
 */
export function atoParaGravar(exibido: number, antecipadas: number, travado: boolean, piso: number): number {
  const d = r2(Math.max(0, exibido));
  return !travado && d >= piso ? r2(d + antecipadas) : d;
}

/** Simulação salva antes desta regra guardava o Ato travado já somado à 1ª/2ª Mensal: volta ao valor que era exibido. */
export function atoDaSimulacaoSalva(valor: number | null, antecipadas: number, travado: boolean, jaSemAbatimento: boolean): number | null {
  if (valor === null || !travado || jaSemAbatimento) return valor;
  return r2(Math.max(0, valor - antecipadas));
}

/** Quanto falta (> 0) ou sobra (< 0) para o plano `valores` fechar. */
export const diferencaNaoAlocada = (ctx: PmContexto, valores: Record<string, number>) => gapDe(ctx, valores);

/**
 * Nenhum plano é aplicado com diferença sobrando: o que as parcelas destravadas não fecharam vira a janela de
 * escolha de destino. Resto de arredondamento (menos de R$ 1,00) NUNCA abre a janela: é absorvido em silêncio
 * (ver fecharCentavos). `origem` é o campo que o usuário editou ('fluxo' = nenhum).
 */
export function exigirAlocacaoTotal<T extends PmResultado | null>(ctx: PmContexto, res: T, origem = 'fluxo'): T | PmResultado {
  if (!res || res.tipo !== 'aplicar') return res;
  const g = gapDe(ctx, res.valores);
  if (Math.abs(g) < 0.005) return res;
  const aviso = res.aviso?.startsWith('Diferença não alocada') ? undefined : res.aviso;
  if (Math.abs(g) < 1) return { tipo: 'aplicar', valores: fecharCentavos(ctx, { ...res.valores }, origem), aviso };
  return { tipo: 'modal', modo: g > 0 ? 'jogar' : 'descontar', diferenca: Math.abs(g), valores: res.valores, base: res.valores, aviso };
}

/** Destinos oferecidos na janela. O campo editado não aparece; para descontar, só um travado com saldo acima do piso. */
export function destinosDisponiveis(ctx: PmContexto, origem: string, modo: 'jogar' | 'descontar'): PmDestino[] {
  const pode = (b: PmBloco) => b.chave !== origem && (modo !== 'descontar' || (b.valor > b.piso + 0.005 && b.travado));
  return (['ato', 'mensal', 'semestrais', 'chaves', 'pos'] as PmDestino[])
    .filter(d => ctx.blocos.some(b => (d === 'semestrais' ? ehSemestral(b.chave) : b.chave === d) && pode(b)));
}

/**
 * Eleva todas as parcelas destravadas (menos o Ato e o campo editado) até o teto da Política de Crédito, sem
 * passar do que falta distribuir. Os tetos são os do Ato `atoRef` (o Desconto do Ato Premiado depende dele).
 */
function elevarAoTeto(ctx: PmContexto, v: Record<string, number>, origem: string, atoRef: number): void {
  const falta = gapDe(ctx, v);
  if (falta <= 0.004) return;
  const abertos = ctx.blocos
    .filter(b => b.chave !== 'ato' && b.chave !== origem && !b.travado)
    .map(b => (ctx.tetoPara ? { ...b, teto: ctx.tetoPara(b.chave, atoRef) } : b));
  const unidades = montarUnidades(abertos, v);
  encherPorMargem(unidades, falta);
  gravarUnidades(unidades, v);
  abertos.forEach(b => { v[b.chave] = realizado(b, v[b.chave]); });
}

/** O que ainda falta depois de elevar as destravadas ao teto: é o saldo que a janela pergunta onde colocar. */
function saldoAposTeto(ctx: PmContexto, valores: Record<string, number>, origem: string): number {
  const v = { ...valores };
  elevarAoTeto(ctx, v, origem, v.ato);
  return gapDe(ctx, v);
}

function avisoDeSobra(ctx: PmContexto, v: Record<string, number>): string | undefined {
  const g = gapDe(ctx, v);
  if (Math.abs(g) < 0.005) return undefined;
  const valor = Math.abs(g).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Diferença não alocada de R$ ${valor}: as parcelas destravadas não fecham esse valor e o Ato não foi alterado.`;
}

/**
 * Fechamento com o Ato FIXO: ele não recebe nem cede nada. A diferença vai para uma parcela única aberta
 * (Chaves, depois Semestral) e para as séries abertas em centavos inteiros por parcela, sem passar do teto.
 * O que não couber fica sem alocar.
 */
function fecharSemMexerNoAto(ctx: PmContexto, v: Record<string, number>, livre: (k: string) => boolean): Record<string, number> {
  const abertos = ctx.blocos.filter(b => b.chave !== 'ato' && livre(b.chave));
  const folga = (b: PmBloco) => (Number.isFinite(b.teto) ? Math.max(0, r2(b.teto) - v[b.chave]) : Infinity);
  const unicas = abertos.filter(b => !b.meses).reverse().sort((a, b) => Number(b.chave === 'chaves') - Number(a.chave === 'chaves'));
  const nasUnicas = () => unicas.forEach(b => {
    const g = gapDe(ctx, v);
    if (Math.abs(g) < 0.005) return;
    v[b.chave] = r2(v[b.chave] + (g > 0 ? Math.min(g, folga(b)) : Math.max(g, -v[b.chave])));
  });
  nasUnicas();
  const series = abertos.filter(b => (b.meses ?? 0) > 0);
  series.forEach(b => {
    const g = gapDe(ctx, v);
    if (Math.abs(g) < 0.005) return;
    const n = b.meses!;
    const centavos = g > 0
      ? Math.floor((Math.min(g, folga(b)) * 100) / n + 1e-6)
      : -Math.ceil((-g * 100) / n - 1e-6);
    v[b.chave] = r2(Math.max(0, r2(v[b.chave] / n) + centavos / 100) * n);
  });
  nasUnicas();
  // Únicas no teto e sobra menor que 1 centavo por parcela: a série sobe 1 centavo e uma única devolve o excesso.
  series.forEach(b => {
    const g = gapDe(ctx, v);
    const passo = b.meses! / 100;
    if (g < 0.005 || folga(b) < passo - 0.001 || !unicas.some(u => v[u.chave] >= passo - g)) return;
    v[b.chave] = r2((r2(v[b.chave] / b.meses!) + 0.01) * b.meses!);
    nasUnicas();
  });
  return v;
}

/**
 * Fecha os centavos no Ato (ponto fixo, por causa do Desconto do Ato Premiado). Se o Ato bater no piso, ou o
 * arredondamento do desconto não deixar fechar, uma série aberta muda 1 centavo por parcela e o Ato recebe o resto.
 */
function fecharNoAto(ctx: PmContexto, v: Record<string, number>): void {
  const ato = ctx.blocos.find(b => b.chave === 'ato');
  if (!ato) return;
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    for (let i = 0; i < 12; i++) {
      const g = gapDe(ctx, v);
      if (Math.abs(g) < 0.005) return;
      const novo = r2(v.ato + g);
      if (novo < ato.piso - 0.005) break;
      v.ato = novo;
    }
    const g = gapDe(ctx, v);
    const serie = ctx.blocos.find(b => !!b.meses && !b.travado && v[b.chave] >= b.meses / 100);
    // Na última volta não mexe na série: o laço sempre termina com o Ato ajustado.
    if (Math.abs(g) < 0.005 || !serie || tentativa === 5) return;
    v[serie.chave] = r2((r2(v[serie.chave] / serie.meses!) + (g < 0 ? -0.01 : 0.01)) * serie.meses!);
  }
}

/**
 * Resto de arredondamento (menos de R$ 1,00) NUNCA vira pergunta ao usuário. Vai, nesta ordem, para:
 *  1. a própria Chaves/Semestral editada, ou uma Chaves/Semestral destravada (preferindo não passar do teto:
 *     se todas estão no limite, uma série aberta paga 1 centavo a mais por parcela e a única devolve o excesso);
 *  2. o próprio Ato, se é ele que está sendo editado, ou se está com o cadeado aberto;
 *  3. com o Ato travado e sem nenhuma única aberta: uma Chaves/Semestral travada (o Ato travado não muda);
 *  4. só se não existir Chaves nem Semestral no fluxo: o Ato.
 */
function fecharCentavos(ctx: PmContexto, v: Record<string, number>, origem: string): Record<string, number> {
  const g = gapDe(ctx, v);
  if (Math.abs(g) < 0.005 || Math.abs(g) >= 1) return v;
  const unica = (b: PmBloco) => b.chave !== 'ato' && !b.meses;
  const chavesPrimeiro = (a: PmBloco, b: PmBloco) => Number(b.chave === 'chaves') - Number(a.chave === 'chaves');
  const alvos = [
    ...ctx.blocos.filter(b => unica(b) && b.chave === origem),
    ...ctx.blocos.filter(b => unica(b) && b.chave !== origem && !b.travado && v[b.chave] > 0).sort(chavesPrimeiro)
  ].filter(b => v[b.chave] + g >= 0);
  if (alvos.length === 0) {
    const ato = ctx.blocos.find(b => b.chave === 'ato');
    const unicas = ctx.blocos.filter(unica).sort(chavesPrimeiro);
    if (origem === 'ato' || !ato?.travado || unicas.length === 0) { fecharNoAto(ctx, v); return v; }
    const comSaldo = (falta: number) => unicas.find(b => v[b.chave] > 0 && v[b.chave] + falta >= 0);
    if (g < 0 && !comSaldo(g)) {
      // Nenhuma única tem de onde tirar: uma série paga centavos a menos por parcela e a única recebe o resto.
      const serie = ctx.blocos.filter(b => !!b.meses && v[b.chave] > 0).sort((a, b) => Number(a.travado) - Number(b.travado))[0];
      if (serie) {
        const centavos = Math.ceil((-g * 100) / serie.meses! - 1e-6);
        v[serie.chave] = r2(Math.max(0, r2(v[serie.chave] / serie.meses!) - centavos / 100) * serie.meses!);
      }
    }
    const falta = gapDe(ctx, v);
    const alvo = comSaldo(falta) ?? unicas.find(b => v[b.chave] + falta >= 0);
    if (alvo) v[alvo.chave] = r2(v[alvo.chave] + falta);
    return v;
  }
  const noLimite = alvos.find(b => g < 0 || !Number.isFinite(b.teto) || r2(v[b.chave] + g) <= r2(b.teto) + 0.005);
  if (noLimite) { v[noLimite.chave] = r2(v[noLimite.chave] + g); return v; }
  const alvo = alvos[0].chave;
  const serie = ctx.blocos.find(b => !!b.meses && !b.travado && b.chave !== origem && r2(b.teto) - v[b.chave] >= b.meses / 100 - 0.001);
  if (serie && v[alvo] >= serie.meses! / 100 - g) {
    v[serie.chave] = r2((r2(v[serie.chave] / serie.meses!) + 0.01) * serie.meses!);
  }
  v[alvo] = r2(v[alvo] + gapDe(ctx, v));
  return v;
}

/** Antes de tirar de um campo travado, zera o que ainda está destravado (menos o campo editado). */
function drenarAbertas(ctx: PmContexto, v: Record<string, number>, origem: string): void {
  const excesso = -gapDe(ctx, v);
  if (excesso < 1) return;
  const abertos = ctx.blocos.filter(b => b.chave !== origem && !b.travado);
  const unidades = montarUnidades(abertos, v);
  reduzirAtePiso(unidades, excesso);
  gravarUnidades(unidades, v);
  abertos.filter(b => b.chave !== 'ato').forEach(b => { v[b.chave] = realizado(b, v[b.chave]); });
}

/**
 * Fecha o plano no centavo (Distribuído exato sempre que o Ato pode absorver):
 *  1. Semestrais abertas iguais; séries (Mensal/Pós-Obra) no valor realizado (parcela com 2 casas × meses).
 *  2. Sem o Ato como absorvedor, ele não muda (ver fecharSemMexerNoAto). Como absorvedor, o resíduo vai
 *     para ele — sem nunca furar o piso (sinal mínimo).
 *  3. Senão (ou se o Ato bateu no piso), para a Parcela Chaves aberta.
 *  4. Se as demais precisam diminuir e não há Chaves, tira 1 centavo por parcela de um grupo aberto
 *     (Semestrais, Mensal ou Pós-Obra) e o Ato recebe a diferença positiva que sobrar.
 *  O laço também resolve o caso em que o desconto do Ato Premiado (10% do Ato, arredondado) não deixa
 *  nenhum valor de Ato fechar exatamente — um centavo num grupo destrava a conta.
 */
function fecharNoCentavo(ctx: PmContexto, valores: Record<string, number>, protegidos: string[], atoAbsorve: boolean): Record<string, number> {
  const v = { ...valores };
  const bloco = (k: string) => ctx.blocos.find(b => b.chave === k);
  const pisoAto = bloco('ato')?.piso ?? 0;
  const livre = (k: string) => { const b = bloco(k); return !!b && !b.travado && !protegidos.includes(k); };

  const semsAbertas = ctx.blocos.filter(b => ehSemestral(b.chave) && livre(b.chave));
  if (semsAbertas.length > 1) {
    const soma = semsAbertas.reduce((t, b) => t + v[b.chave], 0);
    const cada = Math.floor((soma / semsAbertas.length) * 100) / 100;
    semsAbertas.forEach(b => { v[b.chave] = cada; });
  }
  ctx.blocos.filter(b => b.chave !== 'ato').forEach(b => { v[b.chave] = realizado(b, v[b.chave]); });
  if (!atoAbsorve) return fecharSemMexerNoAto(ctx, v, livre);

  const somaOutros = () => ctx.blocos.filter(b => b.chave !== 'ato').reduce((t, b) => t + v[b.chave], 0);
  const gapCom = (ato: number) => r2(ctx.totalPara(ato) - ato - somaOutros());
  // Ato absorve o gap (ponto fixo por causa do desconto do Ato Premiado); devolve true se fechou exato.
  const ajustarAto = () => {
    for (let i = 0; i < 12; i++) {
      const g = gapCom(v.ato);
      if (Math.abs(g) < 0.005) return true;
      v.ato = r2(Math.max(0, v.ato + g));
    }
    return Math.abs(gapCom(v.ato)) < 0.005;
  };
  // Grupos que podem ceder centavos mantendo a regra (Semestrais iguais; séries por parcela).
  const grupos: { chaves: string[]; meses: number }[] = [];
  if (semsAbertas.length > 0) grupos.push({ chaves: semsAbertas.map(b => b.chave), meses: 1 });
  (['mensal', 'pos'] as const).forEach(k => { const b = bloco(k); if (b && livre(k) && (b.meses ?? 0) > 0) grupos.push({ chaves: [k], meses: b.meses! }); });

  for (let tentativa = 0; tentativa < 12; tentativa++) {
    let gap = gapCom(v.ato);
    if (Math.abs(gap) < 0.005) return v;

    // 2. Ato absorvedor, respeitando o piso. Com o Ato NO piso e faltando distribuir centavos (gap > 0), o Ato
    //    não recebe resíduo: os centavos vão para a Chaves aberta (passo 3), mesma regra do motor (calculations.ts).
    // Folga da Chaves até o teto da política (o resíduo nunca a leva para o vermelho).
    const folgaChaves = () => { const b = bloco('chaves'); return b && Number.isFinite(b.teto) ? Math.max(0, r2(b.teto) - v.chaves) : Infinity; };
    const atoNoPisoComChaves = v.ato <= pisoAto + 0.005 && gap > 0 && livre('chaves') && folgaChaves() >= gap - 0.005;
    if (!atoNoPisoComChaves) {
      if (ajustarAto() && v.ato >= pisoAto - 0.005) return v;
      if (v.ato < pisoAto) v.ato = pisoAto;
      gap = gapCom(v.ato);
      if (Math.abs(gap) < 0.005) return v;
    }

    // 3. Parcela Chaves aberta
    if (livre('chaves') && v.chaves + gap >= 0 && (gap <= 0 || folgaChaves() > 0.005)) {
      v.chaves = r2(v.chaves + (gap > 0 ? Math.min(gap, folgaChaves()) : gap));
      if (Math.abs(gapCom(v.ato)) < 0.005) return v;
      gap = gapCom(v.ato);
    }

    if (gap > 0) {
      // 4a. faltou distribuir: o Ato sobe (subir nunca fura o piso)
      if (ajustarAto()) return v;
      gap = gapCom(v.ato);
      if (gap > 0) {
        // nenhum Ato fecha exato (arredondamento do Ato Premiado): 1 centavo a mais por parcela de um grupo destrava
        const grupoMais = grupos[0];
        if (!grupoMais) return v;
        grupoMais.chaves.forEach(k => {
          if (grupoMais.meses > 1) v[k] = r2((r2(v[k] / grupoMais.meses) + 0.01) * grupoMais.meses);
          else v[k] = r2(v[k] + 0.01);
        });
        continue;
      }
    }
    // 4b. as demais precisam diminuir: 1 centavo (ou o necessário) por parcela de um grupo aberto
    const grupo = grupos.find(g => g.chaves.every(k => v[k] > 0.005));
    if (!grupo) { ajustarAto(); return v; }
    const parcelas = grupo.chaves.length * grupo.meses;
    const centavos = Math.max(1, Math.ceil((Math.abs(gap) * 100) / parcelas));
    grupo.chaves.forEach(k => {
      if (grupo.meses > 1) v[k] = r2(Math.max(0, r2(v[k] / grupo.meses) - centavos / 100) * grupo.meses);
      else v[k] = r2(Math.max(0, v[k] - centavos / 100));
    });
  }
  ajustarAto();
  return v;
}

/**
 * Aplica a alteração manual de um bloco e redistribui entre os blocos de cadeado aberto.
 * Diminuir: enche as parcelas abertas até o teto (pela margem); sobra -> Ato aberto, ou modal "jogar".
 * Aumentar: retira das abertas (e do Ato aberto) até o piso; se faltar -> modal "descontar".
 */
export function redistribuirParcelamentoMorar(ctx: PmContexto, chave: string, novoValor: number, msgPisoSinal: string): PmResultado {
  const X = ctx.blocos.find(b => b.chave === chave);
  const ato = ctx.blocos.find(b => b.chave === 'ato');
  if (!X || !ato) return { tipo: 'bloqueado' };

  // SÉRIE JÁ NO LIMITE: aumentar (clique no +, ou valor digitado acima do teto) uma série que já está no teto da
  // política — ou que ficaria acima dele — não redistribui nada: bloqueia e avisa, deixando todo o fluxo intacto.
  if (chave !== 'ato' && Number.isFinite(X.teto) && X.teto > 0.005) {
    const tol = 0.01 * Math.max(1, X.meses ?? 1);
    if (novoValor > X.valor + 0.004 && (X.valor >= X.teto - tol || novoValor > X.teto + tol)) {
      return { tipo: 'bloqueado', aviso: MSG_NO_TETO };
    }
  }
  // ATO já no máximo possível (todas as demais parcelas em R$ 0,00): o + não faz nada e avisa.
  if (chave === 'ato' && novoValor > X.valor + 0.004 && X.valor >= tetoAbsolutoAto(ctx) - 0.005) {
    return { tipo: 'bloqueado', aviso: 'O Sinal já atingiu o valor máximo possível (total da negociação).' };
  }

  let aviso: string | undefined;
  let novo = r2(Math.max(X.piso, novoValor));
  if (chave === 'ato') {
    if (novoValor < ato.piso - 0.005) {
      aviso = msgPisoSinal;
      if (ato.valor <= ato.piso + 0.005) return { tipo: 'bloqueado', aviso };
    }
    const tetoAbs = tetoAbsolutoAto(ctx);
    if (novo > tetoAbs + 0.005) { novo = tetoAbs; aviso = 'O Sinal não pode passar do total da negociação.'; }
  }

  // Os tetos dependem do Ato (base líquida). Calcula com o Ato de referência e, se o Ato final mudar, refaz
  // com os tetos do Ato final — assim nenhuma série passa do % da Política no gráfico.
  let atoRef = chave === 'ato' ? novo : ato.valor;
  let res: PmResultado = { tipo: 'bloqueado' };
  for (let i = 0; i < 4; i++) {
    const ctxT: PmContexto = ctx.tetoPara
      ? { ...ctx, blocos: ctx.blocos.map(b => (b.chave === 'ato' ? b : { ...b, teto: ctx.tetoPara!(b.chave, atoRef) })) }
      : ctx;
    res = nucleoRedistribuicao(ctxT, chave, novo, aviso);
    if (res.tipo !== 'aplicar' || !ctx.tetoPara) return res;
    const atoFinal = res.valores.ato;
    if (Math.abs(atoFinal - atoRef) < 0.005) return res;
    atoRef = atoFinal;
  }
  return res;
}

/**
 * Clique nos botões − / + (passo inteiro, ex.: R$ 1.000). Se o passo inteiro ultrapassa o limite possível —
 * mesmo quebrado em centavos — o campo ENCOSTA exatamente nesse limite em vez de abrir o modal ou bloquear:
 *  - limite de redistribuição: o maior/menor valor que as parcelas abertas ainda absorvem (até 100% do teto
 *    da política, ou até o piso), achado por busca binária no centavo;
 *  - teto da política do próprio bloco (Mensal, Semestral, Chaves, Pós-Obra) ao subir;
 *  - piso do bloco (R$ 0,00, ou o Sinal Mínimo no Ato) ao descer.
 * Só quando o campo JÁ está cravado no limite, o próximo clique segue a regra normal (modal / aviso).
 */
export function redistribuirPorPasso(ctx: PmContexto, chave: string, alvo: number, msgPisoSinal: string): PmResultado {
  const X = ctx.blocos.find(b => b.chave === chave);
  if (!X) return { tipo: 'bloqueado' };
  const atual = r2(X.valor);
  const sobe = alvo > atual;
  const perto = (a: number, b: number) => Math.abs(a - b) < 0.0095;

  // 1. Teto da política do próprio bloco: encosta nele antes de passar (o próximo clique passa, em vermelho).
  let alvoPasso = r2(alvo);
  if (sobe && chave !== 'ato' && Number.isFinite(X.teto)) {
    const teto = r2(X.teto);
    if (atual < teto - 0.009 && alvoPasso > teto + 0.009) alvoPasso = teto;
  }
  // 2. Piso do bloco: encosta nele (R$ 0,00 ou Sinal Mínimo).
  if (!sobe && alvoPasso < X.piso && atual > X.piso + 0.009) alvoPasso = r2(X.piso);

  const direto = redistribuirParcelamentoMorar(ctx, chave, alvoPasso, msgPisoSinal);
  if (direto.tipo === 'aplicar' || perto(alvoPasso, atual)) return direto;

  // 3. O passo inteiro não cabe: busca (no centavo) o último valor que ainda redistribui sem modal/bloqueio.
  const cabe = (v: number) => redistribuirParcelamentoMorar(ctx, chave, v, msgPisoSinal).tipo === 'aplicar';
  let ok = Math.round(atual * 100);
  let falha = Math.round(alvoPasso * 100);
  while (Math.abs(falha - ok) > 1) {
    const meio = Math.round((ok + falha) / 2);
    if (cabe(meio / 100)) ok = meio; else falha = meio;
  }
  const limite = ok / 100;
  // Já cravado no limite (folga só de centavos de arredondamento): o clique segue a regra normal
  // (modal "para onde jogar/descontar" ou aviso do piso).
  if (Math.abs(limite - atual) < 0.5) return direto;
  return redistribuirParcelamentoMorar(ctx, chave, limite, msgPisoSinal);
}

function nucleoRedistribuicao(ctx: PmContexto, chave: string, novo: number, aviso: string | undefined): PmResultado {
  const X = ctx.blocos.find(b => b.chave === chave)!;
  const ato = ctx.blocos.find(b => b.chave === 'ato')!;
  const valores: Record<string, number> = Object.fromEntries(ctx.blocos.map(b => [b.chave, b.valor]));
  valores[chave] = novo;
  const atoAbsorve = chave !== 'ato' && !ato.travado;
  const abertas = ctx.blocos.filter(b => b.chave !== 'ato' && b.chave !== chave && !b.travado);
  const unidades = montarUnidades(abertas, valores);

  // > 0: as demais precisam RECEBER (o campo diminuiu); < 0: precisam CEDER (o campo aumentou)
  const somaNaoAto = ctx.blocos.filter(b => b.chave !== 'ato').reduce((t, b) => t + b.valor, 0);
  const delta = chave === 'ato'
    ? r2(ctx.totalPara(novo) - novo - somaNaoAto)
    : r2(X.valor - novo);

  if (delta > 0.004) {
    const sobra = encherPorMargem(unidades, delta);
    gravarUnidades(unidades, valores);
    if (sobra > 0.004) {
      if (atoAbsorve) {
        valores.ato = r2(valores.ato + sobra); // o Ato não tem teto próprio além do total do negócio
      } else if (sobra >= 1) {
        const atuais: Record<string, number> = Object.fromEntries(ctx.blocos.map(b => [b.chave, b.valor]));
        return { tipo: 'modal', modo: 'jogar', diferenca: saldoAposTeto(ctx, { ...atuais, [chave]: novo }, chave), valores, aviso };
      }
    }
  } else if (delta < -0.004) {
    const fontes = [...unidades];
    const unidadeAto: Unidade = { chaves: ['ato'], valor: valores.ato, teto: Infinity, piso: ato.piso };
    if (atoAbsorve) fontes.push(unidadeAto);
    const faltou = reduzirAtePiso(fontes, -delta);
    gravarUnidades(fontes, valores);
    if (faltou >= 1) {
      return { tipo: 'modal', modo: 'descontar', diferenca: faltou, valores, aviso };
    }
  }

  const fechado = fecharNoCentavo(ctx, valores, [chave], atoAbsorve);
  if (!atoAbsorve) fecharCentavos(ctx, fechado, chave);
  return { tipo: 'aplicar', valores: fechado, aviso: aviso ?? (atoAbsorve ? undefined : avisoDeSobra(ctx, fechado)) };
}

/**
 * O fluxo deixou de fechar sem ninguém editar parcela (um desconto, uma Semestral ou a Parcela Chaves
 * foi ligada ou desligada):
 * distribui só a diferença entre os blocos de cadeado aberto. Travados não se mexem; o Ato, se aberto,
 * recebe o que não couber nas séries (ou cede junto com elas). Devolve null se o fluxo já fecha.
 * Se não couber, pede o modal: ao faltar distribuir, com o saldo que sobra depois de elevar as destravadas
 * ao teto; ao precisar descontar, com o que falta depois de zerar as destravadas. Centavos não abrem janela.
 */
export function reequilibrarParcelamentoMorar(ctx: PmContexto): PmResultado | null {
  const ato = ctx.blocos.find(b => b.chave === 'ato');
  if (!ato) return null;
  const atuais: Record<string, number> = Object.fromEntries(ctx.blocos.map(b => [b.chave, b.valor]));
  const somaSeries = ctx.blocos.filter(b => b.chave !== 'ato').reduce((t, b) => t + b.valor, 0);
  const gap = r2(ctx.totalPara(ato.valor) - ato.valor - somaSeries); // > 0 falta distribuir; < 0 sobrou
  if (Math.abs(gap) < 0.01) return null;

  const atoAbsorve = !ato.travado;
  const ctxT: PmContexto = ctx.tetoPara
    ? { ...ctx, blocos: ctx.blocos.map(b => (b.chave === 'ato' ? b : { ...b, teto: ctx.tetoPara!(b.chave, ato.valor) })) }
    : ctx;
  const valores = { ...atuais };
  const unidades = montarUnidades(ctxT.blocos.filter(b => b.chave !== 'ato' && !b.travado), valores);
  if (gap > 0) {
    const sobra = encherPorMargem(unidades, gap);
    gravarUnidades(unidades, valores);
    if (sobra > 0.004 && atoAbsorve) valores.ato = r2(valores.ato + sobra);
    else if (sobra >= 1) return { tipo: 'modal', modo: 'jogar', diferenca: saldoAposTeto(ctxT, atuais, 'fluxo'), valores: atuais };
  } else {
    const fontes = atoAbsorve
      ? [...unidades, { chaves: ['ato'], valor: valores.ato, teto: Infinity, piso: ato.piso }]
      : unidades;
    const faltou = reduzirAtePiso(fontes, -gap);
    gravarUnidades(fontes, valores);
    if (faltou >= 1) return { tipo: 'modal', modo: 'descontar', diferenca: faltou, valores: atuais };
  }

  const fechado = fecharNoCentavo(ctxT, valores, atoAbsorve ? [] : ['ato'], atoAbsorve);
  if (!atoAbsorve) fecharCentavos(ctxT, fechado, 'fluxo');
  return { tipo: 'aplicar', valores: fechado, aviso: atoAbsorve ? undefined : avisoDeSobra(ctxT, fechado) };
}

/**
 * Resolve o modal "para onde jogar / de onde descontar":
 *  - parte do estado ATUAL (snapshot de antes do modal) com o valor pedido no campo de origem;
 *  - ao JOGAR: primeiro eleva todas as parcelas destravadas ao teto da Política; só o saldo restante vai para o
 *    destino escolhido, que pode passar do teto (fica vermelho): foi escolha explícita do usuário;
 *  - ao DESCONTAR: primeiro zera as destravadas; o que faltar sai do destino escolhido;
 *  - blocos travados que não são o destino ficam idênticos ao centavo.
 * Semestrais ao jogar: o saldo é dividido igualmente entre elas; ao descontar, o total restante é dividido por N.
 * Nos dois casos o resto da divisão fica na última.
 * Só se o destino não conseguir receber tudo (sem saldo para descontar, ou centavo que uma série de parcela
 * × meses não fecha), o resíduo volta para o próprio campo de origem. O Ato só entra se estiver destravado,
 * se for o destino escolhido, ou se o próprio corretor o editou e o destino não tinha saldo (com aviso).
 * Caso contrário a sobra fica como diferença não alocada.
 */
export function aplicarDestinoParcelamentoMorar(
  ctx: PmContexto, valores: Record<string, number>, origem: string,
  modo: 'jogar' | 'descontar', _diferenca: number, destino: PmDestino
): { valores: Record<string, number>; aviso?: string } {
  const bloco = (k: string) => ctx.blocos.find(b => b.chave === k);
  const outros = ctx.blocos.filter(b => b.chave !== 'ato');

  // 1. Snapshot do estado atual + valor pedido no campo de origem
  const v: Record<string, number> = Object.fromEntries(ctx.blocos.map(b => [b.chave, b.chave === 'ato' ? r2(b.valor) : realizado(b, b.valor)]));
  if (origem in valores) v[origem] = origem === 'ato' ? r2(valores[origem]) : realizado(bloco(origem), valores[origem]);

  const somaOutros = () => outros.reduce((t, b) => t + v[b.chave], 0);
  const gap = () => r2(ctx.totalPara(v.ato) - v.ato - somaOutros()); // > 0 falta distribuir; < 0 sobrou

  // Absorve o gap atual num único bloco (respeitando o piso dele); devolve se fechou exato.
  const absorver = (k: string): boolean => {
    const b = bloco(k);
    if (!b) return false;
    if (k === 'ato') {
      for (let i = 0; i < 12; i++) {
        const g = gap();
        if (Math.abs(g) < 0.005) return true;
        const novo = r2(Math.max(b.piso, v.ato + g));
        if (Math.abs(novo - v.ato) < 0.005) return false;
        v.ato = novo;
      }
      return Math.abs(gap()) < 0.005;
    }
    const g = gap();
    if (Math.abs(g) < 0.005) return true;
    const alvo = Math.max(b.piso, v[k] + g);
    v[k] = b.meses && b.meses > 0 ? r2((Math.round((alvo / b.meses) * 100) / 100) * b.meses) : r2(alvo);
    return Math.abs(gap()) < 0.005;
  };

  // 2. Ao jogar, as destravadas vão primeiro ao teto; o restante (ou o desconto inteiro) vai para o destino.
  const noDestino = () => {
    if (destino !== 'semestrais') { absorver(destino); return; }
    const sems = ctx.blocos.filter(b => ehSemestral(b.chave) && b.chave !== origem);
    const n = sems.length;
    if (n === 0) return;
    const falta = gap();
    if (falta > 0) {
      const cada = Math.floor((falta / n) * 100 + 1e-6) / 100;
      sems.forEach((b, i) => { v[b.chave] = r2(v[b.chave] + (i === n - 1 ? r2(falta - cada * (n - 1)) : cada)); });
      return;
    }
    const total = r2(Math.max(0, sems.reduce((t, b) => t + v[b.chave], 0) + falta));
    const base = Math.floor((total / n) * 100 + 1e-6) / 100;
    sems.forEach((b, i) => { v[b.chave] = i === n - 1 ? r2(total - base * (n - 1)) : base; });
  };
  const antesDoTeto = { ...v };
  let atoRef = v.ato;
  for (let i = 0; i < 6; i++) {
    Object.assign(v, antesDoTeto);
    // Resto só de centavos vai direto para o destino, sem mexer nas demais.
    if (Math.abs(gapDe(ctx, antesDoTeto)) >= 1) {
      if (modo === 'jogar') elevarAoTeto(ctx, v, origem, atoRef);
      else drenarAbertas(ctx, v, origem);
    }
    noDestino();
    // Saldo no Ato muda o Desconto do Ato Premiado e, com ele, os tetos: refaz com o Ato final.
    if (modo !== 'jogar' || destino !== 'ato' || !ctx.tetoPara || Math.abs(v.ato - atoRef) < 0.005) break;
    atoRef = v.ato;
  }

  // 3. Resíduo que o destino não recebeu: volta para a origem; o Ato só como último recurso.
  let aviso: string | undefined;
  if (Math.abs(gap()) >= 0.005) {
    if (Math.abs(gap()) >= 0.5) aviso = 'O campo escolhido não tinha saldo suficiente: a alteração foi aplicada só até onde deu.';
    if (origem !== destino && origem !== 'ato') absorver(origem);
    const ato = bloco('ato');
    const editouOAto = origem === 'ato' && !!ato && Math.abs(v.ato - r2(ato.valor)) >= 0.005;
    const atoAberto = origem !== 'ato' && destino !== 'ato' && !ato?.travado;
    if (atoAberto || (editouOAto && Math.abs(gap()) >= 0.5)) absorver('ato');
    // Centavos que uma série não fecha são absorvidos sem perguntar.
    fecharCentavos(ctx, v, origem);
    aviso = aviso ?? avisoDeSobra(ctx, v);
  }
  return { valores: v, aviso };
}
