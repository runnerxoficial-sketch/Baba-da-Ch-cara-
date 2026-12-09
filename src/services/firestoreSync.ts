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
  Timestamp,
  Unsubscribe,
  waitForPendingWrites,
  writeBatch,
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
import { getCapitaesObrigatoriosDosTimes } from '../utils/phoneAuth';
import {
  getJogadoresQueAtuaramNaRodada,
  getRodadasCampeonato,
} from '../utils/tournamentEngine';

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

export function generateStrongVoterToken(): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('API criptográfica (crypto.getRandomValues) indisponível neste navegador.');
  }
  const bytes = new Uint8Array(18);
  cryptoObj.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
      token: token.length >= 12 ? token : generateStrongVoterToken(),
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

export async function migrateAndEnsureVotacaoPrivadaTokens(state: ClubStoreState): Promise<{
  ok: boolean;
  changed: boolean;
  cleanedPublic: boolean;
  data: VotacaoPrivadaData;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.emailVerified || !navigator.onLine) {
    return {
      ok: false,
      changed: false,
      cleanedPublic: false,
      data: {
        eleitoresTokens: state.eleitoresTokens || {},
        eleitoresExtras: state.eleitoresExtras || [],
        anulacoesVoto: state.anulacoesVoto || [],
      },
      error: !user ? 'Direção não conectada.' : 'Sem conexão.',
    };
  }

  let legacyPublicTokens: Record<string, string> = {};
  let legacyPublicExtras: EleitorExtraRodada[] = [];
  let publicHadExposedFields = false;

  try {
    let pubSnap;
    try {
      pubSnap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    } catch {
      pubSnap = await getDoc(doc(db, 'clube_publico', 'main'));
    }
    if (pubSnap.exists()) {
      const pubPayload = (pubSnap.data() as { payload?: Record<string, unknown> })?.payload;
      if (pubPayload) {
        if ('eleitoresTokens' in pubPayload || 'eleitoresExtras' in pubPayload) {
          publicHadExposedFields = true;
        }
        if (pubPayload.eleitoresTokens && typeof pubPayload.eleitoresTokens === 'object') {
          for (const [k, v] of Object.entries(pubPayload.eleitoresTokens as Record<string, unknown>)) {
            if (typeof v === 'string' && v.length >= 12) {
              legacyPublicTokens[k] = v;
            }
          }
        }
        if (Array.isArray(pubPayload.eleitoresExtras)) {
          legacyPublicExtras = normalizeEleitoresExtrasList(pubPayload.eleitoresExtras);
        }
      }
    }
  } catch {
    // Segue sem bloquear transação de votacao_privada/main
  }

  const rounds = getAllVotacaoRounds(state);
  const captains = getCapitaesObrigatoriosDosTimes(state.times, state.associados);
  const presAssoc = state.associados.find((a) => a.id === 'assoc-of-01');
  const isPresCap = captains.some((c) => c.associado.id === 'assoc-of-01');

  try {
    const privRef = doc(db, 'votacao_privada', 'main');
    let txChanged = false;
    const finalData = await runTransaction(db, async (tx) => {
      const privSnap = await tx.get(privRef);
      const privRaw = privSnap.exists() ? (privSnap.data() as Record<string, unknown>) : null;
      const mergedTokens: Record<string, string> = {};

      if (privRaw?.eleitoresTokens && typeof privRaw.eleitoresTokens === 'object') {
        for (const [k, v] of Object.entries(privRaw.eleitoresTokens as Record<string, unknown>)) {
          if (typeof v === 'string' && v.length >= 12) {
            mergedTokens[k] = v;
          }
        }
      }

      // Migração única: nunca sobrescreve tokens que já estão em votacao_privada/main
      for (const [k, v] of Object.entries(legacyPublicTokens)) {
        if (!mergedTokens[k] && typeof v === 'string' && v.length >= 12) {
          mergedTokens[k] = v;
          txChanged = true;
        }
      }
      if (!privSnap.exists()) {
        for (const [k, v] of Object.entries(state.eleitoresTokens || {})) {
          if (!mergedTokens[k] && typeof v === 'string' && v.length >= 12) {
            mergedTokens[k] = v;
            txChanged = true;
          }
        }
      }

      let mergedExtras: EleitorExtraRodada[] = privSnap.exists()
        ? normalizeEleitoresExtrasList(privRaw?.eleitoresExtras)
        : normalizeEleitoresExtrasList(
            legacyPublicExtras.length > 0 ? legacyPublicExtras : state.eleitoresExtras
          );

      if (!privSnap.exists()) {
        // Mescla extras do estado local se ainda não existir doc privado
        for (const ex of normalizeEleitoresExtrasList(state.eleitoresExtras)) {
          if (!mergedExtras.some((m) => m.rodada === ex.rodada && m.id === ex.id)) {
            mergedExtras.push(ex);
          }
        }
        txChanged = true;
      } else if (legacyPublicExtras.length > 0) {
        // Caso raro: extrai do legado público apenas se ainda não existir naquela rodada/id e nunca houve exclusão
        for (const ex of legacyPublicExtras) {
          if (!mergedExtras.some((m) => m.rodada === ex.rodada && m.id === ex.id)) {
            mergedExtras.push(ex);
            txChanged = true;
          }
        }
      }

      // Garante token forte de 24 chars apenas para chaves faltantes (NUNCA regenera token existente)
      for (const r of rounds) {
        if (!isPresCap && presAssoc) {
          const presKey = `r${r}_pres_assoc-of-01`;
          if (!mergedTokens[presKey] || mergedTokens[presKey].length < 12) {
            mergedTokens[presKey] = generateStrongVoterToken();
            txChanged = true;
          }
        }
        for (const { associado } of captains) {
          const capKey = `r${r}_cap_${associado.id}`;
          if (!mergedTokens[capKey] || mergedTokens[capKey].length < 12) {
            mergedTokens[capKey] = generateStrongVoterToken();
            txChanged = true;
          }
        }
      }

      const mergedAnulacoes = privSnap.exists()
        ? normalizeAnulacoesList(privRaw?.anulacoesVoto)
        : normalizeAnulacoesList(state.anulacoesVoto);

      const nowIso = new Date().toISOString();
      if (!privSnap.exists() || txChanged) {
        tx.set(privRef, {
          eleitoresTokens: mergedTokens,
          eleitoresExtras: mergedExtras,
          anulacoesVoto: mergedAnulacoes,
          updatedAt: nowIso,
          updatedByUid: user.uid,
        });
      }

      return {
        eleitoresTokens: mergedTokens,
        eleitoresExtras: mergedExtras,
        anulacoesVoto: mergedAnulacoes,
        updatedAt: nowIso,
      };
    });

    let cleanedPublic = false;
    if (publicHadExposedFields) {
      cleanedPublic = await pushPublicStateToFirestore(state);
    }

    return {
      ok: true,
      changed: txChanged,
      cleanedPublic,
      data: finalData,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, VOTACAO_PRIVADA_DOC_PATH);
    return {
      ok: false,
      changed: false,
      cleanedPublic: false,
      data: {
        eleitoresTokens: state.eleitoresTokens || {},
        eleitoresExtras: state.eleitoresExtras || [],
        anulacoesVoto: state.anulacoesVoto || [],
      },
      error: err instanceof Error ? err.message : String(err),
    };
  }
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

export async function deleteEleitorAndVoteFromFirestore(
  token: string,
  deleteVoteAlso: boolean
): Promise<{ ok: boolean; error?: string }> {
  const clean = token.trim();
  if (!clean || !auth.currentUser || !navigator.onLine) {
    return { ok: false, error: 'Direção não conectada.' };
  }
  try {
    await deleteDoc(doc(db, 'eleitores_votacao', clean));
    if (deleteVoteAlso) {
      try {
        await deleteDoc(doc(db, 'votos_selecao', clean));
      } catch {
        // ignore if nonexistent
      }
    }
    await waitForPendingWrites(db);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `eleitores_votacao/${clean}`);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function annulVotoSelecaoByDirector(params: {
  token: string;
  voto: VotoCapitaoRodada;
  anuladoPorNome: string;
  anuladoPorUid?: string;
  motivo: string;
}): Promise<{ ok: boolean; registro?: VotoAnulacaoRegistro; error?: string }> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.emailVerified || !navigator.onLine) {
    return { ok: false, error: 'Conecte-se como Direção com internet para anular um voto.' };
  }

  const cleanToken = params.token.trim();
  const targetIds = Array.from(
    new Set([cleanToken, params.voto.id].filter((id) => typeof id === 'string' && id.trim().length > 0))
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
      token: cleanToken || params.voto.id,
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

export interface SyncEleitoresResult {
  ok: boolean;
  total: number;
  criados: number;
  atualizados: number;
  removidosOuFechados: number;
  sincronizadoEm: string;
  tokensAtivos: string[];
  erros: Array<{ token: string; nome?: string; motivo: string }>;
}

export async function syncVotacaoRodadasToFirestore(
  state: ClubStoreState
): Promise<SyncEleitoresResult> {
  const sincronizadoEm = new Date().toISOString();
  const user = auth.currentUser;
  if (!navigator.onLine || !user || user.isAnonymous || !user.emailVerified) {
    return {
      ok: false,
      total: 0,
      criados: 0,
      atualizados: 0,
      removidosOuFechados: 0,
      sincronizadoEm,
      tokensAtivos: [],
      erros: [
        {
          token: '-',
          motivo: !navigator.onLine
            ? 'Sem conexão com a internet.'
            : 'Direção não conectada com e-mail verificado no Firebase.',
        },
      ],
    };
  }

  const captains = getCapitaesObrigatoriosDosTimes(state.times, state.associados);
  const tokensMap = state.eleitoresTokens || {};
  const extras = normalizeEleitoresExtrasList(state.eleitoresExtras);
  const presAssoc = state.associados.find((a) => a.id === 'assoc-of-01');
  const isPresCap = captains.some((c) => c.associado.id === 'assoc-of-01');
  const rounds = getAllVotacaoRounds(state);

  const existingTokens = new Set<string>();
  const existingDocsMeta = new Map<string, { criadoEm?: string }>();
  const erros: Array<{ token: string; nome?: string; motivo: string }> = [];

  try {
    const existingSnap = await getDocsFromServer(collection(db, 'eleitores_votacao'));
    existingSnap.docs.forEach((d) => {
      existingTokens.add(d.id);
      const data = d.data() as Record<string, unknown>;
      existingDocsMeta.set(d.id, {
        criadoEm: typeof data.criadoEm === 'string' ? data.criadoEm : undefined,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'eleitores_votacao');
    erros.push({
      token: 'eleitores_votacao',
      motivo: err instanceof Error ? err.message : 'Falha ao consultar convites existentes no Firestore.',
    });
  }

  const desiredDocs: Array<{ token: string; nome: string; body: Record<string, unknown> }> = [];
  const desiredTokenSet = new Set<string>();

  for (const rodada of rounds) {
    const prazo = state.selecaoPrazos?.[rodada];
    const encerraIso = prazo?.encerraEm ?? null;
    const encerraMs = encerraIso ? Date.parse(encerraIso) : NaN;
    const encerraEmTs =
      encerraIso && !Number.isNaN(encerraMs) ? Timestamp.fromDate(new Date(encerraMs)) : null;
    const aberta = !prazo?.encerrada;
    const { ids: jogadoresDoDiaIds } = getJogadoresQueAtuaramNaRodada({
      rodada,
      jogos: state.jogos,
      sumulas: state.sumulas,
      eventos: state.eventos,
      associados: state.associados,
      times: state.times,
    });

    const roundVoters: Array<{
      eleitorId: string;
      tipo: 'capitao' | 'presidente' | 'convidado';
      ehAssociado?: boolean;
      associadoId?: string;
      nome: string;
      token: string;
      criadoEm: string;
    }> = [];

    if (!isPresCap && presAssoc) {
      const eleitorId = 'pres_assoc-of-01';
      const token = tokensMap[`r${rodada}_${eleitorId}`];
      if (token && token.length >= 12) {
        roundVoters.push({
          eleitorId,
          tipo: 'presidente',
          associadoId: 'assoc-of-01',
          nome: (presAssoc.apelido || presAssoc.nome || 'Yuri Nogueira').slice(0, 120),
          token,
          criadoEm: existingDocsMeta.get(token)?.criadoEm || sincronizadoEm,
        });
      }
    }

    for (const { associado } of captains) {
      const eleitorId = `cap_${associado.id}`;
      const token = tokensMap[`r${rodada}_${eleitorId}`];
      if (token && token.length >= 12) {
        roundVoters.push({
          eleitorId,
          tipo: 'capitao',
          associadoId: associado.id,
          nome: (associado.apelido || associado.nome).slice(0, 120),
          token,
          criadoEm: existingDocsMeta.get(token)?.criadoEm || sincronizadoEm,
        });
      }
    }

    for (const ex of extras.filter((e) => e.rodada === rodada)) {
      if (!ex.token || ex.token.length < 12) continue;
      roundVoters.push({
        eleitorId: ex.id,
        tipo: 'convidado',
        ehAssociado: Boolean(ex.ehAssociado ?? ex.associadoId),
        ...(ex.associadoId ? { associadoId: ex.associadoId } : {}),
        nome: ex.nome.slice(0, 120),
        token: ex.token,
        criadoEm: ex.criadoEm || existingDocsMeta.get(ex.token)?.criadoEm || sincronizadoEm,
      });
    }

    for (const voter of roundVoters) {
      if (desiredTokenSet.has(voter.token)) continue;
      desiredTokenSet.add(voter.token);
      const body: Record<string, unknown> = {
        id: voter.token,
        rodada,
        eleitorId: voter.eleitorId,
        tipo: voter.tipo,
        nome: voter.nome,
        token: voter.token,
        aberta,
        encerraEm: encerraIso,
        encerraEmTs,
        jogadoresDoDiaIds: jogadoresDoDiaIds.slice(0, 80),
        criadoEm: voter.criadoEm,
      };
      if (typeof voter.ehAssociado === 'boolean') body.ehAssociado = voter.ehAssociado;
      if (voter.associadoId) body.associadoId = voter.associadoId;
      desiredDocs.push({ token: voter.token, nome: voter.nome, body });
    }
  }

  // Órfãos: documentos em eleitores_votacao que não pertencem mais aos eleitores/tokens atuais
  const orphanTokens: string[] = [];
  existingTokens.forEach((docToken) => {
    if (docToken.startsWith('diag_')) return;
    if (!desiredTokenSet.has(docToken)) {
      orphanTokens.push(docToken);
    }
  });

  type BatchOp =
    | { kind: 'set'; token: string; nome: string; body: Record<string, unknown>; isNew: boolean }
    | { kind: 'delete'; token: string };

  const ops: BatchOp[] = [
    ...desiredDocs.map((d) => ({
      kind: 'set' as const,
      token: d.token,
      nome: d.nome,
      body: d.body,
      isNew: !existingTokens.has(d.token),
    })),
    ...orphanTokens.map((token) => ({ kind: 'delete' as const, token })),
  ];

  let criados = 0;
  let atualizados = 0;
  let removidosOuFechados = 0;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'eleitores_votacao', op.token);
      if (op.kind === 'set') {
        batch.set(ref, op.body);
      } else {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'delete') {
          removidosOuFechados++;
        } else if (op.isNew) {
          criados++;
        } else {
          atualizados++;
        }
      }
    } catch {
      // Fallback granular por documento para identificar exatamente quais tokens falharam
      for (const op of chunk) {
        const ref = doc(db, 'eleitores_votacao', op.token);
        try {
          if (op.kind === 'set') {
            await setDoc(ref, op.body);
            if (op.isNew) criados++;
            else atualizados++;
          } else {
            await deleteDoc(ref);
            removidosOuFechados++;
          }
        } catch (docErr) {
          handleFirestoreError(
            docErr,
            op.kind === 'delete' ? OperationType.DELETE : OperationType.WRITE,
            `eleitores_votacao/${op.token}`
          );
          erros.push({
            token: op.token,
            nome: op.kind === 'set' ? op.nome : undefined,
            motivo: docErr instanceof Error ? docErr.message : String(docErr),
          });
        }
      }
    }
  }

  try {
    await waitForPendingWrites(db);
  } catch {
    // ignore
  }

  return {
    ok: erros.length === 0,
    total: desiredDocs.length,
    criados,
    atualizados,
    removidosOuFechados,
    sincronizadoEm,
    tokensAtivos: desiredDocs.map((d) => d.token),
    erros,
  };
}

export interface StandaloneFirestoreLoadResult {
  ok: boolean;
  error?: string;
  anonymousDisabled?: boolean;
  offline?: boolean;
  voter?: {
    rodada: number;
    token: string;
    eleitorId: string;
    nome: string;
    tipo: 'capitao' | 'presidente' | 'convidado';
    ehAssociado?: boolean;
    associadoId?: string;
    aberta?: boolean;
    encerraEm?: string | null;
    jogadoresDoDiaIds?: string[];
  };
  existingVote?: VotoCapitaoRodada | null;
  snapshot?: Partial<ClubStoreState> | null;
}

export async function fetchStandaloneVotingContextFromFirestore(
  rodada: number,
  token: string
): Promise<StandaloneFirestoreLoadResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { ok: false, error: 'Token de votação ausente no link.' };
  }

  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok) {
    return {
      ok: false,
      error: authRes.message || 'Falha ao autenticar no Firebase.',
      anonymousDisabled: authRes.anonymousDisabled,
      offline: authRes.offline,
    };
  }

  try {
    let eleitorSnap;
    try {
      eleitorSnap = await getDocFromServer(doc(db, 'eleitores_votacao', cleanToken));
    } catch {
      eleitorSnap = await getDoc(doc(db, 'eleitores_votacao', cleanToken));
    }

    if (!eleitorSnap.exists()) {
      return {
        ok: false,
        error: 'Link não encontrado. Peça um novo link ao Presidente.',
      };
    }

    const eleitorData = eleitorSnap.data() as Record<string, unknown>;
    const eleitorRodada = Number(eleitorData.rodada) || 0;
    if (eleitorRodada !== rodada) {
      return {
        ok: false,
        error: `Este link é da ${eleitorRodada}ª rodada, não da ${rodada}ª.`,
      };
    }

    let publicSnap = null;
    try {
      publicSnap = await getDocFromServer(doc(db, 'clube_publico', 'main'));
    } catch {
      try {
        publicSnap = await getDoc(doc(db, 'clube_publico', 'main'));
      } catch {
        publicSnap = null;
      }
    }
    const publicPayload = publicSnap?.exists()
      ? ((publicSnap.data() as { payload?: Partial<ClubStoreState> })?.payload ?? null)
      : null;

    let existingVote: VotoCapitaoRodada | null = null;
    try {
      const voteSnap = await getDocFromServer(doc(db, 'votos_selecao', cleanToken));
      if (voteSnap.exists()) {
        existingVote = parseVotoSelecaoDoc(voteSnap.data() as Record<string, unknown>, voteSnap.id);
      }
    } catch {
      try {
        const cachedVote = await getDoc(doc(db, 'votos_selecao', cleanToken));
        if (cachedVote.exists()) {
          existingVote = parseVotoSelecaoDoc(
            cachedVote.data() as Record<string, unknown>,
            cachedVote.id
          );
        }
      } catch {
        existingVote = null;
      }
    }

    const rawTipo = String(eleitorData.tipo || 'convidado');
    const tipo =
      rawTipo === 'capitao' || rawTipo === 'presidente' || rawTipo === 'convidado'
        ? rawTipo
        : 'convidado';

    return {
      ok: true,
      voter: {
        rodada: eleitorRodada,
        token: cleanToken,
        eleitorId: String(eleitorData.eleitorId || cleanToken),
        nome: String(eleitorData.nome || 'Eleitor'),
        tipo,
        ehAssociado:
          typeof eleitorData.ehAssociado === 'boolean' ? eleitorData.ehAssociado : undefined,
        associadoId:
          typeof eleitorData.associadoId === 'string' ? eleitorData.associadoId : undefined,
        aberta: typeof eleitorData.aberta === 'boolean' ? eleitorData.aberta : true,
        encerraEm:
          typeof eleitorData.encerraEm === 'string' ? eleitorData.encerraEm : null,
        jogadoresDoDiaIds: Array.isArray(eleitorData.jogadoresDoDiaIds)
          ? eleitorData.jogadoresDoDiaIds.filter((x): x is string => typeof x === 'string')
          : [],
      },
      existingVote,
      snapshot: publicPayload,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const offline =
      msg.toLowerCase().includes('offline') || (typeof navigator !== 'undefined' && !navigator.onLine);
    return {
      ok: false,
      offline,
      error: offline
        ? 'Sem conexão com a internet para carregar a votação.'
        : `Erro ao consultar o Firestore (${msg}).`,
    };
  }
}

export function extractVoterTokenFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const normalized = trimmed.startsWith('http')
        ? trimmed
        : `https://dummy.local/${trimmed.replace(/^\/+/, '')}`;
      const url = new URL(normalized);
      const tokenParam = url.searchParams.get('token');
      if (tokenParam) return tokenParam.trim();
    } catch {
      const match = trimmed.match(/[?&]token=([^&#\s]+)/i);
      if (match?.[1]) {
        try {
          return decodeURIComponent(match[1]).trim();
        } catch {
          return match[1].trim();
        }
      }
    }
  }
  return trimmed;
}

export async function fetchVoterContextByTokenFromFirestore(
  rawInput: string
): Promise<StandaloneFirestoreLoadResult> {
  const cleanToken = extractVoterTokenFromInput(rawInput);
  if (!cleanToken || cleanToken.length < 12) {
    return {
      ok: false,
      error: 'Informe o código ou cole o link individual completo enviado pelo Presidente.',
    };
  }

  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok) {
    return {
      ok: false,
      error: authRes.message || 'Falha ao autenticar no Firebase.',
      anonymousDisabled: authRes.anonymousDisabled,
      offline: authRes.offline,
    };
  }

  try {
    let eleitorSnap;
    try {
      eleitorSnap = await getDocFromServer(doc(db, 'eleitores_votacao', cleanToken));
    } catch {
      eleitorSnap = await getDoc(doc(db, 'eleitores_votacao', cleanToken));
    }

    if (!eleitorSnap.exists()) {
      return {
        ok: false,
        error: 'Link ou código não encontrado. Peça um novo link ao Presidente.',
      };
    }

    const eleitorData = eleitorSnap.data() as Record<string, unknown>;
    const eleitorRodada = Number(eleitorData.rodada) || 1;
    return await fetchStandaloneVotingContextFromFirestore(eleitorRodada, cleanToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const offline =
      msg.toLowerCase().includes('offline') || (typeof navigator !== 'undefined' && !navigator.onLine);
    return {
      ok: false,
      offline,
      error: offline
        ? 'Sem conexão com a internet para validar seu código.'
        : `Erro ao consultar o Firestore (${msg}).`,
    };
  }
}

export async function checkVoteExistsOnServerByToken(
  token: string
): Promise<VotoCapitaoRodada | null> {
  const cleanToken = token.trim();
  if (!cleanToken) return null;
  const authRes = await ensureAnonymousFirebaseAuth();
  if (!authRes.ok) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'votos_selecao', cleanToken));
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
  token: string;
  voto: VotoCapitaoRodada;
  isGuest: boolean;
}): Promise<SubmitVoteFirestoreResult> {
  const token = params.token.trim();
  if (!token || token.length < 12) {
    return {
      ok: false,
      status: 'error',
      message: 'Token de eleitor ausente ou inválido. Peça ao Presidente para atualizar o link.',
    };
  }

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
    id: token,
    rodada: params.voto.rodada,
    eleitorDocId: token,
    eleitorId: params.voto.eleitorId,
    eleitorNome: (params.voto.eleitorNome || 'Eleitor').slice(0, 120),
    eleitorTipo: isGuest
      ? 'convidado'
      : params.voto.eleitorTipo === 'presidente'
      ? 'presidente'
      : 'capitao',
    capitaoAssociadoId: params.voto.capitaoAssociadoId || params.voto.eleitorId,
    timeId: params.voto.timeId || '',
    token,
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

  const voteRef = doc(db, 'votos_selecao', token);

  // Se estiver sem internet, enfileira no cache persistente do Firestore e aguarda reconexão
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queuedPromise = setDoc(voteRef, body);
    return {
      ok: false,
      status: 'pending_offline',
      voto: { ...params.voto, id: token },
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

  // Pre-valida convite, rodada, status aberta e prazo no servidor antes de gravar o voto
  try {
    const eleitorSnap = await getDocFromServer(doc(db, 'eleitores_votacao', token));
    if (!eleitorSnap.exists()) {
      return {
        ok: false,
        status: 'error',
        message: 'Link não encontrado. Peça um novo link ao Presidente.',
      };
    }
    const eleitorData = eleitorSnap.data() as Record<string, unknown>;
    const eleitorRodada = Number(eleitorData.rodada) || 0;
    if (eleitorRodada && eleitorRodada !== params.voto.rodada) {
      return {
        ok: false,
        status: 'error',
        message: `Este link é da ${eleitorRodada}ª rodada, não da ${params.voto.rodada}ª.`,
      };
    }
    if (eleitorData.aberta === false) {
      return {
        ok: false,
        status: 'permission_denied',
        message: 'Votação ainda não aberta ou encerrada pelo Presidente.',
      };
    }
    if (typeof eleitorData.encerraEm === 'string' && eleitorData.encerraEm) {
      const encerraMs = Date.parse(eleitorData.encerraEm);
      if (!Number.isNaN(encerraMs) && encerraMs <= Date.now()) {
        const dt = new Date(encerraMs);
        const formatted = `${dt.toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
        })} às ${dt.toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })}`;
        return {
          ok: false,
          status: 'permission_denied',
          message: `Votação encerrada em ${formatted}.`,
        };
      }
    }
  } catch {
    // Segue para checagem/gravação e trata erro lá se houver falha transitória
  }

  // Checa antes se já existe voto confirmado no servidor (impede duplicação / explica amigavelmente)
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

    handleFirestoreError(err, OperationType.CREATE, `votos_selecao/${token}`);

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
          'Sem permissão para gravar o voto. Confirme se a votação ainda está aberta, se o link é válido e se as regras do Firestore foram publicadas.',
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

  await syncVotacaoRodadasToFirestore(state);

  const collected: VotoCapitaoRodada[] = [...(state.votosCapitaes || [])];

  let migratedCount = 0;
  const tokensMap = state.eleitoresTokens || {};
  const extras = state.eleitoresExtras || [];

  for (const v of collected) {
    if (!v.melhorJogadorId) continue;
    let token = '';
    const extraMatch = extras.find((e) => e.rodada === v.rodada && e.id === v.eleitorId);
    if (extraMatch?.token) {
      token = extraMatch.token;
    } else if (v.eleitorId) {
      token = tokensMap[`r${v.rodada}_${v.eleitorId}`] || '';
    }
    if (!token && v.capitaoAssociadoId) {
      token =
        tokensMap[`r${v.rodada}_cap_${v.capitaoAssociadoId}`] ||
        tokensMap[`r${v.rodada}_pres_${v.capitaoAssociadoId}`] ||
        '';
    }
    if (!token || token.length < 12) continue;

    try {
      const existingSnap = await getDocFromServer(doc(db, 'votos_selecao', token));
      if (existingSnap.exists()) continue;

      const rawTipo = String(v.eleitorTipo || '');
      const isGuest =
        rawTipo === 'convidado' ||
        rawTipo === 'associado' ||
        Boolean(extraMatch) ||
        v.eleitorId?.startsWith('extra-');
      if (!isGuest && (!v.goleiroId || !Array.isArray(v.linhaIds) || v.linhaIds.length !== 6)) {
        continue;
      }

      const body: Record<string, unknown> = {
        id: token,
        rodada: v.rodada,
        eleitorDocId: token,
        eleitorId: v.eleitorId || extraMatch?.id || `cap_${v.capitaoAssociadoId}`,
        eleitorNome: (v.eleitorNome || extraMatch?.nome || 'Eleitor').slice(0, 120),
        eleitorTipo: isGuest
          ? 'convidado'
          : rawTipo === 'presidente'
          ? 'presidente'
          : 'capitao',
        capitaoAssociadoId: v.capitaoAssociadoId || v.eleitorId,
        timeId: v.timeId || '',
        token,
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
      await setDoc(doc(db, 'votos_selecao', token), body);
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
  eleitoresCount: number | null;
  votosCount: number | null;
  countsError?: string;
  clubePublicoSemTokensOk: boolean;
  exposedTokenCount: number;
  exposedExtrasCount: number;
  publicCheckError?: string;
  votacaoPrivadaOk: boolean;
  votacaoPrivadaTokensCount: number | null;
  votacaoPrivadaExtrasCount: number | null;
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
    eleitoresCount: null,
    votosCount: null,
    clubePublicoSemTokensOk: true,
    exposedTokenCount: 0,
    exposedExtrasCount: 0,
    votacaoPrivadaOk: false,
    votacaoPrivadaTokensCount: null,
    votacaoPrivadaExtrasCount: null,
    votosRealtimeOk: false,
  };

  // 1. Testa login anônimo em instância secundária isolada para não deslogar a Direção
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

  // 2. Verifica que clube_publico/main tem ZERO tokens e ZERO lista de convidados privados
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

  // 3. Conta documentos em eleitores_votacao e votos_selecao + testa leitura em tempo real
  try {
    const [elDocs, voDocs] = await Promise.all([
      getDocsFromServer(collection(db, 'eleitores_votacao')),
      getDocsFromServer(collection(db, 'votos_selecao')),
    ]);
    overview.eleitoresCount = elDocs.docs.filter((d) => !d.id.startsWith('diag_')).length;
    overview.votosCount = voDocs.docs.filter((d) => !d.id.startsWith('diag_')).length;
    overview.votosRealtimeOk = true;
  } catch (err: unknown) {
    try {
      const [elCountSnap, voCountSnap] = await Promise.all([
        getCountFromServer(collection(db, 'eleitores_votacao')),
        getCountFromServer(collection(db, 'votos_selecao')),
      ]);
      overview.eleitoresCount = elCountSnap.data().count;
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

  // 4. Testa leitura Direção-only em votacao_privada/main
  if (isDirecaoSession) {
    try {
      const privSnap = await getDocFromServer(doc(db, 'votacao_privada', 'main'));
      overview.votacaoPrivadaOk = true;
      if (privSnap.exists()) {
        const privData = privSnap.data() as Record<string, unknown>;
        overview.votacaoPrivadaTokensCount =
          privData.eleitoresTokens && typeof privData.eleitoresTokens === 'object'
            ? Object.keys(privData.eleitoresTokens).length
            : 0;
        overview.votacaoPrivadaExtrasCount = Array.isArray(privData.eleitoresExtras)
          ? privData.eleitoresExtras.length
          : 0;
      } else {
        overview.votacaoPrivadaTokensCount = 0;
        overview.votacaoPrivadaExtrasCount = 0;
      }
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
  const testToken = `diag_dir_${Date.now()}`;
  const eleitorRef = doc(db, 'eleitores_votacao', testToken);
  const votoRef = doc(db, 'votos_selecao', testToken);

  try {
    await setDoc(eleitorRef, {
      id: testToken,
      rodada: 1,
      eleitorId: 'diag_direcao',
      tipo: 'convidado',
      ehAssociado: false,
      nome: 'Teste Diagnostico Direcao',
      token: testToken,
      aberta: true,
      encerraEm: null,
      encerraEmTs: null,
      jogadoresDoDiaIds: [],
      criadoEm: new Date().toISOString(),
    });
    await setDoc(votoRef, {
      id: testToken,
      rodada: 1,
      eleitorDocId: testToken,
      eleitorId: 'diag_direcao',
      eleitorNome: 'Teste Diagnostico Direcao',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_direcao',
      timeId: '',
      token: testToken,
      melhorJogadorId: 'assoc-of-02',
      voterUid: user.uid,
      enviadoEm: new Date().toISOString(),
    });
    await waitForPendingWrites(db);
    const snap = await getDocFromServer(votoRef);
    const exists = snap.exists();
    await deleteDoc(votoRef);
    await deleteDoc(eleitorRef);
    return {
      ok: exists,
      details: exists
        ? 'Sucesso: gravou, confirmou leitura do servidor (getDocFromServer) e apagou os documentos de teste.'
        : 'O documento foi enviado, mas getDocFromServer não confirmou existência.',
    };
  } catch (err: unknown) {
    try {
      await deleteDoc(votoRef);
    } catch {
      // ignore
    }
    try {
      await deleteDoc(eleitorRef);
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
        'Conecte primeiro a conta Google da Direção para criar e limpar o eleitor de teste temporário.',
    };
  }

  const testToken = `diag_eleitor_${Date.now()}`;
  const adminEleitorRef = doc(db, 'eleitores_votacao', testToken);
  const adminVotoRef = doc(db, 'votos_selecao', testToken);
  const { diagAuth, diagDb } = getDiagnosticFirebaseInstances();

  try {
    // 1. Direção cria eleitor de teste temporário
    await setDoc(adminEleitorRef, {
      id: testToken,
      rodada: 1,
      eleitorId: 'diag_eleitor_test',
      tipo: 'convidado',
      ehAssociado: false,
      nome: 'Eleitor Simulado',
      token: testToken,
      aberta: true,
      encerraEm: null,
      encerraEmTs: null,
      jogadoresDoDiaIds: [],
      criadoEm: new Date().toISOString(),
    });
    await waitForPendingWrites(db);

    // 2. Simula eleitor anônimo real em outra instância Auth/Firestore
    const cred = await signInAnonymously(diagAuth);
    const anonUid = cred.user.uid;
    const anonVotoRef = doc(diagDb, 'votos_selecao', testToken);

    const votePayload = {
      id: testToken,
      rodada: 1,
      eleitorDocId: testToken,
      eleitorId: 'diag_eleitor_test',
      eleitorNome: 'Eleitor Simulado',
      eleitorTipo: 'convidado',
      capitaoAssociadoId: 'diag_eleitor_test',
      timeId: '',
      token: testToken,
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

    // 3. Confirma que as regras bloqueiam alteração/segundo voto (UPDATE)
    let updateBlocked = false;
    try {
      await setDoc(anonVotoRef, { ...votePayload, melhorJogadorId: 'assoc-of-03' });
    } catch {
      updateBlocked = true;
    }

    await signOut(diagAuth);
    await deleteDoc(adminVotoRef);
    await deleteDoc(adminEleitorRef);

    return {
      ok: updateBlocked,
      details: updateBlocked
        ? 'Sucesso total: login anônimo funcionou, o eleitor conseguiu gravar o voto nas regras atuais e a tentativa de alterar/duplicar o voto foi bloqueada conforme esperado.'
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
    try {
      await deleteDoc(adminEleitorRef);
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
  onEleitoresVotacao?: (
    docs: Array<{ token: string; rodada: number; eleitorId: string; aberta: boolean }>,
    meta: { updatedAtMs: number; fromCache: boolean }
  ) => void;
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
          const tokens: Record<string, string> = {};
          if (raw.eleitoresTokens && typeof raw.eleitoresTokens === 'object') {
            for (const [k, v] of Object.entries(raw.eleitoresTokens as Record<string, unknown>)) {
              if (typeof v === 'string' && v.length >= 12) {
                tokens[k] = v;
              }
            }
          }
          callbacks.onVotacaoPrivada({
            eleitoresTokens: tokens,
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
        collection(db, 'eleitores_votacao'),
        { includeMetadataChanges: true },
        (snap) => {
          if (!callbacks.onEleitoresVotacao) return;
          const docs = snap.docs
            .filter((d) => !d.id.startsWith('diag_'))
            .map((d) => {
              const raw = d.data() as Record<string, unknown>;
              return {
                token: d.id,
                rodada: Number(raw.rodada) || 1,
                eleitorId: String(raw.eleitorId || ''),
                aberta: typeof raw.aberta === 'boolean' ? raw.aberta : true,
              };
            });
          callbacks.onEleitoresVotacao(docs, {
            fromCache: snap.metadata.fromCache,
            updatedAtMs: Date.now(),
          });
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'eleitores_votacao');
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
