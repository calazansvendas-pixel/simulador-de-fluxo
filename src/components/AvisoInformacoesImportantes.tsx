import React from 'react';

// Fonte única do aviso legal exibido nas fichas e nos PDFs de todas as condições.
const ESTILOS = {
  tela: 'bg-amber-50/60 p-3 rounded-xl border border-amber-200 text-xs text-amber-900 leading-relaxed text-justify shadow-sm',
  // Cor em rgba explícito e fonte menor para a captura do PDF (uma página A4).
  pdf: 'bg-[rgba(255,251,235,0.5)] p-2.5 rounded-xl border border-amber-200 text-[9.5px] text-amber-900 leading-relaxed text-justify mt-2',
};

export const AvisoInformacoesImportantes: React.FC<{ destino: keyof typeof ESTILOS }> = ({ destino }) => (
  <div className={ESTILOS[destino]}>
    <strong>Informações importantes:</strong> Estas informações referem-se apenas a uma simulação comercial e análise preliminar de crédito. As condições finais da operação e a efetivação dos resultados dependem de análise e aprovação formal junto ao agente financeiro e à construtora.
  </div>
);
