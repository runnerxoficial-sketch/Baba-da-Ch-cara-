export type NivelAcesso = 'visitante' | 'associado' | 'direcao';

export type AmbienteApp = 'baba' | 'campeonatos' | 'recopa';

export type TabId = 'inicio' | 'atualizacoes' | 'campeonato' | 'recopa' | 'calendario' | 'pagamentos' | 'clube';

export type CampeonatoSubTab =
  | 'classificacao'
  | 'tabela'
  | 'elencos'
  | 'rankings'
  | 'votacao'
  | 'disciplina'
  | 'selecao'
  | 'selecaoCampeonato'
  | 'capitaes'
  | 'notasCapitaes'
  | 'inscricao2027'
  | 'historico';

export type ClubeSubTab =
  | 'associados'
  | 'campeoes'
  | 'historia'
  | 'memorial'
  | 'capas'
  | 'disciplina'
  | 'notasBaba';

export type SyncStatus = 'live' | 'syncing' | 'offline';

export interface GolRegistro {
  id: string;
  jogoId: string;
  associadoId: string;
  timeId: string;
  quantidade: number;
}

export interface EscalacaoTime {
  timeId: string;
  associadoIds: string[];
}

export type PeriodoEvento = '1T' | '2T' | 'prorrogacao' | 'penaltis';

export type TipoEventoJogo =
  | 'gol'
  | 'gol_contra'
  | 'penalti_marcado'
  | 'penalti_perdido'
  | 'amarelo'
  | 'vermelho'
  | 'substituicao';

export interface JogoEvento {
  id: string;
  jogoId: string;
  minuto: number;
  minutoNaoInformado?: boolean;
  segundo?: number;
  periodo: PeriodoEvento;
  tipo: TipoEventoJogo;
  timeId: string;
  associadoId: string;
  assistenciaId?: string;
  jogadorSaiId?: string;
  motivoSubstituicao?: 'tatica' | 'lesao';
  observacao?: string;
  criadoEm: string;
}

export interface PenaltiCobranca {
  id: string;
  timeId: string;
  associadoId?: string;
  ordem: number;
  convertido: boolean;
}

export type PeriodoSumula = 'nao_iniciado' | '1T' | 'intervalo' | '2T' | 'encerrado';

export type AcaoHistoricoSumula =
  | 'iniciou'
  | 'pausou'
  | 'parou'
  | 'retomou'
  | 'desfez_inicio'
  | 'intervalo'
  | 'segundo_tempo'
  | 'gravou'
  | 'finalizou'
  | 'reabriu'
  | 'cancelou_zerou'
  | 'adiou';

export interface SumulaHistoricoEntry {
  id: string;
  acao: AcaoHistoricoSumula;
  descricao: string;
  autorNome: string;
  autorId?: string;
  dataHora: string;
}

export interface SumulaJogo {
  jogoId: string;
  arbitro: string;
  local: string;
  dataHora: string;
  duracaoTempoMin: number;
  periodoAtual: PeriodoSumula;
  cronometroIniciadoEm: number | null;
  segundosAcumulados: number;
  parada?: boolean;
  ultimoInicioEm?: number | null;
  acrescimosPeriodo?: '1T' | '2T' | null;
  cronometroAtualizadoEm?: number | null;
  operadorNome?: string;
  operadorDispositivoId?: string;
  operadorAtivoEm?: number | null;
  motivoAdiamento?: string;
  novaDataAdiamento?: string;
  historico?: SumulaHistoricoEntry[];
  escalacaoMandanteIds: string[];
  escalacaoVisitanteIds: string[];
  titularesMandanteIds?: string[];
  titularesVisitanteIds?: string[];
  bancoMandanteIds?: string[];
  bancoVisitanteIds?: string[];
  observacoesArbitro: string;
  encerrada: boolean;
  votacaoCraqueEncerrada?: boolean;
  craqueEncerraEm?: string | null;
  craqueVencedorId?: string;
  penaltis?: PenaltiCobranca[];
}

export interface DisciplinaConfig {
  amarelosParaSuspensao: number;
  jogosSuspensaoVermelho: number;
  zeradoParaMataMata: boolean;
  zeradoEm?: string | null;
  suspensoesExtrasPorJogador: Record<string, number>;
}

export type RespostaPresenca = 'vou' | 'talvez' | 'nao_vou';

export interface PresencaRegistro {
  id: string;
  rodada: number;
  timeId: string;
  associadoId: string;
  resposta: RespostaPresenca;
  atualizadoEm: string;
}

export interface VotoCraque {
  id: string;
  jogoId: string;
  eleitorAssociadoId: string;
  candidatoAssociadoId: string;
  criadoEm: string;
}

export interface VotacaoPrazoConfig {
  encerraEm: string | null;
  encerrada: boolean;
}

export type ZonaCampo = 'GOL' | 'ZAG' | 'MEI' | 'ATA';

export interface LinhaEscalacaoItem {
  associadoId: string;
  zona: 'ZAG' | 'MEI' | 'ATA';
}

export type TipoEleitorVotacao = 'capitao' | 'presidente' | 'convidado';

export interface EleitorExtraRodada {
  id: string;
  rodada: number;
  tipo: 'convidado';
  ehAssociado?: boolean;
  associadoId?: string;
  nome: string;
  telefone?: string;
  token: string;
  criadoEm: string;
}

export interface CopaFacilImportMeta {
  link: string;
  ultimaImportacaoEm: string | null;
}

export interface VotoCapitaoRodada {
  id: string;
  rodada: number;
  capitaoAssociadoId: string;
  eleitorId?: string;
  eleitorNome?: string;
  eleitorTipo?: TipoEleitorVotacao;
  timeId: string;
  melhorJogadorId: string;
  goleiroId?: string;
  linhaIds?: string[];
  linhaEscalacao?: LinhaEscalacaoItem[];
  notas?: Record<string, number>;
  enviadoEm: string;
}

export interface NotaBabaDoc {
  id: string;
  ano: number;
  votanteId: string;
  notas: Record<string, number>;
  atualizadoEm: string;
}

export interface NotaResumoJogador {
  baba?: number;
  campeonato?: number;
}

export interface NotaResumoDoc {
  id: string;
  ano: number;
  medias: Record<string, NotaResumoJogador>;
  atualizadoEm: string;
}

export interface VotoAnulacaoRegistro {
  id: string;
  rodada: number;
  token: string;
  eleitorId: string;
  eleitorNome: string;
  eleitorTipo: TipoEleitorVotacao;
  anuladoPorNome: string;
  anuladoPorUid?: string;
  anuladoEm: string;
  motivo?: string;
}

export interface RevelacaoRodada {
  rodada: number;
  revelada: boolean;
  reveladaEm: string;
  melhorJogadorId: string;
  goleiroId: string;
  linhaIds: string[];
  linhaEscalacao?: LinhaEscalacaoItem[];
  melhorJogadorVotos?: number;
  votosPorJogador?: Record<string, number>;
  desempateMelhorPorYuri?: boolean;
  observacao?: string;
}

export interface RecopaEdicao {
  id: string;
  ano: number;
  titulo: string;
  campeao1Semestre: string;
  tema1Semestre: string;
  campeao2Semestre: string;
  tema2Semestre: string;
  placar1Semestre: number | null;
  placar2Semestre: number | null;
  penaltisInfo?: string;
  vencedorRecopa: string;
  edicaoCampeao1Id?: string;
  edicaoCampeao2Id?: string;
  edicaoVencedoraId?: string;
  elencoDetalhado?: CampeaoElencoItem[];
  dataJogo?: string;
  local?: string;
  observacoes?: string;
}

export interface ConfiguracoesAssociacao {
  id: number;
  nomeAssociacao: string;
  presidente: string;
  chavePix: string;
  tipoChavePix: string;
  anoCriacao: number | null;
  rotuloCriacao: string;
  historiaResumo: string;
  marcosHistoricos: string[];
  frequenciaCampeonatos: string;
  redeSocialNome: string;
  redeSocialUrl: string;
  whatsappGrupoLink: string;
  linkCopaFacil: string;
  avisoDirecao: string;
  prazoPresencaHoras?: number;
  tesoureiroIds?: string[];
}

export type DirecaoPermissao = 'geral' | 'sumula' | 'financeiro' | 'disciplina' | 'cadastros';

export interface Associado {
  id: string;
  nome: string;
  apelido: string;
  telefone: string;
  email: string;
  posicao: 'Goleiro' | 'Zagueiro' | 'Lateral' | 'Meio-campo' | 'Atacante' | 'Linha';
  perfil: NivelAcesso;
  ehAssociadoOficial: boolean;
  ehDirecao?: boolean;
  cargoDirecao?: string;
  permissoesDirecao?: DirecaoPermissao[];
  timeId?: string;
  numeroCamisa?: number;
  ehGoleiro?: boolean;
  jogaLinhaEGol?: boolean;
  ehCapitao?: boolean;
  status: 'ativo' | 'pendente' | 'inativo';
  statusClinico?: 'ativo' | 'afastado_machucado';
  substituidoPorLesao?: boolean;
  substituiuAssociadoId?: string;
  substituidoPorId?: string;
  motivoAfastamento?: string;
  aprovado?: boolean;
  senhaHash?: string;
  conviteToken?: string;
  conviteGeradoEm?: string;
  dataCadastro?: string;
  dataEntrada: string;
  observacoes?: string;
  fotoDataUrl?: string;
  apelidos?: string[];
  apelidosHistoricos?: string[];
}

export interface ElencoJogador {
  id: string;
  campeonatoId: string;
  timeId: string;
  associadoId: string;
  numeroCamisa: number;
  ehGoleiro: boolean;
  ehCapitao: boolean;
}

export interface CompetenciaMensal {
  id: string;
  mesAno: string;
  qtdSabados: number;
  campoLocal: string;
  valorMensal: number;
  observacoes: string;
  ativa: boolean;
}

export type StatusParticipacaoMensal =
  | 'participando'
  | 'pago'
  | 'pendente'
  | 'desistiu_mes'
  | 'cancelado';

export interface ParticipacaoMensal {
  id: string;
  competenciaId: string;
  associadoId: string;
  status: StatusParticipacaoMensal;
  motivoDesistencia?: string;
  dataAviso?: string | null;
  dataPagamento?: string | null;
  formaPagamento?: string;
}

export interface CalendarioEvento {
  id: string;
  dataIso: string;
  rotuloData: string;
  horario: string;
  titulo: string;
  tipo: 'rodada' | 'baba_normal' | 'final' | 'evento';
  campoLocal: string;
  descricao: string;
}

export interface CalendarioPresencaRegistro {
  id: string;
  dataIso: string;
  associadoId: string;
  resposta: RespostaPresenca;
  atualizadoEm: string;
}

export interface Pagamento {
  id: string;
  associadoId: string;
  campeonatoId?: string;
  competenciaId?: string;
  tipo: 'mensalidade' | 'inscricao_campeonato' | 'taxa_extra' | 'multa_disciplinar';
  referencia: string;
  valor: number;
  status: 'pago' | 'pendente' | 'atrasado' | 'isento';
  dataVencimento: string;
  dataPagamento: string | null;
  formaPagamento?: string;
  observacoes?: string;
}

export interface Campeonato {
  id: string;
  numeroEdicao: number | null;
  rotuloEdicao: string;
  tema: string;
  nomeCopa?: string;
  localPadrao: string;
  linkCopaFacil: string;
  semestre: 1 | 2;
  ano: number;
  dataInicio: string;
  descricaoInicio: string;
  regulamento: string;
  layoutTabelaUrl: string;
  layoutImagemDataUrl?: string;
  layoutObservacoes: string;
  status: 'planejado' | 'em_andamento' | 'finalizado';
  melhorJogadorAssociadoId?: string;
  melhorGoleiroAssociadoId?: string;
}

export interface TimeCampeonato {
  id: string;
  campeonatoId: string;
  slotNumero: number;
  nomeTime: string;
  sigla?: string;
  definido: boolean;
  corPrimaria: string;
  corSecundaria: string;
  capitaoAssociadoId?: string;
  escudoUrl?: string;
  escudoRef?: string;
}

export type ResultadoCurto = 'V' | 'E' | 'D';
export type StatusClassificacao = 'classificado' | 'na_briga' | 'eliminado';

export interface ClassificacaoLinha {
  time: TimeCampeonato;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
  saldoGols: number;
  cartoesVermelhos: number;
  cartoesAmarelos: number;
  ultimos5: ResultadoCurto[];
  statusVaga: StatusClassificacao;
  criterioDesempateUsado?: string;
}

export interface CalendarioAjusteRegistro {
  id: string;
  ajustadoEm: string;
  autor: string;
  motivo: string;
  antes: {
    dataIso?: string;
    rotuloData: string;
    rodada: number;
    rodadaGlobal?: number;
    fase: 'turno' | 'returno' | 'final';
    horario?: string;
  };
  depois: {
    dataIso?: string;
    rotuloData: string;
    rodada: number;
    rodadaGlobal?: number;
    fase: 'turno' | 'returno' | 'final';
    horario?: string;
  };
}

export interface Jogo {
  id: string;
  campeonatoId: string;
  numeroJogo?: number;
  ordem?: number;
  manualExtra?: boolean;
  fase: 'turno' | 'returno' | 'final';
  rodada: number;
  rodadaGlobal?: number;
  timeMandanteId: string;
  timeVisitanteId: string;
  placarMandante: number | null;
  placarVisitante: number | null;
  horario?: string;
  dataIso?: string;
  local?: string;
  rotuloData: string;
  rotuloConfronto?: string;
  status: 'agendado' | 'em_andamento' | 'finalizado' | 'adiado' | 'cancelado';
  motivoAdiamento?: string;
  novaDataAdiamento?: string;
  observacoes?: string;
  finalDefinidaManualmente?: boolean;
  historicoAjusteCalendario?: CalendarioAjusteRegistro[];
}

export interface CampeaoElencoItem {
  id: string;
  nome: string;
  associadoId?: string;
  ehGoleiro?: boolean;
  ehCapitao?: boolean;
  vagaPreencher?: boolean;
  confirmar?: boolean;
  observacao?: string;
}

export interface CampeaoHistorico {
  id: string;
  numeroEdicao: number | null;
  rotuloEdicao: string;
  semestre: 1 | 2 | null;
  ano: number | null;
  temaCampeonato: string;
  nomeCopa?: string;
  formato?: string;
  dataInicio?: string;
  nomeTimeCampeao: string;
  nomeVice: string;
  artilheiro: string;
  observacoes: string;
  timesParticipantes?: string[];
  jogadoresCampeoes?: string[];
  elencoDetalhado?: CampeaoElencoItem[];
  placarFinal?: string;
  confirmar?: boolean;
  confirmarMotivo?: string;
  classificacaoSnapshot?: Array<{
    posicao?: number;
    timeNome: string;
    pontos: number;
    jogos: number;
    vitorias: number;
    empates: number;
    derrotas: number;
    golsPro: number;
    golsContra: number;
  }>;
  jogosSnapshot?: Array<{
    rodada?: number;
    fase?: string;
    timeA: string;
    timeB: string;
    placarA: number | null;
    placarB: number | null;
    data?: string;
  }>;
  artilhariaSnapshot?: Array<{
    jogador: string;
    time?: string;
    gols: number;
  }>;
  linkCopaFacil?: string;
  importadoEm?: string;
}

export type FinanceiroTipoMovimento = 'entrada' | 'saida' | 'estorno';
export type FinanceiroFormaPagamento = 'Pix' | 'Dinheiro' | 'Outro';

export interface FinanceiroConfig {
  saldoInicial: number;
  saldoInicialData: string;
  categoriasSaida: string[];
  mostrarCaixaEGastos?: boolean;
  mostrarRecebimentos?: boolean;
  mostrarNomes?: boolean;
  atualizadoPor?: string;
  atualizadoEm?: string;
}

export interface FinanceiroMovimento {
  id: string;
  tipo: FinanceiroTipoMovimento;
  estornoTipoOriginal?: 'entrada' | 'saida';
  valor: number;
  data: string;
  categoria: string;
  descricao: string;
  formaPagamento: FinanceiroFormaPagamento;
  quemPagou?: string;
  campeonatoId?: string;
  campeonatoRotulo?: string;
  criadoPorId?: string;
  criadoPorNome: string;
  criadoEm: string;
  comprovanteDataUrl?: string;
  estornoDe?: string;
  motivoEstorno?: string;
}

export interface MemorialMarco {
  id: string;
  data: string;
  titulo: string;
  descricao?: string;
}

export interface MemorialData {
  titulo: string;
  apelido: string;
  dataNascimento: string;
  dataNascimentoConfirmar?: boolean;
  dataFalecimento: string;
  dataFalecimentoConfirmar?: boolean;
  fraseHomenagem: string;
  textoCopa: string;
  marcos: MemorialMarco[];
  fotoDataUrl?: string;
  atualizadoEm?: string;
}

export interface MemorialHomenagem {
  id: string;
  autorNome: string;
  autorAssociadoId?: string;
  mensagem: string;
  dataIso: string;
  status: 'pendente' | 'aprovado' | 'removido';
  criadoEm: string;
  moderadoPor?: string;
  moderadoEm?: string;
}

export interface FinanceiroMovimentoPublicoItem {
  id: string;
  data: string;
  categoria: string;
  descricao: string;
  valor: number;
  formaPagamento: FinanceiroFormaPagamento;
  quemPagou?: string;
}

export interface FinanceiroResumoPublico {
  mostrarCaixaEGastos?: boolean;
  mostrarRecebimentos?: boolean;
  mostrarNomes?: boolean;
  caixaAtual?: number;
  saldoInicial?: number;
  saldoInicialData?: string;
  totalSaidasGeral?: number;
  gastosPorCategoria?: Array<{ categoria: string; total: number }>;
  saidasPublicas?: FinanceiroMovimentoPublicoItem[];
  totalEntradasGeral?: number;
  totalEntradasAssociados: number;
  entradasAssociadosPorMes: Record<string, number>;
  entradasAssociadosPorCampeonato: Record<string, number>;
  entradasPublicas?: FinanceiroMovimentoPublicoItem[];
  totalAReceber: number;
  qtdAReceber: number;
  pagadoresNomes?: Array<{ nome: string; referencia: string; valor: number; data: string }>;
  devedoresNomes?: Array<{
    nome: string;
    referencia: string;
    valor: number;
    status: 'pendente' | 'atrasado';
    dataVencimento: string;
  }>;
}

export interface ClassificacaoImportadaItem {
  timeId: string;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
}

export interface EventoPontuacaoAvulso {
  id: string;
  nome: string;
  posicao?: string;
}

export interface EventoPontuacaoTime {
  id: string;
  nome: string;
  jogadorIds: string[];
  avulsos?: EventoPontuacaoAvulso[];
  posicoesPorJogador?: Record<string, string>;
}

export interface EventoPontuacaoGolItem {
  jogadorId: string;
  quantidade: number;
}

export interface EventoPontuacaoGolAvulsoItem {
  avulsoId: string;
  nome: string;
  quantidade: number;
}

export interface EventoPontuacao {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: 'baba' | 'quadrangular' | 'campeonato';
  titulo: string;
  times: EventoPontuacaoTime[];
  campeaoTimeId: string;
  viceTimeId?: string;
  pontosCustomCampeao?: number;
  gols?: EventoPontuacaoGolItem[];
  golsAvulsos?: EventoPontuacaoGolAvulsoItem[];
  observacoes?: string;
  campeaoHistoricoId?: string;
}

export interface CapasConfig {
  baba: number;
  quadrangularCampeao: number;
  campeonatoCampeao: number;
  campeonatoVice: number;
}

export interface PlanilhaAnualAtletaRegistro {
  id: string;
  ano: number;
  associadoId?: string;
  nomeExtraido: string;
  ehGoleiro: boolean;
  capas: number;
  gols: number;
  jogos: number;
  golsSofridos?: number;
  origemImagem?: boolean;
  atualizadoEm: string;
  observacao?: string;
}

export type TipoOcorrenciaDisciplinar =
  | 'cartao_vermelho'
  | 'falta_grave'
  | 'desrespeito_arbitro'
  | 'conduta_antidesportiva'
  | 'outro';

export type StatusProcessoDisciplinar =
  | 'aguardando_comissao'
  | 'em_analise'
  | 'decidido'
  | 'cumprido'
  | 'absolvido';

export type StatusMultaDisciplinar = 'pendente' | 'pago' | 'isento' | 'dispensada';

export type ResultadoDisciplinarComissao = 'absolvido' | 'responsavel' | 'advertencia';
export type DecisaoMultaComissao = 'aplicada' | 'nao_aplicada' | 'dispensada';
export type DecisaoSuspensaoComissao = 'aplicada' | 'nao_aplicada' | 'dispensada';

export interface HistoricoDecisaoDisciplinar {
  id: string;
  dataHora: string;
  autorNome: string;
  status: StatusProcessoDisciplinar;
  resultadoDisciplinar?: ResultadoDisciplinarComissao;
  decisaoMulta?: DecisaoMultaComissao;
  valorMulta?: number;
  statusMulta?: StatusMultaDisciplinar;
  suspensaoDecisao?: DecisaoSuspensaoComissao;
  suspensaoBabas: number;
  decisaoComissao: string;
  dispositivoRegulamentar?: string;
}

export interface ProcessoDisciplinarAnual {
  id: string;
  ano: number;
  dataIso: string;
  associadoId: string;
  origem: 'baba' | 'campeonato';
  jogoId?: string;
  eventoId?: string;
  tipoOcorrencia: TipoOcorrenciaDisciplinar;
  descricao: string;
  status: StatusProcessoDisciplinar;
  resultadoDisciplinar?: ResultadoDisciplinarComissao;
  suspensaoDecisao?: DecisaoSuspensaoComissao;
  suspensaoBabas: number;
  suspensaoStatus: 'pendente' | 'cumprida' | 'isenta';
  decisaoComissao?: string;
  decididoPor?: string;
  decididoEm?: string;
  decisaoMulta?: DecisaoMultaComissao;
  geraMulta: boolean;
  valorMulta?: number;
  statusMulta?: StatusMultaDisciplinar;
  pagamentoMultaId?: string;
  dataPagamentoMulta?: string;
  formaPagamentoMulta?: FinanceiroFormaPagamento;
  dispositivoRegulamentar?: string;
  fundamentacaoRegulamento?: string;
  ressalvaComissao?: string;
  comunicadoTexto?: string;
  comunicadoGeradoEm?: string;
  comunicadoGeradoPor?: string;
  historicoDecisoes?: HistoricoDecisaoDisciplinar[];
  criadoEm: string;
}

export interface EleicaoCapitaesConfig {
  edicaoKey: string;
  titulo: string;
  edicaoAlvo: string;
  aberta: boolean;
  encerraEm?: string | null;
  vagasCapitaes: number;
  resultadoPublicado: boolean;
  observacao?: string;
  atualizadoEm?: string;
}

export interface VotoEleicaoCapitao {
  id: string;
  edicaoKey: string;
  eleitorAssociadoId: string;
  eleitorNome: string;
  candidatoIds: string[];
  criadoEm: string;
  atualizadoEm: string;
}

export type PrevisaoMesCampeonato = 'junho_2027' | 'julho_2027' | 'ambos';
export type StatusInscricaoCampeonato = 'inscrito' | 'confirmado' | 'lista_espera' | 'desistiu';

export interface InscricaoCampeonatoConfig {
  edicaoKey: string;
  titulo: string;
  previsaoPeriodo: string;
  aberta: boolean;
  liberadaPelaDiretoria?: boolean;
  taxaPrevista?: string;
  observacoes?: string;
  atualizadoEm?: string;
}

export interface InscricaoCampeonatoRegistro {
  id: string;
  edicaoKey: string;
  associadoId: string;
  associadoNome: string;
  posicaoPrincipal: 'Goleiro' | 'Zagueiro' | 'Lateral' | 'Meio-campo' | 'Atacante' | 'Linha';
  previsaoMes: PrevisaoMesCampeonato;
  status: StatusInscricaoCampeonato;
  observacao?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface CapasZeroBackup {
  id: string;
  ano: number;
  criadoEm: string;
  autorNome: string;
  eventosBackup: EventoPontuacao[];
  planilhaBackup: PlanilhaAnualAtletaRegistro[];
  qtdEventos: number;
  qtdPlanilhaComCapas: number;
  qtdAtletasAfetados: number;
  restauradoEm?: string;
}

export interface CapasZeroLogEntry {
  id: string;
  ano: number;
  acao: 'zerar' | 'restaurar';
  autorNome: string;
  dataHora: string;
  qtdEventos: number;
  qtdPlanilha: number;
  qtdAtletas: number;
}

export interface ClubStoreState {
  configuracoes: ConfiguracoesAssociacao;
  campeonatoAtual: Campeonato;
  times: TimeCampeonato[];
  elencoJogadores: ElencoJogador[];
  jogos: Jogo[];
  associados: Associado[];
  pagamentos: Pagamento[];
  competencias: CompetenciaMensal[];
  participacoesMensais: ParticipacaoMensal[];
  calendario: CalendarioEvento[];
  campeoesHistoricos: CampeaoHistorico[];
  campeoesSchemaVersion?: number;
  gols: GolRegistro[];
  escalacoes: EscalacaoTime[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  presencas: PresencaRegistro[];
  calendarioPresencas?: CalendarioPresencaRegistro[];
  votosCraque: VotoCraque[];
  votosCapitaes?: VotoCapitaoRodada[];
  revelacoesRodada?: RevelacaoRodada[];
  votacaoRodadasLiberadas?: number[];
  eleitoresExtras?: EleitorExtraRodada[];
  eleitoresTokens?: Record<string, string>;
  anulacoesVoto?: VotoAnulacaoRegistro[];
  selecaoPrazos?: Record<number, VotacaoPrazoConfig>;
  presencaPrazos?: Record<string, VotacaoPrazoConfig>;
  mostrarVotosIndividuaisPorRodada?: Record<number, boolean>;
  copaFacilMeta?: CopaFacilImportMeta;
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  recopas: RecopaEdicao[];
  disciplinaConfig: DisciplinaConfig;
  financeiroConfig: FinanceiroConfig;
  financeiroMovimentos: FinanceiroMovimento[];
  financeiroResumoPublico?: FinanceiroResumoPublico;
  memorial: MemorialData;
  memorialHomenagens: MemorialHomenagem[];
  eventosPontuacao?: EventoPontuacao[];
  capasConfig?: CapasConfig;
  capasPlanilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  capasZeroBackups?: CapasZeroBackup[];
  capasZeroLog?: CapasZeroLogEntry[];
  capasZeroVersions?: Record<string, number>;
  capasZeroDeletedEventoIds?: string[];
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
  disciplinaRegulamentoAnual?: string;
  disciplinaRegulamentoCampeonato?: string;
  disciplinaScopeVersion?: number;
  eleicaoCapitaesConfig?: EleicaoCapitaesConfig;
  votosEleicaoCapitaes?: VotoEleicaoCapitao[];
  inscricoes2027Config?: InscricaoCampeonatoConfig;
  inscricoes2027?: InscricaoCampeonatoRegistro[];
  ausenciasDia?: Record<string, string[]>;
  escudosEquipes?: Record<string, string>;
  rodada1SeedVersion?: number;
  rodada2SyncVersion?: number;
  rodada3FinalSyncVersion?: number;
  reconciliacao12Versao?: number;
  reconciliacao12Backup?: {
    versao: number;
    criadoEm: string;
    jogosArquivados: Jogo[];
    eventosArquivados: JogoEvento[];
    golsLegacyArquivados: GolRegistro[];
    classificacaoImportadaArquivada?: ClassificacaoImportadaItem[] | null;
  };
  sumulaEventos1a14SyncVersion?: number;
  sumulaEventosRemovidosIds?: string[];
  jacareLesaoMigrated?: boolean;
}

export interface GuestVoteInviteContext {
  token: string;
  nome: string;
  rodada: number;
}

export interface CredencialAcessoRegistro {
  associadoId: string;
  senhaHash: string;
  usaPadrao: boolean;
  atualizadoEm: string;
  atualizadoPorId?: string;
  atualizadoPorNome?: string;
}

