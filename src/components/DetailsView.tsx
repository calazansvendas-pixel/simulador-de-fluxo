import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { redistribuirParcelamentoMorar, redistribuirPorPasso, reequilibrarParcelamentoMorar, aplicarDestinoParcelamentoMorar, exigirAlocacaoTotal, destinosDisponiveis, diferencaNaoAlocada, atoParaGravar, atoDaSimulacaoSalva, PmContexto, PmDestino } from '../utils/parcelamentoMorarRedistribuicao';
import { corDaBarra, temBarraAcimaDaPolitica, barrasDoPosObra } from '../utils/comprometimento';
import { PainelFinanciamento } from './PainelFinanciamento';
import { ArrowLeft, RotateCcw, KeyRound, FileCheck2, Check, Coins, AlertTriangle, FileSpreadsheet, PieChart, Printer, ChevronDown, Save, Loader2, HandCoins, Phone } from 'lucide-react';
import { formatarTelefoneBR } from '../utils/telefone';
import { PieChart as RechartsPieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, CartesianGrid, XAxis, YAxis, Bar, LabelList } from 'recharts';
import { ActiveTab, Cargo, CommercialCondition, NegociacaoSnapshot, Product, SelectedUnit, SimulacaoReaberta, SimulationData, TelaVisibilitySettings } from '../types';
import { formatCurrency, formatArea, parseCurrency, formatDateMonthYear, formatDeliveryText, formatForEdit, isTabelaVencida, isTabelaFutura, formatDateBr, getTodayLocalISO } from '../utils/formatters';
import { isentoNoSegundoImovel } from '../utils/colunasDaTabela';
import { calculatePolicyRiskValues, ensureProductConditions, calcularParcelaPrice, resolveConditionForTorre, resolverDescontoConstrutora, resolverCartaNaMangaMaximo, isCartaNaMangaHabilitada, resolverTetoAtoComDesconto, resolverTetoAtoComDescontoEComissao, getConditionKind, isApenasFaseObra, calcularParcelamentoMorar, calcularDescontoAtoPremiado, ATO_PREMIADO_PCT_PADRAO, monthsBetweenDates, subtractMonthsFromDate, vencimentoDasChaves, inicioDoPosObra, contarSemestraisJunhoDezembro, gerarDatasSemestrais, ConditionKind } from '../utils/calculations';
import { motivoSemUnidadeValida } from '../utils/unidadeValida';
import { DescontosDaFicha, desfazerDescontos } from '../utils/descontosDaFicha';
import { itbiParcelavelNoTeto, extraNoAtoPorTravaDaParcela } from '../utils/bancoDireto';
import { CONDICOES_APP } from '../config/telasApp';
import { CLASSE_BOTAO_APARTAR_ATIVO, CLASSE_BOTAO_APARTAR_INATIVO, CONDICOES_BASE, ROTULO_CONDICAO_BASE, condicaoAlternadaComissao, condicaoBaseDe, isComissaoApartadaKind, telaDaCondicao } from '../utils/condicoesBase';
import { DEFAULT_TELA_VISIBILITY_SETTINGS } from '../utils/telaVisibility';
import { useExportacaoPdf } from '../hooks/useExportacaoPdf';
import { telaVisibilidadeService } from '../services/telaVisibilidadeService';
import { PdfExportModal } from './PdfExportModal';
import { EmptySimulationNotice } from './EmptySimulationNotice';
import { FluxoEntradaConstrutora } from './FluxoEntradaConstrutora';
import { larguraMinimaBarra, rotuloBarraDireita } from './RotuloBarra';
import { AvisoInformacoesImportantes } from './AvisoInformacoesImportantes';
import { PmCampoEditavel } from './PmCampoEditavel';
import { MiniSwitch } from './MiniSwitch';
import { AntesDeExportarModal } from './AntesDeExportarModal';
import { DadosCorretorPdf, VinculoUsuario, aplicarDadosCorretorNoPdf, dadosIniciaisDoPdf } from '../utils/dadosCorretorPdf';
import { AjusteAtoTravadoModal } from './AjusteAtoTravadoModal';
import { AvisoPropostaNaoSalva } from './AvisoPropostaNaoSalva';
import { mensagemPropostaNaoSalva, salvarProposta } from '../utils/salvamentoDaSimulacao';
import { MonthStepper } from './MonthStepper';
import { ComissaoParcelasLista, ComissaoTravadas, parcelasComissaoDetalhe, parcelasComissaoIguais } from './ComissaoParcelas';
import { imoveisService } from '../services/imoveisService';
import { abaterSobraNoFinanciamento } from '../utils/abatimentoDaSobra';

interface DetailsViewProps {
  // false enquanto a primeira sincronização das tabelas com o Firestore não terminou: o aviso
  // "Tabela de Vendas Não Importada" só pode aparecer depois disso (evita a tarja piscando).
  tabelasCarregadas?: boolean;
  product: Product | null;
  condition: CommercialCondition | null;
  products?: Product[];
  currentDate?: string;
  /** Muda a cada "Nova Simulação" do cabeçalho: redefine o card Fluxo de Entrada. */
  reinicioSimulacao: number;
  onSelectProduct?: (product: Product, conditionId: string) => void;
  onSelectCondition?: (condition: CommercialCondition, targetTab?: ActiveTab) => void;
  // Condições liberadas para o usuário (chaves de CONDICOES_APP); undefined = sem restrição.
  condicoesLiberadas?: string[];
  simulationData: SimulationData;
  // Atualiza o estado global da simulação (App): usado pelos seletores de % financiado e 1º imóvel.
  onSimulationDataChange?: (data: SimulationData) => void;
  selectedUnits: Record<string, SelectedUnit>;
  // Simulação salva reaberta por "Simulações Salvas": o snapshot da negociação é aplicado uma única vez, depois de
  // montar torre/unidade/condição, e o auto-save passa a atualizar o mesmo registro.
  simulacaoReaberta?: SimulacaoReaberta | null;
  onSimulacaoReabertaConsumida?: () => void;
  onUnitSelectChange: (productId: string, unit: SelectedUnit) => void;
  onBackToSimulator: () => void;
  /** Aviso de dados incompletos: vai à tela inicial sem encerrar o atendimento. */
  onCompletarDados: () => void;
  onNavigateToImport: (productId: string) => void;
  onShowToast: (message: string) => void;
  // Cargo de quem está logado — decide o que aparece no PDF exportado,
  // conforme a política que o Administrador definiu em "Configurar
  // Exportação de PDF" (ver pdfPermissoesService.ts).
  cargoUsuario: Cargo;
  /** Cadastro do usuário logado, para o campo Imobiliária do "Antes de exportar". */
  vinculoUsuario: VinculoUsuario;
}

export const DetailsView: React.FC<DetailsViewProps> = ({
  product,
  condition,
  products = [],
  currentDate,
  reinicioSimulacao,
  onSelectProduct,
  onSelectCondition,
  condicoesLiberadas,
  onSimulationDataChange,
  simulationData,
  selectedUnits,
  simulacaoReaberta,
  onSimulacaoReabertaConsumida,
  onUnitSelectChange,
  onBackToSimulator,
  onCompletarDados,
  onNavigateToImport,
  tabelasCarregadas = true,
  onShowToast,
  cargoUsuario,
  vinculoUsuario
}) => {
  const currentProd = useMemo(() => {
    if (product) return product;
    if (products && products.length > 0) return products[0];
    return null;
  }, [product, products]);

  const [selectedTorre, setSelectedTorre] = useState<string>('');
  const [selectedUnidade, setSelectedUnidade] = useState<string>('');

  // Condição base (1ª Fase) selecionada para o produto atual.
  const baseCond = useMemo(() => {
    if (!currentProd) return null;
    const prodWithConds = ensureProductConditions({ ...currentProd });
    if (condition) {
      const match = prodWithConds.conditions.find(c => c.id === condition.id);
      if (match) return match;
    }
    return condition || prodWithConds.conditions[0];
  }, [currentProd, condition]);

  // Condição efetiva já resolvida para a torre selecionada: se a torre estiver
  // marcada como 2ª Fase na política, os parâmetros de fase2Params sobrescrevem
  // os da condição base.
  const currentCond = useMemo(() => (
    resolveConditionForTorre(baseCond, selectedTorre) || baseCond
  ), [baseCond, selectedTorre]);

  // Estado padrão dos 3 interruptores de desconto (Política de Crédito do produto; desligados por padrão).
  const padraoConstrutoraLigado = currentCond?.descontoConstrutoraPadraoLigado === true;
  const padraoVistaLigado = currentCond?.descontoVistaPadraoLigado === true;
  const padraoAtoLigado = currentCond?.descontoAtoPadraoLigado === true;

  // LÓGICA DE DEFINIÇÃO DO PRAZO PADRÃO (HERDADO DINAMICAMENTE DA POLÍTICA DE CRÉDITO)
  const condNumParcelas = currentCond?.numParcelas !== undefined
    ? Number(currentCond.numParcelas)
    : (currentProd?.numParcelas !== undefined ? Number(currentProd.numParcelas) : 60);

  // Teto de parcelas: exatamente o "Nº Parcelas" da política de crédito — nunca
  // o maior entre ele e as faixas de juros (mesesTabela1/2, que só definem qual
  // taxa se aplica, não quantas parcelas a política permite). Se a política
  // prevê 30 parcelas, 30 é o máximo que o corretor consegue digitar aqui.
  const limiteMaximoParcelas = Math.max(1, condNumParcelas);
  // Menor "Qtd. Mensais" que o corretor pode digitar nesta ficha — vem da
  // política de crédito da condição (padrão 1, comportamento histórico); pode
  // ser reduzida a 0 para permitir quitar o Pró-Soluto inteiro no Ato.
  const parcelasMinimasCond = currentCond?.parcelasMinimas !== undefined
    ? Math.max(0, Number(currentCond.parcelasMinimas))
    : 1;

  const [isPdfModalOpen, setIsPdfModalOpen] = useState<boolean>(false);
  // Janela "Antes de exportar" (confere imobiliária/corretor/e-mail/telefone) e os dados confirmados nela:
  // valem só para o PDF atual — não alteram a ficha nem o cadastro do usuário; somem ao fechar o PDF.
  const [isAntesExportarOpen, setIsAntesExportarOpen] = useState<boolean>(false);
  const [dadosPdf, setDadosPdf] = useState<DadosCorretorPdf | null>(null);
  const simulationDataPdf = useMemo(() => aplicarDadosCorretorNoPdf(simulationData, dadosPdf), [simulationData, dadosPdf]);
  const fecharPdf = () => { setIsPdfModalOpen(false); setDadosPdf(null); };
  const [isFirstHomeLocal, setIsFirstHomeLocal] = useState<boolean>(simulationData.isFirstHome ?? true);

  const [valAtoManual, setValAtoManualRaw] = useState<number | null>(null);
  // CADEADO DO ATO (IMÓVEL) — todas as condições comerciais. Travado: o valor do Ato fica congelado e
  // nenhum recálculo (ITBI, prazos, descontos...) consegue alterá-lo; os demais blocos absorvem a
  // variação. Limpar/restaurar (null) destrava junto. Ref espelha o estado porque vários recálculos
  // rodam no mesmo evento, antes de o estado novo chegar.
  const [atoTravado, setAtoTravado] = useState<boolean>(false);
  const atoTravadoRef = useRef<boolean>(false);
  const atoTravadoValorRef = useRef<number>(0);
  const setValAtoManual = (v: number | null) => {
    if (v === null) {
      atoTravadoRef.current = false;
      setAtoTravado(false);
      setValAtoManualRaw(null);
      return;
    }
    if (atoTravadoRef.current) return; // Ato travado: nenhum recálculo automático o altera
    setValAtoManualRaw(v);
  };
  // Valor de Ato que o motor deve respeitar quando travado (undefined = sem trava).
  // Pagamento à vista traz o saldo para o Ato: o cadeado precisa soltar antes (sem apagar o valor).
  const destravarAtoSemLimpar = () => { atoTravadoRef.current = false; setAtoTravado(false); };
  const alternarTravaAtoGeral = () => {
    if (atoTravadoRef.current) { setValAtoManual(null); return; } // destrava: volta ao Ato calculado
    // O cadeado congela o Ato EXIBIDO: o que o teto de risco das parcelas já havia empurrado para o Ato conta como parte dele.
    const atual = atoImovelDigitado + (extraAtoPorTravaParcela || 0);
    atoTravadoValorRef.current = atual;
    atoTravadoRef.current = true;
    setAtoTravado(true);
    setValAtoManualRaw(atual);
  };
  // Pgtº à vista (botão de cabeçalho, igual ao do Sinal c/ Morar): aplica o
  // desconto à vista da política sobre o preço, zera o ITBI e quita o saldo
  // inteiro no Ato — SEPARADO do botão "Parcelado/À Vista" já existente
  // (isAVistaActive mais abaixo), que continua só quitando o Pró-Soluto sem
  // mexer em preço/ITBI. Estado explícito, mesmo padrão do FichaMorar.tsx.
  const [isPagamentoAVistaAtivoManual, setIsPagamentoAVistaAtivoManual] = useState<boolean>(false);
  // Interruptor do Desconto à Vista: só vale com o "Pgtº à vista" ativo (nasce com o padrão do produto).
  const [descontoVistaAtivo, setDescontoVistaAtivo] = useState<boolean>(false);

  const [valAtoITBI, setValAtoITBI] = useState<number>(0);
  // Piso digitado pelo CORRETOR em "ITBI no Ato" (null = nenhum; o valor
  // exibido em valAtoITBI pode estar 100% ou parcialmente elevado por
  // migração automática — ver itbiAtoSugeridoBanco mais abaixo). Guardado à
  // parte pelo mesmo motivo do FichaMorar.tsx: reaproveitar o próprio
  // valAtoITBI como piso faria uma migração automática anterior "grudar" e
  // nunca descer quando a Qtd. Mensais aumenta de novo.
  const [itbiAtoManualFloor, setItbiAtoManualFloor] = useState<number | null>(null);

  const [isAtoPremiadoEnabled, setIsAtoPremiadoEnabled] = useState<boolean>(padraoAtoLigado);

  const [valParc2, setValParc2] = useState<number>(0);
  const [parc2InputText, setParc2InputText] = useState<string>('');
  const [isEditingParc2, setIsEditingParc2] = useState<boolean>(false);

  const [valParc3, setValParc3] = useState<number>(0);
  // Liga/desliga o Desconto Construtora da regra da política (sempre inicia desligado).
  const [descontoConstrutoraAtivo, setDescontoConstrutoraAtivo] = useState<boolean>(padraoConstrutoraLigado);
  // "Carta na Manga" digitada pelo corretor (limitada ao teto da política; zera ao trocar de unidade).
  const [cartaNaManga, setCartaNaManga] = useState<number>(0);
  // Interruptor da Carta na Manga: só habilita com valor digitado; liga sozinho ao digitar.
  const [cartaNaMangaAtiva, setCartaNaMangaAtiva] = useState<boolean>(false);
  // 1ª/2ª Mensal (30 e 60 dias) ligadas na Política? Desligadas, os cards somem e os valores
  // ficam em R$ 0,00 (as fórmulas do fluxo continuam iguais, só com mensais zeradas).
  const mensal1Ativa = currentCond?.habilitar1aMensal !== false;
  const mensal2Ativa = currentCond?.habilitar2aMensal !== false;
  useEffect(() => {
    if (!mensal1Ativa) { setValParc2(0); setParc2InputText(''); setIsEditingParc2(false); }
    if (!mensal2Ativa) { setValParc3(0); setParc3InputText(''); setIsEditingParc3(false); }
  }, [mensal1Ativa, mensal2Ativa]);
  const [parc3InputText, setParc3InputText] = useState<string>('');
  const [isEditingParc3, setIsEditingParc3] = useState<boolean>(false);

  const [qtdMensais, setQtdMensais] = useState<number>(condNumParcelas);
  // Quantidade de parcelas da Comissão Apartada — sugestão vem da política
  // (comissaoApartadaParcelas), mas é editável por simulação nesta ficha.
  const [comissaoParcelasManual, setComissaoParcelasManual] = useState<number | null>(null);
  // Parcelas da comissão travadas (cadeado) com valor próprio; as demais dividem o saldo igualmente.
  const [comissaoTravadas, setComissaoTravadas] = useState<ComissaoTravadas>({});

  // Condição comercial "Parcelamento Morar": mesmo layout desta tela (Sinal c/
  // Banco Direto), mas com o Bloco 3 substituído por um motor de cálculo próprio
  // (ver calcularParcelamentoMorar em utils/calculations.ts) — sem financiamento/
  // Tabela Price, com Sinal mínimo em % do valor do imóvel, parcelas mensais
  // lineares de obra, intermediárias semestrais, parcela final (chaves) e
  // parcelamento pós-obra, todos calculados a partir da política de crédito.
  const isParcelamentoMorar = getConditionKind(currentCond?.name) === 'parcelamento-morar';

  // Condição comercial "Sinal c/ Banco Direto (Comissão Apartada)": mesma tela e
  // mesmíssimo motor de cálculo do Banco Direto comum — a única diferença é que a
  // comissão da corretora sai do fluxo de Ato/Pró-Soluto e vira um parcelamento
  // próprio e independente (ver comissaoApartadaValor mais abaixo e o ponto de
  // desconto dentro do laço iterativo do Ato).
  const isComissaoApartada = getConditionKind(currentCond?.name) === 'banco-direto-comissao-apartada';

  // O que este cargo pode ver no PDF exportado — definido pelo Administrador
  // em "Configurar Exportação de PDF". Busca de novo sempre que o cargo ou a
  // condição (Banco Direto x Parcelamento Morar). A leitura acontece ao clicar em
  // exportar; se falhar, a exportação é bloqueada (ver useExportacaoPdf).
  const { permissoesPdf, abrirExportacao } = useExportacaoPdf({
    cargo: cargoUsuario,
    condicao: isParcelamentoMorar ? 'parcelamento-morar' : isComissaoApartada ? 'banco-direto-comissao-apartada' : 'banco-direto',
    onLiberar: () => setIsAntesExportarOpen(true),
    onShowToast
  });

  // O que este cargo pode ver NA TELA (independente do PDF) — definido pelo
  // Administrador em "Configurar Visibilidade dos Quadros".
  const [telaSettings, setTelaSettings] = useState<TelaVisibilitySettings>(DEFAULT_TELA_VISIBILITY_SETTINGS);
  useEffect(() => {
    let cancelado = false;
    telaVisibilidadeService.carregarConfiguracaoParaTela(
      cargoUsuario,
      isParcelamentoMorar ? 'parcelamento-morar' : isComissaoApartada ? 'banco-direto-comissao-apartada' : 'banco-direto'
    )
      .then(settings => { if (!cancelado) setTelaSettings(settings); });
    return () => { cancelado = true; };
  }, [cargoUsuario, isParcelamentoMorar, isComissaoApartada]);

  // Todos os campos da condição "Parcelamento Morar" (quantidade e valor de
  // cada bloco) partem de uma sugestão calculada pela política de crédito, mas
  // são livremente editáveis nesta ficha — resetam ao trocar produto/condição
  // ou ao clicar em "Limpar" (null = usa a sugestão automática).
  const [pmMensalObraValorManual, setPmMensalObraValorManual] = useState<number | null>(null);
  // Qtd. Meses da Mensal de Obra: editável, mas só pode DIMINUIR em relação à
  // sugestão automática (hoje -> habite-se) — nunca aumentar além dela.
  const [pmMesesObraManual, setPmMesesObraManual] = useState<number | null>(null);
  const [pmChavesEnabled, setPmChavesEnabled] = useState<boolean>(true);
  // Ligar/desligar cada intermediária semestral individualmente (índice ->
  // usada ou não). Ausente no mapa = usada (padrão true).
  const [pmSemestralIndividualEnabled, setPmSemestralIndividualEnabled] = useState<Record<number, boolean>>({});
  // Valor de cada intermediária semestral, editável individualmente (índice
  // -> valor manual). Cada uma é independente das demais: editar uma não
  // altera o valor das outras, mas entra no mesmo motor de cálculo, então
  // dispara um novo cálculo geral do fluxo (o Ato absorve a diferença).
  const [pmSemestralValorManual, setPmSemestralValorManual] = useState<Record<number, number>>({});
  // Cadeados do fluxo do Parcelamento Morar: 'ato' | 'mensal' | 'sem-<idx>' | 'chaves' | 'pos' → true = travado.
  const [pmLocks, setPmLocks] = useState<Record<string, boolean>>({});
  // Diminuição sem margem automática: aguarda o corretor escolher para onde vai a diferença.
  const [pmDestinoPendente, setPmDestinoPendente] = useState<{ origem: string; valores: Record<string, number>; diferenca: number; modo: 'jogar' | 'descontar'; travar?: boolean; desfazer?: () => void; base?: Record<string, number> } | null>(null);
  // Data de cada intermediária semestral, editável individualmente (índice ->
  // "YYYY-MM"). Quando não há override, usa a data sugerida automaticamente.
  const [pmSemestralDatasManual, setPmSemestralDatasManual] = useState<Record<number, string>>({});
  const [pmChavesValorManual, setPmChavesValorManual] = useState<number | null>(null);
  const [pmQtdPosObraManual, setPmQtdPosObraManual] = useState<number | null>(null);
  const [pmPosObraValorManual, setPmPosObraValorManual] = useState<number | null>(null);

  // Sync isFirstHomeLocal when simulationData.isFirstHome changes
  useEffect(() => {
    setIsFirstHomeLocal(simulationData.isFirstHome ?? true);
  }, [simulationData.isFirstHome]);

  // Sync state when product or unit selection changes
  useEffect(() => {
    if (currentProd) {
      const saved = selectedUnits[currentProd.id];
      if (saved && (saved.torre || saved.unidade)) {
        setSelectedTorre(saved.torre || '');
        setSelectedUnidade(saved.unidade || '');
      } else {
        setSelectedTorre('');
        setSelectedUnidade('');
        setValParc2(0);
        setParc2InputText('');
        setIsEditingParc2(false);
        setValParc3(0);
        setParc3InputText('');
        setIsEditingParc3(false);
      }
    }
  }, [currentProd?.id, selectedUnits]);

  // 2. FUNÇÃO E EFFECT DISPARADOS AO TROCAR DE EMPREENDIMENTO OU ATUALIZAR A POLÍTICA DE CRÉDITO:
  // Garante a limpeza do estado residual na memória, reset da seleção ativa de unidade e sincronização da Qtd. Mensais
  const prevProdCondKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = currentProd ? `${currentProd.id}::${currentCond?.id || ''}` : null;
    const isRealSwitch = prevProdCondKeyRef.current !== null && prevProdCondKeyRef.current !== key;
    // Mesmo empreendimento, só a condição comercial mudou: Torre/Unidade permanecem selecionadas
    // (o resto do fluxo volta ao padrão da nova condição e é recalculado para a mesma unidade).
    const soCondicaoMudou = isRealSwitch && !!currentProd && prevProdCondKeyRef.current!.split('::')[0] === currentProd.id;
    prevProdCondKeyRef.current = key;
    // No mount inicial (ex.: reabertura de uma simulação salva via "Editar"), a torre/unidade
    // já vêm restauradas em selectedUnits — não zera aqui, senão a seleção se perde assim que
    // a ficha monta. Só limpa quando o usuário de fato troca de produto/condição já dentro da ficha.
    if (!isRealSwitch) return;

    if (!soCondicaoMudou) {
      setSelectedTorre('');
      setSelectedUnidade('');
    }
    setValAtoManual(null);
    setIsPagamentoAVistaAtivoManual(false);
    setDescontoVistaAtivo(false);
    setValAtoITBI(0);
    setItbiAtoManualFloor(null);
    setValParc2(0);
    setParc2InputText('');
    setIsEditingParc2(false);
    setValParc3(0);
    setParc3InputText('');
    setIsEditingParc3(false);
    setQtdMensais(condNumParcelas);
    setIsAtoPremiadoEnabled(padraoAtoLigado);
    setPmMensalObraValorManual(null);
    setPmMesesObraManual(null);
    setPmChavesEnabled(true);
    setPmSemestralIndividualEnabled({});
    setPmSemestralValorManual({});
    setPmSemestralDatasManual({});
    setPmChavesValorManual(null); setPmLocks({});
    setPmQtdPosObraManual(null);
    setPmPosObraValorManual(null);
    setComissaoParcelasManual(null); setComissaoTravadas({});
    // Descontos voltam ao padrão da Política da NOVA condição (mesmo com a unidade mantida).
    setDescontoConstrutoraAtivo(padraoConstrutoraLigado);
    setCartaNaManga(0);
    setCartaNaMangaAtiva(false);
    if (currentProd && !soCondicaoMudou) {
      onUnitSelectChange(currentProd.id, { torre: '', unidade: '' });
    }
  }, [currentProd?.id, currentCond?.id, currentCond?.numParcelas, condNumParcelas]);

  // Trocar de Torre/Unidade (por qualquer caminho) ou iniciar "Nova Simulação" equivale a clicar em "Limpar" no card
  // Fluxo de Entrada. Roda depois do render para já usar os padrões da nova torre (2ª Fase) e antes da
  // hidratação de uma simulação salva, que por vir depois prevalece.
  const chaveResetRef = useRef<string>([reinicioSimulacao, '', ''].join('|'));
  useEffect(() => {
    const chave = [reinicioSimulacao, selectedTorre, selectedUnidade].join('|');
    if (chave === chaveResetRef.current) return;
    chaveResetRef.current = chave;
    redefinirFluxoEntrada();
  }, [reinicioSimulacao, selectedTorre, selectedUnidade]);

  // Tabela vencida (data final de validade já passou em relação ao "Hoje é"
  // do cabeçalho) = trata como se não houvesse tabela nenhuma: zera as linhas
  // disponíveis para Torre/Unidade, bloqueando a simulação com preços
  // desatualizados até uma tabela nova ser importada.
  const tabelaVencida = isTabelaVencida(currentProd?.tableInfo?.validTo, currentDate);
  const tabelaFutura = isTabelaFutura(currentProd?.tableInfo?.validFrom, currentDate);
  const tabelaForaDaVigencia = tabelaVencida || tabelaFutura;

  // Get table rows for current product
  const tableRows = tabelaForaDaVigencia ? [] : (currentProd?.tableInfo?.rows || []);
  const uniqueTorres = React.useMemo(() => {
    return (Array.from(new Set(tableRows.map(r => String(r[1] || '').trim()).filter(t => t !== ''))) as string[])
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [tableRows]);

  // Torres habilitadas para simulação nesta política comercial (sempre a partir
  // da condição base — não depende de qual torre já está selecionada).
  const availableTorres = React.useMemo(() => {
    if (baseCond?.torresHabilitadas === undefined) return uniqueTorres;
    const allowed = (baseCond.torresHabilitadas || []).map(t => String(t || '').trim().toLowerCase());
    return uniqueTorres.filter(t => allowed.includes(String(t || '').trim().toLowerCase()));
  }, [uniqueTorres, baseCond?.torresHabilitadas]);

  // Validação estrita: se a torre ou unidade selecionada não estiver disponível, reseta a seleção
  useEffect(() => {
    if (!currentProd) return;

    if (selectedTorre) {
      const isTorreValid = availableTorres.some(t => t.toLowerCase() === selectedTorre.toLowerCase());
      if (!isTorreValid) {
        setSelectedTorre('');
        setSelectedUnidade('');
        onUnitSelectChange(currentProd.id, { torre: '', unidade: '' });
        return;
      }

      if (selectedUnidade) {
        const unitsOfCurrent = Array.from(new Set(
          tableRows
            .filter(r => String(r[1] || '').trim().toLowerCase() === selectedTorre.toLowerCase())
            .map(r => String(r[2] || '').trim())
            .filter(u => u !== '')
        ));

        const isUnidadeValid = unitsOfCurrent.some(u => String(u).toLowerCase() === selectedUnidade.toLowerCase());
        if (!isUnidadeValid) {
          setSelectedUnidade('');
          onUnitSelectChange(currentProd.id, { torre: selectedTorre, unidade: '' });
        }
      }
    }
  }, [availableTorres, currentProd?.id, currentCond?.id, tableRows]);

  // Filter units by selected torre
  const filteredUnits = selectedTorre
    ? (Array.from(new Set(
        tableRows
          .filter(r => String(r[1] || '').trim().toLowerCase() === selectedTorre.toLowerCase())
          .map(r => String(r[2] || '').trim())
          .filter(u => u !== '')
      )) as string[]).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    : [];

  // Find exact row if torre and unidade are chosen
  const matchingRow = (selectedTorre && selectedUnidade)
    ? tableRows.find(r => 
        String(r[1] || '').trim().toLowerCase() === selectedTorre.toLowerCase() &&
        String(r[2] || '').trim().toLowerCase() === selectedUnidade.toLowerCase()
      )
    : null;

  const hasUnitSelected = Boolean(selectedTorre && selectedUnidade && matchingRow);

  // Extracted row data
  const fase = matchingRow ? String(matchingRow[0] || '1ª') : '-';
  const tipologia = matchingRow ? String(matchingRow[5] || '2 Quartos') : '-';
  const areaPriv = matchingRow ? formatArea(matchingRow[3]) : '0,00 m²';
  const areaQuintal = matchingRow ? formatArea(matchingRow[4]) : '0,00 m²';

  // Preço de lista (exibição) e Desconto Construtora (matriz da política por Produto/Torre/
  // Tipologia): precoTabelaOriginal — base de todo o fluxo — já sai líquido do desconto.
  const precoTabelaLista = hasUnitSelected && matchingRow ? parseCurrency(matchingRow[7]) : 0;
  // O desconto encontrado na regra fica registrado (descontoConstrutoraRegra), mas só entra nas
  // contas quando o corretor o ativa (inicia sempre desligado a cada unidade selecionada).
  const descontoConstrutoraRegra = hasUnitSelected
    ? resolverDescontoConstrutora(currentCond?.descontosConstrutora, currentProd?.id, selectedTorre, tipologia, precoTabelaLista)
    : 0;
  // Pagamento à vista NÃO acumula: só o Desconto à Vista vale, sobre o Preço de Tabela cheio — Desconto
  // Construtora e Carta na Manga ficam zerados enquanto ele estiver ativo (o Ato Premiado é desligado no botão).
  const descontoConstrutora = descontoConstrutoraAtivo && !isPagamentoAVistaAtivoManual ? descontoConstrutoraRegra : 0;
  useEffect(() => { setDescontoConstrutoraAtivo(padraoConstrutoraLigado); setCartaNaManga(0); setCartaNaMangaAtiva(false); }, [selectedTorre, selectedUnidade, currentProd?.id]);
  // Desligada na Política da condição: card e linha somem da tela, o teto vira 0 (logo o valor efetivo também)
  // e qualquer valor digitado antes é apagado, para não voltar ao trocar de condição.
  const cartaNaMangaHabilitada = isCartaNaMangaHabilitada(currentCond);
  useEffect(() => {
    if (!currentCond || cartaNaMangaHabilitada) return;
    if (cartaNaManga !== 0) setCartaNaManga(0);
    if (cartaNaMangaAtiva) setCartaNaMangaAtiva(false);
  }, [currentCond, cartaNaMangaHabilitada, cartaNaManga, cartaNaMangaAtiva]);
  const cartaNaMangaMax = hasUnitSelected && cartaNaMangaHabilitada
    ? resolverCartaNaMangaMaximo(currentCond?.cartasNaManga, currentProd?.id, selectedTorre, tipologia, precoTabelaLista)
    : 0;
  const cartaNaMangaDigitada = Math.min(cartaNaManga, cartaNaMangaMax);
  // Só entra nas contas com o interruptor ligado e valor > 0.
  const cartaNaMangaEfetiva = !isPagamentoAVistaAtivoManual && cartaNaMangaAtiva && cartaNaMangaDigitada > 0 ? cartaNaMangaDigitada : 0;
  // Carta na Manga soma-se ao Desconto Construtora no abatimento do preço-base (cascata completa).
  const precoTabelaOriginal = Math.max(0, Math.round((precoTabelaLista - descontoConstrutora - cartaNaMangaEfetiva) * 100) / 100);
  const handleCartaNaMangaChange = (valor: number) => {
    const v = Math.min(Math.max(0, valor), cartaNaMangaMax);
    setCartaNaManga(v);
    if (v <= 0) setCartaNaMangaAtiva(false);
    else if (cartaNaManga <= 0) setCartaNaMangaAtiva(true);
    ajustarAposMudarDesconto();
  };
  const handleToggleCartaNaManga = () => {
    if (cartaNaMangaDigitada <= 0) return;
    setCartaNaMangaAtiva(v => !v);
    ajustarAposMudarDesconto();
  };
  const evaluation = hasUnitSelected && matchingRow ? parseCurrency(matchingRow[6]) : 0;

  // Desconto à Vista: aplicado sobre o Preço de Tabela ANTES de qualquer outro
  // cálculo do fluxo (Ato, ITBI, Pró-Soluto, motor do Parcelamento Morar etc.)
  // quando o botão "Pgtº à vista" (cabeçalho, igual ao Sinal c/ Morar) está
  // ativo — mesmo padrão já usado no Sinal c/ Morar (FichaMorar.tsx). O botão
  // "Parcelado/À Vista" mais simples (dentro do card do Ato) NUNCA usa este
  // preço com desconto — sempre lê precoTabelaOriginal diretamente, pra ficar
  // imune a este toggle.
  const descontoAVistaPctPolitica = currentCond?.descontoAVistaPct ?? 0;
  const valorDescontoAVista = isPagamentoAVistaAtivoManual && descontoVistaAtivo && precoTabelaOriginal > 0
    ? Math.round(precoTabelaOriginal * (descontoAVistaPctPolitica / 100) * 100) / 100
    : 0;
  const price = Math.max(0, Math.round((precoTabelaOriginal - valorDescontoAVista) * 100) / 100);

  // Taxa de Assinatura de Contrato (%) — exclusiva do Sinal c/ Banco Direto,
  // cadastrada em Políticas & Empreendimentos. Reduz o Risco Máximo Apurado
  // (o "Pró-Soluto Total c/ ITBI" bruto) para chegar no valor líquido — é
  // esse líquido que sugere o Ato (Imóvel), aparece em "Pró-Soluto Total c/
  // ITBI" e alimenta todo o resto do fluxo. A parcela (Tabela Price), mais
  // abaixo, é a única conta feita sobre o valor BRUTO (sem a redução).
  const taxaAssinaturaContratoPct = currentCond?.taxaAssinaturaContratoPct ?? 0;
  // % do Ato Premiado desta condição comercial (padrão histórico 10% quando a
  // política não define). 0% desliga completamente o desconto do Ato Premiado
  // nesta condição, mesmo com o botão "Ato Premiado" ligado na ficha.
  const pctAtoPremiadoCond = currentCond?.atoPremiadoPct ?? 0.10;
  const tetoDescontoAtoPremiado = Math.round(50000 * pctAtoPremiadoCond * 100) / 100;

  // Comissão Apartada: % sobre o Preço de Tabela (precoTabelaOriginal) MENOS o
  // Desconto do Ato Premiado — mesma base usada pela planilha de referência.
  // Ausente na política → 4% (mesmo padrão já citado no texto de política
  // padrão do app). Só existe (>0) quando a condição é a variante "Comissão
  // Apartada" — em qualquer outra condição fica em R$ 0,00, sem nenhum efeito
  // no restante da conta. O valor final (comissaoApartadaValor, que usa o
  // Desconto já resolvido) é calculado mais abaixo, depois de descontoAto —
  // ver o comentário lá para a explicação da referência circular envolvida.
  const pctComissaoApartadaCond = currentCond?.comissaoApartadaPct ?? 0.04;
  // Limites de parcelas da Comissão Apartada, configuráveis por condição
  // comercial em Políticas & Empreendimentos (padrão 1x a 6x).
  const minComissaoParcelas = Math.max(1, currentCond?.comissaoApartadaParcelasMin ?? 1);
  const maxComissaoParcelas = Math.max(minComissaoParcelas, currentCond?.comissaoApartadaParcelasMax ?? (currentCond?.comissaoApartadaParcelas ?? 6));
  const comissaoApartadaParcelasQtd = Math.min(
    maxComissaoParcelas,
    Math.max(minComissaoParcelas, comissaoParcelasManual ?? (currentCond?.comissaoApartadaParcelas ?? 6))
  );

  // ITBI depends on whether it's 1º Imóvel (Com Desconto) or 2º Imóvel (Sem Desconto)
  const itbiVal = (hasUnitSelected && matchingRow) 
    ? (isFirstHomeLocal ? parseCurrency(matchingRow[8]) : parseCurrency(matchingRow[9]))
    : 0;

  // Handle dropdown changes
  const handleTorreChange = (torre: string) => {
    setSelectedTorre(torre);
    setSelectedUnidade('');
    redefinirFluxoEntrada();
    if (currentProd) {
      onUnitSelectChange(currentProd.id, { torre, unidade: '' });
    }
  };

  const handleUnidadeChange = (unidade: string) => {
    setSelectedUnidade(unidade);
    redefinirFluxoEntrada();
    if (currentProd) {
      onUnitSelectChange(currentProd.id, { torre: selectedTorre, unidade });
    }
  };

  const handleProductDropdownChange = (prodId: string) => {
    const targetProd = products.find(p => p.id === prodId);
    if (targetProd && onSelectProduct) {
      const prodWithConds = ensureProductConditions({ ...targetProd });
      const firstCond = prodWithConds.conditions[0];
      onSelectProduct(prodWithConds, firstCond?.id || '');
    }
  };

  // Descarta os ajustes manuais do Ato / ITBI para o fluxo ser recalculado do zero.
  const resetarAjustesManuais = () => {
    setValAtoManual(null);
    setValAtoITBI(0);
    setItbiAtoManualFloor(null);
  };

  // Seletor "1º imóvel": alterna ITBI com/sem desconto (matchingRow[8]/[9]) e recalcula rateio e totais.
  const handleFirstHomeChange = (value: boolean) => {
    if (value === isFirstHomeLocal) return;
    setIsFirstHomeLocal(value);
    resetarAjustesManuais();
    onSimulationDataChange?.({ ...simulationData, isFirstHome: value });
  };

  // Seletor "% financiado" (80% / 90%): atualiza simulationData.finPercent, base do financiamento.
  const handleFinancingPercentageChange = (finPercent: 0.8 | 0.9) => {
    if (simulationData.finPercent === finPercent) return;
    resetarAjustesManuais();
    onSimulationDataChange?.({ ...simulationData, finPercent });
  };

  const handleConditionDropdownChange = (condId: string, targetTab?: ActiveTab) => {
    if (!currentProd) return;
    const targetCond = currentProd.conditions.find(c => c.id === condId);
    if (targetCond && onSelectCondition) {
      onSelectCondition(targetCond, targetTab);
    }
  };

  // Função isolada de limpeza exclusiva da Ficha de Análise
  const handleResetFicha = () => {
    setSelectedTorre('');
    setSelectedUnidade('');
    redefinirFluxoEntrada();
    if (currentProd) {
      onUnitSelectChange(currentProd.id, { torre: '', unidade: '' });
    }
    onShowToast('Ficha de Análise limpa com sucesso. Os dados da simulação foram mantidos.');
  };

  // FINANCIAL CALCULATIONS
  const income = simulationData.income || 0;
  // "Parcelamento Morar" não trabalha com Subsídio, FGTS nem Financiamento
  // Bancário — zerados aqui na origem, mesmo que o corretor tenha digitado
  // algum valor no Simulador, para que também não consumam desnecessariamente
  // o teto/cascata de recursos abaixo.
  const rawSubsidy = (hasUnitSelected && !isParcelamentoMorar) ? (simulationData.subsidy || 0) : 0;
  const rawFGTS = (hasUnitSelected && !isParcelamentoMorar) ? (simulationData.fgts || 0) : 0;
  const inputFinancing = (hasUnitSelected && !isParcelamentoMorar) ? (simulationData.financing || 0) : 0;

  const percent = simulationData.finPercent;
  const maxAllowed = (hasUnitSelected && evaluation > 0) ? (evaluation * percent) : 0;

  // Sinal Mínimo configurado na Política de Crédito da condição selecionada.
  // Em "Parcelamento Morar" o piso é um percentual do valor do imóvel (VGV),
  // não um valor fixo em reais como nas demais condições.
  const pmSinalMinimoPct = currentCond?.pmSinalMinimoPct ?? 10;
  const sinalMinimoPolicy = isParcelamentoMorar
    ? (hasUnitSelected ? Math.round(price * (pmSinalMinimoPct / 100) * 100) / 100 : 0)
    : (currentCond?.sinalMinimo ? parseCurrency(currentCond.sinalMinimo) : 2000);
  // sinalMinimoPolicy já resolve o piso correto em ambos os ramos acima
  // (inclusive um Sinal Mínimo de R$ 0,00 configurado explicitamente na
  // política) — não há necessidade de um segundo fallback aqui.
  const sinalMinimoVal = sinalMinimoPolicy;

  // Nunca "inventamos" um valor de financiamento: só usamos exatamente o que
  // foi digitado em "Financiamento Estimado" no Simulador (capado pelo teto
  // do banco/avaliação ou pelo preço, quando aplicável) — se nada foi
  // digitado (ou foi digitado 0), o financiamento considerado é 0, nunca um
  // percentual estimado da avaliação. Vale para toda condição comercial.
  let rawMaxFinanc = 0;
  if (hasUnitSelected && inputFinancing > 0) {
    if (maxAllowed > 0) {
      rawMaxFinanc = Math.min(inputFinancing, maxAllowed);
    } else if (price > 0) {
      rawMaxFinanc = Math.min(inputFinancing, price);
    } else {
      rawMaxFinanc = inputFinancing;
    }
  }

  // 1. DEFINIÇÃO DO TETO MÁXIMO DA OPERAÇÃO:
  // a) Não pode ultrapassar o Valor de Avaliação.
  // b) Não pode ultrapassar o Preço de Tabela deduzido do sinal mínimo da política de crédito.
  const valorAvaliacao = (hasUnitSelected && evaluation > 0) ? evaluation : price;
  const precoTabelaMenosSinalMin = (hasUnitSelected && price > 0) ? Math.max(0, price - sinalMinimoVal) : 0;
  const tetoMaximo = (hasUnitSelected && price > 0)
    ? Math.min(valorAvaliacao, precoTabelaMenosSinalMin)
    : 0;

  // 2. TRAVA DO TOTAL NEGOCIADO
  const somaRecursos = hasUnitSelected ? (rawMaxFinanc + rawSubsidy + rawFGTS) : 0;
  const totalNegociado = hasUnitSelected ? Math.min(somaRecursos, tetoMaximo) : 0;
  const totalNegoc = totalNegociado;

  // 3. ABSORÇÃO DO EXCESSO (CORTE EM CASCATA)
  let maxFinanc = rawMaxFinanc;
  let fgts = rawFGTS;
  let subsidy = rawSubsidy;

  // Pagamento à vista = 100% recurso próprio do cliente: nenhum financiamento
  // bancário, subsídio ou FGTS é considerado (mesmo que tenha sido digitado no
  // Simulador) — o Ato (Imóvel) absorve o preço com desconto inteiro, e Max
  // Financ./Subsídio/FGTS/Total Negoc. ficam todos em R$ 0,00. Mesma regra já
  // aplicada em FichaMorar.tsx (Sinal c/ Morar).
  if (isPagamentoAVistaAtivoManual) {
    maxFinanc = 0;
    fgts = 0;
    subsidy = 0;
  }

  if (hasUnitSelected && somaRecursos > tetoMaximo) {
    let excesso = somaRecursos - tetoMaximo;

    // a) Tire primeiro do Financiamento Bancário (até zerar)
    const abateFinanc = Math.min(maxFinanc, excesso);
    maxFinanc -= abateFinanc;
    excesso -= abateFinanc;

    // b) Se ainda sobrar excesso, tire do FGTS (até zerar)
    if (excesso > 0) {
      const abateFGTS = Math.min(fgts, excesso);
      fgts -= abateFGTS;
      excesso -= abateFGTS;
    }

    // c) Se ainda sobrar, tire do Subsídio
    if (excesso > 0) {
      const abateSubsidy = Math.min(subsidy, excesso);
      subsidy -= abateSubsidy;
      excesso -= abateSubsidy;
    }
  }

  // REFLEXO NO GAP INICIAL (SINAL TOTAL)
  const gapInicial = hasUnitSelected ? Math.max(0, price - totalNegoc) : 0;

  const itbiIsentoNaTabela = hasUnitSelected && !isFirstHomeLocal && isentoNoSegundoImovel(matchingRow?.[8], matchingRow?.[9]);
  const despCartorias = hasUnitSelected
    ? (itbiVal > 0 || itbiIsentoNaTabela ? itbiVal : (price * 0.0441))
    : 0;

  // ===================== MOTOR "PARCELAMENTO MORAR" =====================
  // Calculado em paralelo ao motor de "Sinal c/ Banco Direto" logo abaixo — os
  // dois nunca alimentam a tela ao mesmo tempo (isParcelamentoMorar decide
  // qual conjunto de valores é realmente usado), mas manter os dois cálculos
  // sempre executando evita qualquer risco de regressão no fluxo já testado
  // do Banco Direto: nada no bloco original precisou ser alterado ou
  // condicionado para este motor novo existir.
  // FONTE ÚNICA da data de entrega (Política do produto): fase da unidade selecionada (Torre + Unidade);
  // o campo legado único só entra como fallback. O badge de chaves, o PDF, o início do Pós-Obra e o
  // vencimento da Parcela Chaves (esta última menos os "meses antes" da política) partem desta data.
  const isPhase2ParaEntrega = hasUnitSelected && String(fase).includes('2');
  const deliveryDateRaw = (isPhase2ParaEntrega
    ? (currentProd?.deliveryDatePhase2 || currentProd?.deliveryDate)
    : (currentProd?.deliveryDatePhase1 || currentProd?.deliveryDate)) || '';
  const hojeRef = currentDate || getTodayLocalISO();
  const pmMesesObraAuto = hasUnitSelected ? monthsBetweenDates(hojeRef, deliveryDateRaw) : 0;
  // Qtd. Meses da Mensal de Obra é editável, mas só para DIMINUIR em relação à
  // sugestão automática (hoje -> habite-se) — nunca ultrapassá-la. O teto
  // (máximo) é sempre pmMesesObraAuto; o input já garante isso via `maximo`.
  const pmMesesObraQtd = pmMesesObraManual !== null
    ? Math.min(Math.max(0, pmMesesObraManual), pmMesesObraAuto)
    : pmMesesObraAuto;
  // Se o corretor reduziu o prazo de obra em relação ao sugerido, entende-se
  // que não haverá parcelamento pós-obra (quem paga a obra mais rápido está
  // sinalizando que vai quitar tudo até as chaves) — zera automaticamente.
  const pmObraReduzida = pmMesesObraManual !== null && pmMesesObraQtd < pmMesesObraAuto;

  // Vencimento da parcela intermediária final (chaves): quantidade de meses
  // antes do habite-se definida na política de crédito (não é editável na
  // ficha — é um parâmetro comercial, não algo que varia por simulação).
  const pmChavesMesesAntes = currentCond?.pmParcelaChavesMesesAntes ?? 2;
  const pmChavesDataStr = deliveryDateRaw ? vencimentoDasChaves(deliveryDateRaw, pmChavesMesesAntes, hojeRef) : '';
  const chavesVencimentoStr = pmChavesDataStr ? formatDateMonthYear(pmChavesDataStr) : '';

  // Intermediárias semestrais: sempre em Junho e Dezembro de cada ano, entre
  // hoje e o vencimento das chaves. Cada uma pode ser ligada/desligada
  // individualmente (padrão: todas ligadas) — permanecem disponíveis mesmo
  // com o prazo de obra reduzido, junto com a Parcela de Chaves.
  const pmSemestraisQtdAuto = hasUnitSelected ? contarSemestraisJunhoDezembro(hojeRef, pmChavesDataStr) : 0;
  const pmSemestraisDatasAuto = hasUnitSelected ? gerarDatasSemestrais(hojeRef, pmSemestraisQtdAuto) : [];
  const pmSemestraisDatas = pmSemestraisDatasAuto.map((dataAuto, idx) => (
    pmSemestralDatasManual[idx] ? `${pmSemestralDatasManual[idx]}-01` : dataAuto
  ));
  const pmSemestraisQtdEfetiva = pmSemestraisDatasAuto.filter((_, idx) => pmSemestralIndividualEnabled[idx] !== false).length;

  // Overrides de valor das intermediárias semestrais alinhados à ordem das
  // HABILITADAS (mesmo índice usado por pm.nSemestrais/pm.valoresSemestrais
  // no motor de cálculo) — pula as desligadas, preservando a ordem
  // cronológica das demais.
  const pmSemestraisEnabledIdxs = pmSemestraisDatasAuto
    .map((_, idx) => idx)
    .filter(idx => pmSemestralIndividualEnabled[idx] !== false);
  const pmSemestraisValoresManuais = pmSemestraisEnabledIdxs.map(idx => (
    pmSemestralValorManual[idx] !== undefined ? pmSemestralValorManual[idx] : null
  ));

  // Teto de parcelas do Pós-Obra: o configurado na Política de Crédito (Qtd. Parcelas Pós-Obra; fallback 12).
  const pmMaxPosObraMeses = Math.max(0, currentCond?.pmQtdParcelasPosObra ?? 12);
  // Regra "Apenas Fase Obra" (Torre × Tipologia, Políticas): a unidade não tem Pós-Obra — o motor zera o
  // bloco, concentra o saldo na Obra (Mensal, Semestrais, Chaves) até os tetos e o excedente vai para o Ato.
  const pmApenasFaseObra = isParcelamentoMorar && isApenasFaseObra(baseCond, selectedTorre, tipologia);
  const pmPosObraQtd = (pmObraReduzida || pmApenasFaseObra)
    ? 0
    : Math.min(pmMaxPosObraMeses, pmQtdPosObraManual !== null ? pmQtdPosObraManual : pmMaxPosObraMeses);

  // Datas de início: a 1ª mensal de obra vence no mês seguinte à venda; a 1ª
  // parcela pós-obra vence no mês seguinte à entrega (habite-se), nunca antes da data-base.
  const pmMensalObraDataInicioStr = hasUnitSelected ? subtractMonthsFromDate(hojeRef, -1) : '';
  const pmMensalObraDataInicio = pmMensalObraDataInicioStr ? formatDateMonthYear(pmMensalObraDataInicioStr) : '';
  const pmPosObraDataInicioStr = (hasUnitSelected && deliveryDateRaw) ? inicioDoPosObra(deliveryDateRaw, hojeRef) : '';
  const pmPosObraDataInicio = pmPosObraDataInicioStr ? formatDateMonthYear(pmPosObraDataInicioStr) : '';

  // Valor de "Ato (Imóvel)" (opção "À Vista") que quita tudo de uma vez,
  // trazendo o saldo inteiro para o Ato — mesmo mecanismo do Banco Direto:
  // ponto fixo ato* = base - desconto(ato*), calculado sobre o financiamento
  // bancário eventual (maxFinanc) já descontando as mensais 30d/60d (que
  // continuam sendo pagas à parte e são somadas de volta ao final, mesma
  // convenção de valAtoManual). Precisa ser calculado ANTES do motor porque,
  // quando ativo, ele também zera os demais blocos (ver chamada abaixo) —
  // no motor novo eles não são mais "o que sobra do Ato", são calculados de
  // forma independente, então só reduzir o Ato não bastaria para esvaziá-los.
  const pmMensaisAntecipadas = (mensal1Ativa ? (valParc2 || 0) : 0) + (mensal2Ativa ? (valParc3 || 0) : 0);
  // No Parcelamento Morar não existe financiamento bancário nem FGTS: quitar
  // o Pró-Soluto já É quitar tudo. Por isso aqui só existe o botão "Pgtº à
  // vista" (cabeçalho) — o card "Ato (Imóvel)" não tem um segundo botão
  // separado, e pmIsAVistaActive aponta direto pro mesmo estado explícito.
  const pmIsAVistaActive = isPagamentoAVistaAtivoManual;

  const pmParams: Parameters<typeof calcularParcelamentoMorar>[0] = {
    price,
    renda: income,
    // Esta condição não trabalha com subsídio nem FGTS — apenas financiamento
    // bancário eventual (maxFinanc), Sinal e o parcelamento direto com a Morar.
    recursos: hasUnitSelected ? maxFinanc : 0,
    valAtoManual,
    isAtoPremiadoEnabled,
    pctSinalMinimo: pmSinalMinimoPct,
    pctRiscoRenda: currentCond?.riscoRendaPct ?? 40,
    mesesObraQtd: pmMesesObraQtd,
    semestraisQtd: pmSemestraisQtdEfetiva,
    posObraQtd: pmPosObraQtd,
    pctSemestralMax: currentCond?.pmParcelaSemestralMaxPct ?? 4,
    pctChavesMax: currentCond?.pmParcelaChavesMaxPct ?? 15,
    pctPosObraMax: currentCond?.pmRiscoProSolutoPosObraPct ?? 5,
    // "À Vista" ativo: zera os demais blocos (todo o saldo já foi
    // direcionado para o Ato acima) — do contrário eles continuariam
    // usando seus tetos normais, já que no motor novo não dependem mais do
    // Ato para existir.
    posObraValorManual: pmIsAVistaActive ? 0 : pmPosObraValorManual,
    chavesValorManual: pmIsAVistaActive ? 0 : pmChavesValorManual,
    // Um array vazio NÃO zera as semestrais: o motor só reconhece um override
    // quando `semestraisValoresManuais[idx]` está definido (`!== null/undefined`)
    // — com `[]`, todo índice cai em `undefined` e volta a usar o valor
    // sugerido automático. Precisa de um 0 explícito em cada posição.
    semestraisValoresManuais: pmIsAVistaActive ? Array(pmSemestraisQtdEfetiva).fill(0) : pmSemestraisValoresManuais,
    mensalObraValorManual: pmIsAVistaActive ? 0 : pmMensalObraValorManual,
    parcelaMinimaMensalObra: currentCond?.pmParcelaMinimaMensalObra ?? 200,
    parcelaMinimaSemestral: currentCond?.pmParcelaMinimaSemestral ?? 200,
    parcelaMinimaPosObra: currentCond?.pmParcelaMinimaPosObra ?? 200,
    mensaisAntecipadas: pmMensaisAntecipadas,
    atoTravado: !!pmLocks['ato'] && !pmIsAVistaActive,
    chavesHabilitada: pmIsAVistaActive ? false : pmChavesEnabled,
    atoPremiadoPct: currentCond?.atoPremiadoPct
  };
  const pm = calcularParcelamentoMorar(pmParams);
  // Ato SUGERIDO PADRÃO: o que o sistema calcula ao abrir a unidade/condição — mesmo motor, sem nenhuma
  // edição manual (Ato e parcelas no automático da Política de Crédito).
  const pmSugerido = isParcelamentoMorar ? calcularParcelamentoMorar({
    ...pmParams,
    valAtoManual: null,
    posObraValorManual: pmIsAVistaActive ? 0 : null,
    chavesValorManual: pmIsAVistaActive ? 0 : null,
    semestraisValoresManuais: pmIsAVistaActive ? Array(pmSemestraisQtdEfetiva).fill(0) : [],
    mensalObraValorManual: pmIsAVistaActive ? 0 : null
  }) : pm;
  // Limites da política por rubrica (mesma base do motor: valor do imóvel líquido do desconto do Ato Premiado).
  // Passar do limite só pinta o campo de vermelho — não trava nem altera o cálculo (o Ato absorve a diferença).
  const pmValorUtilizado = Math.max(0, price - pm.descontoAtoPremiado - (hasUnitSelected ? maxFinanc : 0));
  // Tetos da política sobre a base LÍQUIDA (imóvel − Desconto do Ato Premiado − recursos): a mesma base do
  // gráfico de Percentuais de Comprometimento, então uma série no teto aparece exatamente com o % da política.
  const pmTetoSemestral = pmValorUtilizado * ((currentCond?.pmParcelaSemestralMaxPct ?? 4) / 100);
  const pmTetoChaves = pmValorUtilizado * ((currentCond?.pmParcelaChavesMaxPct ?? 15) / 100);
  // Conferência do fluxo: tudo que foi distribuído (Ato + 1ª/2ª Mensal + Mensais + Semestrais + Chaves +
  // Pós-Obra) contra o valor líquido da negociação (imóvel − desconto do Ato Premiado − recursos).
  const pmTotalDistribuido = Math.round((pm.atoEfetivo + pmMensaisAntecipadas + pm.saldoAPagarDireto) * 100) / 100;
  const pmValorAlvoDistribuicao = Math.round(pmValorUtilizado * 100) / 100;
  // "Sinal Total" (Operação Bancária): o líquido da negociação fora a 1ª/2ª Mensal. Sai do preço e dos descontos,
  // não da soma das parcelas, para acompanhar na hora qualquer desconto ligado ou desligado.
  const pmSinalTotal = Math.max(0, Math.round((pmValorAlvoDistribuicao - pmMensaisAntecipadas) * 100) / 100);
  const pmDiferencaDistribuido = Math.round((pmTotalDistribuido - pmValorAlvoDistribuicao) * 100) / 100;

  // Passos dos botões +/- vêm da Política de Crédito (0 desativa os botões daquele campo).
  const pmPassoMensal = currentCond?.pmPassoMensalObra ?? 100;
  const pmPassoSemestral = currentCond?.pmPassoSemestral ?? 500;
  const pmPassoChaves = currentCond?.pmPassoChaves ?? 1000;
  const pmPassoAto = currentCond?.pmPassoAto ?? 1000;
  const pmPassoPosObra = currentCond?.pmPassoPosObra ?? 100;

  // ===================== CADEADOS + EQUALIZAÇÃO PROPORCIONAL =====================
  // Blocos do fluxo (valor TOTAL de cada um). O total a fechar é o que o motor já distribui hoje
  // (Ato + demais séries); o Ato aberto é o resíduo exato do motor, então a soma nunca fura.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const pmBlocos: { chave: string; valor: number; ativo: boolean }[] = isParcelamentoMorar ? [
    { chave: 'ato', valor: pm.atoEfetivo, ativo: true },
    { chave: 'mensal', valor: pm.valorMensalObraTotal, ativo: pm.nMensaisObra > 0 },
    ...pmSemestraisEnabledIdxs.map((idx, rank) => ({ chave: `sem-${idx}`, valor: pm.valoresSemestrais[rank] || 0, ativo: true })),
    { chave: 'chaves', valor: pm.valorChaves, ativo: pmChavesEnabled && !pmIsAVistaActive },
    { chave: 'pos', valor: pm.valorPosObraTotal, ativo: pm.qtdParcelasPosObra > 0 && !pmObraReduzida && !pmApenasFaseObra }
  ] : [];

  // `travado` = como o cadeado do Ato vai ficar depois desta gravação (ver atoParaGravar).
  const pmGravarAto = (exibido: number, travado: boolean = !!pmLocks['ato']) => {
    setValAtoManual(atoParaGravar(exibido, pmMensaisAntecipadas, travado, pm.sinalMinimoCalculado));
  };

  const pmAplicarValorBloco = (chave: string, total: number) => {
    const t = r2(Math.max(0, total));
    if (chave === 'ato') pmGravarAto(t);
    else if (chave === 'mensal') setPmMensalObraValorManual(pm.nMensaisObra > 0 ? r2(t / pm.nMensaisObra) : null);
    else if (chave === 'chaves') setPmChavesValorManual(t);
    else if (chave === 'pos') setPmPosObraValorManual(pm.qtdParcelasPosObra > 0 ? r2(t / pm.qtdParcelasPosObra) : null);
    else if (chave.startsWith('sem-')) {
      const idx = Number(chave.slice(4));
      setPmSemestralValorManual(prev => ({ ...prev, [idx]: t }));
    }
  };

  // Teto (valor TOTAL do bloco) pela Política de Crédito sobre a base líquida de um dado Ato
  // (o Desconto do Ato Premiado depende do Ato). Sem Ato informado, usa o Ato atual.
  const pmTetoBlocoPara = (chave: string, baseLiquida: number): number => {
    const capRendaParcela = income > 0 ? income * ((currentCond?.riscoRendaPct ?? 40) / 100) : 0;
    if (chave === 'mensal') return capRendaParcela * pm.nMensaisObra;
    if (chave.startsWith('sem-')) return baseLiquida * ((currentCond?.pmParcelaSemestralMaxPct ?? 4) / 100);
    if (chave === 'chaves') return baseLiquida * ((currentCond?.pmParcelaChavesMaxPct ?? 15) / 100);
    if (chave === 'pos') {
      const qtd = pm.qtdParcelasPosObra;
      if (qtd <= 0) return 0;
      const porImovel = baseLiquida * ((currentCond?.pmRiscoProSolutoPosObraPct ?? 5) / 100);
      return income > 0 ? Math.min(porImovel, capRendaParcela * qtd) : porImovel;
    }
    return Infinity;
  };
  const pmTetoBloco = (chave: string): number => pmTetoBlocoPara(chave, pmValorUtilizado);

  // ===================== REDISTRIBUIÇÃO (função pura em utils/parcelamentoMorarRedistribuicao) =====================
  // O DetailsView só monta o contexto (valores atuais, tetos, pisos e cadeados) e aplica o resultado.
  const pmPctAto = Math.max(0, currentCond?.atoPremiadoPct ?? ATO_PREMIADO_PCT_PADRAO);
  const pmDesc = (ato: number) => (isAtoPremiadoEnabled ? calcularDescontoAtoPremiado(ato, pmPctAto) : 0);
  const pmBaseNegociacao = Math.max(0, price - (hasUnitSelected ? maxFinanc : 0));
  const pmMsgPisoSinal = `O Sinal não pode ser inferior ao limite mínimo da Política de Crédito (${String(pmSinalMinimoPct).replace('.', ',')}%).`;

  const pmContexto = (): PmContexto => ({
    blocos: pmBlocos.filter(b => b.ativo).map(b => ({
      chave: b.chave,
      valor: b.valor,
      teto: b.chave === 'ato' ? Infinity : pmTetoBloco(b.chave),
      piso: b.chave === 'ato' ? pm.sinalMinimoCalculado : 0,
      travado: !!pmLocks[b.chave],
      meses: b.chave === 'mensal' ? pm.nMensaisObra : b.chave === 'pos' ? pm.qtdParcelasPosObra : undefined
    })),
    totalPara: (ato: number) => r2(pmBaseNegociacao - pmDesc(ato) - pmMensaisAntecipadas),
    tetoPara: (chave: string, ato: number) => pmTetoBlocoPara(chave, Math.max(0, pmBaseNegociacao - pmDesc(ato)))
  });

  // Grava todos os blocos ativos e o Ato de uma vez e fecha o cadeado de quem foi editado.
  const pmAplicarValores = (valores: Record<string, number>, travar: string, fecharCadeado = true) => {
    pmBlocos.filter(b => b.ativo && b.chave !== 'ato').forEach(b => pmAplicarValorBloco(b.chave, valores[b.chave] ?? b.valor));
    const atoNovo = valores.ato ?? pm.atoEfetivo;
    const atoSegueTravado = travar === 'ato' ? fecharCadeado : !!pmLocks['ato'];
    // Ato elevado ao piso e que não mudou: o valor travado continua guardado e volta quando o piso descer.
    if (!(pm.atoElevadoAoPiso && atoSegueTravado && Math.abs(atoNovo - pm.atoEfetivo) < 0.005)) pmGravarAto(atoNovo, atoSegueTravado);
    setPmLocks(prev => ({ ...prev, [travar]: fecharCadeado }));
  };

  // porPasso = clique em − / +: se o passo inteiro passar do limite possível, encosta no limite exato (centavos).
  // Pós-Obra acima da política: total acima do % máx. pró-soluto do imóvel ou parcela acima do limite de renda.
  const pmPosExcede = (() => {
    const qtd = pm.qtdParcelasPosObra;
    if (qtd <= 0) return false;
    const capRendaParcela = income > 0 ? income * ((currentCond?.riscoRendaPct ?? 40) / 100) : 0;
    const totalAcima = pm.valorPosObraTotal > pmTetoBlocoPara('pos', pmValorUtilizado) + 0.01;
    const parcelaAcima = capRendaParcela > 0 && pm.valorPosObraParcela > capRendaParcela + 0.01;
    return totalAcima || parcelaAcima;
  })();

  const pmEditarBloco = (chave: string, novoTotal: number, porPasso = false, travar = true, desfazer?: () => void) => {
    const res = exigirAlocacaoTotal(pmContexto(), porPasso
      ? redistribuirPorPasso(pmContexto(), chave, novoTotal, pmMsgPisoSinal)
      : redistribuirParcelamentoMorar(pmContexto(), chave, novoTotal, pmMsgPisoSinal), chave);
    if (res.aviso) onShowToast?.(res.aviso);
    if (res.tipo === 'bloqueado') return;
    if (res.tipo === 'modal') {
      setPmDestinoPendente({ origem: chave, valores: res.valores, diferenca: res.diferenca, modo: res.modo, travar, desfazer, base: res.base });
      return;
    }
    pmAplicarValores(res.valores, chave, travar);
  };

  // Contexto de onde a janela parte: o fluxo atual ou o plano quase fechado que ficou pendente.
  const pmContextoDe = (base?: Record<string, number>): PmContexto => {
    const ctx = pmContexto();
    return base ? { ...ctx, blocos: ctx.blocos.map(b => ({ ...b, valor: base[b.chave] ?? b.valor })) } : ctx;
  };

  // Resolve o modal: força a diferença no destino escolhido e aplica tudo junto (Ato incluso).
  // Enquanto sobrar diferença nada é aplicado: a janela continua aberta pedindo o destino do resto.
  const pmConfirmarDestino = (destino: PmDestino) => {
    const pend = pmDestinoPendente;
    if (!pend) return;
    const ctx = pmContextoDe(pend.base);
    const res = aplicarDestinoParcelamentoMorar(ctx, pend.valores, pend.origem, pend.modo, pend.diferenca, destino);
    const sobra = diferencaNaoAlocada(ctx, res.valores);
    if (Math.abs(sobra) >= 0.005) {
      const atuais: Record<string, number> = Object.fromEntries(ctx.blocos.map(b => [b.chave, b.valor]));
      if (pend.origem in atuais) atuais[pend.origem] = pend.valores[pend.origem] ?? atuais[pend.origem];
      if (Math.abs(sobra) < Math.abs(diferencaNaoAlocada(ctx, atuais)) - 0.001) {
        setPmDestinoPendente({ ...pend, valores: res.valores, base: res.valores, diferenca: Math.abs(sobra), modo: sobra > 0 ? 'jogar' : 'descontar' });
        return;
      }
      // 1 ou 2 centavos podem ser impossíveis pelo arredondamento do Desconto Ato; acima disso, escolha outro.
      if (Math.abs(sobra) > 0.02) { onShowToast?.('Esse campo não consegue receber a diferença. Escolha outro destino ou cancele.'); return; }
    }
    setPmDestinoPendente(null);
    if (res.aviso) onShowToast?.(res.aviso);
    // 'fluxo' = a janela veio de um reequilíbrio, não de um campo: só o cadeado do Ato é preservado.
    pmAplicarValores(res.valores, pend.origem === 'fluxo' ? 'ato' : pend.origem, pend.travar !== false);
  };

  // Mudar prazos, ligar/desligar um desconto, uma Semestral ou a Parcela Chaves faz o fluxo deixar de fechar, e as parcelas
  // já ajustadas ficam com valor fixo: no render seguinte (já com o estado novo) a diferença é distribuída entre
  // as de cadeado aberto. Só esses cliques pedem isso — reabrir uma simulação salva mantém os valores gravados.
  const pmReequilibrarRef = useRef<boolean>(false);
  // Como voltar ao estado de antes do último clique, se o usuário cancelar a escolha de destino.
  const pmDesfazerRef = useRef<(() => void) | undefined>(undefined);
  // Chamado no próprio clique: os valores ainda são os de antes da troca.
  const pmPedirReequilibrio = (desfazer: () => void) => {
    pmDesfazerRef.current = desfazer;
    pmReequilibrarRef.current = true;
  };
  const pmLembrarDescontos = () => {
    const anterior: DescontosDaFicha = { atoPremiado: isAtoPremiadoEnabled, construtora: descontoConstrutoraAtivo, cartaNaManga, cartaNaMangaAtiva };
    pmPedirReequilibrio(() => desfazerDescontos(anterior, {
      atoPremiado: setIsAtoPremiadoEnabled,
      construtora: setDescontoConstrutoraAtivo,
      cartaNaManga: setCartaNaManga,
      cartaNaMangaAtiva: setCartaNaMangaAtiva
    }));
  };
  const pmTemAjusteManual = () => valAtoManual !== null || pmMensalObraValorManual !== null || pmChavesValorManual !== null
    || pmPosObraValorManual !== null || Object.keys(pmSemestralValorManual).length > 0;
  // Com o fluxo já ajustado, a parcela desmarcada guarda o valor que tinha: ao ser remarcada volta com ele
  // (no automático voltaria zerada, porque as demais já ocupam todo o saldo).
  const pmAlternarSemestral = (idx: number, ativa: boolean) => {
    const anteriores = pmSemestralIndividualEnabled;
    const valoresAnteriores = pmSemestralValorManual;
    pmPedirReequilibrio(() => {
      setPmSemestralIndividualEnabled(anteriores);
      setPmSemestralValorManual(valoresAnteriores);
    });
    const rank = pmSemestraisEnabledIdxs.indexOf(idx);
    if (!ativa && rank >= 0 && pmTemAjusteManual()) {
      setPmSemestralValorManual({ ...valoresAnteriores, [idx]: pm.valoresSemestrais[rank] || 0 });
    }
    setPmSemestralIndividualEnabled({ ...anteriores, [idx]: ativa });
  };
  const pmAlternarChaves = (ativa: boolean) => {
    const valorAnterior = pmChavesValorManual;
    pmPedirReequilibrio(() => {
      setPmChavesEnabled(!ativa);
      setPmChavesValorManual(valorAnterior);
    });
    if (!ativa && pmTemAjusteManual()) setPmChavesValorManual(pm.valorChaves);
    setPmChavesEnabled(ativa);
  };
  const pmAlterarMesesObra = (qtd: number | null) => {
    if (qtd === pmMesesObraManual) return;
    const obraAnterior = pmMesesObraManual;
    pmPedirReequilibrio(() => setPmMesesObraManual(obraAnterior));
    setPmMesesObraManual(qtd);
  };
  const pmAlterarMesesPosObra = (qtd: number | null) => {
    const nova = qtd === null ? null : Math.min(pmMaxPosObraMeses, qtd);
    // + no Pós-Obra com a Obra reduzida: a Obra volta ao prazo máximo e o Pós-Obra segue normal
    const restauraObra = (qtd ?? 0) > 0 && pmObraReduzida;
    if (nova === pmQtdPosObraManual && !restauraObra) return;
    const obraAnterior = pmMesesObraManual;
    const posAnterior = pmQtdPosObraManual;
    pmPedirReequilibrio(() => {
      setPmMesesObraManual(obraAnterior);
      setPmQtdPosObraManual(posAnterior);
    });
    if (restauraObra) setPmMesesObraManual(null);
    setPmQtdPosObraManual(nova);
  };
  // Antes de devolver um campo ao automático (ou destravar o Ato): guarda valores e cadeados para o Cancelar.
  const pmLembrarValores = () => {
    const foto = { travas: pmLocks, ato: valAtoManual, mensal: pmMensalObraValorManual, chaves: pmChavesValorManual, pos: pmPosObraValorManual, semestrais: pmSemestralValorManual };
    pmPedirReequilibrio(() => {
      setPmLocks(foto.travas);
      setValAtoManualRaw(foto.ato);
      setPmMensalObraValorManual(foto.mensal);
      setPmChavesValorManual(foto.chaves);
      setPmPosObraValorManual(foto.pos);
      setPmSemestralValorManual(foto.semestrais);
    });
  };
  // 1ª/2ª Mensal: o valor de antes é guardado ao entrar no campo; a redistribuição roda ao sair dele.
  const pmMensalAntesRef = useRef<{ primeira: number; segunda: number }>({ primeira: 0, segunda: 0 });
  const pmCancelarDestino = () => {
    pmDestinoPendente?.desfazer?.();
    setPmDestinoPendente(null);
  };
  useEffect(() => {
    if (!pmReequilibrarRef.current) return;
    pmReequilibrarRef.current = false;
    // Sem ajuste manual o motor já recalcula tudo sozinho; no Pgtº à vista o Ato quita o total.
    if (!isParcelamentoMorar || !hasUnitSelected || pmIsAVistaActive || !pmTemAjusteManual()) return;
    const res = exigirAlocacaoTotal(pmContexto(), reequilibrarParcelamentoMorar(pmContexto()), 'fluxo');
    if (res?.tipo === 'aplicar') {
      if (res.aviso) onShowToast?.(res.aviso);
      pmAplicarValores(res.valores, 'ato', !!pmLocks['ato']);
    }
    else if (res?.tipo === 'modal') {
      setPmDestinoPendente({ origem: 'fluxo', valores: res.valores, diferenca: res.diferenca, modo: res.modo, travar: !!pmLocks['ato'], desfazer: pmDesfazerRef.current, base: res.base });
    }
  });

  // Troca de desconto que muda o preço (Construtora / Carta na Manga). No Parcelamento Morar o Ato é
  // mantido e as parcelas se ajustam; nas demais condições o Ato volta ao sugerido para o preço novo.
  const ajustarAposMudarDesconto = () => {
    if (isParcelamentoMorar) pmLembrarDescontos();
    else setValAtoManual(null);
  };

  const alternarAtoPremiado = (ativo: boolean) => {
    pmLembrarDescontos();
    setIsAtoPremiadoEnabled(ativo);
  };

  // Limpar o campo (null) devolve o bloco ao automático e abre o cadeado dele.
  const pmLimparBloco = (chave: string) => {
    pmLembrarValores();
    setPmLocks(prev => ({ ...prev, [chave]: false }));
    if (chave === 'ato') setValAtoManual(null);
    else if (chave === 'mensal') setPmMensalObraValorManual(null);
    else if (chave === 'chaves') setPmChavesValorManual(null);
    else if (chave === 'pos') setPmPosObraValorManual(null);
    else if (chave.startsWith('sem-')) {
      const idx = Number(chave.slice(4));
      setPmSemestralValorManual(prev => { const n = { ...prev }; delete n[idx]; return n; });
    }
  };

  // ↺ do Ato: volta ao Ato sugerido padrão (sem override manual, cadeado do Ato aberto).
  //  - Nenhuma parcela travada: limpa as edições do Ato e das parcelas — o motor recalcula tudo pela política
  //    e chega exatamente ao fluxo sugerido.
  //  - Há parcelas travadas: elas ficam como estão; o Ato vai para o sugerido e a diferença é redistribuída
  //    entre as de cadeado aberto (se não couber, abre o modal "para onde jogar / de onde descontar").
  const pmAtoSugerido = pmSugerido.atoEfetivo;
  const pmAtoNoSugerido = Math.abs(pm.atoEfetivo - pmAtoSugerido) < 0.01;
  const pmRestaurarAto = () => {
    const travadas = pmBlocos.filter(b => b.ativo && b.chave !== 'ato' && pmLocks[b.chave]);
    if (travadas.length === 0) {
      setPmLocks({});
      setValAtoManual(null);
      setPmMensalObraValorManual(null);
      setPmSemestralValorManual({});
      setPmChavesValorManual(null);
      setPmPosObraValorManual(null);
      onShowToast?.('Ato restaurado para o valor sugerido.');
      return;
    }
    const travaAnterior = !!pmLocks['ato'];
    if (pmAtoNoSugerido) { pmLembrarValores(); setPmLocks(prev => ({ ...prev, ato: false })); setValAtoManual(null); return; }
    const atoAnterior = valAtoManual;
    // Abrindo o cadeado, o valor guardado passa para a forma de Ato aberto (o exibido não muda).
    if (travaAnterior) pmGravarAto(pm.atoEfetivo, false);
    setPmLocks(prev => ({ ...prev, ato: false }));
    pmEditarBloco('ato', pmAtoSugerido, false, false, () => {
      setValAtoManualRaw(atoAnterior);
      setPmLocks(prev => ({ ...prev, ato: travaAnterior }));
    });
  };

  const pmAlternarTrava = (chave: string) => {
    if (pmLocks[chave]) {
      if (chave === 'ato') pmLembrarValores();
      setPmLocks(prev => ({ ...prev, [chave]: false }));
      if (chave === 'ato') setValAtoManual(null);
      return;
    }
    const b = pmBlocos.find(x => x.chave === chave);
    // congela o valor atual (o Ato é guardado já como travado)
    if (b) { if (chave === 'ato') pmGravarAto(b.valor, true); else pmAplicarValorBloco(chave, b.valor); }
    setPmLocks(prev => ({ ...prev, [chave]: true }));
  };

  const pmEqualizarTudo = () => {
    setPmLocks({});
    setValAtoManual(null);
    setPmMensalObraValorManual(null);
    setPmSemestralValorManual({});
    setPmChavesValorManual(null);
    setPmPosObraValorManual(null);
    onShowToast?.('Cadeados destravados e fluxo recalculado pela política.');
  };

  // Percentuais de comprometimento de cada grupo do Parcelamento Morar,
  // usados no gráfico de barras logo abaixo do Bloco 4 — cada grupo em
  // relação à sua própria base: Mensais é % da Renda (mesmo teto rígido do
  // motor de cálculo); os demais são % do valor do Imóvel já líquido do
  // desconto do Ato Premiado (price - pm.descontoAtoPremiado) — o mesmo
  // "Valor Utilizado" que o motor de cálculo usa internamente como base de
  // todos os tetos percentuais dos blocos de imóvel.
  const pmComprometimentoData: { name: string; value: number; base: 'Imóvel' | 'Renda'; excede?: boolean }[] = [];
  if (isParcelamentoMorar) {
    const pmValorImovelBase = Math.max(0, price - pm.descontoAtoPremiado);
    pmComprometimentoData.push({
      name: 'Sinal',
      // Sinal = ATO (IMÓVEL) líquido sobre o valor do imóvel, sem somar Desconto Ato/Ato Premiado:
      // no piso (10% do imóvel) a barra mostra exatamente 10,00%.
      value: price > 0 ? (pm.atoEfetivo / price) * 100 : 0,
      base: 'Imóvel'
    });
    if (pm.nMensaisObra > 0) {
      pmComprometimentoData.push({ name: 'Mensais', value: pm.pctRendaMensalObra, base: 'Renda', excede: pm.excedeRiscoRenda });
    }
    pmSemestraisEnabledIdxs.forEach((_, rank) => {
      pmComprometimentoData.push({
        name: `Inter ${rank + 1}`,
        value: pmValorImovelBase > 0 ? ((pm.valoresSemestrais[rank] || 0) / pmValorImovelBase) * 100 : 0,
        base: 'Imóvel',
        excede: (pm.valoresSemestrais[rank] || 0) > pmTetoSemestral + 0.01
      });
    });
    if (pmChavesEnabled && pm.valorChaves > 0) {
      pmComprometimentoData.push({
        name: 'Chaves',
        value: pmValorImovelBase > 0 ? (pm.valorChaves / pmValorImovelBase) * 100 : 0,
        base: 'Imóvel',
        excede: pm.valorChaves > pmTetoChaves + 0.01
      });
    }
    // Total sobre o Imóvel (soma de TODAS as parcelas) e parcela mensal sobre a Renda.
    pmComprometimentoData.push(...barrasDoPosObra({
      qtdParcelas: pm.qtdParcelasPosObra,
      total: pm.valorPosObraTotal,
      parcela: pm.valorPosObraParcela,
      valorImovel: pmValorImovelBase,
      tetoTotal: pmValorUtilizado * ((currentCond?.pmRiscoProSolutoPosObraPct ?? 5) / 100),
      renda: income,
      pctRendaMax: currentCond?.riscoRendaPct ?? 40
    }));
  }

  // Lista das intermediárias semestrais habilitadas, com data e valor, para
  // exibição na Ficha em PDF do Parcelamento Morar (mesma numeração de
  // "Semestral N" do Bloco 3 na tela).
  const pmSemestraisList = isParcelamentoMorar
    ? pmSemestraisDatas
        .map((dataStr, idx) => ({ idx, dataStr, ativa: pmSemestralIndividualEnabled[idx] !== false }))
        .filter(s => s.ativa)
        .map(s => {
          const rank = pmSemestraisEnabledIdxs.indexOf(s.idx);
          return {
            label: `Semestral ${s.idx + 1}`,
            data: formatDateMonthYear(s.dataStr),
            valor: pm.valoresSemestrais[rank] || 0
          };
        })
    : [];

  // ITBI ainda não alocado para "Pagamento ITBI no Ato" DIGITADO pelo corretor
  // (itbiAtoManualFloor, não o valAtoITBI exibido em tela — que pode já incluir
  // uma migração automática anterior, ver mais abaixo). É o ponto de partida
  // para a migração automática: o quanto ainda "precisa de um lugar".
  const valorTotalITBI = isPagamentoAVistaAtivoManual ? 0 : despCartorias;
  const itbiFloorManual = Math.min(itbiAtoManualFloor ?? 0, valorTotalITBI);
  const saldoITBIAntesDaMigracao = Math.max(0, valorTotalITBI - itbiFloorManual);

  // --- CÁLCULO ITERATIVO (RESOLUÇÃO DE REFERÊNCIA CIRCULAR COMO NO EXCEL) ---
  const riskCalcInitial = calculatePolicyRiskValues(
    currentProd,
    currentCond,
    income,
    qtdMensais,
    price,
    despCartorias,
    evaluation,
    0,
    inputFinancing,
    rawSubsidy,
    rawFGTS,
    percent
  );
  const vpValRiscoRenda = riskCalcInitial.vpVal;
  const riscoImovelPctDec = (currentCond?.riscoImovelPct !== undefined ? currentCond.riscoImovelPct : 25) / 100;

  let riscoMaximoApuradoBruto = 0;
  let taxaBancaria = 0;
  // "riscoMaximoApuradoTX" da planilha: menor teto da política (imóvel x renda) MENOS a Taxa Bancária sobre ele.
  // Guardado antes da trava do Sinal Mínimo, que sobrescreve riscoMaximoApuradoBruto com o saldo da dívida.
  let riscoMaximoApuradoTX = 0;
  let pagamentoAtoSinalEfetivo = 0;
  // ITBI que este laço conseguiu manter parcelável (nunca mais que o saldo
  // ainda não alocado, nem mais que o teto de risco/renda apurado abaixo).
  let saldoITBIEfetivo = saldoITBIAntesDaMigracao;

  // Laço interno: resolve a referência circular do Ato Premiado (mesmo de
  // sempre) para um dado `saldoITBIParam`. Extraído em função porque agora
  // precisa rodar mais de uma vez — uma para cada tentativa do laço externo
  // de migração automática de ITBI logo abaixo.
  const resolverAtoPremiado = (saldoITBIParam: number) => {
    let sinalSemITBILocal = 0;
    let sinalComITBILocal = 0;
    let baseRiscoLocal = 0;
    let valorRiscoLocal = 0;
    let riscoMaximoLocal = 0;
    let taxaBancariaLocal = 0;
    let proSolutoLiquidoLocal = 0;
    let pagamentoAtoLocal = 0;
    let atoPremiadoLocal = 0;
    let iteracoes = 0;

    while (iteracoes < 1000) {
      // a) Recursos Aprovados = (Max Financiamento + Subsídio + FGTS) -> totalNegoc
      // b) GAP Inicial = (Preço de Tabela) - Recursos Aprovados -> gapInicial
      // c) Sinal Total s/ ITBI = GAP Inicial - atoPremiadoAtual
      sinalSemITBILocal = Math.max(0, gapInicial - atoPremiadoLocal);

      // d) Sinal Total c/ ITBI = (Sinal Total s/ ITBI) + ITBI ainda parcelável
      // (saldoITBIParam, não despCartorias cheio nem o saldo ainda sem migrar) —
      // a parte já alocada (manualmente ou por migração automática) não precisa
      // de proteção nenhuma aqui, ela já está paga; usar o ITBI cheio pediria,
      // no piso do Ato (Imóvel), um ITBI que já está coberto em outro campo,
      // contando o mesmo ITBI duas vezes. Sem nenhuma alocação, saldoITBIParam
      // === despCartorias e esta conta fica idêntica à de antes.
      sinalComITBILocal = sinalSemITBILocal + saldoITBIParam;

      // e) Base Risco Imóvel = EXATAMENTE a "Base Líq. c/ ITBI" exibida no Card 4:
      // MAX(Preço de Tabela, Avaliação Bancária) + ITBI total (sem subtrair descontos
      // nem Ato Premiado), para o teto de 25% bater com o gráfico (ex.: 25,0%).
      baseRiscoLocal = Math.max(0, Math.max(precoTabelaLista, evaluation) + valorTotalITBI);

      // e) Valor Risco Imóvel = Base Risco Imóvel * (% Risco Imóvel);
      valorRiscoLocal = baseRiscoLocal * riscoImovelPctDec;

      // f) Risco Máximo Apurado (Bruto) = MIN(VP Risco Renda, Valor Risco Imóvel).
      // Checa `income > 0` (cliente com renda declarada), não `vpValRiscoRenda > 0`:
      // o teto de renda pode legitimamente ser 0 quando a Qtd. Mensais é 0 (sem
      // meses, não há capacidade nenhuma) — cair no ramo "sem teto de renda"
      // nesse caso ignoraria essa trava justamente no cenário que ela precisa cobrir.
      riscoMaximoLocal = (income > 0)
        ? Math.min(vpValRiscoRenda, valorRiscoLocal)
        : valorRiscoLocal;

      // g) Taxa Bancária (Taxa de Assinatura de Contrato, da política) = Risco Máximo Apurado * taxa;
      taxaBancariaLocal = riscoMaximoLocal * (taxaAssinaturaContratoPct / 100);

      // h) Pró-Soluto Líquido = Risco Máximo Apurado - Taxa Bancária;
      proSolutoLiquidoLocal = Math.max(0, riscoMaximoLocal - taxaBancariaLocal);

      // Comissão Apartada = (Preço de Tabela - Desconto do Ato Premiado) * %comissão — recalculada
      // A CADA ITERAÇÃO com o atoPremiadoAtual corrente, porque a comissão depende do Desconto,
      // que depende do Ato, que (nesta condição) depende da própria comissão: é uma referência
      // circular de verdade, resolvida convergindo junto com o resto do laço (mesmo padrão já
      // usado para o Ato Premiado). Em qualquer condição que não seja "Comissão Apartada", fica
      // sempre 0, sem nenhum efeito no restante da conta.
      const comissaoIteracaoAtual = isComissaoApartada
        ? Math.max(0, (precoTabelaOriginal - atoPremiadoLocal) * pctComissaoApartadaCond)
        : 0;

      // i) Pagamento Ato (Sinal Efetivo) = (Sinal Total c/ ITBI) - Pró-Soluto Líquido - Comissão
      // Apartada — é o valor JÁ LÍQUIDO da taxa (e, na variante Comissão Apartada, também já
      // líquido da comissão) que sugere o Ato; não o bruto (Risco Máximo Apurado). A comissão
      // NUNCA entra nos passos acima (Risco Imóvel 25%, Risco Renda 35%, Taxa Bancária) — eles
      // continuam sobre o valor cheio; só o Ato final é que sai líquido dela.
      pagamentoAtoLocal = Math.max(0, sinalComITBILocal - proSolutoLiquidoLocal - comissaoIteracaoAtual);

      // Ato Bruto Apurado = (Sinal Total c/ ITBI restante antes do desconto) - Pró-Soluto Líquido - Comissão
      const atoBrutoCalculado = Math.max(0, (gapInicial + saldoITBIParam) - proSolutoLiquidoLocal - comissaoIteracaoAtual);

      // j) novoAtoPremiado = pct do Pagamento Ato (Sinal Efetivo) caso o Ato Bruto seja >= 5000
      // pct vem da política do empreendimento (currentCond.atoPremiadoPct); ausente → 10%
      const novoAtoPremiado = (isAtoPremiadoEnabled && pctAtoPremiadoCond > 0 && atoBrutoCalculado >= 5000)
        ? Math.min(pagamentoAtoLocal * pctAtoPremiadoCond, tetoDescontoAtoPremiado)
        : 0;

      // 2. CONDIÇÃO DE PARADA: Tolerância zero para bater os centavos do Excel
      if (Math.abs(novoAtoPremiado - atoPremiadoLocal) < 0.0001) {
        atoPremiadoLocal = novoAtoPremiado;
        break;
      }

      atoPremiadoLocal = novoAtoPremiado;
      iteracoes++;
    }

    return {
      sinalSemITBI: sinalSemITBILocal,
      sinalComITBI: sinalComITBILocal,
      baseRisco: baseRiscoLocal,
      valorRisco: valorRiscoLocal,
      riscoMaximo: riscoMaximoLocal,
      taxaBancaria: taxaBancariaLocal,
      proSolutoLiquido: proSolutoLiquidoLocal,
      pagamentoAto: pagamentoAtoLocal,
      atoPremiado: atoPremiadoLocal
    };
  };

  if (hasUnitSelected && price > 0) {
    // Laço externo: migra para "ITBI no Ato" (nunca para o Ato (Imóvel), que é
    // uma conta à parte) o quanto do ITBI ainda sem alocação não cabe dentro do
    // teto de risco/renda apurado (riscoMaximo − Taxa Bancária) — mesmo espírito do mecanismo já
    // usado no Sinal c/ Morar (itbiAtoSugerido): quando a Qtd. Mensais diminui e
    // sobra menos espaço pra parcelar, o ITBI cede primeiro, e só o que ainda
    // faltar depois disso é que segue inflando o Ato (Imóvel) via pagamentoAto,
    // exatamente como já acontecia. Converge em poucas voltas: reduzir
    // saldoITBIEfetivo também reduz ligeiramente o próprio teto (ele soma no
    // Risco Imóvel), então cada tentativa refina a anterior.
    let resultado = resolverAtoPremiado(saldoITBIEfetivo);
    for (let i = 0; i < 20; i++) {
      const novoSaldoEfetivo = itbiParcelavelNoTeto(saldoITBIAntesDaMigracao, resultado.riscoMaximo, resultado.taxaBancaria);
      if (Math.abs(novoSaldoEfetivo - saldoITBIEfetivo) < 0.005) break;
      saldoITBIEfetivo = novoSaldoEfetivo;
      resultado = resolverAtoPremiado(saldoITBIEfetivo);
    }

    riscoMaximoApuradoBruto = resultado.riscoMaximo;
    taxaBancaria = resultado.taxaBancaria;
    riscoMaximoApuradoTX = Math.max(0, resultado.riscoMaximo - resultado.taxaBancaria);
    pagamentoAtoSinalEfetivo = resultado.pagamentoAto;

    // 1. TRAVA DO ATO MÍNIMO (PISO DA POLÍTICA DE CRÉDITO) & REDISTRIBUIÇÃO OBRIGATÓRIA
    if (pagamentoAtoSinalEfetivo < sinalMinimoVal) {
      pagamentoAtoSinalEfetivo = sinalMinimoVal;
      const baseDividaTotal = gapInicial + saldoITBIEfetivo;
      riscoMaximoApuradoBruto = Math.max(0, baseDividaTotal - pagamentoAtoSinalEfetivo);
      taxaBancaria = riscoMaximoApuradoBruto * (taxaAssinaturaContratoPct / 100);
    }
  }

  // "ITBI no Ato" total = o que o corretor digitou manualmente + o que a
  // migração automática precisou elevar pra não estourar o teto de risco/renda
  // apurado acima (nunca inflando o Ato (Imóvel) — ver resolverAtoPremiado).
  // Sem nenhuma migração necessária, itbiAtoSugeridoBanco === itbiFloorManual e
  // tudo fica idêntico ao comportamento anterior.
  const itbiAtoSugeridoBanco = itbiFloorManual + Math.max(0, saldoITBIAntesDaMigracao - saldoITBIEfetivo);
  const atoITBIValidado = Math.min(itbiAtoSugeridoBanco, valorTotalITBI);
  const saldoITBI = Math.max(0, valorTotalITBI - atoITBIValidado);

  // Mantém o state valAtoITBI (usado pelo input controlado, PDF, gravação da
  // simulação etc.) sincronizado com a sugestão fresca acima — sobe OU desce
  // livremente conforme a Qtd. Mensais muda, nunca abaixo do piso manual
  // (itbiAtoManualFloor, já embutido em itbiAtoSugeridoBanco).
  useEffect(() => {
    if (Math.abs(itbiAtoSugeridoBanco - valAtoITBI) > 0.005) {
      setValAtoITBI(itbiAtoSugeridoBanco);
    }
  }, [itbiAtoSugeridoBanco, valAtoITBI]);

  const atoMinimoCalculado = hasUnitSelected ? Math.max(sinalMinimoVal, pagamentoAtoSinalEfetivo) : 0;

  // 1. LEITURA DO APORTE DAS MENSAIS (1ª MENSAL 30D / 2ª MENSAL 60D)
  const mens30d = mensal1Ativa ? (valParc2 || 0) : 0;
  const mens60d = mensal2Ativa ? (valParc3 || 0) : 0;
  const somaMensais = mens30d + mens60d;

  // Valor de "Ato (Imóvel)" (opção "À Vista") que zera exatamente o Pró-Soluto (Sinal
  // Restante), sem tocar Financiamento/FGTS/Subsídio — ponto fixo ato* = baseAVista -
  // desconto(ato*), calculado sobre os recursos ORIGINAIS (maxFinanc + subsidy + fgts,
  // antes de qualquer abatimento), já descontando as mensais 30d/60d (que continuam
  // sendo pagas à parte). A regra do Ato Premiado usada aqui (10% do Ato, capado em
  // R$5.000, a partir de R$5.000) é a mesma de resolverTetoAtoComDesconto/
  // calcularDescontoAtoPremiado, então a função é reaproveitada.
  // Usa sempre precoTabelaOriginal (nunca `price`): este botão simples não
  // aplica o desconto à vista da política, então precisa ficar imune ao
  // desconto que o botão "Pgtº à vista" (novo, no cabeçalho) pode aplicar.
  const baseAVista = hasUnitSelected
    ? Math.max(0, precoTabelaOriginal - (maxFinanc + subsidy + fgts) - somaMensais)
    : 0;
  // Comissão Apartada é paga por fora do contrato — quem escolhe "Pgtº à
  // vista" também não deve embutir esse valor no Ato, senão o cliente estaria
  // cobrindo a comissão sem ela aparecer separada em lugar nenhum. Mesmo ponto
  // fixo de cima, só que agora também descontando a comissão (ver
  // resolverTetoAtoComDescontoEComissao) — em condições que não são Comissão
  // Apartada, cai exatamente no comportamento de antes.
  const atoAposMensaisAVistaTarget = hasUnitSelected
    ? resolverTetoAtoComDescontoEComissao(baseAVista, isAtoPremiadoEnabled, pctAtoPremiadoCond, isComissaoApartada, pctComissaoApartadaCond, precoTabelaOriginal)
    : 0;
  // valAtoManual é o Ato ANTES da absorção das mensais (mesma convenção já usada pelo
  // onAtoChange existente do FluxoEntradaConstrutora), então somamos de volta.
  const atoAVistaTarget = atoAposMensaisAVistaTarget + somaMensais;
  const isAVistaActive = hasUnitSelected && valAtoManual !== null && Math.abs(valAtoManual - atoAVistaTarget) < 0.01;

  // Teto Máximo do Ato Imóvel: o maior Ato que quita integralmente a unidade, ou
  // seja, o ponto fixo ato* = (preço - subsídio) - desconto(ato*). Precisa ser
  // resolvido como ponto fixo porque o Ato Premiado depende do próprio valor do
  // Ato — não dá para subtrair um desconto já conhecido de antemão.
  //
  // Usar aqui o "atoPremiadoAtual" (o desconto do Ato SUGERIDO) dava um teto
  // errado sempre que o Ato sugerido caía no piso da política (trava do ato
  // mínimo, que zera atoPremiadoAtual): o teto virava o preço cheio e o cliente
  // conseguia lançar no Ato o valor do Ato Premiado A MAIS do que realmente
  // devia — o Pró-Soluto era clampado em R$ 0,00 e a diferença sumia da tela.
  // Mesma abordagem já usada na ficha "Sinal c/ Morar" (FichaMorar.tsx).
  // Mesmo motivo do atoAposMensaisAVistaTarget acima: numa Comissão Apartada,
  // esse teto (o maior Ato digitável à mão) também precisa deixar espaço pra
  // comissão — senão o corretor consegue digitar um Ato que estoura o que
  // sobra pra pagar o corretor à parte.
  const atoMaximoPossivel = hasUnitSelected
    ? resolverTetoAtoComDescontoEComissao(Math.max(0, price - subsidy), isAtoPremiadoEnabled, pctAtoPremiadoCond, isComissaoApartada, pctComissaoApartadaCond, precoTabelaOriginal)
    : 0;

  const atoImovelDigitadoBruto = (valAtoManual !== null && (atoTravado || valAtoManual >= atoMinimoCalculado))
    ? valAtoManual
    : atoMinimoCalculado;

  const atoImovelDigitado = Math.min(atoImovelDigitadoBruto, atoMaximoPossivel);

  // Se o usuário digitou mensais 30d/60d, abate primeiro do Ato (até o piso configurado da política)
  let saldoParaAbater = somaMensais;
  const disponivelAbatimentoAto = Math.max(0, atoImovelDigitado - sinalMinimoVal);
  const atoAbsorvido = Math.min(disponivelAbatimentoAto, saldoParaAbater);
  let atoAposMensais = atoImovelDigitado - atoAbsorvido;
  saldoParaAbater -= atoAbsorvido;

  // Recálculo do Ato Premiado (desconto da Construtora) para o novo Ato do Imóvel
  let novoAtoPremiado = 0;
  if (isAtoPremiadoEnabled && pctAtoPremiadoCond > 0 && atoAposMensais >= 4500) {
    let currAtoEfetivo = atoAposMensais;
    let currAtoPremiado = 0;
    for (let iter = 0; iter < 100; iter++) {
      const atoBrutoCalculado = currAtoEfetivo + currAtoPremiado;
      const novoDesc = (atoBrutoCalculado >= 5000 && currAtoEfetivo >= 4500)
        ? Math.min(currAtoEfetivo * pctAtoPremiadoCond, tetoDescontoAtoPremiado)
        : 0;

      const lacuna = atoAposMensais - currAtoEfetivo;
      currAtoPremiado = novoDesc;
      if (Math.abs(lacuna) < 0.0001) break;
      currAtoEfetivo += lacuna;
    }
    novoAtoPremiado = currAtoPremiado;
  }

  // CASCATA DE AMORTIZAÇÃO DO FINANCIAMENTO (NOVA REGRA)
  const descontoAto = isAtoPremiadoEnabled ? novoAtoPremiado : 0;

  // Comissão Apartada — valor FINAL, agora que o Desconto do Ato Premiado já está
  // resolvido (mesma fórmula usada dentro do laço acima, mas com o desconto final
  // em vez do valor ainda convergindo iteração a iteração). É este valor — não o
  // intermediário do laço — que alimenta o card "Comissão a Pagar", a gravação da
  // simulação e o desconto no Pró-Soluto Total mais abaixo.
  const comissaoApartadaValor = isComissaoApartada
    ? Math.max(0, Math.round((precoTabelaOriginal - descontoAto) * pctComissaoApartadaCond * 100) / 100)
    : 0;
  const comissaoApartadaParcelaValor = comissaoApartadaValor > 0
    ? Math.round((comissaoApartadaValor / comissaoApartadaParcelasQtd) * 100) / 100
    : 0;
  const comissaoParcelasDetalhe = comissaoApartadaValor > 0
    ? parcelasComissaoDetalhe(comissaoApartadaValor, comissaoApartadaParcelasQtd, comissaoTravadas)
    : [];
  const comissaoParcelasIguais = parcelasComissaoIguais(comissaoParcelasDetalhe.map(p => p.valor));

  // 1. Cálculo do Teto dos Recursos Bancários/Negociados:
  // O montante máximo que pode ser negociado via banco/governo não pode ultrapassar o saldo restante do imóvel.
  // Consideramos aqui o aporte direto do Ato.
  const saldoNecessarioImovel = hasUnitSelected 
    ? Math.max(0, price - atoImovelDigitado - descontoAto)
    : 0;

  // 2. Amortização do Excedente no Financiamento:
  const somaRecursosAprovados = maxFinanc + subsidy + fgts;
  let maxFinancEfetivo = maxFinanc;
  let fgtsEfetivo = fgts;
  let subsidyEfetivo = subsidy;

  if (somaRecursosAprovados > saldoNecessarioImovel) {
    let excessoAmortizar = somaRecursosAprovados - saldoNecessarioImovel;

    // Abate primeiramente no campo Max Financ (Financiamento Bancário)
    const abateFinanc = Math.min(maxFinancEfetivo, excessoAmortizar);
    maxFinancEfetivo -= abateFinanc;
    excessoAmortizar -= abateFinanc;

    // Se ainda houver excesso, abate do FGTS
    if (excessoAmortizar > 0) {
      const abateFgts = Math.min(fgtsEfetivo, excessoAmortizar);
      fgtsEfetivo -= abateFgts;
      excessoAmortizar -= abateFgts;
    }

    // Se ainda houver excesso, abate do Subsídio
    if (excessoAmortizar > 0) {
      const abateSubsidy = Math.min(subsidyEfetivo, excessoAmortizar);
      subsidyEfetivo -= abateSubsidy;
      excessoAmortizar -= abateSubsidy;
    }
  }

  // 2.1 Sobra sobre o Sinal: o que o cliente paga do bolso (Ato + mensais + Comissão Apartada) não pode passar do Sinal Total
  // (preço − recursos − Desconto do Ato). O que passar abate o próprio Financiamento (nunca abaixo de R$ 0,00), e o Sinal Total,
  // o Pró-Soluto, o ITBI e os indicadores abaixo são recalculados já com o financiamento reduzido — sem "Diferença não alocada".
  if (hasUnitSelected && maxFinancEfetivo > 0) {
    maxFinancEfetivo = abaterSobraNoFinanciamento({
      price,
      descontoAto,
      financiamento: maxFinancEfetivo,
      subsidio: subsidyEfetivo,
      fgts: fgtsEfetivo,
      ato: atoAposMensais,
      mensais: mens30d + mens60d,
      comissao: comissaoApartadaValor
    }).financiamento;
  }

  // 3. REGRA ISOLADA PARA DESPESAS CARTORÁRIAS & ITBI (calculada aqui embaixo,
  // logo antes de ser usada no laço iterativo abaixo — ver mais acima, perto de
  // "gapInicial", onde despCartorias é definida):
  // O saldo de ITBI e Despesas Cartorárias NUNCA deve ser amortizado pelo excedente do Pagamento do Ato.
  // O ITBI/Despesas só é reduzido/abatido se o usuário preencher expressamente o campo "PAGAMENTO ITBI NO ATO".
  // Exceção: o botão "Pgtº à vista" zera o ITBI (fica por conta do cliente a
  // partir do Habite-se) — o botão "Parcelado/À Vista" mais simples nunca
  // mexe nisso, deixa o ITBI em aberto normalmente.

  // Base Líquida c/ ITBI da Operação
  // Valor Base = SEMPRE a Avaliação Bancária (só cai no preço se a avaliação não estiver informada).
  const valorBaseImovel = hasUnitSelected ? (evaluation > 0 ? evaluation : price) : 0;
  // SINAL C/ BANCO DIRETO: o maior entre o Preço de Tabela e a Avaliação Bancária + ITBI/Registro total, SEM subtrair
  // nenhum desconto (Ato, Construtora, Carta na Manga ou À Vista).
  const baseVendaLiquidaComITBI = hasUnitSelected
    ? Math.max(precoTabelaLista, evaluation) + valorTotalITBI
    : 0;

  // 1. Definição do "Total Negoc.":
  // O campo Total Negoc. representa a soma de todos os recursos da operação bancária/recursos do cliente (Financiamento + Subsídio + FGTS):
  // totalNegoc = maxFinancEfetivo + subsidio + fgts
  const totalNegocEfetivo = hasUnitSelected
    ? (maxFinancEfetivo + subsidyEfetivo + fgtsEfetivo)
    : 0;

  // 2. Definição do "Sinal Total":
  // O Sinal Total deduz o Desconto do Ato Premiado do saldo restante do imóvel:
  // sinalTotal = precoTabela - totalNegoc - descontoAto
  const sinalTotal = hasUnitSelected
    ? Math.max(0, price - totalNegocEfetivo - descontoAto)
    : 0;

  // 3. REGRA DE DEDUÇÃO NO PRÓ-SOLUTO (SINAL RESTANTE):
  // Pró-Soluto (Sinal Restante) = Sinal Total - Pagamento Ato (Imóvel) - 1ª Mensal - 2ª Mensal
  // - Comissão Apartada (Nota: o descontoAto já foi deduzido diretamente na formação do
  // sinalTotal). A Comissão Apartada é paga por fora do contrato — reduz o Pró-Soluto
  // (e, por tabela, a parcela, reconstruída a partir dele mais abaixo em baseCalculoParcela)
  // pelo valor cheio da comissão. Em qualquer condição que não seja "Comissão Apartada",
  // comissaoApartadaValor é sempre 0, então esta linha fica idêntica ao comportamento de antes.
  //
  // Esse valor NÃO desconta a Taxa Bancária/Assinatura de Contrato — ela só
  // entra depois, ao reconstruir baseCalculoParcela (a parcela é a única conta
  // que usa o valor bruto, com a taxa embutida como um custo financiado a
  // mais, não como uma dedução do que fica pro Pró-Soluto).
  const proSolutoSinalRestanteSemTravaParcela = hasUnitSelected
    ? Math.max(0, sinalTotal - atoAposMensais - mens30d - mens60d - comissaoApartadaValor)
    : 0;

  // 2. PRÓ-SOLUTO TOTAL C/ ITBI (RISCO MÁX):
  // Isole e utilize o saldo devedor restante das despesas de ITBI/Cartório:
  // ITBI_Restante = Math.max(0, DespesasCartorariasTotal - PagamentoITBINoAto)
  // ProSolutoTotalComITBI = ProSolutoSinalRestante + ITBI_Restante
  const itbiRestante = saldoITBI;

  // TRAVA DA PARCELA NO TETO DE RISCO (o mesmo riscoMaximoApuradoBruto usado
  // acima para sugerir o Ato — min(25% do imóvel, X% da renda presente-valorado)):
  // sem isso, a 1ª parcela do Pró-Soluto/Banco Direto podia ultrapassar o teto,
  // porque proSolutoSinalRestante é reconstruído aqui por uma conta separada
  // (Sinal Total - Ato - Mensais - Comissão) que não fica presa a esse teto. O
  // que não couber migra pro Ato (Imóvel): o cliente traz mais na entrada em
  // vez de financiar acima do que a política permite.
  //
  // A comparação usa proSolutoTotalParceladoSemTravaParcela (ainda SEM o
  // acréscimo da Taxa Bancária) contra riscoMaximoApuradoBruto (também sem
  // taxa) — maçã com maçã. Comparar contra baseCalculoParcela (que JÁ inclui a
  // taxa como acréscimo, de propósito) contaria esse acréscimo como se fosse
  // estouro do teto e empurraria dinheiro pro Ato à toa sempre que a trava do
  // Ato Mínimo estivesse ativa (ali riscoMaximoApuradoBruto vem sem taxa
  // nenhuma, então bater com um valor que já tem taxa somada sempre acusava
  // uma sobra do tamanho exato da Taxa Bancária).
  //
  // TETO COM A TAXA SUBENTENDIDA (planilha oficial): riscoUtilizado = MIN(riscoMaximoApuradoTX, Total c/ ITBI −
  // Sinal Mínimo). O card mostra o Pró-Soluto SEM a Taxa Bancária, e o limite dele é o teto da POLÍTICA menos a
  // taxa — assim (Pró-Soluto + Taxa) nunca passa do teto (ex.: 20,00%, nunca 20,04%). Quando quem manda é o Sinal
  // Mínimo (há folga no teto), nada é subtraído de novo: o Ato fica no mínimo e o Pró-Soluto leva todo o restante.
  // O excedente sobre o teto migra para o Ato (Imóvel).
  // SEGUNDA TRAVA (comprometimento da RENDA sobre a PARCELA FINAL): a parcela Price usa a base BRUTA
  // (pró-soluto ÷ (1 − taxa)), que não pode passar do valor presente do teto de renda (vpValRiscoRenda).
  const extraAtoPorTravaParcela = hasUnitSelected
    ? extraNoAtoPorTravaDaParcela({
        proSolutoSinalRestante: proSolutoSinalRestanteSemTravaParcela,
        itbiRestante,
        riscoMaximoBruto: riscoMaximoApuradoBruto,
        riscoMaximoSemTaxa: riscoMaximoApuradoTX,
        vpRiscoRenda: vpValRiscoRenda,
        renda: income,
        taxaAssinaturaContratoPct
      })
    : 0;

  atoAposMensais += extraAtoPorTravaParcela;
  const proSolutoSinalRestante = Math.max(0, proSolutoSinalRestanteSemTravaParcela - extraAtoPorTravaParcela);
  const proSoluto = proSolutoSinalRestante;
  const proSolutoTotalParcelado = hasUnitSelected
    ? Math.max(0, proSolutoSinalRestante + itbiRestante)
    : 0;
  const proSolutoTotalPainel = proSolutoTotalParcelado;

  const atoEfetivo = atoAposMensais + atoITBIValidado;
  const atoBruto = atoEfetivo + descontoAto;

  // Função utilitária para converter inputs flexíveis em número monetário
  const parseFlexibleCurrency = (input: string | number): number => {
    if (input === null || input === undefined || input === '') return 0;
    if (typeof input === 'number') return isNaN(input) ? 0 : input;

    let str = String(input).trim();
    str = str.replace(/^R\$\s*/i, '').trim();
    if (!str) return 0;

    if (str.includes(',')) {
      const clean = str.replace(/\./g, '').replace(',', '.');
      const val = parseFloat(clean);
      return isNaN(val) ? 0 : val;
    }

    if (str.includes('.')) {
      const parts = str.split('.');
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
        const clean = str.replace(/\./g, '');
        const val = parseFloat(clean);
        return isNaN(val) ? 0 : val;
      }
      const val = parseFloat(str);
      return isNaN(val) ? 0 : val;
    }

    const val = parseFloat(str);
    return isNaN(val) ? 0 : val;
  };



  // Gatilho executado exclusivamente ao término da digitação da 1ª Mensal 30d (onBlur ou Enter)
  const handleFinishParc2Edit = (rawText: string) => {
    if (isParcelamentoMorar) { const antes = pmMensalAntesRef.current.primeira; pmPedirReequilibrio(() => setValParc2(antes)); }
    setIsEditingParc2(false);
    const parsed = parseFlexibleCurrency(rawText);

    if (rawText.trim() === '' || parsed <= 0) {
      setValParc2(0);
      setParc2InputText('');
      return;
    }

    if (parsed > 0 && parsed < 200) {
      setValParc2(200);
      setParc2InputText(formatCurrency(200));
      if (onShowToast) {
        onShowToast('O valor mínimo para parcelas mensais é R$ 200,00.');
      }
    } else if (tetoMensal1.teto > 0 && parsed > tetoMensal1.teto) {
      // Autocorreção: trava no teto da Política (menor entre renda e imóvel, se ambos).
      const tetoCentavos = Math.floor(tetoMensal1.teto * 100) / 100;
      setValParc2(tetoCentavos);
      setParc2InputText(formatCurrency(tetoCentavos));
      if (onShowToast) {
        onShowToast(`Ajustado para o teto de ${formatCurrency(tetoCentavos)} (${tetoMensal1.texto}).`);
      }
    } else {
      setValParc2(parsed);
      setParc2InputText(formatCurrency(parsed));
    }
  };

  // Gatilho executado exclusivamente ao término da digitação da 2ª Mensal 60d (onBlur ou Enter)
  const handleFinishParc3Edit = (rawText: string) => {
    if (isParcelamentoMorar) { const antes = pmMensalAntesRef.current.segunda; pmPedirReequilibrio(() => setValParc3(antes)); }
    setIsEditingParc3(false);
    const parsed = parseFlexibleCurrency(rawText);

    if (rawText.trim() === '' || parsed <= 0) {
      setValParc3(0);
      setParc3InputText('');
      return;
    }

    if (parsed > 0 && parsed < 200) {
      setValParc3(200);
      setParc3InputText(formatCurrency(200));
      if (onShowToast) {
        onShowToast('O valor mínimo para parcelas mensais é R$ 200,00.');
      }
    } else if (tetoMensal2.teto > 0 && parsed > tetoMensal2.teto) {
      // Autocorreção: trava no teto da Política (menor entre renda e imóvel, se ambos).
      const tetoCentavos = Math.floor(tetoMensal2.teto * 100) / 100;
      setValParc3(tetoCentavos);
      setParc3InputText(formatCurrency(tetoCentavos));
      if (onShowToast) {
        onShowToast(`Ajustado para o teto de ${formatCurrency(tetoCentavos)} (${tetoMensal2.texto}).`);
      }
    } else {
      setValParc3(parsed);
      setParc3InputText(formatCurrency(parsed));
    }
  };

  // "Pgtº à vista" (botão de cabeçalho e interruptor do quadro de aprovação): mesmo fluxo nos dois.
  const handleTogglePagamentoAVistaDetails = (ativo: boolean, descontoLigado: boolean = padraoVistaLigado) => {
    if (ativo) destravarAtoSemLimpar();
    setIsPagamentoAVistaAtivoManual(ativo);
    setDescontoVistaAtivo(ativo && descontoLigado);
    if (ativo) {
      // O Ato Premiado é desligado enquanto o pagamento à vista está
      // ativo, pra não empilhar os dois descontos sem uma regra definida
      // pra isso (mesmo padrão do Sinal c/ Morar) — volta a ficar
      // disponível normalmente ao desligar. `isAtoPremiadoEnabled` ainda
      // não reflete isso neste mesmo evento, então os cálculos abaixo já
      // usam `false` direto, na mão.
      setIsAtoPremiadoEnabled(false);
      setDescontoConstrutoraAtivo(false);
      setCartaNaMangaAtiva(false);
      setCartaNaManga(0);
      // O preço com desconto ainda não está commitado no state do React
      // neste mesmo evento — por isso o ponto que quita tudo no Ato é
      // calculado aqui com o preço correto "na mão", em vez de reaproveitar
      // atoAVistaTarget/pmAtoAVistaTarget (que só refletem o desconto a
      // partir do próximo render). Mesmo padrão do Sinal c/ Morar
      // (FichaMorar.tsx / handleTogglePagamentoAVista).
      const descontoNaHora = (precoTabelaLista > 0 && descontoLigado)
        ? Math.round(precoTabelaLista * (descontoAVistaPctPolitica / 100) * 100) / 100
        : 0;
      const precoComDesconto = Math.max(0, Math.round((precoTabelaLista - descontoNaHora) * 100) / 100);
      if (isParcelamentoMorar) {
        const baseNaHora = hasUnitSelected ? Math.max(0, precoComDesconto - maxFinanc - pmMensaisAntecipadas) : 0;
        const atoAposAntecipadasNaHora = hasUnitSelected ? resolverTetoAtoComDesconto(baseNaHora, false, pctAtoPremiadoCond) : 0;
        setValAtoManual(atoAposAntecipadasNaHora + pmMensaisAntecipadas);
      } else {
        // Zera tudo: financiamento, subsídio e FGTS somem sozinhos (o Ato,
        // grande o bastante para cobrir o preço inteiro, já não deixa saldo
        // pra eles via a cascata de amortização existente) — só as mensais
        // 30d/60d precisam ser zeradas explicitamente aqui.
        setValParc2(0);
        setParc2InputText('');
        setValParc3(0);
        setParc3InputText('');
        const atoNaHora = hasUnitSelected ? resolverTetoAtoComDesconto(precoComDesconto, false, pctAtoPremiadoCond) : 0;
        setValAtoManual(atoNaHora);
      }
    } else {
      // Ato Premiado religado (mesmo padrão usado ao selecionar uma
      // unidade ou limpar o fluxo) — volta a ficar disponível normalmente.
      setIsAtoPremiadoEnabled(padraoAtoLigado);
      setDescontoConstrutoraAtivo(padraoConstrutoraLigado);
      setValAtoManual(null);
      if (isParcelamentoMorar) {
        setPmMensalObraValorManual(null);
        setPmSemestralValorManual({});
        setPmChavesValorManual(null); setPmLocks({});
        setPmPosObraValorManual(null);
      }
    }
  };

  // Qualquer ação no Ato (Imóvel) — ↺, Parcelado/À Vista, digitação ou +/− — com o "À Vista Ativo" ligado
  // desliga o pagamento à vista: zera o Desconto à Vista, restaura os descontos padrão da política e o
  // Ato volta ao cálculo normal. Retorna true quando desligou (o chamador decide se aplica um valor novo).
  // Um valor digitado/ajustado fica pendente e só é validado (piso/teto) e aplicado no render seguinte,
  // já com o fluxo normal (preço, descontos e financiamento sem o à vista).
  const atoPendenteAposVistaRef = useRef<number | undefined>(undefined);
  const sairDoAVistaPeloAto = (novoVal: number | null = null): boolean => {
    if (!isPagamentoAVistaAtivoManual) return false;
    atoPendenteAposVistaRef.current = novoVal === null ? undefined : novoVal;
    handleTogglePagamentoAVistaDetails(false);
    onShowToast?.('Pagamento à vista desativado: o Ato voltou ao fluxo normal.');
    return true;
  };

  useEffect(() => {
    if (isPagamentoAVistaAtivoManual) return;
    const pendente = atoPendenteAposVistaRef.current;
    if (pendente === undefined) return;
    atoPendenteAposVistaRef.current = undefined;
    if (isParcelamentoMorar) {
      // Mesmo caminho de uma edição normal do Ato no Parcelamento Morar (piso do Sinal e redistribuição).
      pmEditarBloco('ato', pendente);
      return;
    }
    if (atoMinimoCalculado > 0 && pendente < atoMinimoCalculado - 0.01) {
      onShowToast?.(`O valor informado (${formatCurrency(pendente)}) é inferior ao piso mínimo (${formatCurrency(atoMinimoCalculado)}). Valor ajustado.`);
      setValAtoManual(atoMinimoCalculado);
    } else if (atoMaximoPossivel > 0 && pendente > atoMaximoPossivel + 0.01) {
      onShowToast?.(`O valor informado excede o saldo total. O Ato foi ajustado para ${formatCurrency(atoMaximoPossivel)}.`);
      setValAtoManual(atoMaximoPossivel);
    } else {
      setValAtoManual(pendente);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPagamentoAVistaAtivoManual]);

  const handleToggleDescontoVistaDetails = (ligado: boolean) => {
    if (!isPagamentoAVistaAtivoManual) return;
    handleTogglePagamentoAVistaDetails(true, ligado);
  };

  // Reset exclusivo do Fluxo de Pagamento (Quadros 2 e 3).
  const redefinirFluxoEntrada = () => {
    setDescontoConstrutoraAtivo(padraoConstrutoraLigado);
    setCartaNaManga(0);
    setCartaNaMangaAtiva(false);
    setValAtoManual(null);
    setIsPagamentoAVistaAtivoManual(false);
    setDescontoVistaAtivo(false);
    setValAtoITBI(0);
    setItbiAtoManualFloor(null);
    setValParc2(0);
    setParc2InputText('');
    setIsEditingParc2(false);
    setValParc3(0);
    setParc3InputText('');
    setIsEditingParc3(false);
    setQtdMensais(condNumParcelas);
    setIsAtoPremiadoEnabled(padraoAtoLigado);
    setPmMensalObraValorManual(null);
    setPmMesesObraManual(null);
    setPmChavesEnabled(true);
    setPmSemestralIndividualEnabled({});
    setPmSemestralValorManual({});
    setPmSemestralDatasManual({});
    setPmChavesValorManual(null); setPmLocks({});
    setPmQtdPosObraManual(null);
    setPmPosObraValorManual(null);
    setComissaoParcelasManual(null); setComissaoTravadas({});
  };

  // Botão "Limpar" do card Fluxo de Entrada.
  const limparFluxoPagamento = () => {
    redefinirFluxoEntrada();
    if (onShowToast) {
      onShowToast('Fluxo de pagamento redefinido para as condições padrão.');
    }
  };

  // Taxa de juros da política de crédito (a.m.)
  const meses1 = currentCond?.mesesTabela1 !== undefined ? currentCond.mesesTabela1 : 36;
  const taxa1 = currentCond?.taxaJuros1 !== undefined ? currentCond.taxaJuros1 : 0;
  const taxa2 = currentCond?.taxaJuros2 !== undefined ? currentCond.taxaJuros2 : 1.9;
  const appliedRatePct = (qtdMensais <= meses1) ? taxa1 : taxa2;

  // 4. CÁLCULO DA BASE PARA A PARCELA (RECONSTRÓI O VALOR BRUTO, ANTES DA TAXA):
  // proSolutoTotalParcelado (= proSolutoTotalPainel, exibido em tela) já saiu
  // líquido da Taxa de Assinatura de Contrato — a mesma redução já foi aplicada
  // lá atrás, no motor que sugere o Ato (Imóvel). A parcela é a única conta que
  // usa o valor BRUTO (antes da redução), então ele é reconstruído aqui.
  const baseCalculoParcela = taxaAssinaturaContratoPct < 100
    ? proSolutoTotalParcelado / (1 - taxaAssinaturaContratoPct / 100)
    : proSolutoTotalParcelado;

  // 5. CÁLCULO DA PARCELA MENSAL (TABELA PRICE COM TAXA APLICADA):
  const parcela = (hasUnitSelected && baseCalculoParcela > 0 && qtdMensais > 0)
    ? calcularParcelaPrice(appliedRatePct, qtdMensais, baseCalculoParcela)
    : 0;

  // Tetos da 1ª/2ª Mensal vêm da Política de Crédito (% da renda e/ou % do imóvel). Sem
  // configuração não há teto. Com ambos, vale o menor.
  const resolverTetoMensal = (lim?: { maxPercentualRenda?: number; maxPercentualImovel?: number }) => {
    const porRenda = lim?.maxPercentualRenda && lim.maxPercentualRenda > 0 && income && income > 0
      ? income * lim.maxPercentualRenda / 100 : 0;
    const porImovel = lim?.maxPercentualImovel && lim.maxPercentualImovel > 0 && price > 0
      ? price * lim.maxPercentualImovel / 100 : 0;
    const candidatos = [porRenda, porImovel].filter(v => v > 0);
    if (candidatos.length === 0) return { teto: 0, texto: '' };
    const teto = Math.min(...candidatos);
    const texto = porRenda > 0 && porImovel > 0
      ? (porRenda <= porImovel ? `${lim!.maxPercentualRenda}% da renda` : `${lim!.maxPercentualImovel}% do valor do imóvel`)
      : (porRenda > 0 ? `${lim!.maxPercentualRenda}% da renda` : `${lim!.maxPercentualImovel}% do valor do imóvel`);
    return { teto, texto };
  };
  const tetoMensal1 = resolverTetoMensal(currentCond?.limite1aMensal);
  const tetoMensal2 = resolverTetoMensal(currentCond?.limite2aMensal);
  const isExceededParc2 = tetoMensal1.teto > 0 && mens30d > tetoMensal1.teto;
  const isExceededParc3 = tetoMensal2.teto > 0 && mens60d > tetoMensal2.teto;


  // --- INDICADORES DE RISCO DA OPERAÇÃO ---
  const baseRendaInformada = (simulationData.income && simulationData.income > 0) ? simulationData.income : 0;

  // Gráfico 1: "Risco Parcela / Comprometimento" (Fatia 1: 1ª Parcela sobre a Base da Renda | Fatia 2: Restante da Renda)
  const valorRiscoParcela = parcela;
  const pctRiscoParcelaRenda = baseRendaInformada > 0
    ? Math.min(100, Math.max(0, (valorRiscoParcela / baseRendaInformada) * 100))
    : 0;

  // Gráfico 2: "Risco Pró-Soluto Total" (Fatia 1: Pró-Soluto Total c/ ITBI sobre a Base Líquida c/ ITBI | Fatia 2: Demais Recursos)
  // Este indicador mostra o quanto do TETO de risco da política (25% imóvel / 35%
  // renda, o que for menor) está sendo utilizado — por isso usa riscoMaximoApuradoBruto
  // (o valor BRUTO, antes da Taxa Bancária e da Comissão Apartada), não
  // proSolutoTotalPainel (que já é o Pró-Soluto de verdade, líquido dessas deduções,
  // usado no Bloco 3/parcela). Usar o valor líquido aqui fazia o percentual ficar
  // artificialmente abaixo do teto configurado (ex.: 24,9% em vez de 25,0%), como se a
  // política não estivesse sendo usada no limite quando na verdade estava.
  // No pagamento à vista não existe Pró-Soluto nenhum (o cliente já paga o imóvel
  // inteiro no Ato) — riscoMaximoApuradoBruto continua sendo só o TETO teórico da
  // política (25%/35%, calculado em cima do valor do imóvel, independente de haver
  // ou não financiamento de fato), então sem esta trava o gráfico mostraria um risco
  // de Pró-Soluto que nunca é usado. Mesma lógica já aplicada ao ITBI (valorTotalITBI
  // acima) e ao Risco Parcela/Renda (valorRiscoParcela, que já zera via `parcela`).
  // SINAL C/ BANCO DIRETO: o numerador é o SALDO REAL parcelado (o mesmo "Pró-Soluto Total c/ ITBI" do Card 3, antes dos
  // juros da Tabela Price) — não mais o teto teórico da política (riscoMaximoApuradoBruto, que segue só como limite).
  const valorRiscoProSoluto = isPagamentoAVistaAtivoManual ? 0 : proSolutoTotalPainel;
  // O PERCENTUAL soma a Taxa Bancária ao Pró-Soluto (Risco utilizado TX) antes de dividir pela
  // Base Líq. c/ ITBI; o valor em R$ exibido (valorRiscoProSoluto) continua SEM a taxa.
  const valorRiscoProSolutoComTaxa = isPagamentoAVistaAtivoManual ? 0 : valorRiscoProSoluto + taxaBancaria;
  const pctRiscoProSoluto = baseVendaLiquidaComITBI > 0
    ? Math.min(100, Math.max(0, (valorRiscoProSolutoComTaxa / baseVendaLiquidaComITBI) * 100))
    : 0;

  // Valores de exibição dos Blocos 1 e 4: quando a condição é "Parcelamento
  // Morar", usam o motor `pm` calculado acima; nas demais condições, mantêm
  // exatamente os valores já calculados pelo fluxo original do Banco Direto
  // (nada muda para elas).
  // Esta condição não trabalha com Subsídio nem FGTS — ficam sempre zerados.
  const displaySubsidy = isParcelamentoMorar ? 0 : subsidyEfetivo;
  const displayFgts = isParcelamentoMorar ? 0 : fgtsEfetivo;
  const displayDescontoAto = isParcelamentoMorar ? pm.descontoAtoPremiado : descontoAto;
  const displayMaxFinanc = isParcelamentoMorar ? maxFinanc : maxFinancEfetivo;
  // totalNegoc (genérico) inclui subsídio/FGTS do Simulador, que não se aplicam
  // ao Parcelamento Morar — aqui o "Total Negoc." é só o financiamento bancário.
  const displayTotalNegoc = isParcelamentoMorar ? maxFinanc : totalNegocEfetivo;
  const displaySinalTotal = isParcelamentoMorar ? pmSinalTotal : sinalTotal;

  // Bloco 1 padronizado com "Sinal c/ Morar" (FichaMorar): só VISUAL — nenhuma fórmula do Banco Direto muda.
  //  - Sinal Total (s/ ITBI) = preço − total negociado (ainda sem abater o Desconto do Ato Premiado);
  //  - Sinal Líquido = o "Sinal Total" que este card já mostrava (já líquido do Ato Premiado);
  //  - Total com ITBI = o "Sinal + ITBI" que este card já mostrava (mesma conta de antes).
  const sinalTotalSemITBIExibido = hasUnitSelected ? Math.max(0, Math.round((price - totalNegocEfetivo) * 100) / 100) : 0;
  // Barra "Distribuído": soma das peças do fluxo (Ato bruto + mensais + comissão + Pró-Soluto + ITBI
  // parcelado) conferida contra o total que elas devem fechar (Sinal Líquido + Ato Premiado + ITBI total).
  const totalDistribuidoBanco = hasUnitSelected
    ? Math.round((atoBruto + mens30d + mens60d + comissaoApartadaValor + proSoluto + itbiRestante) * 100) / 100
    : 0;
  const referenciaDistribuidoBanco = hasUnitSelected
    ? Math.round((sinalTotal + descontoAto + valorTotalITBI) * 100) / 100
    : 0;
  const diferencaDistribuidoBanco = Math.round((totalDistribuidoBanco - referenciaDistribuidoBanco) * 100) / 100;

  const displayPctRiscoParcelaRenda = isParcelamentoMorar ? pm.pctRendaMensalObra : pctRiscoParcelaRenda;
  const displayValorRiscoParcela = isParcelamentoMorar ? pm.valorMensalObra : valorRiscoParcela;
  const displayPctRiscoProSoluto = isParcelamentoMorar ? pm.pctSubtotalAteChaves : pctRiscoProSoluto;
  const displayValorRiscoProSoluto = isParcelamentoMorar ? pm.subtotalAteChaves : valorRiscoProSoluto;
  // "Parcelamento Morar" não soma ITBI à Base Líquida (não entra ITBI/registro nesta condição). O badge mostra o
  // DENOMINADOR REAL dos percentuais do Bloco 4 — o `price` que o motor (calcularParcelamentoMorar) usa em
  // pctSubtotalAteChaves (subtotal ÷ price) —, de modo que Base × % = valor em R$ exibido no quadro.
  const pmBaseLiquida = hasUnitSelected ? price : 0;
  const displayBaseLiquida = isParcelamentoMorar ? pmBaseLiquida : baseVendaLiquidaComITBI;

  // Função auxiliar para renderizar Gráficos de Pizza Sólidos com percentuais internos
  // refinados — mesmo motor de renderização (Recharts) e mesma identidade visual
  // (raio, borda branca entre fatias, estilo de rótulo) dos gráficos de "Sinal c/
  // Morar", mantendo a lógica própria de cada gráfico daqui: 1 valor de risco/
  // comprometimento (fatia colorida) + o saldo livre (fatia neutra), em vez das 3
  // categorias exaustivas que "Sinal c/ Morar" usa.
  const renderSolidPie = (
    pct: number,
    colorPrimary: string,
    colorSecondary: string = '#cbd5e1',
    primaryTextColor: string = '#ffffff',
    secondaryTextColor: string = '#1e293b'
  ) => {
    const clampedPct = Math.min(100, Math.max(0, pct));
    const restPct = Math.max(0, 100 - clampedPct);

    const formatPct = (val: number) => {
      return val.toFixed(2);
    };

    const isSolo = clampedPct <= 0 || restPct <= 0;
    const data = isSolo
      ? [{ name: 'primary', value: 100, fill: clampedPct > 0 ? colorPrimary : colorSecondary }]
      : [
          { name: 'primary', value: clampedPct, fill: colorPrimary },
          { name: 'secondary', value: restPct, fill: colorSecondary }
        ];

    const calcCentroidRadius = (outerR: number, sliceAngleDeg: number) => {
      const theta = (sliceAngleDeg * Math.PI) / 180;
      if (theta <= 0.001) return outerR * 0.58;
      const factor = (2 / 3) * (Math.sin(theta / 2) / (theta / 2));
      return outerR * Math.min(0.68, Math.max(0.48, factor));
    };

    const renderLabel = (props: any) => {
      const { cx, cy, midAngle, outerRadius, value, name, percent } = props;
      if (value <= 0) return null;
      const isPrimary = name === 'primary';

      if (isSolo) {
        return (
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fill={clampedPct > 0 ? primaryTextColor : secondaryTextColor} fontSize="11" fontWeight="normal">
            {clampedPct > 0 ? '100.0%' : '0.0%'}
          </text>
        );
      }

      if (!isPrimary && value < 18) return null;

      const sliceAngleDeg = (percent || 0) * 360;
      const radius = calcCentroidRadius(outerRadius, sliceAngleDeg);
      const RADIAN = Math.PI / 180;
      const x = cx + radius * Math.cos(-midAngle * RADIAN);
      const y = cy + radius * Math.sin(-midAngle * RADIAN);
      const labelText = `${formatPct(value)}%`;

      if (isPrimary && value < 14) {
        return (
          <g>
            <rect x={x - 20} y={y - 7} width="40" height="14" rx="4" fill={colorPrimary} opacity="0.95" />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize="9" fontWeight="normal">
              {labelText}
            </text>
          </g>
        );
      }

      return (
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={isPrimary ? primaryTextColor : secondaryTextColor} fontSize="11" fontWeight="normal">
          {labelText}
        </text>
      );
    };

    return (
      <div className="w-40 h-40 sm:w-48 sm:h-48 mx-auto select-none overflow-visible">
        <ResponsiveContainer width="100%" height="100%">
          <RechartsPieChart>
            <Pie
              data={data}
              dataKey="value"
              cx="50%"
              cy="50%"
              innerRadius={0}
              outerRadius="90%"
              stroke="#ffffff"
              strokeWidth={2}
              startAngle={90}
              endAngle={-270}
              labelLine={false}
              label={renderLabel}
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.fill} />
              ))}
            </Pie>
            <RechartsTooltip formatter={(value: number, name: string) => [`${value.toFixed(2)}%`, name === 'primary' ? 'Comprometimento' : 'Saldo Livre']} />
          </RechartsPieChart>
        </ResponsiveContainer>
      </div>
    );
  };

  // Dropdown de condição do painel lateral: só as 3 condições base. As variantes "Comissão
  // Apartada" saem do dropdown e são alternadas pelo botão "Apartar Comissão".
  const kindAtual = getConditionKind(currentCond.name);
  const baseAtual = condicaoBaseDe(kindAtual);
  const condicaoLiberada = (kind: ConditionKind) =>
    !condicoesLiberadas || CONDICOES_APP.some(i => i.variant === kind && condicoesLiberadas.includes(i.key));
  // Sempre as 3 condições base; a que o empreendimento não tem (ou o perfil não tem liberada)
  // fica desabilitada. Destino fixo: Sinal c/ Morar -> 'ficha-morar'.
  const opcoesCondicaoBase = CONDICOES_BASE.map(base => {
    const cond = (currentProd.conditions || []).find(c => getConditionKind(c.name) === base);
    const disponivel = !!cond && (base === baseAtual || condicaoLiberada(base));
    return {
      base,
      id: cond ? cond.id : `indisponivel__${base}`,
      condId: cond?.id,
      disabled: !disponivel,
      label: ROTULO_CONDICAO_BASE[base] + (disponivel ? '' : ' (indisponível)')
    };
  });
  const comissaoAtiva = isComissaoApartadaKind(kindAtual);
  const kindAlvoComissao = condicaoAlternadaComissao(kindAtual);
  const condAlvoComissao = kindAlvoComissao && condicaoLiberada(kindAlvoComissao)
    ? (currentProd.conditions || []).find(c => getConditionKind(c.name) === kindAlvoComissao)
    : undefined;
  const podeApartarComissao = !!condAlvoComissao && !!onSelectCondition;

  // Badge do painel lateral: só mês/ano (ex.: "Fev/2026") da fase da unidade selecionada.
  // Sem Torre + Unidade não dá para saber a fase do imóvel, então não mostra data nenhuma.
  const entregaChaves = hasUnitSelected ? formatDateMonthYear(deliveryDateRaw) : '';

  // Dynamic key delivery dates from product policy or selected unit phase
  const deliveryText = entregaChaves || formatDeliveryText(
    currentProd.deliveryDatePhase1,
    currentProd.deliveryDatePhase2,
    currentProd.deliveryDate
  );

  // Check if sales table exists, is active, and is not expired
  const hasTable = Boolean(
    currentProd.tableInfo &&
    currentProd.tableInfo.active &&
    currentProd.tableInfo.rows &&
    currentProd.tableInfo.rows.length > 0 &&
    !tabelaForaDaVigencia
  );

  // Sem unidade válida não há o que salvar nem exportar (utils/unidadeValida.ts).
  const motivoSemUnidade = motivoSemUnidadeValida({
    tabelaVencida, tabelaFutura, carregando: !tabelasCarregadas, unidadeEncontrada: hasUnitSelected, preco: precoTabelaLista
  });

  const [isSavingSimulation, setIsSavingSimulation] = useState<boolean>(false);

  // Snapshot COMPLETO da negociação (campo `negociacao_snapshot`): tudo que o corretor pode editar nesta ficha,
  // para a simulação reabrir exatamente como foi deixada. Só estados-fonte (overrides); o resto é recalculado.
  const montarSnapshot = (): NegociacaoSnapshot => ({
    versao: 1,
    tela: 'details',
    condicao_id: currentCond?.id || '',
    credito: {
      percentual_financiamento: Math.round((simulationData.finPercent ?? 0) * 100),
      is_primeiro_imovel: simulationData.isFirstHome,
      financiamento_estimado: displayMaxFinanc,
      renda: baseRendaInformada,
      subsidio: displaySubsidy,
      fgts: displayFgts
    },
    descontos: {
      construtora_ativo: descontoConstrutoraAtivo,
      carta_na_manga_valor: cartaNaManga,
      carta_na_manga_ativa: cartaNaMangaAtiva,
      ato_premiado_ativo: isAtoPremiadoEnabled,
      pagamento_avista_ativo: isPagamentoAVistaAtivoManual,
      desconto_avista_ativo: descontoVistaAtivo
    },
    ato: {
      ato_imovel_valor: isParcelamentoMorar ? pm.atoEfetivo : atoEfetivo,
      valor_manual: valAtoManual,
      is_ato_manual: valAtoManual !== null,
      travado: atoTravado,
      travado_valor: atoTravado ? atoTravadoValorRef.current : null
    },
    itbi: {
      itbi_no_ato_valor: valAtoITBI,
      piso_manual: itbiAtoManualFloor,
      is_itbi_com_desconto: isFirstHomeLocal,
      parcelas_itbi: null
    },
    parcelamento: {
      qtd_mensais: qtdMensais,
      primeira_mensal_30d: valParc2,
      segunda_mensal_60d: valParc3
    },
    comissao: {
      apartar_comissao: isComissaoApartada,
      parcelas_manual: comissaoParcelasManual,
      travadas: comissaoTravadas
    },
    pm: isParcelamentoMorar ? {
      mensal_obra_valor: pmMensalObraValorManual,
      meses_obra: pmMesesObraManual,
      chaves_habilitada: pmChavesEnabled,
      chaves_valor: pmChavesValorManual,
      semestrais_habilitadas: pmSemestralIndividualEnabled,
      semestrais_valores: pmSemestralValorManual,
      semestrais_datas: pmSemestralDatasManual,
      qtd_pos_obra: pmQtdPosObraManual,
      pos_obra_valor: pmPosObraValorManual,
      travas: pmLocks,
      ato_travado_sem_abatimento: true,
      apenas_fase_obra: pmApenasFaseObra
    } : null
  });

  // Monta o snapshot completo da simulação no formato salvo em `simulacoes`.
  const montarDadosCompletos = (): Record<string, any> => {
    const dadosCompletos: Record<string, any> = {
      empreendimento_id: currentProd.id,
      empreendimento_nome: currentProd.name,
      condicao_id: currentCond?.id || '',
      condicao_nome: currentCond?.name || '',
      torre: selectedTorre || 'Não Selecionada',
      unidade: selectedUnidade || 'Não Selecionada',
      tipologia: hasUnitSelected ? tipologia : null,
      simulation_data: simulationData,
      cliente_nome: simulationData.clientName || 'Cliente Não Informado',
      renda: baseRendaInformada,
      // Preço de Tabela BRUTO da unidade (os registros antigos guardavam aqui o preço já líquido) e o valor base
      // negociado após Desconto Construtora, Carta na Manga e Desconto à Vista, cada um com seu valor e estado.
      preco_tabela: precoTabelaLista,
      preco_liquido: price,
      desconto_construtora_valor: descontoConstrutora,
      is_desconto_construtora_enabled: descontoConstrutoraAtivo && !isPagamentoAVistaAtivoManual,
      desconto_avista_valor: valorDescontoAVista,
      is_pagamento_avista_enabled: isPagamentoAVistaAtivoManual,
      desconto_ato_valor: displayDescontoAto,
      is_ato_premiado_applied: isAtoPremiadoEnabled,
      carta_na_manga_valor: cartaNaMangaEfetiva,
      is_carta_na_manga_enabled: cartaNaMangaEfetiva > 0,
      negociacao_snapshot: montarSnapshot(),
      avaliacao_bancaria: evaluation,
      itbi_total: valorTotalITBI,
      financiamento_maximo: displayMaxFinanc,
      subsidio: displaySubsidy,
      fgts: displayFgts,
      recurso_proprio: simulationData.ownResource || 0,
      ato_bruto: isParcelamentoMorar ? (pm.atoEfetivo + pm.descontoAtoPremiado) : atoBruto,
      desconto_ato_premiado: displayDescontoAto,
      ato_liquido: isParcelamentoMorar ? pm.atoEfetivo : atoEfetivo,
      itbi_no_ato: valAtoITBI,
      salvo_em: new Date().toISOString()
    };

    if (isParcelamentoMorar) {
      dadosCompletos.mensais_obra_qtd = pm.nMensaisObra;
      dadosCompletos.mensais_obra_valor = pm.valorMensalObra;
      dadosCompletos.semestrais_qtd = pm.nSemestrais;
      dadosCompletos.semestrais_valor = pm.nSemestrais > 0 ? Math.round((pm.totalSemestrais / pm.nSemestrais) * 100) / 100 : 0;
      dadosCompletos.parcela_chaves_valor = pm.valorChaves;
      dadosCompletos.parcela_chaves_vencimento = chavesVencimentoStr;
      dadosCompletos.pos_obra_qtd = pm.qtdParcelasPosObra;
      dadosCompletos.pos_obra_valor = pm.valorPosObraParcela;
      dadosCompletos.subtotal_ate_chaves = pm.subtotalAteChaves;
      dadosCompletos.pct_subtotal_ate_chaves = pm.pctSubtotalAteChaves;
    } else {
      dadosCompletos.mensais_qtd = qtdMensais;
      dadosCompletos.parcela_mensal = parcela;
      dadosCompletos.pro_soluto_total = proSolutoTotalPainel;
      if (isComissaoApartada) {
        dadosCompletos.comissao_apartada_valor = comissaoApartadaValor;
        dadosCompletos.comissao_apartada_parcelas = comissaoApartadaParcelasQtd;
        dadosCompletos.comissao_apartada_parcela_valor = comissaoApartadaParcelaValor;
        dadosCompletos.comissao_apartada_parcelas_detalhe = comissaoParcelasDetalhe;
      }
    }
    return dadosCompletos;
  };

  // Registro (id) já salvo automaticamente para a simulação atual — enquanto
  // a pessoa continua na mesma torre/unidade/condição, novos ajustes ATUALIZAM
  // essa mesma linha em vez de criar uma nova a cada salvamento automático.
  const autoSavedIdRef = useRef<string | null>(null);
  const autoSaveKeyRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Salva (ou atualiza, se já havia sido salva automaticamente) a simulação.
  // `silencioso` evita toast e o estado de "Salvando..." do botão — usado
  // pelo salvamento automático em segundo plano.
  // Salvamento blindado contra concorrência: só uma gravação por vez. Um auto-save que chega durante outra
  // gravação fica marcado e roda de novo ao final (com os dados mais recentes); o "Salvar" manual espera a
  // gravação em curso terminar e então grava. O id do registro só é adotado se a unidade/condição ainda for
  // a mesma de quando a gravação começou — senão a próxima gravação criaria/atualizaria o registro errado.
  const [avisoNaoSalva, setAvisoNaoSalva] = useState<string | null>(null);
  const salvandoRef = useRef<Promise<void> | null>(null);
  const salvarDeNovoRef = useRef<boolean>(false);
  const persistirRef = useRef<(silencioso: boolean) => Promise<void>>(async () => {});
  const persistirSimulacao = async (silencioso: boolean): Promise<void> => {
    // Com a escolha de destino em aberto o fluxo não fecha: não grava.
    if (!currentProd || motivoSemUnidade || pmDestinoPendente) return;
    if (salvandoRef.current) {
      if (silencioso) { salvarDeNovoRef.current = true; return; }
      await salvandoRef.current;
      return persistirRef.current(false);
    }
    const gravacao = gravarSimulacao(silencioso, autoSaveKeyRef.current);
    salvandoRef.current = gravacao;
    try {
      await gravacao;
    } finally {
      salvandoRef.current = null;
      if (salvarDeNovoRef.current) {
        salvarDeNovoRef.current = false;
        void persistirRef.current(true);
      }
    }
  };
  persistirRef.current = persistirSimulacao;

  const gravarSimulacao = async (silencioso: boolean, chaveNoDisparo: string) => {
    if (!currentProd) return;
    const dadosCompletos = montarDadosCompletos();
    if (!silencioso) setIsSavingSimulation(true);
    try {
      const payload = {
        cliente_nome: simulationData.clientName || 'Cliente Não Informado',
        renda: baseRendaInformada,
        empreendimento_id: currentProd.id,
        dados: dadosCompletos
      };
      const idAtual = autoSavedIdRef.current;
      const res = await salvarProposta(
        () => idAtual ? imoveisService.atualizarSimulacao(idAtual, payload) : imoveisService.salvarSimulacao(payload),
        setAvisoNaoSalva
      );

      if (res.salva) {
        setAvisoNaoSalva(null);
        if (res.id && autoSaveKeyRef.current === chaveNoDisparo) autoSavedIdRef.current = res.id;
        if (!silencioso) onShowToast(`Proposta de ${simulationData.clientName || 'simulação'} salva no Firestore com sucesso!`);
      } else {
        // Também no salvamento automático: o aviso fica na tela.
        const aviso = res.aviso || mensagemPropostaNaoSalva();
        setAvisoNaoSalva(aviso);
        if (!silencioso) onShowToast(aviso);
      }
    } catch (e: any) {
      const aviso = mensagemPropostaNaoSalva(e?.message);
      setAvisoNaoSalva(aviso);
      if (!silencioso) onShowToast(aviso);
    } finally {
      if (!silencioso) setIsSavingSimulation(false);
    }
  };

  const handleSaveSimulation = () => persistirSimulacao(false);

  const isFieldDefined = (val: number | null | undefined): boolean => {
    return val !== null && val !== undefined && !isNaN(val) && val >= 0;
  };

  const isIncomeValid = isFieldDefined(simulationData.income);
  const isFinancingValid = isFieldDefined(simulationData.financing);
  const isSubsidyValid = isFieldDefined(simulationData.subsidy);
  const isFgtsValid = isFieldDefined(simulationData.fgts);

  const isSimulationComplete = isIncomeValid && isFinancingValid && isSubsidyValid && isFgtsValid;

  // ================= ATO TRAVADO × TETO DE RISCO DAS PARCELAS (Banco Direto) =================
  // Quando a parcela bate no teto da política (risco do imóvel / % da renda) e não absorve o saldo, o excedente
  // migra para o Ato (extraAtoPorTravaParcela). Com o cadeado do Ato FECHADO isso não pode acontecer em silêncio:
  // abre o modal — jogar a diferença no Ato (destrava) ou cancelar (volta à Qtd. Mensais anterior).
  // (Só excedentes relevantes — a partir de R$ 1,00 — abrem o modal; centavos de arredondamento da trava são ignorados.)
  const excedenteSobTravaAto = (!isParcelamentoMorar && hasUnitSelected && atoTravado && extraAtoPorTravaParcela >= 1) ? extraAtoPorTravaParcela : 0;
  const [ajusteTravaAto, setAjusteTravaAto] = useState<{ excedente: number; qtdAnterior: number } | null>(null);
  const ultimaQtdSemExcessoRef = useRef<number>(qtdMensais);
  const excessoDispensadoRef = useRef<string>('');
  useEffect(() => {
    if (excedenteSobTravaAto <= 0) {
      ultimaQtdSemExcessoRef.current = qtdMensais;
      excessoDispensadoRef.current = '';
      return;
    }
    if (excessoDispensadoRef.current === `${qtdMensais}|${excedenteSobTravaAto}`) return;
    setAjusteTravaAto(prev => prev ?? { excedente: excedenteSobTravaAto, qtdAnterior: ultimaQtdSemExcessoRef.current });
  }, [excedenteSobTravaAto, qtdMensais]);
  const confirmarAjusteTravaAto = () => {
    const pend = ajusteTravaAto;
    if (!pend) return;
    setAjusteTravaAto(null);
    destravarAtoSemLimpar(); // o excedente já entra no Ato (Imóvel) — o fluxo segue 100% fechado
    onShowToast?.(`Cadeado do Ato (Imóvel) aberto: ${formatCurrency(pend.excedente)} somados ao Ato para o fluxo continuar 100% fechado.`);
  };
  const cancelarAjusteTravaAto = () => {
    const pend = ajusteTravaAto;
    setAjusteTravaAto(null);
    if (!pend) return;
    if (pend.qtdAnterior !== qtdMensais) {
      setQtdMensais(pend.qtdAnterior);
      onShowToast?.(`Alteração cancelada: Qtd. Mensais voltou para ${pend.qtdAnterior}x.`);
    } else {
      excessoDispensadoRef.current = `${qtdMensais}|${excedenteSobTravaAto}`;
    }
  };

  // ================= HIDRATAÇÃO DE UMA SIMULAÇÃO SALVA REABERTA =================
  // O App entrega a simulação reaberta (id + snapshot). A ficha aplica o snapshot UMA vez, só depois que torre e
  // unidade salvas já estão selecionadas aqui (os efeitos de reset por unidade/condição rodam antes e este vem
  // por último, então vence). Depois de aplicado, trocar de empreendimento/torre/unidade ou clicar em Limpar volta
  // a resetar normalmente. O id do registro é associado ao auto-save: novas edições ATUALIZAM o mesmo registro.
  const reabertaPendenteRef = useRef<SimulacaoReaberta | null>(simulacaoReaberta ?? null);
  useEffect(() => {
    if (!simulacaoReaberta) return;
    reabertaPendenteRef.current = simulacaoReaberta;
    onSimulacaoReabertaConsumida?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulacaoReaberta]);
  useEffect(() => {
    const pend = reabertaPendenteRef.current;
    if (!pend || !currentProd) return;
    if (pend.torre && !(selectedTorre === pend.torre && selectedUnidade === pend.unidade)) {
      // Outra seleção não vazia (o usuário trocou de torre/unidade antes de a salva montar): descarta o snapshot.
      if (selectedTorre || selectedUnidade) reabertaPendenteRef.current = null;
      return;
    }
    reabertaPendenteRef.current = null;
    autoSaveKeyRef.current = `${currentProd.id}|${currentCond?.id || ''}|${selectedTorre}|${selectedUnidade}`;
    autoSavedIdRef.current = pend.id;
    const s = pend.snapshot;
    if (!s || s.tela !== 'details' || (s.condicao_id && s.condicao_id !== (currentCond?.id || ''))) return;

    const num = (v: any, d = 0): number => (typeof v === 'number' && isFinite(v) ? v : d);
    const numOuNull = (v: any): number | null => (typeof v === 'number' && isFinite(v) ? v : null);
    const obj = (v: any): Record<string, any> => (v && typeof v === 'object' ? v : {});
    const d = obj(s.descontos), a = obj(s.ato), i = obj(s.itbi), p = obj(s.parcelamento), c = obj(s.comissao);

    setDescontoConstrutoraAtivo(!!d.construtora_ativo);
    setCartaNaManga(num(d.carta_na_manga_valor));
    setCartaNaMangaAtiva(!!d.carta_na_manga_ativa);
    setIsAtoPremiadoEnabled(!!d.ato_premiado_ativo);
    setIsPagamentoAVistaAtivoManual(!!d.pagamento_avista_ativo);
    setDescontoVistaAtivo(!!d.desconto_avista_ativo);

    // Ato (com o cadeado, se estava travado)
    atoTravadoRef.current = false;
    setValAtoManualRaw(numOuNull(a.valor_manual));
    if (a.travado && numOuNull(a.travado_valor) !== null) {
      atoTravadoValorRef.current = a.travado_valor;
      atoTravadoRef.current = true;
      setAtoTravado(true);
    } else {
      setAtoTravado(false);
    }

    setValAtoITBI(num(i.itbi_no_ato_valor));
    setItbiAtoManualFloor(numOuNull(i.piso_manual));
    if (typeof i.is_itbi_com_desconto === 'boolean') setIsFirstHomeLocal(i.is_itbi_com_desconto);

    if (numOuNull(p.qtd_mensais) !== null) setQtdMensais(p.qtd_mensais);
    setValParc2(num(p.primeira_mensal_30d));
    setParc2InputText('');
    setValParc3(num(p.segunda_mensal_60d));
    setParc3InputText('');

    setComissaoParcelasManual(numOuNull(c.parcelas_manual));
    setComissaoTravadas(obj(c.travadas) as ComissaoTravadas);

    if (isParcelamentoMorar && s.pm) {
      const m = obj(s.pm);
      setPmMensalObraValorManual(numOuNull(m.mensal_obra_valor));
      setPmMesesObraManual(numOuNull(m.meses_obra));
      setPmChavesEnabled(m.chaves_habilitada !== false);
      setPmChavesValorManual(numOuNull(m.chaves_valor));
      setPmSemestralIndividualEnabled(obj(m.semestrais_habilitadas));
      setPmSemestralValorManual(obj(m.semestrais_valores));
      setPmSemestralDatasManual(obj(m.semestrais_datas));
      setPmQtdPosObraManual(numOuNull(m.qtd_pos_obra));
      setPmPosObraValorManual(numOuNull(m.pos_obra_valor));
      setPmLocks(obj(m.travas));
      setValAtoManualRaw(atoDaSimulacaoSalva(
        numOuNull(a.valor_manual),
        num(p.primeira_mensal_30d) + num(p.segunda_mensal_60d),
        !!obj(m.travas).ato && !d.pagamento_avista_ativo,
        !!m.ato_travado_sem_abatimento
      ));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTorre, selectedUnidade, currentProd?.id, simulacaoReaberta]);

  // Snapshot serializado: qualquer edição da negociação (Ato, descontos, à vista, overrides do Parcelamento Morar...)
  // dispara o auto-save, mesmo quando os totais exibidos não mudam.
  const negociacaoSnapshotJson = JSON.stringify(montarSnapshot());

  // Salvamento automático: toda simulação completa (renda/financiamento/
  // subsídio/FGTS preenchidos e uma unidade selecionada) fica registrada em
  // Simulações Salvas, mesmo que a pessoa nunca clique em "Salvar Simulação".
  // Espera 2,5s sem mudanças antes de gravar, pra não criar uma gravação a
  // cada tecla digitada.
  useEffect(() => {
    const chaveAtual = `${currentProd?.id || ''}|${currentCond?.id || ''}|${selectedTorre}|${selectedUnidade}`;
    if (chaveAtual !== autoSaveKeyRef.current) {
      autoSaveKeyRef.current = chaveAtual;
      autoSavedIdRef.current = null;
      setAvisoNaoSalva(null);
    }

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    if (!currentProd || motivoSemUnidade || pmDestinoPendente || !isSimulationComplete) return;

    autoSaveTimerRef.current = setTimeout(() => {
      persistirSimulacao(true);
    }, 2500);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentProd?.id, currentCond?.id, selectedTorre, selectedUnidade, hasUnitSelected, isSimulationComplete,
    isParcelamentoMorar, simulationData, baseRendaInformada, price, evaluation, valorTotalITBI,
    displayMaxFinanc, displaySubsidy, displayFgts, displayDescontoAto, valAtoITBI, atoBruto, atoEfetivo,
    pm, qtdMensais, parcela, proSolutoTotalPainel, negociacaoSnapshotJson, motivoSemUnidade, pmDestinoPendente
  ]);

  if (!isSimulationComplete) {
    return (
      <EmptySimulationNotice
        onNavigateToSimulator={onCompletarDados}
        missingItems={{
          income: !isIncomeValid,
          financing: !isFinancingValid,
          subsidy: !isSubsidyValid,
          fgts: !isFgtsValid
        }}
      />
    );
  }

  return (
    <div className="w-full max-w-[1555px] mx-auto space-y-4 animate-fade-in">
      
      {/* ALERTA: TABELA DE VENDAS NÃO IMPORTADA OU VENCIDA */}
      {tabelasCarregadas && !hasTable && (
        <div className={`${tabelaForaDaVigencia ? 'bg-rose-50 border-rose-200' : 'bg-amber-50 border-amber-200'} border rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 ${tabelaForaDaVigencia ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'} rounded-lg shrink-0`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h4 className={`text-xs font-bold ${tabelaForaDaVigencia ? 'text-rose-900' : 'text-amber-900'}`}>
                {tabelaVencida ? 'Tabela de Vendas Vencida' : tabelaFutura ? 'Tabela de Vendas Ainda Não Vigente' : 'Tabela de Vendas Não Importada'}
              </h4>
              <p className={`text-xs font-medium mt-0.5 ${tabelaForaDaVigencia ? 'text-rose-800' : 'text-amber-800'}`}>
                {tabelaVencida
                  ? `A validade desta tabela terminou em ${formatDateBr(currentProd.tableInfo?.validTo)}. Importe uma tabela nova para liberar a simulação com preços atualizados.`
                  : tabelaFutura
                  ? `A vigência desta tabela começa em ${formatDateBr(currentProd.tableInfo?.validFrom)}. A simulação será liberada nessa data.`
                  : 'Atenção: É necessário importar a tabela de vendas para este empreendimento.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToImport(currentProd.id)}
            className={`px-3.5 py-1.5 ${tabelaForaDaVigencia ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'} text-white rounded-lg text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Importar Tabela (Excel)</span>
          </button>
        </div>
      )}

      {/* LAYOUT: painel do imóvel à esquerda + quadros de cálculo ao lado (empilha no mobile/tablet) */}
      <div className="flex flex-col lg:flex-row gap-4 items-start w-full">
        {/* COLUNA LATERAL ESQUERDA: cliente/ações + dados do imóvel (no desktop ocupa o espaço do antigo menu) */}
        {/* COLUNA LATERAL: card do imóvel/ações + card de financiamento */}
        <div className="w-full lg:w-[24.7%] min-[1555px]:w-[379px] shrink-0 space-y-4 lg:sticky lg:top-20">
        <aside className="w-full bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-4">
        {/* IDENTIFICAÇÃO + AÇÕES */}
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-2 text-xs">
          <div className="flex flex-col items-start gap-0.5 min-w-0 w-full">
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-slate-500 font-medium min-w-0">
                Cliente: <strong className="text-slate-900">{simulationData.clientName || 'Cliente Não Informado'}</strong>
              </span>
              {entregaChaves && (
                <span
                  id="badge-data-entrega"
                  className="shrink-0 text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 flex items-center gap-1"
                  title="Entrega das chaves"
                >
                  <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{entregaChaves}</span>
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 w-full mt-2.5">
              <span className="text-slate-500 font-medium min-w-0 truncate">
                Imobiliária: <strong className="text-slate-900">{simulationData.agency?.trim() || 'Imobiliária Não Informada'}</strong>
              </span>
              {formatarTelefoneBR(simulationData.agencyPhone) && (
                <span className="shrink-0 text-[11px] font-semibold text-slate-600 flex items-center gap-1 whitespace-nowrap" title="Telefone do corretor">
                  <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                  {formatarTelefoneBR(simulationData.agencyPhone)}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={onBackToSimulator}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-1 shrink-0 bg-slate-100 hover:bg-slate-200 text-slate-700"
              title="Voltar ao Simulador"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Voltar</span>
            </button>
            <button
              type="button"
              onClick={handleSaveSimulation}
              disabled={isSavingSimulation || !!motivoSemUnidade}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-1 shrink-0 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
              title={motivoSemUnidade || 'Salvar proposta/simulação no banco Firestore'}
            >
              {isSavingSimulation ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              <span>{isSavingSimulation ? 'Salvando...' : 'Salvar'}</span>
            </button>
            <button
              type="button"
              onClick={() => { if (!motivoSemUnidade) abrirExportacao(); }}
              disabled={!!motivoSemUnidade}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-1 shrink-0 bg-morar-50 hover:bg-morar-100 text-morar-700"
              title={motivoSemUnidade || 'Exportar Ficha de Análise em PDF / Imprimir'}
            >
              <Printer className="w-3 h-3" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleResetFicha}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-1 shrink-0 bg-slate-100 hover:bg-slate-200 text-slate-600"
              title="Limpar Ficha de Análise"
            >
              <RotateCcw className="w-3 h-3 text-morar-600" />
              <span>Limpar</span>
            </button>
          </div>
        </div>

        {/* SELETORES DE EMPREENDIMENTO E CONDIÇÃO */}
        <div className="flex flex-col gap-2 w-full">
          {products && products.length > 1 && onSelectProduct ? (
            <div className="relative block w-full">
              <select
                value={currentProd.id}
                onChange={(e) => handleProductDropdownChange(e.target.value)}
                className="w-full appearance-none bg-morar-50 hover:bg-morar-100 text-morar-700 font-extrabold text-xs sm:text-sm pl-7 pr-7 py-1.5 text-center [text-align-last:center] rounded-lg border border-morar-200 uppercase tracking-wide cursor-pointer focus:outline-none focus:ring-2 focus:ring-morar-500/20"
              >
                {products.map(p => (
                  <option key={p.id} value={p.id} className="text-slate-800 font-semibold bg-white">
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-morar-600 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          ) : (
            <span className="block w-full text-center text-xs sm:text-sm font-extrabold text-morar-600 bg-morar-50 px-3 py-1.5 rounded-lg border border-morar-100 uppercase tracking-wide">
              {currentProd.name}
            </span>
          )}

          {onSelectCondition ? (
            <div className="relative block w-full">
              <select
                value={opcoesCondicaoBase.find(o => o.base === baseAtual)?.id ?? ''}
                onChange={(e) => {
                  const opt = opcoesCondicaoBase.find(o => o.id === e.target.value);
                  if (opt && opt.condId && !opt.disabled) handleConditionDropdownChange(opt.condId, telaDaCondicao(opt.base));
                }}
                className="w-full appearance-none bg-indigo-50 hover:bg-indigo-100 text-indigo-700 uppercase tracking-wide font-medium text-xs sm:text-sm py-1.5 pl-7 pr-7 text-center [text-align-last:center] rounded-lg border border-indigo-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              >
                {opcoesCondicaoBase.map(o => (
                  <option key={o.id} value={o.id} disabled={o.disabled} className="text-slate-800 font-medium bg-white">
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-indigo-600 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          ) : (
            <span className="block w-full text-center text-xs sm:text-sm font-medium uppercase tracking-wide text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200">
              {ROTULO_CONDICAO_BASE[baseAtual] ?? currentCond.name}
            </span>
          )}

          {/* BOTÃO APARTAR COMISSÃO — alterna Sinal c/ Morar e Sinal c/ Banco Direto para a variante
              "Comissão Apartada" (e volta), mantendo empreendimento, Torre e Unidade. */}
          <button
            type="button"
            onClick={() => condAlvoComissao && kindAlvoComissao && handleConditionDropdownChange(condAlvoComissao.id, telaDaCondicao(kindAlvoComissao))}
            disabled={!podeApartarComissao}
            aria-pressed={comissaoAtiva}
            title={kindAtual === 'parcelamento-morar'
              ? 'Não se aplica ao Parcelamento Morar'
              : !podeApartarComissao ? 'Variante de Comissão Apartada indisponível para este empreendimento/perfil' : comissaoAtiva ? 'Desativar a Comissão Apartada' : 'Apartar a comissão do fluxo'}
            className={`w-full flex items-center justify-center gap-1.5 text-xs py-1.5 px-3 rounded-lg border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${comissaoAtiva ? CLASSE_BOTAO_APARTAR_ATIVO : CLASSE_BOTAO_APARTAR_INATIVO}`}
          >
            <HandCoins className="w-3.5 h-3.5 shrink-0" />
            <span>{comissaoAtiva ? 'Comissão Apartada: Ativa' : 'Apartar Comissão'}</span>
          </button>
        </div>

        {/* PAINEL LATERAL: Torre/Unidade e, abaixo, 3 linhas x 2 colunas —
            Valores (Preço de Tabela | Avaliação), Características (Tipologia | Fase), Metragens (Área Privativa | Quintal). */}
        <div className="grid grid-cols-2 gap-2 text-xs w-full">
          <div className="bg-morar-50/60 p-2 rounded-lg border border-morar-100 flex flex-col items-center justify-center text-center min-w-0">
            <label className="block text-[10px] text-morar-600 font-bold uppercase mb-0.5 text-center whitespace-nowrap">
              TORRE *
            </label>
            <select
              value={selectedTorre}
              onChange={(e) => handleTorreChange(e.target.value)}
              className="w-full bg-white font-bold text-slate-900 border border-slate-200 rounded-md py-1 px-1 focus:outline-none focus:border-morar-600 text-xs cursor-pointer text-center"
            >
              <option value="">--</option>
              {availableTorres.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="bg-morar-50/60 p-2 rounded-lg border border-morar-100 flex flex-col items-center justify-center text-center min-w-0">
            <label className="block text-[10px] text-morar-600 font-bold uppercase mb-0.5 text-center whitespace-nowrap">
              UNIDADE *
            </label>
            <select
              value={selectedUnidade}
              onChange={(e) => handleUnidadeChange(e.target.value)}
              disabled={!selectedTorre}
              className="w-full bg-white font-bold text-slate-900 border border-slate-200 rounded-md py-1 px-1 focus:outline-none focus:border-morar-600 text-xs cursor-pointer text-center disabled:opacity-50"
            >
              <option value="">--</option>
              {filteredUnits.map(u => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs w-full">
          {/* LINHA 1 — VALORES */}
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Preço de Tabela</span>
            <input
              type="text"
              value={formatCurrency(precoTabelaLista)}
              readOnly
              className="w-full bg-transparent font-bold text-slate-900 text-center focus:outline-none cursor-not-allowed text-xs whitespace-nowrap"
            />
          </div>
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Avaliação Bancária</span>
            <input
              type="text"
              value={formatCurrency(evaluation)}
              readOnly
              className="w-full bg-transparent font-bold text-emerald-600 text-center focus:outline-none cursor-not-allowed text-xs whitespace-nowrap"
            />
          </div>

          {/* LINHA 2 — CARACTERÍSTICAS */}
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Tipologia</span>
            <input
              type="text"
              value={tipologia}
              readOnly
              className="w-full bg-transparent font-bold text-slate-700 text-center focus:outline-none cursor-not-allowed truncate text-xs"
              title={tipologia}
            />
          </div>
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Fase</span>
            <input
              id="campo-fase"
              type="text"
              value={fase}
              readOnly
              className="w-full bg-transparent font-bold text-slate-700 text-center focus:outline-none cursor-not-allowed text-xs"
            />
          </div>

          {/* LINHA 3 — METRAGENS */}
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Área Privativa</span>
            <input
              type="text"
              value={areaPriv}
              readOnly
              className="w-full bg-transparent font-bold text-slate-700 text-center focus:outline-none cursor-not-allowed text-xs whitespace-nowrap"
            />
          </div>
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/60 flex flex-col items-center justify-center text-center min-w-0">
            <span className="block text-[10px] text-slate-400 font-medium text-center mb-0.5 whitespace-nowrap">Quintal</span>
            <input
              type="text"
              value={areaQuintal}
              readOnly
              className="w-full bg-transparent font-bold text-slate-700 text-center focus:outline-none cursor-not-allowed text-xs whitespace-nowrap"
            />
          </div>
        </div>
        </aside>

        <PainelFinanciamento
          finPercent={simulationData.finPercent}
          isFirstHome={isFirstHomeLocal}
          onFinPercentChange={handleFinancingPercentageChange}
          onFirstHomeChange={handleFirstHomeChange}
          cartaNaManga={cartaNaMangaDigitada}
          cartaNaMangaMax={cartaNaMangaMax}
          onCartaNaMangaChange={cartaNaMangaHabilitada ? handleCartaNaMangaChange : undefined}
          bloqueadaAVista={isPagamentoAVistaAtivoManual}
        />
        </div>

        {/* ÁREA PRINCIPAL DOS QUADROS DE CÁLCULO */}
        <div className="flex-1 w-full min-w-0">
      {/* CORPO DA PÁGINA: GRID DE 2 COLUNAS IDÊNTICO AO PDF */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,56fr)_minmax(0,52fr)] gap-4 items-start">
        
        {/* ================= COLUNA DA ESQUERDA ================= */}
        <div className="space-y-4">
          
          {/* BLOCO 1: DADOS DA APROVAÇÃO DE CRÉDITO */}
          {telaSettings.mostrarBloco1 && (
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-morar-50 text-morar-600">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  1. Dados da Aprovação de Crédito
                </h3>
              </div>
              {!isParcelamentoMorar && hasUnitSelected && valorBaseImovel > 0 && (
                <div className="text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                  Valor Base: <strong className="text-slate-800">{formatCurrency(valorBaseImovel)}</strong>
                </div>
              )}
            </div>

            {/* SUBCOLUNAS LADO A LADO: RECURSOS DO CLIENTE & OPERAÇÃO BANCÁRIA */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50/70 p-3 rounded-lg border border-slate-200/80 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider block border-b border-slate-200 pb-1 mb-1.5">
                    Recursos do Cliente
                  </span>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Renda:</span>
                    <strong className="text-slate-800 font-semibold">{formatCurrency(income)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Subsídio:</span>
                    <strong className="text-emerald-600 font-semibold">{formatCurrency(displaySubsidy)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">FGTS:</span>
                    <strong className="text-morar-600 font-semibold">{formatCurrency(displayFgts)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Desconto à Vista:</span>
                    <MiniSwitch
                      ativo={isPagamentoAVistaAtivoManual && descontoVistaAtivo}
                      disabled={!hasUnitSelected || !isPagamentoAVistaAtivoManual}
                      onToggle={() => handleToggleDescontoVistaDetails(!descontoVistaAtivo)}
                      title={!isPagamentoAVistaAtivoManual ? 'Ative o botão "Pgtº à vista" para usar o Desconto à Vista' : (descontoVistaAtivo ? 'Desconto à Vista ativo — clique para desativar' : 'Ativar Desconto à Vista')}
                    />
                    <strong className={isPagamentoAVistaAtivoManual && descontoVistaAtivo ? 'text-emerald-600 font-bold' : 'text-slate-600 font-semibold'}>
                      {formatCurrency(isPagamentoAVistaAtivoManual && descontoVistaAtivo ? valorDescontoAVista : 0)}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Desconto Ato:</span>
                    <MiniSwitch
                      ativo={isAtoPremiadoEnabled}
                      disabled={!hasUnitSelected || isPagamentoAVistaAtivoManual}
                      onToggle={() => alternarAtoPremiado(!isAtoPremiadoEnabled)}
                      title={isPagamentoAVistaAtivoManual ? 'Não acumula no Pgtº à vista' : (isAtoPremiadoEnabled ? 'Ato Premiado ativo — clique para desativar' : 'Ativar Ato Premiado')}
                    />
                    <strong className={isAtoPremiadoEnabled ? 'text-emerald-600 font-bold' : 'text-slate-600 font-semibold'}>
                      {formatCurrency(isAtoPremiadoEnabled ? displayDescontoAto : 0)}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60 last:border-b-0">
                    <span className="text-slate-600">Desconto Construtora:</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={descontoConstrutoraAtivo && !isPagamentoAVistaAtivoManual}
                      disabled={descontoConstrutoraRegra <= 0 || isPagamentoAVistaAtivoManual}
                      onClick={() => {
                        // Um Ato digitado antes da troca ficaria preso ao preço antigo: volta para o
                        // Ato sugerido (no Parcelamento Morar, o Ato fica e as parcelas se ajustam).
                        setDescontoConstrutoraAtivo(v => !v);
                        ajustarAposMudarDesconto();
                      }}
                      title={isPagamentoAVistaAtivoManual ? 'Não acumula no Pgtº à vista' : descontoConstrutoraRegra <= 0
                        ? 'Nenhuma regra de Desconto Construtora para esta unidade'
                        : (descontoConstrutoraAtivo ? 'Desconto ativo — clique para desativar' : 'Desconto desativado — clique para ativar')}
                      className={`relative inline-flex h-2.5 w-5 shrink-0 items-center rounded-full transition-colors ${descontoConstrutoraAtivo && !isPagamentoAVistaAtivoManual ? 'bg-emerald-600/70 ring-1 ring-inset ring-emerald-700/20' : 'bg-slate-300'} ${descontoConstrutoraRegra <= 0 || isPagamentoAVistaAtivoManual ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <span className={`inline-block h-1.5 w-1.5 rounded-full bg-white shadow-xs transition-transform ${descontoConstrutoraAtivo && !isPagamentoAVistaAtivoManual ? 'translate-x-3' : 'translate-x-0.5'}`} />
                    </button>
                    <strong className={descontoConstrutora > 0 ? 'text-emerald-600 font-bold' : 'text-slate-600 font-semibold'}>
                      {formatCurrency(descontoConstrutora)}
                    </strong>
                  </div>
                  {cartaNaMangaHabilitada && (
                  <div className="flex justify-between items-center py-1 mt-1">
                    <span className="text-slate-600">Carta na Manga:</span>
                    <MiniSwitch
                      ativo={cartaNaMangaEfetiva > 0}
                      disabled={cartaNaMangaDigitada <= 0 || isPagamentoAVistaAtivoManual}
                      onToggle={handleToggleCartaNaManga}
                      title={isPagamentoAVistaAtivoManual ? 'Não acumula no Pgtº à vista' : cartaNaMangaDigitada <= 0 ? 'Digite um valor de Carta na Manga para habilitar' : (cartaNaMangaEfetiva > 0 ? 'Carta na Manga ativa — clique para desativar' : 'Ativar Carta na Manga')}
                    />
                    <strong className={cartaNaMangaEfetiva > 0 ? 'text-emerald-600 font-bold' : 'text-slate-600 font-semibold'}>
                      {formatCurrency(cartaNaMangaEfetiva)}
                    </strong>
                  </div>
                  )}
                </div>
              </div>

              <div className="bg-slate-50/70 p-3 rounded-lg border border-slate-200/80 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider block border-b border-slate-200 pb-1 mb-1.5">
                    Operação Bancária
                  </span>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Max Financ:</span>
                    <strong className="text-morar-600 font-bold">{formatCurrency(displayMaxFinanc)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                    <span className="text-slate-600">Total Negoc:</span>
                    <strong className="text-slate-800 font-semibold">{formatCurrency(displayTotalNegoc)}</strong>
                  </div>
                  {isParcelamentoMorar ? (
                    // Esta condição não usa ITBI/registro: mantém só o Sinal Total.
                    <div className="flex justify-between items-center py-1">
                      <span className="text-slate-600">Sinal Total:</span>
                      <strong className="text-amber-600 font-bold">{formatCurrency(displaySinalTotal)}</strong>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                        <span className="text-slate-600">Sinal Total (s/ ITBI):</span>
                        <strong className="text-amber-700 font-bold">{formatCurrency(sinalTotalSemITBIExibido)}</strong>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                        <span className="text-slate-600">Sinal Líquido:</span>
                        <strong className="text-amber-800 font-black">{formatCurrency(displaySinalTotal)}</strong>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                        <span className="text-slate-600">ITBI / Registro Total:</span>
                        <strong className="text-slate-800 font-semibold">{formatCurrency(valorTotalITBI)}</strong>
                      </div>
                      <div className="flex justify-between items-center py-1">
                        <span className="text-slate-600">Total com ITBI:</span>
                        <strong className="text-[#006B3F] font-bold">{formatCurrency(displaySinalTotal + saldoITBI)}</strong>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* VALIDAÇÃO EM TEMPO REAL: TOTAL DISTRIBUÍDO (mesma barra do "Sinal c/ Morar") */}
            {!isParcelamentoMorar && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 bg-morar-50 px-3.5 rounded-lg border border-morar-100 gap-2 transition-colors">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-800">Distribuído:</span>
                  {hasUnitSelected && (Math.abs(diferencaDistribuidoBanco) <= 0.05 ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                      <Check className="w-3 h-3 text-emerald-600" />
                      100% Validado
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200" title="O fluxo distribuído não fecha com o total do sinal + ITBI">
                      ⚠️ Diferença não alocada: {formatCurrency(Math.abs(diferencaDistribuidoBanco))}
                    </span>
                  ))}
                </div>
                <strong className="text-xs font-semibold text-morar-700">
                  {formatCurrency(totalDistribuidoBanco)}
                </strong>
              </div>
            )}
          </div>
          )}

          {/* BLOCO 4: INDICADORES DE RISCO / COMPROMETIMENTO (REPOSICIONADO NA COLUNA ESQUERDA) —
              no Parcelamento Morar, substituído pelo gráfico "Percentuais de Comprometimento"
              logo abaixo, que já cobre Mensal de Obra/Renda e Subtotal Até as Chaves. */}
          {!isParcelamentoMorar && telaSettings.mostrarBloco4 && (
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
            {/* Cabeçalho de Bases Compartilhadas */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-morar-50 text-morar-600">
                  <PieChart className="w-4 h-4" />
                </div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  4. Indicadores de Risco / Comprometimento
                </h3>
              </div>
              <div className="flex items-center flex-wrap gap-2 text-[10px]">
                <div className="flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 text-slate-600">
                  <span className="text-slate-400 font-medium">{isParcelamentoMorar ? 'Base Líquida:' : 'Base Líq. c/ ITBI:'}</span>
                  <strong className="font-bold text-slate-800">{formatCurrency(displayBaseLiquida)}</strong>
                </div>
                <div className="flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 text-slate-600">
                  <span className="text-slate-400 font-medium">Base Renda:</span>
                  <strong className="font-bold text-slate-800">{formatCurrency(baseRendaInformada)}</strong>
                </div>
              </div>
            </div>

            {/* GRÁFICOS DE PIZZA LADO A LADO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* SUB-CARD 1: RISCO PARCELA / COMPROMETIMENTO */}
              <div className="bg-slate-50/70 p-3 rounded-lg border border-slate-200/80 flex flex-col justify-between space-y-1">
                <div className="border-b border-slate-200/60 pb-1 text-center">
                  <h4 className="text-[11px] font-bold text-slate-800 uppercase tracking-tight flex items-center justify-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-morar-600 shrink-0" />
                    Risco Parcela / Renda
                  </h4>
                  <p className="text-[9.5px] text-slate-500 mt-0.5">
                    {isParcelamentoMorar ? 'Mensal de Obra sobre a Renda' : '1ª Parcela sobre a Base da Renda'}
                  </p>
                </div>

                <div className="py-1 flex items-center justify-center overflow-visible">
                  {renderSolidPie(displayPctRiscoParcelaRenda, '#0284c7', '#cbd5e1')}
                </div>

                <div className="w-full pt-1.5 border-t border-slate-200/70 text-center space-y-0.5">
                  <div className="flex items-center justify-between px-1 text-[10px]">
                    <span className="text-slate-500 font-medium">Comprometimento:</span>
                    <strong className="text-morar-700 font-bold">
                      {displayPctRiscoParcelaRenda.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="flex items-center justify-between px-1 text-[10px]">
                    <span className="text-slate-500 font-medium">{isParcelamentoMorar ? 'Mensal de Obra:' : '1ª Parcela:'}</span>
                    <strong className="text-slate-800 font-semibold">
                      {formatCurrency(displayValorRiscoParcela)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* SUB-CARD 2: RISCO PRÓ-SOLUTO TOTAL */}
              <div className="bg-slate-50/70 p-3 rounded-lg border border-slate-200/80 flex flex-col justify-between space-y-1">
                <div className="border-b border-slate-200/60 pb-1 text-center">
                  <h4 className="text-[11px] font-bold text-slate-800 uppercase tracking-tight flex items-center justify-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-violet-600 shrink-0" />
                    {isParcelamentoMorar ? 'Subtotal Até as Chaves' : 'Risco Pró-Soluto Total'}
                  </h4>
                  <p className="text-[9.5px] text-slate-500 mt-0.5">
                    {isParcelamentoMorar ? 'Sinal + Mensais + Semestrais + Chaves s/ Valor do Imóvel' : 'Pró-Soluto Total c/ ITBI s/ Base Líquida'}
                  </p>
                </div>

                <div className="py-1 flex items-center justify-center overflow-visible">
                  {renderSolidPie(displayPctRiscoProSoluto, '#7c3aed', '#cbd5e1')}
                </div>

                <div className="w-full pt-1.5 border-t border-slate-200/70 text-center space-y-0.5">
                  <div className="flex items-center justify-between px-1 text-[10px]">
                    <span className="text-slate-500 font-medium">Comprometimento:</span>
                    <strong className="text-violet-700 font-bold">
                      {displayPctRiscoProSoluto.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="flex items-center justify-between px-1 text-[10px]">
                    <span className="text-slate-500 font-medium">{isParcelamentoMorar ? 'Subtotal Até Chaves:' : 'Pró-Soluto Total:'}</span>
                    <strong className="text-slate-800 font-semibold">
                      {formatCurrency(displayValorRiscoProSoluto)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* GRÁFICO: PERCENTUAIS DE COMPROMETIMENTO POR GRUPO (SINAL, MENSAIS, INTERMEDIÁRIAS, CHAVES, PÓS-OBRA) */}
          {pmComprometimentoData.length > 0 && telaSettings.mostrarBloco4 && (telaSettings.mostrarComprometimentoPorSerie ?? true) && (
            <div className="bg-white p-3 rounded-xl border border-slate-200/80 space-y-2">
              <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-1.5">
                Percentuais de Comprometimento
              </h3>
              <div style={{ height: Math.max(160, pmComprometimentoData.length * 30) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pmComprometimentoData} layout="vertical" margin={{ top: 5, right: 46, left: 5, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#e2e8f0" />
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" width={92} tick={{ fontSize: 10, fill: '#64748b', fontWeight: 'normal' }} axisLine={false} tickLine={false} />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={16} minPointSize={larguraMinimaBarra}>
                      {pmComprometimentoData.map((entry, idx) => (
                        <Cell key={`pm-comp-${idx}`} fill={corDaBarra(entry)} />
                      ))}
                      <LabelList dataKey="value" content={rotuloBarraDireita(10, (v) => `${v.toFixed(2)}%`)} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-center gap-3 text-[10px] font-medium text-slate-500 pt-1 border-t border-slate-200/60">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#7c3aed]" />% do Imóvel</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#0284c7]" />% da Renda</span>
                {temBarraAcimaDaPolitica(pmComprometimentoData) && (
                  <span className="flex items-center gap-1 font-bold text-rose-700"><span className="w-2 h-2 rounded-full bg-[#e11d48]" />Acima da política</span>
                )}
              </div>
            </div>
          )}

        </div>

        {/* ================= COLUNA DA DIREITA ================= */}
        <div className="space-y-4">
          
          {isParcelamentoMorar && hasUnitSelected && pm.atoElevadoAoPiso && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="font-semibold leading-snug">
                Ato (Imóvel) ajustado ao piso mínimo da Política de Crédito: {formatCurrency(pm.sinalMinimoCalculado)}. O valor travado
                {' '}({formatCurrency(valAtoManual || 0)}) está abaixo do novo mínimo.
              </p>
            </div>
          )}

          {/* BLOCO 2: FLUXO DE ENTRADA C/ CONSTRUTORA (COMPONENTE PADRONIZADO) */}
          {telaSettings.mostrarBloco2 && (
          <FluxoEntradaConstrutora
            title="2. FLUXO DE ENTRADA C/ CONSTRUTORA"
            onLimpar={limparFluxoPagamento}
            valorAto={isParcelamentoMorar ? pm.atoEfetivo : atoAposMensais}
            valorAtoMinimo={isParcelamentoMorar ? 0 : atoMinimoCalculado}
            valorAtoMaximo={isParcelamentoMorar ? undefined : atoMaximoPossivel}
            onAtoChange={(novoVal, porPasso) => {
              // Mexer no Ato com o "À Vista Ativo" ligado desliga o pagamento à vista (descontos e
              // financiamento voltam ao padrão da política) e aplica o valor sobre o fluxo normal.
              if (sairDoAVistaPeloAto(novoVal)) return;
              if (!isParcelamentoMorar) { setValAtoManual(novoVal); return; }
              if (novoVal === null) pmLimparBloco('ato'); else pmEditarBloco('ato', novoVal, porPasso);
            }}
            travadoAto={isParcelamentoMorar ? !!pmLocks['ato'] : atoTravado}
            atoTravadoBloqueiaEdicao={!isParcelamentoMorar}
            // ↺ em verde (ativo) com o Pgtº à vista ligado ou com o Ato fora do valor sugerido.
            atoNoSugerido={!isPagamentoAVistaAtivoManual && (isParcelamentoMorar ? pmAtoNoSugerido : (valAtoManual === null || Math.abs(atoImovelDigitado - atoMinimoCalculado) < 0.01))}
            onRestaurarAto={() => { if (sairDoAVistaPeloAto()) return; if (isParcelamentoMorar) pmRestaurarAto(); else setValAtoManual(null); }}
            onToggleTravaAto={isParcelamentoMorar ? () => pmAlternarTrava('ato') : alternarTravaAtoGeral}
            stepAto={isParcelamentoMorar ? pmPassoAto : currentCond?.stepAtoImovel}
            stepItbi={currentCond?.stepItbiAto}
            onShowToast={onShowToast}
            hideITBI={isParcelamentoMorar}
            valAtoITBI={valAtoITBI}
            valorTotalITBI={valorTotalITBI}
            isFirstHome={isFirstHomeLocal}
            onToggleFirstHome={() => {
              // Também no estado global, para a escolha sobreviver à troca de condição e ir para a simulação salva.
              setIsFirstHomeLocal(!isFirstHomeLocal);
              onSimulationDataChange?.({ ...simulationData, isFirstHome: !isFirstHomeLocal });
            }}
            onITBIChange={(novoVal) => {
              setValAtoITBI(novoVal);
              // Guarda como piso manual — as próximas recalculagens (ex.: ao
              // mudar a Qtd. Mensais) partem dele, nunca de uma migração
              // automática anterior que porventura já esteja maior na tela.
              setItbiAtoManualFloor(novoVal > 0 ? novoVal : null);
            }}
            descontoAto={isParcelamentoMorar ? pm.descontoAtoPremiado : descontoAto}
            isAtoPremiadoActive={isAtoPremiadoEnabled}
            onToggleAtoPremiado={(ativo) => {
              if (ativo && isPagamentoAVistaAtivoManual) { onShowToast?.('Não acumula no Pgtº à vista: só o Desconto à Vista fica ativo.'); return; }
              alternarAtoPremiado(ativo);
            }}
            // "Pgtº à vista" — botão de cabeçalho igual ao do Sinal c/ Morar: aplica
            // o desconto à vista da política, zera o ITBI e quita tudo no Ato. Único
            // botão de à vista em Parcelamento Morar (não existe financiamento/FGTS
            // nessa condição — quitar o Pró-Soluto já é quitar tudo, então o card
            // "Ato (Imóvel)" não precisa de um segundo botão separado ali).
            isPagamentoAVistaActive={isPagamentoAVistaAtivoManual}
            onTogglePagamentoAVista={handleTogglePagamentoAVistaDetails}
            // Botão "À Vista" pequeno do card do Ato: só traz o saldo do Pró-Soluto para o Ato (financiamento e
            // descontos normais mantidos, sem ligar o Pgtº à vista geral nem o Desconto à Vista). O ↺ do Ato fica
            // verde (Ato fora do sugerido). Com o Pgtº à vista ligado, volta ao fluxo normal.
            isAVistaActive={isParcelamentoMorar ? undefined : isAVistaActive}
            onToggleAVista={isParcelamentoMorar ? undefined : (ativo) => {
              if (sairDoAVistaPeloAto()) return;
              if (ativo) destravarAtoSemLimpar();
              setValAtoManual(ativo ? atoAVistaTarget : null);
            }}
          >
            {/* 2ª LINHA: 2 COLUNAS IGUAIS (1ª MENSAL 30 DIAS E 2ª MENSAL 60 DIAS) — MESMO LAYOUT EM TODAS AS CONDIÇÕES */}
            {(mensal1Ativa || mensal2Ativa) && (
            <div className={`grid grid-cols-1 ${mensal1Ativa && mensal2Ativa ? 'sm:grid-cols-2' : ''} gap-2.5 pt-1`}>
              {/* 1ª MENSAL (30 DIAS) */}
              {mensal1Ativa && (
              <div className={`p-2.5 rounded-lg border transition-all ${
                isExceededParc2 ? 'bg-red-50/90 border-red-500' : 'bg-slate-50 border-slate-200/80'
              }`}>
                <div className="flex items-center justify-between mb-1">
                  <label className={`block text-[10px] font-bold uppercase whitespace-nowrap ${
                    isExceededParc2 ? 'text-red-900' : 'text-slate-500'
                  }`}>
                    1ª Mensal (30 Dias)
                  </label>
                </div>
                <input
                  id="input-primeira-mensal-30d"
                  type="text"
                  value={isEditingParc2 ? parc2InputText : (valParc2 > 0 ? formatCurrency(valParc2) : '')}
                  onFocus={(e) => {
                    setIsEditingParc2(true);
                    pmMensalAntesRef.current.primeira = valParc2;
                    setParc2InputText(valParc2 > 0 ? formatForEdit(valParc2) : '');
                    e.target.select();
                  }}
                  onChange={(e) => {
                    setParc2InputText(e.target.value);
                    const parsed = parseFlexibleCurrency(e.target.value);
                    if (parsed >= 0) {
                      setValParc2(parsed);
                    }
                  }}
                  onBlur={(e) => {
                    handleFinishParc2Edit(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleFinishParc2Edit(parc2InputText);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="R$ 0,00"
                  className={`w-full px-2 py-1 rounded-md font-bold text-center text-xs transition-all focus:outline-none whitespace-nowrap ${
                    isExceededParc2
                      ? 'bg-red-100 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-200 text-slate-800 focus:border-morar-600'
                  }`}
                />
                {isExceededParc2 && (
                  <div className="mt-1.5 flex items-center gap-1 text-[9.5px] font-bold text-rose-700 bg-rose-50 p-1 rounded border border-rose-400">
                    <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                    <span>Atenção: parcela excede {tetoMensal1.texto} (máx: {formatCurrency(tetoMensal1.teto)})!</span>
                  </div>
                )}
              </div>

              )}

              {/* 2ª MENSAL (60 DIAS) */}
              {mensal2Ativa && (
              <div className={`p-2.5 rounded-lg border transition-all ${
                isExceededParc3 ? 'bg-red-50/90 border-red-500' : 'bg-slate-50 border-slate-200/80'
              }`}>
                <div className="flex items-center justify-between mb-1">
                  <label className={`block text-[10px] font-bold uppercase whitespace-nowrap ${
                    isExceededParc3 ? 'text-red-900' : 'text-slate-500'
                  }`}>
                    2ª Mensal (60 Dias)
                  </label>
                </div>
                <input
                  id="input-segunda-mensal-60d"
                  type="text"
                  value={isEditingParc3 ? parc3InputText : (valParc3 > 0 ? formatCurrency(valParc3) : '')}
                  onFocus={(e) => {
                    setIsEditingParc3(true);
                    pmMensalAntesRef.current.segunda = valParc3;
                    setParc3InputText(valParc3 > 0 ? formatForEdit(valParc3) : '');
                    e.target.select();
                  }}
                  onChange={(e) => {
                    setParc3InputText(e.target.value);
                    const parsed = parseFlexibleCurrency(e.target.value);
                    if (parsed >= 0) {
                      setValParc3(parsed);
                    }
                  }}
                  onBlur={(e) => {
                    handleFinishParc3Edit(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleFinishParc3Edit(parc3InputText);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="R$ 0,00"
                  className={`w-full px-2 py-1 rounded-md font-bold text-center text-xs transition-all focus:outline-none whitespace-nowrap ${
                    isExceededParc3
                      ? 'bg-red-100 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-200 text-slate-800 focus:border-morar-600'
                  }`}
                />
                {isExceededParc3 && (
                  <div className="mt-1.5 flex items-center gap-1 text-[9.5px] font-bold text-rose-700 bg-rose-50 p-1 rounded border border-rose-400">
                    <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                    <span>Atenção: parcela excede {tetoMensal2.texto} (máx: {formatCurrency(tetoMensal2.teto)})!</span>
                  </div>
                )}
              </div>
              )}
            </div>
            )}

          </FluxoEntradaConstrutora>
          )}

          {/* BLOCO 3: PARCELAMENTO PRÓ-SOLUTO / BANCO DIRETO — OU PARCELAMENTO MORAR */}
          {telaSettings.mostrarBloco3 && (isParcelamentoMorar ? (
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-morar-50 text-morar-600">
                    <Coins className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    3. Parcelamento Morar
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={pmEqualizarTudo}
                    title="Abre todos os cadeados e recalcula o fluxo pela política"
                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10px] font-semibold border border-slate-200/80 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Equalizar / Destravar Tudo
                  </button>
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                    {pm.nMensaisObra} meses de obra
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                {/* MENSAL DE OBRA: PRIMEIRO QUADRO DO PARCELAMENTO MORAR */}
                <div className={`p-2.5 rounded-lg border ${pm.excedeRiscoRenda || pm.abaixoParcelaMinimaMensalObra ? 'bg-rose-50/60 border-rose-300' : 'bg-slate-50 border-slate-200/80'}`}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Mensal de Obra</span>
                    {pmMensalObraDataInicio && (
                      <span className="text-[9.5px] text-slate-400 font-semibold">A partir de {pmMensalObraDataInicio}</span>
                    )}
                  </div>
                  <div className="flex flex-nowrap items-end justify-between gap-1.5">
                    <PmCampoEditavel
                      label="Qtd. Meses"
                      tipo="inteiro"
                      maximo={pmMesesObraAuto}
                      value={pmMesesObraQtd}
                      onCommit={pmAlterarMesesObra}
                      onShowToast={onShowToast}
                    />
                    <PmCampoEditavel
                      label="Valor da Parcela"
                      tipo="moeda"
                      minimo={currentCond?.pmParcelaMinimaMensalObra ?? 200}
                      passo={pmPassoMensal}
                      alerta={pm.excedeRiscoRenda}
                      travado={!!pmLocks['mensal']}
                      onToggleTrava={() => pmAlternarTrava('mensal')}
                      value={pm.valorMensalObra}
                      onCommit={(v, porPasso) => { if (v === null) pmLimparBloco('mensal'); else pmEditarBloco('mensal', v * pm.nMensaisObra, porPasso); }}
                      onShowToast={onShowToast}
                    />
                    <div className="w-[120px] shrink-0">
                      <label className="block text-center text-[10px] font-bold text-slate-500 uppercase mb-1 whitespace-nowrap">Valor Total</label>
                      <div className="w-full h-9 flex items-center justify-center bg-white px-1 rounded-lg border border-slate-200 font-bold tabular-nums text-slate-900 text-xs whitespace-nowrap">
                        {formatCurrency(pm.valorMensalObraTotal)}
                      </div>
                    </div>
                  </div>
                  {pm.excedeRiscoRenda && (
                    <div className="mt-1.5 flex items-center gap-1 text-[9.5px] font-bold text-rose-700 bg-rose-100/70 p-1 rounded border border-rose-300">
                      <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                      <span>Compromete mais de {currentCond?.riscoRendaPct ?? 40}% da renda bruta informada.</span>
                    </div>
                  )}
                  {pm.abaixoParcelaMinimaMensalObra && !pm.excedeRiscoRenda && (
                    <div className="mt-1.5 flex items-center gap-1 text-[9.5px] font-bold text-rose-700 bg-rose-100/70 p-1 rounded border border-rose-300">
                      <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                      <span>Abaixo da parcela mínima configurada na política.</span>
                    </div>
                  )}
                  {pmObraReduzida && (
                    <div className="mt-1.5 flex items-center gap-1 text-[9.5px] font-bold text-morar-700 bg-morar-50 p-1 rounded border border-morar-200">
                      <AlertTriangle className="w-3 h-3 text-morar-600 shrink-0" />
                      <span>Prazo reduzido do sugerido ({pmMesesObraAuto} meses) — Pós-Obra zerado automaticamente.</span>
                    </div>
                  )}
                </div>

                {/* INTERMEDIÁRIAS SEMESTRAIS: CADA UMA LIGADA/DESLIGADA INDIVIDUALMENTE */}
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Intermediárias Semestrais (Jun/Dez)</span>
                  {pmSemestraisDatasAuto.length > 0 && (
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      {pmSemestraisQtdEfetiva}/{pmSemestraisDatasAuto.length}X
                    </span>
                  )}
                </div>

                {pmSemestraisDatas.map((dataStr, idx) => {
                  const semestralAtiva = pmSemestralIndividualEnabled[idx] !== false;
                  const semestralRank = pmSemestraisEnabledIdxs.indexOf(idx);
                  const semestralValorAtual = semestralRank >= 0 ? (pm.valoresSemestrais[semestralRank] ?? 0) : 0;
                  return (
                    <div key={idx} className={`p-2.5 rounded-lg border flex items-center justify-between gap-3 ${semestralAtiva ? 'bg-slate-50 border-slate-200/80' : 'bg-slate-50/60 border-slate-200/60 opacity-60'}`}>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={semestralAtiva}
                          onChange={(e) => pmAlternarSemestral(idx, e.target.checked)}
                          className="rounded text-morar-600 focus:ring-morar-600 cursor-pointer"
                        />
                        <div>
                          <span className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Semestral {idx + 1}</span>
                          <input
                            type="month"
                            disabled={!semestralAtiva}
                            value={dataStr.slice(0, 7)}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPmSemestralDatasManual(prev => ({ ...prev, [idx]: val }));
                            }}
                            className="bg-white px-2 py-1 rounded-md border border-slate-200 font-semibold text-slate-700 text-xs focus:outline-none focus:border-morar-600 disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                        </div>
                      </label>
                      {semestralAtiva && (
                        <div className="shrink-0">
                          <PmCampoEditavel
                            label="Valor"
                            tipo="moeda"
                            minimo={currentCond?.pmParcelaMinimaSemestral ?? 200}
                            passo={pmPassoSemestral}
                            alerta={semestralValorAtual > pmTetoSemestral + 0.01}
                            travado={!!pmLocks[`sem-${idx}`]}
                            onToggleTrava={() => pmAlternarTrava(`sem-${idx}`)}
                            value={semestralValorAtual}
                            onCommit={(novoValor, porPasso) => {
                              if (novoValor === null) pmLimparBloco(`sem-${idx}`); else pmEditarBloco(`sem-${idx}`, novoValor, porPasso);
                            }}
                            onShowToast={onShowToast}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* PARCELA FINAL (CHAVES) — LIGAR/DESLIGAR; O VENCIMENTO VEM DA POLÍTICA, NÃO É EDITÁVEL AQUI */}
                <div className={`p-2.5 rounded-lg border flex items-center justify-between gap-3 ${pmChavesEnabled ? 'bg-amber-50 border-amber-200/80' : 'bg-slate-50 border-slate-200/80'}`}>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pmChavesEnabled}
                      onChange={(e) => pmAlternarChaves(e.target.checked)}
                      className="rounded text-morar-600 focus:ring-morar-600 cursor-pointer"
                    />
                    <div>
                      <span className={`block text-[10px] font-bold uppercase ${pmChavesEnabled ? 'text-amber-700' : 'text-slate-500'}`}>Parcela Chaves</span>
                      {pmChavesEnabled && chavesVencimentoStr && (
                        <span className="block text-[9.5px] text-amber-600 font-semibold mt-0.5">
                          {chavesVencimentoStr}
                          {pmChavesMesesAntes > 0 && entregaChaves ? ` · ${pmChavesMesesAntes} ${pmChavesMesesAntes === 1 ? 'mês' : 'meses'} antes da entrega (${entregaChaves})` : ''}
                        </span>
                      )}
                    </div>
                  </label>
                  {pmChavesEnabled && (
                    <div className="shrink-0">
                      <PmCampoEditavel
                        label="Valor"
                        tipo="moeda"
                        colorClass="text-amber-800"
                        passo={pmPassoChaves}
                        alerta={pm.valorChaves > pmTetoChaves + 0.01}
                        travado={!!pmLocks['chaves']}
                        onToggleTrava={() => pmAlternarTrava('chaves')}
                        value={pm.valorChaves}
                        onCommit={(v, porPasso) => { if (v === null) pmLimparBloco('chaves'); else pmEditarBloco('chaves', v, porPasso); }}
                        onShowToast={onShowToast}
                      />
                    </div>
                  )}
                </div>

                {/* PARCELAMENTO PÓS-OBRA — ZERADO AUTOMATICAMENTE SE O PRAZO DE OBRA FOI REDUZIDO; OCULTO EM "APENAS FASE OBRA" */}
                {pmApenasFaseObra ? (
                <div className="p-2.5 rounded-lg border border-dashed bg-slate-50 border-slate-200 text-center text-[11px] text-slate-500 font-medium">
                  Unidade com <strong className="text-amber-700">Apenas Fase Obra</strong> na Política: sem Pós-Obra — o saldo fica na Obra e o excedente vai para o Ato.
                </div>
                ) : (
                <div className="p-2.5 rounded-lg border bg-slate-50 border-slate-200/80">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Pós-Obra</span>
                    {!pmObraReduzida && pmPosObraDataInicio && (
                      <span className="text-[9.5px] text-slate-400 font-semibold">A partir de {pmPosObraDataInicio}</span>
                    )}
                  </div>
                    <div className="flex flex-nowrap items-end justify-between gap-1.5">
                      <PmCampoEditavel
                        label="Qtd. Meses"
                        tipo="inteiro"
                        value={pmPosObraQtd}
                        maximo={pmMaxPosObraMeses}
                        tituloMaximo={`Limite máximo de ${pmMaxPosObraMeses} parcelas Pós-Obra pela Política de Crédito`}
                        onCommit={pmAlterarMesesPosObra}
                        onShowToast={onShowToast}
                      />
                      <PmCampoEditavel
                        label="Valor da Parcela"
                        tipo="moeda"
                        minimo={currentCond?.pmParcelaMinimaPosObra ?? 200}
                        passo={pmPassoPosObra}
                        alerta={pmPosExcede}
                        travado={!!pmLocks['pos']}
                        onToggleTrava={() => pmAlternarTrava('pos')}
                        disabled={pmObraReduzida || pm.qtdParcelasPosObra <= 0}
                        value={pm.valorPosObraParcela}
                        onCommit={(v, porPasso) => { if (v === null) pmLimparBloco('pos'); else pmEditarBloco('pos', v * pm.qtdParcelasPosObra, porPasso); }}
                        onShowToast={onShowToast}
                      />
                      <div className="w-[120px] shrink-0">
                        <label className="block text-center text-[10px] font-bold text-slate-500 uppercase mb-1 whitespace-nowrap">Valor Total</label>
                        <div className={`w-full h-9 flex items-center justify-center px-1 rounded-lg border font-bold tabular-nums text-xs whitespace-nowrap ${pmPosExcede ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-white border-slate-200 text-slate-900'}`}>
                          {formatCurrency(pm.valorPosObraTotal)}
                        </div>
                      </div>
                    </div>
                </div>
                )}
              </div>

              <div className="space-y-1.5 text-xs pt-0.5">
                <div className="flex justify-between items-center border-b border-slate-100 pb-1.5 px-1">
                  <span className="text-slate-500 font-medium">Total Fase Obra (mensais + semestrais):</span>
                  <strong className="text-slate-900 font-bold">{formatCurrency(pm.valorMensalObraTotal + pm.totalSemestrais)}</strong>
                </div>

                <div className="flex justify-between items-center border-b border-slate-100 pb-1.5 px-1">
                  <span className="text-slate-500 font-medium">Total Pós-Obra:</span>
                  <strong className="text-slate-900 font-bold">{formatCurrency(pm.valorPosObraTotal)}</strong>
                </div>

                {/* CONFERÊNCIA: DISTRIBUÍDO (Ato + 1ª/2ª Mensal + Mensais + Semestrais + Chaves + Pós-Obra) × VALOR ALVO */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 bg-morar-50 px-3.5 rounded-lg border border-morar-100 gap-2 transition-colors">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-800">Distribuído:</span>
                    {hasUnitSelected && (Math.abs(pmDiferencaDistribuido) <= (pmLocks['ato'] ? 0.005 : 0.05) ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                        <Check className="w-3 h-3 text-emerald-600" />
                        ✓ 100% Validado
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200" title={`Alvo da negociação: ${formatCurrency(pmValorAlvoDistribuicao)}`}>
                        ⚠️ Diferença não alocada: {formatCurrency(Math.abs(pmDiferencaDistribuido))}
                      </span>
                    ))}
                  </div>
                  <strong className="text-xs font-semibold text-morar-700">{formatCurrency(pmTotalDistribuido)}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-morar-50 text-morar-600">
                    <Coins className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    3. Parcelamento Pró-Soluto / Banco Direto
                  </h3>
                </div>
              </div>

              {/* FAIXA DE AMORTIZAÇÃO E JUROS */}
              <div className="flex justify-between items-center text-[10px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200/80">
                <span>Amortização: <strong className="text-slate-700 font-semibold">Tabela Price</strong></span>
                <span>Juros já inclusos de <strong className="text-morar-700 font-bold">{appliedRatePct.toFixed(2).replace('.', ',')}% a.m.</strong></span>
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Qtd. Mensais
                  </label>
                  <div className="flex items-center justify-center">
                    <MonthStepper
                      total={qtdMensais}
                      onChange={setQtdMensais}
                      min={parcelasMinimasCond}
                      max={limiteMaximoParcelas}
                      colorClass="bg-white border-morar-200 text-morar-600"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">1ª Parcela</span>
                  <strong className="text-slate-900 font-bold text-xs sm:text-sm block mt-1">
                    {formatCurrency(parcela)}
                  </strong>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Última Parcela</span>
                  <strong className="text-slate-900 font-bold text-xs sm:text-sm block mt-1">
                    {formatCurrency(parcela)}
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5 text-xs pt-0.5">
                <div className="flex justify-between items-center border-b border-slate-100 pb-1.5 px-1">
                  <span className="text-slate-500 font-medium">
                    Despesas Cartorárias & ITBI<span className="ml-1 text-[11px] text-slate-400 font-normal">(Total: {formatCurrency(valorTotalITBI)}):</span>
                  </span>
                  <strong className="text-slate-800 font-semibold">{formatCurrency(saldoITBI)}</strong>
                </div>

                <div className="flex justify-between items-center border-b border-slate-100 pb-1.5 px-1">
                  <span className="text-slate-500 font-medium">Pró-Soluto (Sinal Restante):</span>
                  <strong className="text-slate-900 font-bold">{formatCurrency(proSoluto)}</strong>
                </div>

                {/* TARJA PRÓ-SOLUTO TOTAL C/ ITBI */}
                <div className="flex justify-between items-center bg-morar-50 px-3 py-2 rounded-lg border border-morar-200 mt-1">
                  <span className="text-xs font-semibold text-slate-700">Pró-Soluto Total c/ ITBI:</span>
                  <strong className="text-sm sm:text-base font-bold text-morar-700">{formatCurrency(proSolutoTotalPainel)}</strong>
                </div>
              </div>
            </div>
          ))}

          {/* COMISSÃO A PAGAR — só na condição "Sinal c/ Banco Direto (Comissão Apartada)".
              Parcelamento simples e independente: não passa por taxa bancária nem por
              nenhum limite de risco, e não altera o Ato nem o Pró-Soluto (já saem líquidos
              dela, ver comissaoApartadaValor). */}
          {isComissaoApartada && (
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-fuchsia-50 text-fuchsia-600">
                    <Coins className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Comissão a Pagar
                  </h3>
                </div>
                {(comissaoParcelasManual !== null || Object.keys(comissaoTravadas).length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setComissaoParcelasManual(null); setComissaoTravadas({});
                      const padrao = currentCond?.comissaoApartadaParcelas ?? 6;
                      onShowToast(`Parcelas da comissão restauradas para o padrão da política (${padrao}x).`);
                    }}
                    className="px-2 py-1 bg-fuchsia-50 hover:bg-fuchsia-100 text-fuchsia-700 rounded-lg text-[10px] font-semibold transition-all flex items-center gap-1 cursor-pointer shrink-0"
                    title="Destravar todos os cadeados e voltar à divisão igual (quantidade padrão da política)"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Equalizar</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Comissão Total</span>
                  <strong className="text-slate-900 font-bold text-xs sm:text-sm block mt-1">
                    {formatCurrency(comissaoApartadaValor)}
                  </strong>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Qtd. Parcelas
                  </label>
                  <div className="flex items-center justify-center">
                    <MonthStepper
                      total={comissaoApartadaParcelasQtd}
                      onChange={setComissaoParcelasManual}
                      min={minComissaoParcelas}
                      max={maxComissaoParcelas}
                      unitLabel="parcela"
                      colorClass="bg-white border-fuchsia-200 text-fuchsia-700"
                    />
                  </div>
                  <p className="text-[9px] text-slate-400 font-medium mt-1">
                    Permitido de {minComissaoParcelas} a {maxComissaoParcelas} parcelas
                  </p>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-center">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Valor da Parcela</span>
                  <strong className="text-slate-900 font-bold text-xs sm:text-sm block mt-1">
                    {comissaoParcelasIguais ? formatCurrency(Math.max(...comissaoParcelasDetalhe.map(p => p.valor), 0)) : 'Personalizado'}
                  </strong>
                </div>
              </div>

              <ComissaoParcelasLista total={comissaoApartadaValor} qtd={comissaoApartadaParcelasQtd} travadas={comissaoTravadas} onChange={setComissaoTravadas} />

              <p className="text-[10px] text-slate-500 leading-relaxed px-1">
                Parcelamento simples, sem taxa bancária nem limites de risco — só divide a comissão pelo número de parcelas. Não afeta o Ato, o Pró-Soluto nem os indicadores de comprometimento de renda exibidos nesta ficha.
              </p>
            </div>
          )}

        </div>

      </div>
        </div>
      </div>

      {/* RODAPÉ: AVISO LEGAL FULL-WIDTH (ABAIXO DO GRID DE 2 COLUNAS) */}
      <AvisoInformacoesImportantes destino="tela" dataReferencia={currentDate} dataLimite={currentProd?.dataLimiteValidade} />

      {/* JANELA INTERMEDIÁRIA "ANTES DE EXPORTAR" */}
      {isAntesExportarOpen && (
        <AntesDeExportarModal
          dadosIniciais={dadosIniciaisDoPdf(simulationData, vinculoUsuario)}
          onCancelar={() => setIsAntesExportarOpen(false)}
          onContinuar={(dados) => { setDadosPdf(dados); setIsAntesExportarOpen(false); setIsPdfModalOpen(true); }}
        />
      )}

      {/* MODAL DE EXPORTAÇÃO PDF */}
      {currentProd && currentCond && permissoesPdf && (
        <PdfExportModal
          currentDate={currentDate}
          dataLimiteValidade={currentProd?.dataLimiteValidade}
          isOpen={isPdfModalOpen}
          onClose={fecharPdf}
          pdfSettings={permissoesPdf.pdf}
          product={currentProd}
          condition={currentCond}
          simulationData={simulationDataPdf}
          selectedTorre={selectedTorre}
          selectedUnidade={selectedUnidade}
          fase={fase}
          tipologia={tipologia}
          areaPriv={areaPriv}
          areaQuintal={areaQuintal}
          precoTabelaOriginal={precoTabelaLista}
          descontoConstrutora={descontoConstrutora}
          cartaNaManga={cartaNaMangaEfetiva}
          descontoAVista={valorDescontoAVista}
          evaluation={evaluation}
          deliveryText={deliveryText}
          income={income}
          subsidyEfetivo={displaySubsidy}
          fgtsEfetivo={displayFgts}
          descontoAto={displayDescontoAto}
          maxFinanc={displayMaxFinanc}
          totalNegocEfetivo={displayTotalNegoc}
          sinalTotal={displaySinalTotal}
          atoAposMensais={isParcelamentoMorar ? pm.atoEfetivo : atoAposMensais}
          comissaoApartadaValor={comissaoApartadaValor}
          comissaoApartadaParcelasQtd={comissaoApartadaParcelasQtd}
          comissaoApartadaParcelaValor={comissaoApartadaParcelaValor}
          comissaoApartadaParcelasDetalhe={comissaoParcelasIguais ? undefined : comissaoParcelasDetalhe}
          atoITBIValidado={atoITBIValidado}
          mostrarMensal1={mensal1Ativa}
          mostrarMensal2={mensal2Ativa}
          valParc2={mensal1Ativa ? valParc2 : 0}
          valParc3={mensal2Ativa ? valParc3 : 0}
          qtdMensais={qtdMensais}
          appliedRatePct={appliedRatePct}
          parcela={parcela}
          valorTotalITBI={valorTotalITBI}
          saldoITBI={saldoITBI}
          proSoluto={proSoluto}
          proSolutoTotalPainel={proSolutoTotalPainel}
          pctRiscoParcelaRenda={displayPctRiscoParcelaRenda}
          valorRiscoParcela={displayValorRiscoParcela}
          pctRiscoProSoluto={displayPctRiscoProSoluto}
          valorRiscoProSoluto={displayValorRiscoProSoluto}
          isParcelamentoMorar={isParcelamentoMorar}
          pmValorMensalObra={pm.valorMensalObra}
          pmNMensaisObra={pm.nMensaisObra}
          pmValorMensalObraTotal={pm.valorMensalObraTotal}
          pmMensalObraDataInicio={pmMensalObraDataInicio}
          pmSemestraisList={pmSemestraisList}
          pmChavesEnabled={pmChavesEnabled}
          pmValorChaves={pm.valorChaves}
          pmChavesVencimento={chavesVencimentoStr}
          pmQtdParcelasPosObra={pm.qtdParcelasPosObra}
          pmValorPosObraParcela={pm.valorPosObraParcela}
          pmValorPosObraTotal={pm.valorPosObraTotal}
          pmPosObraDataInicio={pmPosObraDataInicio}
          pmSubtotalAteChaves={pm.subtotalAteChaves}
          pmPctSubtotalAteChaves={pm.pctSubtotalAteChaves}
          pmComprometimentoData={pmComprometimentoData}
        />
      )}


      {/* DECISÃO: PARA ONDE VAI A DIFERENÇA (todos os outros campos travados ou no teto da política) */}
      {pmDestinoPendente && createPortal(
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) pmCancelarDestino(); }}
        >
          <div className="bg-white rounded-2xl border border-[#E5E8E6] shadow-xl w-full max-w-md p-5 space-y-4" role="dialog" aria-modal="true">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-700 leading-snug">
                {pmDestinoPendente.modo === 'jogar'
                  ? 'Os campos abertos atingiram o limite da Política de Crédito ou estão travados. Deseja elevar todas as parcelas destravadas ao máximo da Política de Crédito e jogar o saldo restante de'
                  : 'As parcelas destravadas não têm mais de onde tirar. De qual campo deseja descontar'}{' '}
                <strong className="text-slate-900">{formatCurrency(pmDestinoPendente.diferenca)}</strong>{pmDestinoPendente.modo === 'jogar' ? ' em qual campo?' : '?'}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {([
                ['ato', pmDestinoPendente.modo === 'descontar' ? 'Descontar do Ato (Imóvel)' : 'Elevar parcelas ao máximo da política e jogar saldo no Ato (Imóvel)'],
                ['mensal', pmDestinoPendente.modo === 'descontar' ? 'Descontar da Mensal de Obra' : 'Elevar parcelas ao máximo da política e jogar saldo na Mensal de Obra'],
                ['semestrais', pmDestinoPendente.modo === 'descontar' ? 'Descontar das Intermediárias Semestrais' : 'Elevar parcelas ao máximo da política e jogar saldo nas Intermediárias Semestrais'],
                ['chaves', pmDestinoPendente.modo === 'descontar' ? 'Descontar da Parcela Chaves' : 'Elevar parcelas ao máximo da política e jogar saldo na Parcela Chaves'],
                ['pos', pmDestinoPendente.modo === 'descontar' ? 'Descontar do Pós-Obra' : 'Elevar parcelas ao máximo da política e jogar saldo no Pós-Obra']
              ] as ['ato' | 'mensal' | 'semestrais' | 'chaves' | 'pos', string][])
                .filter(([k]) => destinosDisponiveis(pmContextoDe(pmDestinoPendente.base), pmDestinoPendente.origem, pmDestinoPendente.modo).includes(k))
                .map(([k, rotulo]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => pmConfirmarDestino(k)}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005a35] rounded-xl cursor-pointer text-left"
                  >
                    {rotulo}
                  </button>
                ))}
              <button
                type="button"
                onClick={pmCancelarDestino}
                className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <AvisoPropostaNaoSalva aviso={avisoNaoSalva} onTentarNovamente={handleSaveSimulation} />

      {ajusteTravaAto && (
        <AjusteAtoTravadoModal
          excedente={ajusteTravaAto.excedente}
          contexto={'Com a Qtd. Mensais em ' + qtdMensais + 'x'}
          onJogarParaAto={confirmarAjusteTravaAto}
          onCancelar={cancelarAjusteTravaAto}
        />
      )}

    </div>
  );
};

