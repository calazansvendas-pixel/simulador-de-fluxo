import React, { useState, Suspense, lazy } from 'react';
import { X, ListChecks } from 'lucide-react';
import { ActiveTab, CommercialCondition, PerfilUsuario, Product, SelectedUnit, SimulacaoReaberta, SimulationData, TableInfo } from './types';
import type { SavedSimulationRecord } from './components/SavedSimulationsView';
import { INITIAL_PRODUCTS } from './data/initialProducts';
import { tabelaSemUnidades } from './utils/unidadesDoBanco';
import { ensureProductConditions, getConditionKind, ConditionKind } from './utils/calculations';
import { getTodayLocalISO, addMonthsLocalISO } from './utils/formatters';
import { hojeEmSaoPaulo } from './utils/validadeSimulacao';
import {
  EstadoDosLiberados,
  filtrarProdutosLiberados,
  bloqueioDaReabertura,
  AVISO_LIBERADOS_CARREGANDO,
  AVISO_LIBERADOS_FALHA
} from './utils/empreendimentosLiberados';
import { lerPoliticaDoBanco, situacaoDaPolitica, gravacaoDaPolitica, semMarcaDePoliticaSalva, AVISOS_DA_POLITICA } from './utils/politicaDoEmpreendimento';
import { AvisoDeBloqueio } from './components/AvisoDeBloqueio';
import { TELAS_APP } from './config/telasApp';

import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { SimulatorView } from './components/SimulatorView';
import { AdminPanelView } from './components/AdminPanelView';
import { imoveisService } from './services/imoveisService';
import { authService } from './services/authService';

// Telas carregadas sob demanda: evitam colocar recharts, jsPDF, html2canvas-pro
// e xlsx no bundle inicial quando o usuário só precisa do Simulador.
const DetailsView = lazy(() => import('./components/DetailsView').then(m => ({ default: m.DetailsView })));
const FichaMorar = lazy(() => import('./components/FichaMorar').then(m => ({ default: m.FichaMorar })));
const PoliciesView = lazy(() => import('./components/PoliciesView').then(m => ({ default: m.PoliciesView })));
const ImportTableView = lazy(() => import('./components/ImportTableView').then(m => ({ default: m.ImportTableView })));
const NewProductModal = lazy(() => import('./components/NewProductModal').then(m => ({ default: m.NewProductModal })));
const SavedSimulationsView = lazy(() => import('./components/SavedSimulationsView').then(m => ({ default: m.SavedSimulationsView })));
const PdfExportSettingsView = lazy(() => import('./components/PdfExportSettingsView').then(m => ({ default: m.PdfExportSettingsView })));
const TelaVisibilitySettingsView = lazy(() => import('./components/TelaVisibilitySettingsView').then(m => ({ default: m.TelaVisibilitySettingsView })));

const ViewLoadingFallback = () => (
  <div className="flex items-center justify-center py-24 text-sm text-slate-400">
    Carregando...
  </div>
);

// O "Colina das Amoras" foi cadastrado originalmente com o id 'amoras', que não é um
// UUID válido — a coleção `empreendimentos` do Firestore exige UUID como id do documento,
// então esse empreendimento nunca conseguiu sincronizar (nem a tabela de unidades, nem
// a política de crédito). AMORAS_ID é o novo id compatível; qualquer produto carregado
// com o id legado é migrado automaticamente para AMORAS_ID, preservando toda a política
// e a tabela já configuradas (ver migração logo abaixo, no useEffect de sincronização).
const AMORAS_LEGACY_ID = 'amoras';
const AMORAS_ID = '22222222-2222-2222-2222-222222222222';
const AMORAS_MIGRATION_FLAG = 'simulador_amoras_migrado_v1';

interface AppProps {
  perfil: PerfilUsuario;
  onSair: () => void;
}

export default function App({ perfil, onSair }: AppProps) {
  const ehAdministrador = perfil.cargo === 'Administrador';
  // O Administrador também respeita as telas que ele mesmo configurou para o próprio perfil
  // (para despoluir o menu). O Painel do Administrador fica sempre liberado para ele, e um perfil
  // sem telas gravadas (nunca configurado) continua vendo tudo.
  const telasLiberadas = ehAdministrador
    ? (perfil.telasLiberadas && perfil.telasLiberadas.length > 0
        ? Array.from(new Set([...perfil.telasLiberadas, 'admin-panel']))
        : undefined)
    : perfil.telasLiberadas;
  // Controle independente de telasLiberadas — filtra o dropdown "Selecionar
  // Condição" do Simulador (ver SimulatorView.tsx), não o menu lateral.
  const condicoesLiberadas = ehAdministrador ? undefined : perfil.condicoesLiberadas;

  // Empreendimentos que este usuário pode ver/usar nas simulações, resolvidos pela
  // hierarquia (ver utils/empreendimentosLiberados.ts). Enquanto a consulta não for
  // confirmada pelo servidor, nenhum é liberado. Buscado após o login (e de novo em
  // "Tentar novamente") — o Administrador nunca é filtrado, como nas telas liberadas.
  const [estadoLiberados, setEstadoLiberados] = useState<EstadoDosLiberados>(
    ehAdministrador ? { status: 'ok', ids: null } : { status: 'carregando' }
  );
  const [tentativaLiberados, setTentativaLiberados] = useState<number>(0);
  const recarregarLiberados = () => setTentativaLiberados(n => n + 1);
  React.useEffect(() => {
    if (ehAdministrador) {
      setEstadoLiberados({ status: 'ok', ids: null });
      return;
    }
    let atual = true;
    setEstadoLiberados({ status: 'carregando' });
    authService.empreendimentosLiberadosEfetivos(perfil.id).then(
      ids => { if (atual) setEstadoLiberados({ status: 'ok', ids }); },
      erro => {
        console.warn('Falha ao conferir os empreendimentos liberados:', erro);
        if (atual) setEstadoLiberados({ status: 'falha' });
      }
    );
    return () => { atual = false; };
  }, [perfil.id, ehAdministrador, tentativaLiberados]);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (telasLiberadas && telasLiberadas.length > 0 && !telasLiberadas.includes('simulator')) {
      const primeiraTelaPermitida = TELAS_APP.find(t => telasLiberadas.includes(t.key));
      if (primeiraTelaPermitida) return primeiraTelaPermitida.tab;
    }
    return 'simulator';
  });
  // Segunda página (cálculo do fluxo): sem Sidebar; cada ficha traz o próprio painel lateral.
  const isTelaCalculo = activeTab === 'ficha-morar' || activeTab === 'details';
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  // Gaveta do menu lateral em telas pequenas (abaixo de md) — independente de
  // isSidebarCollapsed, que só controla a largura (ícone x completo) do menu
  // estático em telas médias/grandes. Ver Sidebar.tsx.
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  // "Hoje é": só Administrador/proprietário altera; para os demais é sempre a data real de hoje.
  const podeEditarData = ehAdministrador || perfil.proprietario;
  const [dataEscolhida, setDataEscolhida] = useState<string | null>(null);
  const currentDate = (podeEditarData ? dataEscolhida : null) ?? hojeEmSaoPaulo();

  // Sinaliza se ESTE carregamento remapeou um produto do id legado 'amoras' para
  // AMORAS_ID — só nesse caso existe uma migração real a empurrar para o Firestore.
  // Um navegador novo (sem dado legado, já usando AMORAS_ID vindo de INITIAL_PRODUCTS)
  // não deve disparar esse push: a política dele ainda é só o padrão de fábrica, e
  // empurrá-la incondicionalmente correria o risco de sobrescrever no Firestore a
  // política real que outro navegador (o do admin) já tenha migrado.
  const migratedAmorasRef = React.useRef(false);

  // Products state with localStorage persistence
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem('simulador_products_data');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(semMarcaDePoliticaSalva).map((p: Product) => {
            if (p.id === AMORAS_LEGACY_ID) {
              migratedAmorasRef.current = true;
              return { ...p, id: AMORAS_ID };
            }
            return p;
          });
        }
      }
    } catch (e) {
      console.error("Erro ao carregar produtos do localStorage:", e);
    }
    return INITIAL_PRODUCTS;
  });

  // Referência sempre atualizada de products, para uso dentro do listener de sincronização
  // (que é registrado uma única vez e não pode depender de uma closure desatualizada de products).
  // Vira true quando a primeira sincronização com o Firestore (empreendimentos + tabelas de
  // unidades) termina, com sucesso ou não. Até lá as telas de simulação não podem concluir que
  // "a tabela não foi importada" — senão o aviso amarelo pisca antes dos dados chegarem.
  const [tabelasCarregadas, setTabelasCarregadas] = useState<boolean>(false);

  const productsRef = React.useRef(products);
  React.useEffect(() => {
    productsRef.current = products;
  }, [products]);

  React.useEffect(() => {
    // Inicialização do Banco de Dados (Seed Inicial) e Sincronização Completa
    const syncFromFirestore = async () => {
      try {
        await imoveisService.inicializarBancoSeNecessario();

        const dbEmps = await imoveisService.listarEmpreendimentos();
        if (dbEmps && Array.isArray(dbEmps) && dbEmps.length > 0 && 'nome' in dbEmps[0]) {
          // Para cada empreendimento, busca as unidades mais recentes no Firestore
          const updatedFromDb = await Promise.all(dbEmps.map(async (dbEmp: any) => {
            // Empreendimento desconhecido neste navegador começa em branco (nunca com os dados de outro).
            const existing: Product = productsRef.current.find(p => p.id === dbEmp.id)
              || INITIAL_PRODUCTS.find(p => p.id === dbEmp.id)
              || { id: dbEmp.id, name: dbEmp.nome, isFeatured: false, conditions: [], tableInfo: tabelaSemUnidades() };

            let currentTableInfo = existing.tableInfo;
            try {
              const units = await imoveisService.listarUnidadesPorEmpreendimento(dbEmp.id);
              if (units && units.length > 0) {
                const rows = imoveisService.converterUnidadesParaLinhas(units);
                // Vigência e nome do arquivo vêm do Firestore quando já sincronizados por
                // quem importou (ver ImportTableView.tsx) — sem isso, cada navegador
                // ficava com seu próprio default local ("+3 meses a partir de agora"),
                // então a mesma tabela podia parecer vigente para uns e vencida para
                // outros, dependendo de quando cada um abriu o app pela primeira vez.
                currentTableInfo = {
                  validFrom: dbEmp.tabela_valid_from || existing.tableInfo?.validFrom || getTodayLocalISO(),
                  validTo: dbEmp.tabela_valid_to || existing.tableInfo?.validTo || addMonthsLocalISO(getTodayLocalISO(), 3),
                  fileName: dbEmp.tabela_file_name || existing.tableInfo?.fileName || `tabela_${dbEmp.id}.xlsx`,
                  headers: existing.tableInfo?.headers || ['Fase', 'TORRE', 'UNIDADE', 'ÁREA PRIVATIVA M² - APTO', 'ÁREA QUINTAL M²', 'TIPOLOGIA', 'AVALIAÇÃO', 'PREÇO', 'ITBI + Registro 1º Imóvel', 'ITBI + Registro 2º Imóvel'],
                  rows: rows,
                  active: true
                };
              } else if (!(dbEmp.id === AMORAS_ID && migratedAmorasRef.current && !localStorage.getItem(AMORAS_MIGRATION_FLAG))) {
                // O banco confirmou que não há unidades: nada de tabela de exemplo nem de cópia local antiga.
                // (Exceção: a migração do Amoras ainda precisa das linhas locais para enviar ao banco.)
                currentTableInfo = tabelaSemUnidades();
              }
            } catch (e) {
              console.warn(`Aviso ao buscar unidades para ${dbEmp.nome}:`, e);
            }

            // A política de crédito (conditions) e o destaque (is_featured) vêm do
            // Firestore quando já foram sincronizados por algum usuário — assim todo
            // mundo que abre o link vê a mesma política, em vez de cada navegador
            // ficar com a sua própria cópia local desatualizada.
            const politica = lerPoliticaDoBanco(dbEmp);

            return {
              ...existing,
              id: dbEmp.id,
              name: dbEmp.nome,
              deliveryDatePhase1: dbEmp.delivery_date_phase1 || existing.deliveryDatePhase1,
              deliveryDatePhase2: dbEmp.delivery_date_phase2 || existing.deliveryDatePhase2,
              isFeatured: dbEmp.is_featured !== undefined && dbEmp.is_featured !== null ? dbEmp.is_featured : existing.isFeatured,
              conditions: politica.conditions,
              politicaSalva: politica.politicaSalva,
              // null no banco = data limite apagada; campo ausente = nunca foi cadastrada.
              dataLimiteValidade: dbEmp.data_limite_validade !== undefined ? (dbEmp.data_limite_validade || '') : existing.dataLimiteValidade,
              tableInfo: currentTableInfo
            };
          }));

          // Mescla com o estado atual em vez de substituir: preserva empreendimentos que
          // só existem localmente (ex.: recém-criados e ainda não sincronizados no Firestore).
          // Mas um id com formato UUID É rastreável no Firestore — se ele não aparece mais em
          // dbEmps, foi excluído por alguém (não apenas "ainda não sincronizado"), então não
          // deve ser preservado, senão um empreendimento apagado "voltaria" para sempre em
          // qualquer navegador que já tivesse essa cópia salva localmente.
          const dbIds = new Set(updatedFromDb.map(p => p.id));
          const isUUID = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
          const localOnly = productsRef.current.filter(p => !dbIds.has(p.id) && !isUUID(p.id));
          setProducts([...updatedFromDb, ...localOnly]);
        }
      } catch (err) {
        console.warn('Sincronização com Firestore usando fallback local:', err);
      } finally {
        setTabelasCarregadas(true);
      }
    };

    syncFromFirestore();

    window.addEventListener('tabela_atualizada', syncFromFirestore);
    return () => {
      window.removeEventListener('tabela_atualizada', syncFromFirestore);
    };
  }, []);

  // Migração única do "Colina das Amoras" (id legado 'amoras', incompatível com UUID) para
  // o novo AMORAS_ID: o id já foi trocado no estado local (ver useState de `products` acima);
  // aqui só falta empurrar a política de crédito e a tabela de unidades — que nunca tinham
  // chegado ao Firestore por causa do id antigo — para que o empreendimento fique visível
  // para todos os usuários, com tudo que já estava configurado preservado.
  React.useEffect(() => {
    if (!migratedAmorasRef.current) return;
    if (localStorage.getItem(AMORAS_MIGRATION_FLAG)) return;

    const amoras = productsRef.current.find(p => p.id === AMORAS_ID);
    if (!amoras) {
      localStorage.setItem(AMORAS_MIGRATION_FLAG, '1');
      return;
    }

    const migrarAmorasParaFirestore = async () => {
      try {
        const empResult = await imoveisService.sincronizarEmpreendimento({
          id: amoras.id,
          nome: amoras.name,
          delivery_date_phase1: amoras.deliveryDatePhase1 || amoras.deliveryDate,
          delivery_date_phase2: amoras.deliveryDatePhase2,
          conditions: amoras.conditions,
          is_featured: amoras.isFeatured || false
        });
        if (!empResult.success) {
          throw new Error(empResult.error || 'Falha ao sincronizar empreendimento');
        }

        const rows = amoras.tableInfo?.rows || [];
        if (rows.length > 0) {
          const unidades = imoveisService.converterLinhasParaUnidades(amoras.id, rows);
          if (unidades.length > 0) {
            const unitsResult = await imoveisService.salvarUnidadesLote(amoras.id, unidades);
            if (!unitsResult.success) {
              throw new Error(unitsResult.error || 'Falha ao sincronizar unidades');
            }
          }
        }

        // Só marca como concluída depois que ambos os envios foram confirmados — uma
        // falha real (rede indisponível etc.) deixa a flag em aberto para tentar de
        // novo no próximo carregamento, em vez de desistir silenciosamente.
        localStorage.setItem(AMORAS_MIGRATION_FLAG, '1');
        console.log('Migração do Colina das Amoras para o Firestore concluída com sucesso.');
      } catch (e) {
        console.warn('Aviso: falha ao migrar Colina das Amoras para o Firestore. Será tentado novamente no próximo carregamento do app.', e);
      }
    };

    migrarAmorasParaFirestore();
  }, []);

  // Persist products on change
  React.useEffect(() => {
    try {
      localStorage.setItem('simulador_products_data', JSON.stringify(products));
    } catch (e) {
      console.error("Erro ao salvar produtos no localStorage:", e);
    }
  }, [products]);

  // Lista de produtos efetivamente liberada para este usuário simular — usada só
  // no Simulador e nos seletores de empreendimento das fichas de análise. Telas
  // de gestão (Políticas & Empreendimentos, Importar Tabela, Painel do Administrador)
  // continuam recebendo `products` (a lista completa), sem esse filtro.
  const produtosLiberados = React.useMemo(
    () => filtrarProdutosLiberados(products, estadoLiberados, ehAdministrador),
    [products, estadoLiberados, ehAdministrador]
  );

  // Keep activeAnalysisProduct and activeAnalysisCondition in sync with products state
  React.useEffect(() => {
    if (activeAnalysisProduct) {
      const updated = products.find(p => p.id === activeAnalysisProduct.id);
      if (updated) {
        setActiveAnalysisProduct(updated);
        if (activeAnalysisCondition) {
          const updatedCond = (updated.conditions || []).find(c => c.id === activeAnalysisCondition.id);
          if (updatedCond) {
            setActiveAnalysisCondition(updatedCond);
          }
        }
      }
    }
  }, [products]);

  // Simulation form data state
  // Valor inicial de "Imobiliária / Corretor": dados do usuário logado (editável).
  const agenciaPadrao = [perfil.imobiliaria, perfil.nomeCompleto].map(v => v?.trim()).filter(Boolean).join(' / ');
  const [simulationData, setSimulationData] = useState<SimulationData>({
    agency: agenciaPadrao,
    agencyPhone: perfil.telefone || '',
    corretorEmail: perfil.email || '',
    clientName: '',
    income: null,
    subsidy: null,
    fgts: null,
    financing: null,
    finPercent: 0.8,
    isFirstHome: true
  });

  // Selected condition per product on Screen 1
  const [selectedConditions, setSelectedConditions] = useState<Record<string, string>>({});

  // Active product & condition selected for Screen 2 (Ficha de Análise)
  const [activeAnalysisProduct, setActiveAnalysisProduct] = useState<Product | null>(null);
  const [activeAnalysisCondition, setActiveAnalysisCondition] = useState<CommercialCondition | null>(null);

  // Selected Torre & Unidade stored per product ID
  const [selectedUnits, setSelectedUnits] = useState<Record<string, SelectedUnit>>({});
  // Simulação salva reaberta, aguardando a ficha aplicar o snapshot (consumida uma vez — ver onSimulacaoReabertaConsumida).
  const [simulacaoReaberta, setSimulacaoReaberta] = useState<SimulacaoReaberta | null>(null);

  // Active product ID for Screen 3 (Policies) and Screen 4 (Import Table)
  const [activePolicyProductId, setActivePolicyProductId] = useState<string>(AMORAS_ID);
  const [activeImportProductId, setActiveImportProductId] = useState<string>(AMORAS_ID);

  // Toast notification state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState<boolean>(false);

  // Seletor de condição comercial exibido quando o empreendimento ativo tem
  // mais de uma condição no mesmo grupo do menu lateral (ver
  // handleSidebarTabSelect).
  const [conditionPicker, setConditionPicker] = useState<{
    tab: ActiveTab;
    product: Product;
    candidates: CommercialCondition[];
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Avisa a ficha aberta para redefinir o card Fluxo de Entrada, mesmo sem torre/unidade selecionada.
  const [reinicioSimulacao, setReinicioSimulacao] = useState<number>(0);

  const handleResetAll = () => {
    setReinicioSimulacao(n => n + 1);
    // Redefinição completa do Formulário de Simulação, condições e seletores de Torre e Unidade
    setSimulationData({
      agency: agenciaPadrao,
      agencyPhone: perfil.telefone || '',
      corretorEmail: perfil.email || '',
      clientName: '',
      income: null,
      subsidy: null,
      fgts: null,
      financing: null,
      finPercent: 0.8,
      isFirstHome: true
    });
    setSelectedConditions({});
    setSelectedUnits({});
    showToast('Nova simulação iniciada. Todos os campos, cálculos e seleções foram redefinidos.');
  };

  // Helper function to check if condition routes to the Ficha Morar screen.
  // "Parcelamento Morar" também tem "morar" no nome, mas usa a tela de
  // "Sinal c/ Banco Direto" (getConditionKind já trata esse caso à parte).
  // "Sinal c/ Morar (Comissão Apartada)" usa a MESMA Ficha Morar, só com a
  // comissão separada do fluxo de Ato — por isso também conta aqui.
  const isMorarCondition = (condName: string): boolean => {
    const kind = getConditionKind(condName);
    return kind === 'sinal-morar' || kind === 'sinal-morar-comissao-apartada';
  };

  const handleSelectCondition = (productId: string, conditionId: string) => {
    setSelectedConditions(prev => ({ ...prev, [productId]: conditionId }));
  };

  // Botão "Voltar" das fichas: encerra o atendimento e devolve os dois controles de perfil da aprovação ao
  // padrão, para o próximo cliente. Avançar respeita o que for marcado na tela inicial.
  const handleVoltarAoSimulador = () => {
    setSimulationData(prev => ({ ...prev, finPercent: 0.8, isFirstHome: true }));
    setActiveTab('simulator');
  };

  // `targetTab` vem de SimulatorView já resolvido (ver CONDICOES_APP em
  // config/telasApp.ts) para as opções liberadas no dropdown "Selecionar Condição" —
  // sem ele, cai no roteamento automático de sempre (por isComissaoApartada/kind).
  const handleAdvanceToDetails = (prod: Product, conditionId: string, targetTab?: ActiveTab) => {
    const prodWithConds = ensureProductConditions({ ...prod });
    const cond = prodWithConds.conditions.find(c => c.id === conditionId) || prodWithConds.conditions[0];

    setActiveAnalysisProduct(prodWithConds);
    setActiveAnalysisCondition(cond);

    // Reseta a seleção ativa da unidade ao avançar da tela 1 para a ficha
    setSelectedUnits(prev => ({
      ...prev,
      [prodWithConds.id]: { torre: '', unidade: '' }
    }));

    if (targetTab) {
      setActiveTab(targetTab);
    } else if (cond && isMorarCondition(cond.name)) {
      // Roteamento inteligente baseado na condição selecionada
      setActiveTab('ficha-morar');
    } else {
      setActiveTab('details');
    }
    window.scrollTo(0, 0);
  };

  // Reabre uma simulação salva (tela "Simulações Salvas") na ficha correspondente,
  // pré-preenchendo os dados do cliente e a torre/unidade que estavam selecionadas.
  // Os valores manuais que o corretor tenha digitado na hora (Ato, ITBI no Ato, etc.)
  // não são restaurados — a ficha recalcula os valores sugeridos a partir dos dados
  // do cliente, prontos para ajuste.
  const handleEditSimulation = (sim: SavedSimulationRecord) => {
    const dados = sim.dados || {};
    if (estadoLiberados.status !== 'ok') {
      showToast(estadoLiberados.status === 'falha' ? AVISO_LIBERADOS_FALHA : AVISO_LIBERADOS_CARREGANDO);
      return;
    }
    const alvo = products.find(p => p.id === (dados.empreendimento_id || sim.empreendimento_id));
    if (alvo) {
      const bloqueio = bloqueioDaReabertura(alvo, estadoLiberados, ehAdministrador);
      if (bloqueio) {
        showToast(bloqueio);
        return;
      }
      const situacao = situacaoDaPolitica(alvo.politicaSalva, tabelasCarregadas);
      if (situacao !== 'ok') {
        showToast(`${AVISOS_DA_POLITICA[situacao].titulo}: ${alvo.name}.`);
        return;
      }
    }
    // Hidratação completa: o snapshot da negociação (Ato, ITBI, descontos, à vista, séries, overrides do
    // Parcelamento Morar...) vai para a ficha, que o aplica depois de montar torre/unidade/condição. Registro
    // de outro usuário (ex.: gerente abrindo a simulação da equipe) não é atualizado pelo auto-save: salva como novo.
    const snap = dados.negociacao_snapshot;
    setSimulacaoReaberta({
      id: !sim.criado_por || sim.criado_por === perfil.id ? sim.id : null,
      torre: dados.torre && dados.torre !== 'Não Selecionada' ? dados.torre : '',
      unidade: dados.unidade && dados.unidade !== 'Não Selecionada' ? dados.unidade : '',
      snapshot: snap && typeof snap === 'object' ? snap : null,
      nonce: Date.now()
    });
    const empId = dados.empreendimento_id || sim.empreendimento_id;
    const prod = products.find(p => p.id === empId);
    if (!prod) {
      showToast('O empreendimento desta simulação não foi encontrado (pode ter sido excluído ou renomeado).');
      return;
    }

    const prodWithConds = ensureProductConditions({ ...prod });
    const cond = prodWithConds.conditions.find(c => c.id === dados.condicao_id) || prodWithConds.conditions[0];

    setActiveAnalysisProduct(prodWithConds);
    setActiveAnalysisCondition(cond);

    setSelectedUnits(prev => ({
      ...prev,
      [prodWithConds.id]: {
        torre: dados.torre && dados.torre !== 'Não Selecionada' ? dados.torre : '',
        unidade: dados.unidade && dados.unidade !== 'Não Selecionada' ? dados.unidade : ''
      }
    }));
    setSelectedConditions(prev => ({ ...prev, [prodWithConds.id]: cond.id }));

    if (dados.simulation_data) {
      // Telefone/e-mail do corretor AUTOR da proposta — nunca os de quem só está visualizando:
      //  1) campos gravados na própria simulação;
      //  2) propostas antigas: se o autor é o usuário logado, o próprio cadastro; senão, busca o cadastro do autor
      //     (perfis/{criado_por}; sem id, pelo nome do corretor + imobiliária). Sem cadastro/permissão: vazio.
      const sd = dados.simulation_data as SimulationData;
      const ehAutor = sim.criado_por === perfil.id;
      const salvoTel = (sd.agencyPhone || '').trim();
      const salvoEmail = (sd.corretorEmail || '').trim();
      // "1º imóvel" salvo: o que estava na ficha (snapshot) prevalece, pois registros antigos podiam ter sido
      // alternados só pelo botão "Com/Sem Desc." do ITBI, sem atualizar simulation_data.
      const comDesconto = snap?.itbi?.is_itbi_com_desconto;
      setSimulationData({
        ...sd,
        isFirstHome: typeof comDesconto === 'boolean' ? comDesconto : sd.isFirstHome,
        agencyPhone: salvoTel || (ehAutor ? (perfil.telefone || '') : ''),
        corretorEmail: salvoEmail || (ehAutor ? (perfil.email || '') : '')
      });
      if (!ehAutor && (!salvoTel || !salvoEmail)) {
        const nomeAgencia = (sd.agency || '').split('/');
        authService.buscarContatoDoAutor({
          criadoPor: sim.criado_por,
          nome: sim.criado_por_nome || (nomeAgencia.length > 1 ? nomeAgencia[nomeAgencia.length - 1] : ''),
          imobiliaria: sim.criado_por_imobiliaria || (nomeAgencia.length > 1 ? nomeAgencia[0] : '')
        }).then(c => {
          // só aplica se ainda é a mesma simulação (o usuário pode ter aberto outra enquanto a busca respondia)
          setSimulationData(prev => prev.agency !== sd.agency ? prev : ({
            ...prev,
            agencyPhone: (prev.agencyPhone || '').trim() || c.telefone,
            corretorEmail: (prev.corretorEmail || '').trim() || c.email
          }));
        });
      }
    }

    if (cond && isMorarCondition(cond.name)) {
      // Simulações antigas gravadas com origem_tela 'ficha-morar-simplificada' (tela removida)
      // abrem normalmente na Ficha Morar.
      setActiveTab('ficha-morar');
    } else {
      setActiveTab('details');
    }
    window.scrollTo(0, 0);
    showToast(`Simulação de ${dados.cliente_nome || sim.cliente_nome || 'cliente'} reaberta para edição.`);
  };

  // Handler para troca de condição comercial com redirecionamento/roteamento
  // inteligente. `targetTab` (opcional) vem do próprio dropdown do cabeçalho
  // da ficha (FichaMorarTopBar) já resolvido via CONDICOES_APP quando a opção
  // escolhida a define — nesse caso o roteamento não é mais "inteligente" por
  // isComissaoApartada/kind, é a tela exata que a opção pede.
  const handleSelectConditionWithRouting = (cond: CommercialCondition, targetTab?: ActiveTab) => {
    // Torre e Unidade (selectedUnits) NÃO são zeradas ao trocar de condição comercial: a
    // mesma unidade segue ativa na nova condição e o fluxo é recalculado para ela.
    // (Trocar de empreendimento continua limpando a seleção, dentro das fichas.)
    setActiveAnalysisCondition(cond);
    if (targetTab) {
      if (activeTab !== targetTab) {
        setActiveTab(targetTab);
        window.scrollTo(0, 0);
      }
      return;
    }
    if (isMorarCondition(cond.name)) {
      if (activeTab !== 'ficha-morar') {
        setActiveTab('ficha-morar');
        window.scrollTo(0, 0);
      }
    } else {
      if (activeTab !== 'details') {
        setActiveTab('details');
        window.scrollTo(0, 0);
      }
    }
  };

  // Ao alternar abas pelo menu lateral, sincroniza a condição ativa. "Sinal
  // c/ Banco Direto", "Parcelamento Morar" e "Sinal c/ Banco Direto (Comissão
  // Apartada)" compartilham a mesma aba ('details'), então o item do menu
  // manda também um "variant" indicando qual das condições deve ser
  // priorizada ao entrar na tela.
  //
  // Um empreendimento pode ter mais de uma condição comercial dentro do
  // mesmo grupo (ex.: duas variantes de "Sinal c/ Banco Direto" com nomes
  // diferentes) — nesse caso a aba não escolhe mais a primeira
  // automaticamente: abre o seletor (conditionPicker) para o usuário
  // escolher qual delas quer abrir.
  const handleSidebarTabSelect = (tab: ActiveTab, variant?: ConditionKind) => {
    // "Sinal c/ Morar" e "Sinal c/ Morar (Comissão Apartada)" compartilham a
    // aba 'ficha-morar' do mesmo jeito que "Sinal c/ Banco Direto" e suas
    // variantes compartilham 'details' — por isso o variant também precisa
    // ser respeitado aqui, não só quando tab === 'details'.
    const targetKind: ConditionKind = variant || (tab === 'details' ? 'banco-direto' : 'sinal-morar');

    let prodWithConds: Product | null = null;
    if (!activeAnalysisProduct && produtosLiberados.length > 0) {
      prodWithConds = ensureProductConditions({ ...produtosLiberados[0] });
      setActiveAnalysisProduct(prodWithConds);
    } else if (activeAnalysisProduct) {
      prodWithConds = ensureProductConditions({ ...activeAnalysisProduct });
    }

    if (prodWithConds) {
      const candidates = prodWithConds.conditions.filter(c => getConditionKind(c.name) === targetKind);

      if (candidates.length > 1) {
        setConditionPicker({ tab, product: prodWithConds, candidates });
        return;
      }

      const currentKind = activeAnalysisCondition ? getConditionKind(activeAnalysisCondition.name) : undefined;
      if (!activeAnalysisCondition || currentKind !== targetKind) {
        const targetCond = candidates[0]
          || prodWithConds.conditions.find(c => (tab === 'details' ? !isMorarCondition(c.name) : isMorarCondition(c.name)))
          || prodWithConds.conditions[0];
        if (targetCond) {
          setActiveAnalysisCondition(targetCond);
        }
      }
    }

    setActiveTab(tab);
    window.scrollTo(0, 0);
  };

  // Confirma a escolha feita no seletor de condições comerciais (aberto
  // quando o empreendimento ativo tem mais de uma condição no mesmo grupo).
  const handleConfirmConditionPicker = (cond: CommercialCondition) => {
    if (!conditionPicker) return;
    setActiveAnalysisProduct(conditionPicker.product);
    setActiveAnalysisCondition(cond);
    setActiveTab(conditionPicker.tab);
    window.scrollTo(0, 0);
    setConditionPicker(null);
  };

  const handleUnitSelectChange = (productId: string, unit: SelectedUnit) => {
    setSelectedUnits(prev => ({
      ...prev,
      [productId]: unit
    }));
  };

  // POLICIES VIEW ACTIONS
  // Empreendimentos cuja política acabou de ser publicada: uma gravação automática feita antes da
  // confirmação do servidor não pode voltar a marcá-los como rascunho.
  const politicasPublicadasRef = React.useRef(new Set<string>());

  const handleSaveProductPolicy = (updatedProduct: Product, salvarExplicito = false) => {
    setProducts(prev => prev.map(p => {
      if (p.id === updatedProduct.id) {
        return updatedProduct;
      }
      if (updatedProduct.isFeatured) {
        return { ...p, isFeatured: false };
      }
      return p;
    }));

    if (activeAnalysisProduct?.id === updatedProduct.id) {
      setActiveAnalysisProduct(updatedProduct);
      if (activeAnalysisCondition) {
        const updatedCond = (updatedProduct.conditions || []).find(c => c.id === activeAnalysisCondition.id);
        if (updatedCond) {
          setActiveAnalysisCondition(updatedCond);
        }
      }
    }

    // Sincroniza a política de crédito com o Firestore, para que fique valendo para
    // todos os usuários que abrirem o app (e não só no navegador de quem editou).
    const id = updatedProduct.id;
    const publicadas = politicasPublicadasRef.current;
    const gravacao = gravacaoDaPolitica(publicadas.has(id) ? true : updatedProduct.politicaSalva, salvarExplicito);
    if (!gravacao.gravar) return;
    if (salvarExplicito) publicadas.add(id);

    const gravando = imoveisService.sincronizarEmpreendimento({
      id,
      nome: updatedProduct.name,
      delivery_date_phase1: updatedProduct.deliveryDatePhase1 || updatedProduct.deliveryDate,
      delivery_date_phase2: updatedProduct.deliveryDatePhase2,
      conditions: updatedProduct.conditions,
      politica_pendente: gravacao.politica_pendente,
      is_featured: updatedProduct.isFeatured || false,
      data_limite_validade: updatedProduct.dataLimiteValidade
    });
    gravando.then(resultado => {
      if (!salvarExplicito) return;
      if (resultado.success) {
        // Só libera o simulador depois de o banco confirmar a gravação.
        setProducts(prev => prev.map(p => p.id === id ? { ...p, politicaSalva: true } : p));
      } else {
        publicadas.delete(id);
      }
    });
    // Quem avisa o usuário é a tela de Políticas (um aviso só).
    return gravando;
  };

  const handleDeleteProduct = async (productId: string) => {
    if (products.length <= 1) {
      showToast("É necessário manter ao menos um empreendimento.");
      return;
    }

    // Só sai da tela depois que o banco confirmar a exclusão.
    const resultado = await imoveisService.excluirEmpreendimento(productId);
    if (!resultado.success) {
      showToast(`Não foi possível excluir o empreendimento: ${resultado.error}`);
      window.dispatchEvent(new CustomEvent('tabela_atualizada')); // mostra o que de fato ficou no banco
      return;
    }

    const remaining = productsRef.current.filter(p => p.id !== productId);
    setProducts(prev => prev.filter(p => p.id !== productId));
    setActivePolicyProductId(remaining[0].id);
    setActiveImportProductId(remaining[0].id);
    showToast("Empreendimento removido com sucesso!");
  };

  // IMPORT TABLE ACTIONS
  const handleSaveTableInfo = (productId: string, tableInfo: TableInfo) => {
    setProducts(prev => prev.map(p => {
      if (p.id === productId) {
        return { ...p, tableInfo };
      }
      return p;
    }));
  };

  const handleDeleteTable = async (productId: string) => {
    const prod = products.find(p => p.id === productId);
    if (!prod) return;

    if (!prod.tableInfo || !prod.tableInfo.active) {
      showToast("Este empreendimento não possui tabela ativa para excluir.");
      return;
    }

    const resultado = await imoveisService.limparUnidadesEmpreendimento(productId);
    if (!resultado.success) {
      showToast(`Não foi possível excluir a tabela de ${prod.name}: ${resultado.error}`);
      window.dispatchEvent(new CustomEvent('tabela_atualizada'));
      return;
    }

    setProducts(prev => prev.map(p => {
      if (p.id === productId) {
        return {
          ...p,
          tableInfo: { validFrom: '', validTo: '', fileName: '', headers: [], rows: [], active: false }
        };
      }
      return p;
    }));

    window.dispatchEvent(new CustomEvent('tabela_atualizada'));
    showToast(`Tabela e unidades de ${prod.name} foram excluídas com sucesso!`);
  };

  const handleSaveNewProduct = (newProd: Product) => {
    setProducts(prev => [...prev, { ...newProd, politicaSalva: false }]);
    setActivePolicyProductId(newProd.id);
    setActiveImportProductId(newProd.id);
    setIsNewProductModalOpen(false);
    showToast(`Novo empreendimento "${newProd.name}" cadastrado com sucesso!`);

    // Sincroniza com o Firestore imediatamente, para que o empreendimento já exista no banco
    // antes de qualquer sincronização automática recarregar a lista (o que o apagaria, já
    // que ela hoje mescla com o que está no banco em vez de sobrescrever pelo local).
    imoveisService.sincronizarEmpreendimento({
      id: newProd.id,
      nome: newProd.name,
      delivery_date_phase1: newProd.deliveryDatePhase1 || newProd.deliveryDate,
      delivery_date_phase2: newProd.deliveryDatePhase2,
      conditions: newProd.conditions,
      politica_pendente: true,
      is_featured: newProd.isFeatured || false
    }).catch(e => console.warn('Aviso ao sincronizar novo empreendimento no Firestore:', e));
  };

  // Trava das fichas de cálculo: sem a lista de liberados confirmada ou sem política salva no
  // empreendimento em uso, a ficha nem é montada (nada é calculado nem salvo no histórico).
  const bloqueioDaFicha = (() => {
    if (!isTelaCalculo) return null;
    if (estadoLiberados.status !== 'ok') {
      const falhou = estadoLiberados.status === 'falha';
      return (
        <AvisoDeBloqueio
          titulo={falhou ? 'Empreendimentos não confirmados' : 'Carregando'}
          texto={falhou ? AVISO_LIBERADOS_FALHA : AVISO_LIBERADOS_CARREGANDO}
          onTentarNovamente={falhou ? recarregarLiberados : undefined}
          onVoltar={handleVoltarAoSimulador}
        />
      );
    }
    const emUso = activeAnalysisProduct
      ? products.find(p => p.id === activeAnalysisProduct.id) || activeAnalysisProduct
      : produtosLiberados[0];
    if (!emUso) return null;
    const situacao = situacaoDaPolitica(emUso.politicaSalva, tabelasCarregadas);
    if (situacao === 'ok') return null;
    return (
      <AvisoDeBloqueio
        titulo={`${AVISOS_DA_POLITICA[situacao].titulo} — ${emUso.name}`}
        texto={AVISOS_DA_POLITICA[situacao].texto}
        onTentarNovamente={situacao === 'nao-confirmada' ? () => window.dispatchEvent(new CustomEvent('tabela_atualizada')) : undefined}
        onAbrirPoliticas={situacao === 'sem-politica' && perfil.canEditPolicies ? () => {
          setActivePolicyProductId(emUso.id);
          setActiveTab('policies');
        } : undefined}
        onVoltar={handleVoltarAoSimulador}
      />
    );
  })();

  return (
    <div className="min-h-screen flex flex-col text-slate-900 bg-slate-50 font-sans">
      
      {/* HEADER */}
      <Header
        hideSidebarToggle={isTelaCalculo}
        currentDate={currentDate}
        onDateChange={setDataEscolhida}
        podeEditarData={podeEditarData}
        onResetAll={handleResetAll}
        onToggleSidebar={() => {
          // Um botão só: em md+ alterna largura (ícone x completo) do menu
          // estático; abaixo de md abre/fecha a gaveta. Os dois estados são
          // inofensivos fora do seu próprio breakpoint (ver Sidebar.tsx).
          setIsSidebarCollapsed(prev => !prev);
          setIsMobileSidebarOpen(prev => !prev);
        }}
        onNavigateHome={() => setActiveTab('simulator')}
        usuarioNome={perfil.nomeCompleto}
        usuarioCargo={perfil.cargo}
        onSair={onSair}
      />

      <div className={`flex flex-1 w-full mx-auto ${isTelaCalculo ? 'max-w-[1555px]' : 'max-w-7xl'}`}>

        {/* SIDEBAR — nas telas de cálculo (2ª página) o menu não aparece: Ficha Morar e Detalhes
            ocupam toda a largura com o próprio painel lateral do imóvel. */}
        {isTelaCalculo ? null : (
          <Sidebar
            activeTab={activeTab}
            onSelectTab={handleSidebarTabSelect}
            isCollapsed={isSidebarCollapsed}
            activeConditionKind={activeAnalysisCondition ? getConditionKind(activeAnalysisCondition.name) : undefined}
            telasLiberadas={telasLiberadas}
            isMobileOpen={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* MAIN VIEW AREA */}
        <main className="flex-1 px-4 pt-4 pb-4 sm:px-6 sm:pb-6 lg:px-8 lg:pb-8 min-w-0">
          {activeTab === 'simulator' && (
            <SimulatorView
              simulationData={simulationData}
              onSimulationDataChange={setSimulationData}
              products={produtosLiberados}
              selectedConditions={selectedConditions}
              onSelectCondition={handleSelectCondition}
              onAdvanceToDetails={handleAdvanceToDetails}
              onNavigateToPolicies={() => setActiveTab('policies')}
              onResetAll={handleResetAll}
              condicoesLiberadas={condicoesLiberadas}
              podeEditarPoliticas={perfil.canEditPolicies}
              statusLiberados={estadoLiberados.status}
              onRecarregarLiberados={recarregarLiberados}
              politicasCarregadas={tabelasCarregadas}
            />
          )}

          {bloqueioDaFicha}

          <Suspense fallback={<ViewLoadingFallback />}>
          {activeTab === 'details' && !bloqueioDaFicha && (
            <DetailsView
              reinicioSimulacao={reinicioSimulacao}
              product={activeAnalysisProduct}
              condition={activeAnalysisCondition}
              products={produtosLiberados}
              currentDate={currentDate}
              onSelectProduct={(prod, condId) => {
                const prodWithConds = ensureProductConditions({ ...prod });
                const cond = prodWithConds.conditions.find(c => c.id === condId) || prodWithConds.conditions[0];
                setActiveAnalysisProduct(prodWithConds);
                handleSelectConditionWithRouting(cond);
              }}
              onSelectCondition={handleSelectConditionWithRouting}
              condicoesLiberadas={condicoesLiberadas}
              simulationData={simulationData}
              onSimulationDataChange={setSimulationData}
              selectedUnits={selectedUnits}
              simulacaoReaberta={simulacaoReaberta}
              onSimulacaoReabertaConsumida={() => setSimulacaoReaberta(null)}
              onUnitSelectChange={handleUnitSelectChange}
              onBackToSimulator={handleVoltarAoSimulador}
              onCompletarDados={() => setActiveTab('simulator')}
              onNavigateToImport={(prodId) => {
                setActiveImportProductId(prodId);
                setActiveTab('import-table');
                window.scrollTo(0, 0);
              }}
              onShowToast={showToast}
              cargoUsuario={perfil.cargo}
              vinculoUsuario={{ nome: perfil.nomeCompleto, imobiliaria: perfil.imobiliaria }}
              tabelasCarregadas={tabelasCarregadas}
            />
          )}

          {activeTab === 'ficha-morar' && !bloqueioDaFicha && (
            <FichaMorar
              reinicioSimulacao={reinicioSimulacao}
              product={activeAnalysisProduct}
              condition={activeAnalysisCondition}
              products={produtosLiberados}
              currentDate={currentDate}
              onSelectProduct={(prod, condId) => {
                const prodWithConds = ensureProductConditions({ ...prod });
                const cond = prodWithConds.conditions.find(c => c.id === condId) || prodWithConds.conditions[0];
                setActiveAnalysisProduct(prodWithConds);
                handleSelectConditionWithRouting(cond);
              }}
              onSelectCondition={handleSelectConditionWithRouting}
              simulationData={simulationData}
              selectedUnits={selectedUnits}
              simulacaoReaberta={simulacaoReaberta}
              onSimulacaoReabertaConsumida={() => setSimulacaoReaberta(null)}
              onUnitSelectChange={handleUnitSelectChange}
              onBackToSimulator={handleVoltarAoSimulador}
              onCompletarDados={() => setActiveTab('simulator')}
              onNavigateToImport={(prodId) => {
                setActiveImportProductId(prodId);
                setActiveTab('import-table');
                window.scrollTo(0, 0);
              }}
              onShowToast={showToast}
              cargoUsuario={perfil.cargo}
              vinculoUsuario={{ nome: perfil.nomeCompleto, imobiliaria: perfil.imobiliaria }}
              condicoesLiberadas={condicoesLiberadas}
              onSimulationDataChange={setSimulationData}
            />
          )}

          {activeTab === 'policies' && (
            <PoliciesView
              products={products}
              activeProductId={activePolicyProductId}
              onSelectProduct={setActivePolicyProductId}
              onSaveProductPolicy={handleSaveProductPolicy}
              onDeleteProduct={handleDeleteProduct}
              onOpenNewProductModal={() => setIsNewProductModalOpen(true)}
              onShowToast={showToast}
              clientIncome={simulationData.income}
              isFirstHome={simulationData.isFirstHome}
              simulationData={simulationData}
              selectedUnits={selectedUnits}
              podeEditar={perfil.canEditPolicies}
            />
          )}

          {activeTab === 'pdf-settings' && (
            <PdfExportSettingsView onShowToast={showToast} podeEditar={ehAdministrador} />
          )}

          {activeTab === 'tela-settings' && (
            <TelaVisibilitySettingsView onShowToast={showToast} podeEditar={ehAdministrador} />
          )}

          {activeTab === 'import-table' && (
            <ImportTableView
              products={products}
              activeImportProductId={activeImportProductId}
              onSelectImportProduct={setActiveImportProductId}
              onSaveTableInfo={handleSaveTableInfo}
              onDeleteTable={handleDeleteTable}
              onShowToast={showToast}
              currentDate={currentDate}
            />
          )}

          {activeTab === 'saved-simulations' && (
            <SavedSimulationsView
              onEditSimulation={handleEditSimulation}
              onShowToast={showToast}
              podeFiltrarPorGerente={ehAdministrador || perfil.cargo === 'Diretor'}
              usuarioId={perfil.id}
              camposEditaveisEquipe={perfil.camposEditaveisEquipe}
              produtos={products}
            />
          )}

          {activeTab === 'admin-panel' && (
            <AdminPanelView onShowToast={showToast} usuarioAtualId={perfil.id} produtos={products} />
          )}
          </Suspense>
        </main>
      </div>

      {/* MODAL: NEW PRODUCT */}
      {isNewProductModalOpen && (
        <Suspense fallback={null}>
          <NewProductModal
            isOpen={isNewProductModalOpen}
            onClose={() => setIsNewProductModalOpen(false)}
            onSaveNewProduct={handleSaveNewProduct}
          />
        </Suspense>
      )}

      {/* MODAL: SELETOR DE CONDIÇÃO COMERCIAL (mais de uma condição no mesmo grupo do menu) */}
      {conditionPicker && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConditionPicker(null);
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 relative">
            <button
              type="button"
              onClick={() => setConditionPicker(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-morar-50 text-morar-600 shrink-0">
                <ListChecks className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Selecionar Condição Comercial
                </h3>
                <p className="text-xs text-slate-500">
                  {conditionPicker.product.name} tem mais de uma condição neste grupo. Escolha qual abrir:
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {conditionPicker.candidates.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleConfirmConditionPicker(c)}
                  className="w-full text-left px-4 py-3 bg-slate-50 hover:bg-morar-50 border border-slate-200 hover:border-morar-300 rounded-xl text-xs font-semibold text-slate-700 hover:text-morar-700 transition-all cursor-pointer"
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      <Toast message={toastMessage} />

    </div>
  );
}
