import { useEffect, useRef, useState } from 'react';
import { pdfPermissoesService } from '../services/pdfPermissoesService';
import { telaVisibilidadeService } from '../services/telaVisibilidadeService';
import { Cargo, PdfConditionKind, PdfExportSettings, TelaVisibilitySettings } from '../types';

export const AVISO_FALHA_PERMISSOES_PDF =
  'Falha de conexão: não foi possível conferir as permissões do PDF. Verifique a internet e tente exportar novamente.';

interface PermissoesPdf {
  pdf: PdfExportSettings;
  tela?: TelaVisibilitySettings;
}

// Lê as permissões no momento de exportar (sempre atualizadas) e só libera a exportação se
// a leitura der certo. Em falha, avisa e não abre nada; clicar de novo tenta outra vez.
export function useExportacaoPdf({ cargo, condicao, incluirVisibilidadeDaTela, onLiberar, onShowToast }: {
  cargo: Cargo;
  condicao: PdfConditionKind;
  incluirVisibilidadeDaTela?: boolean; // o PDF do Sinal c/ Morar também depende da visibilidade na tela
  onLiberar: () => void;
  onShowToast?: (mensagem: string) => void;
}) {
  const [permissoesPdf, setPermissoesPdf] = useState<PermissoesPdf | null>(null);
  const conferindo = useRef(false);
  const pedidoAtual = useRef(0);

  // Trocou de condição ou saiu da ficha: descarta o que foi lido e o pedido em andamento.
  useEffect(() => {
    setPermissoesPdf(null);
    return () => { pedidoAtual.current++; conferindo.current = false; };
  }, [cargo, condicao]);

  const abrirExportacao = async () => {
    if (conferindo.current) return;
    conferindo.current = true;
    const pedido = ++pedidoAtual.current;
    const avisoDeEspera = setTimeout(() => onShowToast?.('Conferindo as permissões do PDF...'), 800);

    const [pdf, tela] = await Promise.all([
      pdfPermissoesService.carregarConfiguracaoParaExportar(cargo, condicao),
      incluirVisibilidadeDaTela ? telaVisibilidadeService.carregarConfiguracaoOuNull(cargo, condicao, true) : undefined
    ]);

    clearTimeout(avisoDeEspera);
    if (pedido !== pedidoAtual.current) return;
    conferindo.current = false;

    if (!pdf || tela === null) {
      setPermissoesPdf(null);
      onShowToast?.(AVISO_FALHA_PERMISSOES_PDF);
      return;
    }
    setPermissoesPdf({ pdf, tela });
    onLiberar();
  };

  return { permissoesPdf, abrirExportacao };
}
