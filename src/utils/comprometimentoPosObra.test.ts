import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { barrasDoPosObra, corDaBarra, temBarraAcimaDaPolitica, COR_ACIMA_DA_POLITICA, PosObraNoGrafico } from './comprometimento';

const RENDA = 5091.31;
const IMOVEL = 293016.49;
const posObra = (extra: Partial<PosObraNoGrafico> = {}): PosObraNoGrafico => ({
  qtdParcelas: 12, parcela: 1000, total: 12000, valorImovel: IMOVEL, tetoTotal: IMOVEL * 0.05,
  renda: RENDA, pctRendaMax: 40, ...extra
});

describe('Pós-Obra no gráfico de percentuais: total sobre o Imóvel e mensal sobre a Renda', () => {
  it('calcula as duas barras, cada uma na sua base', () => {
    const [total, mensal] = barrasDoPosObra(posObra({ parcela: 2036.52, total: 12 * 2036.52, tetoTotal: 30000 }));
    expect(total.name).toBe('Pós-Obra');
    expect(total.base).toBe('Imóvel');
    expect(total.value.toFixed(2)).toBe(((12 * 2036.52 / IMOVEL) * 100).toFixed(2));
    expect(mensal.name).toBe('Mensal Pós-Obra');
    expect(mensal.base).toBe('Renda');
    expect(mensal.value.toFixed(2)).toBe('40.00');
  });

  it('dentro dos dois limites: roxa e azul, sem alerta', () => {
    const barras = barrasDoPosObra(posObra());
    expect(corDaBarra(barras[0])).toBe('#7c3aed');
    expect(corDaBarra(barras[1])).toBe('#0284c7');
    expect(temBarraAcimaDaPolitica(barras)).toBe(false);
  });

  it('parcela acima de 40% da renda: só a mensal fica vermelha', () => {
    const [total, mensal] = barrasDoPosObra(posObra({ qtdParcelas: 2, parcela: 3000, total: 6000 }));
    expect(corDaBarra(total)).toBe('#7c3aed');
    expect(corDaBarra(mensal)).toBe(COR_ACIMA_DA_POLITICA);
  });

  it('total acima do % do imóvel: só a barra do total fica vermelha', () => {
    const [total, mensal] = barrasDoPosObra(posObra({ parcela: 1500, total: 18000 }));
    expect(corDaBarra(total)).toBe(COR_ACIMA_DA_POLITICA);
    expect(corDaBarra(mensal)).toBe('#0284c7');
  });

  it('acima dos dois limites: as duas ficam vermelhas', () => {
    const barras = barrasDoPosObra(posObra({ parcela: 2500, total: 30000 }));
    expect(barras.map(corDaBarra).join()).toBe(`${COR_ACIMA_DA_POLITICA},${COR_ACIMA_DA_POLITICA}`);
  });

  it('parcela exatamente no limite não é excesso', () => {
    const [, mensal] = barrasDoPosObra(posObra({ parcela: 2036.52, total: 12 * 2036.52, tetoTotal: 30000 }));
    expect(mensal.excede).toBe(false);
  });

  it('zerado: 0x não tem barra; com parcelas em R$ 0,00 mostra 0,00%', () => {
    expect(barrasDoPosObra(posObra({ qtdParcelas: 0, parcela: 0, total: 0 })).length).toBe(0);
    const barras = barrasDoPosObra(posObra({ parcela: 0, total: 0 }));
    expect(barras.map(b => b.value.toFixed(2)).join()).toBe('0.00,0.00');
    expect(temBarraAcimaDaPolitica(barras)).toBe(false);
  });

  it('a ficha monta as duas barras e as entrega ao PDF', () => {
    const ficha = readFileSync('src/components/DetailsView.tsx', 'utf8');
    expect(ficha.includes('pmComprometimentoData.push(...barrasDoPosObra({')).toBe(true);
    expect(ficha.includes('pmComprometimentoData={pmComprometimentoData}')).toBe(true);
    const pdf = readFileSync('src/components/PdfExportModal.tsx', 'utf8');
    expect(pdf.includes('fill={corDaBarra(entry)}')).toBe(true);
  });
});
