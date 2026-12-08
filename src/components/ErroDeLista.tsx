import React from 'react';

// Falha ao consultar uma lista: diferente de "não há ninguém".
export const ErroDeLista: React.FC<{ mensagem: string; onTentarNovamente: () => void }> = ({ mensagem, onTentarNovamente }) => (
  <div role="alert" className="m-3 p-4 text-center space-y-2 rounded-xl border border-rose-200 bg-rose-50">
    <p className="text-xs font-semibold text-rose-800">{mensagem}</p>
    <button type="button" onClick={onTentarNovamente} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">
      Tentar novamente
    </button>
  </div>
);
