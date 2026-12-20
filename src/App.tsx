import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Cloud,
  Download,
  Flame,
  Home,
  Loader2,
  LogIn,
  Moon,
  MoreHorizontal,
  Scale,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trophy,
  Unlock,
  UserRound,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AssociadosTab } from './components/AssociadosTab';
import { AssociadoPerfilModal } from './components/AssociadoPerfilModal';
import { AtualizacaoDestino, AtualizacoesTab } from './components/AtualizacoesTab';
import { AuthDirecaoModal } from './components/AuthDirecaoModal';
import { AccessSession, AuthGate } from './components/AuthGate';
import { BabaRapidoModal } from './components/BabaRapidoModal';
import { CalendarioTab } from './components/CalendarioTab';
import { CampeonatoAtual } from './components/CampeonatoAtual';
import { CampeoesHistoria } from './components/CampeoesHistoria';
import { CapasDoAnoTab } from './components/CapasDoAnoTab';
import { DiagnosticoFirebaseModal } from './components/DiagnosticoFirebaseModal';
import { DisciplinaAnualTab } from './components/DisciplinaAnualTab';
import { EscudoManagerModal, EscudoSavePayload } from './components/EscudoManagerModal';
import { FinanceiroTab } from './components/FinanceiroTab';
import { HubInicio } from './components/HubInicio';
import { ImportarCopaFacilModal } from './components/ImportarCopaFacilModal';
import { MaisMenuModal } from './components/MaisMenuModal';
import { MemorialSection } from './components/MemorialSection';
import { NotasBabaTab } from './components/NotasBabaTab';
import { RecopaAmbienteTab } from './components/RecopaAmbienteTab';
import { SqlSchemaModal } from './components/SqlSchemaModal';
import { getSumulaDeviceId, SumulaModal } from './components/SumulaModal';
import { EscudosProvider } from './components/TeamEscudo';
import {
  VotacaoCapitaesTab,
  VotosSelecaoSyncStatus,
} from './components/VotacaoCapitaesTab';
import { getStatusPrazoVotacao } from './components/VotacaoPrazoControls';
import {
  applyJacareLesaoMigrationIfNeeded,
  applyRodada1SeedIfMissing,
  applyRodada2UpdatesIfNeeded,
  gerarTabelaTurnoReturno,
  INITIAL_CAPAS_CONFIG,
  INITIAL_DISCIPLINA_REGULAMENTO_ANUAL,
  INITIAL_ELEICAO_CAPITAES_CONFIG,
  INITIAL_INSCRICOES_2027_CONFIG,
  INITIAL_REGULAMENTO_CAMPEONATOS_EXCLUSIVO,
  INITIAL_STATE,
  RODADA_1_SEED_VERSION,
  RODADA_2_SYNC_VERSION,
  RODADA_3_FINAL_SYNC_VERSION,
  SUMULA_GOLS_CARTOES_SYNC_VERSION,
  reconciliarEventosOficiaisJogos1a14,
} from './data/initialData';
import {
  auth,
  testFirestoreConnection,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  annulVotoSelecaoByDirector,
  buildDirectVoteDocId,
  deleteInscricao2027FromFirestore,
  deleteVotoEleicaoCapitaoFromFirestore,
  fetchPublicServerMetadata,
  flushOfflineQueue,
  forceFetchPublicStateFromServer,
  forceFetchVotosSelecaoFromServer,
  formatDurationSecondsPt,
  getAllVotacaoRounds,
  getOfflineQueueCount,
  mergeAssociadosContacts,
  moveVotosRodadaByDirector,
  MoveVotoResult,
  PublicPublishResult,
  PublicSyncFeedback,
  pushCredencialAcessoToFirestore,
  pushFinanceiroConfigToFirestore,
  pushFinanceiroMovimentoToFirestore,
  pushBabaRapidoSyncToFirestore,
  pushMemorialHomenagemToFirestore,
  pushMemorialToFirestore,
  pushParticipacaoToFirestore,
  pushPrivateFinanceToFirestore,
  pushPublicStateConfirmedToFirestore,
  pushPublicStateToFirestore,
  pushVotoCraqueToFirestore,
  resetCredencialAcessoToDefaultInFirestore,
  resetFinanceiroInFirestore,
  saveEscudosBatchToFirestore,
  saveOrSyncNotaResumoParaAno,
  submitVotoEleicaoCapitaoToFirestore,
  submitVotoSelecaoToFirestore,
  SubmitVoteFirestoreResult,
  subscribeNotaResumoPorAnoRealtime,
  subscribeRealtimeClubData,
  upsertInscricao2027ToFirestore,
  verificarSessaoDiretoriaNoServidor,
  migrateLegacyInlineEscudosToCollection,
  migrateLegacyVotesToUnifiedCollection,
} from './services/firestoreSync';
import {
  ADMIN_CELULAR,
  DEFAULT_PASSWORD_HASH,
  getCapitaesObrigatoriosDosTimes,
  hashSenhaCelular,
  isAssociadoAprovado,
  isDiretoriaId,
  isDiretoriaPerfilAtivo,
  isYuriDirecao,
  isYuriPrincipal,
  normalizarCelular,
  SENHA_PADRAO_UNICA,
} from './utils/phoneAuth';
import {
  APP_BUILD_VERSION_LABEL,
  atualizarConfrontoFinalSeGruposEncerrados,
  downloadStoreBackupJson,
  executarReparoCompletoState,
  formatTimeHHMM,
  FullRepairExecutionResult,
  normalizeRosterName,
  reconciliarRodada3EFinal,
} from './utils/rosterRepair';
import { buildNotasResumoMediasMap } from './utils/notasJogadores';
import {
  normalizarCalendario12Edicao,
  precisaNormalizacao12Edicao,
} from './utils/normalizacao12Edicao';
import {
  atribuirApelidoSemDuplicar,
  restaurarPontuacaoCapasDoAno,
  zerarPontuacaoCapasDoAno,
} from './utils/capasArtilharia';
import { copiarTextoSeguro } from './utils/whatsappShare';
import {
  isEscudoRefString,
  sanitizeStoredEscudoUrl,
} from './utils/teamEscudos';
import {
  AmbienteApp,
  Associado,
  CalendarioEvento,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CampeonatoSubTab,
  CapasConfig,
  CapasZeroBackup,
  ClassificacaoImportadaItem,
  ClubStoreState,
  ClubeSubTab,
  CompetenciaMensal,
  ConfiguracoesAssociacao,
  CredencialAcessoRegistro,
  DisciplinaConfig,
  EleicaoCapitaesConfig,
  EventoPontuacao,
  FinanceiroConfig,
  FinanceiroFormaPagamento,
  FinanceiroMovimento,
  GuestVoteInviteContext,
  InscricaoCampeonatoConfig,
  InscricaoCampeonatoRegistro,
  Jogo,
  JogoEvento,
  MemorialData,
  MemorialHomenagem,
  NivelAcesso,
  NotaResumoDoc,
  Pagamento,
  ParticipacaoMensal,
  PlanilhaAnualAtletaRegistro,
  ProcessoDisciplinarAnual,
  RecopaEdicao,
  RespostaPresenca,
  RevelacaoRodada,
  SumulaJogo,
  SyncStatus,
  TabId,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoCapitaoRodada,
  VotoCraque,
  VotoEleicaoCapitao,
} from './types/club';
import {
  getTodayIsoLocal,
  isFutureDateIso,
  isMultaDisciplinarAtiva,
} from './utils/financeiroHelpers';
import {
  buildInitialLineupForSumula,
  calcularClassificacaoComImportada,
  calcularDisciplina,
  ordenarJogos,
  calcularEstatisticasJogadores,
  calcularResultadoSelecaoLivre,
  computeMelhoresDaRodadaPorJogador,
  getJogadoresQueAtuaramNaRodada,
  getRodadasCampeonato,
  getRosterPlayersForTeam,
  limparJogosDuplicadosState,
  resolveCanonicalJogoId,
  RODADA_SELECAO_CAMPEONATO,
} from './utils/tournamentEngine';

const STORAGE_KEY_V2 = 'baba_chacara_store_v2';
const STORAGE_KEY_V1 = 'baba_chacara_store_v1';
const THEME_STORAGE_KEY = 'baba_chacara_theme';
const SESSION_STORAGE_KEY = 'baba_chacara_access_session_v2';
const BROADCAST_CHANNEL_NAME = 'baba_chacara_sync_v1';
const PRESIDENT_SEEN_VOTES_KEY = 'baba_president_seen_votes_v1';
const PRESIDENT_NOTIFS_KEY = 'baba_president_vote_notifs_v1';
const PENDING_PUBLIC_PUBLISH_KEY = 'baba_pending_public_publish_v1';
const DEDUP_BACKUP_KEY = 'baba_chacara_dedup_backup_v1';

interface VoteNotificationItem {
  id: string;
  rodada: number;
  message: string;
  timestampIso: string;
  read: boolean;
}

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'inicio', label: 'Início' },
  { id: 'campeonato', label: 'Campeonatos' },
  { id: 'recopa', label: 'RECOPA' },
  { id: 'calendario', label: 'Calendário' },
  { id: 'pagamentos', label: 'Financeiro' },
  { id: 'clube', label: 'Clube' },
  { id: 'atualizacoes', label: 'Atualizações' },
];

function hydrateStore(
  parsed: Partial<ClubStoreState> | null,
  preserveVotes = false
): ClubStoreState {
  if (!parsed || typeof parsed !== 'object') return INITIAL_STATE;

  // Garante os integrantes oficiais e dinâmicos da Diretoria / Súmula e preserva elencos/cadastros existentes
  let baseAssociados: Associado[] =
    Array.isArray(parsed.associados) && parsed.associados.length > 0
      ? parsed.associados.map((a) => {
          const isDir = isDiretoriaId(a.id) || isDiretoriaPerfilAtivo(a);
          const seedMatch = INITIAL_STATE.associados.find(
            (seed) =>
              seed.id === a.id ||
              normalizeRosterName(seed.nome) === normalizeRosterName(a.nome)
          );
          const isOficial =
            typeof a.ehAssociadoOficial === 'boolean'
              ? a.ehAssociadoOficial
              : seedMatch?.ehAssociadoOficial ?? true;
          const mergedAliases = Array.from(
            new Set(
              [...(a.apelidos || []), ...(a.apelidosHistoricos || [])]
                .map((x) => String(x || '').trim())
                .filter(Boolean)
            )
          );
          return {
            ...a,
            nome: a.id === 'assoc-of-23' ? 'Lismar' : a.nome,
            apelido: a.id === 'assoc-of-23' && a.apelido === 'Linsmar' ? 'Lismar' : a.apelido,
            ...(mergedAliases.length > 0 || Array.isArray(a.apelidos) || Array.isArray(a.apelidosHistoricos)
              ? {
                  apelidos: mergedAliases,
                  apelidosHistoricos: mergedAliases,
                }
              : {}),
            telefone:
              a.id === 'assoc-of-01'
                ? normalizarCelular(a.telefone) || ADMIN_CELULAR
                : a.telefone || '',
            perfil: (isDir ? 'direcao' : isOficial ? 'associado' : 'visitante') as Associado['perfil'],
            cargoDirecao: isDir
              ? seedMatch?.cargoDirecao || a.cargoDirecao || 'Diretoria / Súmula'
              : a.cargoDirecao === 'Goleiro / Direção'
              ? 'Goleiro'
              : !isOficial && a.cargoDirecao === 'Convidado Campeonato'
              ? 'Visitante Campeonato'
              : a.cargoDirecao,
            status: isDir ? 'ativo' : a.status,
            statusClinico:
              a.id === 'assoc-of-29'
                ? 'afastado_machucado'
                : a.statusClinico || seedMatch?.statusClinico || 'ativo',
            aprovado: isDir
              ? true
              : typeof a.aprovado === 'boolean'
              ? a.aprovado
              : a.status === 'ativo',
            ehAssociadoOficial: isOficial,
            observacoes:
              a.id === 'assoc-of-23' || a.id === 'assoc-of-29'
                ? seedMatch?.observacoes || a.observacoes
                : a.observacoes,
          };
        })
      : INITIAL_STATE.associados;

  // Anexa eventuais associados do seed inicial que estejam faltando, sem sobrescrever vínculos existentes
  if (Array.isArray(parsed.associados) && parsed.associados.length > 0) {
    const existingIds = new Set(baseAssociados.map((a) => a.id));
    const existingNormNames = new Set(
      baseAssociados
        .flatMap((a) => [normalizeRosterName(a.nome), normalizeRosterName(a.apelido)])
        .filter(Boolean)
    );
    const missingFromSeed = INITIAL_STATE.associados.filter(
      (seed) =>
        !existingIds.has(seed.id) &&
        !existingNormNames.has(normalizeRosterName(seed.nome)) &&
        !existingNormNames.has(normalizeRosterName(seed.apelido))
    );
    if (missingFromSeed.length > 0) {
      baseAssociados = [...baseAssociados, ...missingFromSeed];
    }
  }

  const hydratedTimes: TimeCampeonato[] =
    Array.isArray(parsed.times) && parsed.times.length > 0
      ? parsed.times
          .filter((t) => t.slotNumero >= 1 && t.slotNumero <= 5)
          .slice(0, 5)
          .map((t) => {
            const seedTeam = INITIAL_STATE.times.find((seed) => seed.id === t.id);
            const cleanEscudoRef = isEscudoRefString(t.escudoRef)
              ? t.escudoRef!.trim()
              : isEscudoRefString(seedTeam?.escudoRef)
              ? seedTeam?.escudoRef
              : undefined;
            const cleanEscudoUrl = sanitizeStoredEscudoUrl(t.escudoUrl || seedTeam?.escudoUrl);
            return {
              ...t,
              sigla: t.sigla || seedTeam?.sigla,
              ...(cleanEscudoRef ? { escudoRef: cleanEscudoRef } : {}),
              escudoUrl: cleanEscudoUrl,
              capitaoAssociadoId: t.capitaoAssociadoId || seedTeam?.capitaoAssociadoId,
            };
          })
      : INITIAL_STATE.times;

  const captainIds = new Set(
    hydratedTimes.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
  );
  if (captainIds.size > 0) {
    baseAssociados = baseAssociados.map((a) => ({
      ...a,
      ehCapitao: captainIds.has(a.id),
    }));
  }

  const needsCampeoesMigration = (parsed.campeoesSchemaVersion ?? 0) < 2;
  const needsCampeoesMigrationV3 = (parsed.campeoesSchemaVersion ?? 0) < 3;
  const seedEditions1to5Ids = new Set(['hist-1', 'hist-2', 'hist-3', 'hist-4', 'hist-5']);
  let hydratedCampeoes: CampeaoHistorico[];
  if (!Array.isArray(parsed.campeoesHistoricos) || parsed.campeoesHistoricos.length === 0) {
    hydratedCampeoes = INITIAL_STATE.campeoesHistoricos;
  } else if (needsCampeoesMigration || needsCampeoesMigrationV3) {
    const existingMap = new Map(parsed.campeoesHistoricos.map((c) => [c.id, c]));
    hydratedCampeoes = INITIAL_STATE.campeoesHistoricos.map((seed) => {
      const old = existingMap.get(seed.id);
      if (!old) return seed;
      const oldIsLegacyPlaceholder =
        old.temaCampeonato?.includes('[Preencher') ||
        old.nomeTimeCampeao?.includes('[Preencher') ||
        (seed.id === 'hist-11' && old.temaCampeonato === 'Copa do Mundo 2026');
      if (needsCampeoesMigration && oldIsLegacyPlaceholder) {
        return seed;
      }
      if (needsCampeoesMigrationV3 && seedEditions1to5Ids.has(seed.id)) {
        const hasPlayers =
          (Array.isArray(old.jogadoresCampeoes) && old.jogadoresCampeoes.length > 0) ||
          (Array.isArray(old.elencoDetalhado) && old.elencoDetalhado.length > 0);
        if (!hasPlayers) {
          return seed;
        }
      }
      return needsCampeoesMigration ? { ...seed, ...old } : old;
    });
    for (const old of parsed.campeoesHistoricos) {
      if (!hydratedCampeoes.some((c) => c.id === old.id)) {
        hydratedCampeoes.push(old);
      }
    }
  } else {
    hydratedCampeoes = parsed.campeoesHistoricos;
  }

  let hydratedRecopas: RecopaEdicao[] =
    Array.isArray(parsed.recopas) && parsed.recopas.length > 0
      ? parsed.recopas
      : INITIAL_STATE.recopas;
  if (needsCampeoesMigration) {
    hydratedRecopas = hydratedRecopas.map((r) => {
      if (r.id === 'recopa-2026' && r.tema1Semestre?.includes('Copa do Mundo')) {
        return INITIAL_STATE.recopas[0];
      }
      return r;
    });
  }

  const hydratedResult: ClubStoreState = {
    ...INITIAL_STATE,
    ...parsed,
    configuracoes: {
      ...INITIAL_STATE.configuracoes,
      ...(parsed.configuracoes ?? {}),
      rotuloCriacao:
        parsed.configuracoes?.rotuloCriacao &&
        !/a definir|preencher|confirmar n[uú]mero/i.test(parsed.configuracoes.rotuloCriacao)
          ? parsed.configuracoes.rotuloCriacao
          : INITIAL_STATE.configuracoes.rotuloCriacao,
      tesoureiroIds:
        Array.isArray(parsed.configuracoes?.tesoureiroIds) &&
        parsed.configuracoes.tesoureiroIds.length > 0
          ? parsed.configuracoes.tesoureiroIds
          : INITIAL_STATE.configuracoes.tesoureiroIds,
    },
    campeonatoAtual: {
      ...INITIAL_STATE.campeonatoAtual,
      ...(parsed.campeonatoAtual ?? {}),
    },
    times: hydratedTimes,
    escudosEquipes: (() => {
      const out: Record<string, string> = {};
      if (parsed.escudosEquipes && typeof parsed.escudosEquipes === 'object') {
        for (const [k, v] of Object.entries(parsed.escudosEquipes)) {
          if (isEscudoRefString(v)) {
            out[k] = v.trim();
            continue;
          }
          const clean = sanitizeStoredEscudoUrl(v);
          if (clean) out[k] = clean;
        }
      }
      return out;
    })(),
    elencoJogadores: Array.isArray(parsed.elencoJogadores)
      ? parsed.elencoJogadores
      : INITIAL_STATE.elencoJogadores,
    jogos:
      Array.isArray(parsed.jogos) && parsed.jogos.length > 0
        ? parsed.jogos
        : INITIAL_STATE.jogos,
    associados: baseAssociados,
    pagamentos: Array.isArray(parsed.pagamentos)
      ? parsed.pagamentos
      : INITIAL_STATE.pagamentos,
    competencias:
      Array.isArray(parsed.competencias) && parsed.competencias.length > 0
        ? parsed.competencias
        : INITIAL_STATE.competencias,
    participacoesMensais: Array.isArray(parsed.participacoesMensais)
      ? parsed.participacoesMensais
      : INITIAL_STATE.participacoesMensais,
    calendario:
      Array.isArray(parsed.calendario) && parsed.calendario.length > 0
        ? parsed.calendario
        : INITIAL_STATE.calendario,
    campeoesHistoricos: hydratedCampeoes,
    campeoesSchemaVersion: 3,
    gols: Array.isArray(parsed.gols) ? parsed.gols : [],
    escalacoes: Array.isArray(parsed.escalacoes) ? parsed.escalacoes : [],
    eventos: Array.isArray(parsed.eventos) ? parsed.eventos : [],
    sumulas: Array.isArray(parsed.sumulas)
      ? parsed.sumulas.map((s) =>
          !s.encerrada && s.duracaoTempoMin === 20
            ? { ...s, duracaoTempoMin: 10 }
            : s
        )
      : [],
    presencas: Array.isArray(parsed.presencas) ? parsed.presencas : [],
    calendarioPresencas: Array.isArray(parsed.calendarioPresencas)
      ? parsed.calendarioPresencas
      : [],
    votosCraque:
      preserveVotes && Array.isArray(parsed.votosCraque) ? parsed.votosCraque : [],
    votosCapitaes:
      preserveVotes && Array.isArray(parsed.votosCapitaes) ? parsed.votosCapitaes : [],
    revelacoesRodada: Array.isArray(parsed.revelacoesRodada) ? parsed.revelacoesRodada : [],
    votacaoRodadasLiberadas: Array.isArray(parsed.votacaoRodadasLiberadas)
      ? parsed.votacaoRodadasLiberadas
      : [],
    anulacoesVoto: Array.isArray(parsed.anulacoesVoto) ? parsed.anulacoesVoto : [],
    selecaoPrazos:
      parsed.selecaoPrazos && typeof parsed.selecaoPrazos === 'object'
        ? parsed.selecaoPrazos
        : INITIAL_STATE.selecaoPrazos,
    presencaPrazos:
      parsed.presencaPrazos && typeof parsed.presencaPrazos === 'object'
        ? parsed.presencaPrazos
        : {},
    mostrarVotosIndividuaisPorRodada:
      parsed.mostrarVotosIndividuaisPorRodada &&
      typeof parsed.mostrarVotosIndividuaisPorRodada === 'object'
        ? parsed.mostrarVotosIndividuaisPorRodada
        : {},
    copaFacilMeta:
      parsed.copaFacilMeta && typeof parsed.copaFacilMeta === 'object'
        ? parsed.copaFacilMeta
        : INITIAL_STATE.copaFacilMeta,
    classificacaoImportada: Array.isArray(parsed.classificacaoImportada)
      ? parsed.classificacaoImportada
      : null,
    recopas: hydratedRecopas,
    disciplinaConfig: {
      ...INITIAL_STATE.disciplinaConfig,
      ...(parsed.disciplinaConfig ?? {}),
    },
    financeiroConfig:
      parsed.financeiroConfig && typeof parsed.financeiroConfig === 'object'
        ? {
            ...INITIAL_STATE.financeiroConfig,
            ...parsed.financeiroConfig,
            categoriasSaida:
              Array.isArray(parsed.financeiroConfig.categoriasSaida) &&
              parsed.financeiroConfig.categoriasSaida.length > 0
                ? parsed.financeiroConfig.categoriasSaida
                : INITIAL_STATE.financeiroConfig.categoriasSaida,
          }
        : INITIAL_STATE.financeiroConfig,
    financeiroMovimentos: Array.isArray(parsed.financeiroMovimentos)
      ? parsed.financeiroMovimentos
      : [],
    financeiroResumoPublico:
      parsed.financeiroResumoPublico && typeof parsed.financeiroResumoPublico === 'object'
        ? parsed.financeiroResumoPublico
        : undefined,
    memorial:
      parsed.memorial && typeof parsed.memorial === 'object'
        ? {
            ...INITIAL_STATE.memorial,
            ...parsed.memorial,
            marcos:
              Array.isArray(parsed.memorial.marcos) && parsed.memorial.marcos.length > 0
                ? parsed.memorial.marcos
                : INITIAL_STATE.memorial.marcos,
          }
        : INITIAL_STATE.memorial,
    memorialHomenagens: Array.isArray(parsed.memorialHomenagens)
      ? parsed.memorialHomenagens
      : [],
    eventosPontuacao: Array.isArray(parsed.eventosPontuacao)
      ? parsed.eventosPontuacao.map((e) => ({
          ...e,
          times: Array.isArray(e.times) ? e.times : [],
          gols: Array.isArray(e.gols) ? e.gols : [],
          golsAvulsos: Array.isArray(e.golsAvulsos) ? e.golsAvulsos : [],
        }))
      : [],
    capasConfig:
      parsed.capasConfig && typeof parsed.capasConfig === 'object'
        ? { ...INITIAL_CAPAS_CONFIG, ...parsed.capasConfig }
        : INITIAL_CAPAS_CONFIG,
    capasPlanilhaRegistros: Array.isArray(parsed.capasPlanilhaRegistros)
      ? parsed.capasPlanilhaRegistros
      : [],
    disciplinaProcessos: (() => {
      const rawList = Array.isArray(parsed.disciplinaProcessos) ? parsed.disciplinaProcessos : [];
      const currentScopeVersion =
        typeof parsed.disciplinaScopeVersion === 'number' ? parsed.disciplinaScopeVersion : 0;
      return rawList.filter((p) => {
        if (p.id === 'proc-ev-r1-j07-alex') return false;
        if (
          currentScopeVersion < 2 &&
          p.origem === 'campeonato' &&
          p.status === 'aguardando_comissao' &&
          Boolean(p.eventoId)
        ) {
          return false;
        }
        return true;
      });
    })(),
    disciplinaRegulamentoAnual:
      typeof parsed.disciplinaRegulamentoAnual === 'string' &&
      parsed.disciplinaRegulamentoAnual.trim()
        ? parsed.disciplinaRegulamentoAnual
        : INITIAL_DISCIPLINA_REGULAMENTO_ANUAL,
    disciplinaRegulamentoCampeonato:
      typeof parsed.disciplinaRegulamentoCampeonato === 'string' &&
      parsed.disciplinaRegulamentoCampeonato.trim()
        ? parsed.disciplinaRegulamentoCampeonato
        : INITIAL_REGULAMENTO_CAMPEONATOS_EXCLUSIVO,
    disciplinaScopeVersion: Math.max(
      2,
      typeof parsed.disciplinaScopeVersion === 'number' ? parsed.disciplinaScopeVersion : 0
    ),
    eleicaoCapitaesConfig:
      parsed.eleicaoCapitaesConfig && typeof parsed.eleicaoCapitaesConfig === 'object'
        ? { ...INITIAL_ELEICAO_CAPITAES_CONFIG, ...parsed.eleicaoCapitaesConfig }
        : INITIAL_ELEICAO_CAPITAES_CONFIG,
    votosEleicaoCapitaes: Array.isArray(parsed.votosEleicaoCapitaes)
      ? parsed.votosEleicaoCapitaes
      : [],
    inscricoes2027Config:
      parsed.inscricoes2027Config && typeof parsed.inscricoes2027Config === 'object'
        ? { ...INITIAL_INSCRICOES_2027_CONFIG, ...parsed.inscricoes2027Config }
        : INITIAL_INSCRICOES_2027_CONFIG,
    inscricoes2027: Array.isArray(parsed.inscricoes2027) ? parsed.inscricoes2027 : [],
    ausenciasDia:
      parsed.ausenciasDia && typeof parsed.ausenciasDia === 'object'
        ? parsed.ausenciasDia
        : {},
    rodada1SeedVersion:
      typeof parsed.rodada1SeedVersion === 'number' ? parsed.rodada1SeedVersion : 0,
    rodada2SyncVersion:
      typeof parsed.rodada2SyncVersion === 'number' ? parsed.rodada2SyncVersion : 0,
    rodada3FinalSyncVersion:
      typeof parsed.rodada3FinalSyncVersion === 'number' ? parsed.rodada3FinalSyncVersion : 0,
    reconciliacao12Versao:
      typeof parsed.reconciliacao12Versao === 'number' ? parsed.reconciliacao12Versao : 0,
    reconciliacao12Backup:
      parsed.reconciliacao12Backup && typeof parsed.reconciliacao12Backup === 'object'
        ? parsed.reconciliacao12Backup
        : undefined,
    sumulaEventos1a14SyncVersion:
      typeof parsed.sumulaEventos1a14SyncVersion === 'number'
        ? parsed.sumulaEventos1a14SyncVersion
        : 0,
    sumulaEventosRemovidosIds: Array.isArray(parsed.sumulaEventosRemovidosIds)
      ? parsed.sumulaEventosRemovidosIds
      : [],
  };

  const isCamp12 =
    !hydratedResult.campeonatoAtual?.id ||
    hydratedResult.campeonatoAtual.id === 'camp-12-libertadores-2026';

  const normalizedLoaded = isCamp12
    ? reconciliarEventosOficiaisJogos1a14(hydratedResult).nextState
    : reconciliarRodada3EFinal(
        limparJogosDuplicadosState(
          applyRodada2UpdatesIfNeeded(
            applyRodada1SeedIfMissing({
              ...hydratedResult,
              jogos: ordenarJogos(hydratedResult.jogos),
            })
          )
        ).nextState
      ).nextState;

  const withJacare = applyJacareLesaoMigrationIfNeeded(normalizedLoaded);
  // Normalização definitiva da 12ª edição pelo numeroJogo: corrige os dados
  // já salvos (local/Firestore) sem apagar IDs, súmulas, eventos ou votos.
  // Idempotente — sobre o estado já corrigido não altera nada.
  const normalizado = normalizarCalendario12Edicao(withJacare);
  // Ao carregar/recarregar (local, outra aba ou Firestore), se os 20 jogos
  // classificatórios já terminaram em outro aparelho, a Grande Final já
  // nasce preenchida com 1º x 2º — sem esperar alguém editar um jogo.
  // Final definida manualmente ou já iniciada nunca é sobrescrita.
  const comFinal = atualizarConfrontoFinalSeGruposEncerrados(normalizado.state);
  return {
    ...comFinal,
    jogos: ordenarJogos(comFinal.jogos),
  };
}


function loadInitialStore(): ClubStoreState {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) return hydrateStore(JSON.parse(rawV2));
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) return hydrateStore(JSON.parse(rawV1));
    return normalizarCalendario12Edicao(INITIAL_STATE).state;
  } catch {
    return normalizarCalendario12Edicao(INITIAL_STATE).state;
  }
}

interface InitialSessionLoadResult {
  session: AccessSession | null;
  legacyAssociadoSemId: boolean;
}

function loadInitialAccessSession(): InitialSessionLoadResult {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { session: null, legacyAssociadoSemId: false };
    const parsed = JSON.parse(raw) as { tipo?: string; associadoId?: string };
    const normalizedTipo: NivelAcesso | null =
      parsed?.tipo === 'convidado'
        ? 'visitante'
        : parsed?.tipo === 'visitante' ||
          parsed?.tipo === 'associado' ||
          parsed?.tipo === 'direcao'
        ? parsed.tipo
        : null;
    const cleanAssociadoId =
      typeof parsed?.associadoId === 'string' ? parsed.associadoId.trim() : '';

    if (normalizedTipo === 'associado' && !cleanAssociadoId) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return { session: null, legacyAssociadoSemId: true };
    }

    if (normalizedTipo) {
      return {
        session: {
          tipo: normalizedTipo,
          ...(cleanAssociadoId ? { associadoId: cleanAssociadoId } : {}),
        },
        legacyAssociadoSemId: false,
      };
    }
    return { session: null, legacyAssociadoSemId: false };
  } catch {
    return { session: null, legacyAssociadoSemId: false };
  }
}

export default function App() {
  const [store, setStore] = useState<ClubStoreState>(loadInitialStore);
  const initialSessionLoadRef = useRef<InitialSessionLoadResult | null>(null);
  if (initialSessionLoadRef.current === null) {
    initialSessionLoadRef.current = loadInitialAccessSession();
  }
  const [session, setSession] = useState<AccessSession | null>(
    () => initialSessionLoadRef.current!.session
  );

  const initialProfileHint = useMemo<NivelAcesso | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('perfil')?.toLowerCase();
    if (p === 'convidado' || p === 'visitante') return 'visitante';
    if (p === 'associado') return 'associado';
    if (p === 'diretoria' || p === 'direcao') return 'direcao';
    return null;
  }, []);

  const guestInviteContext = useMemo<GuestVoteInviteContext | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const token = (params.get('conviteVoto') || '').trim();
    if (!token || !/^[a-zA-Z0-9_-]{3,80}$/.test(token)) return null;
    const nome = (params.get('nome') || '').trim().slice(0, 60);
    const rodadaParam = Number(params.get('rodada'));
    const rodada =
      Number.isInteger(rodadaParam) && rodadaParam >= 1 && rodadaParam <= 50 ? rodadaParam : 1;
    return { token, nome, rodada };
  }, []);

  const profileInviteId = useMemo<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const id = (params.get('convitePerfil') || '').trim();
    return id && /^[a-zA-Z0-9_-]{3,80}$/.test(id) ? id : null;
  }, []);
  const handledProfileInviteRef = useRef(false);

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (guestInviteContext) return 'campeonato';
    if (
      session &&
      (session.tipo === 'direcao' || (session.tipo === 'associado' && Boolean(session.associadoId)))
    ) {
      return 'inicio';
    }
    return 'campeonato';
  });
  const [campSubTab, setCampSubTab] = useState<CampeonatoSubTab>(() =>
    guestInviteContext ? 'votacao' : 'classificacao'
  );
  const [clubeSubTab, setClubeSubTab] = useState<ClubeSubTab>('associados');
  const [simuladorTriggerKey, setSimuladorTriggerKey] = useState(0);
  const [publicStoreLoaded, setPublicStoreLoaded] = useState(false);
  const [loginModalHint, setLoginModalHint] = useState<NivelAcesso | null>(() =>
    initialSessionLoadRef.current!.legacyAssociadoSemId ? 'associado' : null
  );
  const [loginModalNotice, setLoginModalNotice] = useState<string | null>(() =>
    initialSessionLoadRef.current!.legacyAssociadoSemId
      ? 'Escolha seu nome para continuar como Associado'
      : null
  );
  const [associadoInativoNotice, setAssociadoInativoNotice] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(() => {
    if (initialSessionLoadRef.current!.legacyAssociadoSemId) return true;
    if (initialProfileHint !== 'direcao') return false;
    return !(session && session.tipo === 'direcao' && Boolean(session.associadoId));
  });

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasFirestoreDiretoriaAuth, setHasFirestoreDiretoriaAuth] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('live');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('agora');
  const [pendingQueueCount, setPendingQueueCount] = useState(() => getOfflineQueueCount());
  const [hasPendingPublicPublish, setHasPendingPublicPublish] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PENDING_PUBLIC_PUBLISH_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [lastServerUpdatedIso, setLastServerUpdatedIso] = useState<string | null>(null);
  const [publishedGreenMsg, setPublishedGreenMsg] = useState<string | null>(null);
  const [lastPublishPerfLabel, setLastPublishPerfLabel] = useState<string | null>(null);
  const [publishingGlobalBanner, setPublishingGlobalBanner] = useState(false);
  const [repairingGlobalBanner, setRepairingGlobalBanner] = useState(false);
  const [publicSyncFeedback, setPublicSyncFeedback] = useState<PublicSyncFeedback>({
    status: 'idle',
  });

  const [activeSumulaJogoId, setActiveSumulaJogoId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('aoVivo');
    return param || null;
  });

  const [selectedAssociado, setSelectedAssociado] = useState<Associado | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [maisModalOpen, setMaisModalOpen] = useState(false);
  const [diagModalOpen, setDiagModalOpen] = useState(false);
  const [copaFacilOpen, setCopaFacilOpen] = useState(false);
  const [copaFacilInitialTarget, setCopaFacilInitialTarget] = useState<string>('atual');
  const [copaBackupStore, setCopaBackupStore] = useState<ClubStoreState | null>(null);
  const [babaRapidoOpen, setBabaRapidoOpen] = useState(false);
  const [babaRapidoEditingEvent, setBabaRapidoEditingEvent] = useState<EventoPontuacao | null>(null);
  const [iosGuideToast, setIosGuideToast] = useState(false);
  const [votosSelecaoSyncStatus, setVotosSelecaoSyncStatus] = useState<VotosSelecaoSyncStatus>({
    status: 'needs_direcao_auth',
    lastUpdatedAtMs: null,
  });
  const [voteNotifications, setVoteNotifications] = useState<VoteNotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem(PRESIDENT_NOTIFS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
    } catch {
      return [];
    }
  });
  const [activeVoteToasts, setActiveVoteToasts] = useState<VoteNotificationItem[]>([]);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);

  const [hasNewerServerData, setHasNewerServerData] = useState(false);
  const [refreshingServer, setRefreshingServer] = useState(false);
  const [mergeNoticeMsg, setMergeNoticeMsg] = useState<string | null>(null);
  const [sumulaSyncStatus, setSumulaSyncStatus] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'error';
    timeLabel?: string;
    errorMessage?: string;
  }>({ status: 'idle' });
  const [credenciaisAcesso, setCredenciaisAcesso] = useState<
    Record<string, CredencialAcessoRegistro>
  >({});
  const credenciaisAcessoRef = useRef(credenciaisAcesso);
  credenciaisAcessoRef.current = credenciaisAcesso;
  const currentNotesYear = new Date().getFullYear();
  const [notasResumoAno, setNotasResumoAno] = useState<NotaResumoDoc | null>(null);
  const [notasResumoLoaded, setNotasResumoLoaded] = useState(false);
  const lastSyncedCampNotasSigRef = useRef<string>('');

  const isOnline = useOnlineStatus();
  const { isInstalled: pwaInstalled, triggerInstall } = usePWAInstall();
  const {
    needRefresh: [pwaNeedRefresh, setPwaNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r) {
      if (r && typeof window !== 'undefined') {
        window.setInterval(() => {
          void r.update();
        }, 60 * 60 * 1000);
      }
    },
  });

  const applyingRemoteRef = useRef(false);
  const storeRef = useRef(store);
  storeRef.current = store;
  const lastVisibilityRefreshRef = useRef(0);
  const lastKnownServerRevisionRef = useRef(0);
  const lastAppliedServerUpdatedAtRef = useRef<string | null>(null);
  const lastLocalEditedAtRef = useRef<string | null>(null);
  const publishedGreenTimerRef = useRef<number | null>(null);
  const seenVoteKeysRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = localStorage.getItem(PRESIDENT_SEEN_VOTES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed : []);
      } catch {
        return new Set<string>();
      }
    })()
  );
  const seenAllCapsRoundsRef = useRef<Set<number>>(new Set());
  const [escudosCollection, setEscudosCollection] = useState<Record<string, string>>({});
  const escudosCollectionRef = useRef(escudosCollection);
  escudosCollectionRef.current = escudosCollection;
  const escudosMigratedRef = useRef(false);
  const [escudoManagerState, setEscudoManagerState] = useState<{
    open: boolean;
    initialTab?: 'atuais' | 'historicos';
    focusTeamId?: string | null;
  }>({ open: false });

  const loggedAssociado = useMemo(
    () =>
      session?.tipo !== 'visitante' && session?.associadoId
        ? store.associados.find((a) => a.id === session.associadoId) ?? null
        : null,
    [store.associados, session]
  );

  // Perfis de Diretoria / Súmula (6 integrantes autorizados)
  const isDiretoriaAtiva = useMemo(
    () => session?.tipo === 'direcao' && isYuriDirecao(loggedAssociado),
    [session, loggedAssociado]
  );

  const isDiretoriaFirestoreAuthed = useMemo(
    () => isDiretoriaAtiva && authReady && hasFirestoreDiretoriaAuth,
    [isDiretoriaAtiva, authReady, hasFirestoreDiretoriaAuth]
  );

  const isYuri = useMemo(
    () => session?.tipo === 'direcao' && isYuriPrincipal(loggedAssociado),
    [session, loggedAssociado]
  );

  // Acesso completo ao Financeiro liberado no Modo Diretoria
  const isGestorFinanceiro = isDiretoriaAtiva;

  const associadoValido = useMemo(
    () =>
      Boolean(
        session?.tipo === 'associado' &&
          loggedAssociado &&
          loggedAssociado.status === 'ativo' &&
          loggedAssociado.aprovado !== false &&
          loggedAssociado.ehAssociadoOficial === true &&
          loggedAssociado.perfil !== 'visitante'
      ),
    [session, loggedAssociado]
  );

  const aguardandoCargaAssociado = useMemo(
    () =>
      Boolean(
        session?.tipo === 'associado' &&
          session.associadoId &&
          !associadoValido &&
          (!publicStoreLoaded || store.associados.length === 0)
      ),
    [session, associadoValido, publicStoreLoaded, store.associados.length]
  );

  const hasExplicitSession = useMemo(
    () => Boolean(isDiretoriaAtiva || associadoValido || aguardandoCargaAssociado),
    [isDiretoriaAtiva, associadoValido, aguardandoCargaAssociado]
  );

  const nivelAcesso: NivelAcesso = isDiretoriaAtiva
    ? 'direcao'
    : associadoValido || aguardandoCargaAssociado
    ? 'associado'
    : 'visitante';

  useEffect(() => {
    if (publicStoreLoaded) return;
    if (!isOnline && store.associados.length > 0) {
      setPublicStoreLoaded(true);
      return;
    }
    const timer = window.setTimeout(() => {
      if (storeRef.current.associados.length > 0) {
        setPublicStoreLoaded(true);
      }
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [publicStoreLoaded, isOnline, store.associados.length]);

  useEffect(() => {
    if (session?.tipo !== 'associado') return;
    if (!session.associadoId || !session.associadoId.trim()) {
      setSession(null);
      setLoginModalHint('associado');
      setLoginModalNotice('Escolha seu nome para continuar como Associado');
      setLoginModalOpen(true);
      return;
    }
    if (!publicStoreLoaded || store.associados.length === 0) return;
    if (!associadoValido) {
      setSession(null);
      setAssociadoInativoNotice(
        'Seu acesso de Associado não está ativo. Fale com a Diretoria.'
      );
    }
  }, [session, publicStoreLoaded, store.associados.length, associadoValido]);

  const visibleNavItems = useMemo(() => {
    if (nivelAcesso === 'visitante') {
      return NAV_ITEMS.filter(
        (i) =>
          i.id === 'campeonato' ||
          i.id === 'recopa' ||
          i.id === 'calendario' ||
          i.id === 'atualizacoes'
      );
    }
    return NAV_ITEMS;
  }, [nivelAcesso]);

  useEffect(() => {
    if (
      nivelAcesso === 'visitante' &&
      activeTab !== 'campeonato' &&
      activeTab !== 'recopa' &&
      activeTab !== 'calendario' &&
      activeTab !== 'atualizacoes'
    ) {
      setActiveTab('campeonato');
    }
  }, [nivelAcesso, activeTab]);

  useEffect(() => {
    if (!profileInviteId || handledProfileInviteRef.current) return;
    const found = store.associados.find((a) => a.id === profileInviteId);
    if (!found) return;
    handledProfileInviteRef.current = true;
    setSelectedAssociado(found);
  }, [profileInviteId, store.associados]);

  // Persiste sessão do perfil conectado
  useEffect(() => {
    try {
      if (session) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [session]);

  // Sincroniza classe dark no <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Persiste store localmente SEM armazenar votos (todos os votos vêm exclusivamente do Firestore)
  useEffect(() => {
    try {
      const baseStore: ClubStoreState = {
        ...store,
        votosCapitaes: [],
        votosCraque: [],
      };
      const storeToPersist = isDiretoriaAtiva
        ? baseStore
        : {
            ...baseStore,
            anulacoesVoto: [],
          };
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(storeToPersist));
      if (!applyingRemoteRef.current && typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        bc.postMessage({ type: 'store_update', store: storeToPersist });
        bc.close();
      }
    } catch {
      // Ignora cota
    }
  }, [store, isDiretoriaAtiva]);

  // Escuta atualizações em tempo real de outras abas (ex: Yuri liberando cadastro)
  useEffect(() => {
    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY_V2 && ev.newValue) {
        try {
          applyingRemoteRef.current = true;
          setStore(hydrateStore(JSON.parse(ev.newValue)));
          setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (event) => {
        if (event.data?.type === 'store_update' && event.data.store) {
          applyingRemoteRef.current = true;
          setStore(hydrateStore(event.data.store));
          setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        }
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, []);

  const hasPendingPublicPublishRef = useRef(hasPendingPublicPublish);
  hasPendingPublicPublishRef.current = hasPendingPublicPublish;

  const markPendingPublicPublish = useCallback((flag: boolean) => {
    hasPendingPublicPublishRef.current = flag;
    setHasPendingPublicPublish(flag);
    try {
      if (flag) localStorage.setItem(PENDING_PUBLIC_PUBLISH_KEY, '1');
      else localStorage.removeItem(PENDING_PUBLIC_PUBLISH_KEY);
    } catch {
      // ignore
    }
  }, []);

  const isYuriRef = useRef(isYuri);
  isYuriRef.current = isYuri;
  const isDiretoriaAtivaRef = useRef(isDiretoriaAtiva);
  isDiretoriaAtivaRef.current = isDiretoriaAtiva;
  const isGestorFinanceiroRef = useRef(isGestorFinanceiro);
  isGestorFinanceiroRef.current = isGestorFinanceiro;

  const applyRemotePublicPayload = useCallback(
    (
      payload: Partial<ClubStoreState>,
      updatedAt: string,
      meta?: { fromCache: boolean; revision?: number },
      forceOverwrite = false
    ) => {
      if (
        typeof meta?.revision === 'number' &&
        meta.revision > lastKnownServerRevisionRef.current
      ) {
        lastKnownServerRevisionRef.current = meta.revision;
      }

      // Protege alterações locais feitas pela Direção enquanto houver publicação pendente (offline/erro)
      if (!forceOverwrite && hasPendingPublicPublishRef.current && isDiretoriaAtivaRef.current) {
        if (!meta?.fromCache) {
          const revAhead =
            typeof meta?.revision === 'number' &&
            meta.revision > lastKnownServerRevisionRef.current;
          const timeAhead =
            Boolean(updatedAt) &&
            Boolean(lastAppliedServerUpdatedAtRef.current) &&
            Date.parse(updatedAt) > Date.parse(lastAppliedServerUpdatedAtRef.current!);
          if (revAhead || timeAhead || !lastAppliedServerUpdatedAtRef.current) {
            setHasNewerServerData(true);
          }
        }
        return;
      }

      applyingRemoteRef.current = true;
      setStore((prev) => {
        const remoteAssocs = Array.isArray(payload.associados) ? payload.associados : null;
        let mergedAssocs = prev.associados;
        if (remoteAssocs) {
          const prevMap = new Map(prev.associados.map((a) => [a.id, a]));
          mergedAssocs = remoteAssocs.map((ra) => {
            const local = prevMap.get(ra.id);
            const cred = credenciaisAcessoRef.current[ra.id];
            const resolvedSenhaHash = cred
              ? cred.usaPadrao
                ? DEFAULT_PASSWORD_HASH
                : cred.senhaHash
              : ra.senhaHash || local?.senhaHash;
            return {
              ...ra,
              timeId: ra.timeId || local?.timeId,
              numeroCamisa: ra.numeroCamisa ?? local?.numeroCamisa,
              ehGoleiro: ra.ehGoleiro ?? local?.ehGoleiro,
              jogaLinhaEGol: ra.jogaLinhaEGol ?? local?.jogaLinhaEGol,
              ehCapitao: ra.ehCapitao ?? local?.ehCapitao,
              telefone: ra.telefone || local?.telefone || '',
              email: ra.email || local?.email || '',
              senhaHash: resolvedSenhaHash,
            };
          });
          // Só preserva cadastros locais ausentes no remoto se houver fila offline pendente
          if (getOfflineQueueCount() > 0 && isDiretoriaAtivaRef.current) {
            for (const local of prev.associados) {
              if (!remoteAssocs.some((ra) => ra.id === local.id)) {
                mergedAssocs.push(local);
              }
            }
          }
        }
        const manterFinanceiroPrivado = isGestorFinanceiroRef.current;
        const isDirecaoPriv = isDiretoriaAtivaRef.current;
        const safePayload = { ...payload } as Partial<ClubStoreState>;
        delete safePayload.eleitoresTokens;
        delete safePayload.eleitoresExtras;
        delete safePayload.anulacoesVoto;
        delete safePayload.votosCraque;
        delete safePayload.votosCapitaes;
        if (!forceOverwrite && Array.isArray(safePayload.sumulas)) {
          safePayload.sumulas = safePayload.sumulas.map((rs) => {
            const localSum = prev.sumulas.find((s) => s.jogoId === rs.jogoId);
            if (
              localSum &&
              localSum.cronometroIniciadoEm === null &&
              typeof localSum.cronometroAtualizadoEm === 'number' &&
              rs.cronometroIniciadoEm !== null &&
              (rs.cronometroAtualizadoEm ?? 0) < localSum.cronometroAtualizadoEm
            ) {
              return {
                ...rs,
                cronometroIniciadoEm: null,
                segundosAcumulados: localSum.segundosAcumulados,
                periodoAtual: localSum.periodoAtual,
                parada: localSum.parada,
                acrescimosPeriodo: localSum.acrescimosPeriodo,
                cronometroAtualizadoEm: localSum.cronometroAtualizadoEm,
              };
            }
            return rs;
          });
        }
        return hydrateStore(
          {
            ...prev,
            ...safePayload,
            rodada1SeedVersion:
              typeof safePayload.rodada1SeedVersion === 'number'
                ? safePayload.rodada1SeedVersion
                : 0,
            rodada2SyncVersion:
              typeof safePayload.rodada2SyncVersion === 'number'
                ? safePayload.rodada2SyncVersion
                : 0,
            rodada3FinalSyncVersion:
              typeof safePayload.rodada3FinalSyncVersion === 'number'
                ? safePayload.rodada3FinalSyncVersion
                : 0,
            sumulaEventos1a14SyncVersion:
              typeof safePayload.sumulaEventos1a14SyncVersion === 'number'
                ? safePayload.sumulaEventos1a14SyncVersion
                : 0,
            sumulaEventosRemovidosIds: Array.isArray(safePayload.sumulaEventosRemovidosIds)
              ? safePayload.sumulaEventosRemovidosIds
              : [],
            disciplinaScopeVersion:
              typeof safePayload.disciplinaScopeVersion === 'number'
                ? safePayload.disciplinaScopeVersion
                : 0,
            classificacaoImportada: payload.classificacaoImportada ?? null,
            associados: mergedAssocs,
            financeiroResumoPublico: payload.financeiroResumoPublico,
            ...(isDirecaoPriv
              ? {}
              : {
                  anulacoesVoto: [],
                }),
            ...(manterFinanceiroPrivado
              ? {}
              : {
                  pagamentos: [],
                  participacoesMensais: [],
                  financeiroMovimentos: [],
                  financeiroConfig: {
                    ...INITIAL_STATE.financeiroConfig,
                    saldoInicial: 0,
                  },
                }),
          },
          true
        );
      });
      if (
        ((payload.rodada1SeedVersion ?? 0) < RODADA_1_SEED_VERSION ||
          (payload.rodada2SyncVersion ?? 0) < RODADA_2_SYNC_VERSION ||
          (payload.rodada3FinalSyncVersion ?? 0) < RODADA_3_FINAL_SYNC_VERSION ||
          precisaNormalizacao12Edicao(payload) ||
          (payload.sumulaEventos1a14SyncVersion ?? 0) < SUMULA_GOLS_CARTOES_SYNC_VERSION) &&
        !meta?.fromCache
      ) {
        setNeedsRemoteRodada1Publish(true);
      }
      if (updatedAt) {
        lastAppliedServerUpdatedAtRef.current = updatedAt;
        setLastServerUpdatedIso(updatedAt);
      }
      if (!meta?.fromCache) {
        setHasNewerServerData(false);
        setPublicStoreLoaded(true);
      }
      setLastUpdatedLabel(
        new Date(updatedAt).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      if (!navigator.onLine) {
        setSyncStatus('offline');
      } else if (!meta?.fromCache) {
        setSyncStatus('live');
      }
      setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 50);
    },
    []
  );

  const triggerPublishedGreenBanner = useCallback(
    (iso?: string, sizeKb?: number, totalMs?: number, customText?: string) => {
      if (customText) {
        const perfPart =
          typeof totalMs === 'number' ? ` · Salvo em ${formatDurationSecondsPt(totalMs)}` : '';
        const kbPart = typeof sizeKb === 'number' ? ` · ${Math.round(sizeKb)} KB` : '';
        setPublishedGreenMsg(`✅ ${customText}${perfPart}${kbPart}`);
      } else {
        const hora = formatTimeHHMM(iso || new Date().toISOString());
        const durationPart =
          typeof totalMs === 'number'
            ? `Salvo em ${formatDurationSecondsPt(totalMs)}`
            : `Publicado para todos às ${hora}`;
        const sizeLabel = typeof sizeKb === 'number' ? ` · ${Math.round(sizeKb)} KB` : '';
        const horaSuffix = typeof totalMs === 'number' ? ` (${hora})` : '';
        setPublishedGreenMsg(`✅ ${durationPart}${sizeLabel}${horaSuffix}`);
      }
      if (publishedGreenTimerRef.current !== null) {
        window.clearTimeout(publishedGreenTimerRef.current);
      }
      publishedGreenTimerRef.current = window.setTimeout(() => {
        setPublishedGreenMsg(null);
        publishedGreenTimerRef.current = null;
      }, 6500);
    },
    []
  );

  const authCheckSeqRef = useRef(0);

  const refreshFirestoreDiretoriaAuth = useCallback(async (user: User | null) => {
    const seq = ++authCheckSeqRef.current;
    const ok = await verificarSessaoDiretoriaNoServidor(user);
    if (seq === authCheckSeqRef.current) {
      setHasFirestoreDiretoriaAuth(ok);
      setAuthReady(true);
    }
    return ok;
  }, []);

  // Startup testConnection + Firebase Auth listener (sem exigir login Google)
  useEffect(() => {
    let active = true;
    testFirestoreConnection().then((res) => {
      if (!res.ok && res.offline) {
        setSyncStatus('offline');
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      const seq = ++authCheckSeqRef.current;
      if (!user) {
        setHasFirestoreDiretoriaAuth(false);
        setAuthReady(true);
        return;
      }
      void verificarSessaoDiretoriaNoServidor(user).then((verified) => {
        if (!active || seq !== authCheckSeqRef.current) return;
        setHasFirestoreDiretoriaAuth(verified);
        setAuthReady(true);
      });
    });
    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  // Sincroniza solicitações pendentes de auto-cadastro enviadas para a Diretoria
  useEffect(() => {
    let active = true;
    const loadPendentesRelay = async () => {
      try {
        const res = await fetch('/api/associados/pendentes');
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          pendentes?: Array<{
            id: string;
            nome: string;
            apelido: string;
            posicao?: Associado['posicao'];
            ehGoleiro?: boolean;
          }>;
        };
        const lista = Array.isArray(json?.pendentes) ? json.pendentes : [];
        if (!active || lista.length === 0) return;
        setStore((prev) => {
          const existingIds = new Set(prev.associados.map((a) => a.id));
          const existingNames = new Set(
            prev.associados.map((a) => normalizeRosterName(a.nome)).filter(Boolean)
          );
          const toAdd: Associado[] = [];
          for (const p of lista) {
            if (existingIds.has(p.id) || existingNames.has(normalizeRosterName(p.nome))) {
              continue;
            }
            toAdd.push({
              id: p.id,
              nome: p.nome,
              apelido: p.apelido || p.nome.split(/\s+/)[0] || p.nome,
              telefone: '',
              email: '',
              posicao: p.posicao || 'Linha',
              ehGoleiro: Boolean(p.ehGoleiro || p.posicao === 'Goleiro'),
              numeroCamisa: 0,
              status: 'pendente',
              statusClinico: 'ativo',
              aprovado: false,
              ehAssociadoOficial: true,
              perfil: 'associado',
              dataEntrada: getTodayIsoLocal(),
            });
          }
          if (toAdd.length === 0) return prev;
          return {
            ...prev,
            associados: [...toAdd, ...prev.associados],
          };
        });
      } catch {
        // ignore offline/relay unavailable
      }
    };
    void loadPendentesRelay();
    return () => {
      active = false;
    };
  }, [isDiretoriaAtiva]);

  // Reenvia automaticamente alterações pendentes quando a Diretoria estiver online e autenticada no Firestore
  useEffect(() => {
    if (!isDiretoriaFirestoreAuthed || !isOnline) return;
    let cancelled = false;
    const flushDirecaoPending = async () => {
      if (hasPendingPublicPublishRef.current) {
        const pubRes = await pushPublicStateConfirmedToFirestore(storeRef.current, {
          baseRevision: lastKnownServerRevisionRef.current,
          localEditedAtIso: lastLocalEditedAtRef.current || undefined,
        });
        if (!cancelled && pubRes.ok) {
          markPendingPublicPublish(false);
          if (typeof pubRes.newRevision === 'number') {
            lastKnownServerRevisionRef.current = pubRes.newRevision;
          }
          const ts = pubRes.updatedAt || new Date().toISOString();
          lastAppliedServerUpdatedAtRef.current = ts;
          setLastServerUpdatedIso(ts);
          setHasNewerServerData(false);
          setSyncStatus('live');
          setLastUpdatedLabel('agora');
          triggerPublishedGreenBanner(pubRes.updatedAt, pubRes.sizeKb);
          setPublicSyncFeedback({
            status: 'saved',
            message: `✅ Publicado às ${formatTimeHHMM(ts)}${typeof pubRes.sizeKb === 'number' ? ` (${Math.round(pubRes.sizeKb)} KB)` : ''}`,
            timestampIso: ts,
          });
          if (pubRes.mergedFromServer && pubRes.mergedPayload) {
            applyRemotePublicPayload(
              pubRes.mergedPayload,
              ts,
              { fromCache: false, revision: pubRes.newRevision },
              true
            );
            setMergeNoticeMsg('Atualizamos com mudanças feitas por outra pessoa');
          }
        }
      }
      await flushOfflineQueue(true);
      if (!cancelled) {
        setPendingQueueCount(getOfflineQueueCount());
      }
    };
    void flushDirecaoPending();
    return () => {
      cancelled = true;
    };
  }, [
    isDiretoriaFirestoreAuthed,
    isOnline,
    markPendingPublicPublish,
    triggerPublishedGreenBanner,
    applyRemotePublicPayload,
  ]);

  const [needsRemoteRodada1Publish, setNeedsRemoteRodada1Publish] = useState(false);
  const rodada1AutoSyncedRef = useRef(false);

  // Quando o documento remoto ainda não tiver as súmulas da 1ª rodada e a Diretoria estiver ativa online, publica uma única vez fora do onSnapshot
  useEffect(() => {
    if (
      !isDiretoriaFirestoreAuthed ||
      !isOnline ||
      !needsRemoteRodada1Publish ||
      rodada1AutoSyncedRef.current
    ) {
      return;
    }
    rodada1AutoSyncedRef.current = true;
    setNeedsRemoteRodada1Publish(false);
    let cancelled = false;
    void (async () => {
      const pubRes = await pushPublicStateConfirmedToFirestore(storeRef.current, {
        baseRevision: lastKnownServerRevisionRef.current,
        localEditedAtIso: new Date().toISOString(),
      });
      if (cancelled) return;
      if (pubRes.ok) {
        if (typeof pubRes.newRevision === 'number') {
          lastKnownServerRevisionRef.current = pubRes.newRevision;
        }
        const ts = pubRes.updatedAt || new Date().toISOString();
        lastAppliedServerUpdatedAtRef.current = ts;
        setSyncStatus('live');
        setLastUpdatedLabel('agora');
        setLastServerUpdatedIso(ts);
        if (pubRes.mergedFromServer && pubRes.mergedPayload) {
          applyRemotePublicPayload(
            pubRes.mergedPayload,
            ts,
            { fromCache: false, revision: pubRes.newRevision },
            true
          );
        }
      } else {
        if (pubRes.queued) {
          markPendingPublicPublish(true);
        }
        rodada1AutoSyncedRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isDiretoriaFirestoreAuthed,
    isOnline,
    needsRemoteRodada1Publish,
    applyRemotePublicPayload,
    markPendingPublicPublish,
  ]);

  // Notificações em tempo real para o Presidente (quem votou + horário, sem revelar escolhas)
  const processPresidentVoteNotifications = useCallback((incomingVotes: VotoCapitaoRodada[]) => {
    if (!isYuriRef.current) return;
    const currentStore = storeRef.current;
    const newItems: VoteNotificationItem[] = [];
    let seenChanged = false;

    for (const v of incomingVotes) {
      const key = `${v.rodada}:${v.eleitorId || v.capitaoAssociadoId || v.id}`;
      if (seenVoteKeysRef.current.has(key)) continue;
      seenVoteKeysRef.current.add(key);
      seenChanged = true;

      const assoc = v.capitaoAssociadoId
        ? currentStore.associados.find((a) => a.id === v.capitaoAssociadoId)
        : undefined;
      const nome = v.eleitorNome || assoc?.apelido || assoc?.nome || 'Eleitor';
      let roleLabel = 'Convidado';
      if (v.eleitorTipo === 'presidente') {
        roleLabel = 'Presidente';
      } else if (v.eleitorTipo !== 'convidado') {
        const team = currentStore.times.find(
          (t) =>
            (v.timeId && t.id === v.timeId) ||
            (v.capitaoAssociadoId && t.capitaoAssociadoId === v.capitaoAssociadoId)
        );
        roleLabel = team ? `Capitão do ${team.nomeTime}` : 'Capitão';
      }

      newItems.push({
        id: `notif-${key}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        rodada: v.rodada,
        message: `✔ ${nome} votou (${roleLabel}) · ${v.rodada}ª Rodada`,
        timestampIso: v.enviadoEm || new Date().toISOString(),
        read: false,
      });
    }

    const captains = getCapitaesObrigatoriosDosTimes(currentStore.times, currentStore.associados);
    if (captains.length > 0) {
      for (const r of getAllVotacaoRounds(currentStore)) {
        const alreadyAllCaps = seenAllCapsRoundsRef.current.has(r);
        const isRevealed = (currentStore.revelacoesRodada || []).some(
          (rev) => rev.rodada === r && rev.revelada
        );
        if (alreadyAllCaps || isRevealed) continue;

        const rVotes = incomingVotes.filter((v) => v.rodada === r);
        const allVoted = captains.every(({ associado }) =>
          rVotes.some(
            (v) =>
              v.eleitorTipo !== 'convidado' &&
              (v.capitaoAssociadoId === associado.id || v.eleitorId === `cap_${associado.id}`)
          )
        );
        if (allVoted) {
          seenAllCapsRoundsRef.current.add(r);
          if (newItems.some((item) => item.rodada === r)) {
            newItems.push({
              id: `notif-allcaps-r${r}-${Date.now()}`,
              rodada: r,
              message: `Todos os capitães já votaram na ${r}ª Rodada. Você já pode encerrar a votação.`,
              timestampIso: new Date().toISOString(),
              read: false,
            });
          }
        }
      }
    }

    if (seenChanged) {
      try {
        localStorage.setItem(
          PRESIDENT_SEEN_VOTES_KEY,
          JSON.stringify(Array.from(seenVoteKeysRef.current).slice(-200))
        );
      } catch {
        // ignore
      }
    }

    if (newItems.length > 0) {
      setVoteNotifications((prev) => {
        const next = [...newItems.reverse(), ...prev].slice(0, 40);
        try {
          localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setActiveVoteToasts((prev) => [...prev, ...newItems].slice(-4));
      for (const item of newItems) {
        window.setTimeout(() => {
          setActiveVoteToasts((prev) => prev.filter((t) => t.id !== item.id));
        }, 6500);
      }
    }
  }, []);

  // Subscrições em tempo real do Firestore
  useEffect(() => {
    const unsub = subscribeRealtimeClubData(isDiretoriaFirestoreAuthed, {
      onPublicPayload: (payload, updatedAt, meta) => {
        applyRemotePublicPayload(payload, updatedAt, meta);
      },
      onPrivateFinance: (priv) => {
        applyingRemoteRef.current = true;
        setStore((prev) => ({
          ...prev,
          pagamentos: Array.isArray(priv.pagamentos) ? priv.pagamentos : prev.pagamentos,
          associados: mergeAssociadosContacts(prev.associados, priv.contatos),
        }));
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
      },
      onVotacaoPrivada: (priv) => {
        applyingRemoteRef.current = true;
        setStore((prev) => ({
          ...prev,
          anulacoesVoto: priv.anulacoesVoto,
        }));
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
      },
      onPresencas: (presencas) => {
        setStore((prev) => ({ ...prev, presencas }));
      },
      onVotos: (votosCraque) => {
        setStore((prev) => ({ ...prev, votosCraque }));
      },
      onVotosSelecao: (incoming, meta) => {
        setVotosSelecaoSyncStatus({
          status: 'live',
          lastUpdatedAtMs: meta.updatedAtMs,
          fromCache: meta.fromCache,
          errorMessage: undefined,
        });
        setStore((prev) => ({ ...prev, votosCapitaes: incoming }));
        processPresidentVoteNotifications(incoming);
      },
      onVotosSelecaoError: ({ permissionDenied, message }) => {
        setVotosSelecaoSyncStatus({
          status: permissionDenied ? 'permission_denied' : 'error',
          lastUpdatedAtMs: null,
          errorMessage: message,
        });
      },
      onParticipacoes: (participacoesMensais) => {
        setStore((prev) => ({ ...prev, participacoesMensais }));
      },
      onFinanceiroConfig: (financeiroConfig) => {
        setStore((prev) => ({
          ...prev,
          financeiroConfig: { ...INITIAL_STATE.financeiroConfig, ...financeiroConfig },
        }));
      },
      onFinanceiroMovimentos: (movs) => {
        setStore((prev) => {
          if (getOfflineQueueCount() === 0) {
            return { ...prev, financeiroMovimentos: movs };
          }
          const prevMap = new Map((prev.financeiroMovimentos || []).map((m) => [m.id, m]));
          const merged = movs.map((m) => {
            const local = prevMap.get(m.id);
            return local ? { ...local, ...m } : m;
          });
          for (const local of prev.financeiroMovimentos || []) {
            if (!merged.some((m) => m.id === local.id)) {
              merged.push(local);
            }
          }
          return { ...prev, financeiroMovimentos: merged };
        });
      },
      onMemorial: (memorial) => {
        setStore((prev) => ({
          ...prev,
          memorial: { ...INITIAL_STATE.memorial, ...memorial },
        }));
      },
      onMemorialHomenagens: (homenagens) => {
        setStore((prev) => {
          const current = prev.memorialHomenagens || [];
          const merged = [...current];
          for (const inc of homenagens) {
            const idx = merged.findIndex((h) => h.id === inc.id);
            if (idx === -1) {
              merged.push(inc);
            } else {
              const incTs = Date.parse(inc.moderadoEm || inc.criadoEm) || 0;
              const curTs = Date.parse(merged[idx].moderadoEm || merged[idx].criadoEm) || 0;
              if (incTs >= curTs) merged[idx] = inc;
            }
          }
          return { ...prev, memorialHomenagens: merged };
        });
      },
      onEleicaoCapitaesVotos: (votosEleicaoCapitaes) => {
        setStore((prev) => ({ ...prev, votosEleicaoCapitaes }));
      },
      onInscricoes2027: (inscricoes2027) => {
        setStore((prev) => ({ ...prev, inscricoes2027 }));
      },
      onCredenciaisAcesso: (credMap) => {
        setCredenciaisAcesso(credMap);
        setStore((prev) => ({
          ...prev,
          associados: prev.associados.map((a) => {
            const c = credMap[a.id];
            if (!c) return a;
            return {
              ...a,
              senhaHash: c.usaPadrao ? DEFAULT_PASSWORD_HASH : c.senhaHash,
            };
          }),
        }));
      },
      onEscudosCollection: (map) => {
        setEscudosCollection(map);
      },
      onPublicSettled: () => {
        setPublicStoreLoaded(true);
      },
      onError: () => {
        if (storeRef.current.associados.length > 0) {
          setPublicStoreLoaded(true);
        }
        if (!navigator.onLine) setSyncStatus('offline');
      },
    });
    return () => unsub();
  }, [isDiretoriaFirestoreAuthed, processPresidentVoteNotifications, applyRemotePublicPayload]);

  // Subscrição dedicada de notas_resumo/{ano}: SOMENTE para Associado ou Direção logados (nunca Visitante)
  useEffect(() => {
    if (nivelAcesso !== 'associado' && nivelAcesso !== 'direcao') {
      setNotasResumoAno(null);
      setNotasResumoLoaded(false);
      return;
    }
    const unsub = subscribeNotaResumoPorAnoRealtime(currentNotesYear, {
      onDoc: (docVal, meta) => {
        setNotasResumoAno(docVal);
        if (!meta.fromCache) {
          setNotasResumoLoaded(true);
        }
      },
    });
    return () => unsub();
  }, [nivelAcesso, currentNotesYear]);

  // Direção autenticada mantém notas_resumo/{campeonatoAno} sincronizado com as notas dos capitães (0..5)
  useEffect(() => {
    if (
      !isDiretoriaFirestoreAuthed ||
      !isOnline ||
      !notasResumoLoaded ||
      votosSelecaoSyncStatus.status !== 'live'
    ) {
      return;
    }
    const campeonatoAno = store.campeonatoAtual.ano || currentNotesYear;
    const votos = store.votosCapitaes || [];
    const existingMedias =
      campeonatoAno === currentNotesYear ? notasResumoAno?.medias || {} : {};
    const expectedMedias = buildNotasResumoMediasMap({
      ano: campeonatoAno,
      associados: store.associados,
      votosCapitaes: votos,
      campeonatoAno,
      existingMedias,
    });

    const campEntries = Object.entries(expectedMedias)
      .filter(([, val]) => typeof val.campeonato === 'number')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, val]) => `${id}:${val.campeonato}`);
    const sig = `${campeonatoAno}|${campEntries.join(',')}`;
    if (sig === lastSyncedCampNotasSigRef.current) return;

    const currentCampEntries = Object.entries(existingMedias)
      .filter(([, val]) => typeof val.campeonato === 'number')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, val]) => `${id}:${val.campeonato}`);
    if (
      campeonatoAno === currentNotesYear &&
      `${campeonatoAno}|${currentCampEntries.join(',')}` === sig
    ) {
      lastSyncedCampNotasSigRef.current = sig;
      return;
    }

    if (campEntries.length === 0 && currentCampEntries.length === 0) {
      lastSyncedCampNotasSigRef.current = sig;
      return;
    }

    lastSyncedCampNotasSigRef.current = sig;
    void saveOrSyncNotaResumoParaAno({
      ano: campeonatoAno,
      associados: store.associados,
      votosCapitaes: votos,
      campeonatoAno,
      ...(campeonatoAno === currentNotesYear ? { existingMedias } : {}),
    });
  }, [
    isDiretoriaFirestoreAuthed,
    isOnline,
    notasResumoLoaded,
    notasResumoAno,
    votosSelecaoSyncStatus.status,
    store.campeonatoAtual.ano,
    store.associados,
    store.votosCapitaes,
    currentNotesYear,
  ]);

  const handleRefreshVotosSelecao = useCallback(async () => {
    const rounds = getAllVotacaoRounds(storeRef.current);
    const res = await forceFetchVotosSelecaoFromServer(rounds.length > 0 ? rounds : [1]);
    if (res.ok && res.votos) {
      setVotosSelecaoSyncStatus({
        status: 'live',
        lastUpdatedAtMs: res.fetchedAtMs || Date.now(),
        fromCache: false,
        errorMessage: undefined,
      });
      setStore((prev) => ({ ...prev, votosCapitaes: res.votos! }));
      processPresidentVoteNotifications(res.votos);
    } else {
      setVotosSelecaoSyncStatus({
        status: res.permissionDenied ? 'permission_denied' : 'error',
        lastUpdatedAtMs: null,
        errorMessage: res.message,
      });
    }
  }, [processPresidentVoteNotifications]);

  // Migração automática única de votos legados (apenas no Modo Diretoria autenticado no Firestore)
  useEffect(() => {
    if (!isOnline || !isDiretoriaFirestoreAuthed) return;
    let cancelled = false;
    void migrateLegacyVotesToUnifiedCollection().then(({ migratedCount }) => {
      if (!cancelled && migratedCount > 0) {
        void handleRefreshVotosSelecao();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline, isDiretoriaFirestoreAuthed, handleRefreshVotosSelecao]);

  // Migração segura única de escudos inline antigos para a coleção /escudos/{timeId}
  useEffect(() => {
    if (!isOnline || !isDiretoriaFirestoreAuthed || !publicStoreLoaded) return;
    if (escudosMigratedRef.current) return;
    const current = storeRef.current;
    const hasInlineLegacy =
      current.times.some((t) => Boolean(sanitizeStoredEscudoUrl(t.escudoUrl))) ||
      Object.values(current.escudosEquipes || {}).some(
        (v) => !isEscudoRefString(v) && Boolean(sanitizeStoredEscudoUrl(v))
      );
    if (!hasInlineLegacy) {
      escudosMigratedRef.current = true;
      return;
    }
    escudosMigratedRef.current = true;
    let cancelled = false;
    void migrateLegacyInlineEscudosToCollection(current, escudosCollectionRef.current).then(
      (res) => {
        if (cancelled || res.migratedCount === 0) return;
        if (Object.keys(res.writtenEntries).length > 0) {
          setEscudosCollection((prev) => ({ ...prev, ...res.writtenEntries }));
        }
        if (res.nextTimes || res.nextEscudosEquipes) {
          setStore((prev) => ({
            ...prev,
            ...(res.nextTimes ? { times: res.nextTimes } : {}),
            ...(res.nextEscudosEquipes ? { escudosEquipes: res.nextEscudosEquipes } : {}),
          }));
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isOnline, isDiretoriaFirestoreAuthed, publicStoreLoaded]);

  // Flush automático da fila offline ao voltar a conexão
  useEffect(() => {
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('syncing');
    flushOfflineQueue(isDiretoriaFirestoreAuthed).then(({ remaining }) => {
      setPendingQueueCount(remaining);
      setSyncStatus(remaining > 0 ? 'syncing' : 'live');
    });
  }, [isOnline, isDiretoriaFirestoreAuthed]);

  // Push automático para Firestore quando o Modo Diretoria altera o store (sem exigir login Google)
  const syncStoreToCloud = useCallback(
    async (
      nextStore: ClubStoreState,
      includeFinance = false,
      showFeedback = false,
      syncOptions?: {
        prevState?: ClubStoreState;
        runHeavyRepairs?: boolean;
        skipNormalization?: boolean;
      }
    ): Promise<PublicPublishResult> => {
      if (applyingRemoteRef.current) {
        return { ok: true, message: '' };
      }
      if (!isDiretoriaAtivaRef.current) {
        return {
          ok: false,
          message: 'Ative o Acesso Diretoria para salvar alterações no servidor.',
        };
      }

      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      if (showFeedback) {
        setPublicSyncFeedback({
          status: 'saving',
          message: 'Salvando e sincronizando no Firestore…',
        });
      }

      const pubRes = await pushPublicStateConfirmedToFirestore(nextStore, {
        baseRevision: lastKnownServerRevisionRef.current,
        localEditedAtIso: lastLocalEditedAtRef.current || undefined,
        prevState: syncOptions?.prevState,
        runHeavyRepairs: syncOptions?.runHeavyRepairs,
        skipNormalization: syncOptions?.skipNormalization,
      });
      let okPriv = true;
      if (includeFinance) {
        okPriv = await pushPrivateFinanceToFirestore(nextStore);
      }
      setPendingQueueCount(getOfflineQueueCount());

      if (pubRes.ok) {
        markPendingPublicPublish(false);
        setSyncStatus(okPriv ? 'live' : 'syncing');
        setLastUpdatedLabel('agora');
        const ts = pubRes.updatedAt || new Date().toISOString();
        lastAppliedServerUpdatedAtRef.current = ts;
        setLastServerUpdatedIso(ts);
        if (typeof pubRes.newRevision === 'number') {
          lastKnownServerRevisionRef.current = pubRes.newRevision;
        }
        setHasNewerServerData(false);

        if (pubRes.mergedFromServer && pubRes.mergedPayload) {
          applyRemotePublicPayload(
            pubRes.mergedPayload,
            ts,
            { fromCache: false, revision: pubRes.newRevision },
            true
          );
          setMergeNoticeMsg('Atualizamos com mudanças feitas por outra pessoa');
        }

        const hora = formatTimeHHMM(ts);
        const perfStr =
          typeof pubRes.totalMs === 'number'
            ? `Salvo em ${formatDurationSecondsPt(pubRes.totalMs)}${
                typeof pubRes.sizeKb === 'number' ? ` · ${Math.round(pubRes.sizeKb)} KB` : ''
              }`
            : typeof pubRes.sizeKb === 'number'
            ? `Publicado (${Math.round(pubRes.sizeKb)} KB)`
            : 'Salvo';
        setLastPublishPerfLabel(perfStr);
        const successText = `✅ ${perfStr} (${hora})`;

        if (showFeedback) {
          triggerPublishedGreenBanner(ts, pubRes.sizeKb, pubRes.totalMs);
          setPublicSyncFeedback({
            status: 'saved',
            message: successText,
            timestampIso: ts,
          });
        } else {
          setPublicSyncFeedback((prev) =>
            prev.status === 'error'
              ? { status: 'saved', message: successText, timestampIso: ts }
              : prev
          );
        }
      } else {
        if (pubRes.queued) {
          markPendingPublicPublish(true);
        }
        setSyncStatus(pubRes.offline ? 'offline' : 'syncing');
        setPublicSyncFeedback({
          status: 'error',
          message: `❌ Falhou: ${pubRes.message}`,
        });
      }
      return pubRes;
    },
    [markPendingPublicPublish, triggerPublishedGreenBanner, applyRemotePublicPayload]
  );

  const commitStore = useCallback(
    (
      updater: (prev: ClubStoreState) => ClubStoreState,
      includeFinance = false,
      showPublicFeedback = false
    ) => {
      const prev = storeRef.current;
      const next = updater(prev);
      storeRef.current = next;
      setStore(next);
      lastLocalEditedAtRef.current = new Date().toISOString();
      void syncStoreToCloud(next, includeFinance, showPublicFeedback, { prevState: prev });
    },
    [syncStoreToCloud]
  );

  const commitStoreConfirmed = useCallback(
    async (
      updater: (prev: ClubStoreState) => ClubStoreState,
      includeFinance = false,
      syncOptions?: { runHeavyRepairs?: boolean; skipNormalization?: boolean }
    ): Promise<PublicPublishResult> => {
      const prev = storeRef.current;
      const next = updater(prev);
      storeRef.current = next;
      setStore(next);
      lastLocalEditedAtRef.current = new Date().toISOString();
      return syncStoreToCloud(next, includeFinance, true, {
        prevState: prev,
        runHeavyRepairs: syncOptions?.runHeavyRepairs,
        skipNormalization: syncOptions?.skipNormalization,
      });
    },
    [syncStoreToCloud]
  );

  const commitSumulaStore = useCallback(
    async (
      updater: (prev: ClubStoreState) => ClubStoreState,
      showFeedback = false
    ): Promise<PublicPublishResult> => {
      setSumulaSyncStatus({ status: 'saving' });
      const prev = storeRef.current;
      const next = updater(prev);
      storeRef.current = next;
      setStore(next);
      lastLocalEditedAtRef.current = new Date().toISOString();
      const pubRes = await syncStoreToCloud(next, false, showFeedback, { prevState: prev });
      if (pubRes.ok) {
        setSumulaSyncStatus({
          status: 'saved',
          timeLabel: formatTimeHHMM(pubRes.updatedAt || new Date().toISOString()),
        });
      } else {
        markPendingPublicPublish(true);
        setSumulaSyncStatus({
          status: 'error',
          errorMessage: pubRes.message,
        });
      }
      return pubRes;
    },
    [syncStoreToCloud, markPendingPublicPublish]
  );

  const handlePublishClassificacaoOficial = useCallback(async () => {
    if (!isDiretoriaAtivaRef.current) {
      return {
        ok: false,
        message: 'Somente a Diretoria pode publicar a Classificação Oficial.',
      };
    }
    const pubRes = await syncStoreToCloud(storeRef.current, false, true);
    if (pubRes.ok) {
      setSumulaSyncStatus((prev) =>
        prev.status === 'idle'
          ? prev
          : {
              status: 'saved',
              timeLabel: formatTimeHHMM(pubRes.updatedAt || new Date().toISOString()),
            }
      );
    } else {
      setSumulaSyncStatus((prev) =>
        prev.status === 'idle'
          ? prev
          : { status: 'error', errorMessage: pubRes.message }
      );
    }
    return pubRes;
  }, [syncStoreToCloud]);

  const handleSaveTabelaOficial = useCallback(
    async (items: ClassificacaoImportadaItem[] | null): Promise<PublicPublishResult> => {
      if (!isDiretoriaAtivaRef.current) {
        return {
          ok: false,
          message: 'Ative o Acesso Diretoria para editar a Tabela Oficial.',
        };
      }
      return commitStoreConfirmed((prev) => ({
        ...prev,
        classificacaoImportada: items,
      }));
    },
    [commitStoreConfirmed]
  );

  const handleRepararTudo = useCallback(async (): Promise<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null> => {
    if (!isDiretoriaAtivaRef.current) return null;
    downloadStoreBackupJson(storeRef.current, 'baba_antes_reparar_tudo');
    const repair = executarReparoCompletoState(storeRef.current);
    const publishRes = await commitStoreConfirmed(() => repair.nextState, true, {
      runHeavyRepairs: true,
    });
    if (publishRes.ok) {
      triggerPublishedGreenBanner(
        publishRes.updatedAt,
        publishRes.sizeKb,
        publishRes.totalMs,
        `Reparo completo aplicado! Times: ${repair.after.timesCount}, Jogos: ${repair.after.jogosCount}, Jogadores: ${repair.after.jogadoresValidosCount}`
      );
    }
    return { repair, publishRes };
  }, [commitStoreConfirmed, triggerPublishedGreenBanner]);

  const handleNavigateAtualizacaoDestino = useCallback((destino: AtualizacaoDestino) => {
    if (
      (destino.clubeSubTab === 'notasBaba' || destino.campSubTab === 'notasCapitaes') &&
      !isDiretoriaAtivaRef.current
    ) {
      setLoginModalHint('direcao');
      setLoginModalNotice(null);
      setLoginModalOpen(true);
      return;
    }
    if (
      (destino.tab === 'inicio' || destino.tab === 'clube' || destino.tab === 'pagamentos') &&
      !hasExplicitSession
    ) {
      setLoginModalHint('associado');
      setLoginModalNotice('Escolha seu nome para continuar como Associado');
      setLoginModalOpen(true);
      return;
    }
    setActiveTab(destino.tab);
    if (destino.campSubTab) {
      setCampSubTab(destino.campSubTab);
    }
    if (destino.clubeSubTab) {
      setClubeSubTab(destino.clubeSubTab);
    }
    if (destino.openSimulador) {
      setSimuladorTriggerKey((k) => k + 1);
    }
    if (destino.openBabaRapido && isYuriRef.current) {
      setBabaRapidoEditingEvent(null);
      setBabaRapidoOpen(true);
    }
  }, [hasExplicitSession]);

  const handleAssignApelidoAssociado = useCallback(
    (associadoId: string, novoApelido: string) => {
      if (!isDiretoriaAtivaRef.current) return;
      commitStore(
        (prev) => ({
          ...prev,
          associados: prev.associados.map((a) =>
            a.id === associadoId ? { ...a, ...atribuirApelidoSemDuplicar(a, novoApelido) } : a
          ),
        }),
        true
      );
    },
    [commitStore]
  );

  const handleGenerateInviteLinkForAssociado = useCallback(
    (associadoId: string): string => {
      const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();
      if (isDiretoriaAtivaRef.current) {
        commitStore(
          (prev) => ({
            ...prev,
            associados: prev.associados.map((a) =>
              a.id === associadoId
                ? { ...a, conviteToken: token, conviteGeradoEm: nowIso }
                : a
            ),
          }),
          true
        );
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      return `${origin}/?convitePerfil=${encodeURIComponent(associadoId)}&token=${encodeURIComponent(token)}`;
    },
    [commitStore]
  );

  const handleCreateAssociadoWithInvite = useCallback(
    async (params: {
      nome: string;
      ehGoleiro?: boolean;
      apelido?: string;
    }): Promise<{ associado: Associado; inviteUrl: string }> => {
      const cleanNome = params.nome.trim();
      const cleanApelido = (params.apelido || cleanNome).trim();
      const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();
      const newAssoc: Associado = {
        id: `assoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome: cleanNome,
        apelido: cleanApelido,
        apelidos: cleanApelido !== cleanNome ? [cleanApelido] : [],
        apelidosHistoricos: cleanApelido !== cleanNome ? [cleanApelido] : [],
        telefone: '',
        email: '',
        posicao: params.ehGoleiro ? 'Goleiro' : 'Linha',
        perfil: 'visitante',
        ehAssociadoOficial: false,
        cargoDirecao: 'Visitante / Convidado',
        ehGoleiro: Boolean(params.ehGoleiro),
        ehCapitao: false,
        status: 'ativo',
        aprovado: true,
        dataEntrada: nowIso.slice(0, 10),
        conviteToken: token,
        conviteGeradoEm: nowIso,
      };
      commitStore(
        (prev) => ({
          ...prev,
          associados: [newAssoc, ...prev.associados],
        }),
        true
      );
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const inviteUrl = `${origin}/?convitePerfil=${encodeURIComponent(newAssoc.id)}&token=${encodeURIComponent(token)}`;
      await copiarTextoSeguro(inviteUrl);
      return { associado: newAssoc, inviteUrl };
    },
    [commitStore]
  );

  const handleRefreshPublicState = useCallback(async () => {
    setRefreshingServer(true);
    try {
      const res = await forceFetchPublicStateFromServer();
      if (res.ok && res.payload) {
        const serverTs = res.updatedAt || new Date().toISOString();
        setLastServerUpdatedIso(serverTs);
        applyRemotePublicPayload(
          res.payload,
          serverTs,
          { fromCache: false, revision: res.revision },
          !isDiretoriaAtivaRef.current || !hasPendingPublicPublishRef.current
        );
        setHasNewerServerData(false);
        return {
          ok: true,
          message: 'Classificação oficial atualizada direto do servidor.',
        };
      }
      return {
        ok: false,
        message: res.message || 'Não foi possível atualizar do servidor.',
      };
    } finally {
      setRefreshingServer(false);
    }
  }, [applyRemotePublicPayload]);

  // Verifica periodicamente se há dados mais novos no servidor (revision / updatedAt)
  useEffect(() => {
    const checkServerFreshness = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!navigator.onLine) return;
      const meta = await fetchPublicServerMetadata();
      if (!meta.ok) return;
      const revAhead =
        typeof meta.revision === 'number' &&
        meta.revision > lastKnownServerRevisionRef.current;
      const timeAhead =
        Boolean(meta.updatedAt) &&
        Boolean(lastAppliedServerUpdatedAtRef.current) &&
        Date.parse(meta.updatedAt!) > Date.parse(lastAppliedServerUpdatedAtRef.current!);
      if (revAhead || timeAhead) {
        setHasNewerServerData(true);
      }
    };
    const intervalId = window.setInterval(checkServerFreshness, 45000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Auto-refresh debounced quando o aparelho retorna ao app ou recupera conexão
  useEffect(() => {
    const tryRefreshFromServer = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!navigator.onLine) return;
      const now = Date.now();
      if (now - lastVisibilityRefreshRef.current < 5000) return;
      lastVisibilityRefreshRef.current = now;
      void handleRefreshPublicState();
    };
    window.addEventListener('online', tryRefreshFromServer);
    document.addEventListener('visibilitychange', tryRefreshFromServer);
    return () => {
      window.removeEventListener('online', tryRefreshFromServer);
      document.removeEventListener('visibilitychange', tryRefreshFromServer);
    };
  }, [handleRefreshPublicState]);

  const openBabaRapido = useCallback((editEvento?: EventoPontuacao) => {
    setBabaRapidoEditingEvent(editEvento ?? null);
    setBabaRapidoOpen(true);
  }, []);

  const handleSaveBabaRapido = useCallback(
    async ({
      evento,
      novosAssociados,
    }: {
      evento: EventoPontuacao;
      novosAssociados: Associado[];
    }): Promise<{ ok: boolean; queued?: boolean; error?: string }> => {
      if (!isYuri) {
        return {
          ok: false,
          error: 'Somente o Presidente (Yuri) pode salvar eventos de Baba/Quadrangular.',
        };
      }
      const prev = storeRef.current;
      const existingIds = new Set(prev.associados.map((a) => a.id));
      const uniqueNovos = novosAssociados.filter((a) => !existingIds.has(a.id));
      const nextAssociados = [...uniqueNovos, ...prev.associados];
      const existingEvents = prev.eventosPontuacao || [];
      const hasEvent = existingEvents.some((ev) => ev.id === evento.id);
      const nextEventosPontuacao = hasEvent
        ? existingEvents.map((ev) => (ev.id === evento.id ? evento : ev))
        : [evento, ...existingEvents];

      const nextStore: ClubStoreState = {
        ...prev,
        associados: nextAssociados,
        eventosPontuacao: nextEventosPontuacao,
      };
      storeRef.current = nextStore;
      setStore(nextStore);

      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      const syncResult = await pushBabaRapidoSyncToFirestore(
        nextStore,
        uniqueNovos.length > 0
      );
      setPendingQueueCount(getOfflineQueueCount());
      if (!navigator.onLine) {
        setSyncStatus('offline');
      } else if (syncResult.ok) {
        setSyncStatus('live');
        setLastUpdatedLabel('agora');
      } else {
        setSyncStatus('offline');
      }
      return syncResult;
    },
    [isYuri]
  );

  // Sincroniza URL ?aoVivo=<jogoId> ao abrir/fechar súmula (sempre resolve o jogoId canônico)
  const openSumula = (jogoId: string) => {
    const canonicalId = resolveCanonicalJogoId(jogoId, store.jogos);
    const jogo = store.jogos.find((j) => j.id === canonicalId);
    if (!jogo) return;
    const mandanteOk = store.times.some((t) => t.id === jogo.timeMandanteId);
    const visitanteOk = store.times.some((t) => t.id === jogo.timeVisitanteId);
    if (!mandanteOk || !visitanteOk || jogo.timeMandanteId === jogo.timeVisitanteId) {
      const isFinalAguardando = jogo.fase === 'final' && !mandanteOk && !visitanteOk;
      setPublicSyncFeedback({
        status: 'error',
        message: isFinalAguardando
          ? 'A Grande Final ainda aguarda a definição do 1º e 2º colocados.'
          : !mandanteOk || !visitanteOk
          ? `Time não encontrado (${!mandanteOk ? jogo.timeMandanteId : jogo.timeVisitanteId}). Clique em "Reparar tudo" antes de abrir a súmula.`
          : `Confronto inválido (${jogo.timeMandanteId} × ${jogo.timeVisitanteId}). Clique em "Reparar tudo" antes de abrir a súmula.`,
      });
      return;
    }
    if (isDiretoriaAtiva && !store.sumulas.some((s) => s.jogoId === canonicalId)) {
      const presVouM = store.presencas
        .filter((p) => p.rodada === jogo.rodada && p.timeId === jogo.timeMandanteId && p.resposta === 'vou')
        .map((p) => p.associadoId);
      const presVouV = store.presencas
        .filter((p) => p.rodada === jogo.rodada && p.timeId === jogo.timeVisitanteId && p.resposta === 'vou')
        .map((p) => p.associadoId);

      const rosterM = getRosterPlayersForTeam(
        jogo.timeMandanteId,
        store.associados,
        store.elencoJogadores
      );
      const rosterV = getRosterPlayersForTeam(
        jogo.timeVisitanteId,
        store.associados,
        store.elencoJogadores
      );
      const lineupM = buildInitialLineupForSumula(
        rosterM,
        presVouM.length > 0 ? presVouM : undefined
      );
      const lineupV = buildInitialLineupForSumula(
        rosterV,
        presVouV.length > 0 ? presVouV : undefined
      );

      const novaSumula: SumulaJogo = {
        jogoId: canonicalId,
        arbitro: store.configuracoes.presidente,
        local: jogo.local || store.campeonatoAtual.localPadrao,
        dataHora: jogo.rotuloData,
        duracaoTempoMin: 10,
        periodoAtual: 'nao_iniciado',
        cronometroIniciadoEm: null,
        segundosAcumulados: 0,
        escalacaoMandanteIds: lineupM.escalacaoIds,
        escalacaoVisitanteIds: lineupV.escalacaoIds,
        titularesMandanteIds: lineupM.titularesIds,
        titularesVisitanteIds: lineupV.titularesIds,
        bancoMandanteIds: lineupM.bancoIds,
        bancoVisitanteIds: lineupV.bancoIds,
        observacoesArbitro: '',
        encerrada: jogo.status === 'finalizado',
        penaltis: [],
      };
      void commitSumulaStore((prev) => ({
        ...prev,
        sumulas: [...prev.sumulas, novaSumula],
      }));
    }

    setSumulaSyncStatus({ status: 'idle' });
    setActiveSumulaJogoId(canonicalId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('aoVivo', canonicalId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const handleCreateJogo = (
    novo: Omit<Jogo, 'id' | 'campeonatoId'>,
    abrirSumulaLimpa = false
  ) => {
    if (!isDiretoriaAtiva) return;
    if (storeRef.current.campeonatoAtual?.id === 'camp-12-libertadores-2026') {
      return;
    }
    if (
      !novo.timeMandanteId ||
      !novo.timeVisitanteId ||
      novo.timeMandanteId === novo.timeVisitanteId
    ) {
      return;
    }
    const newId = `jogo-manual-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    commitStore(
      (prev) => {
        const maxNum = prev.jogos.reduce((m, j) => Math.max(m, j.numeroJogo ?? 0), 0);
        const maxOrdemRodada = prev.jogos
          .filter((j) => j.rodada === novo.rodada)
          .reduce((m, j, idx) => Math.max(m, j.ordem ?? j.numeroJogo ?? idx + 1), 0);
        const novoJogo: Jogo = {
          ...novo,
          id: newId,
          campeonatoId: prev.campeonatoAtual.id,
          numeroJogo: novo.numeroJogo ?? maxNum + 1,
          ordem: novo.ordem ?? maxOrdemRodada + 1,
          manualExtra: true,
        };
        let nextSumulas = prev.sumulas;
        if (abrirSumulaLimpa) {
          const rosterM = getRosterPlayersForTeam(
            novoJogo.timeMandanteId,
            prev.associados,
            prev.elencoJogadores
          );
          const rosterV = getRosterPlayersForTeam(
            novoJogo.timeVisitanteId,
            prev.associados,
            prev.elencoJogadores
          );
          const lineupM = buildInitialLineupForSumula(rosterM);
          const lineupV = buildInitialLineupForSumula(rosterV);
          const novaSumula: SumulaJogo = {
            jogoId: newId,
            arbitro: prev.configuracoes.presidente,
            local: novoJogo.local || prev.campeonatoAtual.localPadrao,
            dataHora: novoJogo.rotuloData,
            duracaoTempoMin: 10,
            periodoAtual: 'nao_iniciado',
            cronometroIniciadoEm: null,
            segundosAcumulados: 0,
            escalacaoMandanteIds: lineupM.escalacaoIds,
            escalacaoVisitanteIds: lineupV.escalacaoIds,
            titularesMandanteIds: lineupM.titularesIds,
            titularesVisitanteIds: lineupV.titularesIds,
            bancoMandanteIds: lineupM.bancoIds,
            bancoVisitanteIds: lineupV.bancoIds,
            observacoesArbitro: '',
            encerrada: false,
            penaltis: [],
          };
          nextSumulas = [...prev.sumulas, novaSumula];
        }
        return {
          ...prev,
          classificacaoImportada: null,
          jogos: ordenarJogos([...prev.jogos, novoJogo]),
          sumulas: nextSumulas,
        };
      },
      false,
      true
    );
    if (abrirSumulaLimpa) {
      setSumulaSyncStatus({ status: 'idle' });
      setActiveSumulaJogoId(newId);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('aoVivo', newId);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore
      }
    }
  };

  const handleDeleteJogo = (jogoId: string) => {
    if (!isDiretoriaAtiva) return;
    commitStore(
      (prev) => {
        const target = prev.jogos.find((j) => j.id === jogoId);
        if (
          prev.campeonatoAtual?.id === 'camp-12-libertadores-2026' &&
          target &&
          target.fase !== 'final'
        ) {
          return prev;
        }
        return {
          ...prev,
          classificacaoImportada: null,
          jogos: prev.jogos.filter((j) => j.id !== jogoId),
          sumulas: prev.sumulas.filter((s) => s.jogoId !== jogoId),
          eventos: prev.eventos.filter((e) => e.jogoId !== jogoId),
          votosCraque: prev.votosCraque.filter((v) => v.jogoId !== jogoId),
        };
      },
      false,
      true
    );
  };

  const handleReorderJogos = (orderedIdsInRound: string[]) => {
    if (!isDiretoriaAtiva || orderedIdsInRound.length === 0) return;
    const orderMap = new Map(orderedIdsInRound.map((id, idx) => [id, idx + 1]));
    commitStore(
      (prev) => ({
        ...prev,
        jogos: ordenarJogos(
          prev.jogos.map((j) =>
            orderMap.has(j.id) ? { ...j, ordem: orderMap.get(j.id)! } : j
          )
        ),
      }),
      false,
      true
    );
  };

  const closeSumula = (skipRelease = false) => {
    const closingId = activeSumulaJogoId;
    if (!skipRelease && closingId && isDiretoriaAtivaRef.current) {
      const curSum = storeRef.current.sumulas.find((s) => s.jogoId === closingId);
      const myDeviceId = getSumulaDeviceId();
      if (curSum && !curSum.encerrada && curSum.operadorDispositivoId === myDeviceId) {
        void commitSumulaStore((prev) => ({
          ...prev,
          sumulas: prev.sumulas.map((s) =>
            s.jogoId === closingId
              ? {
                  ...s,
                  operadorNome: undefined,
                  operadorDispositivoId: undefined,
                  operadorAtivoEm: null,
                }
              : s
          ),
        }));
      }
    }
    setActiveSumulaJogoId(null);
    setSumulaSyncStatus({ status: 'idle' });
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('aoVivo');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const handleResetOrSetUserPassword = async (params: {
    associadoId: string;
    novaSenha?: string;
    resetToDefault?: boolean;
    senhaAtual?: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const isSelf = Boolean(loggedAssociado && loggedAssociado.id === params.associadoId);
    if (!isDiretoriaAtivaRef.current && !isSelf) {
      return {
        ok: false,
        message: 'Sem permissão para alterar a senha de outro usuário.',
      };
    }

    const targetAssoc = storeRef.current.associados.find((a) => a.id === params.associadoId);
    const targetName = targetAssoc?.apelido || targetAssoc?.nome || params.associadoId;
    const currentCred = credenciaisAcessoRef.current[params.associadoId];
    const currentEffectiveHash =
      currentCred?.senhaHash || targetAssoc?.senhaHash || DEFAULT_PASSWORD_HASH;

    let verificadoPorHash: string | undefined;
    if (!isDiretoriaAtivaRef.current) {
      if (!params.senhaAtual?.trim()) {
        return {
          ok: false,
          message: `Informe a senha atual (padrão ${SENHA_PADRAO_UNICA}).`,
        };
      }
      const typedCurrentHash = await hashSenhaCelular(params.senhaAtual.trim());
      if (typedCurrentHash !== currentEffectiveHash) {
        return { ok: false, message: 'Senha atual incorreta.' };
      }
      verificadoPorHash = typedCurrentHash;
    }

    const actorId = loggedAssociado?.id;
    const actorNome =
      loggedAssociado?.apelido || loggedAssociado?.nome || storeRef.current.configuracoes.presidente;

    let finalHash = DEFAULT_PASSWORD_HASH;
    let usaPadrao = true;

    if (params.resetToDefault) {
      const res = await resetCredencialAcessoToDefaultInFirestore({
        associadoId: params.associadoId,
        atualizadoPorId: actorId,
        atualizadoPorNome: actorNome,
        verificadoPorHash,
      });
      if (!res.ok) {
        return { ok: false, message: res.error || 'Erro ao resetar senha no Firestore.' };
      }
      finalHash = res.senhaHash;
      usaPadrao = true;
    } else {
      const cleanNova = (params.novaSenha || '').trim();
      if (cleanNova.length < 4) {
        return { ok: false, message: 'A nova senha deve ter pelo menos 4 caracteres.' };
      }
      finalHash = await hashSenhaCelular(cleanNova);
      usaPadrao = finalHash === DEFAULT_PASSWORD_HASH;
      const res = await pushCredencialAcessoToFirestore({
        associadoId: params.associadoId,
        senhaHash: finalHash,
        usaPadrao,
        atualizadoPorId: actorId,
        atualizadoPorNome: actorNome,
        verificadoPorHash,
      });
      if (!res.ok) {
        return { ok: false, message: res.error || 'Erro ao salvar senha no Firestore.' };
      }
    }

    const updatedRecord: CredencialAcessoRegistro = {
      associadoId: params.associadoId,
      senhaHash: finalHash,
      usaPadrao,
      atualizadoEm: new Date().toISOString(),
      atualizadoPorId: actorId,
      atualizadoPorNome: actorNome,
    };
    setCredenciaisAcesso((prev) => ({
      ...prev,
      [params.associadoId]: updatedRecord,
    }));

    if (isDiretoriaAtivaRef.current) {
      commitStore(
        (prev) => ({
          ...prev,
          associados: prev.associados.map((a) =>
            a.id === params.associadoId ? { ...a, senhaHash: finalHash } : a
          ),
        }),
        true
      );
    } else {
      setStore((prev) => ({
        ...prev,
        associados: prev.associados.map((a) =>
          a.id === params.associadoId ? { ...a, senhaHash: finalHash } : a
        ),
      }));
    }

    return {
      ok: true,
      message: usaPadrao
        ? `Senha de ${targetName} resetada para o padrão (${SENHA_PADRAO_UNICA}) e sincronizada em tempo real.`
        : `Nova senha de ${targetName} salva e sincronizada em tempo real.`,
    };
  };

  // Publica automaticamente resultado da rodada quando o prazo expirar naturalmente (respeita ocultação manual revelada: false)
  useEffect(() => {
    if (!isDiretoriaAtiva || !isOnline) return;

    const checkAndAutoPublishExpiredRounds = () => {
      const curr = storeRef.current;
      const now = Date.now();
      const rounds = getAllVotacaoRounds(curr);
      const nextRevelacoes = [...(curr.revelacoesRodada || [])];
      let changed = false;

      for (const rodada of rounds) {
        const prazo = curr.selecaoPrazos?.[rodada];
        const expiredByClock =
          !prazo?.encerrada &&
          Boolean(prazo?.encerraEm) &&
          !Number.isNaN(Date.parse(prazo!.encerraEm!)) &&
          Date.parse(prazo!.encerraEm!) <= now;
        const closedExplicitly = Boolean(prazo?.encerrada);
        if (!expiredByClock && !closedExplicitly) continue;

        const existingRev = nextRevelacoes.find((r) => r.rodada === rodada);
        if (existingRev && existingRev.revelada === false) {
          // Ocultada manualmente pela Direção: não republicar automaticamente
          continue;
        }

        const rVotes = (curr.votosCapitaes || []).filter((v) => v.rodada === rodada);
        if (rVotes.length === 0) continue;

        const computed = calcularResultadoSelecaoLivre({
          rodada,
          votos: rVotes,
          associados: curr.associados,
          jogos: curr.jogos,
          eventos: curr.eventos,
          sumulas: curr.sumulas,
        });

        const hasResult = Boolean(
          computed.melhorJogadorId || (computed.goleiroId && computed.linhaIds.length === 6)
        );
        if (!hasResult) continue;

        const sameAsExisting =
          existingRev &&
          existingRev.revelada === true &&
          existingRev.melhorJogadorId === computed.melhorJogadorId &&
          existingRev.goleiroId === computed.goleiroId &&
          JSON.stringify(existingRev.linhaIds) === JSON.stringify(computed.linhaIds) &&
          existingRev.melhorJogadorVotos === computed.melhorJogadorVotos;

        if (!sameAsExisting) {
          const updatedRev: RevelacaoRodada = {
            rodada,
            revelada: true,
            reveladaEm: existingRev?.reveladaEm || new Date().toISOString(),
            melhorJogadorId: computed.melhorJogadorId,
            goleiroId: computed.goleiroId,
            linhaIds: computed.linhaIds,
            linhaEscalacao: computed.linhaEscalacao,
            melhorJogadorVotos: computed.melhorJogadorVotos,
            votosPorJogador: computed.votosPorJogador,
            observacao: existingRev?.observacao,
          };
          const filtered = nextRevelacoes.filter((r) => r.rodada !== rodada);
          filtered.push(updatedRev);
          nextRevelacoes.length = 0;
          nextRevelacoes.push(...filtered);
          changed = true;
        }
      }

      if (changed) {
        const nextStore: ClubStoreState = {
          ...curr,
          revelacoesRodada: nextRevelacoes,
        };
        storeRef.current = nextStore;
        setStore(nextStore);
        void syncStoreToCloud(nextStore);
      }
    };

    checkAndAutoPublishExpiredRounds();
    const intervalId = window.setInterval(checkAndAutoPublishExpiredRounds, 15000);
    return () => window.clearInterval(intervalId);
  }, [
    isDiretoriaAtiva,
    isOnline,
    store.selecaoPrazos,
    store.votosCapitaes,
    syncStoreToCloud,
  ]);

  // Busca homenagens do mural do Memorial enviadas pelo servidor relay
  useEffect(() => {
    let active = true;
    const pullMemorialHomenagens = async () => {
      try {
        const res = await fetch('/api/memorial/homenagens');
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          homenagens?: MemorialHomenagem[];
        };
        if (!active || !data.ok || !Array.isArray(data.homenagens) || data.homenagens.length === 0) {
          return;
        }
        setStore((prev) => {
          const current = prev.memorialHomenagens || [];
          let changed = false;
          const merged = [...current];
          for (const inc of data.homenagens!) {
            const idx = merged.findIndex((h) => h.id === inc.id);
            if (idx === -1) {
              merged.push(inc);
              changed = true;
            } else {
              const incTs = Date.parse(inc.moderadoEm || inc.criadoEm) || 0;
              const curTs = Date.parse(merged[idx].moderadoEm || merged[idx].criadoEm) || 0;
              if (incTs > curTs) {
                merged[idx] = inc;
                changed = true;
              }
            }
          }
          return changed ? { ...prev, memorialHomenagens: merged } : prev;
        });
      } catch {
        // ignore
      }
    };

    void pullMemorialHomenagens();
    const id = window.setInterval(pullMemorialHomenagens, 20000);
    const onFocus = () => void pullMemorialHomenagens();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Cálculos reativos do Campeonato (suporta classificação importada do Copa Fácil até novo lançamento de súmula)
  const { linhas: classificacao, explicacoesDesempate } = useMemo(
    () =>
      calcularClassificacaoComImportada(
        store.times,
        store.jogos,
        store.eventos,
        store.sumulas,
        store.classificacaoImportada
      ),
    [store.times, store.jogos, store.eventos, store.sumulas, store.classificacaoImportada]
  );

  const disciplina = useMemo(
    () =>
      calcularDisciplina(
        store.associados,
        store.jogos,
        store.eventos,
        store.disciplinaConfig
      ),
    [store.associados, store.jogos, store.eventos, store.disciplinaConfig]
  );

  const annualSuspendedPlayers = useMemo(() => {
    const assocMap = new Map(store.associados.map((a) => [a.id, a]));
    const byPlayer = new Map<
      string,
      { associado: Associado; suspensaoBabas: number; motivo: string }
    >();
    for (const proc of store.disciplinaProcessos || []) {
      if (
        proc.origem !== 'baba' ||
        proc.suspensaoStatus !== 'pendente' ||
        proc.suspensaoBabas <= 0 ||
        (proc.status === 'absolvido' && proc.suspensaoDecisao !== 'aplicada')
      ) {
        continue;
      }
      const assoc = assocMap.get(proc.associadoId);
      if (!assoc) continue;
      const existing = byPlayer.get(assoc.id);
      if (existing) {
        existing.suspensaoBabas += proc.suspensaoBabas;
      } else {
        byPlayer.set(assoc.id, {
          associado: assoc,
          suspensaoBabas: proc.suspensaoBabas,
          motivo: proc.decisaoComissao || proc.descricao,
        });
      }
    }
    return Array.from(byPlayer.values());
  }, [store.disciplinaProcessos, store.associados]);

  const annualSuspendedIds = useMemo(
    () => new Set(annualSuspendedPlayers.map((s) => s.associado.id)),
    [annualSuspendedPlayers]
  );

  // Suspensões da Súmula do Campeonato dependem EXCLUSIVAMENTE das regras e cartões do Campeonato
  const suspensosIds = useMemo(
    () => new Set(disciplina.suspensos.map((s) => s.associado.id)),
    [disciplina.suspensos]
  );

  // Contagem de títulos "Melhor da Rodada" acumulados (apenas rodadas diárias 1..49, excluindo Seleção do Campeonato rod. 50)
  const melhoresPorJogador = useMemo(
    () =>
      computeMelhoresDaRodadaPorJogador({
        jogos: store.jogos,
        revelacoesRodada: store.revelacoesRodada,
        votosCapitaes: store.votosCapitaes,
        selecaoPrazos: store.selecaoPrazos,
        associados: store.associados,
        eventos: store.eventos,
        sumulas: store.sumulas,
      }),
    [
      store.revelacoesRodada,
      store.selecaoPrazos,
      store.votosCapitaes,
      store.associados,
      store.jogos,
      store.eventos,
      store.sumulas,
    ]
  );

  const statsMap = useMemo(
    () =>
      calcularEstatisticasJogadores(
        store.associados,
        store.jogos,
        store.eventos,
        store.sumulas,
        store.gols,
        melhoresPorJogador
      ),
    [store.associados, store.jogos, store.eventos, store.sumulas, store.gols, melhoresPorJogador]
  );

  const competenciaAtiva = useMemo(
    () => store.competencias.find((c) => c.ativa) || store.competencias[0],
    [store.competencias]
  );

  // Handlers de domínio
  const handleNavigate = (tab: TabId, subTab?: CampeonatoSubTab) => {
    setActiveTab(tab);
    if (subTab) setCampSubTab(subTab);
  };

  const handleSaveSumula = (sumulaAtualizada: SumulaJogo) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore((prev) => {
      const exists = prev.sumulas.some((s) => s.jogoId === sumulaAtualizada.jogoId);
      const nextSumulas = exists
        ? prev.sumulas.map((s) => (s.jogoId === sumulaAtualizada.jogoId ? sumulaAtualizada : s))
        : [...prev.sumulas, sumulaAtualizada];

      const nextJogos = prev.jogos.map((j) => {
        if (j.id !== sumulaAtualizada.jogoId) return j;
        if (
          sumulaAtualizada.periodoAtual !== 'nao_iniciado' &&
          sumulaAtualizada.periodoAtual !== 'encerrado' &&
          !sumulaAtualizada.encerrada &&
          j.status !== 'adiado' &&
          j.status !== 'cancelado'
        ) {
          return { ...j, status: 'em_andamento' as const };
        }
        return j;
      });

      return {
        ...prev,
        ...(sumulaAtualizada.encerrada ? { classificacaoImportada: null } : {}),
        sumulas: nextSumulas,
        jogos: nextJogos,
      };
    });
  };

  const handleGravarESairSumula = (sumulaParaSalvar: SumulaJogo) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore(
      (prev) => {
        const exists = prev.sumulas.some((s) => s.jogoId === sumulaParaSalvar.jogoId);
        const nextSumulas = exists
          ? prev.sumulas.map((s) => (s.jogoId === sumulaParaSalvar.jogoId ? sumulaParaSalvar : s))
          : [...prev.sumulas, sumulaParaSalvar];

        const nextJogos = prev.jogos.map((j) =>
          j.id === sumulaParaSalvar.jogoId && !sumulaParaSalvar.encerrada
            ? { ...j, status: 'em_andamento' as const }
            : j
        );

        return {
          ...prev,
          ...(sumulaParaSalvar.encerrada ? { classificacaoImportada: null } : {}),
          sumulas: nextSumulas,
          jogos: nextJogos,
        };
      },
      true
    );
    closeSumula(true);
  };

  const handleDesfazerInicioSumula = (jogoId: string, sumulaResetada: SumulaJogo) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              status: 'agendado' as const,
              placarMandante: null,
              placarVisitante: null,
            }
          : j
      ),
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaResetada : s))
        : [...prev.sumulas, sumulaResetada],
    }));
  };

  const handleCancelarPartidaZero = (jogoId: string, sumulaZerada: SumulaJogo) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore(
      (prev) => ({
        ...prev,
        classificacaoImportada: null,
        eventos: prev.eventos.filter((e) => e.jogoId !== jogoId),
        votosCraque: prev.votosCraque.filter((v) => v.jogoId !== jogoId),
        jogos: prev.jogos.map((j) =>
          j.id === jogoId
            ? {
                ...j,
                status: 'agendado' as const,
                placarMandante: null,
                placarVisitante: null,
                motivoAdiamento: undefined,
                novaDataAdiamento: undefined,
              }
            : j
        ),
        sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
          ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaZerada : s))
          : [...prev.sumulas, sumulaZerada],
      }),
      true
    );
    closeSumula(true);
  };

  const handleAdiarJogo = (
    jogoId: string,
    motivo: string,
    novaData: string,
    sumulaAtualizada: SumulaJogo
  ) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore(
      (prev) => ({
        ...prev,
        classificacaoImportada: null,
        jogos: prev.jogos.map((j) =>
          j.id === jogoId
            ? {
                ...j,
                status: 'adiado' as const,
                placarMandante: null,
                placarVisitante: null,
                motivoAdiamento: motivo.trim() || undefined,
                novaDataAdiamento: novaData.trim() || undefined,
              }
            : j
        ),
        sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
          ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaAtualizada : s))
          : [...prev.sumulas, sumulaAtualizada],
      }),
      true
    );
    closeSumula(true);
  };

  const handleRestoreBaselineSumula = (
    jogoId: string,
    sumulaSnapshot: SumulaJogo,
    eventosSnapshot: JogoEvento[],
    jogoStatusSnapshot: Jogo['status']
  ) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId ? { ...j, status: jogoStatusSnapshot } : j
      ),
      eventos: [
        ...prev.eventos.filter((e) => e.jogoId !== jogoId),
        ...eventosSnapshot,
      ],
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaSnapshot : s))
        : [...prev.sumulas, sumulaSnapshot],
    }));
    closeSumula(true);
  };

  const handleAddEvento = (novo: Omit<JogoEvento, 'id' | 'criadoEm'>) => {
    if (!isDiretoriaAtiva) return;
    const curState = storeRef.current;
    const jogoRef = curState.jogos.find((j) => j.id === novo.jogoId);
    if (!jogoRef || jogoRef.timeMandanteId === jogoRef.timeVisitanteId) return;
    const mandante = curState.times.find((t) => t.id === jogoRef.timeMandanteId);
    const visitante = curState.times.find((t) => t.id === jogoRef.timeVisitanteId);
    if (
      !mandante ||
      !visitante ||
      (novo.timeId !== jogoRef.timeMandanteId && novo.timeId !== jogoRef.timeVisitanteId)
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    const evento: JogoEvento = {
      ...novo,
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      criadoEm: nowIso,
    };
    // Cartões vermelhos de Campeonato seguem exclusivamente as regras do ambiente Campeonatos
    const ehLanceDePlacar =
      evento.tipo === 'gol' ||
      evento.tipo === 'gol_contra' ||
      evento.tipo === 'penalti_marcado';
    void commitSumulaStore((prev) => ({
      ...prev,
      ...(ehLanceDePlacar ? { classificacaoImportada: null } : {}),
      eventos: [...prev.eventos, evento],
    }));
  };

  const handleDeleteEvento = (eventoId: string) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      eventos: prev.eventos.filter((e) => e.id !== eventoId),
      disciplinaProcessos: (prev.disciplinaProcessos || []).filter(
        (p) => !(p.eventoId === eventoId && p.status === 'aguardando_comissao')
      ),
    }));
  };

  const handleUndoLastEvento = (jogoId: string) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore((prev) => {
      const idx = [...prev.eventos].reverse().findIndex((e) => e.jogoId === jogoId);
      if (idx === -1) return prev;
      const realIdx = prev.eventos.length - 1 - idx;
      const removed = prev.eventos[realIdx];
      return {
        ...prev,
        classificacaoImportada: null,
        eventos: prev.eventos.filter((_, i) => i !== realIdx),
        disciplinaProcessos: removed
          ? (prev.disciplinaProcessos || []).filter(
              (p) => !(p.eventoId === removed.id && p.status === 'aguardando_comissao')
            )
          : prev.disciplinaProcessos,
      };
    });
  };

  const handleEncerrarSumula = (
    jogoId: string,
    placarMandante: number,
    placarVisitante: number,
    sumulaFinal: SumulaJogo
  ) => {
    if (!isDiretoriaAtiva) return;
    void commitSumulaStore(
      (prev) =>
        atualizarConfrontoFinalSeGruposEncerrados({
          ...prev,
          classificacaoImportada: null,
          jogos: prev.jogos.map((j) =>
            j.id === jogoId
              ? {
                  ...j,
                  placarMandante,
                  placarVisitante,
                  status: 'finalizado',
                }
              : j
          ),
          sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
            ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaFinal : s))
            : [...prev.sumulas, sumulaFinal],
        }),
      true
    );
  };

  const handleReabrirSumula = (jogoId: string) => {
    if (!isDiretoriaAtiva) return;
    const autorNome =
      loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente;
    void commitSumulaStore(
      (prev) =>
        atualizarConfrontoFinalSeGruposEncerrados({
          ...prev,
          classificacaoImportada: null,
          jogos: prev.jogos.map((j) =>
            j.id === jogoId ? { ...j, status: 'em_andamento' } : j
          ),
          sumulas: prev.sumulas.map((s) =>
            s.jogoId === jogoId
              ? {
                  ...s,
                  encerrada: false,
                  periodoAtual: s.periodoAtual === 'encerrado' ? '2T' : s.periodoAtual,
                  parada: true,
                  cronometroIniciadoEm: null,
                  cronometroAtualizadoEm: Date.now(),
                  historico: [
                    ...(s.historico ?? []),
                    {
                      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      acao: 'reabriu' as const,
                      descricao: 'Súmula reaberta pela Direção',
                      autorNome,
                      autorId: loggedAssociado?.id,
                      dataHora: new Date().toISOString(),
                    },
                  ].slice(-60),
                }
              : s
          ),
        }),
      true
    );
  };

  const handleUpsertCalendarEvento = (dataIso: string, payload: Omit<CalendarioEvento, 'id'>) => {
    if (!isDiretoriaAtiva) return;
    commitStore((prev) => {
      const existing = prev.calendario.find((ev) => ev.dataIso === dataIso);
      if (existing) {
        return {
          ...prev,
          calendario: prev.calendario.map((ev) =>
            ev.dataIso === dataIso ? { ...ev, ...payload } : ev
          ),
        };
      }
      return {
        ...prev,
        calendario: [...prev.calendario, { ...payload, id: `cal-${dataIso}` }],
      };
    });
  };

  const handleRegisterPendenteAssociado = async (payload: {
    nome: string;
    apelido: string;
    telefone: string;
    posicao: Associado['posicao'];
  }): Promise<{ ok: boolean; message: string }> => {
    const nome = payload.nome.trim();
    if (nome.length < 2) {
      return { ok: false, message: 'Informe seu nome completo.' };
    }
    const apelido = payload.apelido.trim() || nome.split(/\s+/)[0] || nome;
    const telefone = normalizarCelular(payload.telefone || '');
    let novoId = `assoc-pend-${Date.now()}`;
    try {
      const res = await fetch('/api/associados/pendentes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome,
          apelido,
          posicao: payload.posicao,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { pendente?: { id?: string } };
        if (json?.pendente?.id) {
          novoId = json.pendente.id;
        }
      }
    } catch {
      // mantém gravação local mesmo offline
    }

    const novoPendente: Associado = {
      id: novoId,
      nome,
      apelido,
      telefone,
      email: '',
      posicao: payload.posicao || 'Linha',
      ehGoleiro: payload.posicao === 'Goleiro',
      numeroCamisa: 0,
      status: 'pendente',
      statusClinico: 'ativo',
      aprovado: false,
      ehAssociadoOficial: true,
      perfil: 'associado',
      dataEntrada: getTodayIsoLocal(),
    };
    setStore((prev) => ({
      ...prev,
      associados: prev.associados.some((a) => a.id === novoPendente.id)
        ? prev.associados
        : [novoPendente, ...prev.associados],
    }));
    return {
      ok: true,
      message:
        'Solicitação enviada! A Direção vai aprovar seu nome antes de liberar seu acesso de associado.',
    };
  };

  const handleRegistrarCalendarioPresenca = (
    dataIso: string,
    associadoId: string,
    resposta: RespostaPresenca
  ) => {
    if (nivelAcesso === 'visitante') return;
    if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== associadoId)) {
      return;
    }
    const registro: CalendarioPresencaRegistro = {
      id: `${dataIso}_${associadoId}`,
      dataIso,
      associadoId,
      resposta,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => {
      const list = prev.calendarioPresencas || [];
      const exists = list.some((p) => p.id === registro.id);
      const nextList = exists
        ? list.map((p) => (p.id === registro.id ? registro : p))
        : [...list, registro];
      return { ...prev, calendarioPresencas: nextList };
    });
  };

  const handleRegistrarVotoCraque = async (
    jogoId: string,
    eleitorAssociadoId: string,
    candidatoAssociadoId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (nivelAcesso === 'visitante') {
      return { ok: false, error: 'Entre como Associado para votar no Craque.' };
    }
    if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== eleitorAssociadoId)) {
      return { ok: false, error: 'Só é permitido votar com o seu próprio cadastro.' };
    }
    const voto: VotoCraque = {
      id: `${jogoId}_${eleitorAssociadoId}`,
      jogoId,
      eleitorAssociadoId,
      candidatoAssociadoId,
      criadoEm: new Date().toISOString(),
    };
    const res = await pushVotoCraqueToFirestore(voto);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || 'Erro ao gravar voto no Firestore.',
      };
    }
    setStore((prev) => ({
      ...prev,
      votosCraque: [...prev.votosCraque.filter((v) => v.id !== voto.id), voto],
    }));
    return { ok: true };
  };

  const handleSubmitVotoCapitao = async (
    voto: VotoCapitaoRodada
  ): Promise<SubmitVoteFirestoreResult> => {
    const rawTipo = voto.eleitorTipo as string | undefined;
    const isGuestVote =
      rawTipo === 'convidado' ||
      rawTipo === 'associado' ||
      Boolean(voto.eleitorId?.startsWith('conv_')) ||
      Boolean(voto.eleitorId?.startsWith('extra-'));

    let sanitizedVote: VotoCapitaoRodada;
    if (isGuestVote) {
      if (!voto.melhorJogadorId) {
        return {
          ok: false,
          status: 'error',
          message: 'Selecione o melhor jogador antes de confirmar.',
        };
      }
      if (!store.associados.some((a) => a.id === voto.melhorJogadorId)) {
        return {
          ok: false,
          status: 'error',
          message: 'O jogador escolhido não foi encontrado no cadastro.',
        };
      }
      const resolvedEleitorId =
        (voto.eleitorId || '').trim() ||
        `conv_${(voto.capitaoAssociadoId || 'convidado').trim()}`;
      const docId = buildDirectVoteDocId(voto.rodada, resolvedEleitorId);
      sanitizedVote = {
        id: docId,
        rodada: voto.rodada,
        capitaoAssociadoId: voto.capitaoAssociadoId || resolvedEleitorId,
        eleitorId: resolvedEleitorId,
        eleitorNome: (voto.eleitorNome || 'Convidado').trim(),
        eleitorTipo: 'convidado',
        timeId: voto.timeId || '',
        melhorJogadorId: voto.melhorJogadorId,
        enviadoEm: voto.enviadoEm || new Date().toISOString(),
      };
    } else {
      const linhaIds = Array.isArray(voto.linhaIds) ? voto.linhaIds : [];
      const uniquePlayers = new Set([voto.goleiroId, ...linhaIds].filter(Boolean));
      if (
        !voto.goleiroId ||
        linhaIds.length !== 6 ||
        uniquePlayers.size !== 7 ||
        !voto.melhorJogadorId ||
        !uniquePlayers.has(voto.melhorJogadorId)
      ) {
        return {
          ok: false,
          status: 'error',
          message: 'Monte 1 goleiro + 6 jogadores de linha e escolha o melhor entre eles.',
        };
      }
      const resolvedTipo = rawTipo === 'presidente' ? 'presidente' : 'capitao';
      const resolvedEleitorId =
        (voto.eleitorId || '').trim() ||
        `${resolvedTipo === 'presidente' ? 'pres' : 'cap'}_${voto.capitaoAssociadoId}`;
      const docId = buildDirectVoteDocId(voto.rodada, resolvedEleitorId);
      sanitizedVote = {
        ...voto,
        id: docId,
        eleitorId: resolvedEleitorId,
        eleitorTipo: resolvedTipo,
        linhaIds,
        enviadoEm: voto.enviadoEm || new Date().toISOString(),
      };
    }

    const upsertVoteLocal = (saved: VotoCapitaoRodada) => {
      setStore((prev) => {
        const list = prev.votosCapitaes || [];
        const filtered = list.filter(
          (v) =>
            !(
              v.rodada === saved.rodada &&
              ((v.eleitorId && saved.eleitorId && v.eleitorId === saved.eleitorId) ||
                (v.capitaoAssociadoId &&
                  saved.capitaoAssociadoId &&
                  v.capitaoAssociadoId === saved.capitaoAssociadoId) ||
                v.id === saved.id)
            )
        );
        return {
          ...prev,
          votosCapitaes: [...filtered, saved],
        };
      });
    };

    const res = await submitVotoSelecaoToFirestore({
      voto: sanitizedVote,
      isGuest: isGuestVote,
    });

    if (res.ok && res.status === 'confirmed') {
      upsertVoteLocal(res.voto);
      return res;
    }

    if (!res.ok && res.status === 'already_voted' && res.existingVote) {
      upsertVoteLocal(res.existingVote);
      return res;
    }

    if (!res.ok && res.status === 'pending_offline') {
      const originalWait = res.waitForServerConfirm;
      return {
        ...res,
        waitForServerConfirm: async () => {
          const confirmRes = await originalWait();
          if (confirmRes.confirmed) {
            upsertVoteLocal(res.voto);
          }
          return confirmRes;
        },
      };
    }

    return res;
  };

  const handleUpdateSelecaoPrazo = (rodada: number, next: VotacaoPrazoConfig) => {
    if (!isYuri) return;
    const encerradoAgora = Boolean(
      next.encerrada || (next.encerraEm && Date.parse(next.encerraEm) <= Date.now())
    );
    const prev = storeRef.current;
    let nextRevelacoes = prev.revelacoesRodada || [];
    if (encerradoAgora) {
      const rVotes = (prev.votosCapitaes || []).filter((v) => v.rodada === rodada);
      if (rVotes.length > 0) {
        const computed = calcularResultadoSelecaoLivre({
          rodada,
          votos: rVotes,
          associados: prev.associados,
          jogos: prev.jogos,
          eventos: prev.eventos,
          sumulas: prev.sumulas,
        });
        if (
          computed.melhorJogadorId ||
          (computed.goleiroId && computed.linhaIds.length === 6)
        ) {
          const existingRev = nextRevelacoes.find((x) => x.rodada === rodada);
          const aggregatedRev: RevelacaoRodada = {
            rodada,
            revelada: next.encerrada ? true : existingRev?.revelada ?? true,
            reveladaEm: existingRev?.reveladaEm || new Date().toISOString(),
            melhorJogadorId: computed.melhorJogadorId,
            goleiroId: computed.goleiroId,
            linhaIds: computed.linhaIds,
            linhaEscalacao: computed.linhaEscalacao,
            melhorJogadorVotos: computed.melhorJogadorVotos,
            votosPorJogador: computed.votosPorJogador,
            observacao: existingRev?.observacao,
          };
          nextRevelacoes = [
            ...nextRevelacoes.filter((x) => x.rodada !== rodada),
            aggregatedRev,
          ];
        }
      }
    } else {
      // Ao reabrir prazo explicitamente, limpa ocultação manual anterior para permitir publicação ao encerrar
      nextRevelacoes = nextRevelacoes.filter((x) => !(x.rodada === rodada && x.revelada === false));
    }

    const nextStore: ClubStoreState = {
      ...prev,
      selecaoPrazos: {
        ...(prev.selecaoPrazos || {}),
        [rodada]: next,
      },
      revelacoesRodada: nextRevelacoes,
    };
    storeRef.current = nextStore;
    setStore(nextStore);
    void syncStoreToCloud(nextStore);
  };

  const handleAnnulVotoCapitao = async (
    voto: VotoCapitaoRodada,
    motivo: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isYuri) {
      return { ok: false, error: 'Apenas o Presidente pode anular votos.' };
    }
    const res = await annulVotoSelecaoByDirector({
      voto,
      anuladoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      anuladoPorUid: firebaseUser?.uid,
      motivo,
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    setStore((prev) => ({
      ...prev,
      votosCapitaes: (prev.votosCapitaes || []).filter(
        (v) =>
          !(
            v.rodada === voto.rodada &&
            (v.id === voto.id ||
              (v.eleitorId && voto.eleitorId && v.eleitorId === voto.eleitorId) ||
              (v.capitaoAssociadoId &&
                voto.capitaoAssociadoId &&
                v.capitaoAssociadoId === voto.capitaoAssociadoId))
          )
      ),
      anulacoesVoto: res.registro
        ? [res.registro, ...(prev.anulacoesVoto || [])].slice(0, 200)
        : prev.anulacoesVoto,
    }));
    void handleRefreshVotosSelecao();
    return { ok: true };
  };

  const handleMoveVotosCapitaes = async (
    votos: VotoCapitaoRodada[],
    targetRodada: number
  ): Promise<MoveVotoResult> => {
    if (!isYuri) {
      return {
        ok: false,
        movedVotes: [],
        skipped: [],
        auditRegistros: [],
        error: 'Apenas o Presidente pode mover votos entre rodadas.',
      };
    }
    const res = await moveVotosRodadaByDirector({
      votos,
      targetRodada,
      movidoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      movidoPorUid: firebaseUser?.uid,
    });
    if (!res.ok) {
      return res;
    }

    const movedEleitorSet = new Set(res.movedVotes.map((m) => m.eleitorId));
    setStore((prev) => {
      const remaining = (prev.votosCapitaes || []).filter((v) => {
        if (v.rodada !== RODADA_SELECAO_CAMPEONATO) return true;
        const safeId = (v.eleitorId || v.capitaoAssociadoId || v.id || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 96);
        return !movedEleitorSet.has(safeId);
      });
      return {
        ...prev,
        votosCapitaes: [...remaining, ...res.movedVotes],
        anulacoesVoto:
          res.auditRegistros.length > 0
            ? [...res.auditRegistros, ...(prev.anulacoesVoto || [])].slice(0, 200)
            : prev.anulacoesVoto,
      };
    });
    void handleRefreshVotosSelecao();
    return res;
  };

  const handleToggleMostrarVotosIndividuais = (rodada: number, show: boolean) => {
    if (!isYuri) return;
    commitStore((prev) => ({
      ...prev,
      mostrarVotosIndividuaisPorRodada: {
        ...(prev.mostrarVotosIndividuaisPorRodada || {}),
        [rodada]: show,
      },
    }));
  };

  const handleRevealRodada = (revelacao: RevelacaoRodada) => {
    if (!isYuri) return;
    commitStore((prev) => {
      const list = prev.revelacoesRodada || [];
      const filtered = list.filter((r) => r.rodada !== revelacao.rodada);
      return {
        ...prev,
        revelacoesRodada: [...filtered, revelacao],
      };
    });
  };

  const handleHideRevealRodada = (rodada: number) => {
    if (!isYuri) return;
    commitStore((prev) => {
      const list = prev.revelacoesRodada || [];
      const existing = list.find((r) => r.rodada === rodada);
      const hiddenEntry: RevelacaoRodada = {
        rodada,
        revelada: false,
        reveladaEm: existing?.reveladaEm || new Date().toISOString(),
        melhorJogadorId: existing?.melhorJogadorId || '',
        goleiroId: existing?.goleiroId || '',
        linhaIds: existing?.linhaIds || [],
        linhaEscalacao: existing?.linhaEscalacao,
        melhorJogadorVotos: existing?.melhorJogadorVotos,
        votosPorJogador: existing?.votosPorJogador,
        observacao: existing?.observacao,
      };
      return {
        ...prev,
        revelacoesRodada: [...list.filter((r) => r.rodada !== rodada), hiddenEntry],
      };
    });
  };

  const handleUpdateTime = (timeId: string, patch: Partial<TimeCampeonato>) => {
    if (!isDiretoriaAtiva) return;
    // Bloqueia alteração de ID ou nomeTime de clubes oficiais do Campeonato
    const { id: _ignoredId, nomeTime: _ignoredNome, ...safePatch } = patch;
    if (Object.keys(safePatch).length === 0) return;
    commitStore(
      (prev) => {
        const nextTimes = prev.times.map((t) => (t.id === timeId ? { ...t, ...safePatch } : t));
        const captainIds = new Set(
          nextTimes.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
        );
        const nextAssocs =
          'capitaoAssociadoId' in patch
            ? prev.associados.map((a) => ({
                ...a,
                ehCapitao: captainIds.has(a.id),
              }))
            : prev.associados;
        return {
          ...prev,
          times: nextTimes,
          associados: nextAssocs,
        };
      },
      false,
      true
    );
  };

  const handleSaveEscudosAndPublish = useCallback(
    async (
      payload: EscudoSavePayload
    ): Promise<{ ok: boolean; error?: string; updatedAt?: string; totalMs?: number; sizeKb?: number }> => {
      if (!isDiretoriaAtivaRef.current) {
        return {
          ok: false,
          error: 'Ative o Acesso Diretoria para alterar e publicar escudos.',
        };
      }

      // 1) Grava primeiro na coleção dedicada escudos/{timeId}; só atualiza clube_publico/main se tudo confirmar
      const batchRes = await saveEscudosBatchToFirestore({
        timesEscudos: payload.timesEscudos,
        escudosEquipes: payload.escudosEquipes,
        existingCollection: escudosCollectionRef.current,
        currentTimes: storeRef.current.times,
        currentEscudosEquipes: storeRef.current.escudosEquipes,
      });

      if (!batchRes.ok) {
        return {
          ok: false,
          error: batchRes.error || 'Falha ao salvar escudo na coleção escudos.',
        };
      }

      // Atualiza estado local da coleção de escudos imediatamente
      if (
        Object.keys(batchRes.writtenCollectionEntries).length > 0 ||
        batchRes.deletedDocIds.length > 0
      ) {
        setEscudosCollection((prev) => {
          const next = { ...prev, ...batchRes.writtenCollectionEntries };
          for (const delId of batchRes.deletedDocIds) {
            delete next[delId];
          }
          return next;
        });
      }

      // 2) Grava apenas as referências leves (escudoRef) em clube_publico/main, limpando base64 inline pesado
      const res = await commitStoreConfirmed(
        (prev) => {
          const nextTimes = prev.times.map((t) => {
            if (!Object.prototype.hasOwnProperty.call(batchRes.timeRefs, t.id)) {
              return t;
            }
            const nextRef = batchRes.timeRefs[t.id];
            const nextTeam = { ...t };
            if (nextRef) {
              nextTeam.escudoRef = nextRef;
            } else {
              delete nextTeam.escudoRef;
            }
            delete nextTeam.escudoUrl;
            return nextTeam;
          });
          const escudosChanged =
            JSON.stringify(prev.escudosEquipes || {}) !==
            JSON.stringify(batchRes.histRefs || {});
          return {
            ...prev,
            times: nextTimes,
            ...(escudosChanged ? { escudosEquipes: batchRes.histRefs } : {}),
          };
        },
        false,
        { skipNormalization: true }
      );

      if (res.ok) {
        triggerPublishedGreenBanner(
          res.updatedAt,
          res.sizeKb,
          res.totalMs,
          'Escudos salvos'
        );
        return {
          ok: true,
          updatedAt: res.updatedAt,
          totalMs: res.totalMs,
          sizeKb: res.sizeKb,
        };
      }
      return { ok: false, error: res.message };
    },
    [commitStoreConfirmed, triggerPublishedGreenBanner]
  );

  const handleToggleAusenciaDia = (
    diaChave: string,
    associadoId: string,
    ausente: boolean
  ) => {
    if (!isDiretoriaAtiva || !diaChave || !associadoId) return;
    commitStore(
      (prev) => {
        const currentMap = prev.ausenciasDia || {};
        const currentList = Array.isArray(currentMap[diaChave]) ? currentMap[diaChave] : [];
        const nextSet = new Set(currentList);
        if (ausente) {
          nextSet.add(associadoId);
        } else {
          nextSet.delete(associadoId);
        }
        return {
          ...prev,
          ausenciasDia: {
            ...currentMap,
            [diaChave]: Array.from(nextSet),
          },
        };
      },
      false,
      false
    );
  };

  const handleUpdateParticipacao = (
    competenciaId: string,
    associadoId: string,
    patch: Partial<ParticipacaoMensal>
  ) => {
    if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== associadoId)) return;
    let targetRecord: ParticipacaoMensal | null = null;
    commitStore((prev) => {
      const exists = prev.participacoesMensais.find(
        (p) => p.competenciaId === competenciaId && p.associadoId === associadoId
      );
      if (exists) {
        targetRecord = { ...exists, ...patch };
        return {
          ...prev,
          participacoesMensais: prev.participacoesMensais.map((p) =>
            p.id === exists.id ? targetRecord! : p
          ),
        };
      }
      targetRecord = {
        id: `part_${competenciaId}_${associadoId}`,
        competenciaId,
        associadoId,
        status: patch.status || 'pendente',
        ...patch,
      };
      return {
        ...prev,
        participacoesMensais: [...prev.participacoesMensais, targetRecord],
      };
    }, true);

    if (targetRecord) {
      void pushParticipacaoToFirestore(targetRecord);
    }
  };

  const handleUpdateFinanceiroConfig = (patch: Partial<FinanceiroConfig>) => {
    if (!isGestorFinanceiro) return;
    const nextCfg: FinanceiroConfig = {
      ...store.financeiroConfig,
      ...patch,
      atualizadoPor:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => ({
      ...prev,
      financeiroConfig: nextCfg,
    }));
    void pushFinanceiroConfigToFirestore(nextCfg);
  };

  const handleAddFinanceiroMovimento = (
    novo: Omit<FinanceiroMovimento, 'id' | 'criadoEm'>
  ) => {
    if (!isGestorFinanceiro) return;
    const valorNum = Number(novo.valor);
    if (!Number.isFinite(valorNum) || valorNum <= 0) return;
    const dataIso = (novo.data || getTodayIsoLocal()).slice(0, 10);
    if (isFutureDateIso(dataIso)) return;

    const record: FinanceiroMovimento = {
      ...novo,
      id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      valor: valorNum,
      data: dataIso,
      criadoPorId: novo.criadoPorId || loggedAssociado?.id,
      criadoPorNome:
        novo.criadoPorNome ||
        loggedAssociado?.apelido ||
        loggedAssociado?.nome ||
        store.configuracoes.presidente,
      criadoEm: new Date().toISOString(),
    };

    commitStore((prev) => ({
      ...prev,
      financeiroMovimentos: [record, ...(prev.financeiroMovimentos || [])],
    }));
    void pushFinanceiroMovimentoToFirestore(record);
  };

  const syncLinkedMultaPagamento = (
    pagamentos: Pagamento[],
    proc: ProcessoDisciplinarAnual
  ): Pagamento[] => {
    const targetId = proc.pagamentoMultaId || `pag-multa-${proc.id}`;
    const filtered = pagamentos.filter((p) => p.id !== targetId);
    if (!isMultaDisciplinarAtiva(proc)) {
      return filtered;
    }
    const isPaid = proc.statusMulta === 'pago';
    const pag: Pagamento = {
      id: targetId,
      associadoId: proc.associadoId,
      tipo: 'multa_disciplinar',
      referencia: `Multa disciplinar (${proc.origem === 'baba' ? 'Baba de Sábado' : 'Campeonato'})`,
      valor: Number((proc.valorMulta || 0).toFixed(2)),
      status: isPaid ? 'pago' : 'pendente',
      dataVencimento: proc.dataIso || getTodayIsoLocal(),
      dataPagamento: isPaid ? proc.dataPagamentoMulta || getTodayIsoLocal() : null,
      formaPagamento: proc.formaPagamentoMulta || 'Pix',
    };
    return [pag, ...filtered];
  };

  const handleAddProcessoDisciplinar = (
    novo: Omit<ProcessoDisciplinarAnual, 'id' | 'criadoEm'>
  ) => {
    if (!isDiretoriaAtiva) return;
    const id = `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const hasMulta = isMultaDisciplinarAtiva(novo);
    const created: ProcessoDisciplinarAnual = {
      ...novo,
      id,
      criadoEm: new Date().toISOString(),
      ...(hasMulta ? { pagamentoMultaId: `pag-multa-${id}` } : {}),
    };
    commitStore(
      (prev) => ({
        ...prev,
        disciplinaProcessos: [created, ...(prev.disciplinaProcessos || [])],
        pagamentos: isGestorFinanceiro
          ? syncLinkedMultaPagamento(prev.pagamentos, created)
          : prev.pagamentos,
      }),
      Boolean(hasMulta && isGestorFinanceiro)
    );
  };

  const handleUpdateProcessoDisciplinar = (
    id: string,
    patch: Partial<ProcessoDisciplinarAnual>
  ) => {
    if (!isDiretoriaAtiva) return;
    commitStore(
      (prev) => {
        const list = prev.disciplinaProcessos || [];
        let updatedTarget: ProcessoDisciplinarAnual | null = null;
        const nextList = list.map((p) => {
          if (p.id !== id) return p;
          const merged: ProcessoDisciplinarAnual = { ...p, ...patch };
          if (isMultaDisciplinarAtiva(merged) && !merged.pagamentoMultaId) {
            merged.pagamentoMultaId = `pag-multa-${merged.id}`;
          }
          updatedTarget = merged;
          return merged;
        });
        return {
          ...prev,
          disciplinaProcessos: nextList,
          pagamentos:
            updatedTarget && isGestorFinanceiro
              ? syncLinkedMultaPagamento(prev.pagamentos, updatedTarget)
              : prev.pagamentos,
        };
      },
      isGestorFinanceiro
    );
  };

  const handleDeleteProcessoDisciplinar = (id: string) => {
    if (!isDiretoriaAtiva) return;
    commitStore(
      (prev) => {
        const target = (prev.disciplinaProcessos || []).find((p) => p.id === id);
        const linkedPagId = target?.pagamentoMultaId || `pag-multa-${id}`;
        return {
          ...prev,
          disciplinaProcessos: (prev.disciplinaProcessos || []).filter((p) => p.id !== id),
          pagamentos: isGestorFinanceiro
            ? prev.pagamentos.filter((p) => p.id !== linkedPagId)
            : prev.pagamentos,
        };
      },
      isGestorFinanceiro
    );
  };

  const handlePayMultaDisciplinar = (
    procId: string,
    forma: FinanceiroFormaPagamento
  ) => {
    if (!isDiretoriaAtiva) return;
    const today = getTodayIsoLocal();
    commitStore(
      (prev) => {
        let updatedTarget: ProcessoDisciplinarAnual | null = null;
        const nextList = (prev.disciplinaProcessos || []).map((p) => {
          if (p.id !== procId) return p;
          const nextStatus =
            p.suspensaoStatus !== 'pendente' ? ('cumprido' as const) : p.status;
          updatedTarget = {
            ...p,
            status: nextStatus,
            statusMulta: 'pago',
            dataPagamentoMulta: today,
            formaPagamentoMulta: forma,
            pagamentoMultaId: p.pagamentoMultaId || `pag-multa-${p.id}`,
          };
          return updatedTarget;
        });
        return {
          ...prev,
          disciplinaProcessos: nextList,
          pagamentos:
            updatedTarget && isGestorFinanceiro
              ? syncLinkedMultaPagamento(prev.pagamentos, updatedTarget)
              : prev.pagamentos,
        };
      },
      isGestorFinanceiro
    );
  };

  const handleSubmitVotoEleicaoCapitao = async (
    voto: VotoEleicaoCapitao
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await submitVotoEleicaoCapitaoToFirestore(voto);
    if (res.ok) {
      setStore((prev) => {
        const list = prev.votosEleicaoCapitaes || [];
        if (list.some((item) => item.id === voto.id)) return prev;
        return { ...prev, votosEleicaoCapitaes: [voto, ...list] };
      });
    }
    return res;
  };

  const handleDeleteVotoEleicaoCapitao = async (
    votoId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isDiretoriaAtiva) {
      return { ok: false, error: 'Somente a Diretoria pode remover votos.' };
    }
    const res = await deleteVotoEleicaoCapitaoFromFirestore(votoId);
    if (res.ok) {
      setStore((prev) => ({
        ...prev,
        votosEleicaoCapitaes: (prev.votosEleicaoCapitaes || []).filter((v) => v.id !== votoId),
      }));
    }
    return res;
  };

  const handleSaveInscricao2027 = async (
    reg: InscricaoCampeonatoRegistro
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await upsertInscricao2027ToFirestore(reg);
    if (res.ok) {
      setStore((prev) => {
        const current = prev.inscricoes2027 || [];
        const exists = current.some((i) => i.id === reg.id);
        return {
          ...prev,
          inscricoes2027: exists
            ? current.map((i) => (i.id === reg.id ? reg : i))
            : [reg, ...current],
        };
      });
    }
    return res;
  };

  const handleDeleteInscricao2027 = async (
    inscId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isDiretoriaAtiva) {
      return { ok: false, error: 'Somente a Diretoria pode excluir inscrições.' };
    }
    const res = await deleteInscricao2027FromFirestore(inscId);
    if (res.ok) {
      setStore((prev) => ({
        ...prev,
        inscricoes2027: (prev.inscricoes2027 || []).filter((i) => i.id !== inscId),
      }));
    }
    return res;
  };

  const handleResetFinanceiro = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!isGestorFinanceiro) {
      return { ok: false, error: 'Somente a Diretoria pode zerar o financeiro.' };
    }
    const cleanConfig: FinanceiroConfig = {
      ...INITIAL_STATE.financeiroConfig,
      categoriasSaida:
        store.financeiroConfig.categoriasSaida?.length > 0
          ? store.financeiroConfig.categoriasSaida
          : INITIAL_STATE.financeiroConfig.categoriasSaida,
      saldoInicial: 0,
      saldoInicialData: getTodayIsoLocal(),
      mostrarCaixaEGastos: false,
      mostrarRecebimentos: false,
      mostrarNomes: false,
      atualizadoPor:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      atualizadoEm: new Date().toISOString(),
    };
    const compId = competenciaAtiva?.id || store.competencias[0]?.id || 'comp-2026-12';
    const resetParticipacoes: ParticipacaoMensal[] = store.associados
      .filter((a) => a.ehAssociadoOficial)
      .map((a) => ({
        id: `part_${compId}_${a.id}`,
        competenciaId: compId,
        associadoId: a.id,
        status: 'pendente' as const,
        dataAviso: null,
        dataPagamento: null,
      }));

    const nextStore: ClubStoreState = {
      ...storeRef.current,
      pagamentos: [],
      participacoesMensais: resetParticipacoes,
      financeiroMovimentos: [],
      financeiroConfig: cleanConfig,
      financeiroResumoPublico: undefined,
    };

    const res = await resetFinanceiroInFirestore({
      nextConfig: cleanConfig,
      resetParticipacoes,
      nextStateForPrivate: nextStore,
    });
    if (!res.ok) {
      return res;
    }

    setStore(nextStore);
    await pushPublicStateToFirestore(nextStore);
    return { ok: true };
  };

  const handleUpdateMemorial = (patch: Partial<MemorialData>) => {
    if (!isYuri) return;
    const nextMemorial: MemorialData = {
      ...store.memorial,
      ...patch,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => ({
      ...prev,
      memorial: nextMemorial,
    }));
    void pushMemorialToFirestore(nextMemorial);
  };

  const handleAddMemorialHomenagem = async (payload: {
    autorNome: string;
    mensagem: string;
  }) => {
    const cleanMsg = payload.mensagem.trim().slice(0, 280);
    if (!cleanMsg) return;
    const autorNome = (
      payload.autorNome.trim() ||
      loggedAssociado?.apelido ||
      loggedAssociado?.nome ||
      'Associado Baba da Chácara'
    ).slice(0, 120);

    if (isDiretoriaAtiva) {
      const nowIso = new Date().toISOString();
      const item: MemorialHomenagem = {
        id: `hom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        autorNome,
        autorAssociadoId: loggedAssociado?.id,
        mensagem: cleanMsg,
        dataIso: nowIso.slice(0, 10),
        status: 'aprovado',
        criadoEm: nowIso,
        moderadoPor: loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
        moderadoEm: nowIso,
      };
      commitStore((prev) => ({
        ...prev,
        memorialHomenagens: [item, ...(prev.memorialHomenagens || [])],
      }));
      void pushMemorialHomenagemToFirestore(item);
      return;
    }

    try {
      const res = await fetch('/api/memorial/homenagens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autorNome,
          autorAssociadoId: loggedAssociado?.id,
          mensagem: cleanMsg,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; homenagem?: MemorialHomenagem };
      if (res.ok && data.ok && data.homenagem) {
        const created = data.homenagem;
        setStore((prev) => ({
          ...prev,
          memorialHomenagens: [created, ...(prev.memorialHomenagens || [])],
        }));
        if (auth.currentUser) {
          void pushMemorialHomenagemToFirestore(created);
        }
        return;
      }
    } catch {
      // fallback local pendente
    }

    const nowIso = new Date().toISOString();
    const fallbackItem: MemorialHomenagem = {
      id: `hom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      autorNome,
      autorAssociadoId: loggedAssociado?.id,
      mensagem: cleanMsg,
      dataIso: nowIso.slice(0, 10),
      status: 'pendente',
      criadoEm: nowIso,
    };
    setStore((prev) => ({
      ...prev,
      memorialHomenagens: [fallbackItem, ...(prev.memorialHomenagens || [])],
    }));
  };

  const handleModerateMemorialHomenagem = (id: string, status: 'aprovado' | 'removido') => {
    if (!isDiretoriaAtiva) return;
    const nowIso = new Date().toISOString();
    const moderadoPor =
      loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente;
    let updatedItem: MemorialHomenagem | null = null;

    commitStore((prev) => {
      const nextList = (prev.memorialHomenagens || []).map((h) => {
        if (h.id !== id) return h;
        updatedItem = {
          ...h,
          status,
          moderadoPor,
          moderadoEm: nowIso,
        };
        return updatedItem;
      });
      return {
        ...prev,
        memorialHomenagens: nextList,
      };
    });

    if (updatedItem) {
      void pushMemorialHomenagemToFirestore(updatedItem);
    }
    void fetch('/api/memorial/homenagens/moderate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status, moderadoPor }),
    }).catch(() => {});
  };

  const handleTriggerPWA = async () => {
    const res = await triggerInstall();
    if (res === 'ios-guide' || res === 'unavailable') {
      setIosGuideToast(true);
      setTimeout(() => setIosGuideToast(false), 6000);
    }
  };

  const activeSumulaJogo = useMemo(() => {
    if (!activeSumulaJogoId) return null;
    const canonicalId = resolveCanonicalJogoId(activeSumulaJogoId, store.jogos);
    return store.jogos.find((j) => j.id === canonicalId) || null;
  }, [activeSumulaJogoId, store.jogos]);

  const renderNavIcon = (id: TabId, active: boolean) => {
    const cls = `w-5 h-5 ${
      active
        ? 'text-[#65A30D] dark:text-[#A3E635]'
        : 'text-slate-500 dark:text-slate-400'
    }`;
    if (id === 'inicio') return <Home className={cls} />;
    if (id === 'campeonato') return <Trophy className={cls} />;
    if (id === 'recopa') return <Award className={cls} />;
    if (id === 'calendario') return <Calendar className={cls} />;
    if (id === 'pagamentos') return <Wallet className={cls} />;
    if (id === 'atualizacoes') return <Sparkles className={cls} />;
    return <Shield className={cls} />;
  };

  return (
    <EscudosProvider
      times={store.times}
      escudosEquipes={store.escudosEquipes}
      escudosCollection={escudosCollection}
    >
    <div className="min-h-screen flex bg-[#F6F8F7] dark:bg-[#071716] text-slate-900 dark:text-slate-100">
      {/* Desktop Lean Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-[#0C2422] border-r border-slate-200 dark:border-emerald-900/60 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-emerald-900/60">
          <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
          <div className="min-w-0">
            <span className="font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-white block truncate">
              Baba da Chácara
            </span>
          </div>
        </div>

        <nav aria-label="Navegação lateral" className="flex-1 px-3 py-4 space-y-2.5 overflow-y-auto">
          {nivelAcesso !== 'visitante' && (
            <div className="p-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'baba', label: 'Baba' },
                  { id: 'campeonatos', label: 'Camp.' },
                  { id: 'recopa', label: 'RECOPA' },
                ] as Array<{ id: AmbienteApp; label: string }>
              ).map((amb) => {
                const isAmbActive =
                  amb.id === 'campeonatos'
                    ? activeTab === 'campeonato'
                    : amb.id === 'recopa'
                    ? activeTab === 'recopa'
                    : activeTab !== 'campeonato' && activeTab !== 'recopa';
                return (
                  <button
                    key={amb.id}
                    type="button"
                    onClick={() => {
                      if (amb.id === 'campeonatos') {
                        setActiveTab('campeonato');
                      } else if (amb.id === 'recopa') {
                        setActiveTab('recopa');
                      } else if (activeTab === 'campeonato' || activeTab === 'recopa') {
                        setActiveTab('inicio');
                      }
                    }}
                    className={`min-h-[34px] px-1.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer ${
                      isAmbActive
                        ? amb.id === 'recopa'
                          ? 'bg-[#D4AF37] text-[#071716]'
                          : 'bg-[#A3E635] text-[#071716]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {amb.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-1">
            {(nivelAcesso !== 'visitante'
              ? visibleNavItems.filter((item) => item.id !== 'campeonato' && item.id !== 'recopa')
              : visibleNavItems
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] border border-[#A3E635]/40'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#112E2B]'
                  }`}
                >
                  {renderNavIcon(item.id, active)}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-emerald-900/60 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-[11px] space-y-1.5">
            <div>
              <p className="font-bold text-slate-800 dark:text-white truncate">
                {!hasExplicitSession
                  ? 'Visitante'
                  : loggedAssociado
                  ? loggedAssociado.apelido || loggedAssociado.nome
                  : 'Acesso Associado'}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {!hasExplicitSession
                  ? 'Visualização pública · Sem login'
                  : nivelAcesso === 'direcao'
                  ? 'Diretoria / Súmula'
                  : 'Associado autenticado'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                hasExplicitSession ? setAuthModalOpen(true) : setLoginModalOpen(true)
              }
              className="w-full min-h-[32px] px-2.5 py-1 rounded-lg bg-[#A3E635]/15 hover:bg-[#A3E635]/25 border border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {hasExplicitSession ? (
                <span>Gerenciar acesso</span>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sou associado</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Compact Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#071716]/90 backdrop-blur-md border-b border-slate-200 dark:border-emerald-900/60">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg md:hidden shrink-0" />
              <span className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white md:hidden truncate">
                Baba da Chácara
              </span>

              {/* Indicador de Sincronização em Tempo Real */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  syncStatus === 'live'
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635]'
                    : syncStatus === 'syncing'
                    ? 'bg-amber-400/15 border-amber-400/40 text-amber-600 dark:text-amber-300'
                    : 'bg-slate-200 dark:bg-[#112E2B] border-slate-300 dark:border-emerald-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {syncStatus === 'offline' ? (
                  <WifiOff className="w-3 h-3 shrink-0" />
                ) : (
                  <Wifi className="w-3 h-3 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {syncStatus === 'live'
                    ? `Ao vivo • atualizado ${lastUpdatedLabel}`
                    : syncStatus === 'syncing'
                    ? 'Sincronizando…'
                    : `Offline${pendingQueueCount > 0 ? ` (${pendingQueueCount} na fila)` : ''}`}
                </span>
                <span className="sm:hidden">
                  {syncStatus === 'live' ? 'Ao vivo' : syncStatus === 'syncing' ? 'Sincr.' : 'Offline'}
                </span>
              </div>

              {isDiretoriaAtiva && lastPublishPerfLabel && (
                <button
                  type="button"
                  onClick={() => setDiagModalOpen(true)}
                  title="Ver detalhes das últimas 10 gravações no Firebase"
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#A3E635]/12 border border-[#A3E635]/35 text-[#65A30D] dark:text-[#A3E635] hover:bg-[#A3E635]/20 cursor-pointer"
                >
                  <span>{lastPublishPerfLabel}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!pwaInstalled && (
                <button
                  type="button"
                  onClick={handleTriggerPWA}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Instalar app</span>
                </button>
              )}

              {isYuri && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifDropdownOpen((prev) => !prev)}
                    aria-label="Notificações da votação"
                    className="relative min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    {voteNotifications.some((n) => !n.read) && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold flex items-center justify-center">
                        {voteNotifications.filter((n) => !n.read).length}
                      </span>
                    )}
                  </button>

                  {notifDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800/70 shadow-2xl z-40 overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-slate-900 dark:text-white">
                          Notificações da Votação
                        </span>
                        <div className="flex items-center gap-2">
                          {voteNotifications.some((n) => !n.read) && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoteNotifications((prev) => {
                                  const next = prev.map((n) => ({ ...n, read: true }));
                                  try {
                                    localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
                                  } catch {
                                    // ignore
                                  }
                                  return next;
                                });
                              }}
                              className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                            >
                              Marcar lidas
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotifDropdownOpen(false)}
                            aria-label="Fechar notificações"
                            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-emerald-900/40">
                        {voteNotifications.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            Nenhum voto registrado ainda.
                          </div>
                        ) : (
                          voteNotifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                setVoteNotifications((prev) => {
                                  const next = prev.map((item) =>
                                    item.id === n.id ? { ...item, read: true } : item
                                  );
                                  try {
                                    localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
                                  } catch {
                                    // ignore
                                  }
                                  return next;
                                });
                                setActiveTab('campeonato');
                                setCampSubTab('votacao');
                                setNotifDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 text-xs transition-colors cursor-pointer hover:bg-slate-50 dark:hover:bg-[#112E2B] ${
                                n.read ? 'opacity-75' : 'bg-[#A3E635]/5'
                              }`}
                            >
                              <p className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {n.message}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {new Date(n.timestampIso).toLocaleString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label="Alternar tema claro e escuro"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#A3E635]" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() =>
                  hasExplicitSession ? setAuthModalOpen(true) : setLoginModalOpen(true)
                }
                aria-label={hasExplicitSession ? 'Perfil de Acesso' : 'Sou associado'}
                title={
                  !hasExplicitSession
                    ? 'Visitante · Clique para entrar como Associado ou Direção'
                    : loggedAssociado
                    ? loggedAssociado.nome
                    : 'Associado'
                }
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  nivelAcesso === 'direcao'
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-[#65A30D] dark:text-[#A3E635]'
                    : !hasExplicitSession
                    ? 'bg-slate-100 dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 hover:border-[#A3E635]/50 hover:text-[#65A30D] dark:hover:text-[#A3E635]'
                    : 'bg-slate-100 dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                {!hasExplicitSession ? (
                  <LogIn className="w-3.5 h-3.5" />
                ) : nivelAcesso === 'direcao' ? (
                  <Unlock className="w-3.5 h-3.5" />
                ) : (
                  <UserRound className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline max-w-[165px] truncate">
                  {!hasExplicitSession
                    ? 'Sou associado'
                    : nivelAcesso === 'direcao'
                    ? loggedAssociado?.apelido || 'Diretoria'
                    : loggedAssociado?.apelido || loggedAssociado?.nome || 'Associado'}
                </span>
                {!hasExplicitSession && <span className="sm:hidden">Sou associado</span>}
              </button>

              <button
                type="button"
                onClick={() => setMaisModalOpen(true)}
                aria-label="Mais opções"
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">Mais</span>
              </button>
            </div>
          </div>
        </header>

        {/* Banner PWA de Nova Versão Disponível */}
        {pwaNeedRefresh && (
          <div className="bg-[#A3E635] text-[#071716] border-b border-lime-500 shadow">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => void updateServiceWorker(true)}
                className="flex-1 text-left inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Nova versão disponível, toque para atualizar</span>
              </button>
              <button
                type="button"
                onClick={() => setPwaNeedRefresh(false)}
                aria-label="Fechar aviso de nova versão"
                className="p-1 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Banner de mesclagem automática */}
        {mergeNoticeMsg && (
          <div className="bg-sky-600 text-white border-b border-sky-700 shadow">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs font-extrabold">
              <span className="inline-flex items-center gap-2">
                <Cloud className="w-4 h-4 shrink-0" />
                <span>{mergeNoticeMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => setMergeNoticeMsg(null)}
                aria-label="Fechar aviso de mesclagem"
                className="opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {isDiretoriaAtiva && authReady && isOnline && !hasFirestoreDiretoriaAuth && (
          <div className="bg-amber-400 text-slate-950 border-b border-amber-500 shadow">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Sessão local da Diretoria ativa — valide o PIN para sincronizar dados privados e publicar no servidor.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="min-h-[30px] px-3 py-1 rounded-lg bg-slate-950 text-amber-300 font-extrabold cursor-pointer shrink-0"
              >
                Validar PIN
              </button>
            </div>
          </div>
        )}

        {/* Banner Global Vermelho/Verde de Sincronização da Direção em TODAS as abas */}
        {isDiretoriaAtiva && (hasPendingPublicPublish || publicSyncFeedback.status === 'error') ? (
          <div className="bg-red-600 text-white border-b border-red-700 shadow-lg">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start sm:items-center gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0 mt-0.5 sm:mt-0" />
                <span className="font-extrabold leading-snug">
                  {publicSyncFeedback.status === 'error' && publicSyncFeedback.message
                    ? publicSyncFeedback.message
                    : '⚠️ Suas alterações AINDA NÃO estão publicadas para os outros aparelhos'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={repairingGlobalBanner}
                  onClick={async () => {
                    setRepairingGlobalBanner(true);
                    try {
                      await handleRepararTudo();
                    } finally {
                      setRepairingGlobalBanner(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-70 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 shadow cursor-pointer"
                >
                  {repairingGlobalBanner ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Shield className="w-4 h-4" />
                  )}
                  <span>{repairingGlobalBanner ? 'Reparando...' : 'Reparar tudo'}</span>
                </button>
                <button
                  type="button"
                  disabled={publishingGlobalBanner}
                  onClick={async () => {
                    setPublishingGlobalBanner(true);
                    try {
                      await handlePublishClassificacaoOficial();
                    } finally {
                      setPublishingGlobalBanner(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white hover:bg-amber-50 disabled:opacity-70 text-red-700 text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 shadow cursor-pointer"
                >
                  {publishingGlobalBanner ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Cloud className="w-4 h-4" />
                  )}
                  <span>
                    {publicSyncFeedback.status === 'error'
                      ? 'Tentar de novo'
                      : 'Publicar agora para todos'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          publishedGreenMsg && (
            <div className="bg-emerald-600 text-white border-b border-emerald-700 shadow">
              <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs font-extrabold">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{publishedGreenMsg}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPublishedGreenMsg(null)}
                  aria-label="Fechar aviso"
                  className="opacity-80 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )
        )}

        {isYuri && activeVoteToasts.length > 0 && (
          <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-32px)] pointer-events-none">
            {activeVoteToasts.map((toast) => (
              <div
                key={toast.id}
                className="pointer-events-auto rounded-2xl bg-[#0C2422] border border-[#A3E635]/60 text-white px-4 py-3 shadow-2xl flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold leading-snug">{toast.message}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('campeonato');
                      setCampSubTab('votacao');
                      setActiveVoteToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="text-[11px] font-bold text-[#A3E635] mt-1 cursor-pointer"
                  >
                    Abrir painel da votação →
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveVoteToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  aria-label="Fechar aviso"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {iosGuideToast && (
          <div className="max-w-6xl mx-auto w-full px-4 pt-3">
            <div className="p-3 rounded-xl bg-[#0C2422] border border-[#A3E635]/50 text-white text-xs flex items-center justify-between gap-2">
              <span>
                Para instalar no iPhone/iPad: toque em <strong>Compartilhar</strong> no Safari e depois em <strong>&quot;Adicionar à Tela de Início&quot;</strong>.
              </span>
              <button
                type="button"
                onClick={() => setIosGuideToast(false)}
                className="text-[#A3E635] font-bold cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        )}

        {associadoInativoNotice && (
          <div className="bg-amber-500 text-slate-950 border-b border-amber-600 shadow">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs font-extrabold">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{associadoInativoNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setAssociadoInativoNotice(null)}
                aria-label="Fechar aviso"
                className="opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 pb-24 md:pb-10">
          {aguardandoCargaAssociado ? (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 flex flex-col items-center justify-center text-center gap-3 shadow-sm">
              <Loader2 className="w-7 h-7 text-[#65A30D] dark:text-[#A3E635] animate-spin" />
              <div>
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Carregando perfil do Associado...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Aguarde um instante enquanto confirmamos seu cadastro no servidor.
                </p>
              </div>
            </div>
          ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              {activeTab === 'inicio' && nivelAcesso !== 'visitante' && (
                <HubInicio
                  nivelAcesso={nivelAcesso}
                  currentUser={loggedAssociado}
                  configuracoes={store.configuracoes}
                  campeonato={store.campeonatoAtual}
                  times={store.times}
                  jogos={store.jogos}
                  sumulas={store.sumulas}
                  eventos={store.eventos}
                  classificacao={classificacao}
                  associados={store.associados}
                  competenciaAtiva={competenciaAtiva}
                  participacoesMensais={
                    nivelAcesso === 'direcao'
                      ? store.participacoesMensais
                      : loggedAssociado
                      ? store.participacoesMensais.filter(
                          (p) => p.associadoId === loggedAssociado.id
                        )
                      : []
                  }
                  onNavigate={handleNavigate}
                  onNavigateClubeAssociados={() => {
                    setClubeSubTab('associados');
                    setActiveTab('clube');
                  }}
                  onNavigateClubeCapas={() => {
                    setClubeSubTab('capas');
                    setActiveTab('clube');
                  }}
                  onOpenBabaRapido={isYuri ? () => openBabaRapido() : undefined}
                  eventosPontuacao={store.eventosPontuacao || []}
                  capasConfig={store.capasConfig || INITIAL_CAPAS_CONFIG}
                  planilhaRegistros={store.capasPlanilhaRegistros || []}
                  notasResumo={notasResumoAno}
                  notasResumoAno={currentNotesYear}
                  onApproveAssociado={(id: string) => {
                    if (!isDiretoriaAtiva) return;
                    if (id.startsWith('assoc-pend-')) {
                      void fetch('/api/associados/pendentes/clear', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id }),
                      }).catch(() => {});
                    }
                    commitStore(
                      (prev) => ({
                        ...prev,
                        associados: prev.associados.map((a) =>
                          a.id === id
                            ? { ...a, status: 'ativo', aprovado: true, perfil: 'associado' }
                            : a
                        ),
                      }),
                      true
                    );
                  }}
                  onUpdateParticipacao={handleUpdateParticipacao}
                  onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      configuracoes: { ...prev.configuracoes, ...patch },
                    }));
                  }}
                  onOpenSumula={openSumula}
                  onSelectAssociado={setSelectedAssociado}
                  annualSuspendedPlayers={annualSuspendedPlayers}
                  onOpenDisciplinaAnual={() => {
                    setClubeSubTab('disciplina');
                    setActiveTab('clube');
                  }}
                  isPublicVisitor={!hasExplicitSession}
                  onOpenLogin={() => setLoginModalOpen(true)}
                  onRepararTudo={isDiretoriaAtiva ? handleRepararTudo : undefined}
                />
              )}

              {activeTab === 'campeonato' && (
                <CampeonatoAtual
                  subTab={campSubTab}
                  onChangeSubTab={setCampSubTab}
                  nivelAcesso={nivelAcesso}
                  loggedAssociado={loggedAssociado}
                  isYuri={isYuri}
                  isFirebaseAdmin={isDiretoriaAtiva}
                  hasPendingPublicPublish={hasPendingPublicPublish}
                  publicSyncFeedback={publicSyncFeedback}
                  onDismissPublicSyncFeedback={() =>
                    setPublicSyncFeedback({ status: 'idle' })
                  }
                  onPublishClassificacaoOficial={handlePublishClassificacaoOficial}
                  onRefreshPublicState={handleRefreshPublicState}
                  hasNewerServerData={hasNewerServerData}
                  refreshingServer={refreshingServer}
                  fullStore={store}
                  onApplyCleanedStore={(next) => commitStoreConfirmed(() => next, true)}
                  onRepararTudo={isDiretoriaAtiva ? handleRepararTudo : undefined}
                  votosSelecaoSyncStatus={votosSelecaoSyncStatus}
                  anulacoesVoto={store.anulacoesVoto || []}
                  campeonato={store.campeonatoAtual}
                  times={store.times}
                  jogos={store.jogos}
                  associados={store.associados}
                  elencoJogadores={store.elencoJogadores}
                  sumulas={store.sumulas}
                  eventos={store.eventos}
                  golsLegacy={store.gols}
                  votosCraque={store.votosCraque}
                  votosCapitaes={store.votosCapitaes || []}
                  revelacoesRodada={store.revelacoesRodada || []}
                  selecaoPrazos={store.selecaoPrazos || {}}
                  mostrarVotosIndividuaisPorRodada={
                    store.mostrarVotosIndividuaisPorRodada || {}
                  }
                  melhoresPorJogador={melhoresPorJogador}
                  disciplinaConfig={store.disciplinaConfig}
                  classificacao={classificacao}
                  classificacaoImportada={store.classificacaoImportada ?? null}
                  lastServerUpdatedIso={lastServerUpdatedIso}
                  campeoesHistoricos={store.campeoesHistoricos}
                  eventosPontuacao={store.eventosPontuacao || []}
                  calendarioPresencas={store.calendarioPresencas || []}
                  capasConfig={store.capasConfig || INITIAL_CAPAS_CONFIG}
                  planilhaRegistros={store.capasPlanilhaRegistros || []}
                  ausenciasDia={store.ausenciasDia || {}}
                  onToggleAusenciaDia={isDiretoriaAtiva ? handleToggleAusenciaDia : undefined}
                  explicacoesDesempate={explicacoesDesempate}
                  onUpdateCampeonato={(patch: Partial<Campeonato>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        campeonatoAtual: { ...prev.campeonatoAtual, ...patch },
                      }),
                      false,
                      true
                    );
                  }}
                  onUpdateTime={handleUpdateTime}
                  onUpdateJogo={(jogoId: string, patch: Partial<Jogo>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => {
                        const target = prev.jogos.find((j) => j.id === jogoId);
                        const isLockedCamp12Classif =
                          prev.campeonatoAtual?.id === 'camp-12-libertadores-2026' &&
                          target &&
                          target.fase !== 'final';
                        const safePatch: Partial<Jogo> = isLockedCamp12Classif
                          ? {
                              ...(patch.dataIso !== undefined ? { dataIso: patch.dataIso } : {}),
                              ...(patch.rotuloData !== undefined
                                ? { rotuloData: patch.rotuloData }
                                : {}),
                              ...(patch.horario !== undefined ? { horario: patch.horario } : {}),
                              ...(patch.local !== undefined ? { local: patch.local } : {}),
                              // A trava protege confronto/rodada/fase, mas placar e
                              // status PRECISAM salvar, senão a tabela nunca atualiza.
                              ...(patch.placarMandante !== undefined
                                ? { placarMandante: patch.placarMandante }
                                : {}),
                              ...(patch.placarVisitante !== undefined
                                ? { placarVisitante: patch.placarVisitante }
                                : {}),
                              ...(patch.status !== undefined ? { status: patch.status } : {}),
                            }
                          : patch;

                        const nextJogos = prev.jogos.map((j) =>
                          j.id === jogoId ? { ...j, ...safePatch } : j
                        );
                        const updated = nextJogos.find((j) => j.id === jogoId);
                        const shouldCloseSumula =
                          updated?.status === 'finalizado' &&
                          updated.placarMandante !== null &&
                          updated.placarVisitante !== null;
                        return atualizarConfrontoFinalSeGruposEncerrados({
                          ...prev,
                          classificacaoImportada: null,
                          jogos: nextJogos,
                          sumulas: shouldCloseSumula
                            ? prev.sumulas.map((s) =>
                                s.jogoId === jogoId
                                  ? {
                                      ...s,
                                      encerrada: true,
                                      parada: false,
                                      periodoAtual: 'encerrado',
                                      cronometroIniciadoEm: null,
                                    }
                                  : s
                              )
                            : prev.sumulas,
                        });
                      },
                      false,
                      true
                    );
                  }}
                  onBatchUpdateJogosAndCampeonato={(updates, campPatch) => {
                    if (!isDiretoriaAtiva) {
                      return Promise.resolve({
                        ok: false,
                        message: 'Somente a Direção pode publicar alterações.',
                      });
                    }
                    return commitStoreConfirmed((prev) => {
                      const patchMap = new Map(updates.map((u) => [u.jogoId, u.patch]));
                      const nextJogos =
                        updates.length > 0
                          ? prev.jogos.map((j) => {
                              const p = patchMap.get(j.id);
                              return p ? { ...j, ...p } : j;
                            })
                          : prev.jogos;
                      const finalizedIds = new Set(
                        nextJogos
                          .filter(
                            (j) =>
                              patchMap.has(j.id) &&
                              j.status === 'finalizado' &&
                              j.placarMandante !== null &&
                              j.placarVisitante !== null
                          )
                          .map((j) => j.id)
                      );
                      return atualizarConfrontoFinalSeGruposEncerrados({
                        ...prev,
                        classificacaoImportada:
                          updates.length > 0 ? null : prev.classificacaoImportada,
                        jogos: nextJogos,
                        sumulas:
                          finalizedIds.size > 0
                            ? prev.sumulas.map((s) =>
                                finalizedIds.has(s.jogoId)
                                  ? {
                                      ...s,
                                      encerrada: true,
                                      parada: false,
                                      periodoAtual: 'encerrado',
                                      cronometroIniciadoEm: null,
                                    }
                                  : s
                              )
                            : prev.sumulas,
                        campeonatoAtual: campPatch
                          ? { ...prev.campeonatoAtual, ...campPatch }
                          : prev.campeonatoAtual,
                      });
                    });
                  }}
                  onRegenerarTabela={() => {
                    if (!isDiretoriaAtiva) return;
                    if (storeRef.current.campeonatoAtual?.id === 'camp-12-libertadores-2026') {
                      return;
                    }
                    commitStore(
                      (prev) => ({
                        ...prev,
                        classificacaoImportada: null,
                        jogos: gerarTabelaTurnoReturno(prev.times, prev.campeonatoAtual.id),
                      }),
                      false,
                      true
                    );
                  }}
                  onCreateJogo={handleCreateJogo}
                  onDeleteJogo={handleDeleteJogo}
                  onReorderJogos={handleReorderJogos}
                  onOpenSumula={openSumula}
                  onUpdateDisciplinaConfig={(patch: Partial<DisciplinaConfig>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        disciplinaConfig: { ...prev.disciplinaConfig, ...patch },
                      }),
                      false,
                      true
                    );
                  }}
                  onSubmitVotoCapitao={handleSubmitVotoCapitao}
                  onRefreshVotos={handleRefreshVotosSelecao}
                  onOpenDiagnostico={isDiretoriaAtiva ? () => setDiagModalOpen(true) : undefined}
                  onUpdateSelecaoPrazo={handleUpdateSelecaoPrazo}
                  onAnnulVotoCapitao={handleAnnulVotoCapitao}
                  onMoveVotosRodada={handleMoveVotosCapitaes}
                  onToggleMostrarVotosIndividuais={handleToggleMostrarVotosIndividuais}
                  onRevealRodada={handleRevealRodada}
                  onHideRevealRodada={handleHideRevealRodada}
                  onSelectAssociado={setSelectedAssociado}
                  onOpenCopaFacil={
                    isDiretoriaAtiva
                      ? () => {
                          setCopaFacilInitialTarget('atual');
                          setCopaFacilOpen(true);
                        }
                      : undefined
                  }
                  onOpenCapasDoAno={() => {
                    setClubeSubTab('capas');
                    setActiveTab('clube');
                  }}
                  onOpenBabaRapido={isYuri ? () => openBabaRapido() : undefined}
                  onOpenDisciplinaAnual={() => {
                    setClubeSubTab('disciplina');
                    setActiveTab('clube');
                  }}
                  onSaveTabelaOficial={handleSaveTabelaOficial}
                  guestInviteContext={guestInviteContext}
                  simuladorTriggerKey={simuladorTriggerKey}
                  isPublicVisitor={!hasExplicitSession}
                  onOpenLogin={() => setLoginModalOpen(true)}
                  regulamentoCampeonato={
                    store.disciplinaRegulamentoCampeonato || INITIAL_REGULAMENTO_CAMPEONATOS_EXCLUSIVO
                  }
                  onUpdateRegulamentoCampeonato={(texto: string) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        disciplinaRegulamentoCampeonato: texto,
                      }),
                      false,
                      true
                    );
                  }}
                  eleicaoCapitaesConfig={
                    store.eleicaoCapitaesConfig || INITIAL_ELEICAO_CAPITAES_CONFIG
                  }
                  votosEleicaoCapitaes={store.votosEleicaoCapitaes || []}
                  onUpdateEleicaoCapitaesConfig={(patch: Partial<EleicaoCapitaesConfig>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        eleicaoCapitaesConfig: {
                          ...(prev.eleicaoCapitaesConfig || INITIAL_ELEICAO_CAPITAES_CONFIG),
                          ...patch,
                        },
                      }),
                      false,
                      true
                    );
                  }}
                  onSubmitVotoEleicaoCapitao={handleSubmitVotoEleicaoCapitao}
                  onDeleteVotoEleicaoCapitao={handleDeleteVotoEleicaoCapitao}
                  inscricoes2027Config={
                    store.inscricoes2027Config || INITIAL_INSCRICOES_2027_CONFIG
                  }
                  inscricoes2027={store.inscricoes2027 || []}
                  onUpdateInscricoes2027Config={(patch: Partial<InscricaoCampeonatoConfig>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        inscricoes2027Config: {
                          ...(prev.inscricoes2027Config || INITIAL_INSCRICOES_2027_CONFIG),
                          ...patch,
                        },
                      }),
                      false,
                      true
                    );
                  }}
                  onSaveInscricao2027={handleSaveInscricao2027}
                  onDeleteInscricao2027={handleDeleteInscricao2027}
                  recopas={store.recopas}
                  configuracoes={store.configuracoes}
                  onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      configuracoes: { ...prev.configuracoes, ...patch },
                    }));
                  }}
                  onAddCampeaoHistorico={(novo: Omit<CampeaoHistorico, 'id'>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      campeoesHistoricos: [
                        { ...novo, id: `hist-${Date.now()}` },
                        ...prev.campeoesHistoricos,
                      ],
                    }));
                  }}
                  onUpdateCampeaoHistorico={(id: string, patch: Partial<CampeaoHistorico>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      campeoesHistoricos: prev.campeoesHistoricos.map((c) =>
                        c.id === id ? { ...c, ...patch } : c
                      ),
                    }));
                  }}
                  onDeleteCampeaoHistorico={(id: string) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      campeoesHistoricos: prev.campeoesHistoricos.filter((c) => c.id !== id),
                    }));
                  }}
                  onAddRecopa={(nova: Omit<RecopaEdicao, 'id'>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      recopas: [{ ...nova, id: `recopa-${Date.now()}` }, ...prev.recopas],
                    }));
                  }}
                  onUpdateRecopa={(id: string, patch: Partial<RecopaEdicao>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      recopas: prev.recopas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
                    }));
                  }}
                  onOpenImportarCopaFacilHistorico={
                    isDiretoriaAtiva
                      ? (targetHistId) => {
                          setCopaFacilInitialTarget(targetHistId || '__new_hist__');
                          setCopaFacilOpen(true);
                        }
                      : undefined
                  }
                  onOpenEscudoManager={
                    isDiretoriaAtiva
                      ? (opts) =>
                          setEscudoManagerState({
                            open: true,
                            initialTab: opts?.initialTab || 'atuais',
                            focusTeamId: opts?.focusTeamId ?? null,
                          })
                      : undefined
                  }
                  disciplinaProcessos={store.disciplinaProcessos || []}
                  onUpdateProcesso={handleUpdateProcessoDisciplinar}
                  onAssignApelidoAssociado={handleAssignApelidoAssociado}
                  onCreateAssociadoWithInvite={
                    isDiretoriaAtiva ? handleCreateAssociadoWithInvite : undefined
                  }
                  onOpenRecopaAmbiente={() => setActiveTab('recopa')}
                />
              )}

              {activeTab === 'recopa' && (
                <RecopaAmbienteTab
                  nivelAcesso={nivelAcesso}
                  recopas={store.recopas}
                  campeoes={store.campeoesHistoricos}
                  associados={store.associados}
                  onAddRecopa={(nova: Omit<RecopaEdicao, 'id'>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      recopas: [{ ...nova, id: `recopa-${Date.now()}` }, ...prev.recopas],
                    }));
                  }}
                  onUpdateRecopa={(id: string, patch: Partial<RecopaEdicao>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      recopas: prev.recopas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
                    }));
                  }}
                  onAssignApelidoAssociado={handleAssignApelidoAssociado}
                  onCreateAssociadoWithInvite={
                    isDiretoriaAtiva ? handleCreateAssociadoWithInvite : undefined
                  }
                  onSelectAssociado={setSelectedAssociado}
                  onOpenMaioresCampeoes={() => {
                    setCampSubTab('historico');
                    setActiveTab('campeonato');
                  }}
                />
              )}

              {activeTab === 'calendario' && (
                <CalendarioTab
                  nivelAcesso={nivelAcesso}
                  loggedAssociado={loggedAssociado}
                  eventos={store.calendario}
                  associados={store.associados}
                  calendarioPresencas={store.calendarioPresencas || []}
                  presencaPrazos={store.presencaPrazos || {}}
                  annualSuspendedPlayers={annualSuspendedPlayers}
                  jogos={store.jogos}
                  times={store.times}
                  eventosJogo={store.eventos}
                  sumulas={store.sumulas}
                  onUpdatePresencaPrazo={(dataIso: string, next: VotacaoPrazoConfig) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      presencaPrazos: {
                        ...(prev.presencaPrazos || {}),
                        [dataIso]: next,
                      },
                    }));
                  }}
                  onUpsertEvento={handleUpsertCalendarEvento}
                  onDeleteEvento={(id: string) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      calendario: prev.calendario.filter((ev) => ev.id !== id),
                    }));
                  }}
                  onRegistrarPresencaData={handleRegistrarCalendarioPresenca}
                />
              )}

              {activeTab === 'pagamentos' && nivelAcesso !== 'visitante' && (
                <FinanceiroTab
                  nivelAcesso={nivelAcesso}
                  isYuri={isYuri}
                  isGestorFinanceiro={isGestorFinanceiro}
                  loggedAssociado={loggedAssociado}
                  configuracoes={store.configuracoes}
                  campeonatoAtual={store.campeonatoAtual}
                  associados={store.associados}
                  pagamentos={
                    isGestorFinanceiro
                      ? store.pagamentos
                      : loggedAssociado
                      ? store.pagamentos.filter((p) => p.associadoId === loggedAssociado.id)
                      : []
                  }
                  competencias={store.competencias}
                  participacoesMensais={
                    isGestorFinanceiro
                      ? store.participacoesMensais
                      : loggedAssociado
                      ? store.participacoesMensais.filter(
                          (p) => p.associadoId === loggedAssociado.id
                        )
                      : []
                  }
                  financeiroConfig={
                    isGestorFinanceiro
                      ? store.financeiroConfig
                      : { ...INITIAL_STATE.financeiroConfig, saldoInicial: 0 }
                  }
                  financeiroMovimentos={isGestorFinanceiro ? store.financeiroMovimentos : []}
                  financeiroResumoPublico={store.financeiroResumoPublico}
                  disciplinaProcessos={store.disciplinaProcessos || []}
                  onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) => {
                    if (!isDiretoriaAtiva) return;
                    commitStore((prev) => ({
                      ...prev,
                      configuracoes: { ...prev.configuracoes, ...patch },
                    }));
                  }}
                  onUpdateCompetencia={(id: string, patch: Partial<CompetenciaMensal>) => {
                    if (!isGestorFinanceiro) return;
                    commitStore((prev) => ({
                      ...prev,
                      competencias: prev.competencias.map((c) =>
                        c.id === id ? { ...c, ...patch } : c
                      ),
                    }));
                  }}
                  onUpdateParticipacao={handleUpdateParticipacao}
                  onAddPagamento={(novo: Omit<Pagamento, 'id'>) => {
                    if (!isGestorFinanceiro) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        pagamentos: [{ ...novo, id: `pag-${Date.now()}` }, ...prev.pagamentos],
                      }),
                      true
                    );
                  }}
                  onUpdatePagamento={(id: string, patch: Partial<Pagamento>) => {
                    if (!isGestorFinanceiro) return;
                    commitStore(
                      (prev) => ({
                        ...prev,
                        pagamentos: prev.pagamentos.map((p) =>
                          p.id === id ? { ...p, ...patch } : p
                        ),
                      }),
                      true
                    );
                  }}
                  onUpdateFinanceiroConfig={handleUpdateFinanceiroConfig}
                  onAddMovimento={handleAddFinanceiroMovimento}
                  onPayMultaDisciplinar={
                    isGestorFinanceiro ? handlePayMultaDisciplinar : undefined
                  }
                  onResetFinanceiro={isGestorFinanceiro ? handleResetFinanceiro : undefined}
                  onSelectAssociado={setSelectedAssociado}
                />
              )}

              {activeTab === 'clube' && nivelAcesso !== 'visitante' && (
                <div className="space-y-5">
                  {/* Banner de Acesso Rápido ao Memorial Bolt */}
                  {clubeSubTab !== 'memorial' && (
                    <button
                      type="button"
                      onClick={() => setClubeSubTab('memorial')}
                      className="w-full rounded-2xl bg-[#10161B] hover:bg-[#161F26] border border-[#C9A227]/40 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
                          <Star className="w-4 h-4 text-[#D4AF37]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-white truncate">
                            ★ Memorial · Vinícius &quot;Bolt&quot; Moreira
                          </p>
                          <p className="text-[11px] text-[#E7D494]/80 truncate">
                            Homenagem eterna, história da Copa Vinícius Moreira e mural do clube
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#D4AF37] shrink-0">
                        Abrir →
                      </span>
                    </button>
                  )}

                  {/* Sub-abas da aba Clube sem rolagem horizontal */}
                  <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-2 grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap items-stretch gap-1.5">
                    {(
                      [
                        {
                          id: 'associados',
                          label: `Associados (${
                            nivelAcesso === 'direcao'
                              ? store.associados.length
                              : store.associados.filter(isAssociadoAprovado).length
                          })`,
                          icon: Users,
                        },
                        ...(nivelAcesso === 'direcao'
                          ? ([
                              {
                                id: 'notasBaba',
                                label: 'Notas dos Jogadores',
                                icon: SlidersHorizontal,
                              },
                            ] as const)
                          : []),
                        { id: 'campeoes', label: 'Campeões', icon: Trophy },
                        { id: 'capas', label: 'Capas do ano', icon: Flame },
                        { id: 'disciplina', label: 'Disciplina Anual', icon: Scale },
                        { id: 'historia', label: 'História & Config', icon: Award },
                        { id: 'memorial', label: 'Memorial Bolt', icon: Star },
                      ] as const
                    ).map((sub) => {
                      const active = clubeSubTab === sub.id;
                      const Icon = sub.icon;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setClubeSubTab(sub.id)}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center text-center leading-tight gap-1.5 border transition-colors cursor-pointer ${
                            active
                              ? sub.id === 'memorial'
                                ? 'bg-[#C9A227] text-[#0B0F13] border-[#C9A227]'
                                : 'bg-[#A3E635] text-[#071716] border-[#A3E635] shadow-sm'
                              : 'bg-slate-50/70 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-emerald-900/60 hover:bg-slate-100 dark:hover:bg-[#112E2B] dark:hover:text-[#A3E635]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {clubeSubTab === 'notasBaba' && nivelAcesso === 'direcao' && (
                    <NotasBabaTab
                      nivelAcesso={nivelAcesso}
                      loggedAssociado={loggedAssociado}
                      associados={store.associados}
                      votosCapitaes={store.votosCapitaes || []}
                      campeonatoAno={store.campeonatoAtual.ano}
                      onSelectAssociado={setSelectedAssociado}
                    />
                  )}

                  {(clubeSubTab === 'associados' ||
                    (clubeSubTab === 'notasBaba' && nivelAcesso !== 'direcao')) && (
                    <AssociadosTab
                      nivelAcesso={nivelAcesso}
                      currentUserId={loggedAssociado?.id}
                      associados={store.associados}
                      times={store.times}
                      annualSuspendedIds={annualSuspendedIds}
                      notasResumo={notasResumoAno}
                      onAddAssociado={(novo: Omit<Associado, 'id'>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore(
                          (prev) => ({
                            ...prev,
                            associados: [
                              { ...novo, id: `assoc-${Date.now()}` },
                              ...prev.associados,
                            ],
                          }),
                          true
                        );
                      }}
                      onUpdateAssociado={(id: string, patch: Partial<Associado>) => {
                        if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== id)) {
                          return;
                        }
                        if (id.startsWith('assoc-pend-') && patch.aprovado) {
                          void fetch('/api/associados/pendentes/clear', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id }),
                          }).catch(() => {});
                        }
                        commitStore(
                          (prev) => ({
                            ...prev,
                            associados: prev.associados.map((a) =>
                              a.id === id ? { ...a, ...patch } : a
                            ),
                          }),
                          true
                        );
                      }}
                      onSelectAssociado={setSelectedAssociado}
                      onOpenBabaRapido={isYuri ? () => openBabaRapido() : undefined}
                    />
                  )}

                  {clubeSubTab === 'capas' && (
                    <CapasDoAnoTab
                      isYuri={isYuri}
                      isDirecao={isDiretoriaAtiva}
                      associados={store.associados}
                      eventosPontuacao={store.eventosPontuacao || []}
                      capasConfig={store.capasConfig || INITIAL_CAPAS_CONFIG}
                      campeonatoAtual={store.campeonatoAtual}
                      jogos={store.jogos}
                      eventos={store.eventos}
                      sumulas={store.sumulas}
                      golsLegacy={store.gols}
                      campeoesHistoricos={store.campeoesHistoricos}
                      calendarioPresencas={store.calendarioPresencas || []}
                      planilhaRegistros={store.capasPlanilhaRegistros || []}
                      capasZeroBackups={store.capasZeroBackups || []}
                      capasZeroLog={store.capasZeroLog || []}
                      championshipTimes={store.times}
                      onOpenBabaRapido={isYuri ? (ev) => openBabaRapido(ev) : undefined}
                      onSaveCapasConfig={(next: CapasConfig) => {
                        if (!isYuri) return;
                        commitStore((prev) => ({
                          ...prev,
                          capasConfig: next,
                        }));
                      }}
                      onSaveEventosPontuacao={(next: EventoPontuacao[]) => {
                        if (!isYuri) return;
                        commitStore((prev) => ({
                          ...prev,
                          eventosPontuacao: next,
                        }));
                      }}
                      onSavePlanilhaRegistros={(next: PlanilhaAnualAtletaRegistro[]) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          capasPlanilhaRegistros: next,
                        }));
                      }}
                      onZerarCapasAno={(ano: number): CapasZeroBackup | null => {
                        if (!isDiretoriaAtiva) return null;
                        const autorNome =
                          loggedAssociado?.apelido ||
                          loggedAssociado?.nome ||
                          (isYuri ? 'Yuri (Direção)' : 'Direção');
                        const { backup } = zerarPontuacaoCapasDoAno(
                          store,
                          ano,
                          autorNome
                        );
                        commitStore((prev) => zerarPontuacaoCapasDoAno(prev, ano, autorNome).nextState);
                        return backup;
                      }}
                      onRestaurarCapasAno={(backupId: string): boolean => {
                        if (!isDiretoriaAtiva) return false;
                        const autorNome =
                          loggedAssociado?.apelido ||
                          loggedAssociado?.nome ||
                          (isYuri ? 'Yuri (Direção)' : 'Direção');
                        const check = restaurarPontuacaoCapasDoAno(store, backupId, autorNome);
                        if (!check.backupRestaurado) return false;
                        commitStore((prev) =>
                          restaurarPontuacaoCapasDoAno(prev, backupId, autorNome).nextState
                        );
                        return true;
                      }}
                      onAssignApelidoAssociado={handleAssignApelidoAssociado}
                      onCreateAssociadoWithInvite={
                        isDiretoriaAtiva ? handleCreateAssociadoWithInvite : undefined
                      }
                    />
                  )}

                  {clubeSubTab === 'disciplina' && (
                    <DisciplinaAnualTab
                      nivelAcesso={nivelAcesso}
                      loggedAssociado={loggedAssociado}
                      associados={store.associados}
                      calendario={store.calendario}
                      processos={store.disciplinaProcessos || []}
                      regulamentoAnual={
                        store.disciplinaRegulamentoAnual || INITIAL_DISCIPLINA_REGULAMENTO_ANUAL
                      }
                      onUpdateRegulamento={(texto: string) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          disciplinaRegulamentoAnual: texto,
                        }));
                      }}
                      onAddProcesso={handleAddProcessoDisciplinar}
                      onUpdateProcesso={handleUpdateProcessoDisciplinar}
                      onDeleteProcesso={handleDeleteProcessoDisciplinar}
                      onPayMulta={handlePayMultaDisciplinar}
                      onSelectAssociado={setSelectedAssociado}
                    />
                  )}

                  {(clubeSubTab === 'campeoes' || clubeSubTab === 'historia') && (
                    <CampeoesHistoria
                      nivelAcesso={nivelAcesso}
                      configuracoes={store.configuracoes}
                      campeoes={store.campeoesHistoricos}
                      recopas={store.recopas}
                      associados={store.associados}
                      times={store.times}
                      campeonatoAtual={store.campeonatoAtual}
                      jogos={store.jogos}
                      eventos={store.eventos}
                      sumulas={store.sumulas}
                      onUpdateCampeonatoAtual={(patch: Partial<Campeonato>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          campeonatoAtual: { ...prev.campeonatoAtual, ...patch },
                        }));
                      }}
                      onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          configuracoes: { ...prev.configuracoes, ...patch },
                        }));
                      }}
                      onAddCampeao={(novo: Omit<CampeaoHistorico, 'id'>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: [
                            { ...novo, id: `hist-${Date.now()}` },
                            ...prev.campeoesHistoricos,
                          ],
                        }));
                      }}
                      onUpdateCampeao={(id: string, patch: Partial<CampeaoHistorico>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: prev.campeoesHistoricos.map((c) =>
                            c.id === id ? { ...c, ...patch } : c
                          ),
                        }));
                      }}
                      onDeleteCampeao={(id: string) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: prev.campeoesHistoricos.filter((c) => c.id !== id),
                        }));
                      }}
                      onAddRecopa={(nova: Omit<RecopaEdicao, 'id'>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          recopas: [{ ...nova, id: `recopa-${Date.now()}` }, ...prev.recopas],
                        }));
                      }}
                      onUpdateRecopa={(id: string, patch: Partial<RecopaEdicao>) => {
                        if (!isDiretoriaAtiva) return;
                        commitStore((prev) => ({
                          ...prev,
                          recopas: prev.recopas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
                        }));
                      }}
                      onOpenImportarCopaFacil={
                        isDiretoriaAtiva
                          ? (targetHistId) => {
                              setCopaFacilInitialTarget(targetHistId || '__new_hist__');
                              setCopaFacilOpen(true);
                            }
                          : undefined
                      }
                      onOpenEscudoManager={
                        isDiretoriaAtiva
                          ? () =>
                              setEscudoManagerState({
                                open: true,
                                initialTab: 'historicos',
                                focusTeamId: null,
                              })
                          : undefined
                      }
                      onAssignApelidoAssociado={handleAssignApelidoAssociado}
                      onCreateAssociadoWithInvite={
                        isDiretoriaAtiva ? handleCreateAssociadoWithInvite : undefined
                      }
                      onOpenRecopaAmbiente={() => setActiveTab('recopa')}
                    />
                  )}

                  {clubeSubTab === 'memorial' && (
                    <MemorialSection
                      nivelAcesso={nivelAcesso}
                      isYuri={isYuri}
                      loggedAssociado={loggedAssociado}
                      memorial={store.memorial}
                      homenagens={store.memorialHomenagens}
                      campeoesHistoricos={store.campeoesHistoricos}
                      campeonatoAtual={store.campeonatoAtual}
                      onUpdateMemorial={handleUpdateMemorial}
                      onAddHomenagem={handleAddMemorialHomenagem}
                      onModerateHomenagem={handleModerateMemorialHomenagem}
                    />
                  )}
                </div>
              )}

              {activeTab === 'atualizacoes' && (
                <AtualizacoesTab onNavigateDestino={handleNavigateAtualizacaoDestino} />
              )}
            </motion.div>
          </AnimatePresence>
          )}
        </main>

        {/* Barra de frescor do servidor & versão do app visível para todos */}
        <footer className="max-w-6xl w-full mx-auto px-3 sm:px-6 pb-20 md:pb-6 pt-2">
          <div className="rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
              <span>
                Dados do servidor de{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {formatTimeHHMM(lastServerUpdatedIso)}
                </strong>
              </span>
              <span className="opacity-60">·</span>
              <span>
                Versão do app:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {APP_BUILD_VERSION_LABEL}
                </strong>
              </span>
              {hasNewerServerData && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-400/20 border border-amber-400/50 text-amber-800 dark:text-amber-200 font-bold">
                  Há dados mais novos no servidor
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={refreshingServer}
              onClick={() => void handleRefreshPublicState()}
              className="min-h-[30px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-[#112E2B] hover:bg-[#A3E635]/20 border border-slate-200 dark:border-emerald-800/60 text-slate-800 dark:text-[#A3E635] font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {refreshingServer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
              <span>{refreshingServer ? 'Atualizando…' : 'Atualizar agora'}</span>
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Fixed Bottom Bar */}
      <nav
        aria-label="Navegação mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0C2422]/95 backdrop-blur-md border-t border-slate-200 dark:border-emerald-900/70"
      >
        <div
          className={`grid h-[62px] ${
            visibleNavItems.length >= 7
              ? 'grid-cols-7'
              : visibleNavItems.length === 6
              ? 'grid-cols-6'
              : visibleNavItems.length === 5
              ? 'grid-cols-5'
              : visibleNavItems.length === 4
              ? 'grid-cols-4'
              : visibleNavItems.length === 3
              ? 'grid-cols-3'
              : 'grid-cols-2'
          }`}
        >
          {visibleNavItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="flex flex-col items-center justify-center min-h-[44px] px-0.5 cursor-pointer"
              >
                {renderNavIcon(item.id, active)}
                <span
                  className={`${
                    visibleNavItems.length >= 7 ? 'text-[9px]' : 'text-[10px]'
                  } tracking-tight mt-1 truncate max-w-full ${
                    active
                      ? 'font-bold text-[#65A30D] dark:text-[#A3E635]'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modais Globais */}
      {activeSumulaJogo && (
        <SumulaModal
          key={activeSumulaJogo.id}
          open={Boolean(activeSumulaJogo)}
          onClose={closeSumula}
          nivelAcesso={nivelAcesso}
          isYuri={isYuri}
          loggedAssociado={loggedAssociado}
          operadorNome={
            loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente
          }
          operadorId={loggedAssociado?.id}
          campeonato={store.campeonatoAtual}
          jogo={activeSumulaJogo}
          mandante={store.times.find((t) => t.id === activeSumulaJogo.timeMandanteId)}
          visitante={store.times.find((t) => t.id === activeSumulaJogo.timeVisitanteId)}
          sumula={
            store.sumulas.find((s) => s.jogoId === activeSumulaJogo.id) || {
              jogoId: activeSumulaJogo.id,
              arbitro: store.configuracoes.presidente,
              local: activeSumulaJogo.local || store.campeonatoAtual.localPadrao,
              dataHora: activeSumulaJogo.rotuloData,
              duracaoTempoMin: 10,
              periodoAtual: 'nao_iniciado',
              cronometroIniciadoEm: null,
              segundosAcumulados: 0,
              escalacaoMandanteIds: [],
              escalacaoVisitanteIds: [],
              observacoesArbitro: '',
              encerrada: activeSumulaJogo.status === 'finalizado',
            }
          }
          eventosJogo={store.eventos.filter((e) => e.jogoId === activeSumulaJogo.id)}
          associados={store.associados}
          elencoJogadores={store.elencoJogadores}
          allTimes={store.times}
          allJogos={store.jogos}
          allSumulas={store.sumulas}
          allEventos={store.eventos}
          ausenciasDia={store.ausenciasDia || {}}
          onToggleAusenciaDia={isDiretoriaAtiva ? handleToggleAusenciaDia : undefined}
          suspensosIds={suspensosIds}
          votosJogo={store.votosCraque.filter((v) => v.jogoId === activeSumulaJogo.id)}
          onSaveSumula={handleSaveSumula}
          onGravarESair={handleGravarESairSumula}
          onDesfazerInicio={handleDesfazerInicioSumula}
          onCancelarPartidaZero={handleCancelarPartidaZero}
          onAdiarJogo={handleAdiarJogo}
          onRestoreBaseline={handleRestoreBaselineSumula}
          onAddEvento={handleAddEvento}
          onDeleteEvento={handleDeleteEvento}
          onUndoLastEvento={handleUndoLastEvento}
          onEncerrarSumula={handleEncerrarSumula}
          onReabrirSumula={handleReabrirSumula}
          onRegistrarVotoCraque={handleRegistrarVotoCraque}
          onSelectAssociado={setSelectedAssociado}
          onOpenLogin={!hasExplicitSession ? () => setLoginModalOpen(true) : undefined}
          syncStatus={sumulaSyncStatus}
          onRetrySync={handlePublishClassificacaoOficial}
          onRepararTudo={isDiretoriaAtiva ? handleRepararTudo : undefined}
          disciplinaProcessos={store.disciplinaProcessos || []}
          onUpdateProcesso={handleUpdateProcessoDisciplinar}
          onAddProcesso={handleAddProcessoDisciplinar}
        />
      )}

      <AssociadoPerfilModal
        key={selectedAssociado?.id || 'closed'}
        associado={
          selectedAssociado
            ? store.associados.find((a) => a.id === selectedAssociado.id) || selectedAssociado
            : null
        }
        onClose={() => setSelectedAssociado(null)}
        stats={selectedAssociado ? statsMap[selectedAssociado.id] : undefined}
        time={
          selectedAssociado?.timeId
            ? store.times.find((t) => t.id === selectedAssociado.timeId)
            : undefined
        }
        nivelAcesso={nivelAcesso}
        currentUserId={loggedAssociado?.id}
        campeonatoAtualRotulo={`${store.campeonatoAtual.rotuloEdicao} (${store.campeonatoAtual.tema})`}
        campeoesHistoricos={store.campeoesHistoricos}
        recopas={store.recopas}
        associados={store.associados}
        disciplinaProcessos={store.disciplinaProcessos || []}
        loggedAssociado={loggedAssociado}
        onUpdateProcesso={handleUpdateProcessoDisciplinar}
        onAddCampeaoHistorico={(novo) => {
          if (!isDiretoriaAtiva) return;
          commitStore((prev) => ({
            ...prev,
            campeoesHistoricos: [
              { ...novo, id: `hist-${Date.now()}` },
              ...prev.campeoesHistoricos,
            ],
          }));
        }}
        onUpdateCampeaoHistorico={(id, patch) => {
          if (!isDiretoriaAtiva) return;
          commitStore((prev) => ({
            ...prev,
            campeoesHistoricos: prev.campeoesHistoricos.map((c) =>
              c.id === id ? { ...c, ...patch } : c
            ),
          }));
        }}
        onAddRecopa={(nova) => {
          if (!isDiretoriaAtiva) return;
          commitStore((prev) => ({
            ...prev,
            recopas: [{ ...nova, id: `recopa-${Date.now()}` }, ...prev.recopas],
          }));
        }}
        onUpdateRecopa={(id, patch) => {
          if (!isDiretoriaAtiva) return;
          commitStore((prev) => ({
            ...prev,
            recopas: prev.recopas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          }));
        }}
        jogos={store.jogos}
        eventos={store.eventos}
        sumulas={store.sumulas}
        credenciaisAcesso={credenciaisAcesso}
        notasResumo={nivelAcesso !== 'visitante' ? notasResumoAno : null}
        notasResumoAno={currentNotesYear}
        onResetOrSetUserPassword={handleResetOrSetUserPassword}
        onGenerateInviteLink={handleGenerateInviteLinkForAssociado}
        onUpdateAssociado={(id, patch) => {
          if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== id)) return;
          if (id.startsWith('assoc-pend-') && patch.aprovado) {
            void fetch('/api/associados/pendentes/clear', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id }),
            }).catch(() => {});
          }
          commitStore(
            (prev) => ({
              ...prev,
              associados: prev.associados.map((a) => (a.id === id ? { ...a, ...patch } : a)),
            }),
            true
          );
        }}
      />

      <AuthDirecaoModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        nivelAcesso={nivelAcesso}
        hasExplicitSession={hasExplicitSession}
        onOpenLoginModal={() => setLoginModalOpen(true)}
        currentUser={loggedAssociado}
        associados={store.associados}
        credenciaisAcesso={credenciaisAcesso}
        isYuri={isYuri}
        financeiroConfig={store.financeiroConfig}
        onUpdateFinanceiroConfig={handleUpdateFinanceiroConfig}
        firebaseUser={firebaseUser}
        isFirebaseAdmin={isDiretoriaAtiva}
        onLogoutAccount={() => {
          setHasFirestoreDiretoriaAuth(false);
          setSession(null);
          setActiveTab('campeonato');
        }}
        onResetOrSetUserPassword={handleResetOrSetUserPassword}
        onUpdatePasswordHash={(associadoId, senhaHash) => {
          if (!isDiretoriaAtiva && (!loggedAssociado || loggedAssociado.id !== associadoId)) {
            return;
          }
          commitStore(
            (prev) => ({
              ...prev,
              associados: prev.associados.map((a) =>
                a.id === associadoId ? { ...a, senhaHash } : a
              ),
            }),
            true
          );
        }}
      />

      {loginModalOpen && (
        <AuthGate
          asModal
          associados={store.associados}
          credenciaisAcesso={credenciaisAcesso}
          initialProfileHint={loginModalHint || initialProfileHint}
          noticeMessage={loginModalNotice}
          onClose={() => {
            setLoginModalOpen(false);
            setLoginModalNotice(null);
            setLoginModalHint(null);
          }}
          onRegisterPendenteAssociado={handleRegisterPendenteAssociado}
          onLoginSuccess={(nextSession) => {
            const hadPromptNotice = Boolean(loginModalNotice);
            setSession(nextSession);
            setLoginModalOpen(false);
            setLoginModalNotice(null);
            setLoginModalHint(null);
            setAssociadoInativoNotice(null);
            if (nextSession.tipo === 'direcao') {
              void refreshFirestoreDiretoriaAuth(auth.currentUser);
            } else {
              setHasFirestoreDiretoriaAuth(false);
            }
            if (nextSession.tipo === 'visitante') {
              setActiveTab('campeonato');
            } else if (hadPromptNotice && nextSession.tipo === 'associado' && !guestInviteContext) {
              setActiveTab('inicio');
            }
          }}
        />
      )}

      <MaisMenuModal
        open={maisModalOpen}
        onClose={() => setMaisModalOpen(false)}
        nivelAcesso={nivelAcesso}
        hasExplicitSession={hasExplicitSession}
        store={store}
        onImportBackup={(next) => {
          if (!isDiretoriaAtiva) return;
          const hydrated = hydrateStore(next);
          commitStore(() => hydrated, true);
        }}
        onResetDemo={() => {
          if (!isDiretoriaAtiva) return;
          localStorage.removeItem(STORAGE_KEY_V2);
          localStorage.removeItem(STORAGE_KEY_V1);
          commitStore(() => INITIAL_STATE, true);
        }}
        onOpenSql={() => setSqlModalOpen(true)}
        onOpenAuth={() =>
          hasExplicitSession ? setAuthModalOpen(true) : setLoginModalOpen(true)
        }
        onOpenDiagnostico={isDiretoriaAtiva ? () => setDiagModalOpen(true) : undefined}
        onOpenMemorial={
          nivelAcesso !== 'visitante'
            ? () => {
                setClubeSubTab('memorial');
                setActiveTab('clube');
              }
            : undefined
        }
        onOpenCopaFacil={
          isDiretoriaAtiva
            ? () => {
                setCopaFacilInitialTarget('atual');
                setCopaFacilOpen(true);
              }
            : undefined
        }
        onOpenBabaRapido={isYuri ? () => openBabaRapido() : undefined}
        onTriggerPWAInstall={handleTriggerPWA}
        pwaInstalled={pwaInstalled}
        lastServerUpdatedIso={lastServerUpdatedIso}
        onRefreshPublicState={handleRefreshPublicState}
      />

      <BabaRapidoModal
        open={babaRapidoOpen}
        onClose={() => {
          setBabaRapidoOpen(false);
          setBabaRapidoEditingEvent(null);
        }}
        isYuri={isYuri}
        associados={store.associados}
        capasConfig={store.capasConfig || INITIAL_CAPAS_CONFIG}
        initialEvent={babaRapidoEditingEvent}
        onSaveDay={handleSaveBabaRapido}
      />

      <DiagnosticoFirebaseModal
        open={diagModalOpen}
        onClose={() => setDiagModalOpen(false)}
        isDirecao={isDiretoriaAtiva}
        publicStoreForRepair={store}
        onApplyRepairedStore={(next) => commitStoreConfirmed(() => next, true)}
        onRepararTudo={isDiretoriaAtiva ? handleRepararTudo : undefined}
      />

      <ImportarCopaFacilModal
        open={copaFacilOpen}
        onClose={() => setCopaFacilOpen(false)}
        nivelAcesso={nivelAcesso}
        store={store}
        hasBackup={Boolean(copaBackupStore)}
        initialTargetId={copaFacilInitialTarget}
        onApplyImport={async (nextStore) => {
          if (!isDiretoriaAtiva) {
            return {
              ok: false,
              message: 'Ative o Acesso Diretoria para salvar alterações.',
            };
          }
          setCopaBackupStore(store);
          const hydrated = hydrateStore(nextStore);
          return await commitStoreConfirmed(() => hydrated, true);
        }}
        onUndoImport={() => {
          if (!isDiretoriaAtiva || !copaBackupStore) return;
          const restored = hydrateStore(copaBackupStore);
          commitStore(() => restored, true, true);
          setCopaBackupStore(null);
        }}
      />

      <SqlSchemaModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />

      <EscudoManagerModal
        isOpen={escudoManagerState.open}
        onClose={() => setEscudoManagerState({ open: false })}
        times={store.times}
        escudosEquipes={store.escudosEquipes || {}}
        escudosCollection={escudosCollection}
        campeoesHistoricos={store.campeoesHistoricos}
        recopas={store.recopas}
        initialTab={escudoManagerState.initialTab || 'atuais'}
        focusTeamId={escudoManagerState.focusTeamId}
        onSaveAndPublish={handleSaveEscudosAndPublish}
      />
    </div>
    </EscudosProvider>
  );
}
