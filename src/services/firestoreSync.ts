import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  Associado,
  ClubStoreState,
  Pagamento,
  ParticipacaoMensal,
  PresencaRegistro,
  VotoCraque,
} from '../types/club';

const PUBLIC_DOC_PATH = 'clube_publico/main';
const PRIVATE_DOC_PATH = 'clube_privado/finance';
const QUEUE_STORAGE_KEY = 'baba_offline_queue_v1';
const ADMIN_CHECK_CACHE_KEY = 'baba_admin_verified_uid';

export interface OfflineMutation {
  id: string;
  kind: 'public_state' | 'private_finance' | 'presenca' | 'voto_craque' | 'participacao';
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

export function enqueueOfflineMutation(mutation: Omit<OfflineMutation, 'id' | 'createdAt'>): number {
  const queue = readOfflineQueue();
  // Deduplicate public_state / private_finance / same docId updates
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
    gols: state.gols,
    escalacoes: state.escalacoes,
    eventos: state.eventos,
    sumulas: state.sumulas,
    recopas: state.recopas,
    disciplinaConfig: state.disciplinaConfig,
    calendarioPresencas: state.calendarioPresencas || [],
    votosCapitaes: state.votosCapitaes || [],
    revelacoesRodada: state.revelacoesRodada || [],
    votacaoRodadasLiberadas: state.votacaoRodadasLiberadas || [],
    eleitoresExtras: state.eleitoresExtras || [],
    eleitoresTokens: state.eleitoresTokens || {},
    selecaoPrazos: state.selecaoPrazos || {},
    presencaPrazos: state.presencaPrazos || {},
    mostrarVotosIndividuaisPorRodada: state.mostrarVotosIndividuaisPorRodada || {},
    copaFacilMeta: state.copaFacilMeta || {
      link: state.campeonatoAtual.linkCopaFacil,
      ultimaImportacaoEm: null,
    },
    classificacaoImportada: state.classificacaoImportada ?? null,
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
      }
      flushed++;
    } catch {
      remaining.push(item);
    }
  }

  writeOfflineQueue(remaining);
  return { flushed, remaining: remaining.length };
}

export interface RealtimeSubscriptionsCallbacks {
  onPublicPayload: (payload: Partial<ClubStoreState>, updatedAt: string) => void;
  onPrivateFinance: (data: {
    pagamentos?: Pagamento[];
    contatos?: Record<string, { telefone: string; email: string }>;
  }) => void;
  onPresencas: (presencas: PresencaRegistro[]) => void;
  onVotos: (votos: VotoCraque[]) => void;
  onParticipacoes: (participacoes: ParticipacaoMensal[]) => void;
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
  }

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
