import { describe, it, expect } from 'bun:test';
import { situacaoDaPolitica, semMarcaDePoliticaSalva, salvarPoliticaComAviso } from './politicaDoEmpreendimento';
import { bloqueioDaReabertura, EstadoDosLiberados, AVISO_LIBERADOS_FALHA, AVISO_LIBERADOS_CARREGANDO } from './empreendimentosLiberados';
import { inicioDoPosObra, vencimentoDasChaves } from './calculations';

const SUCESSO = '✓ Alterações salvas com sucesso!';

describe('M1 — marca de política salva guardada no navegador', () => {
  const doNavegador = JSON.parse('{"id":"a","name":"Colina","politicaSalva":true}') as { id: string; name: string; politicaSalva?: boolean };

  it('é descartada ao reabrir: bloqueia carregando e também se a leitura falhar', () => {
    const produto = semMarcaDePoliticaSalva(doNavegador);
    expect(produto.politicaSalva).toBe(undefined);
    expect(produto.name).toBe('Colina');
    expect(situacaoDaPolitica(produto.politicaSalva, false)).toBe('carregando');
    expect(situacaoDaPolitica(produto.politicaSalva, true)).toBe('nao-confirmada');
  });
});

describe('M2 — aviso do "Salvar Alterações"', () => {
  it('só avisa sucesso depois que a gravação responde', async () => {
    const avisos: string[] = [];
    let confirmar = (_: { success: boolean }) => {};
    const gravacao = new Promise<{ success: boolean }>(resolve => { confirmar = resolve; });
    const salvamento = salvarPoliticaComAviso(gravacao, m => avisos.push(m), 1000);
    await new Promise(r => setTimeout(r, 10));
    expect(avisos.length).toBe(0);
    confirmar({ success: true });
    expect(await salvamento).toBe(true);
    expect(avisos.join('|')).toBe(SUCESSO);
  });

  it('erro do banco, gravação rejeitada e falta de resposta geram um único aviso de falha', async () => {
    const casos: Promise<{ success: boolean; error?: string }>[] = [
      Promise.resolve({ success: false, error: 'sem permissão' }),
      Promise.reject(new Error('rede caiu')),
      new Promise(() => {})
    ];
    for (const gravacao of casos) {
      const avisos: string[] = [];
      expect(await salvarPoliticaComAviso(gravacao, m => avisos.push(m), 20)).toBe(false);
      expect(avisos.length).toBe(1);
      expect(avisos[0].startsWith('Falha ao salvar a política:')).toBe(true);
    }
  });
});

describe('M3 — reabrir simulação salva', () => {
  const emp = { id: 'b', name: 'Arvoredo' };
  const restrito: EstadoDosLiberados = { status: 'ok', ids: ['a'] };

  it('bloqueia o usuário restrito em empreendimento não liberado', () => {
    expect(bloqueioDaReabertura(emp, restrito, false)).toBe('Sem permissão: o empreendimento Arvoredo não está liberado para o seu usuário.');
    expect(bloqueioDaReabertura(emp, { status: 'ok', ids: [] }, false) !== null).toBe(true);
  });

  it('libera o que está na lista, quem não tem restrição e o Administrador', () => {
    expect(bloqueioDaReabertura({ id: 'a', name: 'Colina' }, restrito, false)).toBe(null);
    expect(bloqueioDaReabertura(emp, { status: 'ok', ids: null }, false)).toBe(null);
    expect(bloqueioDaReabertura(emp, restrito, true)).toBe(null);
  });

  it('sem a lista confirmada, não abre', () => {
    expect(bloqueioDaReabertura(emp, { status: 'carregando' }, false)).toBe(AVISO_LIBERADOS_CARREGANDO);
    expect(bloqueioDaReabertura(emp, { status: 'falha' }, false)).toBe(AVISO_LIBERADOS_FALHA);
  });
});

describe('M4 — início do Pós-Obra no Parcelamento Morar', () => {
  const hoje = '2026-12-08';

  it('com a entrega já passada, não começa antes da data-base', () => {
    expect(inicioDoPosObra('2026-03-31', hoje)).toBe(hoje);
    expect(inicioDoPosObra('2026-11-30', hoje)).toBe(hoje); // mês seguinte à entrega = mês vigente
    expect(inicioDoPosObra('2026-03-31', hoje)).toBe(vencimentoDasChaves('2026-03-31', 2, hoje));
  });

  it('com a entrega futura, segue no mês seguinte à entrega', () => {
    expect(inicioDoPosObra('2026-12-31', hoje)).toBe('2027-01-01');
    expect(inicioDoPosObra('2028-06-30', hoje)).toBe('2028-07-01');
    expect(inicioDoPosObra('', hoje)).toBe('');
  });
});
