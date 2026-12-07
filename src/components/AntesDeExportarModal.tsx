import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DadosCorretorPdf, validarDadosCorretor } from '../utils/dadosCorretorPdf';
import { mascararTelefoneBR } from '../utils/telefone';

interface AntesDeExportarModalProps {
  /** Valores iniciais (já preenchidos na ficha / perfil do corretor). */
  dadosIniciais: DadosCorretorPdf;
  /** Fecha sem exportar. */
  onCancelar: () => void;
  /** Confirma os 4 campos — valem SÓ para o PDF que vai ser gerado; nada é gravado no cadastro. */
  onContinuar: (dados: DadosCorretorPdf) => void;
}

const classeInput =
  'w-full rounded-xl border border-[#D5E6DA] bg-[#F0F7F2] px-3.5 py-2.5 text-sm font-semibold text-slate-900 ' +
  'placeholder:font-medium placeholder:text-slate-400 transition-colors focus:outline-none focus:border-[#006837] ' +
  'focus:bg-white focus:ring-2 focus:ring-[#006837]/15';
const classeRotulo = 'block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5';
const classeInputErro = ' !border-red-500 focus:!ring-red-500/15';
const classeErro = 'mt-1 text-[11px] font-semibold leading-snug text-red-600';

/**
 * Janela intermediária ao clicar em "PDF": confirma/edita imobiliária, corretor, e-mail e telefone que vão
 * no cabeçalho da ficha exportada. É um estado local da exportação — não altera o perfil do usuário.
 */
export const AntesDeExportarModal: React.FC<AntesDeExportarModalProps> = ({ dadosIniciais, onCancelar, onContinuar }) => {
  const [dados, setDados] = useState<DadosCorretorPdf>(dadosIniciais);
  const primeiroCampo = useRef<HTMLInputElement>(null);

  // O callback fica numa ref: o foco inicial e o listener de Esc rodam uma vez só, mesmo que a ficha re-renderize.
  const cancelarRef = useRef(onCancelar);
  cancelarRef.current = onCancelar;
  useEffect(() => {
    primeiroCampo.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelarRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const set = (campo: keyof DadosCorretorPdf, valor: string) => setDados(d => ({ ...d, [campo]: valor }));

  // O erro aparece depois que o corretor sai do campo ou tenta continuar, nunca no meio da primeira digitação.
  const [conferidos, setConferidos] = useState({ email: false, telefone: false });
  const erros = validarDadosCorretor(dados);
  const erroEmail = conferidos.email ? erros.email : undefined;
  const erroTelefone = conferidos.telefone ? erros.telefone : undefined;
  const campoEmail = useRef<HTMLInputElement>(null);
  const campoTelefone = useRef<HTMLInputElement>(null);

  const continuar = (e: React.FormEvent) => {
    e.preventDefault();
    if (erros.email || erros.telefone) {
      setConferidos({ email: true, telefone: true });
      (erros.email ? campoEmail : campoTelefone).current?.focus();
      return;
    }
    onContinuar(dados);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancelar(); }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="antes-exportar-titulo"
        noValidate
        onSubmit={continuar}
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#E5E8E6] bg-white shadow-xl"
      >
        <div className="shrink-0 border-b border-slate-100 px-5 pb-3.5 pt-4">
          <h2 id="antes-exportar-titulo" className="text-base font-bold text-slate-900">Antes de exportar</h2>
          <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-500">
            Confira os dados que aparecem no PDF. Alterações valem só para esta exportação.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
          <div>
            <label htmlFor="pdf-imobiliaria" className={classeRotulo}>Nome da imobiliária</label>
            <input
              ref={primeiroCampo}
              id="pdf-imobiliaria"
              type="text"
              value={dados.imobiliaria}
              onChange={(e) => set('imobiliaria', e.target.value)}
              placeholder="Nome da imobiliária (opcional)"
              autoComplete="off"
              className={classeInput}
            />
          </div>
          <div>
            <label htmlFor="pdf-corretor" className={classeRotulo}>Nome do corretor</label>
            <input
              id="pdf-corretor"
              type="text"
              value={dados.corretor}
              onChange={(e) => set('corretor', e.target.value)}
              placeholder="Nome do corretor"
              autoComplete="off"
              className={classeInput}
            />
          </div>
          <div>
            <label htmlFor="pdf-email" className={classeRotulo}>E-mail do corretor</label>
            <input
              ref={campoEmail}
              id="pdf-email"
              type="email"
              inputMode="email"
              value={dados.email}
              onChange={(e) => set('email', e.target.value)}
              onBlur={() => setConferidos(c => ({ ...c, email: true }))}
              placeholder="email@exemplo.com"
              autoComplete="off"
              aria-invalid={!!erroEmail}
              aria-describedby={erroEmail ? 'pdf-email-erro' : undefined}
              className={classeInput + (erroEmail ? classeInputErro : '')}
            />
            {erroEmail && <p id="pdf-email-erro" role="alert" className={classeErro}>{erroEmail}</p>}
          </div>
          <div>
            <label htmlFor="pdf-telefone" className={classeRotulo}>Telefone do corretor</label>
            <input
              ref={campoTelefone}
              id="pdf-telefone"
              type="tel"
              inputMode="tel"
              value={dados.telefone}
              onChange={(e) => set('telefone', mascararTelefoneBR(e.target.value))}
              onBlur={() => setConferidos(c => ({ ...c, telefone: true }))}
              placeholder="(00) 00000-0000"
              autoComplete="off"
              aria-invalid={!!erroTelefone}
              aria-describedby={erroTelefone ? 'pdf-telefone-erro' : undefined}
              className={classeInput + (erroTelefone ? classeInputErro : '')}
            />
            {erroTelefone && <p id="pdf-telefone-erro" role="alert" className={classeErro}>{erroTelefone}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onCancelar}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="cursor-pointer rounded-xl bg-[#006837] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00552d]"
          >
            Continuar
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
