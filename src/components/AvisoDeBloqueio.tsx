import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface AvisoDeBloqueioProps {
  titulo: string;
  texto: string;
  onVoltar: () => void;
  onTentarNovamente?: () => void;
  onAbrirPoliticas?: () => void;
}

// Mostrado no lugar da ficha de cálculo quando a simulação não pode ser feita.
export const AvisoDeBloqueio: React.FC<AvisoDeBloqueioProps> = ({ titulo, texto, onVoltar, onTentarNovamente, onAbrirPoliticas }) => (
  <div role="alert" className="max-w-lg mx-auto mt-10 bg-white border border-amber-300 rounded-2xl p-6 shadow-sm text-center space-y-3">
    <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
    <h2 className="text-sm font-bold text-slate-900">{titulo}</h2>
    <p className="text-xs font-medium text-slate-600">{texto}</p>
    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
      <button type="button" onClick={onVoltar} className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">
        Voltar ao simulador
      </button>
      {onTentarNovamente && (
        <button type="button" onClick={onTentarNovamente} className="px-4 py-2 text-xs font-semibold rounded-lg bg-morar-600 hover:bg-morar-700 text-white cursor-pointer">
          Tentar novamente
        </button>
      )}
      {onAbrirPoliticas && (
        <button type="button" onClick={onAbrirPoliticas} className="px-4 py-2 text-xs font-semibold rounded-lg bg-morar-600 hover:bg-morar-700 text-white cursor-pointer">
          Configurar política
        </button>
      )}
    </div>
  </div>
);
