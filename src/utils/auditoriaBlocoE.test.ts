import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { filtrarProdutosLiberados, resolverEmpreendimentosLiberados } from './empreendimentosLiberados';
import { excluirSemDeixarOrfaos } from './exclusaoComSubordinados';
import { DescontosDaFicha, desfazerDescontos } from './descontosDaFicha';
import { PmContexto, reequilibrarParcelamentoMorar } from './parcelamentoMorarRedistribuicao';
import { motivoSemUnidadeValida } from './unidadeValida';
import { comTravaDeImportacao, Trava, TransacaoDaTrava, VALIDADE_DA_TRAVA_MS } from './travaDeImportacao';
import { substituirTabela } from './substituicaoDeTabela';

const arquivo = (caminho: string) => readFileSync(caminho, 'utf8');
const erroDe = async (p: Promise<unknown>) => {
  try { await p; return ''; } catch (e) { return (e as Error).message; }
};

describe('ID-001: sem carga automática de exemplo', () => {
  const servico = arquivo('src/services/imoveisService.ts');
  const app = arquivo('src/App.tsx');

  it('a rotina de carga inicial não existe mais', () => {
    expect(servico.includes('inicializarBancoSeNecessario')).toBe(false);
    expect(app.includes('inicializarBancoSeNecessario')).toBe(false);
  });
  it('o serviço não conhece os dados de exemplo (banco vazio, cache ou offline)', () => {
    expect(servico.includes('INITIAL_PRODUCTS')).toBe(false);
    expect(servico.includes('2026-02-28')).toBe(false);
  });
  it('a listagem de empreendimentos lê do servidor e não grava nada', () => {
    const metodo = servico.slice(servico.indexOf('async listarEmpreendimentos()'), servico.indexOf('async sincronizarEmpreendimento('));
    expect(metodo.includes('getDocsFromServer')).toBe(true);
    expect(/setDoc|writeBatch|salvarUnidades/.test(metodo)).toBe(false);
  });
  it('não há migração do Amoras gravando a partir do cache do navegador', () => {
    expect(app.includes('migrarAmorasParaFirestore')).toBe(false);
    expect(app.includes('simulador_amoras_migrado_v1')).toBe(false);
    expect(servico.includes('salvarUnidadesLote')).toBe(false);
  });
});

describe('ID-002: superior excluído não libera tudo', () => {
  const docs = (mapa: Record<string, Record<string, unknown>>) => async (id: string) => mapa[id] ?? null;
  const produtos = [{ id: 'a' }, { id: 'b' }];

  it('superior que não existe mais bloqueia o subordinado', async () => {
    const ids = await resolverEmpreendimentosLiberados('eu', docs({ eu: { superior_id: 'sumiu' } }), docs({}));
    expect(ids).toEqual([]);
    expect(filtrarProdutosLiberados(produtos, { status: 'ok', ids }, false)).toEqual([]);
  });
  it('superior do superior excluído também bloqueia', async () => {
    const perfis = docs({ eu: { superior_id: 'chefe' }, chefe: { superior_id: 'sumiu' } });
    expect(await resolverEmpreendimentosLiberados('eu', perfis, docs({}))).toEqual([]);
  });
  it('trava manual própria continua valendo', async () => {
    const perfis = docs({ eu: { superior_id: 'sumiu', empreendimentos_liberados: ['a'] } });
    expect(await resolverEmpreendimentosLiberados('eu', perfis, docs({}))).toEqual(['a']);
  });

  const exclusao = (diretos: string[], falharEm?: string) => {
    const passos: string[] = [];
    return {
      passos,
      rodar: (novo?: string | null) => excluirSemDeixarOrfaos({
        listarDiretos: async () => diretos.map(id => ({ id, nome: id })),
        reatribuir: async (id, superior) => {
          if (id === falharEm) throw new Error('sem permissão');
          passos.push(`${id}->${superior}`);
        },
        excluir: async () => { passos.push('excluiu'); }
      }, novo)
    };
  };

  it('com subordinados e sem novo superior, não exclui', async () => {
    const e = exclusao(['ana']);
    expect((await erroDe(e.rodar())).includes('Reatribua')).toBe(true);
    expect(e.passos).toEqual([]);
  });
  it('reatribui antes de excluir', async () => {
    const e = exclusao(['ana', 'bia']);
    await e.rodar('diretor');
    expect(e.passos).toEqual(['ana->diretor', 'bia->diretor', 'excluiu']);
  });
  it('falha ao reatribuir mantém o superior', async () => {
    const e = exclusao(['ana', 'bia'], 'bia');
    await erroDe(e.rodar(null));
    expect(e.passos).toEqual(['ana->null']);
  });
  it('sem subordinados exclui direto', async () => {
    const e = exclusao([]);
    await e.rodar();
    expect(e.passos).toEqual(['excluiu']);
  });
});

describe('Parcelamento Morar: cancelar o destino desfaz o desconto', () => {
  const antes: DescontosDaFicha = { atoPremiado: false, construtora: false, cartaNaManga: 0, cartaNaMangaAtiva: false };

  // Tudo travado: ligar o desconto muda o total e não há onde pôr a diferença.
  const contexto = (d: DescontosDaFicha): PmContexto => ({
    blocos: [
      { chave: 'ato', valor: 10000, teto: Infinity, piso: 2000, travado: true },
      { chave: 'chaves', valor: 40000, teto: 60000, piso: 0, travado: true }
    ],
    totalPara: () => 50000 - (d.construtora ? 5000 : 0)
  });

  it('o desconto abre o modal e cancelar devolve o fluxo fechado', () => {
    const estado = { ...antes, construtora: true };
    expect(reequilibrarParcelamentoMorar(contexto(estado))?.tipo).toBe('modal');
    desfazerDescontos(antes, {
      atoPremiado: v => { estado.atoPremiado = v; },
      construtora: v => { estado.construtora = v; },
      cartaNaManga: v => { estado.cartaNaManga = v; },
      cartaNaMangaAtiva: v => { estado.cartaNaMangaAtiva = v; }
    });
    expect(estado).toEqual(antes);
    expect(reequilibrarParcelamentoMorar(contexto(estado))).toBe(null);
  });
  it('modal que não veio de desconto não mexe em nada', () => {
    let chamadas = 0;
    const conta = () => { chamadas++; };
    desfazerDescontos(undefined, { atoPremiado: conta, construtora: conta, cartaNaManga: conta, cartaNaMangaAtiva: conta });
    expect(chamadas).toBe(0);
  });
  it('a ficha usa o desfazer e não salva com o modal aberto', () => {
    const ficha = arquivo('src/components/DetailsView.tsx');
    expect(ficha.includes('onClick={pmCancelarDestino}')).toBe(true);
    expect(ficha.includes('e.target === e.currentTarget) pmCancelarDestino()')).toBe(true);
    expect(ficha.includes('if (!currentProd || motivoSemUnidade || pmDestinoPendente) return;')).toBe(true);
    expect(ficha.includes('if (!currentProd || motivoSemUnidade || pmDestinoPendente || !isSimulationComplete) return;')).toBe(true);
  });
});

describe('Salvar e PDF exigem unidade válida', () => {
  const ok = { tabelaVencida: false, tabelaFutura: false, carregando: false, unidadeEncontrada: true, preco: 200000 };

  it('libera com unidade, preço e tabela vigente', () => expect(motivoSemUnidadeValida(ok)).toBe(null));
  for (const [nome, falha] of [
    ['tabela vencida', { tabelaVencida: true }],
    ['tabela futura', { tabelaFutura: true }],
    ['unidades carregando', { carregando: true }],
    ['sem unidade', { unidadeEncontrada: false }],
    ['unidade sem preço', { preco: 0 }]
  ] as const) {
    it(`bloqueia: ${nome}`, () => expect(motivoSemUnidadeValida({ ...ok, ...falha }) !== null).toBe(true));
  }
  it('as duas fichas bloqueiam botões e salvamento automático', () => {
    const morar = arquivo('src/components/FichaMorar.tsx');
    expect(morar.includes('if (!currentProd || motivoSemUnidade) return;')).toBe(true);
    expect(morar.includes('if (!currentProd || motivoSemUnidade || !isSimulationComplete) return;')).toBe(true);
    expect(morar.includes('bloqueio={motivoSemUnidade}')).toBe(true);
    const barra = arquivo('src/components/FichaMorarActionBar.tsx');
    expect(barra.includes('disabled={isSavingSimulation || !!bloqueio}')).toBe(true);
    expect(barra.includes('disabled={!!bloqueio}')).toBe(true);
    const detalhes = arquivo('src/components/DetailsView.tsx');
    expect(detalhes.includes('disabled={isSavingSimulation || !!motivoSemUnidade}')).toBe(true);
    expect(detalhes.includes('disabled={!!motivoSemUnidade}')).toBe(true);
  });
});

describe('importação simultânea entre operadores', () => {
  const banco = () => {
    let trava: Trava | null = null;
    const transacao: TransacaoDaTrava = async decidir => {
      const { gravar, resultado } = decidir(trava);
      if (gravar !== undefined) trava = gravar;
      return resultado;
    };
    return { transacao, atual: () => trava };
  };
  const opcoes = (transacao: TransacaoDaTrava, token: string, agora = () => 1000) =>
    ({ transacao, token, operador: `${token}@x`, agora, descreverErro: (e: unknown) => (e as Error).message });

  it('o segundo operador é recusado e não grava', async () => {
    const b = banco();
    let gravou = false;
    let recusa = '';
    await comTravaDeImportacao(opcoes(b.transacao, 'ana'), async () => {
      recusa = await erroDe(comTravaDeImportacao(opcoes(b.transacao, 'bia'), async () => { gravou = true; }));
      expect(b.atual()?.token).toBe('ana');
    });
    expect(recusa.includes('em andamento (ana@x)')).toBe(true);
    expect(gravou).toBe(false);
    expect(b.atual()).toBe(null);
  });
  it('a reserva é liberada mesmo quando a gravação falha', async () => {
    const b = banco();
    await erroDe(comTravaDeImportacao(opcoes(b.transacao, 'ana'), async () => { throw new Error('cota'); }));
    expect(b.atual()).toBe(null);
  });
  it('reserva abandonada expira; quem a perdeu não grava nem apaga a nova', async () => {
    const b = banco();
    let relogio = 1000;
    let aviso = '';
    await comTravaDeImportacao(opcoes(b.transacao, 'ana', () => relogio), async renovar => {
      relogio += VALIDADE_DA_TRAVA_MS + 1;
      await b.transacao(() => ({ gravar: { token: 'bia', operador: 'bia', expira_em: relogio + 10 }, resultado: undefined }));
      aviso = await erroDe(renovar());
    });
    expect(aviso.includes('outro operador assumiu')).toBe(true);
    expect(b.atual()?.token).toBe('bia');
  });
  it('sem conseguir reservar, nada é gravado', async () => {
    let gravou = false;
    const semBanco: TransacaoDaTrava = async () => { throw new Error('sem conexão'); };
    const aviso = await erroDe(comTravaDeImportacao(opcoes(semBanco, 'ana'), async () => { gravou = true; }));
    expect(aviso.includes('Nada foi alterado')).toBe(true);
    expect(gravou).toBe(false);
  });
  it('falha depois de arquivar não diz "Nada foi alterado"', async () => {
    const aviso = await erroDe(substituirTabela({
      lerAtuais: async () => [],
      arquivar: async () => {},
      novas: [{ id: 'u', dados: {} }],
      empreendimento: { id: 'e', dados: {} },
      gravarLote: async () => { throw new Error('cota'); }
    }));
    expect(aviso.includes('Nada foi alterado')).toBe(false);
    expect(aviso.includes('Tabelas Arquivadas')).toBe(true);
  });
  it('o serviço reserva antes de substituir ou excluir, e as regras cobrem a coleção', () => {
    const servico = arquivo('src/services/imoveisService.ts');
    expect(servico.includes('reservarEmpreendimento(emp.id, renovar => substituirTabela({')).toBe(true);
    expect(servico.includes('await reservarEmpreendimento(empId, () => confirmarNoBanco(')).toBe(true);
    expect(arquivo('firestore.rules').includes('match /travas_importacao/{id}')).toBe(true);
  });
});
