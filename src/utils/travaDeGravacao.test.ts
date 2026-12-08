import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { criarTravaDeGravacao } from './travaDeGravacao';

const pendente = () => {
  let resolver!: () => void;
  let rejeitar!: (e: Error) => void;
  const promessa = new Promise<void>((ok, falha) => { resolver = ok; rejeitar = falha; });
  return { promessa, resolver, rejeitar };
};

describe('trava de gravação', () => {
  it('recusa a segunda chamada enquanto a primeira está pendente', async () => {
    const trava = criarTravaDeGravacao();
    const envio = pendente();
    let gravacoes = 0;
    const gravar = () => { gravacoes++; return envio.promessa; };
    const primeira = trava.executar('Salvando...', gravar);
    expect(trava.executar('Salvando...', gravar)).toBe(null);
    expect(gravacoes).toBe(1);
    envio.resolver();
    await primeira;
    expect(trava.mensagem()).toBe(null);
    await trava.executar('Salvando...', gravar);
    expect(gravacoes).toBe(2);
  });

  it('o aviso de demora não libera a trava', async () => {
    const trava = criarTravaDeGravacao();
    const envio = pendente();
    let avisos = 0;
    const primeira = trava.executar('Salvando...', () => envio.promessa, { ms: 5, aoDemorar: () => { avisos++; trava.atualizar('Ainda enviando...'); } });
    await new Promise(r => setTimeout(r, 30));
    expect(avisos).toBe(1);
    expect(trava.mensagem()).toBe('Ainda enviando...');
    expect(trava.executar('Salvando...', async () => {})).toBe(null);
    envio.resolver();
    await primeira;
    expect(trava.mensagem()).toBe(null);
  });

  it('erro na gravação libera a trava', async () => {
    const trava = criarTravaDeGravacao();
    const envio = pendente();
    const primeira = trava.executar('Salvando...', () => envio.promessa)!;
    envio.rejeitar(new Error('sem permissão'));
    let falhou = false;
    await primeira.catch(() => { falhou = true; });
    expect(falhou).toBe(true);
    expect(trava.mensagem()).toBe(null);
  });

  it('a tela salva por dentro da trava', () => {
    const codigo = readFileSync('src/components/ImportTableView.tsx', 'utf8');
    const trava = codigo.indexOf('travaDaImportacao.executar(');
    expect(trava > 0 && trava < codigo.indexOf('imoveisService.substituirTabelaEmpreendimento(')).toBe(true);
  });
});
