import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

// Fica na tela até a proposta ser gravada (ou a pessoa mudar de unidade): o toast some em segundos.
export const AvisoPropostaNaoSalva: React.FC<{ aviso: string | null; onTentarNovamente: () => void }> = ({ aviso, onTentarNovamente }) =>
  aviso ? createPortal(
    <div role="alert" className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm z-40 bg-rose-50 border border-rose-300 rounded-xl shadow-lg p-3 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <div className="space-y-2">
        <p className="text-xs font-semibold text-rose-800 leading-snug">{aviso}</p>
        <button type="button" onClick={onTentarNovamente} className="px-3 py-1.5 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer">
          Tentar salvar de novo
        </button>
      </div>
    </div>,
    document.body
  ) : null;
