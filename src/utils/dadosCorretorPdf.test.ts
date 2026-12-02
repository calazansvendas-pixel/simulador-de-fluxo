import { describe, it, expect } from 'bun:test';
import { aplicarDadosCorretorNoPdf, dadosIniciaisDoPdf, juntarImobiliariaECorretor, separarImobiliariaECorretor } from './dadosCorretorPdf';
import { mascararTelefoneBR } from './telefone';

describe('mascararTelefoneBR', () => {
  it('celular de 11 dígitos: (XX) XXXXX-XXXX', () => {
    expect(mascararTelefoneBR('27999999999')).toBe('(27) 99999-9999');
    expect(mascararTelefoneBR('(27) 99999-9999')).toBe('(27) 99999-9999');
  });
  it('fixo de 10 dígitos: (XX) XXXX-XXXX', () => {
    expect(mascararTelefoneBR('2733334444')).toBe('(27) 3333-4444');
  });
  it('máscara progressiva enquanto digita', () => {
    expect(mascararTelefoneBR('2')).toBe('(2');
    expect(mascararTelefoneBR('27')).toBe('(27');
    expect(mascararTelefoneBR('279')).toBe('(27) 9');
    expect(mascararTelefoneBR('279999')).toBe('(27) 9999');
    expect(mascararTelefoneBR('2799999')).toBe('(27) 9999-9');
  });
  it('ignora letras e o que passa de 11 dígitos; vazio não quebra', () => {
    expect(mascararTelefoneBR('27a99999-9999999')).toBe('(27) 99999-9999');
    expect(mascararTelefoneBR('')).toBe('');
    expect(mascararTelefoneBR(undefined)).toBe('');
    expect(mascararTelefoneBR('abc')).toBe('');
  });
});

describe('Imobiliária / Corretor na janela "Antes de exportar"', () => {
  it('separa pela ÚLTIMA barra: o corretor é a última parte', () => {
    expect(separarImobiliariaECorretor('Imob Sol / Maria Souza')).toEqual({ imobiliaria: 'Imob Sol', corretor: 'Maria Souza' });
    expect(separarImobiliariaECorretor('Imob A/B / João')).toEqual({ imobiliaria: 'Imob A/B', corretor: 'João' });
  });
  it('sem barra, o texto todo é a imobiliária; vazio não quebra', () => {
    expect(separarImobiliariaECorretor('Imob Sol')).toEqual({ imobiliaria: 'Imob Sol', corretor: '' });
    expect(separarImobiliariaECorretor(undefined)).toEqual({ imobiliaria: '', corretor: '' });
  });
  it('juntar é o inverso de separar e ignora partes vazias', () => {
    expect(juntarImobiliariaECorretor('Imob Sol', 'Maria Souza')).toBe('Imob Sol / Maria Souza');
    expect(juntarImobiliariaECorretor('Imob Sol', '')).toBe('Imob Sol');
    expect(juntarImobiliariaECorretor('', 'Maria')).toBe('Maria');
    expect(juntarImobiliariaECorretor('  ', ' ')).toBe('');
  });
  it('valores iniciais vêm da ficha, com telefone mascarado e sem o 55', () => {
    expect(dadosIniciaisDoPdf({ agency: 'Imob Sol / Maria Souza', agencyPhone: '5527999999999', corretorEmail: ' maria@x.com ' })).toEqual({
      imobiliaria: 'Imob Sol',
      corretor: 'Maria Souza',
      email: 'maria@x.com',
      telefone: '(27) 99999-9999'
    });
    expect(dadosIniciaisDoPdf({})).toEqual({ imobiliaria: '', corretor: '', email: '', telefone: '' });
  });
  it('aplicar nos dados do PDF não altera a simulação original (escopo só do PDF)', () => {
    const sd = { agency: 'Imob Sol / Maria Souza', agencyPhone: '27999999999', corretorEmail: 'maria@x.com', clientName: 'Cliente' };
    const pdf = aplicarDadosCorretorNoPdf(sd, { imobiliaria: 'Outra', corretor: 'Pedro', email: ' p@x.com ', telefone: '(27) 3333-4444' });
    expect(pdf.agency).toBe('Outra / Pedro');
    expect(pdf.agencyPhone).toBe('(27) 3333-4444');
    expect(pdf.corretorEmail).toBe('p@x.com');
    expect(pdf.clientName).toBe('Cliente');
    expect(sd.agency).toBe('Imob Sol / Maria Souza'); // original intacto
    expect(sd.corretorEmail).toBe('maria@x.com');
    expect(aplicarDadosCorretorNoPdf(sd, null) === sd).toBe(true);
  });
});
