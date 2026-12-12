import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Crown,
  FileText,
  Flame,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Associado,
  CapasConfig,
  EventoPontuacao,
  EventoPontuacaoAvulso,
  EventoPontuacaoGolAvulsoItem,
  EventoPontuacaoGolItem,
  EventoPontuacaoTime,
} from '../types/club';
import {
  DEFAULT_SLOT_LABELS,
  extractTextFromPdfFile,
  parseBabaTeamsInput,
  ParsedPlayerEntry,
  TEAM_SLOT_KEYS,
  TeamSlotKey,
} from '../utils/babaRapidoParser';
import {
  normalizeRosterName,
  resolveOfficialTeamIdByName,
} from '../utils/rosterRepair';

interface BabaRapidoModalProps {
  open: boolean;
  onClose: () => void;
  isYuri: boolean;
  associados: Associado[];
  capasConfig: CapasConfig;
  initialEvent?: EventoPontuacao | null;
  onSaveDay: (payload: {
    evento: EventoPontuacao;
    novosAssociados: Associado[];
  }) => Promise<{ ok: boolean; queued?: boolean; error?: string }>;
}

const SAMPLE_TEXT = `Time A
Alan (Goleiro)
Alex
Marcos (Linha)

Time B
Dinho (GOL)
Bruno
Davi

Time C
Quequeu (Goleiro)
Denilson
Juninho Convidado

Time D
Lucas
Pedro (Linha)
Rafael`;

function getTodayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function normalizePosicao(raw?: string): Associado['posicao'] {
  const v = (raw || '').toLowerCase();
  if (v.includes('gol')) return 'Goleiro';
  if (v.includes('zag')) return 'Zagueiro';
  if (v.includes('lat')) return 'Lateral';
  if (v.includes('mei')) return 'Meio-campo';
  if (v.includes('ata')) return 'Atacante';
  return 'Linha';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const idx = dataUrl.indexOf(',');
      if (idx === -1) {
        reject(new Error('Falha ao converter arquivo PDF.'));
        return;
      }
      resolve(dataUrl.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo PDF.'));
    reader.readAsDataURL(file);
  });
}

export function BabaRapidoModal({
  open,
  onClose,
  isYuri,
  associados,
  capasConfig,
  initialEvent = null,
  onSaveDay,
}: BabaRapidoModalProps) {
  const [rawText, setRawText] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [parseFeedback, setParseFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Metadados do dia
  const [dataIso, setDataIso] = useState(getTodayIsoLocal());
  const [tipoDia, setTipoDia] = useState<'baba' | 'quadrangular'>('baba');
  const [titulo, setTitulo] = useState('Baba de Sábado');
  const [tituloEdited, setTituloEdited] = useState(false);
  const [pontosCampeao, setPontosCampeao] = useState<string>(String(capasConfig.baba));
  const [pontosEdited, setPontosEdited] = useState(false);
  const [observacoes, setObservacoes] = useState('');

  // 4 times
  const [teamNames, setTeamNames] = useState<Record<TeamSlotKey, string>>({
    ...DEFAULT_SLOT_LABELS,
  });
  const [championSlot, setChampionSlot] = useState<TeamSlotKey>('A');
  const [entries, setEntries] = useState<ParsedPlayerEntry[]>([]);
  const [draftNewAssociados, setDraftNewAssociados] = useState<Associado[]>([]);

  // Gols: chave = `assoc:${id}` ou `av:${id}`
  const [goalCounts, setGoalCounts] = useState<Record<string, number>>({});
  const [goalTeamFilter, setGoalTeamFilter] = useState<'todos' | TeamSlotKey>('todos');
  const [goalSearch, setGoalSearch] = useState('');

  // Cadastro rápido inline para "Não identificados"
  const [quickAddUid, setQuickAddUid] = useState<string | null>(null);
  const [quickNome, setQuickNome] = useState('');
  const [quickApelido, setQuickApelido] = useState('');
  const [quickPosicao, setQuickPosicao] = useState<Associado['posicao']>('Linha');
  const [quickOficial, setQuickOficial] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [pendingConfirmReasons, setPendingConfirmReasons] = useState<string[]>([]);
  const [confirmSaveOverride, setConfirmSaveOverride] = useState(false);

  const allAssociados = useMemo(
    () => [...draftNewAssociados, ...associados],
    [draftNewAssociados, associados]
  );

  const associadoMap = useMemo(
    () => new Map(allAssociados.map((a) => [a.id, a])),
    [allAssociados]
  );

  const sortedAssociados = useMemo(
    () =>
      allAssociados
        .filter((a) => a.status !== 'inativo')
        .slice()
        .sort((a, b) =>
          (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')
        ),
    [allAssociados]
  );

  // Reinicializa estado quando abre (novo ou editando um evento existente)
  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setParseFeedback('');
    setSaveFeedback('');
    setQuickAddUid(null);
    setDraftNewAssociados([]);
    setGoalTeamFilter('todos');
    setGoalSearch('');

    if (initialEvent && initialEvent.tipo !== 'campeonato') {
      const nextTipo = initialEvent.tipo === 'quadrangular' ? 'quadrangular' : 'baba';
      setDataIso(initialEvent.data || getTodayIsoLocal());
      setTipoDia(nextTipo);
      setTitulo(initialEvent.titulo || (nextTipo === 'quadrangular' ? 'Quadrangular de Sábado' : 'Baba de Sábado'));
      setTituloEdited(true);
      const defaultPts =
        nextTipo === 'quadrangular' ? capasConfig.quadrangularCampeao : capasConfig.baba;
      const hasCustom =
        typeof initialEvent.pontosCustomCampeao === 'number' &&
        Number.isFinite(initialEvent.pontosCustomCampeao);
      setPontosCampeao(String(hasCustom ? initialEvent.pontosCustomCampeao : defaultPts));
      setPontosEdited(Boolean(hasCustom));
      setObservacoes(initialEvent.observacoes || '');

      const nextNames: Record<TeamSlotKey, string> = { ...DEFAULT_SLOT_LABELS };
      const nextEntries: ParsedPlayerEntry[] = [];
      let champKey: TeamSlotKey = 'A';

      TEAM_SLOT_KEYS.forEach((slot, idx) => {
        const t = initialEvent.times[idx];
        if (!t) return;
        nextNames[slot] = t.nome || DEFAULT_SLOT_LABELS[slot];
        if (t.id === initialEvent.campeaoTimeId) {
          champKey = slot;
        }
        for (const pid of t.jogadorIds || []) {
          const pos = t.posicoesPorJogador?.[pid];
          nextEntries.push({
            uid: `edit-${slot}-${pid}`,
            rawLine: associadoMap.get(pid)?.nome || pid,
            nomeExtraido: associadoMap.get(pid)?.apelido || associadoMap.get(pid)?.nome || pid,
            posicaoInformada: pos,
            teamSlot: slot,
            resolution: { kind: 'matched', associadoId: pid, matchReason: 'Evento salvo' },
          });
        }
        for (const av of t.avulsos || []) {
          nextEntries.push({
            uid: `edit-av-${slot}-${av.id}`,
            rawLine: av.nome,
            nomeExtraido: av.nome,
            posicaoInformada: av.posicao,
            teamSlot: slot,
            resolution: { kind: 'avulso', avulsoId: av.id, nome: av.nome },
          });
        }
      });

      const nextGoals: Record<string, number> = {};
      for (const g of initialEvent.gols || []) {
        if (g.quantidade > 0) nextGoals[`assoc:${g.jogadorId}`] = g.quantidade;
      }
      for (const ga of initialEvent.golsAvulsos || []) {
        if (ga.quantidade > 0) nextGoals[`av:${ga.avulsoId}`] = ga.quantidade;
      }

      setTeamNames(nextNames);
      setChampionSlot(champKey);
      setEntries(nextEntries);
      setGoalCounts(nextGoals);
      setRawText('');
    } else {
      setRawText('');
      setDataIso(getTodayIsoLocal());
      setTipoDia('baba');
      setTitulo('Baba de Sábado');
      setTituloEdited(false);
      setPontosCampeao(String(capasConfig.baba));
      setPontosEdited(false);
      setObservacoes('');
      setTeamNames({ ...DEFAULT_SLOT_LABELS });
      setChampionSlot('A');
      setEntries([]);
      setGoalCounts({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialEvent]);

  const handleTipoChange = (next: 'baba' | 'quadrangular') => {
    setTipoDia(next);
    if (!tituloEdited) {
      setTitulo(next === 'quadrangular' ? 'Quadrangular de Sábado' : 'Baba de Sábado');
    }
    if (!pontosEdited) {
      setPontosCampeao(
        String(next === 'quadrangular' ? capasConfig.quadrangularCampeao : capasConfig.baba)
      );
    }
  };

  const runRecognition = (textToParse: string) => {
    setErrorMsg('');
    setSaveFeedback('');
    const trimmed = textToParse.trim();
    if (!trimmed) {
      setErrorMsg('Cole a lista dos times sorteados ou anexe um PDF antes de reconhecer.');
      return;
    }

    const res = parseBabaTeamsInput(trimmed, allAssociados);
    if (res.entries.length === 0) {
      setErrorMsg(
        'Não consegui identificar nomes de jogadores nesse texto. Confira se cada jogador está em uma linha ou separado por vírgula.'
      );
      return;
    }

    setEntries(res.entries);
    setTeamNames(res.teamNames);
    setGoalCounts({});
    setQuickAddUid(null);

    if (res.detectedQuadrangular && !tituloEdited) {
      setTipoDia('quadrangular');
      setTitulo('Quadrangular de Sábado');
      if (!pontosEdited) {
        setPontosCampeao(String(capasConfig.quadrangularCampeao));
      }
    }

    const matchedCount = res.entries.filter((e) => e.resolution.kind === 'matched').length;
    const pendingCount = res.entries.filter((e) => e.resolution.kind === 'pending').length;
    setParseFeedback(
      `${res.entries.length} jogador(es) lido(s): ${matchedCount} reconhecido(s) automaticamente` +
        (pendingCount > 0 ? ` e ${pendingCount} em "Não identificados".` : '.')
    );
  };

  const handleUploadPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPdfLoading(true);
    setErrorMsg('');
    setParseFeedback('');

    try {
      let extracted = '';
      try {
        extracted = await extractTextFromPdfFile(file);
      } catch {
        extracted = '';
      }

      // Fallback para PDFs escaneados sem camada de texto
      if (!extracted.trim()) {
        const dataBase64 = await fileToBase64(file);
        const resp = await fetch('/api/baba-rapido/extract-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'application/pdf',
            dataBase64,
          }),
        });
        const body = (await resp.json()) as { ok?: boolean; text?: string; message?: string };
        if (!resp.ok || !body.ok || !body.text) {
          throw new Error(
            body.message ||
              'O PDF não possui texto selecionável. Copie e cole os nomes na caixa de texto acima.'
          );
        }
        extracted = body.text;
      }

      setRawText(extracted);
      runRecognition(extracted);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao ler o PDF.';
      setErrorMsg(msg);
    } finally {
      setPdfLoading(false);
    }
  };

  const pendingEntries = useMemo(
    () => entries.filter((e) => e.resolution.kind === 'pending'),
    [entries]
  );

  const entriesByTeam = useMemo(() => {
    const grouped: Record<TeamSlotKey, ParsedPlayerEntry[]> = {
      A: [],
      B: [],
      C: [],
      D: [],
    };
    for (const ent of entries) {
      grouped[ent.teamSlot].push(ent);
    }
    return grouped;
  }, [entries]);

  const handleMoveEntry = (uid: string, toSlot: TeamSlotKey) => {
    setEntries((prev) => prev.map((e) => (e.uid === uid ? { ...e, teamSlot: toSlot } : e)));
  };

  const handleRemoveEntry = (uid: string) => {
    setEntries((prev) => prev.filter((e) => e.uid !== uid));
  };

  const handleLinkPendingToAssociado = (uid: string, associadoId: string) => {
    if (!associadoId) return;
    setEntries((prev) =>
      prev.map((e) =>
        e.uid === uid
          ? {
              ...e,
              resolution: {
                kind: 'matched',
                associadoId,
                matchReason: 'Vinculado manualmente',
              },
            }
          : e
      )
    );
    if (quickAddUid === uid) setQuickAddUid(null);
  };

  const handleMarkPendingAsAvulso = (uid: string) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.uid !== uid) return e;
        return {
          ...e,
          resolution: {
            kind: 'avulso',
            avulsoId: `av-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            nome: e.nomeExtraido,
          },
        };
      })
    );
    if (quickAddUid === uid) setQuickAddUid(null);
  };

  const handleMarkAllPendingAsAvulso = () => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.resolution.kind !== 'pending') return e;
        return {
          ...e,
          resolution: {
            kind: 'avulso',
            avulsoId: `av-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            nome: e.nomeExtraido,
          },
        };
      })
    );
    setQuickAddUid(null);
  };

  const openQuickCreate = (entry: ParsedPlayerEntry) => {
    setQuickAddUid(entry.uid);
    setQuickNome(entry.nomeExtraido);
    setQuickApelido(entry.nomeExtraido);
    setQuickPosicao(normalizePosicao(entry.posicaoInformada));
    setQuickOficial(false);
  };

  const handleConfirmQuickCreate = (uid: string) => {
    const cleanNome = quickNome.trim();
    if (!cleanNome) return;
    const newId = `assoc-baba-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const newAssoc: Associado = {
      id: newId,
      nome: cleanNome,
      apelido: quickApelido.trim() || cleanNome,
      telefone: '',
      email: '',
      posicao: quickPosicao,
      perfil: 'associado',
      ehAssociadoOficial: quickOficial,
      cargoDirecao: quickOficial ? undefined : 'Convidado Baba',
      ehGoleiro: quickPosicao === 'Goleiro',
      ehCapitao: false,
      status: 'ativo',
      aprovado: true,
      dataEntrada: dataIso || getTodayIsoLocal(),
      observacoes: 'Cadastro rápido via Importação dos 4 Times',
    };

    setDraftNewAssociados((prev) => [newAssoc, ...prev]);
    setEntries((prev) =>
      prev.map((e) =>
        e.uid === uid
          ? {
              ...e,
              posicaoInformada: quickPosicao,
              resolution: {
                kind: 'matched',
                associadoId: newId,
                matchReason: 'Novo cadastro',
              },
            }
          : e
      )
    );
    setQuickAddUid(null);
  };

  const handleAddManualPlayerToTeam = (slot: TeamSlotKey, associadoId: string) => {
    if (!associadoId) return;
    const assoc = associadoMap.get(associadoId);
    if (!assoc) return;

    // Se já está em outro time, move para o novo time; se já está no mesmo, ignora
    const existing = entries.find(
      (e) => e.resolution.kind === 'matched' && e.resolution.associadoId === associadoId
    );
    if (existing) {
      handleMoveEntry(existing.uid, slot);
      return;
    }

    setEntries((prev) => [
      ...prev,
      {
        uid: `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        rawLine: assoc.apelido || assoc.nome,
        nomeExtraido: assoc.apelido || assoc.nome,
        posicaoInformada:
          assoc.ehGoleiro || assoc.posicao === 'Goleiro' ? 'Goleiro' : undefined,
        teamSlot: slot,
        resolution: {
          kind: 'matched',
          associadoId,
          matchReason: 'Adicionado manualmente',
        },
      },
    ]);
  };

  const goalParticipants = useMemo(() => {
    const items: Array<{
      goalKey: string;
      displayName: string;
      teamSlot: TeamSlotKey;
      isAvulso: boolean;
      posicao?: string;
    }> = [];
    const seenKeys = new Set<string>();

    for (const ent of entries) {
      if (goalTeamFilter !== 'todos' && ent.teamSlot !== goalTeamFilter) continue;
      let goalKey = '';
      let displayName = ent.nomeExtraido;
      let isAvulso = false;

      if (ent.resolution.kind === 'matched') {
        goalKey = `assoc:${ent.resolution.associadoId}`;
        const a = associadoMap.get(ent.resolution.associadoId);
        displayName = a?.apelido || a?.nome || ent.nomeExtraido;
      } else if (ent.resolution.kind === 'avulso') {
        goalKey = `av:${ent.resolution.avulsoId}`;
        displayName = ent.resolution.nome;
        isAvulso = true;
      } else {
        // Pendente ainda sem vínculo: gera chave temporária usando uid (se salvar sem vincular vira avulso com esse uid)
        goalKey = `av:av-${ent.uid}`;
        displayName = ent.nomeExtraido;
        isAvulso = true;
      }

      if (seenKeys.has(goalKey)) continue;
      seenKeys.add(goalKey);

      const q = goalSearch.trim().toLowerCase();
      if (q && !displayName.toLowerCase().includes(q)) continue;

      items.push({
        goalKey,
        displayName,
        teamSlot: ent.teamSlot,
        isAvulso,
        posicao: ent.posicaoInformada,
      });
    }

    return items;
  }, [entries, goalTeamFilter, goalSearch, associadoMap]);

  const adjustGoal = (goalKey: string, delta: number) => {
    setGoalCounts((prev) => {
      const nextVal = Math.max(0, (prev[goalKey] || 0) + delta);
      if (nextVal === 0) {
        const copy = { ...prev };
        delete copy[goalKey];
        return copy;
      }
      return { ...prev, [goalKey]: nextVal };
    });
  };

  const totalGoalsDay = useMemo(
    () => Object.values(goalCounts).reduce((acc, n) => acc + (n || 0), 0),
    [goalCounts]
  );

  const goalsByTeam = useMemo(() => {
    const totals: Record<TeamSlotKey, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const ent of entries) {
      const key =
        ent.resolution.kind === 'matched'
          ? `assoc:${ent.resolution.associadoId}`
          : ent.resolution.kind === 'avulso'
          ? `av:${ent.resolution.avulsoId}`
          : `av:av-${ent.uid}`;
      totals[ent.teamSlot] += goalCounts[key] || 0;
    }
    return totals;
  }, [entries, goalCounts]);

  const handleSave = async () => {
    if (!isYuri || saving) return;
    if (entries.length === 0) {
      setErrorMsg('Adicione ou reconheça pelo menos os jogadores dos times antes de salvar.');
      return;
    }

    const activeSlotsPrecheck = TEAM_SLOT_KEYS.filter(
      (slot) => slot === championSlot || entries.some((e) => e.teamSlot === slot)
    );
    const reasons: string[] = [];
    for (const slot of activeSlotsPrecheck) {
      const label = (teamNames[slot] || DEFAULT_SLOT_LABELS[slot]).trim();
      if (resolveOfficialTeamIdByName(label)) {
        reasons.push(
          `"${label}" é um time do Campeonato — no Baba Rápido ele será salvo apenas no slot local (${slot}) sem alterar o campeonato.`
        );
      } else if (normalizeRosterName(label) !== normalizeRosterName(DEFAULT_SLOT_LABELS[slot])) {
        reasons.push(`Nome personalizado no slot ${slot}: "${label}".`);
      }
    }
    const pendingCount = entries.filter((e) => e.resolution.kind === 'pending').length;
    if (pendingCount > 0) {
      reasons.push(`${pendingCount} jogador(es) não identificado(s) serão salvos como Avulso do dia.`);
    }

    if (reasons.length > 0 && !confirmSaveOverride) {
      setPendingConfirmReasons(reasons);
      return;
    }

    setSaving(true);
    setErrorMsg('');
    setSaveFeedback('');
    setPendingConfirmReasons([]);

    try {
      // Qualquer pendente remanescente é convertido automaticamente para Avulso do dia para nunca travar o salvamento
      const normalizedEntries = entries.map((e) => {
        if (e.resolution.kind !== 'pending') return e;
        return {
          ...e,
          resolution: {
            kind: 'avulso' as const,
            avulsoId: `av-${e.uid}`,
            nome: e.nomeExtraido,
          },
        };
      });

      const activeSlots = TEAM_SLOT_KEYS.filter(
        (slot) =>
          slot === championSlot ||
          normalizedEntries.some((e) => e.teamSlot === slot)
      );

      const slotToTeamId: Record<TeamSlotKey, string> = {
        A: 'time-baba-a',
        B: 'time-baba-b',
        C: 'time-baba-c',
        D: 'time-baba-d',
      };

      const times: EventoPontuacaoTime[] = activeSlots.map((slot) => {
        const slotEntries = normalizedEntries.filter((e) => e.teamSlot === slot);
        const jogadorIds: string[] = [];
        const seenIds = new Set<string>();
        const avulsos: EventoPontuacaoAvulso[] = [];
        const posicoesPorJogador: Record<string, string> = {};

        for (const ent of slotEntries) {
          if (ent.resolution.kind === 'matched') {
            const pid = ent.resolution.associadoId;
            if (!seenIds.has(pid)) {
              seenIds.add(pid);
              jogadorIds.push(pid);
            }
            if (ent.posicaoInformada) {
              posicoesPorJogador[pid] = ent.posicaoInformada;
            }
          } else if (ent.resolution.kind === 'avulso') {
            avulsos.push({
              id: ent.resolution.avulsoId,
              nome: ent.resolution.nome,
              ...(ent.posicaoInformada ? { posicao: ent.posicaoInformada } : {}),
            });
          }
        }

        return {
          id: slotToTeamId[slot],
          nome: (teamNames[slot] || DEFAULT_SLOT_LABELS[slot]).trim() || DEFAULT_SLOT_LABELS[slot],
          jogadorIds,
          ...(avulsos.length > 0 ? { avulsos } : {}),
          ...(Object.keys(posicoesPorJogador).length > 0 ? { posicoesPorJogador } : {}),
        };
      });

      const gols: EventoPontuacaoGolItem[] = [];
      const golsAvulsos: EventoPontuacaoGolAvulsoItem[] = [];

      const avulsoNameMap = new Map<string, string>();
      for (const t of times) {
        for (const av of t.avulsos || []) {
          avulsoNameMap.set(av.id, av.nome);
        }
      }

      for (const [key, qtd] of Object.entries(goalCounts)) {
        const cleanQtd = Math.max(0, Math.trunc(Number(qtd) || 0));
        if (cleanQtd <= 0) continue;
        if (key.startsWith('assoc:')) {
          const jogadorId = key.slice('assoc:'.length);
          gols.push({ jogadorId, quantidade: cleanQtd });
        } else if (key.startsWith('av:')) {
          const avulsoId = key.slice('av:'.length);
          const nome = avulsoNameMap.get(avulsoId) || 'Avulso';
          golsAvulsos.push({ avulsoId, nome, quantidade: cleanQtd });
        }
      }

      const defaultPts =
        tipoDia === 'quadrangular' ? capasConfig.quadrangularCampeao : capasConfig.baba;
      const parsedPts = Math.max(0, Number(pontosCampeao.replace(',', '.')) || 0);

      const evento: EventoPontuacao = {
        id: initialEvent?.id || `ev-baba-${Date.now().toString(36)}`,
        data: dataIso || getTodayIsoLocal(),
        tipo: tipoDia,
        titulo:
          titulo.trim() ||
          (tipoDia === 'quadrangular' ? 'Quadrangular de Sábado' : 'Baba de Sábado'),
        times,
        campeaoTimeId: slotToTeamId[championSlot],
        ...(parsedPts !== defaultPts || typeof initialEvent?.pontosCustomCampeao === 'number'
          ? { pontosCustomCampeao: parsedPts }
          : {}),
        gols,
        ...(golsAvulsos.length > 0 ? { golsAvulsos } : {}),
        ...(observacoes.trim() ? { observacoes: observacoes.trim() } : {}),
      };

      const result = await onSaveDay({
        evento,
        novosAssociados: draftNewAssociados,
      });

      if (result.ok) {
        setSaveFeedback('Salvo e sincronizado com o Firestore ✔');
        setTimeout(() => {
          onClose();
        }, 700);
      } else {
        setSaveFeedback(
          result.error ||
            'Dia salvo no aparelho (sincronização pendente até conectar).'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar o dia.';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  if (!open || !isYuri) return null;

  const parsedPtsDisplay = Math.max(0, Number(pontosCampeao.replace(',', '.')) || 0);

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-5xl max-h-[94vh] overflow-y-auto shadow-2xl flex flex-col">
        {/* Cabeçalho fixo */}
        <div className="sticky top-0 z-20 px-4 sm:px-6 py-4 bg-white/95 dark:bg-[#0C2422]/95 backdrop-blur border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                {initialEvent
                  ? 'Editar Baba / 4 Times do Dia'
                  : 'Baba Rápido · Colar ou PDF (4 Times)'}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cole o sorteio ou PDF, resolva não identificados se houver, marque o campeão e lance os gols em segundos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* BLOCO 0: DATA, FORMATO (BABA vs QUADRANGULAR) E PONTOS DO DIA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Título do Dia
              </label>
              <input
                type="text"
                value={titulo}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  setTituloEdited(true);
                }}
                placeholder="Ex.: Quadrangular de Sábado"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div className="lg:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Data
              </label>
              <input
                type="date"
                value={dataIso}
                onChange={(e) => setDataIso(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div className="lg:col-span-3">
              <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Formato do Dia
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTipoChange('baba')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    tipoDia === 'baba'
                      ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                      : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                  }`}
                >
                  Baba
                </button>
                <button
                  type="button"
                  onClick={() => handleTipoChange('quadrangular')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    tipoDia === 'quadrangular'
                      ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                      : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                  }`}
                >
                  Quadrangular
                </button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Pts p/ Campeão
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={pontosCampeao}
                onChange={(e) => {
                  setPontosCampeao(e.target.value);
                  setPontosEdited(true);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-mono font-extrabold text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* BLOCO 1: ENTRADA RÁPIDA (COLAR TEXTO OU LER PDF) */}
          <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 p-4 space-y-3 bg-white dark:bg-[#0C2422]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>1. Colar Times Sorteados ou Anexar PDF</span>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawText(SAMPLE_TEXT);
                    runRecognition(SAMPLE_TEXT);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Preencher exemplo
                </button>

                <label className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[11px] font-extrabold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 cursor-pointer">
                  {pdfLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{pdfLoading ? 'Lendo PDF...' : 'Anexar / Ler PDF'}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={handleUploadPdf}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Cole aqui a relação dos times do outro app ou WhatsApp...\nExemplo:\nTime A\nAlan (Goleiro)\nAlex\nMarcos (Linha)\n\nTime B\nDinho\nBruno\nDavi...`}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => runRecognition(rawText)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Reconhecer Times e Jogadores</span>
                </button>
                {rawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText('');
                      setParseFeedback('');
                      setErrorMsg('');
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Limpar texto
                  </button>
                )}
              </div>

              {parseFeedback && (
                <span className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">
                  {parseFeedback}
                </span>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs font-bold text-red-600 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* BLOCO 2: NÃO IDENTIFICADOS (SOLICITAÇÃO / AJUSTE À PARTE SEM TRAVAR) */}
          {pendingEntries.length > 0 && (
            <div className="rounded-2xl border-2 border-amber-400/60 bg-amber-500/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>
                      Não identificados ({pendingEntries.length}) — ajuste rápido à parte
                    </span>
                  </h3>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                    Vincule a um cadastrado, cadastre rápido ou mantenha como avulso do dia (não trava o lançamento).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleMarkAllPendingAsAvulso}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/60 text-[11px] font-extrabold text-amber-800 dark:text-amber-200 cursor-pointer"
                >
                  Manter todos como Avulso do dia
                </button>
              </div>

              <div className="space-y-2.5">
                {pendingEntries.map((ent) => {
                  const isQuickOpen = quickAddUid === ent.uid;
                  const sugestoes =
                    ent.resolution.kind === 'pending'
                      ? ent.resolution.sugestoesIds
                          .map((id) => associadoMap.get(id))
                          .filter((a): a is Associado => Boolean(a))
                      : [];

                  return (
                    <div
                      key={ent.uid}
                      className="p-3 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/40 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#071716] font-mono text-[10px] font-extrabold text-slate-700 dark:text-slate-200">
                            {teamNames[ent.teamSlot]}
                          </span>
                          <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                            {ent.nomeExtraido}
                          </span>
                          {ent.posicaoInformada && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                              {ent.posicaoInformada}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              isQuickOpen ? setQuickAddUid(null) : openQuickCreate(ent)
                            }
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{isQuickOpen ? 'Fechar' : 'Cadastrar rápido'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMarkPendingAsAvulso(ent.uid)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Avulso do dia
                          </button>
                        </div>
                      </div>

                      {/* Sugestões 1 clique + select completo */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sugestoes.map((sug) => (
                          <button
                            key={sug.id}
                            type="button"
                            onClick={() => handleLinkPendingToAssociado(ent.uid, sug.id)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-700 dark:text-[#A3E635] cursor-pointer"
                          >
                            Vincular: {sug.apelido || sug.nome}
                          </button>
                        ))}

                        <select
                          value=""
                          onChange={(e) => handleLinkPendingToAssociado(ent.uid, e.target.value)}
                          className="min-h-[36px] flex-1 min-w-[200px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        >
                          <option value="">Ou vincular a outro cadastrado...</option>
                          {sortedAssociados.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.apelido && a.apelido !== a.nome
                                ? `${a.apelido} (${a.nome})`
                                : a.nome}
                            </option>
                          ))}
                        </select>
                      </div>

                      {isQuickOpen && (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716] border border-[#A3E635]/50 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              Nome
                            </label>
                            <input
                              type="text"
                              value={quickNome}
                              onChange={(e) => setQuickNome(e.target.value)}
                              className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              Apelido
                            </label>
                            <input
                              type="text"
                              value={quickApelido}
                              onChange={(e) => setQuickApelido(e.target.value)}
                              className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              Posição / Tipo
                            </label>
                            <div className="flex gap-1.5">
                              <select
                                value={quickPosicao}
                                onChange={(e) =>
                                  setQuickPosicao(e.target.value as Associado['posicao'])
                                }
                                className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                              >
                                <option value="Linha">Linha</option>
                                <option value="Goleiro">Goleiro</option>
                                <option value="Zagueiro">Zagueiro</option>
                                <option value="Lateral">Lateral</option>
                                <option value="Meio-campo">Meio-campo</option>
                                <option value="Atacante">Atacante</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => setQuickOficial((v) => !v)}
                                className={`min-h-[38px] px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                  quickOficial
                                    ? 'bg-[#A3E635]/20 border-[#A3E635] text-[#65A30D] dark:text-[#A3E635]'
                                    : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-500'
                                }`}
                              >
                                {quickOficial ? 'Oficial' : 'Convidado'}
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleConfirmQuickCreate(ent.uid)}
                            className="min-h-[38px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                          >
                            Criar e Vincular
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* BLOCO 3: OS 4 TIMES (TIME A, B, C, D) + CAMPEÃO DO DIA */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>2. Organizar 4 Times e Marcar Campeão do Dia</span>
              </h3>
              <span className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                Campeão atual: {teamNames[championSlot]} (+{parsedPtsDisplay} pt{parsedPtsDisplay === 1 ? '' : 's'}/atleta)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {TEAM_SLOT_KEYS.map((slot) => {
                const list = entriesByTeam[slot];
                const isChamp = championSlot === slot;
                return (
                  <div
                    key={slot}
                    className={`rounded-2xl p-3.5 space-y-3 border-2 transition-colors ${
                      isChamp
                        ? 'bg-[#A3E635]/10 border-[#A3E635]'
                        : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-[#071716] text-[#A3E635] font-mono text-xs font-extrabold flex items-center justify-center shrink-0">
                          {slot}
                        </span>
                        <input
                          type="text"
                          value={teamNames[slot]}
                          onChange={(e) =>
                            setTeamNames((prev) => ({ ...prev, [slot]: e.target.value }))
                          }
                          className="min-h-[36px] flex-1 min-w-0 px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-extrabold text-slate-900 dark:text-white"
                        />
                        <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">
                          ({list.length})
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setChampionSlot(slot)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                          isChamp
                            ? 'bg-[#A3E635] text-[#071716]'
                            : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 hover:border-[#A3E635]'
                        }`}
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>{isChamp ? 'Campeão' : 'Marcar Campeão'}</span>
                      </button>
                    </div>

                    {list.length === 0 ? (
                      <p className="text-[11px] text-slate-400 py-2 text-center border border-dashed border-slate-200 dark:border-emerald-900/40 rounded-xl">
                        Nenhum jogador neste time ainda.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {list.map((ent) => {
                          const assoc =
                            ent.resolution.kind === 'matched'
                              ? associadoMap.get(ent.resolution.associadoId)
                              : null;
                          const displayName =
                            assoc?.apelido || assoc?.nome || ent.nomeExtraido;
                          const isPending = ent.resolution.kind === 'pending';
                          const isAvulso = ent.resolution.kind === 'avulso';

                          return (
                            <div
                              key={ent.uid}
                              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                  {displayName}
                                </span>
                                {ent.posicaoInformada && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                                    {ent.posicaoInformada}
                                  </span>
                                )}
                                {isAvulso && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                                    Avulso
                                  </span>
                                )}
                                {isPending && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-800 dark:text-amber-200 text-[10px] font-bold">
                                    Não identif.
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {TEAM_SLOT_KEYS.map((dest) => (
                                  <button
                                    key={dest}
                                    type="button"
                                    onClick={() => handleMoveEntry(ent.uid, dest)}
                                    title={`Mover para Time ${dest}`}
                                    className={`w-7 h-7 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                                      ent.teamSlot === dest
                                        ? 'bg-[#A3E635] text-[#071716]'
                                        : 'bg-slate-100 dark:bg-[#071716] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                    }`}
                                  >
                                    {dest}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  aria-label="Remover jogador"
                                  onClick={() => handleRemoveEntry(ent.uid)}
                                  className="w-7 h-7 rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Adicionar atleta manualmente direto no card */}
                    <div className="pt-1">
                      <select
                        value=""
                        onChange={(e) => handleAddManualPlayerToTeam(slot, e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <option value="">+ Adicionar atleta ao {teamNames[slot]}...</option>
                        {sortedAssociados.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.apelido && a.apelido !== a.nome
                              ? `${a.apelido} (${a.nome})`
                              : a.nome}
                            {a.ehGoleiro || a.posicao === 'Goleiro' ? ' · Goleiro' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* BLOCO 4: LANÇADOR RÁPIDO DE GOLS DO DIA */}
          {entries.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  <span>3. Gols do Dia ({totalGoalsDay} no total)</span>
                </h3>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                  {TEAM_SLOT_KEYS.filter((s) => entriesByTeam[s].length > 0).map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#071716]"
                    >
                      {s}: {goalsByTeam[s]}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGoalTeamFilter('todos')}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
                      goalTeamFilter === 'todos'
                        ? 'bg-[#A3E635] text-[#071716]'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Todos
                  </button>
                  {TEAM_SLOT_KEYS.filter((s) => entriesByTeam[s].length > 0).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setGoalTeamFilter(s)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
                        goalTeamFilter === s
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {teamNames[s]}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={goalSearch}
                    onChange={(e) => setGoalSearch(e.target.value)}
                    placeholder="Filtrar jogador para lançar gol..."
                    className="w-full min-h-[36px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                {goalParticipants.map((gp) => {
                  const qtd = goalCounts[gp.goalKey] || 0;
                  return (
                    <div
                      key={gp.goalKey}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        qtd > 0
                          ? 'bg-amber-500/10 border-amber-400/60'
                          : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          {gp.displayName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Time {gp.teamSlot}
                          {gp.isAvulso ? ' · Avulso' : ''}
                          {gp.posicao ? ` · ${gp.posicao}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => adjustGoal(gp.goalKey, -1)}
                          className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-[#112E2B] font-extrabold text-sm cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-6 text-center font-mono font-extrabold text-sm tabular-nums">
                          {qtd}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustGoal(gp.goalKey, 1)}
                          className="w-9 h-9 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-extrabold text-sm inline-flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Observação rápida opcional */}
          <div>
            <input
              type="text"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Observação do dia (opcional — ex.: Baba disputado na Chácara Alegria)"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs"
            />
          </div>
        </div>

        {/* Rodapé fixo de salvamento */}
        <div className="sticky bottom-0 z-20 px-4 sm:px-6 py-3.5 bg-white/95 dark:bg-[#0C2422]/95 backdrop-blur border-t border-slate-200 dark:border-emerald-900/60 space-y-2.5">
          {pendingConfirmReasons.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/50 text-xs space-y-2">
              <p className="font-extrabold text-amber-800 dark:text-amber-200">
                Confirme os itens abaixo antes de salvar o Baba do dia:
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-900 dark:text-amber-100">
                {pendingConfirmReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmSaveOverride(true);
                    setPendingConfirmReasons([]);
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                >
                  Confirmar e liberar salvamento
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirmReasons([])}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 font-semibold cursor-pointer"
                >
                  Revisar
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>
                  {entries.length} atleta(s) · Campeão: {teamNames[championSlot]} (+{parsedPtsDisplay}{' '}
                  pt{parsedPtsDisplay === 1 ? '' : 's'}) · {totalGoalsDay} gol(s)
                </span>
              </p>
              {pendingEntries.length > 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300">
                  {pendingEntries.length} nome(s) não identificado(s) pendentes de confirmação.
                </p>
              )}
              {saveFeedback && (
                <p className="text-[11px] font-extrabold text-[#65A30D] dark:text-[#A3E635] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{saveFeedback}</span>
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving || entries.length === 0}
                onClick={handleSave}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>
                  {saving
                    ? 'Salvando...'
                    : confirmSaveOverride
                    ? 'Salvar Dia Confirmado'
                    : 'Salvar Dia e Sincronizar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
