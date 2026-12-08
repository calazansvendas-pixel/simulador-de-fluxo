import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { lerPermissaoOuNull } from './leituraDePermissoes';
import { EstadoDosLiberados, filtrarProdutosLiberados, resolverEmpreendimentosLiberados } from './empreendimentosLiberados';
import { gravacaoDaPolitica, lerPoliticaDoBanco, situacaoDaPolitica } from './politicaDoEmpreendimento';

const arquivo = (caminho: string) => readFileSync(caminho, 'utf8');
const produtos = [{ id: 'a' }, { id: 'b' }];
const ids = (estado: EstadoDosLiberados, admin = false) => filtrarProdutosLiberados(produtos, estado, admin).map(p => p.id);

describe('PDF: permissão vinda do cache é rejeitada', () => {
  const doCache = (dados: unknown) => async () => ({ exists: () => dados !== undefined, data: () => dados, metadata: { fromCache: true } });

  it('configuração "tudo visível" em cache não libera a exportação', async () => {
    expect(await lerPermissaoOuNull(doCache({ mostrarValores: true }), d => d, {})).toBe(null);
  });
  it('as leituras da exportação vão ao servidor', () => {
    expect(arquivo('src/services/pdfPermissoesService.ts').includes("getDocFromServer(doc(db, 'pdf_export_settings_por_cargo'")).toBe(true);
    expect(arquivo('src/hooks/useExportacaoPdf.ts').includes('carregarConfiguracaoOuNull(cargo, condicao, true)')).toBe(true);
    expect(arquivo('src/services/telaVisibilidadeService.ts').includes('const ler = soDoServidor ? getDocFromServer : getDoc;')).toBe(true);
  });
});

describe('empreendimentos liberados: fail-closed', () => {
  it('carregando não libera nenhum', () => expect(ids({ status: 'carregando' })).toEqual([]));
  it('falha não libera nenhum', () => expect(ids({ status: 'falha' })).toEqual([]));
  it('lista confirmada filtra', () => expect(ids({ status: 'ok', ids: ['b'] })).toEqual(['b']));
  it('lista vazia confirmada não libera nenhum', () => expect(ids({ status: 'ok', ids: [] })).toEqual([]));
  it('sem restrição confirmada libera todos', () => expect(ids({ status: 'ok', ids: null })).toEqual(['a', 'b']));
  it('Administrador nunca é filtrado', () => expect(ids({ status: 'falha' }, true)).toEqual(['a', 'b']));

  const docs = (mapa: Record<string, Record<string, unknown>>) => async (id: string) => mapa[id] ?? null;

  it('falha de leitura do superior é propagada, não vira "sem restrição"', async () => {
    const lerPerfil = async (id: string) => {
      if (id === 'chefe') throw new Error('offline');
      return { empreendimentos_liberados: null, superior_id: 'chefe' };
    };
    let falhou = false;
    await resolverEmpreendimentosLiberados('eu', lerPerfil, docs({})).catch(() => { falhou = true; });
    expect(falhou).toBe(true);
  });
  it('herda a trava manual do superior', async () => {
    const perfis = docs({ eu: { superior_id: 'chefe' }, chefe: { empreendimentos_liberados: ['a'] } });
    expect(await resolverEmpreendimentosLiberados('eu', perfis, docs({}))).toEqual(['a']);
  });
  it('sem trava, vale o padrão do cargo do topo', async () => {
    const perfis = docs({ eu: { cargo: 'Corretor' } });
    expect(await resolverEmpreendimentosLiberados('eu', perfis, docs({ Corretor: { empreendimentos_liberados: ['b'] } }))).toEqual(['b']);
  });
  it('o App não usa mais "null" como estado inicial liberado', () => {
    expect(arquivo('src/App.tsx').includes(": { status: 'carregando' }")).toBe(true);
    expect(arquivo('src/services/authService.ts').includes('getDocFromServer(doc(db, colecao, id))')).toBe(true);
  });
});

describe('empreendimento sem política salva: simulação bloqueada', () => {
  it('sem conditions no banco: bloqueado e sem herdar condições', () => {
    const politica = lerPoliticaDoBanco({});
    expect(politica.conditions).toEqual([]);
    expect(situacaoDaPolitica(politica.politicaSalva, true)).toBe('sem-politica');
  });
  it('lista vazia no banco também bloqueia', () => {
    expect(lerPoliticaDoBanco({ conditions: [] }).politicaSalva).toBe(false);
  });
  it('rascunho (empreendimento novo ou gravação automática) continua bloqueado', () => {
    expect(lerPoliticaDoBanco({ conditions: [{ id: 'c' }], politica_pendente: true }).politicaSalva).toBe(false);
  });
  it('política já existente no banco libera', () => {
    expect(situacaoDaPolitica(lerPoliticaDoBanco({ conditions: [{ id: 'c' }] }).politicaSalva, true)).toBe('ok');
  });
  it('não confirmada fica bloqueada (carregando ou falha)', () => {
    expect(situacaoDaPolitica(undefined, false)).toBe('carregando');
    expect(situacaoDaPolitica(undefined, true)).toBe('nao-confirmada');
  });
  it('só "Salvar Alterações" publica a política', () => {
    expect(gravacaoDaPolitica(false, false)).toEqual({ gravar: true, politica_pendente: true });
    expect(gravacaoDaPolitica(false, true)).toEqual({ gravar: true, politica_pendente: false });
    expect(gravacaoDaPolitica(true, false)).toEqual({ gravar: true });
    expect(gravacaoDaPolitica(undefined, false)).toEqual({ gravar: false });
  });
  it('as telas usam a trava', () => {
    const app = arquivo('src/App.tsx');
    expect(app.includes('INITIAL_PRODUCTS[0]')).toBe(false);
    expect(app.includes("activeTab === 'details' && !bloqueioDaFicha")).toBe(true);
    expect(app.includes("activeTab === 'ficha-morar' && !bloqueioDaFicha")).toBe(true);
    expect(arquivo('src/components/SimulatorView.tsx').includes("situacao === 'ok' ? opcoesCondicao.find")).toBe(true);
    expect(arquivo('src/components/PoliciesView.tsx').includes('onSaveProductPolicy(updatedProd, true)')).toBe(true);
  });
});
