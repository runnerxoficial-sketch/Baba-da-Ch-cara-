import { signInAnonymously, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  Unsubscribe,
  updateDoc,
  waitForPendingWrites,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureAnonymousFirebaseAuth,
  FIREBASE_CONSOLE_GUIDE,
  getDiagnosticFirebaseInstances,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  RODADA_1_SEED_VERSION,
  RODADA_2_SYNC_VERSION,
  RODADA_3_FINAL_SYNC_VERSION,
  SUMULA_GOLS_CARTOES_SYNC_VERSION,
} from '../data/initialData';
import {
  Associado,
  ClubStoreState,
  CredencialAcessoRegistro,
  EleitorExtraRodada,
  FinanceiroConfig,
  FinanceiroMovimento,
  FinanceiroMovimentoPublicoItem,
  FinanceiroResumoPublico,
  InscricaoCampeonatoRegistro,
  Jogo,
  JogoEvento,
  MemorialData,
  MemorialHomenagem,
  NotaBabaDoc,
  NotaResumoDoc,
  NotaResumoJogador,
  Pagamento,
  ParticipacaoMensal,
  PresencaRegistro,
  SumulaJogo,
  TimeCampeonato,
  VotoAnulacaoRegistro,
  VotoCapitaoRodada,
  VotoCraque,
  VotoEleicaoCapitao,
} from '../types/club';
import {
  buildAutoEntradasEAreceber,
  calcularFluxoCaixaExtrato,
} from '../utils/financeiroHelpers';
import {
  DEFAULT_PASSWORD_HASH,
  hashSenhaCelular,
  isDiretoriaId,
  SENHA_PADRAO_UNICA,
} from '../utils/phoneAuth';
import {
  buildNotasResumoMediasMap,
  sanitizeNotasBabaMap,
  sanitizeNotasCapitaoMap,
  sanitizeNotasResumoMediasMap,
} from '../utils/notasJogadores';
import {
  hasMinimumRosterIntegrity,
  normalizarIdsDeTimes,
  reconciliarRodada3EFinal,
} from '../utils/rosterRepair';
import {
  calcularClassificacaoComImportada,
  chaveCanonicaJogo,
  getRodadasCampeonato,
  limparJogosDuplicadosState,
  ordenarJogos,
} from '../utils/tournamentEngine';
import {
  isEscudoRefString,
  MAX_ESCUDO_DOC_BYTES,
  sanitizeStoredEscudoUrl,
  toEscudoDocId,
} from '../utils/teamEscudos';

export const MAX_PUBLIC_DOC_KB = 900;
const PUBLIC_DOC_PATH = 'clube_publico/main';
const PRIVATE_DOC_PATH = 'clube_privado/finance';
const QUEUE_STORAGE_KEY = 'baba_offline_queue_v1';
const ADMIN_CHECK_CACHE_KEY = 'baba_admin_verified_uid';

export interface OfflineMutation {
  id: string;
  kind:
    | 'public_state'
    | 'private_finance'
    | 'presenca'
    | 'participacao'
    | 'financeiro_config'
    | 'financeiro_movimento'
    | 'memorial'
    | 'memorial_homenagem';
  docId: string;
  data: Record<string, unknown>;
  createdAt: string;
}

function readOfflineQueue(): OfflineMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(queue: OfflineMutation[]): void {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue.slice(-40)));
  } catch {
    // Ignora cota
  }
}

export function enqueueOfflineMutation(
  mutation: Omit<OfflineMutation, 'id' | 'createdAt'>
): number {
  const queue = readOfflineQueue();
  const filtered = queue.filter(
    (item) => !(item.kind === mutation.kind && item.docId === mutation.docId)
  );
  filtered.push({
    ...mutation,
    id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  });
  writeOfflineQueue(filtered);
  return filtered.length;
}

export function getOfflineQueueCount(): number {
  return readOfflineQueue().length;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => stripUndefinedDeep(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      const cleaned = stripUndefinedDeep(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out as T;
  }
  return value;
}

const MAX_INLINE_BASE64_CHARS = 150_000;

function sanitizeLargeInlineAssets<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const isDataOrBase64 =
      value.startsWith('data:') || (/^[A-Za-z0-9+/=\s]+$/.test(value.slice(0, 128)) && !/^https?:\/\//i.test(value));
    if (isDataOrBase64 && value.length > MAX_INLINE_BASE64_CHARS) {
      return undefined as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeLargeInlineAssets(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (
        (k === 'layoutImagemDataUrl' ||
          k === 'fotoDataUrl' ||
          k === 'comprovanteDataUrl' ||
          k === 'escudoUrl') &&
        typeof v === 'string' &&
        v.length > MAX_INLINE_BASE64_CHARS &&
        !/^https?:\/\//i.test(v)
      ) {
        continue;
      }
      const cleaned = sanitizeLargeInlineAssets(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out as T;
  }
  return value;
}

export function estimateJsonSizeKb(value: unknown): number {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
    return Math.round((bytes / 1024) * 10) / 10;
  } catch {
    return 0;
  }
}

export function getPayloadFieldBreakdownKb(
  payload: Record<string, unknown>,
  topN = 5
): Array<{ key: string; kb: number }> {
  const rows: Array<{ key: string; kb: number }> = [];
  for (const [key, val] of Object.entries(payload || {})) {
    if (val === undefined) continue;
    rows.push({ key, kb: estimateJsonSizeKb(val) });
  }
  rows.sort((a, b) => b.kb - a.kb);
  return rows.slice(0, topN);
}

export function formatTopFieldsBreakdown(
  payload: Record<string, unknown>,
  topN = 5
): string {
  const top = getPayloadFieldBreakdownKb(payload, topN);
  if (top.length === 0) return '';
  return top.map((r) => `${r.key}: ${r.kb} KB`).join(', ');
}

export function buildPublicPayload(state: ClubStoreState): Record<string, unknown> {
  // Strip private PII (telefone / email / senhaHash) and oversized base64 images from public document
  const sanitizedAssociados = state.associados.map((a) => {
    const rest = { ...a };
    delete rest.senhaHash;
    const safeFoto =
      rest.fotoDataUrl &&
      rest.fotoDataUrl.length > MAX_INLINE_BASE64_CHARS &&
      !/^https?:\/\//i.test(rest.fotoDataUrl)
        ? undefined
        : rest.fotoDataUrl;
    return {
      ...rest,
      fotoDataUrl: safeFoto,
      telefone: '',
      email: '',
    };
  });

  const publicHomenagens = (state.memorialHomenagens || []).filter(
    (h) => h.status !== 'removido'
  );

  // Evita estourar o limite de 1 MB de clube_publico/main com imagem base64 grande (mantém URLs normais)
  const publicMemorial =
    state.memorial?.fotoDataUrl &&
    state.memorial.fotoDataUrl.length > MAX_INLINE_BASE64_CHARS &&
    !/^https?:\/\//i.test(state.memorial.fotoDataUrl)
      ? { ...state.memorial, fotoDataUrl: undefined }
      : state.memorial;

  const publicCampeonatoAtual =
    state.campeonatoAtual?.layoutImagemDataUrl &&
    state.campeonatoAtual.layoutImagemDataUrl.length > MAX_INLINE_BASE64_CHARS &&
    !/^https?:\/\//i.test(state.campeonatoAtual.layoutImagemDataUrl)
      ? { ...state.campeonatoAtual, layoutImagemDataUrl: undefined }
      : state.campeonatoAtual;

  // Transparência financeira para associados: por padrão TODOS desligados -> ZERO campos financeiros no público
  const showCaixaEGastos = Boolean(state.financeiroConfig?.mostrarCaixaEGastos);
  const showRecebimentos = Boolean(state.financeiroConfig?.mostrarRecebimentos);
  const showNomes = Boolean(state.financeiroConfig?.mostrarNomes);

  let publicFinanceSummary: FinanceiroResumoPublico | undefined;

  if (showCaixaEGastos || showRecebimentos) {
    const { autoEntradas, aReceber, resumoPublico } = buildAutoEntradasEAreceber({
      pagamentos: state.pagamentos,
      participacoesMensais: state.participacoesMensais,
      competencias: state.competencias,
      associados: state.associados,
      campeonatoAtual: state.campeonatoAtual,
      disciplinaProcessos: state.disciplinaProcessos || [],
    });

    const movs = state.financeiroMovimentos || [];
    const fluxo = calcularFluxoCaixaExtrato({
      financeiroConfig: state.financeiroConfig,
      financeiroMovimentos: movs,
      autoEntradas,
      resumoPublico,
      canSeePersonalNames: showNomes,
    });

    const estornadosIds = fluxo.estornadosIds;

    publicFinanceSummary = {
      mostrarCaixaEGastos: showCaixaEGastos,
      mostrarRecebimentos: showRecebimentos,
      mostrarNomes: showNomes,
      totalEntradasAssociados: showRecebimentos ? resumoPublico.totalEntradasAssociados : 0,
      entradasAssociadosPorMes: showRecebimentos ? resumoPublico.entradasAssociadosPorMes : {},
      entradasAssociadosPorCampeonato: showRecebimentos
        ? resumoPublico.entradasAssociadosPorCampeonato
        : {},
      totalAReceber: showRecebimentos ? resumoPublico.totalAReceber : 0,
      qtdAReceber: showRecebimentos ? resumoPublico.qtdAReceber : 0,
    };

    if (showCaixaEGastos) {
      const catTotals = new Map<string, number>();
      const saidasPublicas: FinanceiroMovimentoPublicoItem[] = [];
      for (const m of movs) {
        if (m.tipo === 'saida' && !estornadosIds.has(m.id)) {
          catTotals.set(m.categoria, (catTotals.get(m.categoria) || 0) + m.valor);
          saidasPublicas.push({
            id: m.id,
            data: m.data,
            categoria: m.categoria,
            descricao: m.descricao,
            valor: m.valor,
            formaPagamento: m.formaPagamento,
            ...(showNomes && m.quemPagou ? { quemPagou: m.quemPagou } : {}),
          });
        }
      }
      publicFinanceSummary.caixaAtual = fluxo.caixaAtual;
      publicFinanceSummary.saldoInicial = state.financeiroConfig?.saldoInicial || 0;
      publicFinanceSummary.saldoInicialData = state.financeiroConfig?.saldoInicialData || '';
      publicFinanceSummary.totalSaidasGeral = fluxo.totalSaidasGeral;
      publicFinanceSummary.gastosPorCategoria = Array.from(catTotals.entries())
        .map(([categoria, total]) => ({ categoria, total }))
        .sort((a, b) => b.total - a.total);
      publicFinanceSummary.saidasPublicas = saidasPublicas.sort((a, b) =>
        b.data.localeCompare(a.data)
      );
    }

    if (showRecebimentos) {
      publicFinanceSummary.totalEntradasGeral = fluxo.totalEntradasGeral;
      const entradasPublicas: FinanceiroMovimentoPublicoItem[] = [];
      for (const m of movs) {
        if (m.tipo === 'entrada' && !estornadosIds.has(m.id)) {
          entradasPublicas.push({
            id: m.id,
            data: m.data,
            categoria: m.categoria,
            descricao: m.descricao,
            valor: m.valor,
            formaPagamento: m.formaPagamento,
            ...(showNomes && m.quemPagou ? { quemPagou: m.quemPagou } : {}),
          });
        }
      }
      publicFinanceSummary.entradasPublicas = entradasPublicas.sort((a, b) =>
        b.data.localeCompare(a.data)
      );

      if (showNomes) {
        publicFinanceSummary.pagadoresNomes = autoEntradas.slice(0, 60).map((ae) => ({
          nome: ae.associadoNome,
          referencia: ae.descricao,
          valor: ae.valor,
          data: ae.data,
        }));
        publicFinanceSummary.devedoresNomes = aReceber.slice(0, 60).map((r) => ({
          nome: r.associadoNome,
          referencia: r.referencia,
          valor: r.valor,
          status: r.status,
          dataVencimento: r.dataVencimento,
        }));
      }
    }
  }

  // SEGURANÇA: Tokens de eleitores (eleitoresTokens), lista de tokens convidados (eleitoresExtras),
  // anulações (anulacoesVoto) e votos individuais (votos_selecao) NUNCA entram no clube_publico/main.
  // Apenas o resultado agregado publicado/encerrado (revelacoesRodada) fica no documento público.
  const publicEscudosEquipes: Record<string, string> = {};
  if (state.escudosEquipes && typeof state.escudosEquipes === 'object') {
    for (const [k, v] of Object.entries(state.escudosEquipes)) {
      if (isEscudoRefString(v)) {
        publicEscudosEquipes[k] = v.trim();
        continue;
      }
      const clean = sanitizeStoredEscudoUrl(v);
      if (clean && (clean.length <= MAX_INLINE_BASE64_CHARS || /^https?:\/\//i.test(clean))) {
        publicEscudosEquipes[k] = clean;
      }
    }
  }

  return sanitizeLargeInlineAssets(
    stripUndefinedDeep({
      configuracoes: state.configuracoes,
      campeonatoAtual: publicCampeonatoAtual,
      times: state.times,
      escudosEquipes: publicEscudosEquipes,
      elencoJogadores: state.elencoJogadores,
      jogos: state.jogos,
      associados: sanitizedAssociados,
      competencias: state.competencias,
      calendario: state.calendario,
      campeoesHistoricos: state.campeoesHistoricos,
      campeoesSchemaVersion: state.campeoesSchemaVersion ?? 2,
      gols: state.gols,
      escalacoes: state.escalacoes,
      eventos: state.eventos,
      sumulas: state.sumulas,
      recopas: state.recopas,
      disciplinaConfig: state.disciplinaConfig,
      calendarioPresencas: state.calendarioPresencas || [],
      revelacoesRodada: state.revelacoesRodada || [],
      votacaoRodadasLiberadas: state.votacaoRodadasLiberadas || [],
      selecaoPrazos: state.selecaoPrazos || {},
      presencaPrazos: state.presencaPrazos || {},
      mostrarVotosIndividuaisPorRodada: state.mostrarVotosIndividuaisPorRodada || {},
      copaFacilMeta: state.copaFacilMeta || {
        link: state.campeonatoAtual.linkCopaFacil,
        ultimaImportacaoEm: null,
      },
      classificacaoImportada: state.classificacaoImportada ?? null,
      ...(publicFinanceSummary ? { financeiroResumoPublico: publicFinanceSummary } : {}),
      memorial: publicMemorial,
      memorialHomenagens: publicHomenagens,
      eventosPontuacao: state.eventosPontuacao || [],
      capasConfig: state.capasConfig || {
        baba: 1,
        quadrangularCampeao: 2,
        campeonatoCampeao: 5,
        campeonatoVice: 3,
      },
      capasPlanilhaRegistros: state.capasPlanilhaRegistros || [],
      capasZeroBackups: state.capasZeroBackups || [],
      capasZeroLog: state.capasZeroLog || [],
      capasZeroVersions: state.capasZeroVersions || {},
      capasZeroDeletedEventoIds: state.capasZeroDeletedEventoIds || [],
      disciplinaProcessos: state.disciplinaProcessos || [],
      disciplinaRegulamentoAnual: state.disciplinaRegulamentoAnual || '',
      disciplinaRegulamentoCampeonato: state.disciplinaRegulamentoCampeonato || '',
      disciplinaScopeVersion: state.disciplinaScopeVersion ?? 2,
      eleicaoCapitaesConfig: state.eleicaoCapitaesConfig,
      inscricoes2027Config: state.inscricoes2027Config,
      ausenciasDia: state.ausenciasDia || {},
      rodada1SeedVersion: state.rodada1SeedVersion ?? RODADA_1_SEED_VERSION,
      rodada2SyncVersion: state.rodada2SyncVersion ?? RODADA_2_SYNC_VERSION,
      rodada3FinalSyncVersion: state.rodada3FinalSyncVersion ?? RODADA_3_FINAL_SYNC_VERSION,
      reconciliacao12Versao: state.reconciliacao12Versao ?? 0,
      reconciliacao12Backup: state.reconciliacao12Backup ?? null,
      sumulaEventos1a14SyncVersion:
        state.sumulaEventos1a14SyncVersion ?? SUMULA_GOLS_CARTOES_SYNC_VERSION,
      sumulaEventosRemovidosIds: state.sumulaEventosRemovidosIds || [],
    })
  );
}

export function buildPrivateFinancePayload(state: ClubStoreState): {
  pagamentos: Pagamento[];
  contatos: Record<string, { telefone: string; email: string; senhaHash?: string }>;
} {
  const contatos: Record<string, { telefone: string; email: string; senhaHash?: string }> = {};
  state.associados.forEach((a) => {
    if (a.telefone || a.email || a.senhaHash) {
      contatos[a.id] = {
        telefone: a.telefone || '',
        email: a.email || '',
        ...(a.senhaHash ? { senhaHash: a.senhaHash } : {}),
      };
    }
  });
  return {
    pagamentos: state.pagamentos,
    contatos,
  };
}

const EMAILS_DIRECAO = ['runnerxoficial@gmail.com', 'yurinog0395@gmail.com'];

export async function verifyIsFirebaseAdmin(
  uid: string,
  email?: string | null,
  emailVerified = true,
  isAnonymous = false
): Promise<boolean> {
  if (isAnonymous) {
    try {
      localStorage.removeItem(ADMIN_CHECK_CACHE_KEY);
    } catch {
      // ignore
    }
    return false;
  }
  if (email && EMAILS_DIRECAO.includes(email.trim().toLowerCase()) && emailVerified) {
    try {
      localStorage.setItem(ADMIN_CHECK_CACHE_KEY, uid);
    } catch {
      // ignore
    }
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    const ok = snap.exists() && emailVerified;
    if (ok) {
      localStorage.setItem(ADMIN_CHECK_CACHE_KEY, uid);
    } else {
      localStorage.removeItem(ADMIN_CHECK_CACHE_KEY);
    }
    return ok;
  } catch {
    return emailVerified && localStorage.getItem(ADMIN_CHECK_CACHE_KEY) === uid;
  }
}

export interface DiretoriaPinSessionResult {
  ok: boolean;
  uid?: string;
  permissionDenied?: boolean;
  anonymousDisabled?: boolean;
  offline?: boolean;
  timeout?: boolean;
  message?: string;
}

const LOGIN_SERVER_TIMEOUT_MS = 10_000;

function withServerLoginTimeout<T>(promise: Promise<T>, ms = LOGIN_SERVER_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error('LOGIN_SERVER_TIMEOUT'));
    }, ms);
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function ativarSessaoDiretoriaPinFirebase(
  pin: string,
  credencial?: {
    associadoId: string;
    senhaHash: string;
    usaPadrao?: boolean;
  }
): Promise<DiretoriaPinSessionResult> {
  const cleanPin = pin.trim();
  if (!cleanPin && !credencial?.senhaHash) {
    return { ok: false, message: 'Informe o PIN da Diretoria.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      offline: true,
      message: 'Sem conexão com a internet para validar o PIN da Diretoria no servidor.',
    };
  }

  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok || !authRes.uid) {
    return {
      ok: false,
      anonymousDisabled: authRes.anonymousDisabled,
      offline: authRes.offline,
      timeout: authRes.timeout,
      message:
        authRes.message ||
        'Não foi possível autenticar a sessão no Firebase para validar o PIN.',
    };
  }

  const usePersonalCredential = Boolean(
    credencial?.associadoId &&
      credencial?.senhaHash &&
      !credencial.usaPadrao
  );

  try {
    const body = usePersonalCredential
      ? {
          chave: 'credencial_diretoria',
          associadoId: credencial!.associadoId,
          senhaHash: credencial!.senhaHash,
          criadoEm: new Date().toISOString(),
        }
      : {
          chave: cleanPin,
          criadoEm: new Date().toISOString(),
        };
    await withServerLoginTimeout(
      setDoc(doc(db, 'diretoria_sessoes', authRes.uid), body),
      LOGIN_SERVER_TIMEOUT_MS
    );
    return { ok: true, uid: authRes.uid };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'LOGIN_SERVER_TIMEOUT') {
      return {
        ok: false,
        timeout: true,
        message: 'O servidor demorou a responder. Verifique a internet e tente de novo.',
      };
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const permissionDenied =
      code === 'permission-denied' ||
      msg.includes('PERMISSION_DENIED') ||
      msg.toLowerCase().includes('permission');
    return {
      ok: false,
      permissionDenied,
      message: permissionDenied
        ? usePersonalCredential
          ? 'Senha pessoal da Diretoria recusada pelo Firestore.'
          : 'PIN da Diretoria recusado pelo Firestore (confira config_seguranca/diretoria no Console do Firebase).'
        : `Falha ao validar acesso da Diretoria no Firestore (${code || msg}).`,
    };
  }
}

export async function encerrarSessaoDiretoriaPinFirebase(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'diretoria_sessoes', uid));
  } catch {
    // Sessão pode já ter sido encerrada ou estar offline
  }
}

export async function verificarSessaoDiretoriaNoServidor(
  user: User | null
): Promise<boolean> {
  if (!user) return false;
  const email = (user.email || '').trim().toLowerCase();
  if (user.emailVerified && EMAILS_DIRECAO.includes(email)) {
    return true;
  }
  try {
    const pinSnap = await withServerLoginTimeout(
      getDocFromServer(doc(db, 'diretoria_sessoes', user.uid)),
      LOGIN_SERVER_TIMEOUT_MS
    );
    if (pinSnap.exists()) return true;
  } catch {
    // Sessão PIN não confirmada, timeout ou offline
  }
  if (!user.isAnonymous && user.emailVerified) {
    try {
      const adminSnap = await withServerLoginTimeout(
        getDocFromServer(doc(db, 'admins', user.uid)),
        LOGIN_SERVER_TIMEOUT_MS
      );
      if (adminSnap.exists()) return true;
    } catch {
      // Sem registro de admin
    }
  }
  return false;
}

export interface PublicSyncFeedback {
  status: 'idle' | 'saving' | 'saved' | 'needs_auth' | 'error';
  message?: string;
  timestampIso?: string;
}

export type PublishModeType = 'section_update' | 'transaction_merge' | 'transaction_create';

export interface PublishDiagnosticEntry {
  id: string;
  timestampIso: string;
  prepararMs: number;
  enviarMs: number;
  confirmarMs: number;
  totalMs: number;
  sizeKb: number;
  fullDocSizeKb?: number;
  changedKeys: string[];
  mode: PublishModeType | 'offline_queue' | 'error';
  ok: boolean;
  error?: string;
}

export interface PublicPublishResult {
  ok: boolean;
  needsDirecaoAuth?: boolean;
  permissionDenied?: boolean;
  offline?: boolean;
  queued?: boolean;
  sizeExceeded?: boolean;
  rosterIncomplete?: boolean;
  sizeKb?: number;
  prepararMs?: number;
  enviarMs?: number;
  confirmarMs?: number;
  totalMs?: number;
  changedKeys?: string[];
  publishMode?: PublishModeType;
  updatedAt?: string;
  newRevision?: number;
  mergedFromServer?: boolean;
  mergedPayload?: Partial<ClubStoreState>;
  message: string;
}

const PUBLISH_DIAGNOSTICS_STORAGE_KEY = 'baba_publish_diagnostics_v1';
const MAX_PUBLISH_DIAGNOSTICS = 10;

let inMemoryPublishDiagnostics: PublishDiagnosticEntry[] = [];
let lastKnownRemotePublicPayload: Record<string, unknown> | null = null;
let lastKnownRemotePublicRevision = 0;
let remotePublicDocExists = false;

export function formatDurationSecondsPt(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '0,0 s';
  const sec = Math.round((ms / 1000) * 10) / 10;
  return `${sec.toFixed(1).replace('.', ',')} s`;
}

export function getPublishDiagnosticsHistory(): PublishDiagnosticEntry[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PUBLISH_DIAGNOSTICS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          inMemoryPublishDiagnostics = parsed.slice(0, MAX_PUBLISH_DIAGNOSTICS);
          return inMemoryPublishDiagnostics;
        }
      }
    }
  } catch {
    // ignore storage read error
  }
  return inMemoryPublishDiagnostics.slice(0, MAX_PUBLISH_DIAGNOSTICS);
}

export function clearPublishDiagnosticsHistory(): void {
  inMemoryPublishDiagnostics = [];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PUBLISH_DIAGNOSTICS_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function recordPublishDiagnosticEntry(entry: PublishDiagnosticEntry): void {
  const current = getPublishDiagnosticsHistory();
  const next = [entry, ...current].slice(0, MAX_PUBLISH_DIAGNOSTICS);
  inMemoryPublishDiagnostics = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PUBLISH_DIAGNOSTICS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota error
  }
}

export function setRemotePublicBaselineForSync(
  payload: Record<string, unknown> | null,
  revision = 0,
  exists = Boolean(payload)
): void {
  lastKnownRemotePublicPayload = payload ? { ...payload } : null;
  lastKnownRemotePublicRevision =
    typeof revision === 'number' && Number.isFinite(revision) ? revision : 0;
  remotePublicDocExists = Boolean(exists && payload);
}

export function resetRemotePublicBaselineForSync(): void {
  lastKnownRemotePublicPayload = null;
  lastKnownRemotePublicRevision = 0;
  remotePublicDocExists = false;
}

export function didTimesStructureChange(
  prevTimes: TimeCampeonato[] | undefined,
  nextTimes: TimeCampeonato[] | undefined
): boolean {
  const a = Array.isArray(prevTimes) ? prevTimes : [];
  const b = Array.isArray(nextTimes) ? nextTimes : [];
  if (a.length !== b.length) return true;
  for (let i = 0; i < a.length; i++) {
    const ta = a[i];
    const tb = b[i];
    if (
      ta.id !== tb.id ||
      ta.nomeTime !== tb.nomeTime ||
      ta.sigla !== tb.sigla ||
      ta.corPrimaria !== tb.corPrimaria ||
      ta.corSecundaria !== tb.corSecundaria ||
      ta.capitaoAssociadoId !== tb.capitaoAssociadoId
    ) {
      return true;
    }
  }
  return false;
}

export function didRosterDataChange(
  prevState: ClubStoreState | undefined,
  nextState: ClubStoreState
): boolean {
  if (!prevState) return true;
  if (didTimesStructureChange(prevState.times, nextState.times)) return true;
  if (prevState.associados !== nextState.associados) {
    if (prevState.associados.length !== nextState.associados.length) return true;
    for (let i = 0; i < prevState.associados.length; i++) {
      const pa = prevState.associados[i];
      const na = nextState.associados[i];
      if (
        pa.id !== na.id ||
        pa.timeId !== na.timeId ||
        pa.status !== na.status ||
        pa.aprovado !== na.aprovado ||
        pa.ehGoleiro !== na.ehGoleiro ||
        pa.ehAssociadoOficial !== na.ehAssociadoOficial ||
        pa.numeroCamisa !== na.numeroCamisa
      ) {
        return true;
      }
    }
  }
  if (prevState.elencoJogadores !== nextState.elencoJogadores) return true;
  return false;
}

export function computeChangedPublicPayloadKeys(
  prevPayload: Record<string, unknown>,
  nextPayload: Record<string, unknown>
): string[] {
  const keys = Array.from(
    new Set([...Object.keys(prevPayload || {}), ...Object.keys(nextPayload || {})])
  );
  const changed: string[] = [];
  for (const k of keys) {
    const prevVal = prevPayload?.[k];
    const nextVal = nextPayload?.[k];
    if (prevVal === nextVal) continue;
    if (JSON.stringify(prevVal ?? null) !== JSON.stringify(nextVal ?? null)) {
      changed.push(k);
    }
  }
  return changed;
}

export function buildSectionUpdatePatch(
  changedKeys: string[],
  payload: Record<string, unknown>,
  meta: {
    revision: number;
    updatedAt: string;
    updatedByUid: string;
  }
): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    schemaVersion: 2,
    revision: meta.revision,
    updatedAt: meta.updatedAt,
    updatedByUid: meta.updatedByUid,
  };
  for (const key of changedKeys) {
    if (Object.prototype.hasOwnProperty.call(payload, key)) {
      patch[`payload.${key}`] = payload[key];
    }
  }
  return patch;
}

function mergeArrayByIdNewest<T extends { id: string }>(
  serverList: T[] | undefined,
  localList: T[] | undefined,
  localIsNewer: boolean
): T[] {
  const sArr = Array.isArray(serverList) ? serverList : [];
  const lArr = Array.isArray(localList) ? localList : [];
  const map = new Map<string, T>();
  if (localIsNewer) {
    sArr.forEach((item) => {
      if (item?.id) map.set(item.id, item);
    });
    lArr.forEach((item) => {
      if (item?.id) map.set(item.id, item);
    });
  } else {
    lArr.forEach((item) => {
      if (item?.id) map.set(item.id, item);
    });
    sArr.forEach((item) => {
      if (item?.id) map.set(item.id, item);
    });
  }
  return Array.from(map.values());
}

export function mergePublicPayloads(
  serverRaw: Record<string, unknown>,
  localRaw: Record<string, unknown>,
  serverUpdatedAt?: string,
  localEditedAtIso?: string
): Record<string, unknown> {
  const serverMs = serverUpdatedAt ? Date.parse(serverUpdatedAt) || 0 : 0;
  const localMs = localEditedAtIso ? Date.parse(localEditedAtIso) || Date.now() : Date.now();
  const localIsNewer = localMs >= serverMs;

  const rawS = serverRaw as Partial<ClubStoreState>;
  const rawL = localRaw as Partial<ClubStoreState>;
  const s: Partial<ClubStoreState> =
    Array.isArray(rawS.times) && rawS.times.length > 0
      ? normalizarIdsDeTimes(rawS as ClubStoreState).nextState
      : rawS;
  const l: Partial<ClubStoreState> =
    Array.isArray(rawL.times) && rawL.times.length > 0
      ? normalizarIdsDeTimes(rawL as ClubStoreState).nextState
      : rawL;

  const sSeedVer = typeof s.rodada1SeedVersion === 'number' ? s.rodada1SeedVersion : 0;
  const lSeedVer = typeof l.rodada1SeedVersion === 'number' ? l.rodada1SeedVersion : 0;
  const targetSeedVer = Math.max(sSeedVer, lSeedVer);
  const preferLocalR1Seed = lSeedVer > sSeedVer;
  const preferServerR1Seed = sSeedVer > lSeedVer;

  const sR2Ver = typeof s.rodada2SyncVersion === 'number' ? s.rodada2SyncVersion : 0;
  const lR2Ver = typeof l.rodada2SyncVersion === 'number' ? l.rodada2SyncVersion : 0;
  const targetR2Ver = Math.max(sR2Ver, lR2Ver);
  const preferLocalR2Seed = lR2Ver > sR2Ver;
  const preferServerR2Seed = sR2Ver > lR2Ver;

  const sR3Ver = typeof s.rodada3FinalSyncVersion === 'number' ? s.rodada3FinalSyncVersion : 0;
  const lR3Ver = typeof l.rodada3FinalSyncVersion === 'number' ? l.rodada3FinalSyncVersion : 0;
  const targetR3Ver = Math.max(sR3Ver, lR3Ver);
  const preferLocalR3Seed = lR3Ver > sR3Ver;
  const preferServerR3Seed = sR3Ver > lR3Ver;

  const sSum1a14Ver =
    typeof s.sumulaEventos1a14SyncVersion === 'number' ? s.sumulaEventos1a14SyncVersion : 0;
  const lSum1a14Ver =
    typeof l.sumulaEventos1a14SyncVersion === 'number' ? l.sumulaEventos1a14SyncVersion : 0;
  const targetSum1a14Ver = Math.max(sSum1a14Ver, lSum1a14Ver);
  const preferLocalSum1a14 = lSum1a14Ver > sSum1a14Ver;
  const preferServerSum1a14 = sSum1a14Ver > lSum1a14Ver;
  const mergedSumulaEventosRemovidosIds = Array.from(
    new Set([
      ...(Array.isArray(s.sumulaEventosRemovidosIds) ? s.sumulaEventosRemovidosIds : []),
      ...(Array.isArray(l.sumulaEventosRemovidosIds) ? l.sumulaEventosRemovidosIds : []),
    ])
  );
  const sumulaRemovidosSet = new Set(mergedSumulaEventosRemovidosIds);

  const r1Ids = new Set([
    'jogo-01',
    'jogo-02',
    'jogo-03',
    'jogo-04',
    'jogo-05',
    'jogo-06',
    'jogo-07',
  ]);
  const r2ManagedIds = new Set([
    'jogo-08',
    'jogo-09',
    'jogo-10',
    'jogo-11',
    'jogo-12',
    'jogo-13',
    'jogo-14',
    'jogo-16',
    'jogo-18',
  ]);
  const isRodada1Jogo = (j?: Partial<Jogo>) =>
    Boolean(j && (Number(j.rodada) === 1 || (j.id && r1Ids.has(j.id))));

  // 1. Jogos combinados por chaveCanonicaJogo
  const sJogos = Array.isArray(s.jogos) ? s.jogos : [];
  const lJogos = Array.isArray(l.jogos) ? l.jogos : [];
  const jogosByKey = new Map<string, Jogo>();
  const oldIdToCanonicalId = new Map<string, { targetId: string; swapped: boolean }>();
  const r1CanonicalJogoIds = new Set<string>(r1Ids);

  const statusRank = (st?: Jogo['status']) =>
    st === 'finalizado' ? 3 : st === 'em_andamento' ? 2 : 1;

  for (const sj of sJogos) {
    jogosByKey.set(chaveCanonicaJogo(sj), sj);
    if (isRodada1Jogo(sj)) r1CanonicalJogoIds.add(sj.id);
  }
  for (const lj of lJogos) {
    const key = chaveCanonicaJogo(lj);
    const existing = jogosByKey.get(key);
    if (!existing) {
      jogosByKey.set(key, lj);
      if (isRodada1Jogo(lj)) r1CanonicalJogoIds.add(lj.id);
      continue;
    }
    const swapped =
      Boolean(lj.timeMandanteId && lj.timeVisitanteId) &&
      lj.timeMandanteId === existing.timeVisitanteId &&
      lj.timeVisitanteId === existing.timeMandanteId;
    if (lj.id !== existing.id || swapped) {
      oldIdToCanonicalId.set(lj.id, { targetId: existing.id, swapped });
    }
    if (isRodada1Jogo(existing) || isRodada1Jogo(lj)) {
      r1CanonicalJogoIds.add(existing.id);
      r1CanonicalJogoIds.add(lj.id);
    }

    const lPm = swapped ? lj.placarVisitante : lj.placarMandante;
    const lPv = swapped ? lj.placarMandante : lj.placarVisitante;
    const sHasScore =
      existing.placarMandante !== null && existing.placarVisitante !== null;
    const lHasScore = lPm !== null && lPv !== null;
    const isR1Pair = isRodada1Jogo(existing) || isRodada1Jogo(lj);

    if (isR1Pair && (preferLocalR1Seed || preferServerR1Seed)) {
      const winnerIsLocal = preferLocalR1Seed;
      jogosByKey.set(key, {
        ...existing,
        numeroJogo: (winnerIsLocal ? lj.numeroJogo : existing.numeroJogo) ?? existing.numeroJogo,
        ordem: (winnerIsLocal ? lj.ordem : existing.ordem) ?? existing.ordem ?? lj.ordem,
        horario: (winnerIsLocal ? lj.horario : existing.horario) || existing.horario,
        dataIso: (winnerIsLocal ? lj.dataIso : existing.dataIso) || existing.dataIso,
        rotuloData: (winnerIsLocal ? lj.rotuloData : existing.rotuloData) || existing.rotuloData,
        local: (winnerIsLocal ? lj.local : existing.local) || existing.local,
        fase: (winnerIsLocal ? lj.fase : existing.fase) || existing.fase,
        rodada: (winnerIsLocal ? lj.rodada : existing.rodada) ?? existing.rodada,
        placarMandante: winnerIsLocal ? lPm : existing.placarMandante,
        placarVisitante: winnerIsLocal ? lPv : existing.placarVisitante,
        status: winnerIsLocal ? lj.status : existing.status,
        observacoes: winnerIsLocal
          ? lj.observacoes || existing.observacoes
          : existing.observacoes || lj.observacoes,
        manualExtra: Boolean(existing.manualExtra || lj.manualExtra),
      });
      continue;
    }

    const isR2ManagedPair = r2ManagedIds.has(existing.id) || r2ManagedIds.has(lj.id);
    if (isR2ManagedPair && (preferLocalR2Seed || preferServerR2Seed)) {
      const winnerIsLocal = preferLocalR2Seed;
      jogosByKey.set(key, {
        ...existing,
        horario: (winnerIsLocal ? lj.horario : existing.horario) || existing.horario,
        dataIso: (winnerIsLocal ? lj.dataIso : existing.dataIso) || existing.dataIso,
        rotuloData: (winnerIsLocal ? lj.rotuloData : existing.rotuloData) || existing.rotuloData,
        local: (winnerIsLocal ? lj.local : existing.local) || existing.local,
        fase: (winnerIsLocal ? lj.fase : existing.fase) || existing.fase,
        rodada: (winnerIsLocal ? lj.rodada : existing.rodada) ?? existing.rodada,
        placarMandante: winnerIsLocal ? lPm : existing.placarMandante,
        placarVisitante: winnerIsLocal ? lPv : existing.placarVisitante,
        status: winnerIsLocal ? lj.status : existing.status,
        manualExtra: Boolean(existing.manualExtra || lj.manualExtra),
      });
      continue;
    }

    const preferLocalScore =
      lHasScore && (!sHasScore || localIsNewer || statusRank(lj.status) > statusRank(existing.status));
    const finalStatus =
      statusRank(lj.status) > statusRank(existing.status)
        ? lj.status
        : localIsNewer && lHasScore
        ? lj.status
        : existing.status;
    if (existing.fase === 'final' || lj.fase === 'final') {
      const winnerIsLocal =
        Boolean(lj.finalDefinidaManualmente) && !existing.finalDefinidaManualmente
          ? true
          : Boolean(existing.finalDefinidaManualmente) && !lj.finalDefinidaManualmente
          ? false
          : preferLocalR3Seed
          ? true
          : preferServerR3Seed
          ? false
          : localIsNewer;
      const chosen = winnerIsLocal ? lj : existing;
      const fallback = winnerIsLocal ? existing : lj;
      jogosByKey.set(key, {
        ...fallback,
        ...chosen,
        id: existing.id === 'jogo-21' || lj.id === 'jogo-21' ? 'jogo-21' : chosen.id,
        finalDefinidaManualmente: Boolean(
          chosen.finalDefinidaManualmente ?? fallback.finalDefinidaManualmente
        ),
        manualExtra: Boolean(existing.manualExtra || lj.manualExtra),
        placarMandante: preferLocalScore ? lPm : existing.placarMandante,
        placarVisitante: preferLocalScore ? lPv : existing.placarVisitante,
        status: finalStatus,
      });
      continue;
    }

    jogosByKey.set(key, {
      ...existing,
      ...(localIsNewer
        ? {
            horario: lj.horario || existing.horario,
            dataIso: lj.dataIso || existing.dataIso,
            rotuloData: lj.rotuloData || existing.rotuloData,
            local: lj.local || existing.local,
            fase: lj.fase || existing.fase,
            rodada: lj.rodada ?? existing.rodada,
            rodadaGlobal: lj.rodadaGlobal ?? existing.rodadaGlobal,
            ordem: lj.ordem ?? existing.ordem,
            numeroJogo: lj.numeroJogo ?? existing.numeroJogo,
          }
        : {
            rodadaGlobal: existing.rodadaGlobal ?? lj.rodadaGlobal,
            ordem: existing.ordem ?? lj.ordem,
          }),
      ...((existing.historicoAjusteCalendario?.length || lj.historicoAjusteCalendario?.length)
        ? {
            historicoAjusteCalendario: (localIsNewer
              ? lj.historicoAjusteCalendario || existing.historicoAjusteCalendario
              : existing.historicoAjusteCalendario || lj.historicoAjusteCalendario),
          }
        : {}),
      manualExtra: Boolean(existing.manualExtra || lj.manualExtra),
      placarMandante: preferLocalScore ? lPm : existing.placarMandante,
      placarVisitante: preferLocalScore ? lPv : existing.placarVisitante,
      status: finalStatus,
      observacoes:
        localIsNewer && lj.observacoes
          ? lj.observacoes
          : existing.observacoes || lj.observacoes,
    });
  }
  const mergedJogos = ordenarJogos(Array.from(jogosByKey.values()));

  // 2. Súmulas por jogoId canônico (respeitando seed mais novo na 1ª rodada e mais recente/completa nas demais)
  const normalizeSumula = (sum: SumulaJogo): SumulaJogo => {
    const remap = oldIdToCanonicalId.get(sum.jogoId);
    if (!remap) return sum;
    return {
      ...sum,
      jogoId: remap.targetId,
      escalacaoMandanteIds: remap.swapped
        ? sum.escalacaoVisitanteIds
        : sum.escalacaoMandanteIds,
      escalacaoVisitanteIds: remap.swapped
        ? sum.escalacaoMandanteIds
        : sum.escalacaoVisitanteIds,
      titularesMandanteIds: remap.swapped
        ? sum.titularesVisitanteIds
        : sum.titularesMandanteIds,
      titularesVisitanteIds: remap.swapped
        ? sum.titularesMandanteIds
        : sum.titularesVisitanteIds,
      bancoMandanteIds: remap.swapped
        ? sum.bancoVisitanteIds
        : sum.bancoMandanteIds,
      bancoVisitanteIds: remap.swapped
        ? sum.bancoMandanteIds
        : sum.bancoVisitanteIds,
    };
  };
  const mergeSumulaMetadata = (winner: SumulaJogo, fallback: SumulaJogo): SumulaJogo => {
    const winnerClockTs = typeof winner.cronometroAtualizadoEm === 'number' ? winner.cronometroAtualizadoEm : 0;
    const fallbackClockTs = typeof fallback.cronometroAtualizadoEm === 'number' ? fallback.cronometroAtualizadoEm : 0;
    const preservePausedFallbackClock =
      winner.cronometroIniciadoEm !== null &&
      fallback.cronometroIniciadoEm === null &&
      fallbackClockTs > winnerClockTs;
    const winnerOpTs = typeof winner.operadorAtivoEm === 'number' ? winner.operadorAtivoEm : 0;
    const fallbackOpTs = typeof fallback.operadorAtivoEm === 'number' ? fallback.operadorAtivoEm : 0;
    const preserveNewerLock =
      !winner.encerrada &&
      Boolean(fallback.operadorDispositivoId) &&
      fallbackOpTs > winnerOpTs;

    return {
      ...winner,
      ...(preservePausedFallbackClock
        ? {
            cronometroIniciadoEm: null,
            segundosAcumulados: fallback.segundosAcumulados,
            periodoAtual: fallback.periodoAtual,
            parada: fallback.parada,
            acrescimosPeriodo: fallback.acrescimosPeriodo,
            cronometroAtualizadoEm: fallback.cronometroAtualizadoEm,
          }
        : {}),
      ...(preserveNewerLock
        ? {
            operadorNome: fallback.operadorNome,
            operadorDispositivoId: fallback.operadorDispositivoId,
            operadorAtivoEm: fallback.operadorAtivoEm,
          }
        : {}),
      ...(winner.votacaoCraqueEncerrada !== undefined
        ? {}
        : fallback.votacaoCraqueEncerrada !== undefined
        ? { votacaoCraqueEncerrada: fallback.votacaoCraqueEncerrada }
        : {}),
      ...(winner.craqueVencedorId
        ? {}
        : fallback.craqueVencedorId
        ? { craqueVencedorId: fallback.craqueVencedorId }
        : {}),
      ...(winner.craqueEncerraEm !== undefined
        ? {}
        : fallback.craqueEncerraEm !== undefined
        ? { craqueEncerraEm: fallback.craqueEncerraEm }
        : {}),
      ...(winner.historico && winner.historico.length > 0
        ? {}
        : fallback.historico && fallback.historico.length > 0
        ? { historico: fallback.historico }
        : {}),
    };
  };

  const sumulaMap = new Map<string, SumulaJogo>();
  const scoreSumula = (sum: SumulaJogo) =>
    (sum.encerrada ? 100 : 0) +
    (sum.escalacaoMandanteIds?.length || 0) +
    (sum.escalacaoVisitanteIds?.length || 0);

  for (const ss of Array.isArray(s.sumulas) ? s.sumulas : []) {
    const norm = normalizeSumula(ss);
    sumulaMap.set(norm.jogoId, norm);
  }
  for (const ls of Array.isArray(l.sumulas) ? l.sumulas : []) {
    const norm = normalizeSumula(ls);
    const prev = sumulaMap.get(norm.jogoId);
    if (!prev) {
      sumulaMap.set(norm.jogoId, norm);
    } else if (r1CanonicalJogoIds.has(norm.jogoId) && (preferLocalR1Seed || preferServerR1Seed)) {
      sumulaMap.set(
        norm.jogoId,
        preferLocalR1Seed ? mergeSumulaMetadata(norm, prev) : mergeSumulaMetadata(prev, norm)
      );
    } else {
      const getSumulaTs = (sum: SumulaJogo) => {
        const lastHist = sum.historico?.[sum.historico.length - 1]?.dataHora;
        const histMs = Date.parse(lastHist || sum.dataHora || '') || 0;
        return Math.max(
          histMs,
          typeof sum.cronometroAtualizadoEm === 'number' ? sum.cronometroAtualizadoEm : 0,
          typeof sum.operadorAtivoEm === 'number' ? sum.operadorAtivoEm : 0,
          typeof sum.ultimoInicioEm === 'number' ? sum.ultimoInicioEm : 0
        );
      };
      const prevAt = getSumulaTs(prev);
      const nextAt = getSumulaTs(norm);
      if (nextAt > prevAt || (nextAt === prevAt && (scoreSumula(norm) > scoreSumula(prev) || localIsNewer))) {
        sumulaMap.set(norm.jogoId, mergeSumulaMetadata(norm, prev));
      } else {
        sumulaMap.set(norm.jogoId, mergeSumulaMetadata(prev, norm));
      }
    }
  }
  const mergedSumulas = Array.from(sumulaMap.values());

  // 3. Eventos união por id (remap jogoId e evita manter eventos obsoletos da 1ª rodada vindos de versão antiga)
  const jogos1a14Ids = new Set<string>([
    'jogo-01',
    'jogo-02',
    'jogo-03',
    'jogo-04',
    'jogo-05',
    'jogo-06',
    'jogo-07',
    'jogo-08',
    'jogo-09',
    'jogo-10',
    'jogo-11',
    'jogo-12',
    'jogo-13',
    'jogo-14',
  ]);
  for (const mj of mergedJogos) {
    const n = Number(mj.numeroJogo);
    if (n >= 1 && n <= 14) jogos1a14Ids.add(mj.id);
  }
  const normalizeEvento = (ev: JogoEvento): JogoEvento => {
    const remap = oldIdToCanonicalId.get(ev.jogoId);
    return remap ? { ...ev, jogoId: remap.targetId } : ev;
  };
  const filterSideEventos = (
    rawList: JogoEvento[],
    isOutdatedSeedSide: boolean,
    isOutdatedSum1a14Side: boolean
  ): JogoEvento[] =>
    rawList
      .map(normalizeEvento)
      .filter((ev) => {
        if (sumulaRemovidosSet.has(ev.id)) return false;
        if (isOutdatedSum1a14Side && jogos1a14Ids.has(ev.jogoId)) {
          return ev.tipo === 'substituicao';
        }
        if (!isOutdatedSeedSide) return true;
        if (!r1CanonicalJogoIds.has(ev.jogoId)) return true;
        return ev.tipo === 'substituicao';
      });

  const mergedEventos = mergeArrayByIdNewest(
    filterSideEventos(
      Array.isArray(s.eventos) ? s.eventos : [],
      preferLocalR1Seed,
      preferLocalSum1a14
    ),
    filterSideEventos(
      Array.isArray(l.eventos) ? l.eventos : [],
      preferServerR1Seed,
      preferServerSum1a14
    ),
    localIsNewer || preferLocalR1Seed || preferLocalSum1a14
  );

  // 4. Associados — preserva timeId/numeroCamisa/ehGoleiro/ehCapitao se presentes em qualquer lado
  const sAssocMap = new Map((Array.isArray(s.associados) ? s.associados : []).map((a) => [a.id, a]));
  const lAssocMap = new Map((Array.isArray(l.associados) ? l.associados : []).map((a) => [a.id, a]));
  const allAssocIds = new Set([...sAssocMap.keys(), ...lAssocMap.keys()]);
  const mergedAssociados: Associado[] = [];
  for (const id of allAssocIds) {
    const sa = sAssocMap.get(id);
    const la = lAssocMap.get(id);
    if (sa && la) {
      const base = localIsNewer ? la : sa;
      const other = localIsNewer ? sa : la;
      mergedAssociados.push({
        ...other,
        ...base,
        timeId: base.timeId || other.timeId,
        numeroCamisa: base.numeroCamisa ?? other.numeroCamisa,
        ehGoleiro: base.ehGoleiro ?? other.ehGoleiro,
        jogaLinhaEGol: base.jogaLinhaEGol ?? other.jogaLinhaEGol,
        ehCapitao: base.ehCapitao ?? other.ehCapitao,
      });
    } else if (sa || la) {
      mergedAssociados.push((sa || la)!);
    }
  }

  // 5. Outras coleções por ID + configurações mais recentes
  const votacaoLiberadas = Array.from(
    new Set([
      ...(Array.isArray(s.votacaoRodadasLiberadas) ? s.votacaoRodadasLiberadas : []),
      ...(Array.isArray(l.votacaoRodadasLiberadas) ? l.votacaoRodadasLiberadas : []),
    ])
  ).sort((a, b) => a - b);

  const classificacaoImportada = preferLocalR2Seed
    ? l.classificacaoImportada ?? null
    : preferServerR2Seed
    ? s.classificacaoImportada ?? null
    : localIsNewer
    ? l.classificacaoImportada !== undefined
      ? l.classificacaoImportada
      : s.classificacaoImportada
    : s.classificacaoImportada !== undefined
    ? s.classificacaoImportada
    : l.classificacaoImportada;

  const newerSide = localIsNewer ? l : s;
  const newerHasEscudosSchema = newerSide.escudosEquipes !== undefined;
  const mergedTimes = mergeArrayByIdNewest(s.times, l.times, localIsNewer).map((t) => {
    const sTeam = (Array.isArray(s.times) ? s.times : []).find((st) => st.id === t.id);
    const lTeam = (Array.isArray(l.times) ? l.times : []).find((lt) => lt.id === t.id);
    const newerTeam = localIsNewer ? lTeam : sTeam;
    const olderTeam = localIsNewer ? sTeam : lTeam;
    const resolvedEscudo = newerHasEscudosSchema
      ? sanitizeStoredEscudoUrl(newerTeam?.escudoUrl)
      : sanitizeStoredEscudoUrl(newerTeam?.escudoUrl || olderTeam?.escudoUrl);
    const resolvedEscudoRef = newerHasEscudosSchema
      ? isEscudoRefString(newerTeam?.escudoRef)
        ? newerTeam?.escudoRef
        : undefined
      : isEscudoRefString(newerTeam?.escudoRef)
      ? newerTeam?.escudoRef
      : isEscudoRefString(olderTeam?.escudoRef)
      ? olderTeam?.escudoRef
      : undefined;
    const copy = { ...t };
    if (resolvedEscudo) {
      copy.escudoUrl = resolvedEscudo;
    } else {
      delete copy.escudoUrl;
    }
    if (resolvedEscudoRef) {
      copy.escudoRef = resolvedEscudoRef;
    } else {
      delete copy.escudoRef;
    }
    return copy;
  });

  const mergedEscudosEquipes = localIsNewer
    ? l.escudosEquipes ?? s.escudosEquipes ?? {}
    : s.escudosEquipes ?? l.escudosEquipes ?? {};

  return sanitizeLargeInlineAssets(
    stripUndefinedDeep({
      ...(localIsNewer ? s : l),
      ...(localIsNewer ? l : s),
      times: mergedTimes,
      escudosEquipes: mergedEscudosEquipes,
      elencoJogadores: mergeArrayByIdNewest(
        s.elencoJogadores,
        l.elencoJogadores,
        localIsNewer
      ),
      jogos: mergedJogos,
      sumulas: mergedSumulas,
      eventos: mergedEventos,
      associados: mergedAssociados,
      gols: mergeArrayByIdNewest(s.gols, l.gols, localIsNewer),
      calendario: mergeArrayByIdNewest(s.calendario, l.calendario, localIsNewer),
      calendarioPresencas: mergeArrayByIdNewest(
        s.calendarioPresencas,
        l.calendarioPresencas,
        localIsNewer
      ),
      eventosPontuacao: (() => {
        const sVersions = (s.capasZeroVersions as Record<string, number> | undefined) || {};
        const lVersions = (l.capasZeroVersions as Record<string, number> | undefined) || {};
        const sDel = Array.isArray(s.capasZeroDeletedEventoIds)
          ? (s.capasZeroDeletedEventoIds as string[])
          : [];
        const lDel = Array.isArray(l.capasZeroDeletedEventoIds)
          ? (l.capasZeroDeletedEventoIds as string[])
          : [];
        const mergedEv = mergeArrayByIdNewest(
          s.eventosPontuacao,
          l.eventosPontuacao,
          localIsNewer
        ) as Array<{ id?: string; data?: string }>;
        const years = new Set([...Object.keys(sVersions), ...Object.keys(lVersions)]);
        const delSet = new Set([...sDel, ...lDel]);
        const sEvIds = new Set(
          (Array.isArray(s.eventosPontuacao) ? (s.eventosPontuacao as Array<{ id?: string }>) : [])
            .map((e) => e.id)
            .filter(Boolean) as string[]
        );
        const lEvIds = new Set(
          (Array.isArray(l.eventosPontuacao) ? (l.eventosPontuacao as Array<{ id?: string }>) : [])
            .map((e) => e.id)
            .filter(Boolean) as string[]
        );
        return mergedEv.filter((ev) => {
          const yr = (ev.data || '').slice(0, 4);
          if (years.has(yr)) {
            const sv = sVersions[yr] || 0;
            const lv = lVersions[yr] || 0;
            if (sv > lv) return Boolean(ev.id && sEvIds.has(ev.id));
            if (lv > sv) return Boolean(ev.id && lEvIds.has(ev.id));
          }
          if (ev.id && delSet.has(ev.id) && years.has(yr)) {
            return false;
          }
          return true;
        });
      })(),
      capasPlanilhaRegistros: (() => {
        const sVersions = (s.capasZeroVersions as Record<string, number> | undefined) || {};
        const lVersions = (l.capasZeroVersions as Record<string, number> | undefined) || {};
        const mergedPlan = mergeArrayByIdNewest(
          s.capasPlanilhaRegistros,
          l.capasPlanilhaRegistros,
          localIsNewer
        ) as Array<{ id?: string; ano?: number; capas?: number }>;
        const sPlanMap = new Map(
          (Array.isArray(s.capasPlanilhaRegistros)
            ? (s.capasPlanilhaRegistros as Array<{ id?: string; capas?: number }>)
            : []
          )
            .filter((r) => r.id)
            .map((r) => [r.id as string, r])
        );
        const lPlanMap = new Map(
          (Array.isArray(l.capasPlanilhaRegistros)
            ? (l.capasPlanilhaRegistros as Array<{ id?: string; capas?: number }>)
            : []
          )
            .filter((r) => r.id)
            .map((r) => [r.id as string, r])
        );
        return mergedPlan.map((reg) => {
          const yr = String(reg.ano ?? '');
          const sv = sVersions[yr] || 0;
          const lv = lVersions[yr] || 0;
          if (sv > lv && reg.id) {
            const sRec = sPlanMap.get(reg.id);
            return sRec ? { ...reg, capas: sRec.capas ?? 0 } : { ...reg, capas: 0 };
          }
          if (lv > sv && reg.id) {
            const lRec = lPlanMap.get(reg.id);
            return lRec ? { ...reg, capas: lRec.capas ?? 0 } : { ...reg, capas: 0 };
          }
          return reg;
        });
      })(),
      capasZeroVersions: (() => {
        const sVersions = (s.capasZeroVersions as Record<string, number> | undefined) || {};
        const lVersions = (l.capasZeroVersions as Record<string, number> | undefined) || {};
        const out: Record<string, number> = {};
        for (const k of new Set([...Object.keys(sVersions), ...Object.keys(lVersions)])) {
          out[k] = Math.max(sVersions[k] || 0, lVersions[k] || 0);
        }
        return out;
      })(),
      capasZeroBackups: mergeArrayByIdNewest(
        s.capasZeroBackups,
        l.capasZeroBackups,
        localIsNewer
      ),
      capasZeroLog: mergeArrayByIdNewest(
        s.capasZeroLog,
        l.capasZeroLog,
        localIsNewer
      ),
      capasZeroDeletedEventoIds: (() => {
        const sVersions = (s.capasZeroVersions as Record<string, number> | undefined) || {};
        const lVersions = (l.capasZeroVersions as Record<string, number> | undefined) || {};
        const sDel = Array.isArray(s.capasZeroDeletedEventoIds)
          ? (s.capasZeroDeletedEventoIds as string[])
          : [];
        const lDel = Array.isArray(l.capasZeroDeletedEventoIds)
          ? (l.capasZeroDeletedEventoIds as string[])
          : [];
        const sEvIds = new Set(
          (Array.isArray(s.eventosPontuacao)
            ? (s.eventosPontuacao as Array<{ id?: string; data?: string }>)
            : []
          )
            .filter((e) => e.id && (sVersions[(e.data || '').slice(0, 4)] || 0) > (lVersions[(e.data || '').slice(0, 4)] || 0))
            .map((e) => e.id as string)
        );
        const lEvIds = new Set(
          (Array.isArray(l.eventosPontuacao)
            ? (l.eventosPontuacao as Array<{ id?: string; data?: string }>)
            : []
          )
            .filter((e) => e.id && (lVersions[(e.data || '').slice(0, 4)] || 0) > (sVersions[(e.data || '').slice(0, 4)] || 0))
            .map((e) => e.id as string)
        );
        return Array.from(new Set([...sDel, ...lDel])).filter(
          (id) => !sEvIds.has(id) && !lEvIds.has(id)
        );
      })(),
      disciplinaProcessos: mergeArrayByIdNewest(
        s.disciplinaProcessos,
        l.disciplinaProcessos,
        localIsNewer
      ),
      memorialHomenagens: mergeArrayByIdNewest(
        s.memorialHomenagens,
        l.memorialHomenagens,
        localIsNewer
      ),
      campeoesHistoricos: mergeArrayByIdNewest(
        s.campeoesHistoricos,
        l.campeoesHistoricos,
        localIsNewer
      ),
      votacaoRodadasLiberadas: votacaoLiberadas,
      // Reconciliação 12ª edição: a maior versão vence e a tabela importada
      // antiga não ressuscita pelo merge.
      classificacaoImportada:
        Math.max(s.reconciliacao12Versao || 0, l.reconciliacao12Versao || 0) >= 1
          ? null
          : classificacaoImportada ?? null,
      reconciliacao12Versao: Math.max(
        s.reconciliacao12Versao || 0,
        l.reconciliacao12Versao || 0
      ),
      reconciliacao12Backup:
        (s.reconciliacao12Versao || 0) >= (l.reconciliacao12Versao || 0)
          ? s.reconciliacao12Backup ?? l.reconciliacao12Backup
          : l.reconciliacao12Backup ?? s.reconciliacao12Backup,
      rodada1SeedVersion: targetSeedVer,
      rodada2SyncVersion: targetR2Ver,
      rodada3FinalSyncVersion: targetR3Ver,
      sumulaEventos1a14SyncVersion: targetSum1a14Ver,
      sumulaEventosRemovidosIds: mergedSumulaEventosRemovidosIds,
      ausenciasDia: {
        ...(localIsNewer ? s.ausenciasDia || {} : l.ausenciasDia || {}),
        ...(localIsNewer ? l.ausenciasDia || {} : s.ausenciasDia || {}),
      },
    })
  );
}

export interface PushPublicStateTransport {
  runSectionUpdate: (patch: Record<string, unknown>) => Promise<void>;
  runMergeTransaction: (handler: {
    localPayload: Record<string, unknown>;
    baseRevision: number;
    updatedAt: string;
    updatedByUid: string;
    localEditedAtIso?: string;
  }) => Promise<{
    finalSizeKb: number;
    nextRevision: number;
    mergedFromServer: boolean;
    finalPayload: Record<string, unknown>;
    docExistedBefore: boolean;
  }>;
}

export async function pushPublicStateConfirmedToFirestore(
  state: ClubStoreState,
  options?: {
    baseRevision?: number;
    localEditedAtIso?: string;
    bypassRosterGuard?: boolean;
    prevState?: ClubStoreState;
    runHeavyRepairs?: boolean;
    skipNormalization?: boolean;
    forceFullTransaction?: boolean;
    _transport?: PushPublicStateTransport;
  }
): Promise<PublicPublishResult> {
  const totalStartMs = performance.now();
  const prepStartMs = totalStartMs;
  const user = auth.currentUser;
  const updatedByUid = user?.uid || 'diretoria_pin';

  const isCamp12 = state.campeonatoAtual?.id === 'camp-12-libertadores-2026';
  const shouldNormalizeAndReconcile =
    options?.runHeavyRepairs === true ||
    (!isCamp12 &&
      !options?.skipNormalization &&
      Boolean(options?.prevState) &&
      (didTimesStructureChange(options?.prevState?.times, state.times) ||
        options?.prevState?.jogos !== state.jogos));

  const cleanedState = shouldNormalizeAndReconcile
    ? reconciliarRodada3EFinal(
        limparJogosDuplicadosState(normalizarIdsDeTimes(state).nextState).nextState
      ).nextState
    : state;

  const shouldCheckIntegrity =
    !options?.bypassRosterGuard &&
    (options?.runHeavyRepairs === true ||
      (!options?.skipNormalization &&
        (!options?.prevState || didRosterDataChange(options.prevState, cleanedState))));

  if (shouldCheckIntegrity) {
    const integrity = hasMinimumRosterIntegrity(cleanedState);
    if (!integrity.ok) {
      return {
        ok: false,
        rosterIncomplete: true,
        message: `Elencos incompletos (${integrity.validCount}/${integrity.expectedCount} atletas com time válido — ${integrity.pct}%). Use "Reparar tudo" para normalizar os times e restaurar os elencos antes de publicar.`,
      };
    }
  }

  const payload = buildPublicPayload(cleanedState);
  const updatedAt = new Date().toISOString();
  const baseRevision = options?.baseRevision ?? 0;
  const body = {
    schemaVersion: 2,
    revision: baseRevision + 1,
    updatedAt,
    updatedByUid,
    payload,
  };

  const fullDocSizeKb = estimateJsonSizeKb(body);
  if (fullDocSizeKb > MAX_PUBLIC_DOC_KB) {
    const breakdown = formatTopFieldsBreakdown(payload, 5);
    const totalMs = Math.max(0, Math.round(performance.now() - totalStartMs));
    recordPublishDiagnosticEntry({
      id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: updatedAt,
      prepararMs: totalMs,
      enviarMs: 0,
      confirmarMs: 0,
      totalMs,
      sizeKb: fullDocSizeKb,
      fullDocSizeKb,
      changedKeys: Object.keys(payload),
      mode: 'error',
      ok: false,
      error: `Limite de ${MAX_PUBLIC_DOC_KB} KB excedido (${fullDocSizeKb} KB). Maiores campos: ${breakdown}`,
    });
    return {
      ok: false,
      sizeExceeded: true,
      sizeKb: fullDocSizeKb,
      message: `O documento clube_publico/main atingiu ${Math.round(
        fullDocSizeKb
      )} KB (limite seguro: ${MAX_PUBLIC_DOC_KB} KB). Maiores campos: ${breakdown}.`,
    };
  }
  if (fullDocSizeKb > 700) {
    console.warn(
      `[Firestore] clube_publico/main aproximando do limite de ${MAX_PUBLIC_DOC_KB} KB (${fullDocSizeKb} KB).`
    );
  }

  const baselinePayload = lastKnownRemotePublicPayload;
  const hasBaseline = Boolean(baselinePayload && remotePublicDocExists);
  const hasKnownConflict = lastKnownRemotePublicRevision > baseRevision;
  const changedKeys = hasBaseline
    ? computeChangedPublicPayloadKeys(baselinePayload!, payload)
    : Object.keys(payload);
  const hasRemovedTopLevelKey =
    hasBaseline &&
    Object.keys(baselinePayload!).some(
      (k) => !Object.prototype.hasOwnProperty.call(payload, k)
    );

  const canUseSectionUpdate =
    hasBaseline &&
    !hasKnownConflict &&
    !hasRemovedTopLevelKey &&
    !options?.forceFullTransaction;

  const prepararMs = Math.max(0, Math.round(performance.now() - prepStartMs));

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineMutation({
      kind: 'public_state',
      docId: 'main',
      data: { ...body, baseRevision },
    });
    const totalMs = Math.max(0, Math.round(performance.now() - totalStartMs));
    recordPublishDiagnosticEntry({
      id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: updatedAt,
      prepararMs,
      enviarMs: 0,
      confirmarMs: 0,
      totalMs,
      sizeKb: fullDocSizeKb,
      fullDocSizeKb,
      changedKeys,
      mode: 'offline_queue',
      ok: false,
      error: 'Sem conexão com a internet (fila offline)',
    });
    return {
      ok: false,
      offline: true,
      queued: true,
      sizeKb: fullDocSizeKb,
      prepararMs,
      enviarMs: 0,
      confirmarMs: 0,
      totalMs,
      changedKeys,
      message:
        'Sem conexão com a internet. A alteração foi salva neste aparelho e será publicada automaticamente ao reconectar.',
    };
  }

  const defaultTransport: PushPublicStateTransport = {
    runSectionUpdate: async (patch) => {
      const publicRef = doc(db, 'clube_publico', 'main');
      await updateDoc(publicRef, patch);
    },
    runMergeTransaction: async ({
      localPayload,
      baseRevision: txBaseRev,
      updatedAt: txUpdatedAt,
      updatedByUid: txUpdatedByUid,
      localEditedAtIso,
    }) => {
      const publicRef = doc(db, 'clube_publico', 'main');
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(publicRef);
        const serverData = snap.exists()
          ? (snap.data() as {
              revision?: unknown;
              updatedAt?: string;
              payload?: Record<string, unknown>;
            })
          : null;
        const serverRevision =
          typeof serverData?.revision === 'number' && Number.isFinite(serverData.revision)
            ? serverData.revision
            : 0;

        const shouldMerge =
          snap.exists() && Boolean(serverData?.payload) && serverRevision > txBaseRev;

        const finalPayload =
          shouldMerge && serverData?.payload
            ? mergePublicPayloads(
                serverData.payload,
                localPayload,
                serverData.updatedAt,
                localEditedAtIso || txUpdatedAt
              )
            : localPayload;

        const nextRevision = serverRevision + 1;
        const finalBody = {
          schemaVersion: 2,
          revision: nextRevision,
          updatedAt: txUpdatedAt,
          updatedByUid: txUpdatedByUid,
          payload: finalPayload,
        };

        const finalSizeKb = estimateJsonSizeKb(finalBody);
        if (finalSizeKb > MAX_PUBLIC_DOC_KB) {
          const breakdown = formatTopFieldsBreakdown(finalPayload, 5);
          throw new Error(`SIZE_EXCEEDED::${finalSizeKb}::${breakdown}`);
        }

        tx.set(publicRef, finalBody);
        return {
          finalSizeKb,
          nextRevision,
          mergedFromServer: shouldMerge,
          finalPayload,
          docExistedBefore: snap.exists(),
        };
      });
    },
  };

  const transport = options?._transport || defaultTransport;

  try {
    const sendStartMs = performance.now();
    let sentSizeKb = fullDocSizeKb;
    let nextRevision = Math.max(baseRevision, lastKnownRemotePublicRevision) + 1;
    let mergedFromServer = false;
    let mergedPayload: Record<string, unknown> | undefined;
    let usedMode: PublishModeType = canUseSectionUpdate
      ? 'section_update'
      : hasKnownConflict
      ? 'transaction_merge'
      : 'transaction_create';
    let enviarMs = 0;
    let confirmarMs = 0;

    if (canUseSectionUpdate) {
      const sectionPatch = buildSectionUpdatePatch(changedKeys, payload, {
        revision: nextRevision,
        updatedAt,
        updatedByUid,
      });
      sentSizeKb = estimateJsonSizeKb(sectionPatch);
      enviarMs = Math.max(0, Math.round(performance.now() - sendStartMs));
      const confirmStartMs = performance.now();
      try {
        await transport.runSectionUpdate(sectionPatch);
        confirmarMs = Math.max(0, Math.round(performance.now() - confirmStartMs));
        setRemotePublicBaselineForSync(payload, nextRevision, true);
      } catch (sectionErr: unknown) {
        const sCode =
          typeof sectionErr === 'object' && sectionErr !== null && 'code' in sectionErr
            ? String((sectionErr as { code?: unknown }).code || '')
            : '';
        const sMsg = sectionErr instanceof Error ? sectionErr.message : String(sectionErr);
        // Se o documento não existir ainda no servidor, faz fallback para criação inicial em transação
        if (sCode === 'not-found' || sMsg.toLowerCase().includes('no document to update')) {
          const fallbackSendStart = performance.now();
          const txOutcome = await transport.runMergeTransaction({
            localPayload: payload,
            baseRevision,
            updatedAt,
            updatedByUid,
            localEditedAtIso: options?.localEditedAtIso,
          });
          enviarMs = Math.max(0, Math.round(performance.now() - fallbackSendStart));
          confirmarMs = 0;
          sentSizeKb = txOutcome.finalSizeKb;
          nextRevision = txOutcome.nextRevision;
          mergedFromServer = txOutcome.mergedFromServer;
          mergedPayload = txOutcome.finalPayload;
          usedMode = txOutcome.mergedFromServer ? 'transaction_merge' : 'transaction_create';
          setRemotePublicBaselineForSync(txOutcome.finalPayload, nextRevision, true);
        } else {
          throw sectionErr;
        }
      }
    } else {
      const txOutcome = await transport.runMergeTransaction({
        localPayload: payload,
        baseRevision,
        updatedAt,
        updatedByUid,
        localEditedAtIso: options?.localEditedAtIso,
      });
      enviarMs = Math.max(0, Math.round(performance.now() - sendStartMs));
      const confirmStartMs = performance.now();
      sentSizeKb = txOutcome.finalSizeKb;
      nextRevision = txOutcome.nextRevision;
      mergedFromServer = txOutcome.mergedFromServer;
      mergedPayload = txOutcome.finalPayload;
      usedMode = txOutcome.mergedFromServer
        ? 'transaction_merge'
        : txOutcome.docExistedBefore
        ? 'transaction_merge'
        : 'transaction_create';
      setRemotePublicBaselineForSync(txOutcome.finalPayload, nextRevision, true);
      confirmarMs = Math.max(0, Math.round(performance.now() - confirmStartMs));
    }

    const totalMs = Math.max(0, Math.round(performance.now() - totalStartMs));

    const cleanQueue = readOfflineQueue().filter(
      (item) => !(item.kind === 'public_state' && item.docId === 'main')
    );
    writeOfflineQueue(cleanQueue);

    recordPublishDiagnosticEntry({
      id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: updatedAt,
      prepararMs,
      enviarMs,
      confirmarMs,
      totalMs,
      sizeKb: sentSizeKb,
      fullDocSizeKb,
      changedKeys,
      mode: usedMode,
      ok: true,
    });

    return {
      ok: true,
      updatedAt,
      sizeKb: sentSizeKb,
      prepararMs,
      enviarMs,
      confirmarMs,
      totalMs,
      changedKeys,
      publishMode: usedMode,
      newRevision: nextRevision,
      mergedFromServer,
      mergedPayload: mergedFromServer ? (mergedPayload as Partial<ClubStoreState>) : undefined,
      message: mergedFromServer
        ? 'Publicado com mesclagem automática das alterações feitas por outra pessoa.'
        : 'Classificação oficial salva e sincronizada para todos.',
    };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const totalMs = Math.max(0, Math.round(performance.now() - totalStartMs));
    if (rawMsg.startsWith('SIZE_EXCEEDED::')) {
      const parts = rawMsg.split('::');
      const exceededKb = Number(parts[1] || MAX_PUBLIC_DOC_KB);
      const breakdown = parts.slice(2).join('::') || formatTopFieldsBreakdown(payload, 5);
      recordPublishDiagnosticEntry({
        id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: updatedAt,
        prepararMs,
        enviarMs: 0,
        confirmarMs: 0,
        totalMs,
        sizeKb: exceededKb,
        fullDocSizeKb: exceededKb,
        changedKeys,
        mode: 'error',
        ok: false,
        error: `Limite de ${MAX_PUBLIC_DOC_KB} KB excedido (${Math.round(exceededKb)} KB)${
          breakdown ? ` · ${breakdown}` : ''
        }`,
      });
      return {
        ok: false,
        sizeExceeded: true,
        sizeKb: exceededKb,
        prepararMs,
        totalMs,
        changedKeys,
        message: `Após mesclar com o servidor, o documento atingiu ${Math.round(
          exceededKb
        )} KB (limite seguro: ${MAX_PUBLIC_DOC_KB} KB).${
          breakdown ? ` Maiores campos: ${breakdown}.` : ''
        }`,
      };
    }

    handleFirestoreError(err, OperationType.WRITE, PUBLIC_DOC_PATH);
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    recordPublishDiagnosticEntry({
      id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: updatedAt,
      prepararMs,
      enviarMs: Math.max(0, totalMs - prepararMs),
      confirmarMs: 0,
      totalMs,
      sizeKb: fullDocSizeKb,
      fullDocSizeKb,
      changedKeys,
      mode: 'error',
      ok: false,
      error: code ? `${code}: ${rawMsg}` : rawMsg,
    });

    if (
      code === 'permission-denied' ||
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.toLowerCase().includes('permission')
    ) {
      return {
        ok: false,
        permissionDenied: true,
        prepararMs,
        totalMs,
        changedKeys,
        message:
          'Permissão negada ou PIN da Diretoria expirado. Reative o Acesso Diretoria com o PIN e tente de novo.',
      };
    }

    if (
      code === 'unavailable' ||
      rawMsg.toLowerCase().includes('offline') ||
      rawMsg.toLowerCase().includes('network')
    ) {
      enqueueOfflineMutation({
        kind: 'public_state',
        docId: 'main',
        data: { ...body, baseRevision },
      });
      return {
        ok: false,
        offline: true,
        queued: true,
        sizeKb: fullDocSizeKb,
        prepararMs,
        totalMs,
        changedKeys,
        message:
          'Sem conexão ou servidor indisponível. Alteração salva na fila local para reenvio automático.',
      };
    }

    return {
      ok: false,
      prepararMs,
      totalMs,
      changedKeys,
      message: `Falha ao salvar no Firestore (${code || rawMsg}).`,
    };
  }
}

export async function pushPublicStateToFirestore(state: ClubStoreState): Promise<boolean> {
  const res = await pushPublicStateConfirmedToFirestore(state);
  return res.ok;
}

export async function forceFetchPublicStateFromServer(): Promise<{
  ok: boolean;
  payload?: Partial<ClubStoreState>;
  updatedAt?: string;
  revision?: number;
  message?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      message: 'Sem conexão com a internet para consultar o servidor.',
    };
  }
  try {
    const snap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    if (!snap.exists()) {
      return {
        ok: false,
        message: 'Nenhum dado publicado encontrado no Firestore (clube_publico/main).',
      };
    }
    const raw = snap.data() as {
      payload?: Partial<ClubStoreState>;
      updatedAt?: string;
      revision?: number;
    };
    if (!raw?.payload) {
      return {
        ok: false,
        message: 'Documento público no servidor ainda sem conteúdo.',
      };
    }
    const rev = typeof raw.revision === 'number' ? raw.revision : 0;
    setRemotePublicBaselineForSync(raw.payload as Record<string, unknown>, rev, true);
    return {
      ok: true,
      payload: raw.payload,
      updatedAt: raw.updatedAt || new Date().toISOString(),
      revision: rev,
    };
  } catch (err: unknown) {
    handleFirestoreError(err, OperationType.GET, PUBLIC_DOC_PATH);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Não foi possível atualizar do servidor (${msg}).`,
    };
  }
}

export async function fetchPublicServerMetadata(): Promise<{
  ok: boolean;
  updatedAt?: string;
  revision?: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false };
  }
  try {
    const snap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    if (!snap.exists()) return { ok: false };
    const raw = snap.data() as { updatedAt?: string; revision?: number };
    return {
      ok: true,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      revision: typeof raw.revision === 'number' ? raw.revision : undefined,
    };
  } catch {
    return { ok: false };
  }
}

export async function pushPrivateFinanceToFirestore(state: ClubStoreState): Promise<boolean> {
  const finance = buildPrivateFinancePayload(state);
  const body = {
    updatedAt: new Date().toISOString(),
    pagamentos: finance.pagamentos,
    contatos: finance.contatos,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'private_finance', docId: 'finance', data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'clube_privado', 'finance'), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, PRIVATE_DOC_PATH);
    enqueueOfflineMutation({ kind: 'private_finance', docId: 'finance', data: body });
    return false;
  }
}

export async function pushPresencaToFirestore(registro: PresencaRegistro): Promise<boolean> {
  const body = {
    id: registro.id,
    rodada: registro.rodada,
    timeId: registro.timeId,
    associadoId: registro.associadoId,
    resposta: registro.resposta,
    atualizadoEm: registro.atualizadoEm,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'presenca', docId: registro.id, data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'presencas', registro.id), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `presencas/${registro.id}`);
    enqueueOfflineMutation({ kind: 'presenca', docId: registro.id, data: body });
    return false;
  }
}

export async function pushVotoCraqueToFirestore(
  voto: VotoCraque
): Promise<{ ok: boolean; error?: string }> {
  const body = {
    id: voto.id,
    jogoId: voto.jogoId,
    eleitorAssociadoId: voto.eleitorAssociadoId,
    candidatoAssociadoId: voto.candidatoAssociadoId,
    criadoEm: voto.criadoEm,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Sem conexão com a internet. Conecte-se para registrar o voto no Firestore.',
    };
  }

  try {
    const voteRef = doc(db, 'votos_craque', voto.id);
    await setDoc(voteRef, body);
    await waitForPendingWrites(db);
    const verifySnap = await getDocFromServer(voteRef);
    if (!verifySnap.exists()) {
      return {
        ok: false,
        error: 'O servidor do Firestore não confirmou o registro do voto. Tente novamente.',
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    handleFirestoreError(err, OperationType.WRITE, `votos_craque/${voto.id}`);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Falha ao gravar voto no Firestore: ${msg}`,
    };
  }
}

export async function forceFetchVotosCraqueFromServer(): Promise<{
  ok: boolean;
  votos?: VotoCraque[];
  error?: string;
}> {
  try {
    const snap = await getDocsFromServer(collection(db, 'votos_craque'));
    return {
      ok: true,
      votos: snap.docs.map((d) => d.data() as VotoCraque),
    };
  } catch (err: unknown) {
    handleFirestoreError(err, OperationType.LIST, 'votos_craque');
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Falha ao buscar votos no Firestore: ${msg}`,
    };
  }
}

export async function pushParticipacaoToFirestore(part: ParticipacaoMensal): Promise<boolean> {
  const body: Record<string, unknown> = {
    id: part.id,
    competenciaId: part.competenciaId,
    associadoId: part.associadoId,
    status: part.status,
    atualizadoEm: new Date().toISOString(),
  };
  if (part.motivoDesistencia) {
    body.motivoDesistencia = part.motivoDesistencia.slice(0, 240);
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'participacao', docId: part.id, data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'participacoes_mensais', part.id), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `participacoes_mensais/${part.id}`);
    enqueueOfflineMutation({ kind: 'participacao', docId: part.id, data: body });
    return false;
  }
}

export async function pushFinanceiroConfigToFirestore(cfg: FinanceiroConfig): Promise<boolean> {
  const body: Record<string, unknown> = {
    saldoInicial: Number(cfg.saldoInicial) || 0,
    saldoInicialData: (cfg.saldoInicialData || '2026-12-01').slice(0, 10),
    categoriasSaida: (cfg.categoriasSaida || []).slice(0, 40),
    mostrarCaixaEGastos: Boolean(cfg.mostrarCaixaEGastos),
    mostrarRecebimentos: Boolean(cfg.mostrarRecebimentos),
    mostrarNomes: Boolean(cfg.mostrarNomes),
  };
  if (cfg.atualizadoPor) body.atualizadoPor = cfg.atualizadoPor.slice(0, 120);
  if (cfg.atualizadoEm) body.atualizadoEm = cfg.atualizadoEm.slice(0, 64);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'financeiro_config', docId: 'main', data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'financeiro_config', 'main'), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'financeiro_config/main');
    enqueueOfflineMutation({ kind: 'financeiro_config', docId: 'main', data: body });
    return false;
  }
}

export async function pushFinanceiroMovimentoToFirestore(mov: FinanceiroMovimento): Promise<boolean> {
  const body: Record<string, unknown> = {
    id: mov.id,
    tipo: mov.tipo,
    valor: Number(mov.valor),
    data: mov.data.slice(0, 10),
    categoria: mov.categoria.slice(0, 80),
    descricao: mov.descricao.slice(0, 300),
    formaPagamento: mov.formaPagamento,
    criadoPorNome: mov.criadoPorNome.slice(0, 120),
    criadoEm: mov.criadoEm.slice(0, 64),
  };
  if (mov.estornoTipoOriginal) body.estornoTipoOriginal = mov.estornoTipoOriginal;
  if (mov.quemPagou) body.quemPagou = mov.quemPagou.slice(0, 120);
  if (mov.campeonatoId) body.campeonatoId = mov.campeonatoId.slice(0, 128);
  if (mov.campeonatoRotulo) body.campeonatoRotulo = mov.campeonatoRotulo.slice(0, 120);
  if (mov.criadoPorId) body.criadoPorId = mov.criadoPorId.slice(0, 128);
  if (mov.comprovanteDataUrl && mov.comprovanteDataUrl.length <= 450000) {
    body.comprovanteDataUrl = mov.comprovanteDataUrl;
  }
  if (mov.estornoDe) body.estornoDe = mov.estornoDe;
  if (mov.motivoEstorno) body.motivoEstorno = mov.motivoEstorno.slice(0, 240);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'financeiro_movimento', docId: mov.id, data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'financeiro_movimentos', mov.id), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `financeiro_movimentos/${mov.id}`);
    enqueueOfflineMutation({ kind: 'financeiro_movimento', docId: mov.id, data: body });
    return false;
  }
}

export async function resetFinanceiroInFirestore(params: {
  nextConfig: FinanceiroConfig;
  resetParticipacoes: ParticipacaoMensal[];
  nextStateForPrivate: ClubStoreState;
}): Promise<{ ok: boolean; error?: string }> {
  const { nextConfig, resetParticipacoes, nextStateForPrivate } = params;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Sem conexão com a internet para zerar os dados do Financeiro no Firestore.',
    };
  }

  try {
    const movSnap = await getDocsFromServer(collection(db, 'financeiro_movimentos'));
    for (const movDoc of movSnap.docs) {
      await deleteDoc(doc(db, 'financeiro_movimentos', movDoc.id));
    }

    const partSnap = await getDocsFromServer(collection(db, 'participacoes_mensais'));
    const resetPartIds = new Set(resetParticipacoes.map((p) => p.id));
    for (const partDoc of partSnap.docs) {
      if (!resetPartIds.has(partDoc.id)) {
        await deleteDoc(doc(db, 'participacoes_mensais', partDoc.id));
      }
    }

    for (const part of resetParticipacoes) {
      await setDoc(doc(db, 'participacoes_mensais', part.id), {
        id: part.id,
        competenciaId: part.competenciaId,
        associadoId: part.associadoId,
        status: 'pendente',
        atualizadoEm: new Date().toISOString(),
      });
    }

    await setDoc(doc(db, 'financeiro_config', 'main'), {
      saldoInicial: 0,
      saldoInicialData: nextConfig.saldoInicialData.slice(0, 10),
      categoriasSaida: (nextConfig.categoriasSaida || []).slice(0, 40),
      mostrarCaixaEGastos: false,
      mostrarRecebimentos: false,
      mostrarNomes: false,
      atualizadoPor: nextConfig.atualizadoPor || 'Yuri Nogueira',
      atualizadoEm: new Date().toISOString(),
    });

    const finance = buildPrivateFinancePayload(nextStateForPrivate);
    await setDoc(doc(db, 'clube_privado', 'finance'), {
      updatedAt: new Date().toISOString(),
      pagamentos: [],
      contatos: finance.contatos,
    });

    // Limpa fila offline financeira antiga para evitar ressuscitar movimentos apagados
    const cleanQueue = readOfflineQueue().filter(
      (item) =>
        item.kind !== 'financeiro_movimento' &&
        item.kind !== 'financeiro_config' &&
        item.kind !== 'participacao' &&
        item.kind !== 'private_finance'
    );
    writeOfflineQueue(cleanQueue);

    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err: unknown) {
    handleFirestoreError(err, OperationType.DELETE, 'financeiro_movimentos');
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

export async function pushMemorialToFirestore(memorial: MemorialData): Promise<boolean> {
  const body: Record<string, unknown> = {
    titulo: memorial.titulo.slice(0, 160),
    apelido: memorial.apelido.slice(0, 60),
    dataNascimento: memorial.dataNascimento.slice(0, 20),
    dataFalecimento: memorial.dataFalecimento.slice(0, 20),
    fraseHomenagem: memorial.fraseHomenagem.slice(0, 800),
    textoCopa: memorial.textoCopa.slice(0, 1200),
    marcos: (memorial.marcos || []).slice(0, 30),
  };
  if (typeof memorial.dataNascimentoConfirmar === 'boolean') {
    body.dataNascimentoConfirmar = memorial.dataNascimentoConfirmar;
  }
  if (typeof memorial.dataFalecimentoConfirmar === 'boolean') {
    body.dataFalecimentoConfirmar = memorial.dataFalecimentoConfirmar;
  }
  if (memorial.fotoDataUrl && memorial.fotoDataUrl.length <= 450000) {
    body.fotoDataUrl = memorial.fotoDataUrl;
  }
  if (memorial.atualizadoEm) body.atualizadoEm = memorial.atualizadoEm.slice(0, 64);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'memorial', docId: 'bolt', data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'memorial', 'bolt'), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'memorial/bolt');
    enqueueOfflineMutation({ kind: 'memorial', docId: 'bolt', data: body });
    return false;
  }
}

export async function pushMemorialHomenagemToFirestore(
  item: MemorialHomenagem
): Promise<boolean> {
  const body: Record<string, unknown> = {
    id: item.id,
    autorNome: item.autorNome.slice(0, 120),
    mensagem: item.mensagem.slice(0, 280),
    dataIso: item.dataIso.slice(0, 20),
    status: item.status,
    criadoEm: item.criadoEm.slice(0, 64),
  };
  if (item.autorAssociadoId) body.autorAssociadoId = item.autorAssociadoId.slice(0, 128);
  if (item.moderadoPor) body.moderadoPor = item.moderadoPor.slice(0, 120);
  if (item.moderadoEm) body.moderadoEm = item.moderadoEm.slice(0, 64);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({ kind: 'memorial_homenagem', docId: item.id, data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'memorial_homenagens', item.id), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `memorial_homenagens/${item.id}`);
    enqueueOfflineMutation({ kind: 'memorial_homenagem', docId: item.id, data: body });
    return false;
  }
}

export async function flushOfflineQueue(
  includeDiretoria = false
): Promise<{ flushed: number; remaining: number }> {
  const queue = readOfflineQueue();
  if (queue.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0, remaining: queue.length };
  }

  const DIRETORIA_QUEUE_KINDS = new Set<OfflineMutation['kind']>([
    'public_state',
    'private_finance',
    'participacao',
    'financeiro_config',
    'financeiro_movimento',
    'memorial',
  ]);

  const remaining: OfflineMutation[] = [];
  let flushed = 0;

  for (const item of queue) {
    if (!includeDiretoria && DIRETORIA_QUEUE_KINDS.has(item.kind)) {
      remaining.push(item);
      continue;
    }
    try {
      if (item.kind === 'public_state') {
        const publicRef = doc(db, 'clube_publico', item.docId);
        const queuedPayload = item.data?.payload as Record<string, unknown> | undefined;
        const queuedUpdatedAt =
          typeof item.data?.updatedAt === 'string'
            ? item.data.updatedAt
            : item.createdAt;
        const queuedBaseRev =
          typeof item.data?.baseRevision === 'number' ? item.data.baseRevision : 0;

        await runTransaction(db, async (tx) => {
          const snap = await tx.get(publicRef);
          const serverData = snap.exists()
            ? (snap.data() as {
                revision?: unknown;
                updatedAt?: string;
                payload?: Record<string, unknown>;
              })
            : null;
          const serverRev =
            typeof serverData?.revision === 'number' ? serverData.revision : 0;
          const shouldMerge =
            snap.exists() &&
            Boolean(serverData?.payload) &&
            Boolean(queuedPayload) &&
            serverRev > queuedBaseRev;

          const nextPayload =
            shouldMerge && serverData?.payload && queuedPayload
              ? mergePublicPayloads(
                  serverData.payload,
                  queuedPayload,
                  serverData.updatedAt,
                  queuedUpdatedAt
                )
              : queuedPayload || item.data;

          const body = {
            schemaVersion: 2,
            revision: serverRev + 1,
            updatedAt: new Date().toISOString(),
            updatedByUid: auth.currentUser?.uid || 'diretoria_pin',
            payload: nextPayload,
          };
          const offlineSizeKb = estimateJsonSizeKb(body);
          if (offlineSizeKb > MAX_PUBLIC_DOC_KB) {
            throw new Error(
              `Documento excede ${MAX_PUBLIC_DOC_KB} KB ao sincronizar fila offline (${offlineSizeKb} KB).`
            );
          }
          tx.set(publicRef, body);
        });
      } else if (item.kind === 'private_finance') {
        await setDoc(doc(db, 'clube_privado', item.docId), item.data);
      } else if (item.kind === 'presenca') {
        await setDoc(doc(db, 'presencas', item.docId), item.data);
      } else if (item.kind === 'participacao') {
        await setDoc(doc(db, 'participacoes_mensais', item.docId), item.data);
      } else if (item.kind === 'financeiro_config') {
        await setDoc(doc(db, 'financeiro_config', item.docId), item.data);
      } else if (item.kind === 'financeiro_movimento') {
        await setDoc(doc(db, 'financeiro_movimentos', item.docId), item.data);
      } else if (item.kind === 'memorial') {
        await setDoc(doc(db, 'memorial', item.docId), item.data);
      } else if (item.kind === 'memorial_homenagem') {
        await setDoc(doc(db, 'memorial_homenagens', item.docId), item.data);
      }
      flushed++;
    } catch {
      remaining.push(item);
    }
  }

  writeOfflineQueue(remaining);
  return { flushed, remaining: remaining.length };
}

function parseVotoSelecaoDoc(raw: Record<string, unknown>, docId: string): VotoCapitaoRodada {
  const eleitorTipo = raw.eleitorTipo as 'capitao' | 'presidente' | 'convidado';
  const base: VotoCapitaoRodada = {
    id: docId,
    rodada: Number(raw.rodada) || 1,
    capitaoAssociadoId: String(raw.capitaoAssociadoId || raw.eleitorId || ''),
    eleitorId: String(raw.eleitorId || ''),
    eleitorNome: String(raw.eleitorNome || ''),
    eleitorTipo,
    timeId: String(raw.timeId || ''),
    melhorJogadorId: String(raw.melhorJogadorId || ''),
    enviadoEm: String(raw.enviadoEm || new Date().toISOString()),
  };
  if (eleitorTipo !== 'convidado') {
    base.goleiroId = typeof raw.goleiroId === 'string' ? raw.goleiroId : undefined;
    base.linhaIds = Array.isArray(raw.linhaIds) ? (raw.linhaIds as string[]) : undefined;
    base.linhaEscalacao = Array.isArray(raw.linhaEscalacao)
      ? (raw.linhaEscalacao as VotoCapitaoRodada['linhaEscalacao'])
      : undefined;
    if (raw.notas && typeof raw.notas === 'object') {
      const cleanNotas = sanitizeNotasCapitaoMap(raw.notas, {
        selfId: base.capitaoAssociadoId,
      });
      if (Object.keys(cleanNotas).length > 0) {
        base.notas = cleanNotas;
      }
    }
  }
  return base;
}

const VOTACAO_PRIVADA_DOC_PATH = 'votacao_privada/main';

export function buildRodadaDocId(rodada: number): string {
  const safeRound = Math.max(1, Math.min(50, Math.trunc(Number(rodada) || 1)));
  return `rodada_${safeRound}`;
}

export function buildDirectVoteDocId(rodada: number, eleitorId: string): string {
  const safeRound = Math.max(1, Math.min(50, Math.trunc(Number(rodada) || 1)));
  const cleanEleitor = eleitorId
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);
  return `r${safeRound}_${cleanEleitor || 'voto'}`;
}

export function getVotosRodadaCollectionPath(rodada: number): string {
  return `votacoes_rodada/${buildRodadaDocId(rodada)}/votos`;
}

export function getVotoRodadaDocPath(rodada: number, votoId: string): string {
  return `votacoes_rodada/${buildRodadaDocId(rodada)}/votos/${votoId}`;
}

function mergeVoteLists(
  primary: VotoCapitaoRodada[],
  legacy: VotoCapitaoRodada[]
): VotoCapitaoRodada[] {
  const map = new Map<string, VotoCapitaoRodada>();
  for (const v of legacy) {
    const key = `${v.rodada}:${v.id || v.eleitorId || v.capitaoAssociadoId}`;
    map.set(key, v);
  }
  for (const v of primary) {
    const key = `${v.rodada}:${v.id || v.eleitorId || v.capitaoAssociadoId}`;
    map.set(key, v);
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.enviadoEm || '').localeCompare(String(a.enviadoEm || ''))
  );
}

function normalizeEleitoresExtrasList(raw: unknown): EleitorExtraRodada[] {
  if (!Array.isArray(raw)) return [];
  const result: EleitorExtraRodada[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const ex = item as Record<string, unknown>;
    const rodada = Number(ex.rodada) || 0;
    const id = typeof ex.id === 'string' ? ex.id : '';
    const nome = typeof ex.nome === 'string' ? ex.nome.trim() : '';
    const token = typeof ex.token === 'string' ? ex.token.trim() : '';
    if (!rodada || !id || !nome) continue;
    const rawTipo = String(ex.tipo || 'convidado');
    result.push({
      id,
      rodada,
      nome: nome.slice(0, 120),
      tipo: 'convidado',
      ehAssociado:
        rawTipo === 'associado'
          ? true
          : typeof ex.ehAssociado === 'boolean'
          ? ex.ehAssociado
          : Boolean(ex.associadoId),
      ...(typeof ex.associadoId === 'string' && ex.associadoId
        ? { associadoId: ex.associadoId }
        : {}),
      token,
      criadoEm: typeof ex.criadoEm === 'string' ? ex.criadoEm : new Date().toISOString(),
    });
  }
  return result.slice(0, 200);
}

function normalizeAnulacoesList(raw: unknown): VotoAnulacaoRegistro[] {
  if (!Array.isArray(raw)) return [];
  const out: VotoAnulacaoRegistro[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.motivo !== 'string') continue;
    const rawTipo = String(rec.eleitorTipo || 'capitao');
    const eleitorTipo =
      rawTipo === 'presidente' || rawTipo === 'convidado' ? rawTipo : 'capitao';
    out.push({
      id: rec.id,
      rodada: Number(rec.rodada) || 1,
      eleitorId: String(rec.eleitorId || ''),
      eleitorNome: String(rec.eleitorNome || 'Eleitor'),
      eleitorTipo,
      token: String(rec.token || ''),
      motivo: rec.motivo,
      anuladoPorNome: String(rec.anuladoPorNome || 'Presidente'),
      ...(typeof rec.anuladoPorUid === 'string' ? { anuladoPorUid: rec.anuladoPorUid } : {}),
      anuladoEm: String(rec.anuladoEm || new Date().toISOString()),
    });
  }
  return out.slice(0, 200);
}

export function getAllVotacaoRounds(state: Pick<
  ClubStoreState,
  'jogos' | 'eleitoresExtras' | 'votosCapitaes' | 'revelacoesRodada' | 'selecaoPrazos'
>): number[] {
  const set = new Set<number>(getRodadasCampeonato(state.jogos || []));
  for (const ex of state.eleitoresExtras || []) {
    if (ex.rodada >= 1 && ex.rodada <= 50) set.add(ex.rodada);
  }
  for (const v of state.votosCapitaes || []) {
    if (v.rodada >= 1 && v.rodada <= 50) set.add(v.rodada);
  }
  for (const r of state.revelacoesRodada || []) {
    if (r.rodada >= 1 && r.rodada <= 50) set.add(r.rodada);
  }
  for (const key of Object.keys(state.selecaoPrazos || {})) {
    const n = Number(key);
    if (Number.isInteger(n) && n >= 1 && n <= 50) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export interface VotacaoPrivadaData {
  eleitoresTokens: Record<string, string>;
  eleitoresExtras: EleitorExtraRodada[];
  anulacoesVoto: VotoAnulacaoRegistro[];
  updatedAt?: string;
}

export async function saveVotacaoPrivadaTransaction(
  updater: (current: VotacaoPrivadaData) => VotacaoPrivadaData
): Promise<{ ok: boolean; data?: VotacaoPrivadaData; error?: string }> {
  const user = auth.currentUser;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Aparelho offline. Conecte-se para salvar.' };
  }
  const privRef = doc(db, 'votacao_privada', 'main');
  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(privRef);
      const raw = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
      const current: VotacaoPrivadaData = {
        eleitoresTokens:
          raw.eleitoresTokens && typeof raw.eleitoresTokens === 'object'
            ? { ...(raw.eleitoresTokens as Record<string, string>) }
            : {},
        eleitoresExtras: normalizeEleitoresExtrasList(raw.eleitoresExtras),
        anulacoesVoto: normalizeAnulacoesList(raw.anulacoesVoto),
      };
      const next = updater(current);
      const nowIso = new Date().toISOString();
      const body = {
        eleitoresTokens: next.eleitoresTokens,
        eleitoresExtras: next.eleitoresExtras.slice(0, 200),
        anulacoesVoto: next.anulacoesVoto.slice(0, 200),
        updatedAt: nowIso,
        updatedByUid: user?.uid || 'diretoria_pin',
      };
      tx.set(privRef, body);
      return { ...next, updatedAt: nowIso };
    });
    return { ok: true, data: result };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, VOTACAO_PRIVADA_DOC_PATH);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function annulVotoSelecaoByDirector(params: {
  voto: VotoCapitaoRodada;
  anuladoPorNome: string;
  anuladoPorUid?: string;
  motivo: string;
}): Promise<{ ok: boolean; registro?: VotoAnulacaoRegistro; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Conecte-se à internet para anular um voto.',
    };
  }

  const rodadaId = buildRodadaDocId(params.voto.rodada);
  const directId = buildDirectVoteDocId(
    params.voto.rodada,
    params.voto.eleitorId || params.voto.capitaoAssociadoId
  );
  const targetIds = Array.from(
    new Set([params.voto.id, directId].filter((id) => typeof id === 'string' && id.trim().length > 0))
  );
  if (targetIds.length === 0) {
    return { ok: false, error: 'Identificador do voto não encontrado.' };
  }

  try {
    for (const id of targetIds) {
      await deleteDoc(doc(db, 'votacoes_rodada', rodadaId, 'votos', id));
      try {
        await deleteDoc(doc(db, 'votos_selecao', id));
      } catch {
        // Legado opcional
      }
    }
    await waitForPendingWrites(db);

    for (const id of targetIds) {
      const checkSnap = await getDocFromServer(doc(db, 'votacoes_rodada', rodadaId, 'votos', id));
      if (checkSnap.exists()) {
        return {
          ok: false,
          error: 'O voto ainda consta no servidor após tentativa de exclusão. Tente novamente.',
        };
      }
    }

    const rawTipo = String(params.voto.eleitorTipo || 'capitao');
    const eleitorTipo: 'capitao' | 'presidente' | 'convidado' =
      rawTipo === 'presidente' || rawTipo === 'convidado' ? rawTipo : 'capitao';

    const registro: VotoAnulacaoRegistro = {
      id: `anul_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      rodada: params.voto.rodada,
      eleitorId: params.voto.eleitorId || params.voto.capitaoAssociadoId,
      eleitorNome: params.voto.eleitorNome || 'Eleitor',
      eleitorTipo,
      token: params.voto.id || directId,
      motivo: params.motivo.trim().slice(0, 240),
      anuladoPorNome: params.anuladoPorNome.slice(0, 120),
      ...(params.anuladoPorUid ? { anuladoPorUid: params.anuladoPorUid } : {}),
      anuladoEm: new Date().toISOString(),
    };

    const privRes = await saveVotacaoPrivadaTransaction((curr) => ({
      ...curr,
      anulacoesVoto: [registro, ...curr.anulacoesVoto].slice(0, 200),
    }));
    if (!privRes.ok) {
      return {
        ok: true,
        registro,
        error: privRes.error,
      };
    }

    return { ok: true, registro };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, getVotoRodadaDocPath(params.voto.rodada, targetIds[0]));
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao anular o voto no Firestore.',
    };
  }
}

export interface MoveVotoSkippedItem {
  voto: VotoCapitaoRodada;
  motivo: string;
}

export interface MoveVotoResult {
  ok: boolean;
  movedVotes: VotoCapitaoRodada[];
  skipped: MoveVotoSkippedItem[];
  auditRegistros: VotoAnulacaoRegistro[];
  error?: string;
}

export function buildMovedVoteRecord(
  voto: VotoCapitaoRodada,
  targetRodada: number
):
  | {
      ok: true;
      rodadaId: string;
      votoId: string;
      votoObj: VotoCapitaoRodada;
      firestoreBody: Record<string, unknown>;
    }
  | { ok: false; error: string } {
  const safeRodada = Math.trunc(Number(targetRodada));
  if (!Number.isInteger(safeRodada) || safeRodada < 1 || safeRodada >= 50) {
    return { ok: false, error: 'Rodada de destino inválida (use 1 a 49).' };
  }

  const rawEleitorId = (voto.eleitorId || voto.capitaoAssociadoId || voto.id || '').trim();
  const safeEleitorId = rawEleitorId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeCapitaoId = (voto.capitaoAssociadoId || safeEleitorId || 'eleitor')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);

  if (!safeEleitorId || !safeCapitaoId || !voto.melhorJogadorId) {
    return { ok: false, error: 'Dados incompletos no voto selecionado.' };
  }

  const rawTipo = String(voto.eleitorTipo || 'capitao');
  const eleitorTipo: 'capitao' | 'presidente' | 'convidado' =
    rawTipo === 'presidente' || rawTipo === 'convidado' ? rawTipo : 'capitao';
  const isGuest = eleitorTipo === 'convidado';
  const rodadaId = buildRodadaDocId(safeRodada);
  const votoId = buildDirectVoteDocId(safeRodada, safeEleitorId);
  const enviadoEm = (voto.enviadoEm || new Date().toISOString()).slice(0, 64);

  if (!isGuest) {
    const gol = (voto.goleiroId || '').trim();
    const linha = Array.from(new Set((voto.linhaIds || []).filter(Boolean)));
    if (!gol || linha.length !== 6 || linha.includes(gol)) {
      return {
        ok: false,
        error: `Voto de ${voto.eleitorNome || safeEleitorId} não possui 1 GOL + 6 Linha válidos.`,
      };
    }
    if (voto.melhorJogadorId !== gol && !linha.includes(voto.melhorJogadorId)) {
      return {
        ok: false,
        error: `Melhor jogador de ${voto.eleitorNome || safeEleitorId} não pertence aos 7 escalados.`,
      };
    }
  }

  const firestoreBody: Record<string, unknown> = {
    id: votoId,
    rodadaId,
    rodada: safeRodada,
    eleitorId: safeEleitorId,
    eleitorNome: (voto.eleitorNome || 'Eleitor').trim().slice(0, 120),
    eleitorTipo,
    capitaoAssociadoId: safeCapitaoId,
    timeId: voto.timeId || '',
    melhorJogadorId: voto.melhorJogadorId,
    enviadoEm,
  };

  const cleanNotas =
    !isGuest && voto.notas
      ? sanitizeNotasCapitaoMap(voto.notas, { selfId: safeCapitaoId })
      : {};
  const hasNotas = !isGuest && Object.keys(cleanNotas).length > 0;

  if (!isGuest) {
    const uniqueLinha = Array.from(new Set((voto.linhaIds || []).filter(Boolean)));
    firestoreBody.goleiroId = voto.goleiroId;
    firestoreBody.linhaIds = uniqueLinha;
    if (Array.isArray(voto.linhaEscalacao)) {
      firestoreBody.linhaEscalacao = voto.linhaEscalacao.slice(0, 6);
    }
    if (hasNotas) {
      firestoreBody.notas = cleanNotas;
    }
  }

  const votoObj: VotoCapitaoRodada = {
    id: votoId,
    rodada: safeRodada,
    eleitorId: safeEleitorId,
    eleitorNome: String(firestoreBody.eleitorNome),
    eleitorTipo,
    capitaoAssociadoId: safeCapitaoId,
    timeId: voto.timeId || '',
    melhorJogadorId: voto.melhorJogadorId,
    enviadoEm,
    ...(isGuest
      ? {}
      : {
          goleiroId: voto.goleiroId,
          linhaIds: Array.from(new Set((voto.linhaIds || []).filter(Boolean))),
          ...(Array.isArray(voto.linhaEscalacao)
            ? { linhaEscalacao: voto.linhaEscalacao.slice(0, 6) }
            : {}),
          ...(hasNotas ? { notas: cleanNotas } : {}),
        }),
  };

  return { ok: true, rodadaId, votoId, votoObj, firestoreBody };
}

export async function moveVotosRodadaByDirector(params: {
  votos: VotoCapitaoRodada[];
  targetRodada: number;
  movidoPorNome: string;
  movidoPorUid?: string;
}): Promise<MoveVotoResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      movedVotes: [],
      skipped: [],
      auditRegistros: [],
      error: 'Conecte-se à internet para mover votos no Firestore.',
    };
  }
  const targetRodada = Math.trunc(Number(params.targetRodada));
  if (!Number.isInteger(targetRodada) || targetRodada < 1 || targetRodada >= 50) {
    return {
      ok: false,
      movedVotes: [],
      skipped: [],
      auditRegistros: [],
      error: 'Escolha uma rodada de destino válida (1 a 49).',
    };
  }
  if (!params.votos || params.votos.length === 0) {
    return {
      ok: false,
      movedVotes: [],
      skipped: [],
      auditRegistros: [],
      error: 'Nenhum voto selecionado para mover.',
    };
  }

  const targetRodadaId = buildRodadaDocId(targetRodada);
  const existingDocIds = new Set<string>();
  const existingEleitorIds = new Set<string>();
  const existingCapIds = new Set<string>();

  try {
    const existingSnap = await getDocsFromServer(
      collection(db, 'votacoes_rodada', targetRodadaId, 'votos')
    );
    for (const d of existingSnap.docs) {
      if (d.id.startsWith('diag_')) continue;
      existingDocIds.add(d.id);
      const parsed = parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id);
      if (parsed.eleitorId) existingEleitorIds.add(parsed.eleitorId);
      if (parsed.eleitorTipo !== 'convidado' && parsed.capitaoAssociadoId) {
        existingCapIds.add(parsed.capitaoAssociadoId);
      }
    }
  } catch {
    // Segue com checagem individual via checkDirectVoteExistsOnServer
  }

  try {
    await setDoc(doc(db, 'votacoes_rodada', targetRodadaId), {
      rodadaId: targetRodadaId,
      rodada: targetRodada,
      atualizadoEm: new Date().toISOString(),
    });
  } catch {
    // Container opcional para subcoleção
  }

  const movedVotes: VotoCapitaoRodada[] = [];
  const skipped: MoveVotoSkippedItem[] = [];
  const auditRegistros: VotoAnulacaoRegistro[] = [];

  for (const voto of params.votos) {
    if (voto.rodada === targetRodada) {
      skipped.push({
        voto,
        motivo: `${voto.eleitorNome || 'Eleitor'} já está na ${targetRodada}ª Rodada.`,
      });
      continue;
    }

    const built = buildMovedVoteRecord(voto, targetRodada);
    if (!built.ok) {
      skipped.push({ voto, motivo: built.error });
      continue;
    }

    const isCapCollision =
      built.votoObj.eleitorTipo !== 'convidado' &&
      existingCapIds.has(built.votoObj.capitaoAssociadoId);
    let collision =
      existingDocIds.has(built.votoId) ||
      existingEleitorIds.has(built.votoObj.eleitorId || '') ||
      isCapCollision;

    if (!collision) {
      const serverExisting = await checkDirectVoteExistsOnServer(targetRodada, built.votoId);
      if (serverExisting) collision = true;
    }

    if (collision) {
      skipped.push({
        voto,
        motivo: `${voto.eleitorNome || 'Eleitor'} já possui voto registrado na ${targetRodada}ª Rodada.`,
      });
      continue;
    }

    try {
      const destRef = doc(db, 'votacoes_rodada', built.rodadaId, 'votos', built.votoId);
      await setDoc(destRef, built.firestoreBody);
      await waitForPendingWrites(db);
      const confirmSnap = await getDocFromServer(destRef);
      if (!confirmSnap.exists()) {
        skipped.push({
          voto,
          motivo: `Servidor não confirmou gravação de ${voto.eleitorNome || 'Eleitor'} no destino.`,
        });
        continue;
      }

      const sourceRodadaId = buildRodadaDocId(voto.rodada);
      const sourceDirectId = buildDirectVoteDocId(
        voto.rodada,
        voto.eleitorId || voto.capitaoAssociadoId
      );
      const sourceDeleteIds = Array.from(
        new Set([voto.id, sourceDirectId].filter((id) => typeof id === 'string' && id.trim().length > 0))
      );
      for (const sid of sourceDeleteIds) {
        try {
          await deleteDoc(doc(db, 'votacoes_rodada', sourceRodadaId, 'votos', sid));
        } catch {
          // Segue
        }
        try {
          await deleteDoc(doc(db, 'votos_selecao', sid));
        } catch {
          // Legado opcional
        }
      }
      await waitForPendingWrites(db);

      existingDocIds.add(built.votoId);
      if (built.votoObj.eleitorId) existingEleitorIds.add(built.votoObj.eleitorId);
      if (built.votoObj.eleitorTipo !== 'convidado' && built.votoObj.capitaoAssociadoId) {
        existingCapIds.add(built.votoObj.capitaoAssociadoId);
      }

      movedVotes.push(built.votoObj);
      auditRegistros.push({
        id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        rodada: voto.rodada,
        eleitorId: built.votoObj.eleitorId || built.votoObj.capitaoAssociadoId,
        eleitorNome: built.votoObj.eleitorNome || 'Eleitor',
        eleitorTipo: built.votoObj.eleitorTipo || 'capitao',
        token: `${voto.id || sourceDirectId} -> ${built.votoId}`,
        motivo: `Movido da Seleção do Campeonato (Rodada ${voto.rodada}) para ${targetRodada}ª Rodada`,
        anuladoPorNome: params.movidoPorNome.slice(0, 120),
        ...(params.movidoPorUid ? { anuladoPorUid: params.movidoPorUid } : {}),
        anuladoEm: new Date().toISOString(),
      });
    } catch (err) {
      skipped.push({
        voto,
        motivo: err instanceof Error ? err.message : 'Erro ao gravar voto na rodada de destino.',
      });
    }
  }

  if (auditRegistros.length > 0) {
    await saveVotacaoPrivadaTransaction((curr) => ({
      ...curr,
      anulacoesVoto: [...auditRegistros, ...curr.anulacoesVoto].slice(0, 200),
    }));
  }

  return {
    ok: true,
    movedVotes,
    skipped,
    auditRegistros,
  };
}

export async function cleanExposedTokensFromPublicDoc(state: ClubStoreState): Promise<boolean> {
  if (!auth.currentUser || !navigator.onLine) return false;
  return pushPublicStateToFirestore(state);
}

export async function checkDirectVoteExistsOnServer(
  rodada: number,
  votoId: string
): Promise<VotoCapitaoRodada | null> {
  const cleanId = votoId.trim();
  if (!cleanId) return null;
  const rodadaId = buildRodadaDocId(rodada);

  try {
    const unifiedSnap = await getDocFromServer(
      doc(db, 'votacoes_rodada', rodadaId, 'votos', cleanId)
    );
    if (unifiedSnap.exists()) {
      return parseVotoSelecaoDoc(
        unifiedSnap.data() as Record<string, unknown>,
        unifiedSnap.id
      );
    }
  } catch {
    // Segue para verificar legado se necessário
  }

  try {
    const legacySnap = await getDocFromServer(doc(db, 'votos_selecao', cleanId));
    if (legacySnap.exists()) {
      return parseVotoSelecaoDoc(legacySnap.data() as Record<string, unknown>, legacySnap.id);
    }
  } catch {
    // ignore
  }
  return null;
}

export type SubmitVoteFirestoreResult =
  | {
      ok: true;
      status: 'confirmed';
      voto: VotoCapitaoRodada;
      path: string;
    }
  | {
      ok: false;
      status: 'pending_offline';
      voto: VotoCapitaoRodada;
      message: string;
      waitForServerConfirm: () => Promise<{ confirmed: boolean; error?: string }>;
    }
  | {
      ok: false;
      status: 'already_voted';
      existingVote: VotoCapitaoRodada | null;
      message: string;
    }
  | {
      ok: false;
      status: 'auth_error' | 'permission_denied' | 'error';
      anonymousDisabled?: boolean;
      message: string;
    };

export async function submitVotoSelecaoToFirestore(params: {
  voto: VotoCapitaoRodada;
  isGuest: boolean;
}): Promise<SubmitVoteFirestoreResult> {
  const rawEleitorId = (params.voto.eleitorId || params.voto.capitaoAssociadoId || '').trim();
  const safeEleitorId = rawEleitorId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeCapitaoId = (params.voto.capitaoAssociadoId || safeEleitorId || 'eleitor')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);

  if (!safeEleitorId || !safeCapitaoId) {
    return {
      ok: false,
      status: 'error',
      message: 'Identificação do eleitor inválida.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      status: 'error',
      message: 'Sem conexão com a internet. Conecte-se para salvar seu voto diretamente no Firestore.',
    };
  }

  const rodadaNum = Math.max(1, Math.min(50, Math.trunc(Number(params.voto.rodada) || 1)));
  const rodadaId = buildRodadaDocId(rodadaNum);
  const votoId = buildDirectVoteDocId(rodadaNum, safeEleitorId);
  const targetPath = getVotoRodadaDocPath(rodadaNum, votoId);

  // Autenticação anônima opcional (melhor esforço); não bloqueia caso esteja desativada no Console
  let voterUid: string | undefined = auth.currentUser?.uid;
  if (!voterUid) {
    const authRes = await ensureAnonymousFirebaseAuth();
    if (authRes.ok && authRes.uid) {
      voterUid = authRes.uid;
    }
  }

  const isGuest = params.isGuest;
  const nowIso = params.voto.enviadoEm || new Date().toISOString();
  const body: Record<string, unknown> = {
    id: votoId,
    rodadaId,
    rodada: rodadaNum,
    eleitorId: safeEleitorId,
    eleitorNome: (params.voto.eleitorNome || 'Eleitor').trim().slice(0, 120),
    eleitorTipo: isGuest
      ? 'convidado'
      : params.voto.eleitorTipo === 'presidente'
      ? 'presidente'
      : 'capitao',
    capitaoAssociadoId: safeCapitaoId,
    timeId: params.voto.timeId || '',
    melhorJogadorId: params.voto.melhorJogadorId,
    enviadoEm: nowIso,
  };
  if (voterUid) {
    body.voterUid = voterUid;
  }

  if (!isGuest) {
    body.goleiroId = params.voto.goleiroId;
    body.linhaIds = params.voto.linhaIds;
    if (Array.isArray(params.voto.linhaEscalacao)) {
      body.linhaEscalacao = params.voto.linhaEscalacao.slice(0, 6);
    }
    if (params.voto.notas) {
      const cleanNotas = sanitizeNotasCapitaoMap(params.voto.notas, {
        selfId: safeCapitaoId,
      });
      if (Object.keys(cleanNotas).length > 0) {
        body.notas = cleanNotas;
      }
    }
  }

  const roundRef = doc(db, 'votacoes_rodada', rodadaId);
  const voteRef = doc(db, 'votacoes_rodada', rodadaId, 'votos', votoId);

  try {
    const existing = await checkDirectVoteExistsOnServer(rodadaNum, votoId);
    if (existing) {
      return {
        ok: false,
        status: 'already_voted',
        existingVote: existing,
        message: 'Você já votou nesta rodada ✔',
      };
    }
  } catch {
    // Segue para tentativa de gravação e trata erros abaixo
  }

  try {
    // Atualiza/cria metadado da rodada (melhor esforço)
    try {
      await setDoc(roundRef, {
        rodadaId,
        rodada: rodadaNum,
        atualizadoEm: nowIso,
      });
    } catch {
      // A subcoleção votos funciona mesmo se o container falhar
    }

    await setDoc(voteRef, body);
    await waitForPendingWrites(db);
    const verifySnap = await getDocFromServer(voteRef);
    if (!verifySnap.exists()) {
      return {
        ok: false,
        status: 'error',
        message: 'O servidor do Firestore não confirmou a gravação do voto. Tente novamente.',
      };
    }

    return {
      ok: true,
      status: 'confirmed',
      voto: parseVotoSelecaoDoc(verifySnap.data() as Record<string, unknown>, verifySnap.id),
      path: targetPath,
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    handleFirestoreError(err, OperationType.CREATE, targetPath);

    if (code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission')) {
      try {
        const existing = await checkDirectVoteExistsOnServer(rodadaNum, votoId);
        if (existing) {
          return {
            ok: false,
            status: 'already_voted',
            existingVote: existing,
            message: 'Você já votou nesta rodada ✔',
          };
        }
      } catch {
        // ignore
      }
      return {
        ok: false,
        status: 'permission_denied',
        message:
          `Sem permissão para gravar o voto no Firestore (${targetPath}). Verifique se as regras atualizadas foram publicadas.`,
      };
    }

    if (
      code === 'unavailable' ||
      msg.toLowerCase().includes('offline') ||
      msg.toLowerCase().includes('network')
    ) {
      return {
        ok: false,
        status: 'error',
        message: 'Sem conexão com o servidor no momento. Tente novamente.',
      };
    }

    return {
      ok: false,
      status: 'error',
      message: `Não foi possível registrar seu voto no Firestore (${code || msg}).`,
    };
  }
}

export function subscribeVotosRodadaRealtime(
  rodada: number,
  callbacks: {
    onVotes: (
      votos: VotoCapitaoRodada[],
      meta: { fromCache: boolean; updatedAtMs: number; rodadaId: string }
    ) => void;
    onError: (info: { permissionDenied: boolean; message: string; rodadaId: string }) => void;
  }
): Unsubscribe {
  const rodadaNum = Math.max(1, Math.min(50, Math.trunc(Number(rodada) || 1)));
  const rodadaId = buildRodadaDocId(rodadaNum);
  const votosColRef = collection(db, 'votacoes_rodada', rodadaId, 'votos');

  let primaryVotes: VotoCapitaoRodada[] = [];
  let legacyVotes: VotoCapitaoRodada[] = [];
  let hasPrimarySnapshot = false;

  const emitMerged = (fromCache: boolean) => {
    callbacks.onVotes(mergeVoteLists(primaryVotes, legacyVotes), {
      fromCache,
      updatedAtMs: Date.now(),
      rodadaId,
    });
  };

  const unsubPrimary = onSnapshot(
    votosColRef,
    { includeMetadataChanges: true },
    (snap) => {
      hasPrimarySnapshot = true;
      primaryVotes = snap.docs
        .filter((d) => !d.id.startsWith('diag_'))
        .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
      emitMerged(snap.metadata.fromCache);
    },
    (err: unknown) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      const permissionDenied =
        code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
      handleFirestoreError(err, OperationType.LIST, getVotosRodadaCollectionPath(rodadaNum));
      callbacks.onError({
        permissionDenied,
        rodadaId,
        message: permissionDenied
          ? `Sem permissão para ler votos em ${getVotosRodadaCollectionPath(rodadaNum)}.`
          : `Erro ao carregar votos em tempo real (${code || msg}).`,
      });
    }
  );

  // Leitura complementar da coleção legada (somente votos desta rodada) para não perder votos antigos
  const unsubLegacy = onSnapshot(
    collection(db, 'votos_selecao'),
    (snap) => {
      legacyVotes = snap.docs
        .filter((d) => !d.id.startsWith('diag_'))
        .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id))
        .filter((v) => v.rodada === rodadaNum);
      if (hasPrimarySnapshot || legacyVotes.length > 0) {
        emitMerged(false);
      }
    },
    () => {
      // Legado é opcional; erros no caminho principal já são exibidos explicitamente
    }
  );

  return () => {
    unsubPrimary();
    unsubLegacy();
  };
}

export async function forceFetchVotosRodadaFromServer(rodada: number): Promise<{
  ok: boolean;
  rodadaId: string;
  votos?: VotoCapitaoRodada[];
  fetchedAtMs?: number;
  permissionDenied?: boolean;
  message?: string;
}> {
  const rodadaNum = Math.max(1, Math.min(50, Math.trunc(Number(rodada) || 1)));
  const rodadaId = buildRodadaDocId(rodadaNum);
  const path = getVotosRodadaCollectionPath(rodadaNum);

  try {
    const primarySnap = await getDocsFromServer(collection(db, 'votacoes_rodada', rodadaId, 'votos'));
    const primaryVotes = primarySnap.docs
      .filter((d) => !d.id.startsWith('diag_'))
      .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));

    let legacyVotes: VotoCapitaoRodada[] = [];
    try {
      const legacySnap = await getDocsFromServer(collection(db, 'votos_selecao'));
      legacyVotes = legacySnap.docs
        .filter((d) => !d.id.startsWith('diag_'))
        .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id))
        .filter((v) => v.rodada === rodadaNum);
    } catch {
      // Legado opcional
    }

    return {
      ok: true,
      rodadaId,
      votos: mergeVoteLists(primaryVotes, legacyVotes),
      fetchedAtMs: Date.now(),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
    handleFirestoreError(err, OperationType.LIST, path);
    return {
      ok: false,
      rodadaId,
      permissionDenied,
      message: permissionDenied
        ? `Sem permissão para ler votos em ${path}. Verifique se as regras do Firestore foram publicadas.`
        : `Erro ao atualizar votos do Firestore (${code || msg}).`,
    };
  }
}

export async function forceFetchVotosSelecaoFromServer(
  rodadas: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
): Promise<{
  ok: boolean;
  votos?: VotoCapitaoRodada[];
  fetchedAtMs?: number;
  permissionDenied?: boolean;
  message?: string;
}> {
  try {
    const uniqueRounds = Array.from(
      new Set(rodadas.filter((r) => Number.isInteger(r) && r >= 1 && r <= 50))
    );
    const roundsToFetch = uniqueRounds.length > 0 ? uniqueRounds : [1];
    const allPrimary: VotoCapitaoRodada[] = [];
    for (const r of roundsToFetch) {
      const snap = await getDocsFromServer(
        collection(db, 'votacoes_rodada', buildRodadaDocId(r), 'votos')
      );
      for (const d of snap.docs) {
        if (!d.id.startsWith('diag_')) {
          allPrimary.push(parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
        }
      }
    }

    let legacyVotes: VotoCapitaoRodada[] = [];
    try {
      const legacySnap = await getDocsFromServer(collection(db, 'votos_selecao'));
      legacyVotes = legacySnap.docs
        .filter((d) => !d.id.startsWith('diag_'))
        .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
    } catch {
      // Legado opcional
    }

    return {
      ok: true,
      votos: mergeVoteLists(allPrimary, legacyVotes),
      fetchedAtMs: Date.now(),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
    handleFirestoreError(err, OperationType.LIST, 'votacoes_rodada/*/votos');
    return {
      ok: false,
      permissionDenied,
      message: permissionDenied
        ? 'Sem permissão para ler votacoes_rodada. Verifique se as regras do Firestore foram publicadas.'
        : `Erro ao atualizar votos (${code || msg}).`,
    };
  }
}

export async function migrateLegacyVotesToUnifiedCollection(): Promise<{
  migratedCount: number;
}> {
  if (!navigator.onLine) return { migratedCount: 0 };
  let migratedCount = 0;

  try {
    const legacySnap = await getDocsFromServer(collection(db, 'votos_selecao'));
    for (const docSnap of legacySnap.docs) {
      if (docSnap.id.startsWith('diag_')) continue;
      const v = parseVotoSelecaoDoc(docSnap.data() as Record<string, unknown>, docSnap.id);
      if (!v.melhorJogadorId) continue;
      const rodadaNum = Math.max(1, Math.min(50, Math.trunc(Number(v.rodada) || 1)));
      const rodadaId = buildRodadaDocId(rodadaNum);
      const safeEleitorId = (v.eleitorId || v.capitaoAssociadoId || docSnap.id)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 96);
      const votoId = buildDirectVoteDocId(rodadaNum, safeEleitorId);
      const targetRef = doc(db, 'votacoes_rodada', rodadaId, 'votos', votoId);

      const existsSnap = await getDocFromServer(targetRef);
      if (existsSnap.exists()) continue;

      const isGuest = v.eleitorTipo === 'convidado';
      if (!isGuest && (!v.goleiroId || !Array.isArray(v.linhaIds) || v.linhaIds.length !== 6)) {
        continue;
      }

      const body: Record<string, unknown> = {
        id: votoId,
        rodadaId,
        rodada: rodadaNum,
        eleitorId: safeEleitorId,
        eleitorNome: (v.eleitorNome || 'Eleitor').slice(0, 120),
        eleitorTipo:
          v.eleitorTipo === 'convidado' || v.eleitorTipo === 'presidente'
            ? v.eleitorTipo
            : 'capitao',
        capitaoAssociadoId: (v.capitaoAssociadoId || safeEleitorId)
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 96),
        timeId: v.timeId || '',
        melhorJogadorId: v.melhorJogadorId,
        enviadoEm: v.enviadoEm || new Date().toISOString(),
      };
      if (!isGuest) {
        body.goleiroId = v.goleiroId;
        body.linhaIds = v.linhaIds;
        if (Array.isArray(v.linhaEscalacao)) {
          body.linhaEscalacao = v.linhaEscalacao.slice(0, 6);
        }
        if (v.notas) {
          const cleanNotas = sanitizeNotasCapitaoMap(v.notas, {
            selfId: String(body.capitaoAssociadoId || safeEleitorId),
          });
          if (Object.keys(cleanNotas).length > 0) {
            body.notas = cleanNotas;
          }
        }
      }

      try {
        await setDoc(doc(db, 'votacoes_rodada', rodadaId), {
          rodadaId,
          rodada: rodadaNum,
          atualizadoEm: new Date().toISOString(),
        });
      } catch {
        // ignore
      }
      await setDoc(targetRef, body);
      migratedCount++;
    }
  } catch {
    // ignore migration errors
  }

  return { migratedCount };
}

export interface DiagnosticoOverview {
  projectId: string;
  databaseId: string;
  appOrigin: string;
  direcaoConectada: boolean;
  direcaoEmail: string | null;
  direcaoEmailVerificado: boolean;
  anonymousAuthOk: boolean;
  anonymousAuthError?: string;
  votosCount: number | null;
  countsError?: string;
  clubePublicoSemTokensOk: boolean;
  exposedTokenCount: number;
  exposedExtrasCount: number;
  publicCheckError?: string;
  publicDocUpdatedAt?: string | null;
  publicDocSizeKb?: number | null;
  publicDocSizeWarning?: boolean;
  votacaoPrivadaOk: boolean;
  votacaoPrivadaError?: string;
  votosRealtimeOk: boolean;
  votosRealtimeError?: string;
}

export async function runFirebaseVotacaoDiagnostics(): Promise<DiagnosticoOverview> {
  const user = auth.currentUser;
  const isDirecaoSession = await verificarSessaoDiretoriaNoServidor(user);
  const overview: DiagnosticoOverview = {
    projectId: FIREBASE_CONSOLE_GUIDE.projectId,
    databaseId: FIREBASE_CONSOLE_GUIDE.databaseId,
    appOrigin: typeof window !== 'undefined' ? window.location.origin : '',
    direcaoConectada: isDirecaoSession,
    direcaoEmail: user?.email ?? null,
    direcaoEmailVerificado: Boolean(user?.emailVerified),
    anonymousAuthOk: false,
    votosCount: null,
    clubePublicoSemTokensOk: true,
    exposedTokenCount: 0,
    exposedExtrasCount: 0,
    publicDocUpdatedAt: null,
    publicDocSizeKb: null,
    publicDocSizeWarning: false,
    votacaoPrivadaOk: false,
    votosRealtimeOk: false,
  };

  try {
    const { diagAuth } = getDiagnosticFirebaseInstances();
    if (!diagAuth.currentUser) {
      await signInAnonymously(diagAuth);
    }
    overview.anonymousAuthOk = Boolean(diagAuth.currentUser);
    try {
      await signOut(diagAuth);
    } catch {
      // ignore
    }
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    overview.anonymousAuthOk = false;
    overview.anonymousAuthError =
      code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation'
        ? 'Login anônimo opcional está desativado no Console (votação unificada funciona normalmente mesmo sem ele).'
        : `${code || msg}`;
  }

  try {
    const pubSnap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    if (pubSnap.exists()) {
      const pubData = pubSnap.data() as { payload?: Record<string, unknown>; updatedAt?: string };
      const sizeKb = estimateJsonSizeKb(pubData);
      overview.publicDocUpdatedAt = typeof pubData.updatedAt === 'string' ? pubData.updatedAt : null;
      overview.publicDocSizeKb = sizeKb;
      overview.publicDocSizeWarning = sizeKb > 700;
      const pubPayload = pubData?.payload;
      const exposedTokens = pubPayload?.eleitoresTokens;
      const exposedExtras = pubPayload?.eleitoresExtras;
      overview.exposedTokenCount =
        exposedTokens && typeof exposedTokens === 'object' ? Object.keys(exposedTokens).length : 0;
      overview.exposedExtrasCount = Array.isArray(exposedExtras) ? exposedExtras.length : 0;
      overview.clubePublicoSemTokensOk =
        overview.exposedTokenCount === 0 &&
        overview.exposedExtrasCount === 0 &&
        !('eleitoresTokens' in (pubPayload || {})) &&
        !('eleitoresExtras' in (pubPayload || {}));
    }
  } catch (err: unknown) {
    overview.clubePublicoSemTokensOk = false;
    overview.publicCheckError = err instanceof Error ? err.message : String(err);
  }

  try {
    const rodadaId = buildRodadaDocId(1);
    const voDocs = await getDocsFromServer(collection(db, 'votacoes_rodada', rodadaId, 'votos'));
    overview.votosCount = voDocs.docs.filter((d) => !d.id.startsWith('diag_')).length;
    overview.votosRealtimeOk = true;
  } catch (err: unknown) {
    try {
      const rodadaId = buildRodadaDocId(1);
      const voCountSnap = await getCountFromServer(
        collection(db, 'votacoes_rodada', rodadaId, 'votos')
      );
      overview.votosCount = voCountSnap.data().count;
      overview.votosRealtimeOk = true;
    } catch (innerErr: unknown) {
      const errMsg =
        innerErr instanceof Error
          ? innerErr.message
          : err instanceof Error
          ? err.message
          : String(innerErr);
      overview.countsError = errMsg;
      overview.votosRealtimeOk = false;
      overview.votosRealtimeError = errMsg;
    }
  }

  if (isDirecaoSession) {
    try {
      await getDocFromServer(doc(db, 'votacao_privada', 'main'));
      overview.votacaoPrivadaOk = true;
    } catch (err: unknown) {
      overview.votacaoPrivadaOk = false;
      overview.votacaoPrivadaError = err instanceof Error ? err.message : String(err);
    }
  } else {
    overview.votacaoPrivadaOk = false;
    overview.votacaoPrivadaError = 'Ative o Acesso Diretoria para validar votacao_privada/main.';
  }

  return overview;
}

export interface TabelaSyncDiagnosticResult {
  ok: boolean;
  matches: boolean;
  direcaoConectada: boolean;
  direcaoAutorizada: boolean;
  direcaoEmail: string | null;
  serverExists: boolean;
  serverUpdatedAt: string | null;
  serverRevision: number | null;
  serverSizeKb: number | null;
  serverWarning700Kb: boolean;
  localJogosFinalizados: number;
  serverJogosFinalizados: number | null;
  localJogosCount: number;
  serverJogosCount: number | null;
  localSumulasCount: number;
  serverSumulasCount: number | null;
  localEventosCount: number;
  serverEventosCount: number | null;
  localPrimeiroNome: string;
  localPrimeiroPontos: number;
  serverPrimeiroNome: string | null;
  serverPrimeiroPontos: number | null;
  summaryPtBr: string;
  suggestedAction: string;
  error?: string;
}

export async function runTestarSincronizacaoTabela(
  localState: ClubStoreState,
  isDirecaoAtiva = true
): Promise<TabelaSyncDiagnosticResult> {
  const user = auth.currentUser;
  const direcaoConectada = Boolean(isDirecaoAtiva || (user && !user.isAnonymous && user.emailVerified));
  let direcaoAutorizada = Boolean(isDirecaoAtiva);
  if (!direcaoAutorizada && user && !user.isAnonymous && user.emailVerified) {
    direcaoAutorizada = await verifyIsFirebaseAdmin(
      user.uid,
      user.email,
      user.emailVerified,
      user.isAnonymous
    );
  }

  const localJogosFinalizados = localState.jogos.filter((j) => j.status === 'finalizado').length;
  const localJogosCount = localState.jogos.length;
  const localSumulasCount = localState.sumulas.length;
  const localEventosCount = localState.eventos.length;
  const localClass = calcularClassificacaoComImportada(
    localState.times,
    localState.jogos,
    localState.eventos,
    localState.sumulas,
    localState.classificacaoImportada
  ).linhas;
  const localPrimeiroNome = localClass[0]?.time.nomeTime || '—';
  const localPrimeiroPontos = localClass[0]?.pontos ?? 0;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      matches: false,
      direcaoConectada,
      direcaoAutorizada,
      direcaoEmail: user?.email ?? null,
      serverExists: false,
      serverUpdatedAt: null,
      serverRevision: null,
      serverSizeKb: null,
      serverWarning700Kb: false,
      localJogosFinalizados,
      serverJogosFinalizados: null,
      localJogosCount,
      serverJogosCount: null,
      localSumulasCount,
      serverSumulasCount: null,
      localEventosCount,
      serverEventosCount: null,
      localPrimeiroNome,
      localPrimeiroPontos,
      serverPrimeiroNome: null,
      serverPrimeiroPontos: null,
      summaryPtBr: 'Este aparelho está sem internet. Não foi possível consultar o servidor.',
      suggestedAction: 'Conecte o aparelho à internet e rode o teste novamente.',
    };
  }

  try {
    const snap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    if (!snap.exists()) {
      return {
        ok: true,
        matches: false,
        direcaoConectada,
        direcaoAutorizada,
        direcaoEmail: user?.email ?? null,
        serverExists: false,
        serverUpdatedAt: null,
        serverRevision: null,
        serverSizeKb: 0,
        serverWarning700Kb: false,
        localJogosFinalizados,
        serverJogosFinalizados: null,
        localJogosCount,
        serverJogosCount: null,
        localSumulasCount,
        serverSumulasCount: null,
        localEventosCount,
        serverEventosCount: null,
        localPrimeiroNome,
        localPrimeiroPontos,
        serverPrimeiroNome: null,
        serverPrimeiroPontos: null,
        summaryPtBr:
          'O documento clube_publico/main ainda não existe no Firestore. Outros aparelhos ainda não veem sua tabela.',
        suggestedAction: direcaoAutorizada
          ? 'Clique em "Publicar Agora" para enviar a tabela oficial para o servidor.'
          : 'Ative o Acesso Diretoria e clique em "Publicar Agora".',
      };
    }

    const raw = snap.data() as {
      payload?: Partial<ClubStoreState>;
      updatedAt?: string;
      revision?: number;
    };
    const sizeKb = estimateJsonSizeKb(raw);
    const serverWarning700Kb = sizeKb > 700;
    const serverUpdatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
    const serverRevision = typeof raw.revision === 'number' ? raw.revision : 0;
    const payload = raw.payload || {};
    const serverTimes = Array.isArray(payload.times) ? payload.times : localState.times;
    const serverJogos = Array.isArray(payload.jogos) ? payload.jogos : [];
    const serverEventos = Array.isArray(payload.eventos) ? payload.eventos : [];
    const serverSumulas = Array.isArray(payload.sumulas) ? payload.sumulas : [];
    const serverClassImportada = payload.classificacaoImportada ?? null;

    const serverJogosCount = serverJogos.length;
    const serverSumulasCount = serverSumulas.length;
    const serverEventosCount = serverEventos.length;
    const serverJogosFinalizados = serverJogos.filter((j) => j.status === 'finalizado').length;
    const serverClass = calcularClassificacaoComImportada(
      serverTimes,
      serverJogos,
      serverEventos,
      serverSumulas,
      serverClassImportada
    ).linhas;
    const serverPrimeiroNome = serverClass[0]?.time.nomeTime || '—';
    const serverPrimeiroPontos = serverClass[0]?.pontos ?? 0;

    const matches =
      localJogosFinalizados === serverJogosFinalizados &&
      localJogosCount === serverJogosCount &&
      localSumulasCount === serverSumulasCount &&
      localEventosCount === serverEventosCount &&
      localPrimeiroPontos === serverPrimeiroPontos &&
      localPrimeiroNome === serverPrimeiroNome;

    let summaryPtBr = matches
      ? `Sincronizado! Este aparelho e o servidor batem (${serverJogosCount} jogos / ${serverSumulasCount} súmulas / ${serverEventosCount} eventos, 1º colocado ${serverPrimeiroNome} com ${serverPrimeiroPontos} pts).`
      : `Divergência detectada: local tem ${localJogosCount} jogos (${localJogosFinalizados} fin.), ${localSumulasCount} súmulas e ${localEventosCount} eventos (${localPrimeiroNome}: ${localPrimeiroPontos} pts); servidor tem ${serverJogosCount} jogos (${serverJogosFinalizados} fin.), ${serverSumulasCount} súmulas e ${serverEventosCount} eventos (${serverPrimeiroNome}: ${serverPrimeiroPontos} pts).`;

    if (serverWarning700Kb) {
      summaryPtBr += ` Atenção: documento público com ${sizeKb} KB (próximo do limite de 1 MB).`;
    }

    let suggestedAction = 'Nenhuma ação necessária: outros aparelhos já enxergam esta mesma tabela.';
    if (!direcaoConectada || !direcaoAutorizada) {
      suggestedAction =
        'Entre no Acesso Diretoria para poder publicar futuras alterações para todos os aparelhos.';
    } else if (!matches) {
      suggestedAction =
        'Se este aparelho tem os dados mais recentes, clique em "Publicar Agora". Caso contrário, use "Atualizar agora".';
    }

    return {
      ok: true,
      matches,
      direcaoConectada,
      direcaoAutorizada,
      direcaoEmail: user?.email ?? null,
      serverExists: true,
      serverUpdatedAt,
      serverRevision,
      serverSizeKb: sizeKb,
      serverWarning700Kb,
      localJogosFinalizados,
      serverJogosFinalizados,
      localJogosCount,
      serverJogosCount,
      localSumulasCount,
      serverSumulasCount,
      localEventosCount,
      serverEventosCount,
      localPrimeiroNome,
      localPrimeiroPontos,
      serverPrimeiroNome,
      serverPrimeiroPontos,
      summaryPtBr,
      suggestedAction,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      matches: false,
      direcaoConectada,
      direcaoAutorizada,
      direcaoEmail: user?.email ?? null,
      serverExists: false,
      serverUpdatedAt: null,
      serverRevision: null,
      serverSizeKb: null,
      serverWarning700Kb: false,
      localJogosFinalizados,
      serverJogosFinalizados: null,
      localJogosCount,
      serverJogosCount: null,
      localSumulasCount,
      serverSumulasCount: null,
      localEventosCount,
      serverEventosCount: null,
      localPrimeiroNome,
      localPrimeiroPontos,
      serverPrimeiroNome: null,
      serverPrimeiroPontos: null,
      summaryPtBr: `Falha ao ler clube_publico/main no servidor: ${msg}`,
      suggestedAction: 'Verifique a conexão e as permissões do Firestore.',
      error: msg,
    };
  }
}

export async function runTestarGravacaoDirecao(): Promise<{ ok: boolean; details: string }> {
  const user = auth.currentUser;
  const rodadaId = buildRodadaDocId(1);
  const testVotoId = `diag_dir_${Date.now()}`;
  const votoRef = doc(db, 'votacoes_rodada', rodadaId, 'votos', testVotoId);

  try {
    await setDoc(votoRef, {
      id: testVotoId,
      rodadaId,
      rodada: 1,
      eleitorId: 'diag_direcao',
      eleitorNome: 'Teste Diagnostico Direcao',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_direcao',
      timeId: '',
      melhorJogadorId: 'assoc-of-02',
      voterUid: user?.uid || 'diretoria_pin',
      enviadoEm: new Date().toISOString(),
    });
    await waitForPendingWrites(db);
    const snap = await getDocFromServer(votoRef);
    const exists = snap.exists();
    await deleteDoc(votoRef);
    return {
      ok: exists,
      details: exists
        ? `Sucesso: gravou em votacoes_rodada/${rodadaId}/votos/${testVotoId}, confirmou no servidor e limpou o teste.`
        : 'O documento foi enviado, mas getDocFromServer não confirmou existência.',
    };
  } catch (err: unknown) {
    try {
      await deleteDoc(votoRef);
    } catch {
      // ignore
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, details: `Erro no teste de gravação: ${msg}` };
  }
}

export async function runTestarComoEleitorAnonimo(): Promise<{
  ok: boolean;
  details: string;
}> {

  const rodadaId = buildRodadaDocId(1);
  const testVotoId = `diag_eleitor_${Date.now()}`;
  const adminVotoRef = doc(db, 'votacoes_rodada', rodadaId, 'votos', testVotoId);
  const { diagAuth, diagDb } = getDiagnosticFirebaseInstances();

  try {
    let voterUid: string | undefined;
    try {
      const cred = await signInAnonymously(diagAuth);
      voterUid = cred.user.uid;
    } catch {
      // Testa fluxo mesmo sem login anônimo ativo no Console
    }
    const voterVotoRef = doc(diagDb, 'votacoes_rodada', rodadaId, 'votos', testVotoId);

    const votePayload: Record<string, unknown> = {
      id: testVotoId,
      rodadaId,
      rodada: 1,
      eleitorId: 'diag_eleitor_test',
      eleitorNome: 'Eleitor Simulado',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_eleitor_test',
      timeId: '',
      melhorJogadorId: 'assoc-of-02',
      enviadoEm: new Date().toISOString(),
    };
    if (voterUid) {
      votePayload.voterUid = voterUid;
    }

    await setDoc(voterVotoRef, votePayload);
    await waitForPendingWrites(diagDb);
    const verifySnap = await getDocFromServer(voterVotoRef);
    if (!verifySnap.exists()) {
      throw new Error('Voto simulado não foi confirmado pelo servidor.');
    }

    let updateBlocked = false;
    try {
      await setDoc(voterVotoRef, { ...votePayload, melhorJogadorId: 'assoc-of-03' });
    } catch {
      updateBlocked = true;
    }

    try {
      await signOut(diagAuth);
    } catch {
      // ignore
    }
    await deleteDoc(adminVotoRef);

    return {
      ok: updateBlocked,
      details: updateBlocked
        ? `Sucesso total: o eleitor gravou o voto direto em votacoes_rodada/${rodadaId}/votos e a segunda gravação (alteração) foi bloqueada.`
        : 'Atenção: o eleitor conseguiu gravar o voto, mas a segunda gravação (alteração) NÃO foi bloqueada. Publique o firestore.rules atualizado!',
    };
  } catch (err: unknown) {
    try {
      await signOut(diagAuth);
    } catch {
      // ignore
    }
    try {
      await deleteDoc(adminVotoRef);
    } catch {
      // ignore
    }
    const msg = err instanceof Error ? err.message : String(err);
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'permission-denied' || msg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        details:
          'As regras do Firestore negaram a gravação pelo eleitor. Publique o firestore.rules atualizado e tente novamente.',
      };
    }
    return { ok: false, details: `Falha na simulação de eleitor (${code || msg}).` };
  }
}

export interface RealtimeSubscriptionsCallbacks {
  onPublicPayload: (
    payload: Partial<ClubStoreState>,
    updatedAt: string,
    meta?: { fromCache: boolean; revision?: number }
  ) => void;
  onPrivateFinance: (data: {
    pagamentos?: Pagamento[];
    contatos?: Record<string, { telefone: string; email: string }>;
  }) => void;
  onVotacaoPrivada?: (data: VotacaoPrivadaData) => void;
  onPresencas: (presencas: PresencaRegistro[]) => void;
  onVotos: (votos: VotoCraque[]) => void;
  onVotosSelecao?: (
    votos: VotoCapitaoRodada[],
    meta: { fromCache: boolean; updatedAtMs: number }
  ) => void;
  onVotosSelecaoError?: (info: { permissionDenied: boolean; message: string }) => void;
  onParticipacoes: (participacoes: ParticipacaoMensal[]) => void;
  onFinanceiroConfig?: (cfg: FinanceiroConfig) => void;
  onFinanceiroMovimentos?: (movs: FinanceiroMovimento[]) => void;
  onMemorial?: (memorial: MemorialData) => void;
  onMemorialHomenagens?: (homenagens: MemorialHomenagem[]) => void;
  onEleicaoCapitaesVotos?: (votos: VotoEleicaoCapitao[]) => void;
  onInscricoes2027?: (inscs: InscricaoCampeonatoRegistro[]) => void;
  onCredenciaisAcesso?: (credenciais: Record<string, CredencialAcessoRegistro>) => void;
  onEscudosCollection?: (escudos: Record<string, string>) => void;
  onPublicSettled?: () => void;
  onError?: (err: unknown) => void;
}

export function subscribeRealtimeClubData(
  isDirecaoAuth: boolean,
  callbacks: RealtimeSubscriptionsCallbacks
): () => void {
  const unsubs: Unsubscribe[] = [];
  let active = true;

  // Busca imediata direto no servidor do Firestore para sobrescrever cache local antigo ao abrir qualquer perfil
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void getDocFromServer(doc(db, 'clube_publico', 'main'))
      .then((snap) => {
        if (!active) return;
        if (!snap.exists()) {
          callbacks.onPublicSettled?.();
          return;
        }
        const raw = snap.data() as {
          payload?: Partial<ClubStoreState>;
          updatedAt?: string;
          revision?: number;
        };
        if (raw?.payload) {
          const rev = typeof raw.revision === 'number' ? raw.revision : 0;
          setRemotePublicBaselineForSync(raw.payload as Record<string, unknown>, rev, true);
          callbacks.onPublicPayload(raw.payload, raw.updatedAt || new Date().toISOString(), {
            fromCache: false,
            revision: typeof raw.revision === 'number' ? raw.revision : undefined,
          });
        } else {
          callbacks.onPublicSettled?.();
        }
      })
      .catch(() => {
        // onSnapshot abaixo assume caso o primeiro getDocFromServer oscile
      });
  }

  unsubs.push(
    onSnapshot(
      doc(db, 'clube_publico', 'main'),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.exists()) {
          const raw = snapshot.data() as {
            payload?: Partial<ClubStoreState>;
            updatedAt?: string;
            revision?: number;
          };
          if (raw?.payload) {
            const rev = typeof raw.revision === 'number' ? raw.revision : 0;
            if (!snapshot.metadata.fromCache || !lastKnownRemotePublicPayload) {
              setRemotePublicBaselineForSync(raw.payload as Record<string, unknown>, rev, true);
            }
            callbacks.onPublicPayload(raw.payload, raw.updatedAt || new Date().toISOString(), {
              fromCache: snapshot.metadata.fromCache,
              revision: typeof raw.revision === 'number' ? raw.revision : undefined,
            });
          } else if (!snapshot.metadata.fromCache) {
            callbacks.onPublicSettled?.();
          }
        } else if (!snapshot.metadata.fromCache) {
          callbacks.onPublicSettled?.();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, PUBLIC_DOC_PATH);
        callbacks.onError?.(err);
      }
    )
  );

  // Escuta contínua de votos unificados (votacoes_rodada/{rodadaId}/votos) para todas as rodadas ativas
  const roundVoteUnsubs = new Map<number, Unsubscribe>();
  const roundVotesMap = new Map<number, VotoCapitaoRodada[]>();
  let legacyVotesList: VotoCapitaoRodada[] = [];

  const emitAllVotes = (fromCache: boolean) => {
    if (!callbacks.onVotosSelecao) return;
    const allPrimary = Array.from(roundVotesMap.values()).flat();
    callbacks.onVotosSelecao(mergeVoteLists(allPrimary, legacyVotesList), {
      fromCache,
      updatedAtMs: Date.now(),
    });
  };

  const ensureRoundListener = (rodada: number) => {
    const rNum = Math.max(1, Math.min(50, Math.trunc(Number(rodada) || 1)));
    if (roundVoteUnsubs.has(rNum)) return;
    const rodadaId = buildRodadaDocId(rNum);
    const unsubRound = onSnapshot(
      collection(db, 'votacoes_rodada', rodadaId, 'votos'),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .filter((d) => !d.id.startsWith('diag_'))
          .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
        roundVotesMap.set(rNum, list);
        emitAllVotes(snap.metadata.fromCache);
      },
      (err: unknown) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const msg = err instanceof Error ? err.message : String(err);
        const permissionDenied =
          code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
        handleFirestoreError(err, OperationType.LIST, getVotosRodadaCollectionPath(rNum));
        callbacks.onVotosSelecaoError?.({
          permissionDenied,
          message: permissionDenied
            ? `Sem permissão para ler ${getVotosRodadaCollectionPath(rNum)}.`
            : `Falha ao escutar votos (${code || msg}).`,
        });
      }
    );
    roundVoteUnsubs.set(rNum, unsubRound);
  };

  // Garante escuta imediata das rodadas padrão 1..10, rodada 50 (Seleção do Campeonato) e quaisquer rodadas criadas
  for (let r = 1; r <= 10; r++) {
    ensureRoundListener(r);
  }
  ensureRoundListener(50);
  unsubs.push(
    onSnapshot(
      collection(db, 'votacoes_rodada'),
      (snap) => {
        for (const d of snap.docs) {
          const data = d.data() as { rodada?: unknown };
          const rNum = Number(data?.rodada || d.id.replace('rodada_', ''));
          if (Number.isInteger(rNum) && rNum >= 1 && rNum <= 50) {
            ensureRoundListener(rNum);
          }
        }
      },
      () => {
        // Opcional
      }
    )
  );
  unsubs.push(() => {
    for (const fn of roundVoteUnsubs.values()) fn();
    roundVoteUnsubs.clear();
  });

  // Fallback legado em tempo real (votos_selecao) para compatibilidade
  unsubs.push(
    onSnapshot(
      collection(db, 'votos_selecao'),
      { includeMetadataChanges: true },
      (snap) => {
        legacyVotesList = snap.docs
          .filter((d) => !d.id.startsWith('diag_'))
          .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
        emitAllVotes(snap.metadata.fromCache);
      },
      () => {
        // Legado opcional
      }
    )
  );

  if (isDirecaoAuth && auth.currentUser) {
    unsubs.push(
      onSnapshot(
        doc(db, 'clube_privado', 'finance'),
        (snapshot) => {
          if (snapshot.exists()) {
            const raw = snapshot.data() as {
              pagamentos?: Pagamento[];
              contatos?: Record<string, { telefone: string; email: string }>;
            };
            callbacks.onPrivateFinance(raw);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, PRIVATE_DOC_PATH);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'votacao_privada', 'main'),
        (snapshot) => {
          if (!callbacks.onVotacaoPrivada || !snapshot.exists()) return;
          const raw = snapshot.data() as Record<string, unknown>;
          callbacks.onVotacaoPrivada({
            eleitoresTokens: {},
            eleitoresExtras: normalizeEleitoresExtrasList(raw.eleitoresExtras),
            anulacoesVoto: normalizeAnulacoesList(raw.anulacoesVoto),
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
          });
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, VOTACAO_PRIVADA_DOC_PATH);
        }
      )
    );

    // Dados financeiros privados (/financeiro_config, /financeiro_movimentos, /participacoes_mensais) — apenas Direção
    unsubs.push(
      onSnapshot(
        doc(db, 'financeiro_config', 'main'),
        (snap) => {
          if (snap.exists() && callbacks.onFinanceiroConfig) {
            callbacks.onFinanceiroConfig(snap.data() as FinanceiroConfig);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'financeiro_config/main')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'financeiro_movimentos'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as FinanceiroMovimento);
          if (callbacks.onFinanceiroMovimentos) {
            callbacks.onFinanceiroMovimentos(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'financeiro_movimentos')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'participacoes_mensais'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as ParticipacaoMensal);
          if (list.length > 0) {
            callbacks.onParticipacoes(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'participacoes_mensais')
      )
    );
  }

  unsubs.push(
    onSnapshot(
      doc(db, 'memorial', 'bolt'),
      (snap) => {
        if (snap.exists() && callbacks.onMemorial) {
          callbacks.onMemorial(snap.data() as MemorialData);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'memorial/bolt')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'memorial_homenagens'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MemorialHomenagem);
        if (list.length > 0 && callbacks.onMemorialHomenagens) {
          callbacks.onMemorialHomenagens(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memorial_homenagens')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'presencas'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PresencaRegistro);
        if (list.length > 0) {
          callbacks.onPresencas(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'presencas')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'votos_craque'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VotoCraque);
        callbacks.onVotos(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'votos_craque')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'eleicao_capitaes_votos'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VotoEleicaoCapitao);
        callbacks.onEleicaoCapitaesVotos?.(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'eleicao_capitaes_votos')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'inscricoes_campeonato_2027'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as InscricaoCampeonatoRegistro);
        callbacks.onInscricoes2027?.(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inscricoes_campeonato_2027')
    )
  );

  // Sincronização em tempo real das credenciais de acesso (para login e reset de senha sem PII)
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void getDocsFromServer(collection(db, 'credenciais_acesso'))
      .then((snap) => {
        if (!active) return;
        const map: Record<string, CredencialAcessoRegistro> = {};
        for (const d of snap.docs) {
          const parsed = parseCredencialAcessoDoc(d.data() as Record<string, unknown>, d.id);
          if (parsed) map[parsed.associadoId] = parsed;
        }
        callbacks.onCredenciaisAcesso?.(map);
      })
      .catch(() => {
        // onSnapshot abaixo assume
      });
  }

  unsubs.push(
    onSnapshot(
      collection(db, 'credenciais_acesso'),
      (snap) => {
        const map: Record<string, CredencialAcessoRegistro> = {};
        for (const d of snap.docs) {
          const parsed = parseCredencialAcessoDoc(d.data() as Record<string, unknown>, d.id);
          if (parsed) map[parsed.associadoId] = parsed;
        }
        callbacks.onCredenciaisAcesso?.(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'credenciais_acesso')
    )
  );

  // Escudos individuais em /escudos/{timeId}
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void getDocsFromServer(collection(db, 'escudos'))
      .then((snap) => {
        if (!active) return;
        const map: Record<string, string> = {};
        for (const d of snap.docs) {
          const raw = d.data() as { dataUrl?: unknown };
          const clean = sanitizeStoredEscudoUrl(
            typeof raw?.dataUrl === 'string' ? raw.dataUrl : undefined
          );
          if (clean) map[d.id] = clean;
        }
        callbacks.onEscudosCollection?.(map);
      })
      .catch(() => {
        // onSnapshot abaixo assume
      });
  }

  unsubs.push(
    onSnapshot(
      collection(db, 'escudos'),
      (snap) => {
        const map: Record<string, string> = {};
        for (const d of snap.docs) {
          const raw = d.data() as { dataUrl?: unknown };
          const clean = sanitizeStoredEscudoUrl(
            typeof raw?.dataUrl === 'string' ? raw.dataUrl : undefined
          );
          if (clean) map[d.id] = clean;
        }
        callbacks.onEscudosCollection?.(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'escudos')
    )
  );

  return () => {
    active = false;
    unsubs.forEach((fn) => fn());
  };
}

export async function submitVotoEleicaoCapitaoToFirestore(
  voto: VotoEleicaoCapitao
): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Sem conexão para registrar o voto no servidor.' };
  }
  const safeId = voto.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `eleicao_capitaes_votos/${safeId}`;
  try {
    const nowIso = new Date().toISOString();
    const cleanVoto: VotoEleicaoCapitao = {
      id: safeId,
      edicaoKey: voto.edicaoKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      eleitorAssociadoId: voto.eleitorAssociadoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      eleitorNome: voto.eleitorNome.trim().slice(0, 120),
      candidatoIds: Array.from(
        new Set(voto.candidatoIds.map((c) => c.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)))
      ).slice(0, 10),
      criadoEm: voto.criadoEm || nowIso,
      atualizadoEm: voto.atualizadoEm || voto.criadoEm || nowIso,
    };
    const docRef = doc(db, 'eleicao_capitaes_votos', safeId);
    const snap = await getDocFromServer(docRef).catch(() => null);
    if (snap && snap.exists()) {
      return { ok: false, error: 'Este associado já votou nesta eleição de capitães.' };
    }
    await setDoc(docRef, cleanVoto);
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao gravar voto de capitães.',
    };
  }
}

export async function deleteVotoEleicaoCapitaoFromFirestore(
  votoId: string
): Promise<{ ok: boolean; error?: string }> {
  const safeId = votoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  try {
    await deleteDoc(doc(db, 'eleicao_capitaes_votos', safeId));
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `eleicao_capitaes_votos/${safeId}`);
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao excluir voto.' };
  }
}

export async function upsertInscricao2027ToFirestore(
  reg: InscricaoCampeonatoRegistro
): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Sem conexão para salvar inscrição no servidor.' };
  }
  const safeId = reg.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `inscricoes_campeonato_2027/${safeId}`;
  try {
    const body = stripUndefinedDeep({
      id: safeId,
      edicaoKey: reg.edicaoKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      associadoId: reg.associadoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      associadoNome: reg.associadoNome.trim().slice(0, 120),
      posicaoPrincipal: reg.posicaoPrincipal,
      previsaoMes: reg.previsaoMes,
      status: reg.status,
      ...(reg.observacao ? { observacao: reg.observacao.trim().slice(0, 200) } : {}),
      criadoEm: reg.criadoEm || new Date().toISOString(),
      atualizadoEm: reg.atualizadoEm || new Date().toISOString(),
    });
    await setDoc(doc(db, 'inscricoes_campeonato_2027', safeId), body);
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao salvar inscrição 2027.',
    };
  }
}

export async function deleteInscricao2027FromFirestore(
  inscId: string
): Promise<{ ok: boolean; error?: string }> {
  const safeId = inscId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  try {
    await deleteDoc(doc(db, 'inscricoes_campeonato_2027', safeId));
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `inscricoes_campeonato_2027/${safeId}`);
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao remover inscrição.' };
  }
}

export function mergeAssociadosContacts(
  associados: Associado[],
  contatos?: Record<string, { telefone: string; email: string; senhaHash?: string }>
): Associado[] {
  if (!contatos) return associados;
  return associados.map((a) => {
    const contato = contatos[a.id];
    if (!contato) return a;
    return {
      ...a,
      telefone: contato.telefone || a.telefone,
      email: contato.email || a.email,
      senhaHash: contato.senhaHash || a.senhaHash,
    };
  });
}

export async function pushBabaRapidoSyncToFirestore(
  state: ClubStoreState,
  syncPrivate = false
): Promise<{ ok: boolean; queued: boolean; error?: string }> {
  const user = auth.currentUser;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineMutation({
      kind: 'public_state',
      docId: 'main',
      data: {
        schemaVersion: 2,
        updatedAt: new Date().toISOString(),
        updatedByUid: user?.uid || 'diretoria_pin',
        payload: buildPublicPayload(state),
      },
    });
    if (syncPrivate) {
      const finance = buildPrivateFinancePayload(state);
      enqueueOfflineMutation({
        kind: 'private_finance',
        docId: 'finance',
        data: {
          updatedAt: new Date().toISOString(),
          pagamentos: finance.pagamentos,
          contatos: finance.contatos,
        },
      });
    }
    return {
      ok: false,
      queued: true,
      error: 'Sem conexão agora. Os dados do Baba foram salvos localmente e serão enviados ao Firestore assim que conectar.',
    };
  }

  try {
    const pubOk = await pushPublicStateToFirestore(state);
    if (!pubOk) {
      return {
        ok: false,
        queued: true,
        error: 'Não foi possível confirmar o envio imediato ao Firestore. Alterações na fila de envio.',
      };
    }
    if (syncPrivate) {
      await pushPrivateFinanceToFirestore(state);
    }
    await waitForPendingWrites(db);
    return { ok: true, queued: false };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      queued: true,
      error: `Salvo localmente; erro ao confirmar Firestore: ${msg}`,
    };
  }
}

export function parseCredencialAcessoDoc(
  raw: Record<string, unknown>,
  fallbackId: string
): CredencialAcessoRegistro | null {
  const associadoId =
    typeof raw.associadoId === 'string' && raw.associadoId.trim()
      ? raw.associadoId.trim()
      : fallbackId;
  const senhaHash = typeof raw.senhaHash === 'string' ? raw.senhaHash.trim() : '';
  if (!associadoId || !senhaHash) return null;
  return {
    associadoId,
    senhaHash,
    usaPadrao: typeof raw.usaPadrao === 'boolean' ? raw.usaPadrao : senhaHash === DEFAULT_PASSWORD_HASH,
    atualizadoEm:
      typeof raw.atualizadoEm === 'string' && raw.atualizadoEm.trim()
        ? raw.atualizadoEm
        : new Date().toISOString(),
    ...(typeof raw.atualizadoPorId === 'string' ? { atualizadoPorId: raw.atualizadoPorId } : {}),
    ...(typeof raw.atualizadoPorNome === 'string' ? { atualizadoPorNome: raw.atualizadoPorNome } : {}),
  };
}

export async function pushCredencialAcessoToFirestore(params: {
  associadoId: string;
  senhaHash: string;
  usaPadrao?: boolean;
  atualizadoPorId?: string;
  atualizadoPorNome?: string;
  verificadoPorHash?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const safeId = params.associadoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const safeHash = params.senhaHash.trim();
  if (!safeId || safeHash.length < 8) {
    return { ok: false, error: 'Credencial inválida para gravação.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Sem conexão com a internet. Conecte-se para sincronizar a nova senha no Firestore.',
    };
  }
  if (!auth.currentUser) {
    const authRes = await ensureAnonymousFirebaseAuth();
    if (!authRes.ok) {
      return {
        ok: false,
        error:
          authRes.message ||
          'Não foi possível autenticar a sessão no Firebase para salvar a senha.',
      };
    }
  }
  const path = `credenciais_acesso/${safeId}`;
  try {
    const usaPadrao =
      typeof params.usaPadrao === 'boolean'
        ? params.usaPadrao
        : safeHash === DEFAULT_PASSWORD_HASH;
    const body = stripUndefinedDeep({
      associadoId: safeId,
      senhaHash: safeHash,
      usaPadrao,
      atualizadoEm: new Date().toISOString(),
      ...(params.atualizadoPorId
        ? { atualizadoPorId: params.atualizadoPorId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) }
        : {}),
      ...(params.atualizadoPorNome
        ? { atualizadoPorNome: params.atualizadoPorNome.trim().slice(0, 120) }
        : {}),
      ...(params.verificadoPorHash ? { verificadoPorHash: params.verificadoPorHash.trim() } : {}),
    });
    await setDoc(doc(db, 'credenciais_acesso', safeId), body);
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err: unknown) {
    handleFirestoreError(err, OperationType.WRITE, path);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error:
        msg.includes('permission') || msg.includes('PERMISSION_DENIED')
          ? 'Sem permissão no Firestore para atualizar esta senha. Verifique seu acesso ou a senha atual.'
          : `Falha ao salvar senha no Firestore: ${msg}`,
    };
  }
}

export async function resetCredencialAcessoToDefaultInFirestore(params: {
  associadoId: string;
  atualizadoPorId?: string;
  atualizadoPorNome?: string;
  verificadoPorHash?: string;
}): Promise<{ ok: boolean; senhaHash: string; error?: string }> {
  const defaultHash = await hashSenhaCelular(SENHA_PADRAO_UNICA);
  const res = await pushCredencialAcessoToFirestore({
    associadoId: params.associadoId,
    senhaHash: defaultHash,
    usaPadrao: true,
    atualizadoPorId: params.atualizadoPorId,
    atualizadoPorNome: params.atualizadoPorNome,
    verificadoPorHash: params.verificadoPorHash,
  });
  return { ...res, senhaHash: defaultHash };
}

export function buildNotaBabaDocId(ano: number, votanteId: string): string {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  const safeVotante = votanteId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  return `${safeAno}_${safeVotante}`;
}

function parseNotaBabaDoc(raw: Record<string, unknown>, docId: string): NotaBabaDoc | null {
  const ano = Math.trunc(Number(raw.ano) || 0);
  const votanteId = typeof raw.votanteId === 'string' ? raw.votanteId.trim() : '';
  if (ano < 2020 || ano > 2100 || !votanteId) return null;
  const notas = sanitizeNotasBabaMap(raw.notas, { selfId: votanteId, maxKeys: 120 });
  const atualizadoEm =
    typeof raw.atualizadoEm === 'string' && raw.atualizadoEm
      ? raw.atualizadoEm
      : new Date().toISOString();
  return {
    id: docId,
    ano,
    votanteId,
    notas,
    atualizadoEm,
  };
}

export function subscribeNotasBabaPorAnoRealtime(
  ano: number,
  callbacks: {
    onDocs: (docs: NotaBabaDoc[], meta: { fromCache: boolean }) => void;
    onError: (info: { permissionDenied: boolean; message: string }) => void;
  }
): Unsubscribe {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  const q = query(collection(db, 'notas_baba'), where('ano', '==', safeAno), limit(20));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) => parseNotaBabaDoc(d.data() as Record<string, unknown>, d.id))
        .filter((d): d is NotaBabaDoc => Boolean(d));
      callbacks.onDocs(list, { fromCache: snap.metadata.fromCache });
    },
    (err: unknown) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      const permissionDenied =
        code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
      handleFirestoreError(err, OperationType.LIST, 'notas_baba');
      callbacks.onError({
        permissionDenied,
        message: permissionDenied
          ? 'Sem permissão para ler notas_baba. Entre como Direção autenticada e verifique as regras.'
          : `Erro ao carregar notas do Baba (${code || msg}).`,
      });
    }
  );
}

export async function fetchNotasBabaPorAno(ano: number): Promise<{
  ok: boolean;
  docs?: NotaBabaDoc[];
  permissionDenied?: boolean;
  message?: string;
}> {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  try {
    const q = query(collection(db, 'notas_baba'), where('ano', '==', safeAno), limit(20));
    const snap = await getDocsFromServer(q);
    const docs = snap.docs
      .map((d) => parseNotaBabaDoc(d.data() as Record<string, unknown>, d.id))
      .filter((d): d is NotaBabaDoc => Boolean(d));
    return { ok: true, docs };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
    handleFirestoreError(err, OperationType.LIST, 'notas_baba');
    return {
      ok: false,
      permissionDenied,
      message: permissionDenied
        ? 'Sem permissão para ler notas_baba.'
        : `Falha ao buscar notas no servidor (${code || msg}).`,
    };
  }
}

export async function saveNotaBabaDoc(params: {
  ano: number;
  votanteId: string;
  notas: Record<string, number>;
}): Promise<{ ok: boolean; doc?: NotaBabaDoc; error?: string }> {
  const safeAno = Math.trunc(Number(params.ano) || 0);
  const safeVotanteId = params.votanteId.trim();
  if (safeAno < 2020 || safeAno > 2100) {
    return { ok: false, error: 'Ano inválido para avaliação (use 2020 a 2100).' };
  }
  if (!isDiretoriaId(safeVotanteId)) {
    return { ok: false, error: 'Apenas integrantes da Diretoria podem salvar notas do Baba.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Sem conexão com a internet. Conecte-se para salvar suas notas.' };
  }

  const docId = buildNotaBabaDocId(safeAno, safeVotanteId);
  const cleanNotas = sanitizeNotasBabaMap(params.notas, {
    selfId: safeVotanteId,
    maxKeys: 120,
  });
  const atualizadoEm = new Date().toISOString();
  const payload = {
    ano: safeAno,
    votanteId: safeVotanteId,
    notas: cleanNotas,
    atualizadoEm,
  };

  try {
    await setDoc(doc(db, 'notas_baba', docId), payload);
    await waitForPendingWrites(db);
    return {
      ok: true,
      doc: {
        id: docId,
        ...payload,
      },
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    handleFirestoreError(err, OperationType.WRITE, `notas_baba/${docId}`);
    return {
      ok: false,
      error:
        code === 'permission-denied' || msg.includes('PERMISSION_DENIED')
          ? 'Sem permissão no Firestore para salvar notas_baba. Verifique seu acesso de Direção e as regras.'
          : `Erro ao salvar notas no Firestore (${code || msg}).`,
    };
  }
}

export function buildNotaResumoDocId(ano: number): string {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  return String(safeAno);
}

function parseNotaResumoDoc(raw: Record<string, unknown>, docId: string): NotaResumoDoc | null {
  const ano = Math.trunc(Number(raw.ano) || 0);
  if (ano < 2020 || ano > 2100) return null;
  const medias = sanitizeNotasResumoMediasMap(raw.medias, 300);
  const atualizadoEm =
    typeof raw.atualizadoEm === 'string' && raw.atualizadoEm
      ? raw.atualizadoEm
      : new Date().toISOString();
  return {
    id: docId,
    ano,
    medias,
    atualizadoEm,
  };
}

export function subscribeNotaResumoPorAnoRealtime(
  ano: number,
  callbacks: {
    onDoc: (doc: NotaResumoDoc | null, meta: { fromCache: boolean }) => void;
    onError?: (info: { permissionDenied: boolean; message: string }) => void;
  }
): Unsubscribe {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  const docId = buildNotaResumoDocId(safeAno);

  return onSnapshot(
    doc(db, 'notas_resumo', docId),
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.exists()) {
        callbacks.onDoc(null, { fromCache: snap.metadata.fromCache });
        return;
      }
      const parsed = parseNotaResumoDoc(snap.data() as Record<string, unknown>, snap.id);
      callbacks.onDoc(parsed, { fromCache: snap.metadata.fromCache });
    },
    (err: unknown) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      const permissionDenied =
        code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
      handleFirestoreError(err, OperationType.GET, `notas_resumo/${docId}`);
      callbacks.onError?.({
        permissionDenied,
        message: permissionDenied
          ? 'Sem permissão para ler notas_resumo.'
          : `Erro ao carregar resumo de notas (${code || msg}).`,
      });
    }
  );
}

export async function fetchNotaResumoPorAno(ano: number): Promise<{
  ok: boolean;
  doc?: NotaResumoDoc | null;
  permissionDenied?: boolean;
  message?: string;
}> {
  const safeAno = Math.max(2020, Math.min(2100, Math.trunc(Number(ano) || new Date().getFullYear())));
  const docId = buildNotaResumoDocId(safeAno);
  try {
    const snap = await getDocFromServer(doc(db, 'notas_resumo', docId));
    if (!snap.exists()) {
      return { ok: true, doc: null };
    }
    return {
      ok: true,
      doc: parseNotaResumoDoc(snap.data() as Record<string, unknown>, snap.id),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
    handleFirestoreError(err, OperationType.GET, `notas_resumo/${docId}`);
    return {
      ok: false,
      permissionDenied,
      message: permissionDenied
        ? 'Sem permissão para ler notas_resumo.'
        : `Falha ao buscar resumo de notas (${code || msg}).`,
    };
  }
}

export async function saveOrSyncNotaResumoParaAno(params: {
  ano: number;
  associados: Associado[];
  notasBabaDocs?: NotaBabaDoc[];
  votosCapitaes?: VotoCapitaoRodada[];
  campeonatoAno?: number;
  existingMedias?: Record<string, NotaResumoJogador>;
}): Promise<{ ok: boolean; doc?: NotaResumoDoc; error?: string }> {
  const safeAno = Math.trunc(Number(params.ano) || 0);
  if (safeAno < 2020 || safeAno > 2100) {
    return { ok: false, error: 'Ano inválido para resumo de notas (2020 a 2100).' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Sem conexão com a internet para publicar resumo de notas.' };
  }

  const docId = buildNotaResumoDocId(safeAno);
  let baseExistingMedias = params.existingMedias;

  if (!baseExistingMedias) {
    try {
      const snap = await getDocFromServer(doc(db, 'notas_resumo', docId));
      if (snap.exists()) {
        const parsed = parseNotaResumoDoc(snap.data() as Record<string, unknown>, snap.id);
        baseExistingMedias = parsed?.medias || {};
      } else {
        baseExistingMedias = {};
      }
    } catch {
      baseExistingMedias = {};
    }
  }

  const medias = buildNotasResumoMediasMap({
    ano: safeAno,
    associados: params.associados,
    notasBabaDocs: params.notasBabaDocs,
    votosCapitaes: params.votosCapitaes,
    campeonatoAno: params.campeonatoAno,
    existingMedias: baseExistingMedias,
  });

  const atualizadoEm = new Date().toISOString();
  const payload = {
    ano: safeAno,
    atualizadoEm,
    medias,
  };

  try {
    await setDoc(doc(db, 'notas_resumo', docId), payload);
    await waitForPendingWrites(db);
    return {
      ok: true,
      doc: {
        id: docId,
        ...payload,
      },
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    handleFirestoreError(err, OperationType.WRITE, `notas_resumo/${docId}`);
    return {
      ok: false,
      error:
        code === 'permission-denied' || msg.includes('PERMISSION_DENIED')
          ? 'Sem permissão no Firestore para atualizar notas_resumo.'
          : `Erro ao publicar notas_resumo (${code || msg}).`,
    };
  }
}

export interface EscudoBatchSaveResult {
  ok: boolean;
  timeRefs: Record<string, string | undefined>;
  histRefs: Record<string, string>;
  writtenCollectionEntries: Record<string, string>;
  deletedDocIds: string[];
  writtenCount: number;
  deletedCount: number;
  permissionDenied?: boolean;
  error?: string;
}

export async function saveEscudosBatchToFirestore(params: {
  timesEscudos: Record<string, string | undefined>;
  escudosEquipes: Record<string, string>;
  existingCollection?: Record<string, string>;
  currentTimes?: TimeCampeonato[];
  currentEscudosEquipes?: Record<string, string>;
}): Promise<EscudoBatchSaveResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      timeRefs: {},
      histRefs: {},
      writtenCollectionEntries: {},
      deletedDocIds: [],
      writtenCount: 0,
      deletedCount: 0,
      error: 'Sem conexão com a internet para salvar escudos no Firestore.',
    };
  }

  const encoder = new TextEncoder();
  const updatedAt = new Date().toISOString();
  const updatedByUid = auth.currentUser?.uid || 'diretoria_pin';
  const timeRefs: Record<string, string | undefined> = {};
  const histRefs: Record<string, string> = {};
  const writes: Array<{ docId: string; dataUrl: string }> = [];
  const deletes = new Set<string>();
  const protectedTeamDocIds = new Set<string>();

  for (const [timeId, rawVal] of Object.entries(params.timesEscudos || {})) {
    const docId = toEscudoDocId(timeId);
    if (!docId) continue;
    protectedTeamDocIds.add(docId);

    const clean = sanitizeStoredEscudoUrl(rawVal);
    if (clean) {
      if (encoder.encode(clean).length > MAX_ESCUDO_DOC_BYTES) {
        return {
          ok: false,
          timeRefs: {},
          histRefs: {},
          writtenCollectionEntries: {},
          deletedDocIds: [],
          writtenCount: 0,
          deletedCount: 0,
          error: 'Um dos escudos excede o limite de 30 KB no Firestore. Use uma imagem mais simples.',
        };
      }
      const existingVal = sanitizeStoredEscudoUrl(params.existingCollection?.[docId]);
      if (existingVal !== clean) {
        writes.push({ docId, dataUrl: clean });
      }
      timeRefs[timeId] = `escudos/${docId}`;
    } else {
      const prevTeam = params.currentTimes?.find((t) => t.id === timeId);
      if (params.existingCollection?.[docId] || prevTeam?.escudoRef) {
        deletes.add(docId);
      }
      timeRefs[timeId] = undefined;
    }
  }

  for (const [key, rawVal] of Object.entries(params.escudosEquipes || {})) {
    const docId = toEscudoDocId(key);
    if (!docId) continue;
    if (isEscudoRefString(rawVal)) {
      histRefs[key] = rawVal.trim();
      continue;
    }
    const clean = sanitizeStoredEscudoUrl(rawVal);
    if (!clean) continue;
    if (encoder.encode(clean).length > MAX_ESCUDO_DOC_BYTES) {
      return {
        ok: false,
        timeRefs: {},
        histRefs: {},
        writtenCollectionEntries: {},
        deletedDocIds: [],
        writtenCount: 0,
        deletedCount: 0,
        error: `O escudo de "${key}" excede o limite de 30 KB no Firestore. Use uma imagem mais simples.`,
      };
    }
    const existingVal = sanitizeStoredEscudoUrl(params.existingCollection?.[docId]);
    if (existingVal !== clean && !writes.some((w) => w.docId === docId)) {
      writes.push({ docId, dataUrl: clean });
    }
    histRefs[key] = `escudos/${docId}`;
  }

  for (const oldKey of Object.keys(params.currentEscudosEquipes || {})) {
    if (Object.prototype.hasOwnProperty.call(params.escudosEquipes || {}, oldKey)) continue;
    const oldDocId = toEscudoDocId(oldKey);
    if (oldDocId && !protectedTeamDocIds.has(oldDocId) && params.existingCollection?.[oldDocId]) {
      deletes.add(oldDocId);
    }
  }

  const writtenCollectionEntries: Record<string, string> = {};
  const deletedDocIds: string[] = [];

  try {
    for (const item of writes) {
      await setDoc(doc(db, 'escudos', item.docId), {
        timeId: item.docId,
        dataUrl: item.dataUrl,
        updatedAt,
        updatedByUid,
      });
      writtenCollectionEntries[item.docId] = item.dataUrl;
    }
    for (const docId of deletes) {
      await deleteDoc(doc(db, 'escudos', docId));
      deletedDocIds.push(docId);
    }
    return {
      ok: true,
      timeRefs,
      histRefs,
      writtenCollectionEntries,
      deletedDocIds,
      writtenCount: writes.length,
      deletedCount: deletes.size,
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const rawMsg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' ||
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.toLowerCase().includes('permission');
    handleFirestoreError(err, OperationType.WRITE, 'escudos');
    return {
      ok: false,
      timeRefs: {},
      histRefs: {},
      writtenCollectionEntries,
      deletedDocIds,
      writtenCount: Object.keys(writtenCollectionEntries).length,
      deletedCount: deletedDocIds.length,
      permissionDenied,
      error: permissionDenied
        ? 'Permissão negada ou PIN da Diretoria expirado. Reative o Acesso Diretoria com o PIN e tente de novo.'
        : `Falha ao salvar escudo na coleção escudos (${code || rawMsg}).`,
    };
  }
}

export async function migrateLegacyInlineEscudosToCollection(
  state: ClubStoreState,
  existingCollection: Record<string, string> = {}
): Promise<{
  migratedCount: number;
  writtenEntries: Record<string, string>;
  nextTimes?: TimeCampeonato[];
  nextEscudosEquipes?: Record<string, string>;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { migratedCount: 0, writtenEntries: {} };
  }

  const encoder = new TextEncoder();
  const updatedAt = new Date().toISOString();
  const updatedByUid = auth.currentUser?.uid || 'diretoria_pin';
  const writtenEntries: Record<string, string> = {};
  let migratedCount = 0;

  let timesChanged = false;
  const nextTimes = [...state.times];
  for (let i = 0; i < nextTimes.length; i++) {
    const t = nextTimes[i];
    const inlineVal = sanitizeStoredEscudoUrl(t.escudoUrl);
    if (!inlineVal) continue;
    const docId = toEscudoDocId(t.id);
    if (!docId || encoder.encode(inlineVal).length > MAX_ESCUDO_DOC_BYTES) continue;

    try {
      if (sanitizeStoredEscudoUrl(existingCollection[docId]) !== inlineVal) {
        await setDoc(doc(db, 'escudos', docId), {
          timeId: docId,
          dataUrl: inlineVal,
          updatedAt,
          updatedByUid,
        });
        writtenEntries[docId] = inlineVal;
      }
      const nextTeam = { ...t, escudoRef: `escudos/${docId}` };
      delete nextTeam.escudoUrl;
      nextTimes[i] = nextTeam;
      timesChanged = true;
      migratedCount++;
    } catch {
      // Se falhar gravar este escudo na coleção, mantém o escudo inline intacto
    }
  }

  let histChanged = false;
  const nextEscudosEquipes: Record<string, string> = { ...(state.escudosEquipes || {}) };
  for (const [k, rawVal] of Object.entries(state.escudosEquipes || {})) {
    if (isEscudoRefString(rawVal)) continue;
    const inlineVal = sanitizeStoredEscudoUrl(rawVal);
    if (!inlineVal) continue;
    const docId = toEscudoDocId(k);
    if (!docId || encoder.encode(inlineVal).length > MAX_ESCUDO_DOC_BYTES) continue;

    try {
      if (sanitizeStoredEscudoUrl(existingCollection[docId]) !== inlineVal) {
        await setDoc(doc(db, 'escudos', docId), {
          timeId: docId,
          dataUrl: inlineVal,
          updatedAt,
          updatedByUid,
        });
        writtenEntries[docId] = inlineVal;
      }
      nextEscudosEquipes[k] = `escudos/${docId}`;
      histChanged = true;
      migratedCount++;
    } catch {
      // Preserva inline se falhar
    }
  }

  return {
    migratedCount,
    writtenEntries,
    ...(timesChanged ? { nextTimes } : {}),
    ...(histChanged ? { nextEscudosEquipes } : {}),
  };
}

