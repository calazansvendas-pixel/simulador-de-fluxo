import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { DocumentoDePermissao, lerPermissaoOuNull } from './leituraDePermissoes';

const tudoVisivel = { mostrarValores: true, mostrarBloco1: true };
const restrito = { mostrarValores: false, mostrarBloco1: false };

const documento = (dados: unknown, fromCache = false): DocumentoDePermissao => ({
  exists: () => dados !== undefined,
  data: () => dados,
  metadata: { fromCache }
});

const ler = (leitura: () => Promise<DocumentoDePermissao>, ms?: number) =>
  lerPermissaoOuNull(leitura, d => d as typeof tudoVisivel, tudoVisivel, ms);

describe('permissões do PDF: falha de leitura nunca libera os campos', () => {
  it('erro de rede/offline devolve null', async () => {
    expect(await ler(() => Promise.reject(new Error('unavailable: client is offline')))).toBe(null);
  });
  it('permissão negada devolve null', async () => {
    expect(await ler(() => Promise.reject(new Error('permission-denied')))).toBe(null);
  });
  it('leitura que não responde estoura o tempo limite e devolve null', async () => {
    expect(await ler(() => new Promise(() => {}), 20)).toBe(null);
  });
  it('"não existe" vindo só do cache local é incerto e devolve null', async () => {
    expect(await ler(async () => documento(undefined, true))).toBe(null);
  });
});

describe('permissões do PDF: leitura bem-sucedida', () => {
  it('aplica a restrição cadastrada', async () => {
    expect(await ler(async () => documento(restrito))).toEqual(restrito);
  });
  it('configuração que só está no cache não é aceita (pode estar desatualizada)', async () => {
    expect(await ler(async () => documento(restrito, true))).toBe(null);
  });
  it('sem configuração confirmada pelo servidor, usa o padrão', async () => {
    expect(await ler(async () => documento(undefined))).toEqual(tudoVisivel);
  });
});

describe('ligação com o service e as fichas', () => {
  const arquivo = (caminho: string) => readFileSync(caminho, 'utf8');

  it('o service de PDF lê pela função fail-closed', () => {
    const service = arquivo('src/services/pdfPermissoesService.ts');
    const metodo = service.slice(service.indexOf('async carregarConfiguracaoParaExportar'), service.indexOf('async carregarTodasAsConfiguracoes'));
    expect(metodo.includes('return lerPermissaoOuNull(')).toBe(true);
    expect(metodo.includes('catch')).toBe(false);
  });

  it('nenhuma ficha começa com o PDF "tudo visível" nem abre a exportação sem conferir', () => {
    for (const ficha of ['src/components/DetailsView.tsx', 'src/components/FichaMorar.tsx']) {
      const tela = arquivo(ficha);
      expect(tela.includes('DEFAULT_PDF_EXPORT_SETTINGS')).toBe(false);
      expect(tela.includes('useExportacaoPdf')).toBe(true);
      expect(tela.split('setIsAntesExportarOpen(true)').length - 1).toBe(1); // só o onLiberar
    }
  });
});
