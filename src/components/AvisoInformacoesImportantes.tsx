import React from 'react';
import { calcularValidadeSimulacao } from '../utils/validadeSimulacao';

// Fonte única do aviso legal e da validade da simulação, exibidos nas fichas e nos PDFs de todas as condições.
const ESTILOS = {
  tela: 'bg-amber-50/60 p-3 rounded-xl border border-amber-200 text-xs text-amber-900 leading-relaxed text-justify shadow-sm',
  // Cor em rgba explícito e fonte menor para a captura do PDF (uma página A4).
  pdf: 'bg-[rgba(255,251,235,0.5)] p-2.5 rounded-xl border border-amber-200 text-[9.5px] text-amber-900 leading-relaxed text-justify mt-2',
};

interface Props {
  destino: keyof typeof ESTILOS;
  /** "Hoje é" do cabeçalho (YYYY-MM-DD). */
  dataReferencia: string | undefined;
  /** Data limite de validade cadastrada na política do empreendimento (YYYY-MM-DD). */
  dataLimite: string | undefined;
}

export const AvisoInformacoesImportantes: React.FC<Props> = ({ destino, dataReferencia, dataLimite }) => (
  <div className={ESTILOS[destino]}>
    <strong>Informações importantes:</strong> Estas informações referem-se apenas a uma simulação comercial e análise preliminar de crédito. As condições finais da operação e a efetivação dos resultados dependem de análise e aprovação formal junto ao agente financeiro e à construtora.
    <p className="mt-1 font-bold">Simulação válida até {calcularValidadeSimulacao(dataReferencia, dataLimite)}</p>
  </div>
);
