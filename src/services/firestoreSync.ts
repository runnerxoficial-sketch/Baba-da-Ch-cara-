import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  Associado,
  ClubStoreState,
  EleitorExtraRodada,
  FinanceiroConfig,
  FinanceiroMovimento,
  MemorialData,
  MemorialHomenagem,
  Pagamento,
  ParticipacaoMensal,
  PresencaRegistro,
  VotoCapitaoRodada,
  VotoCraque,
} from '../types/club';
import { buildAutoEntradasEAreceber } from '../utils/financeiroHelpers';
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

  // Anonimiza nomes de quem pagou/recebeu e identificadores individuais no financeiro público
  const sanitizedMovimentos = (state.financeiroMovimentos || []).map((m) => {
    const copy = { ...m };
    delete copy.quemPagou;
    delete copy.criadoPorId;
    return copy;
  });

  const { resumoPublico } = buildAutoEntradasEAreceber({
    pagamentos: state.pagamentos,
    participacoesMensais: state.participacoesMensais,
    competencias: state.competencias,
    associados: state.associados,
    campeonatoAtual: state.campeonatoAtual,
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

  const normalizedVotosCapitaes: VotoCapitaoRodada[] = (state.votosCapitaes || []).map((v) => {
    const rawTipo = v.eleitorTipo as string | undefined;
    const isGuest =
      rawTipo === 'convidado' ||
      rawTipo === 'associado' ||
      (!rawTipo && Boolean(v.eleitorId?.startsWith('extra-')));
    if (isGuest) {
      return {
        id: v.id,
        rodada: v.rodada,
        capitaoAssociadoId: v.capitaoAssociadoId,
        eleitorId: v.eleitorId,
        eleitorNome: v.eleitorNome,
        eleitorTipo: 'convidado',
        timeId: v.timeId || '',
        melhorJogadorId: v.melhorJogadorId,
        enviadoEm: v.enviadoEm,
      };
    }
    return v;
  });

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
    votosCapitaes: normalizedVotosCapitaes,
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
    financeiroConfig: state.financeiroConfig,
    financeiroMovimentos: sanitizedMovimentos,
    financeiroResumoPublico: resumoPublico,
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

export async function verifyIsFirebaseAdmin(uid: string, email?: string | null): Promise<boolean> {
  if (email === 'runnerxoficial@gmail.com') {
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
      docId: string;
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
      if (token) {
        roundVoters.push({
          docId: `r${rodada}_${eleitorId}`,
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
      if (token) {
        roundVoters.push({
          docId: `r${rodada}_${eleitorId}`,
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
      if (!ex.token) continue;
      roundVoters.push({
        docId: `r${rodada}_${ex.id}`,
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
        id: voter.docId,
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
        await setDoc(doc(db, 'eleitores_votacao', voter.docId), body);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `eleitores_votacao/${voter.docId}`);
      }
    }

    const roundVotes = (state.votosCapitaes || []).filter((v) => v.rodada === rodada);
    for (const v of roundVotes) {
      const matchedVoter = roundVoters.find(
        (rv) =>
          rv.eleitorId === v.eleitorId ||
          (rv.associadoId && rv.associadoId === v.capitaoAssociadoId)
      );
      if (!matchedVoter || !v.melhorJogadorId) continue;
      const votoDocId = `voto_r${rodada}_${matchedVoter.token}`;
      const isGuest = matchedVoter.tipo === 'convidado';
      if (!isGuest && (!v.goleiroId || !Array.isArray(v.linhaIds) || v.linhaIds.length !== 6)) {
        continue;
      }
      const votoBody: Record<string, unknown> = {
        id: votoDocId,
        rodada,
        eleitorDocId: matchedVoter.docId,
        eleitorId: matchedVoter.eleitorId,
        eleitorNome: (v.eleitorNome || matchedVoter.nome).slice(0, 120),
        eleitorTipo: matchedVoter.tipo,
        capitaoAssociadoId: v.capitaoAssociadoId || matchedVoter.associadoId || matchedVoter.eleitorId,
        timeId: v.timeId || '',
        token: matchedVoter.token,
        melhorJogadorId: v.melhorJogadorId,
        enviadoEm: v.enviadoEm || new Date().toISOString(),
      };
      if (!isGuest) {
        votoBody.goleiroId = v.goleiroId;
        votoBody.linhaIds = v.linhaIds;
        if (Array.isArray(v.linhaEscalacao)) {
          votoBody.linhaEscalacao = v.linhaEscalacao.slice(0, 6);
        }
      }
      try {
        await setDoc(doc(db, 'votos_selecao', votoDocId), votoBody);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `votos_selecao/${votoDocId}`);
      }
    }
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
  onVotosSelecao?: (votos: VotoCapitaoRodada[]) => void;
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
        (snap) => {
          if (!callbacks.onVotosSelecao) return;
          const list: VotoCapitaoRodada[] = snap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const eleitorTipo = raw.eleitorTipo as 'capitao' | 'presidente' | 'convidado';
            const base: VotoCapitaoRodada = {
              id: `voto-sel-r${raw.rodada}-${raw.eleitorId}`,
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
              base.linhaIds = Array.isArray(raw.linhaIds)
                ? (raw.linhaIds as string[])
                : undefined;
              base.linhaEscalacao = Array.isArray(raw.linhaEscalacao)
                ? (raw.linhaEscalacao as VotoCapitaoRodada['linhaEscalacao'])
                : undefined;
            }
            return base;
          });
          if (list.length > 0) {
            callbacks.onVotosSelecao(list);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'votos_selecao');
        }
      )
    );
  }

  // Regras /financeiro_config e /financeiro_movimentos exigem isSignedIn()
  if (auth.currentUser) {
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
