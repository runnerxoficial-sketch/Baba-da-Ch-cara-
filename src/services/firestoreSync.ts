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
  setDoc,
  Timestamp,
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
  VotoCapitaoRodada,
  VotoCraque,
} from '../types/club';
import {
  buildAutoEntradasEAreceber,
  calcularFluxoCaixaExtrato,
} from '../utils/financeiroHelpers';
import { getCapitaesObrigatoriosDosTimes } from '../utils/phoneAuth';
import { getJogadoresQueAtuaramNaRodada } from '../utils/tournamentEngine';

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

  const normalizedExtras: EleitorExtraRodada[] = (state.eleitoresExtras || []).map((ex) => {
    const rawTipo = ex.tipo as string;
    if (rawTipo === 'associado') {
      return { ...ex, tipo: 'convidado', ehAssociado: true };
    }
    return { ...ex, tipo: 'convidado' };
  });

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

  // Votos da Seleção/Melhor Jogador vivem exclusivamente em votos_selecao/{token} (não no clube_publico/main).
  // Quando os switches de transparência estão desligados, NENHUM campo financeiro é incluído no payload público.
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
    eleitoresExtras: normalizedExtras,
    eleitoresTokens: state.eleitoresTokens || {},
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

export async function verifyIsFirebaseAdmin(uid: string, email?: string | null): Promise<boolean> {
  if (email && EMAILS_DIRECAO.includes(email.trim().toLowerCase())) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    const ok = snap.exists();
    if (ok) {
      localStorage.setItem(ADMIN_CHECK_CACHE_KEY, uid);
    }
    return ok;
  } catch {
    return localStorage.getItem(ADMIN_CHECK_CACHE_KEY) === uid;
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

export async function syncVotacaoRodadasToFirestore(state: ClubStoreState): Promise<void> {
  if (!navigator.onLine || !auth.currentUser) return;
  const captains = getCapitaesObrigatoriosDosTimes(state.times, state.associados);
  const tokensMap = state.eleitoresTokens || {};
  const extras = state.eleitoresExtras || [];
  const presAssoc = state.associados.find((a) => a.id === 'assoc-of-01');
  const isPresCap = captains.some((c) => c.associado.id === 'assoc-of-01');

  for (const rodada of [1, 2, 3]) {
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
          criadoEm: new Date().toISOString(),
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
          criadoEm: new Date().toISOString(),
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
        criadoEm: ex.criadoEm || new Date().toISOString(),
      });
    }

    for (const voter of roundVoters) {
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
      try {
        await setDoc(doc(db, 'eleitores_votacao', voter.token), body);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `eleitores_votacao/${voter.token}`);
      }
    }
  }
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
        error:
          'Link de votação não encontrado no banco. Peça ao Presidente para abrir a votação ou reenviar o link atualizado.',
      };
    }

    const eleitorData = eleitorSnap.data() as Record<string, unknown>;
    const eleitorRodada = Number(eleitorData.rodada) || 0;
    if (eleitorRodada !== rodada) {
      return {
        ok: false,
        error: `Este link pertence à ${eleitorRodada}ª Rodada, não à ${rodada}ª Rodada.`,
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
  try {
    const res = await fetch('/api/votacao/state');
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        votesByRound?: Record<string, VotoCapitaoRodada[]>;
      };
      if (data.ok && data.votesByRound) {
        const relayVotes = Object.values(data.votesByRound).flat();
        for (const rv of relayVotes) {
          const exists = collected.some(
            (v) =>
              v.rodada === rv.rodada &&
              (v.eleitorId === rv.eleitorId ||
                (rv.capitaoAssociadoId && v.capitaoAssociadoId === rv.capitaoAssociadoId))
          );
          if (!exists) collected.push(rv);
        }
      }
    }
  } catch {
    // ignore relay fetch errors
  }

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
}

export async function runFirebaseVotacaoDiagnostics(): Promise<DiagnosticoOverview> {
  const user = auth.currentUser;
  const overview: DiagnosticoOverview = {
    projectId: FIREBASE_CONSOLE_GUIDE.projectId,
    databaseId: FIREBASE_CONSOLE_GUIDE.databaseId,
    appOrigin: typeof window !== 'undefined' ? window.location.origin : '',
    direcaoConectada: Boolean(user && !user.isAnonymous && user.emailVerified),
    direcaoEmail: user?.email ?? null,
    direcaoEmailVerificado: Boolean(user?.emailVerified),
    anonymousAuthOk: false,
    eleitoresCount: null,
    votosCount: null,
  };

  // Testa login anônimo em instância secundária isolada para não deslogar a Direção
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

  // Conta documentos nas coleções usando a sessão da Direção
  try {
    const [elCountSnap, voCountSnap] = await Promise.all([
      getCountFromServer(collection(db, 'eleitores_votacao')),
      getCountFromServer(collection(db, 'votos_selecao')),
    ]);
    overview.eleitoresCount = elCountSnap.data().count;
    overview.votosCount = voCountSnap.data().count;
  } catch (err: unknown) {
    try {
      const [elDocs, voDocs] = await Promise.all([
        getDocsFromServer(collection(db, 'eleitores_votacao')),
        getDocsFromServer(collection(db, 'votos_selecao')),
      ]);
      overview.eleitoresCount = elDocs.size;
      overview.votosCount = voDocs.size;
    } catch (innerErr: unknown) {
      overview.countsError =
        innerErr instanceof Error
          ? innerErr.message
          : err instanceof Error
          ? err.message
          : String(innerErr);
    }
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
        collection(db, 'votos_selecao'),
        { includeMetadataChanges: true },
        (snap) => {
          if (!callbacks.onVotosSelecao) return;
          const list: VotoCapitaoRodada[] = snap.docs.map((d) =>
            parseVotoSelecaoDoc(d.data() as Record<string, unknown>, d.id)
          );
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
