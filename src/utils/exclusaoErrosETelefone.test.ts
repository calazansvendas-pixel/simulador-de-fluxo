import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mascararTelefoneBR, telefoneBRValido } from './telefone';
import { excluirUmAUm, gravarEmLotesComFalhas, mensagemDaExclusaoEmLote } from './gravacaoEmLote';
import { consultarLista } from './consultaDeLista';
import { cadastrarSemPerfilOrfao, PassosDoCadastro } from './cadastroSeguro';

const arquivo = (caminho: string) => readFileSync(caminho, 'utf8');

describe('telefone colado com o código do país sem "+"', () => {
  it('5591987654321 vira (91) 98765-4321, válido', () => {
    const mascarado = mascararTelefoneBR('5591987654321');
    expect(mascarado).toBe('(91) 98765-4321');
    expect(telefoneBRValido(mascarado)).toBe(true);
  });
  it('fixo com 12 dígitos também', () => expect(mascararTelefoneBR('552733334444')).toBe('(27) 3333-4444'));
  it('com "+55" continua funcionando', () => expect(mascararTelefoneBR('+55 91 98765-4321')).toBe('(91) 98765-4321'));
  it('DDD 55 de verdade não é cortado', () => expect(mascararTelefoneBR('55999998888')).toBe('(55) 99999-8888'));
  it('dígito a mais digitado num número de DDD 55 é ignorado', () => {
    expect(mascararTelefoneBR('(55) 99999-88887')).toBe('(55) 99999-8888');
  });
});

describe('exclusão em lote parcial', () => {
  const excluir = async (id: string) => { if (id === 'b') throw new Error('permission-denied'); };

  it('só os confirmados saem da lista; o que falhou permanece', async () => {
    const { excluidos, falhas } = await excluirUmAUm(['a', 'b', 'c'], excluir);
    const lista = ['a', 'b', 'c', 'd'].filter(id => !excluidos.includes(id));
    expect(lista).toEqual(['b', 'd']);
    expect(falhas).toEqual(['b']);
    expect(mensagemDaExclusaoEmLote(excluidos.length, falhas.length).startsWith('Atenção: 2 de 3')).toBe(true);
  });
  it('exclusão sem resposta conta como falha', async () => {
    const { falhas } = await excluirUmAUm(['x'], () => new Promise(() => {}), 20);
    expect(falhas).toEqual(['x']);
  });
  it('as telas removem apenas o confirmado', () => {
    expect(arquivo('src/components/SavedSimulationsView.tsx').includes('!removidos.has(s.id)')).toBe(true);
    expect(arquivo('src/App.tsx').split('if (!resultado.success) {').length - 1).toBe(2); // empreendimento e tabela
  });
});

describe('permissões por cargo: falha parcial dos lotes', () => {
  it('um lote com erro não esconde a falha nem impede os seguintes', async () => {
    const gravados: number[] = [];
    const falhas = await gravarEmLotesComFalhas([1, 2, 3, 4, 5], 2, async lote => {
      if (lote.includes(3)) throw new Error('unavailable');
      gravados.push(...lote);
    });
    expect(falhas).toEqual([3, 4]);
    expect(gravados).toEqual([1, 2, 5]);
  });
});

describe('consulta de usuários: erro é diferente de lista vazia', () => {
  const descrever = () => 'sem conexão';

  it('lista vazia confirmada não tem erro', async () => {
    const res = await consultarLista(async () => [], descrever);
    expect(res.dados).toEqual([]);
    expect(res.error).toBe(undefined);
  });
  it('falha devolve o erro', async () => {
    const res = await consultarLista(async () => { throw new Error('offline'); }, descrever);
    expect(res.error).toBe('sem conexão');
  });
  it('consulta que não responde também é erro', async () => {
    expect((await consultarLista(() => new Promise<never[]>(() => {}), descrever, 20)).error).toBe('sem conexão');
  });
  it('as listagens leem do servidor e a tela mostra o erro', () => {
    const service = arquivo('src/services/authService.ts');
    const trecho = service.slice(service.indexOf('async listarPendentes'), service.indexOf('async aprovarUsuario'));
    expect(trecho.split('getDocsFromServer(').length - 1).toBe(2);
    expect(arquivo('src/components/AdminPanelView.tsx').split('<ErroDeLista').length - 1).toBe(2);
  });
});

describe('cadastro sem perfil órfão', () => {
  const emUso = Object.assign(new Error('em uso'), { code: 'auth/email-already-in-use' });
  const montar = (mudancas: Partial<PassosDoCadastro>) => {
    const chamadas: string[] = [];
    const passos: PassosDoCadastro = {
      criarConta: async () => 'novo',
      entrarNaConta: async () => 'antigo',
      perfilExiste: async () => false,
      gravarPerfil: async uid => { chamadas.push(`perfil:${uid}`); },
      removerConta: async () => { chamadas.push('removeu'); },
      sair: async () => { chamadas.push('saiu'); },
      descreverErro: () => 'falhou',
      ...mudancas
    };
    return { passos, chamadas };
  };
  const erroDe = (p: Promise<unknown>) => p.then(() => '', (e: Error) => e.message);
  const falhar = async (): Promise<never> => { throw new Error('x'); };

  it('perfil não gravou: remove a conta recém-criada', async () => {
    const { passos, chamadas } = montar({ gravarPerfil: falhar });
    expect((await erroDe(cadastrarSemPerfilOrfao(passos))).includes('Nenhuma conta foi criada')).toBe(true);
    expect(chamadas).toEqual(['removeu']);
  });
  it('nem a remoção funcionou: sai e orienta a repetir', async () => {
    const { passos, chamadas } = montar({ gravarPerfil: falhar, removerConta: falhar });
    expect((await erroDe(cadastrarSemPerfilOrfao(passos))).includes('mesmo e-mail e senha')).toBe(true);
    expect(chamadas).toEqual(['saiu']);
  });
  it('conta órfã: repetir o cadastro grava o perfil que faltava', async () => {
    const { passos, chamadas } = montar({ criarConta: async () => { throw emUso; } });
    await cadastrarSemPerfilOrfao(passos);
    expect(chamadas).toEqual(['perfil:antigo']);
  });
  it('e-mail com cadastro completo continua recusado', async () => {
    const { passos, chamadas } = montar({ criarConta: async () => { throw emUso; }, perfilExiste: async () => true });
    expect(await erroDe(cadastrarSemPerfilOrfao(passos))).toBe('em uso');
    expect(chamadas).toEqual(['saiu']);
  });
});

describe('excluir empreendimento exige confirmação', () => {
  const tela = arquivo('src/components/PoliciesView.tsx');
  it('o botão só abre a confirmação; a exclusão parte apenas dela', () => {
    expect(tela.includes('setExclusaoPendente({ id: activeProd.id, name: activeProd.name })')).toBe(true);
    expect(tela.split('onDeleteProduct(').length - 1).toBe(1);
    expect(tela.includes('onDeleteProduct(exclusaoPendente.id)')).toBe(true);
  });
  it('mostra o nome e avisa que é irreversível', () => {
    expect(tela.includes('Excluir o empreendimento "{exclusaoPendente.name}"?')).toBe(true);
    expect(tela.includes('irreversível no banco de dados')).toBe(true);
  });
});
