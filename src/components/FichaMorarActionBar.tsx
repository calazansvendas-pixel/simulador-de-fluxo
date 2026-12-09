import React from 'react';
import { ArrowLeft, KeyRound, Loader2, Phone, Printer, RotateCcw, Save } from 'lucide-react';
import { formatarTelefoneBR } from '../utils/telefone';

interface FichaMorarActionBarProps {
  clientName?: string;
  agency?: string;
  // Telefone do corretor (já salvo na simulação); exibido à direita, na mesma linha da Imobiliária.
  agencyPhone?: string;
  onLimpar: () => void;
  onSaveSimulation: () => void;
  isSavingSimulation: boolean;
  onOpenPdfExport: () => void;
  // Motivo que impede Salvar e PDF (sem unidade válida); null libera.
  bloqueio?: string | null;
  // Painel lateral estreito: cliente/imobiliária empilhados e botões em linha logo abaixo.
  vertical?: boolean;
  // Se informado (painel lateral), exibe o botão Voltar como primeiro dos botões de ação.
  onBack?: () => void;
  // Painel lateral: mês/ano da entrega das chaves (ex.: "Fev/2026"), no canto superior direito.
  entregaChaves?: string;
}

// Mesma altura/padding para os três botões (Salvar, PDF, Limpar) — só a cor
// muda entre eles. Ver FichaMorarTopBar para o cabeçalho de navegação.
const actionButtonClass = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shrink-0';

// Barra de Cliente/Imobiliária + ações (Salvar, PDF, Limpar), compartilhada
// por TODAS as variantes da Ficha Morar , agrupando
// os três botões à direita, lado a lado com o mesmo tamanho.
export const FichaMorarActionBar: React.FC<FichaMorarActionBarProps> = ({
  clientName,
  agency,
  agencyPhone,
  onLimpar,
  onSaveSimulation,
  isSavingSimulation,
  onOpenPdfExport,
  bloqueio,
  vertical = false,
  onBack,
  entregaChaves
}) => (
  <div className={vertical ? 'flex flex-col gap-2 border-b border-slate-100 pb-2 text-xs' : 'flex items-center justify-between border-b border-slate-100 pb-2 text-xs flex-wrap gap-2'}>
    <div className={vertical ? 'flex flex-col items-start gap-0.5 min-w-0 w-full' : 'flex items-center gap-3 flex-wrap min-w-0'}>
      {vertical ? (
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="text-slate-500 font-medium min-w-0">
            Cliente: <strong className="text-slate-900">{clientName || 'Cliente Não Informado'}</strong>
          </span>
          {entregaChaves && (
            <span
              id="badge-data-entrega-morar"
              className="shrink-0 text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 flex items-center gap-1"
              title="Entrega das chaves"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{entregaChaves}</span>
            </span>
          )}
        </div>
      ) : (
        <span className="text-slate-500 font-medium">
          Cliente: <strong className="text-slate-900">{clientName || 'Cliente Não Informado'}</strong>
        </span>
      )}
      {!vertical && <span className="text-slate-300">|</span>}
      {vertical ? (
        <div className="flex items-center justify-between gap-2 w-full mt-2.5">
          <span className="text-slate-500 font-medium min-w-0 truncate">
            Imobiliária: <strong className="text-slate-900">{agency?.trim() || 'Imobiliária Não Informada'}</strong>
          </span>
          {formatarTelefoneBR(agencyPhone) && (
            <span className="shrink-0 text-[11px] font-semibold text-slate-600 flex items-center gap-1 whitespace-nowrap" title="Telefone do corretor">
              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
              {formatarTelefoneBR(agencyPhone)}
            </span>
          )}
        </div>
      ) : (
        <>
          <span className="text-slate-500 font-medium">
            Imobiliária: <strong className="text-slate-900">{agency?.trim() || 'Imobiliária Não Informada'}</strong>
          </span>
          {formatarTelefoneBR(agencyPhone) && (
            <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1 whitespace-nowrap" title="Telefone do corretor">
              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
              {formatarTelefoneBR(agencyPhone)}
            </span>
          )}
        </>
      )}
    </div>
    <div className={vertical ? 'flex items-center gap-1.5 flex-wrap [&>button]:flex-1 [&>button]:justify-center' : 'flex items-center gap-1.5 shrink-0'}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className={`${actionButtonClass} bg-slate-100 hover:bg-slate-200 text-slate-700`}
          title="Voltar ao Simulador"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Voltar</span>
        </button>
      )}
      <button
        type="button"
        onClick={onSaveSimulation}
        disabled={isSavingSimulation || !!bloqueio}
        className={`${actionButtonClass} bg-emerald-50 hover:bg-emerald-100 text-emerald-700`}
        title={bloqueio || 'Salvar proposta/simulação no banco Firestore'}
      >
        {isSavingSimulation ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
        <span>{isSavingSimulation ? 'Salvando...' : 'Salvar'}</span>
      </button>
      <button
        type="button"
        onClick={onOpenPdfExport}
        disabled={!!bloqueio}
        className={`${actionButtonClass} bg-morar-50 hover:bg-morar-100 text-morar-700`}
        title={bloqueio || 'Exportar Ficha Morar em PDF / Imprimir'}
      >
        <Printer className="w-3 h-3" />
        <span>PDF</span>
      </button>
      <button
        type="button"
        onClick={onLimpar}
        className={`${actionButtonClass} bg-slate-100 hover:bg-slate-200 text-slate-600`}
        title="Limpar Ficha Morar"
      >
        <RotateCcw className="w-3 h-3 text-morar-600" />
        <span>Limpar</span>
      </button>
    </div>
  </div>
);
