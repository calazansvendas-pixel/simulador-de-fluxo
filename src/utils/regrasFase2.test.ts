import { describe, it, expect } from 'bun:test';
import { CommercialCondition } from '../types';
import {
  isCartaNaMangaHabilitada,
  limparRegrasLegadasDaFase2,
  resolveConditionForTorre,
  resolverCartaNaMangaMaximo,
  resolverDescontoConstrutora,
  semRegrasDoProduto
} from './calculations';

const regraNova = [{ id: 'novo', produtoId: 'p1', torre: 'todas', tipologias: [], valorMaximo: 5000 }];
const regraAntiga = [{ id: 'velho', produtoId: 'p1', torre: 'todas', tipologias: [], valorMaximo: 1000 }];
const descNovo = [{ id: 'dn', produtoId: 'p1', torre: 'todas', tipologia: 'todas', tipoDesconto: 'fixo' as const, valor: 3000 }];
const descAntigo = [{ id: 'da', produtoId: 'p1', torre: 'todas', tipologia: 'todas', tipoDesconto: 'fixo' as const, valor: 500 }];

// Condição com regras atualizadas na base e uma CÓPIA ANTIGA gravada dentro da 2ª Fase (documento legado).
const condLegada = (): CommercialCondition => ({
  id: 'c1', name: 'Sinal c/ Banco Direto', numParcelas: 72, sinalMinimo: 'R$ 2.000,00',
  riscoRendaPct: 35, riscoImovelPct: 25, mesesTabela1: 36, taxaJuros1: 0, mesesTabela2: 72, taxaJuros2: 1, policy: '',
  cartasNaManga: regraNova,
  descontosConstrutora: descNovo,
  torresFase2: ['Torre B'],
  fase2Params: { riscoImovelPct: 20, cartasNaManga: regraAntiga, descontosConstrutora: descAntigo }
});

describe('regras do empreendimento: fonte única na condição base (1ª e 2ª Fase)', () => {
  it('torre da 2ª Fase lê as regras VIGENTES da base, ignorando a cópia antiga da 2ª Fase', () => {
    const c = resolveConditionForTorre(condLegada(), 'Torre B')!;
    expect(c.cartasNaManga).toEqual(regraNova);
    expect(c.descontosConstrutora).toEqual(descNovo);
    expect(resolverCartaNaMangaMaximo(c.cartasNaManga, 'p1', 'Torre B', '2 Quartos', 300000)).toBe(5000);
    expect(resolverDescontoConstrutora(c.descontosConstrutora, 'p1', 'Torre B', '2 Quartos', 300000)).toBe(3000);
  });

  it('parâmetros próprios da 2ª Fase continuam valendo (só as regras do empreendimento são ignoradas)', () => {
    const c = resolveConditionForTorre(condLegada(), 'Torre B')!;
    expect(c.riscoImovelPct).toBe(20);
    expect(resolveConditionForTorre(condLegada(), 'Torre A')!.riscoImovelPct).toBe(25);
  });

  it('1ª e 2ª Fase enxergam as mesmas regras', () => {
    const a = resolveConditionForTorre(condLegada(), 'Torre A')!;
    const b = resolveConditionForTorre(condLegada(), 'Torre B')!;
    expect(b.cartasNaManga).toEqual(a.cartasNaManga);
    expect(b.descontosConstrutora).toEqual(a.descontosConstrutora);
  });

  it('fallback de ativação da Carta na Manga usa as regras vigentes, não a cópia da 2ª Fase', () => {
    // Base com regra; cópia antiga da 2ª Fase vazia (o que travava o fallback antes da correção).
    const c: CommercialCondition = { ...condLegada(), fase2Params: { cartasNaManga: [] } };
    expect(isCartaNaMangaHabilitada(resolveConditionForTorre(c, 'Torre B'))).toBe(true);
    // Base sem regra; cópia antiga da 2ª Fase com regra: segue desabilitada.
    const d: CommercialCondition = { ...condLegada(), cartasNaManga: [], fase2Params: { cartasNaManga: regraAntiga } };
    expect(isCartaNaMangaHabilitada(resolveConditionForTorre(d, 'Torre B'))).toBe(false);
  });

  it('toggle explícito na 2ª Fase continua sobrescrevendo a 1ª Fase', () => {
    const c: CommercialCondition = { ...condLegada(), fase2Params: { cartaNaMangaAtivo: false } };
    expect(isCartaNaMangaHabilitada(resolveConditionForTorre(c, 'Torre B'))).toBe(false);
    expect(isCartaNaMangaHabilitada(resolveConditionForTorre(c, 'Torre A'))).toBe(true);
  });

  it('limparRegrasLegadasDaFase2 remove só as cópias legadas e não altera o original', () => {
    const original = condLegada();
    const limpa = limparRegrasLegadasDaFase2(original);
    expect(limpa.fase2Params).toEqual({ riscoImovelPct: 20 });
    expect(limpa.cartasNaManga).toEqual(regraNova);
    expect(original.fase2Params?.cartasNaManga).toEqual(regraAntiga); // original intacto
    const semLegado: CommercialCondition = { ...condLegada(), fase2Params: { riscoImovelPct: 20 } };
    expect(limparRegrasLegadasDaFase2(semLegado)).toBe(semLegado);
  });

  it('semRegrasDoProduto não grava as regras na 2ª Fase e preserva o resto', () => {
    const entrada: Partial<CommercialCondition> = { riscoImovelPct: 22, cartasNaManga: regraNova, descontosConstrutora: descNovo, cartaNaMangaAtivo: false };
    const p = semRegrasDoProduto(entrada);
    expect(p).toEqual({ riscoImovelPct: 22, cartaNaMangaAtivo: false });
  });
});

// Estado inicial dos descontos e passos de ajuste: mesma regra de fonte única.
const condComPadroes = (): CommercialCondition => ({
  ...condLegada(),
  descontoConstrutoraPadraoLigado: true,
  descontoVistaPadraoLigado: true,
  descontoAtoPadraoLigado: false,
  stepAtoImovel: 200,
  stepItbiAto: 150,
  // Documento legado: cópias antigas dentro da 2ª Fase.
  fase2Params: {
    riscoImovelPct: 20,
    descontoConstrutoraPadraoLigado: false,
    descontoVistaPadraoLigado: false,
    descontoAtoPadraoLigado: true,
    stepAtoImovel: 50,
    stepItbiAto: 50
  }
});

describe('estado inicial dos descontos e passos de ajuste: fonte única na condição base', () => {
  it('torre da 2ª Fase lê os valores vigentes da base, ignorando as cópias antigas da 2ª Fase', () => {
    const c = resolveConditionForTorre(condComPadroes(), 'Torre B')!;
    expect(c.descontoConstrutoraPadraoLigado).toBe(true);
    expect(c.descontoVistaPadraoLigado).toBe(true);
    expect(c.descontoAtoPadraoLigado).toBe(false);
    expect(c.stepAtoImovel).toBe(200);
    expect(c.stepItbiAto).toBe(150);
  });

  it('1ª e 2ª Fase enxergam os mesmos valores, e o parâmetro próprio da 2ª Fase segue valendo', () => {
    const a = resolveConditionForTorre(condComPadroes(), 'Torre A')!;
    const b = resolveConditionForTorre(condComPadroes(), 'Torre B')!;
    for (const k of ['descontoConstrutoraPadraoLigado', 'descontoVistaPadraoLigado', 'descontoAtoPadraoLigado', 'stepAtoImovel', 'stepItbiAto'] as const) {
      expect(b[k]).toBe(a[k]);
    }
    expect(b.riscoImovelPct).toBe(20);
  });

  it('alterar o valor na base reflete na 2ª Fase mesmo com cópia antiga guardada nela', () => {
    const c: CommercialCondition = { ...condComPadroes(), stepAtoImovel: 500, descontoAtoPadraoLigado: true };
    const b = resolveConditionForTorre(c, 'Torre B')!;
    expect(b.stepAtoImovel).toBe(500);
    expect(b.descontoAtoPadraoLigado).toBe(true);
  });

  it('limparRegrasLegadasDaFase2 remove as cópias legadas dos 5 campos e preserva o resto', () => {
    const original = condComPadroes();
    const limpa = limparRegrasLegadasDaFase2(original);
    expect(limpa.fase2Params).toEqual({ riscoImovelPct: 20 });
    expect(limpa.stepAtoImovel).toBe(200);
    expect(limpa.descontoConstrutoraPadraoLigado).toBe(true);
    expect(original.fase2Params?.stepAtoImovel).toBe(50); // original intacto
  });

  it('limpeza também vale para a condição Comissão Apartada (mesma função, condição própria)', () => {
    const apartada: CommercialCondition = { ...condComPadroes(), id: 'c2', name: 'Sinal c/ Banco Direto (Comissão Apartada)' };
    expect(limparRegrasLegadasDaFase2(apartada).fase2Params).toEqual({ riscoImovelPct: 20 });
  });

  it('semRegrasDoProduto não grava os 5 campos na 2ª Fase e mantém só os parâmetros próprios', () => {
    const entrada: Partial<CommercialCondition> = {
      riscoImovelPct: 22,
      taxaJuros1: 0.5,
      descontoConstrutoraPadraoLigado: true,
      descontoVistaPadraoLigado: true,
      descontoAtoPadraoLigado: true,
      stepAtoImovel: 100,
      stepItbiAto: 100,
      cartaNaMangaAtivo: false
    };
    expect(semRegrasDoProduto(entrada)).toEqual({ riscoImovelPct: 22, taxaJuros1: 0.5, cartaNaMangaAtivo: false });
  });

  it('sem legado na 2ª Fase, a condição segue idêntica (mesma referência)', () => {
    const c: CommercialCondition = { ...condComPadroes(), fase2Params: { riscoImovelPct: 20 } };
    expect(limparRegrasLegadasDaFase2(c) === c).toBe(true);
  });
});
