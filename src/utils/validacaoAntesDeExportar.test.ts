import { describe, it, expect } from 'bun:test';
import { aplicarDadosCorretorNoPdf, dadosIniciaisDoPdf, emailValido, validarDadosCorretor } from './dadosCorretorPdf';
import { mascararTelefoneBR, telefoneBRValido } from './telefone';

const dados = { imobiliaria: '', corretor: 'Maria Souza', email: 'maria@x.com', telefone: '(27) 99999-9999' };

describe('e-mail no "Antes de exportar"', () => {
  it('aceita formatos comuns, ignorando espaços nas pontas', () => {
    for (const v of ['nome@dominio.com', ' maria.souza+pdf@imob.com.br ', 'j_1@sub.dominio.net']) {
      expect(emailValido(v)).toBe(true);
    }
  });
  it('recusa formatos incompletos', () => {
    for (const v of ['', 'nome', 'nome@', '@dominio.com', 'nome@dominio', 'nome dois@x.com', 'a@@x.com', 'a@x..com', 'a@x.c', 'a@-x.com']) {
      expect(emailValido(v)).toBe(false);
    }
  });
});

describe('telefone no "Antes de exportar"', () => {
  it('aceita celular (11 dígitos) e fixo (10 dígitos), com ou sem máscara', () => {
    for (const v of ['(27) 99999-9999', '27999999999', '(27) 3333-4444', '2733334444']) {
      expect(telefoneBRValido(v)).toBe(true);
    }
  });
  it('recusa incompleto, DDD com zero, celular sem o 9 e fixo começando em 0 ou 1', () => {
    for (const v of ['', '(27) 9999-999', '999999999', '(07) 99999-9999', '(20) 99999-9999', '(27) 89999-9999', '(27) 1333-4444', '279999999999']) {
      expect(telefoneBRValido(v)).toBe(false);
    }
  });
  it('número colado com +55 perde o código do país; DDD 55 é mantido', () => {
    expect(mascararTelefoneBR('+55 27 99999-9999')).toBe('(27) 99999-9999');
    expect(mascararTelefoneBR('55999999999')).toBe('(55) 99999-9999');
  });
});

describe('o que impede a exportação', () => {
  it('dados válidos passam, mesmo sem imobiliária', () => {
    expect(validarDadosCorretor(dados)).toEqual({});
  });
  it('campos vazios geram mensagem própria', () => {
    expect(validarDadosCorretor({ ...dados, email: '  ', telefone: '' })).toEqual({
      email: 'Informe o e-mail do corretor.',
      telefone: 'Informe o telefone do corretor.'
    });
  });
  it('campos em formato inválido geram mensagem de formato', () => {
    const erros = validarDadosCorretor({ ...dados, email: 'maria@x', telefone: '(27) 9999' });
    expect(erros.email).toBe('E-mail inválido. Use o formato nome@dominio.com.');
    expect(erros.telefone).toBe('Telefone inválido. Informe DDD + número: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX.');
  });
});

describe('campo Imobiliária', () => {
  const comVinculo = { nome: 'Maria Souza', imobiliaria: 'Imob Sol' };
  const semVinculo = { nome: 'Maria Souza', imobiliaria: '' };
  const inicial = (agency: string, usuario: typeof comVinculo) => {
    const { imobiliaria, corretor } = dadosIniciaisDoPdf({ agency }, usuario);
    return { imobiliaria, corretor };
  };

  it('usuário sem vínculo: o nome vai para Corretor e a Imobiliária fica vazia', () => {
    expect(inicial('Maria Souza', semVinculo)).toEqual({ imobiliaria: '', corretor: 'Maria Souza' });
  });
  it('usuário com vínculo: carrega o cadastro quando a ficha está vazia ou só com o nome', () => {
    expect(inicial('', comVinculo)).toEqual({ imobiliaria: 'Imob Sol', corretor: '' });
    expect(inicial('maria souza', comVinculo)).toEqual({ imobiliaria: 'Imob Sol', corretor: 'maria souza' });
  });
  it('o que está escrito na ficha prevalece sobre o cadastro', () => {
    expect(inicial('Outra Imob / Pedro', comVinculo)).toEqual({ imobiliaria: 'Outra Imob', corretor: 'Pedro' });
    expect(inicial('Outra Imob', comVinculo)).toEqual({ imobiliaria: 'Outra Imob', corretor: '' });
  });
  it('no PDF, sem imobiliária o nome do corretor não ocupa o lugar dela', () => {
    const sd = { agency: 'Maria Souza' };
    expect(aplicarDadosCorretorNoPdf(sd, dados).agency).toBe('Não informada / Maria Souza');
    expect(aplicarDadosCorretorNoPdf(sd, { ...dados, corretor: '' }).agency).toBe('');
  });
});
