import { signInAnonymously, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  setDoc,
  Unsubscribe,
  waitForPendingWrites,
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
  Associado,
  ClubStoreState,
  EleitorExtraRodada,
  FinanceiroConfig,
  FinanceiroMovimento,
  FinanceiroMovimentoPublicoItem,
  FinanceiroResumoPublico,
  MemorialData,
  MemorialHomenagem,
  Pagamento,
  ParticipacaoMensal,
  PresencaRegistro,
  VotoAnulacaoRegistro,
  VotoCapitaoRodada,
  VotoCraque,
} from '../types/club';
import {
  buildAutoEntradasEAreceber,
  calcularFluxoCaixaExtrato,
} from '../utils/financeiroHelpers';
import { getRodadasCampeonato } from '../utils/tournamentEngine';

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
    | 'voto_craque'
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

export function buildPublicPayload(state: ClubStoreState): Record<string, unknown> {
  // Strip private PII (telefone / email / senhaHash) from public document
  const sanitizedAssociados = state.associados.map((a) => {
    const rest = { ...a };
    delete rest.senhaHash;
    return {
      ...rest,
      telefone: '',
      email: '',
    };
  });

  const publicHomenagens = (state.memorialHomenagens || []).filter(
    (h) => h.status !== 'removido'
  );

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
  return {
    configuracoes: state.configuracoes,
    campeonatoAtual: state.campeonatoAtual,
    times: state.times,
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
    memorial: state.memorial,
    memorialHomenagens: publicHomenagens,
  };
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

export async function pushPublicStateToFirestore(state: ClubStoreState): Promise<boolean> {
  const user = auth.currentUser;
  const payload = buildPublicPayload(state);
  const body = {
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    ...(user?.uid ? { updatedByUid: user.uid } : {}),
    payload,
  };

  if (!navigator.onLine || !user) {
    if (user) {
      enqueueOfflineMutation({ kind: 'public_state', docId: 'main', data: body });
    }
    return false;
  }

  try {
    await setDoc(doc(db, 'clube_publico', 'main'), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, PUBLIC_DOC_PATH);
    enqueueOfflineMutation({ kind: 'public_state', docId: 'main', data: body });
    return false;
  }
}

export async function pushPrivateFinanceToFirestore(state: ClubStoreState): Promise<boolean> {
  const user = auth.currentUser;
  const finance = buildPrivateFinancePayload(state);
  const body = {
    updatedAt: new Date().toISOString(),
    pagamentos: finance.pagamentos,
    contatos: finance.contatos,
  };

  if (!navigator.onLine || !user) {
    if (user) {
      enqueueOfflineMutation({ kind: 'private_finance', docId: 'finance', data: body });
    }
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

  if (!navigator.onLine || !auth.currentUser) {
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

export async function pushVotoCraqueToFirestore(voto: VotoCraque): Promise<boolean> {
  const body = {
    id: voto.id,
    jogoId: voto.jogoId,
    eleitorAssociadoId: voto.eleitorAssociadoId,
    candidatoAssociadoId: voto.candidatoAssociadoId,
    criadoEm: voto.criadoEm,
  };

  if (!navigator.onLine || !auth.currentUser) {
    enqueueOfflineMutation({ kind: 'voto_craque', docId: voto.id, data: body });
    return false;
  }

  try {
    await setDoc(doc(db, 'votos_craque', voto.id), body);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `votos_craque/${voto.id}`);
    enqueueOfflineMutation({ kind: 'voto_craque', docId: voto.id, data: body });
    return false;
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

  if (!navigator.onLine || !auth.currentUser) {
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

  if (!navigator.onLine || !auth.currentUser) {
    if (auth.currentUser) {
      enqueueOfflineMutation({ kind: 'financeiro_config', docId: 'main', data: body });
    }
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

  if (!navigator.onLine || !auth.currentUser) {
    if (auth.currentUser) {
      enqueueOfflineMutation({ kind: 'financeiro_movimento', docId: mov.id, data: body });
    }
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

  if (!navigator.onLine || !auth.currentUser) {
    if (auth.currentUser) {
      enqueueOfflineMutation({ kind: 'memorial', docId: 'bolt', data: body });
    }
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

  if (!navigator.onLine || !auth.currentUser) {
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

export async function flushOfflineQueue(): Promise<{ flushed: number; remaining: number }> {
  const queue = readOfflineQueue();
  if (queue.length === 0 || !navigator.onLine || !auth.currentUser) {
    return { flushed: 0, remaining: queue.length };
  }

  const remaining: OfflineMutation[] = [];
  let flushed = 0;

  for (const item of queue) {
    try {
      if (item.kind === 'public_state') {
        await setDoc(doc(db, 'clube_publico', item.docId), item.data);
      } else if (item.kind === 'private_finance') {
        await setDoc(doc(db, 'clube_privado', item.docId), item.data);
      } else if (item.kind === 'presenca') {
        await setDoc(doc(db, 'presencas', item.docId), item.data);
      } else if (item.kind === 'voto_craque') {
        await setDoc(doc(db, 'votos_craque', item.docId), item.data);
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
  }
  return base;
}

const VOTACAO_PRIVADA_DOC_PATH = 'votacao_privada/main';

export function buildDirectVoteDocId(rodada: number, eleitorId: string): string {
  const cleanEleitor = eleitorId
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);
  return `r${rodada}_${cleanEleitor || 'voto'}`;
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
  if (!user || user.isAnonymous || !user.emailVerified || !navigator.onLine) {
    return { ok: false, error: 'Direção offline ou não autenticada.' };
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
        updatedByUid: user.uid,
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
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.emailVerified || !navigator.onLine) {
    return { ok: false, error: 'Conecte-se como Direção com internet para anular um voto.' };
  }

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
      await deleteDoc(doc(db, 'votos_selecao', id));
    }
    await waitForPendingWrites(db);

    for (const id of targetIds) {
      const checkSnap = await getDocFromServer(doc(db, 'votos_selecao', id));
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
    handleFirestoreError(err, OperationType.DELETE, `votos_selecao/${targetIds[0]}`);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao anular o voto no Firestore.',
    };
  }
}

export async function cleanExposedTokensFromPublicDoc(state: ClubStoreState): Promise<boolean> {
  if (!auth.currentUser || !navigator.onLine) return false;
  return pushPublicStateToFirestore(state);
}

export async function checkDirectVoteExistsOnServer(
  votoId: string
): Promise<VotoCapitaoRodada | null> {
  const cleanId = votoId.trim();
  if (!cleanId) return null;
  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'votos_selecao', cleanId));
    if (snap.exists()) {
      return parseVotoSelecaoDoc(snap.data() as Record<string, unknown>, snap.id);
    }
    return null;
  } catch {
    return null;
  }
}

export type SubmitVoteFirestoreResult =
  | {
      ok: true;
      status: 'confirmed';
      voto: VotoCapitaoRodada;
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

  const votoId = buildDirectVoteDocId(params.voto.rodada, safeEleitorId);

  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok || !authRes.uid) {
    return {
      ok: false,
      status: 'auth_error',
      anonymousDisabled: authRes.anonymousDisabled,
      message: authRes.message || 'Falha na autenticação do Firebase.',
    };
  }

  const isGuest = params.isGuest;
  const body: Record<string, unknown> = {
    id: votoId,
    rodada: params.voto.rodada,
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
    voterUid: authRes.uid,
    enviadoEm: params.voto.enviadoEm || new Date().toISOString(),
  };

  if (!isGuest) {
    body.goleiroId = params.voto.goleiroId;
    body.linhaIds = params.voto.linhaIds;
    if (Array.isArray(params.voto.linhaEscalacao)) {
      body.linhaEscalacao = params.voto.linhaEscalacao.slice(0, 6);
    }
  }

  const voteRef = doc(db, 'votos_selecao', votoId);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queuedPromise = setDoc(voteRef, body);
    return {
      ok: false,
      status: 'pending_offline',
      voto: { ...params.voto, id: votoId, eleitorId: safeEleitorId },
      message: 'Aguardando envio… (sem conexão)',
      waitForServerConfirm: async () => {
        try {
          await queuedPromise;
          await waitForPendingWrites(db);
          const verifySnap = await getDocFromServer(voteRef);
          return { confirmed: verifySnap.exists() };
        } catch (err) {
          return {
            confirmed: false,
            error: err instanceof Error ? err.message : 'Falha ao confirmar envio.',
          };
        }
      },
    };
  }

  try {
    const existingSnap = await getDocFromServer(voteRef);
    if (existingSnap.exists()) {
      const existingVote = parseVotoSelecaoDoc(
        existingSnap.data() as Record<string, unknown>,
        existingSnap.id
      );
      return {
        ok: false,
        status: 'already_voted',
        existingVote,
        message: 'Você já votou ✔',
      };
    }
  } catch {
    // Segue para tentativa de gravação e trata erros lá
  }

  try {
    await setDoc(voteRef, body);
    await waitForPendingWrites(db);
    const verifySnap = await getDocFromServer(voteRef);
    if (!verifySnap.exists()) {
      return {
        ok: false,
        status: 'error',
        message: 'O servidor não confirmou a gravação do voto. Tente novamente.',
      };
    }
    return {
      ok: true,
      status: 'confirmed',
      voto: parseVotoSelecaoDoc(verifySnap.data() as Record<string, unknown>, verifySnap.id),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    handleFirestoreError(err, OperationType.CREATE, `votos_selecao/${votoId}`);

    if (code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission')) {
      try {
        const existingSnap = await getDocFromServer(voteRef);
        if (existingSnap.exists()) {
          return {
            ok: false,
            status: 'already_voted',
            existingVote: parseVotoSelecaoDoc(
              existingSnap.data() as Record<string, unknown>,
              existingSnap.id
            ),
            message: 'Você já votou ✔',
          };
        }
      } catch {
        // ignore
      }
      return {
        ok: false,
        status: 'permission_denied',
        message:
          'Sem permissão para gravar o voto no Firestore. Confirme se as regras atualizadas foram publicadas.',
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
      message: `Não foi possível registrar seu voto (${code || msg}).`,
    };
  }
}

export async function forceFetchVotosSelecaoFromServer(): Promise<{
  ok: boolean;
  votos?: VotoCapitaoRodada[];
  fetchedAtMs?: number;
  permissionDenied?: boolean;
  message?: string;
}> {
  if (!auth.currentUser) {
    return {
      ok: false,
      permissionDenied: true,
      message: 'Entre como Direção para ver os votos',
    };
  }
  try {
    const snap = await getDocsFromServer(collection(db, 'votos_selecao'));
    const votos = snap.docs.map((d) =>
      parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id)
    );
    return { ok: true, votos, fetchedAtMs: Date.now() };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const permissionDenied =
      code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('permission');
    handleFirestoreError(err, OperationType.LIST, 'votos_selecao');
    return {
      ok: false,
      permissionDenied,
      message: permissionDenied
        ? 'Sem permissão para ler votos_selecao. Verifique se você entrou com o e-mail da Direção e se as regras do Firestore foram publicadas.'
        : `Erro ao atualizar votos (${code || msg}).`,
    };
  }
}

export const VOTES_MIGRATION_SENTINEL_KEY = 'baba_votes_migrated_firestore_v1';

export async function migrateLegacyVotesToFirestoreOnce(
  state: ClubStoreState
): Promise<{ migratedCount: number; alreadyDone: boolean }> {
  try {
    if (localStorage.getItem(VOTES_MIGRATION_SENTINEL_KEY)) {
      return { migratedCount: 0, alreadyDone: true };
    }
  } catch {
    // continue
  }

  if (!auth.currentUser || !navigator.onLine) {
    return { migratedCount: 0, alreadyDone: false };
  }

  const collected: VotoCapitaoRodada[] = [...(state.votosCapitaes || [])];
  let migratedCount = 0;

  for (const v of collected) {
    if (!v.melhorJogadorId) continue;
    const rawEleitorId = (v.eleitorId || `cap_${v.capitaoAssociadoId}`).trim();
    const votoId = buildDirectVoteDocId(v.rodada, rawEleitorId);

    try {
      const existingSnap = await getDocFromServer(doc(db, 'votos_selecao', votoId));
      if (existingSnap.exists()) continue;

      const rawTipo = String(v.eleitorTipo || '');
      const isGuest =
        rawTipo === 'convidado' ||
        rawTipo === 'associado' ||
        rawEleitorId.startsWith('extra-') ||
        rawEleitorId.startsWith('conv_');
      if (!isGuest && (!v.goleiroId || !Array.isArray(v.linhaIds) || v.linhaIds.length !== 6)) {
        continue;
      }

      const body: Record<string, unknown> = {
        id: votoId,
        rodada: v.rodada,
        eleitorId: rawEleitorId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96),
        eleitorNome: (v.eleitorNome || 'Eleitor').slice(0, 120),
        eleitorTipo: isGuest
          ? 'convidado'
          : rawTipo === 'presidente'
          ? 'presidente'
          : 'capitao',
        capitaoAssociadoId: (v.capitaoAssociadoId || rawEleitorId)
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 96),
        timeId: v.timeId || '',
        melhorJogadorId: v.melhorJogadorId,
        voterUid: auth.currentUser.uid,
        enviadoEm: v.enviadoEm || new Date().toISOString(),
      };
      if (!isGuest) {
        body.goleiroId = v.goleiroId;
        body.linhaIds = v.linhaIds;
        if (Array.isArray(v.linhaEscalacao)) {
          body.linhaEscalacao = v.linhaEscalacao.slice(0, 6);
        }
      }
      await setDoc(doc(db, 'votos_selecao', votoId), body);
      migratedCount++;
    } catch {
      // ignore individual migration failure
    }
  }

  try {
    localStorage.setItem(VOTES_MIGRATION_SENTINEL_KEY, new Date().toISOString());
  } catch {
    // ignore
  }
  return { migratedCount, alreadyDone: false };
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
  votacaoPrivadaOk: boolean;
  votacaoPrivadaError?: string;
  votosRealtimeOk: boolean;
  votosRealtimeError?: string;
}

export async function runFirebaseVotacaoDiagnostics(): Promise<DiagnosticoOverview> {
  const user = auth.currentUser;
  const isDirecaoSession = Boolean(user && !user.isAnonymous && user.emailVerified);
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
        ? 'Login anônimo DESATIVADO no Console (Authentication > Método de login > Anônimo).'
        : `${code || msg}`;
  }

  try {
    const pubSnap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    if (pubSnap.exists()) {
      const pubPayload = (pubSnap.data() as { payload?: Record<string, unknown> })?.payload;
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
    const voDocs = await getDocsFromServer(collection(db, 'votos_selecao'));
    overview.votosCount = voDocs.docs.filter((d) => !d.id.startsWith('diag_')).length;
    overview.votosRealtimeOk = true;
  } catch (err: unknown) {
    try {
      const voCountSnap = await getCountFromServer(collection(db, 'votos_selecao'));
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
    overview.votacaoPrivadaError = 'Conecte uma conta da Direção para validar votacao_privada/main.';
  }

  return overview;
}

export async function runTestarGravacaoDirecao(): Promise<{ ok: boolean; details: string }> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.emailVerified) {
    return {
      ok: false,
      details: 'Conecte primeiro a conta Google da Direção (e-mail verificado) para testar gravação.',
    };
  }
  const testVotoId = `diag_dir_${Date.now()}`;
  const votoRef = doc(db, 'votos_selecao', testVotoId);

  try {
    await setDoc(votoRef, {
      id: testVotoId,
      rodada: 1,
      eleitorId: 'diag_direcao',
      eleitorNome: 'Teste Diagnostico Direcao',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_direcao',
      timeId: '',
      melhorJogadorId: 'assoc-of-02',
      voterUid: user.uid,
      enviadoEm: new Date().toISOString(),
    });
    await waitForPendingWrites(db);
    const snap = await getDocFromServer(votoRef);
    const exists = snap.exists();
    await deleteDoc(votoRef);
    return {
      ok: exists,
      details: exists
        ? 'Sucesso: gravou, confirmou leitura do servidor (getDocFromServer) e limpou o voto de teste.'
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
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.emailVerified) {
    return {
      ok: false,
      details:
        'Conecte primeiro a conta Google da Direção para limpar o voto de teste temporário.',
    };
  }

  const testVotoId = `diag_eleitor_${Date.now()}`;
  const adminVotoRef = doc(db, 'votos_selecao', testVotoId);
  const { diagAuth, diagDb } = getDiagnosticFirebaseInstances();

  try {
    const cred = await signInAnonymously(diagAuth);
    const anonUid = cred.user.uid;
    const anonVotoRef = doc(diagDb, 'votos_selecao', testVotoId);

    const votePayload = {
      id: testVotoId,
      rodada: 1,
      eleitorId: 'diag_eleitor_test',
      eleitorNome: 'Eleitor Simulado',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_eleitor_test',
      timeId: '',
      melhorJogadorId: 'assoc-of-02',
      voterUid: anonUid,
      enviadoEm: new Date().toISOString(),
    };

    await setDoc(anonVotoRef, votePayload);
    await waitForPendingWrites(diagDb);
    const verifySnap = await getDocFromServer(anonVotoRef);
    if (!verifySnap.exists()) {
      throw new Error('Voto simulado não foi confirmado pelo servidor.');
    }

    let updateBlocked = false;
    try {
      await setDoc(anonVotoRef, { ...votePayload, melhorJogadorId: 'assoc-of-03' });
    } catch {
      updateBlocked = true;
    }

    await signOut(diagAuth);
    await deleteDoc(adminVotoRef);

    return {
      ok: updateBlocked,
      details: updateBlocked
        ? 'Sucesso total: login anônimo funcionou, o eleitor gravou o voto direto nas regras atuais e a segunda gravação (alteração) foi bloqueada.'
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
    if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
      return {
        ok: false,
        details:
          'Login anônimo está desativado no Firebase Console (Authentication > Método de login > Anônimo). Ative-o e tente novamente.',
      };
    }
    if (code === 'permission-denied' || msg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        details:
          'As regras do Firestore negaram a gravação pelo eleitor anônimo. Publique o firestore.rules atualizado e tente novamente.',
      };
    }
    return { ok: false, details: `Falha na simulação de eleitor (${code || msg}).` };
  }
}

export interface RealtimeSubscriptionsCallbacks {
  onPublicPayload: (payload: Partial<ClubStoreState>, updatedAt: string) => void;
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
  onError?: (err: unknown) => void;
}

export function subscribeRealtimeClubData(
  isDirecaoAuth: boolean,
  callbacks: RealtimeSubscriptionsCallbacks
): () => void {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'clube_publico', 'main'),
      (snapshot) => {
        if (snapshot.exists()) {
          const raw = snapshot.data() as { payload?: Partial<ClubStoreState>; updatedAt?: string };
          if (raw?.payload) {
            callbacks.onPublicPayload(raw.payload, raw.updatedAt || new Date().toISOString());
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, PUBLIC_DOC_PATH);
        callbacks.onError?.(err);
      }
    )
  );

  if (isDirecaoAuth) {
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

    unsubs.push(
      onSnapshot(
        collection(db, 'votos_selecao'),
        { includeMetadataChanges: true },
        (snap) => {
          if (!callbacks.onVotosSelecao) return;
          const list: VotoCapitaoRodada[] = snap.docs
            .filter((d) => !d.id.startsWith('diag_'))
            .map((d) => parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id));
          callbacks.onVotosSelecao(list, {
            fromCache: snap.metadata.fromCache,
            updatedAtMs: Date.now(),
          });
        },
        (err: unknown) => {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          const msg = err instanceof Error ? err.message : String(err);
          const permissionDenied =
            code === 'permission-denied' ||
            msg.includes('PERMISSION_DENIED') ||
            msg.includes('permission');
          handleFirestoreError(err, OperationType.LIST, 'votos_selecao');
          callbacks.onVotosSelecaoError?.({
            permissionDenied,
            message: permissionDenied
              ? 'Sem permissão para ler votos_selecao. Confira se você entrou com a conta da Direção (e-mail verificado) e se as regras do Firestore foram publicadas.'
              : `Falha ao escutar votos_selecao (${code || msg}).`,
          });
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
          if (list.length > 0 && callbacks.onFinanceiroMovimentos) {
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
        if (list.length > 0) {
          callbacks.onVotos(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'votos_craque')
    )
  );

  return () => {
    unsubs.forEach((fn) => fn());
  };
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
