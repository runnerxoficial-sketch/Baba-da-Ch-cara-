import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Associado,
  EleitorExtraRodada,
  Jogo,
  JogoEvento,
  LinhaEscalacaoItem,
  NivelAcesso,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoCapitaoRodada,
  ZonaCampo,
} from '../types/club';
import {
  ADMIN_NOME,
  getCapitaesObrigatoriosDosTimes,
  normalizarCelular,
  SENHA_PADRAO_UNICA,
  verificarSenhaUnica,
} from '../utils/phoneAuth';
import {
  calcularResultadoSelecaoLivre,
  getJogadoresQueAtuaramNaRodada,
  obterPlacarEfetivoJogo,
} from '../utils/tournamentEngine';
import { SelecaoRodadaSvg } from './SelecaoRodadaSvg';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

const PRESIDENTE_ID = 'assoc-of-01';

export interface StandaloneVoterContext {
  rodada: number;
  token: string;
  eleitorId: string;
  nome: string;
  tipo: 'capitao' | 'presidente' | 'convidado';
  ehAssociado?: boolean;
  associadoId?: string;
}

interface VotacaoCapitaesTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  isYuri: boolean;
  times: TimeCampeonato[];
  jogos: Jogo[];
  associados: Associado[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  selecaoPrazos: Record<number, VotacaoPrazoConfig>;
  eleitoresExtras: EleitorExtraRodada[];
  eleitoresTokens: Record<string, string>;
  mostrarVotosIndividuaisPorRodada: Record<number, boolean>;
  standaloneVoter?: StandaloneVoterContext | null;
  onSubmitVotoCapitao: (voto: VotoCapitaoRodada) => void;
  onUpdateSelecaoPrazo: (rodada: number, next: VotacaoPrazoConfig) => void;
  onAddEleitorExtra: (extra: Omit<EleitorExtraRodada, 'id' | 'token' | 'criadoEm'>) => void;
  onRemoveEleitorExtra: (extraId: string, deleteVote: boolean) => void;
  onToggleMostrarVotosIndividuais: (rodada: number, show: boolean) => void;
  onRevealRodada: (revelacao: RevelacaoRodada) => void;
  onHideRevealRodada: (rodada: number) => void;
  onSelectAssociado: (associado: Associado) => void;
  onOpenSelecaoOficial?: (rodada: number) => void;
}

type ZoneTarget = 'GOL' | 'ATA' | 'MEI' | 'ZAG';

const ZONES_LINHA: Array<{ id: 'ATA' | 'MEI' | 'ZAG'; label: string; badge: string }> = [
  { id: 'ATA', label: 'Ataque (ATA)', badge: 'ATA' },
  { id: 'MEI', label: 'Meio-campo (MEI)', badge: 'MEI' },
  { id: 'ZAG', label: 'Defesa (ZAG)', badge: 'ZAG' },
];

export function VotacaoCapitaesTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  times,
  jogos,
  associados,
  sumulas,
  eventos,
  votosCapitaes,
  revelacoesRodada,
  selecaoPrazos,
  eleitoresExtras,
  eleitoresTokens,
  mostrarVotosIndividuaisPorRodada,
  standaloneVoter = null,
  onSubmitVotoCapitao,
  onUpdateSelecaoPrazo,
  onAddEleitorExtra,
  onRemoveEleitorExtra,
  onToggleMostrarVotosIndividuais,
  onRevealRodada,
  onHideRevealRodada,
  onSelectAssociado,
  onOpenSelecaoOficial,
}: VotacaoCapitaesTabProps) {
  const isStandalone = Boolean(standaloneVoter);
  const [selectedRodada, setSelectedRodada] = useState<number>(standaloneVoter?.rodada || 1);
  const activeRodada = standaloneVoter ? standaloneVoter.rodada : selectedRodada;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const associadoMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);

  const mandatoryCaptains = useMemo(
    () => getCapitaesObrigatoriosDosTimes(times, associados),
    [times, associados]
  );
  const captainIdSet = useMemo(
    () => new Set(mandatoryCaptains.map((c) => c.associado.id)),
    [mandatoryCaptains]
  );

  const presidentAssoc = useMemo(
    () => associadoMap.get(PRESIDENTE_ID) ?? null,
    [associadoMap]
  );
  const isPresidentCaptain = captainIdSet.has(PRESIDENTE_ID);
  const presidentCaptainTeam = useMemo(
    () => mandatoryCaptains.find((c) => c.associado.id === PRESIDENTE_ID)?.time ?? null,
    [mandatoryCaptains]
  );

  // Lista unificada de eleitores automáticos (5 Capitães + Presidente como UM único voto)
  const automaticVoters = useMemo(() => {
    const list: Array<{
      eleitorId: string;
      associado: Associado;
      time?: TimeCampeonato;
      isCapitao: boolean;
      isPresidente: boolean;
    }> = [];

    if (!isPresidentCaptain && presidentAssoc) {
      list.push({
        eleitorId: `pres_${PRESIDENTE_ID}`,
        associado: presidentAssoc,
        time: presidentAssoc.timeId ? teamMap.get(presidentAssoc.timeId) : undefined,
        isCapitao: false,
        isPresidente: true,
      });
    }

    for (const item of mandatoryCaptains) {
      list.push({
        eleitorId: `cap_${item.associado.id}`,
        associado: item.associado,
        time: item.time,
        isCapitao: true,
        isPresidente: item.associado.id === PRESIDENTE_ID,
      });
    }

    return list;
  }, [isPresidentCaptain, presidentAssoc, mandatoryCaptains, teamMap]);

  const roundExtras = useMemo(
    () => eleitoresExtras.filter((e) => e.rodada === activeRodada),
    [eleitoresExtras, activeRodada]
  );

  const roundVotes = useMemo(
    () => votosCapitaes.filter((v) => v.rodada === activeRodada),
    [votosCapitaes, activeRodada]
  );

  const presidentVote = useMemo(
    () =>
      roundVotes.find(
        (v) =>
          v.capitaoAssociadoId === PRESIDENTE_ID ||
          v.eleitorId === `cap_${PRESIDENTE_ID}` ||
          v.eleitorId === `pres_${PRESIDENTE_ID}`
      ) ?? null,
    [roundVotes]
  );

  const currentPrazo: VotacaoPrazoConfig = selecaoPrazos[activeRodada] || {
    encerraEm: null,
    encerrada: false,
  };
  const statusPrazo = getStatusPrazoVotacao(currentPrazo, nowMs);

  // Lista combinada de eleitores que podem acessar cédula via login no app
  const eligibleInAppVoters = useMemo(() => {
    const list: Array<{
      eleitorId: string;
      associadoId: string;
      nome: string;
      subtitulo: string;
      tipo: 'capitao' | 'presidente' | 'convidado';
      timeId: string;
      isPresidente?: boolean;
      isCapitao?: boolean;
    }> = [];

    for (const item of automaticVoters) {
      const subtitulo =
        item.isPresidente && item.isCapitao && item.time
          ? `Presidente · Capitão · ${item.time.nomeTime}`
          : item.isPresidente
          ? 'Presidente · Eleitor automático'
          : `Capitão · ${item.time?.nomeTime || 'Time'}`;

      list.push({
        eleitorId: item.eleitorId,
        associadoId: item.associado.id,
        nome: item.associado.apelido || item.associado.nome || ADMIN_NOME,
        subtitulo,
        tipo: item.isCapitao ? 'capitao' : 'presidente',
        timeId: item.time?.id || item.associado.timeId || '',
        isPresidente: item.isPresidente,
        isCapitao: item.isCapitao,
      });
    }

    for (const ex of roundExtras) {
      if (
        ex.associadoId &&
        !captainIdSet.has(ex.associadoId) &&
        ex.associadoId !== PRESIDENTE_ID
      ) {
        const assoc = associadoMap.get(ex.associadoId);
        if (assoc) {
          list.push({
            eleitorId: ex.id,
            associadoId: assoc.id,
            nome: assoc.apelido || assoc.nome,
            subtitulo: 'Convidado • só melhor jogador',
            tipo: 'convidado',
            timeId: assoc.timeId || '',
          });
        }
      }
    }

    return list;
  }, [automaticVoters, roundExtras, captainIdSet, associadoMap]);

  // Identificação automática quando usuário logado é um dos eleitores da rodada
  const autoLoggedVoter = useMemo(() => {
    if (standaloneVoter) {
      const normalizedTipo =
        (standaloneVoter.tipo as string) === 'associado' ? 'convidado' : standaloneVoter.tipo;
      return {
        eleitorId: standaloneVoter.eleitorId,
        associadoId: standaloneVoter.associadoId || standaloneVoter.eleitorId,
        nome: standaloneVoter.nome,
        tipo: normalizedTipo,
        timeId: standaloneVoter.associadoId
          ? associadoMap.get(standaloneVoter.associadoId)?.timeId || ''
          : '',
        isPresidente: standaloneVoter.associadoId === PRESIDENTE_ID,
      };
    }
    if (isYuri) {
      const matchPres = eligibleInAppVoters.find((v) => v.associadoId === PRESIDENTE_ID);
      if (matchPres) return matchPres;
      return {
        eleitorId: isPresidentCaptain ? `cap_${PRESIDENTE_ID}` : `pres_${PRESIDENTE_ID}`,
        associadoId: PRESIDENTE_ID,
        nome: loggedAssociado?.apelido || loggedAssociado?.nome || ADMIN_NOME,
        subtitulo: isPresidentCaptain
          ? `Presidente · Capitão · ${presidentCaptainTeam?.nomeTime || ''}`
          : 'Presidente · Eleitor automático',
        tipo: isPresidentCaptain ? ('capitao' as const) : ('presidente' as const),
        timeId: presidentCaptainTeam?.id || loggedAssociado?.timeId || '',
        isPresidente: true,
        isCapitao: isPresidentCaptain,
      };
    }
    if (!loggedAssociado) return null;
    const match = eligibleInAppVoters.find((v) => v.associadoId === loggedAssociado.id);
    if (!match) return null;
    return match;
  }, [
    standaloneVoter,
    isYuri,
    loggedAssociado,
    eligibleInAppVoters,
    associadoMap,
    isPresidentCaptain,
    presidentCaptainTeam,
  ]);

  const [verifiedVoterId, setVerifiedVoterId] = useState<string | null>(null);
  const [selectedVoterLogin, setSelectedVoterLogin] = useState<string>(
    () => eligibleInAppVoters[0]?.associadoId || ''
  );
  const [voterPassword, setVoterPassword] = useState('');
  const [voterAuthError, setVoterAuthError] = useState('');
  const [checkingAuth, setCheckingAuth] = useState(false);

  useEffect(() => {
    if (
      eligibleInAppVoters.length > 0 &&
      !eligibleInAppVoters.some((v) => v.associadoId === selectedVoterLogin)
    ) {
      setSelectedVoterLogin(eligibleInAppVoters[0].associadoId);
    }
  }, [eligibleInAppVoters, selectedVoterLogin]);

  const activeVoter = useMemo(() => {
    if (autoLoggedVoter) return autoLoggedVoter;
    if (!verifiedVoterId) return null;
    return eligibleInAppVoters.find((v) => v.associadoId === verifiedVoterId) ?? null;
  }, [autoLoggedVoter, verifiedVoterId, eligibleInAppVoters]);

  const [showPresidentBallot, setShowPresidentBallot] = useState(false);
  const ballotSectionRef = useRef<HTMLDivElement | null>(null);

  const openPresidentBallot = () => {
    setShowPresidentBallot(true);
    window.setTimeout(() => {
      ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Estado da Cédula Livre (1 Goleiro + 6 Linha sem min/max por setor + ★ Melhor Jogador entre os 7)
  const [goleiroId, setGoleiroId] = useState<string | null>(null);
  const [linhaEscalacao, setLinhaEscalacao] = useState<LinhaEscalacaoItem[]>([]);
  const [melhorJogadorId, setMelhorJogadorId] = useState<string | null>(null);
  const [activeZone, setActiveZone] = useState<ZoneTarget>('GOL');
  const [selectedBenchPlayerId, setSelectedBenchPlayerId] = useState<string | null>(null);
  const [benchTeamFilter, setBenchTeamFilter] = useState<string>('todos');
  const [benchSearch, setBenchSearch] = useState('');
  const [draggingPlayerId, setDraggingPlayerId] = useState<string | null>(null);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');

  // Controles de Yuri (fechamento com pendentes, convidar eleitor, remover eleitor com voto, etc.)
  const [confirmClosePending, setConfirmClosePending] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteTab, setInviteTab] = useState<'associado' | 'convidado'>('associado');
  const [inviteSearch, setInviteSearch] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [pendingRemoveExtra, setPendingRemoveExtra] = useState<EleitorExtraRodada | null>(null);
  const [copiedTokenKey, setCopiedTokenKey] = useState<string | null>(null);
  const [revealObsDraft, setRevealObsDraft] = useState('');

  const existingVoteForActiveVoter = useMemo(() => {
    if (!activeVoter) return null;
    return (
      roundVotes.find(
        (v) =>
          v.eleitorId === activeVoter.eleitorId ||
          (activeVoter.associadoId && v.capitaoAssociadoId === activeVoter.associadoId) ||
          (activeVoter.associadoId === PRESIDENTE_ID &&
            (v.eleitorId === `cap_${PRESIDENTE_ID}` ||
              v.eleitorId === `pres_${PRESIDENTE_ID}`))
      ) ?? null
    );
  }, [roundVotes, activeVoter]);

  const isGuestVoter =
    activeVoter?.tipo === 'convidado' || (activeVoter?.tipo as string | undefined) === 'associado';

  const [guestSearch, setGuestSearch] = useState('');

  // Carrega voto prévio ao trocar rodada/eleitor
  useEffect(() => {
    setSubmitError('');
    setSubmitMessage('');
    if (existingVoteForActiveVoter) {
      setGoleiroId(existingVoteForActiveVoter.goleiroId || null);
      const rawLinhaIds = Array.isArray(existingVoteForActiveVoter.linhaIds)
        ? existingVoteForActiveVoter.linhaIds
        : [];
      const items: LinhaEscalacaoItem[] =
        existingVoteForActiveVoter.linhaEscalacao &&
        existingVoteForActiveVoter.linhaEscalacao.length > 0
          ? existingVoteForActiveVoter.linhaEscalacao
          : rawLinhaIds.slice(0, 6).map((id, idx) => ({
              associadoId: id,
              zona: idx < 2 ? 'ZAG' : idx < 4 ? 'MEI' : 'ATA',
            }));
      setLinhaEscalacao(items.slice(0, 6));
      setMelhorJogadorId(existingVoteForActiveVoter.melhorJogadorId || null);
    } else {
      setGoleiroId(null);
      setLinhaEscalacao([]);
      setMelhorJogadorId(null);
    }
  }, [activeRodada, activeVoter?.eleitorId, existingVoteForActiveVoter]);

  const fiveTeamIds = useMemo(() => new Set(times.slice(0, 5).map((t) => t.id)), [times]);
  const eligiblePlayers = useMemo(
    () =>
      associados
        .filter((a) => a.timeId && fiveTeamIds.has(a.timeId))
        .sort((a, b) => {
          if (a.timeId !== b.timeId) return (a.timeId || '').localeCompare(b.timeId || '');
          return (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99);
        }),
    [associados, fiveTeamIds]
  );

  const jogadoresDoDia = useMemo(
    () =>
      getJogadoresQueAtuaramNaRodada({
        rodada: activeRodada,
        jogos,
        sumulas,
        eventos,
        associados,
        times,
      }),
    [activeRodada, jogos, sumulas, eventos, associados, times]
  );

  const filteredGuestPlayers = useMemo(() => {
    const q = guestSearch.trim().toLowerCase();
    return jogadoresDoDia.jogadores.filter((p) => {
      if (!q) return true;
      const apelido = (p.apelido || p.nome).toLowerCase();
      const teamName = (teamMap.get(p.timeId || '')?.nomeTime || '').toLowerCase();
      const teamSigla = (teamMap.get(p.timeId || '')?.sigla || '').toLowerCase();
      const num = String(p.numeroCamisa ?? '');
      return (
        apelido.includes(q) ||
        p.nome.toLowerCase().includes(q) ||
        teamName.includes(q) ||
        teamSigla.includes(q) ||
        num.includes(q)
      );
    });
  }, [jogadoresDoDia.jogadores, guestSearch, teamMap]);

  const filteredBenchPlayers = useMemo(() => {
    const q = benchSearch.trim().toLowerCase();
    return eligiblePlayers.filter((p) => {
      if (benchTeamFilter !== 'todos' && p.timeId !== benchTeamFilter) return false;
      if (!q) return true;
      const nome = (p.apelido || p.nome).toLowerCase();
      const num = String(p.numeroCamisa ?? '');
      return nome.includes(q) || p.nome.toLowerCase().includes(q) || num.includes(q);
    });
  }, [eligiblePlayers, benchTeamFilter, benchSearch]);

  const roundGames = useMemo(
    () => jogos.filter((j) => j.rodada === activeRodada),
    [jogos, activeRodada]
  );

  const selectedPlayerSet = useMemo(() => {
    const s = new Set<string>();
    if (goleiroId) s.add(goleiroId);
    for (const item of linhaEscalacao) s.add(item.associadoId);
    return s;
  }, [goleiroId, linhaEscalacao]);

  const isBallotComplete =
    Boolean(goleiroId) &&
    linhaEscalacao.length === 6 &&
    selectedPlayerSet.size === 7 &&
    Boolean(melhorJogadorId) &&
    Boolean(melhorJogadorId && selectedPlayerSet.has(melhorJogadorId));

  // Remoção limpa: se remover quem estava com ★, desmarca a estrela
  const removePlayerFromPitch = (playerId: string) => {
    setSubmitError('');
    setSubmitMessage('');
    if (goleiroId === playerId) {
      setGoleiroId(null);
    }
    setLinhaEscalacao((prev) => prev.filter((item) => item.associadoId !== playerId));
    if (melhorJogadorId === playerId) {
      setMelhorJogadorId(null);
    }
  };

  const assignPlayerToZone = (playerId: string, zone: ZoneTarget) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    setSubmitError('');
    setSubmitMessage('');

    if (zone === 'GOL') {
      const displacedGk = goleiroId && goleiroId !== playerId ? goleiroId : null;
      if (displacedGk && melhorJogadorId === displacedGk) {
        setMelhorJogadorId(null);
      }
      setLinhaEscalacao((prev) => prev.filter((item) => item.associadoId !== playerId));
      setGoleiroId(playerId);
      setSelectedBenchPlayerId(null);
      if (linhaEscalacao.length < 6) {
        setActiveZone('ATA');
      }
      return;
    }

    // Mover/adicionar para zona de linha (ZAG, MEI, ATA) sem mínimo/máximo por setor
    const alreadyInLine = linhaEscalacao.some((item) => item.associadoId === playerId);
    if (!alreadyInLine && linhaEscalacao.length >= 6) {
      setSubmitError(
        'Você já escalou 6 jogadores de linha. Remova um atleta (×) no campinho antes de adicionar outro.'
      );
      return;
    }

    if (goleiroId === playerId) {
      setGoleiroId(null);
    }

    setLinhaEscalacao((prev) => {
      const filtered = prev.filter((item) => item.associadoId !== playerId);
      return [...filtered, { associadoId: playerId, zona: zone }];
    });
    setSelectedBenchPlayerId(null);
  };

  const handleBenchPlayerTap = (playerId: string) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    if (activeZone) {
      assignPlayerToZone(playerId, activeZone);
      return;
    }
    setSelectedBenchPlayerId((prev) => (prev === playerId ? null : playerId));
  };

  const handleZoneTap = (zone: ZoneTarget) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    if (selectedBenchPlayerId) {
      assignPlayerToZone(selectedBenchPlayerId, zone);
      return;
    }
    setActiveZone(zone);
  };

  const handleDragStart = (e: DragEvent, playerId: string) => {
    e.dataTransfer.setData('text/plain', playerId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingPlayerId(playerId);
  };

  const handleDropOnZone = (e: DragEvent, zone: ZoneTarget) => {
    e.preventDefault();
    const pid = e.dataTransfer.getData('text/plain') || draggingPlayerId;
    setDraggingPlayerId(null);
    if (!pid || !statusPrazo.aberta || !activeVoter) return;
    assignPlayerToZone(pid, zone);
  };

  const handleAuthenticateVoter = async () => {
    setVoterAuthError('');
    const target = eligibleInAppVoters.find((v) => v.associadoId === selectedVoterLogin);
    if (!target) {
      setVoterAuthError('Selecione um eleitor autorizado.');
      return;
    }
    const assoc = associadoMap.get(target.associadoId);
    setCheckingAuth(true);
    try {
      const ok = await verificarSenhaUnica(voterPassword, assoc?.senhaHash);
      if (!ok) {
        setVoterAuthError(`Senha inválida. Use a senha padrão (${SENHA_PADRAO_UNICA}).`);
        return;
      }
      setVerifiedVoterId(target.associadoId);
      setVoterPassword('');
    } finally {
      setCheckingAuth(false);
    }
  };

  const handleSubmitVote = () => {
    setSubmitError('');
    setSubmitMessage('');
    if (!activeVoter) {
      setSubmitError('Identifique-se antes de enviar seu voto.');
      return;
    }
    if (!statusPrazo.aberta) {
      setSubmitError('A votação desta rodada está encerrada.');
      return;
    }

    if (isGuestVoter) {
      if (!melhorJogadorId) {
        setSubmitError('Toque em um jogador da lista para escolher o Melhor Jogador do dia.');
        return;
      }
      if (jogadoresDoDia.ids.length > 0 && !jogadoresDoDia.ids.includes(melhorJogadorId)) {
        setSubmitError('Escolha um jogador que atuou nesta rodada.');
        return;
      }

      const votoConvidado: VotoCapitaoRodada = {
        id: `voto-sel-r${activeRodada}-${activeVoter.eleitorId}`,
        rodada: activeRodada,
        capitaoAssociadoId: activeVoter.associadoId || activeVoter.eleitorId,
        eleitorId: activeVoter.eleitorId,
        eleitorNome: activeVoter.nome,
        eleitorTipo: 'convidado',
        timeId: activeVoter.timeId || '',
        melhorJogadorId,
        enviadoEm: new Date().toISOString(),
      };

      onSubmitVotoCapitao(votoConvidado);
      const horaAgora = new Date(votoConvidado.enviadoEm).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSubmitMessage(
        isStandalone
          ? `Voto no Melhor Jogador registrado (${horaAgora})! Você pode alterar por este mesmo link até o fim do prazo.`
          : `Voto no Melhor Jogador registrado (${horaAgora})!`
      );
      return;
    }

    if (!goleiroId || linhaEscalacao.length !== 6 || selectedPlayerSet.size !== 7) {
      setSubmitError('Escale exatamente 1 Goleiro e 6 Jogadores de Linha únicos no campinho.');
      return;
    }
    if (!melhorJogadorId || !selectedPlayerSet.has(melhorJogadorId)) {
      setSubmitError(
        'Marque a estrela (★) em 1 dos 7 jogadores do campinho para escolher o Melhor Jogador da Rodada.'
      );
      return;
    }

    const voto: VotoCapitaoRodada = {
      id: `voto-sel-r${activeRodada}-${activeVoter.eleitorId}`,
      rodada: activeRodada,
      capitaoAssociadoId: activeVoter.associadoId || activeVoter.eleitorId,
      eleitorId: activeVoter.eleitorId,
      eleitorNome: activeVoter.nome,
      eleitorTipo: activeVoter.tipo === 'presidente' ? 'presidente' : 'capitao',
      timeId: activeVoter.timeId || '',
      melhorJogadorId,
      goleiroId,
      linhaIds: linhaEscalacao.map((item) => item.associadoId),
      linhaEscalacao,
      enviadoEm: new Date().toISOString(),
    };

    onSubmitVotoCapitao(voto);
    const horaAgora = new Date(voto.enviadoEm).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setSubmitMessage(
      isStandalone
        ? 'Voto registrado! Você pode alterá-lo por este mesmo link até o encerramento do prazo.'
        : isYuri
        ? `Você votou · ${horaAgora}! Você pode alterar seu voto até o fim do prazo.`
        : 'Voto enviado com sucesso! O resultado final ficará visível após o encerramento da votação.'
    );
  };

  // Apuração da rodada
  const resultadoLivre = useMemo(
    () =>
      calcularResultadoSelecaoLivre({
        rodada: activeRodada,
        votos: roundVotes,
        associados,
        jogos,
        eventos,
        sumulas,
      }),
    [activeRodada, roundVotes, associados, jogos, eventos, sumulas]
  );

  const currentReveal = useMemo(
    () => revelacoesRodada.find((r) => r.rodada === activeRodada) ?? null,
    [revelacoesRodada, activeRodada]
  );

  const handlePublishReveal = () => {
    if (
      !isYuri ||
      !resultadoLivre.goleiroId ||
      resultadoLivre.linhaIds.length !== 6 ||
      !resultadoLivre.melhorJogadorId
    ) {
      return;
    }
    onRevealRodada({
      rodada: activeRodada,
      revelada: true,
      reveladaEm: new Date().toISOString(),
      melhorJogadorId: resultadoLivre.melhorJogadorId,
      goleiroId: resultadoLivre.goleiroId,
      linhaIds: resultadoLivre.linhaIds,
      linhaEscalacao: resultadoLivre.linhaEscalacao,
      melhorJogadorVotos: resultadoLivre.melhorJogadorVotos,
      votosPorJogador: resultadoLivre.votosPorJogador,
      observacao: revealObsDraft.trim() || undefined,
    });
  };

  // Capitães pendentes nesta rodada
  const pendingCaptains = useMemo(
    () =>
      mandatoryCaptains.filter(
        (cap) =>
          !roundVotes.some(
            (v) =>
              v.eleitorId === `cap_${cap.associado.id}` ||
              v.capitaoAssociadoId === cap.associado.id
          )
      ),
    [mandatoryCaptains, roundVotes]
  );

  const getVoterToken = (eleitorId: string, fallbackToken?: string): string => {
    const key = `r${activeRodada}_${eleitorId}`;
    return eleitoresTokens[key] || fallbackToken || '';
  };

  const buildVoterLink = (token: string): string => {
    if (typeof window === 'undefined' || !token) return '';
    return `${window.location.origin}/?votarRodada=${activeRodada}&token=${encodeURIComponent(
      token
    )}`;
  };

  const copyLink = async (key: string, url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTokenKey(key);
      window.setTimeout(() => setCopiedTokenKey(null), 2200);
    } catch {
      // ignore
    }
  };

  const buildWhatsAppShareUrl = (
    nome: string,
    telefone: string | undefined,
    url: string,
    isReminder: boolean,
    isGuest = false
  ) => {
    const cleanPhone = normalizarCelular(telefone || '');
    const msg = isGuest
      ? isReminder
        ? `Fala ${nome}! Você foi convidado para escolher o melhor jogador do dia na ${activeRodada}ª Rodada do Baba da Chácara. Vote direto por este link: ${url}`
        : `Fala ${nome}! Você foi convidado para escolher o melhor jogador do dia na ${activeRodada}ª Rodada do Baba da Chácara. Acesse seu link individual (sem login): ${url}`
      : isReminder
      ? `Fala ${nome}! Ainda falta o seu voto na Seleção da ${activeRodada}ª Rodada do Baba da Chácara. Vote direto por este link: ${url}`
      : `Fala ${nome}! Segue seu link individual (sem login) para votar na Seleção da ${activeRodada}ª Rodada do Baba da Chácara: ${url}`;
    const encoded = encodeURIComponent(msg);
    if (cleanPhone.length >= 10) {
      const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
      return `https://wa.me/${fullPhone}?text=${encoded}`;
    }
    return `https://wa.me/?text=${encoded}`;
  };

  const showIndividualVotes = Boolean(mostrarVotosIndividuaisPorRodada[activeRodada]);
  const isFinalResultRevealed = !statusPrazo.aberta || Boolean(currentReveal?.revelada);

  const canCurrentUserSeeResult =
    isYuri ||
    Boolean(currentReveal?.revelada) ||
    (!statusPrazo.aberta && roundVotes.length > 0);

  const revealForDisplay: RevelacaoRodada | null = useMemo(() => {
    if (currentReveal?.revelada) return currentReveal;
    if (
      resultadoLivre.melhorJogadorId ||
      (resultadoLivre.goleiroId && resultadoLivre.linhaIds.length === 6)
    ) {
      return {
        rodada: activeRodada,
        revelada: !statusPrazo.aberta,
        reveladaEm: currentPrazo.encerraEm || new Date().toISOString(),
        melhorJogadorId: resultadoLivre.melhorJogadorId,
        goleiroId: resultadoLivre.goleiroId,
        linhaIds: resultadoLivre.linhaIds,
        linhaEscalacao: resultadoLivre.linhaEscalacao,
        melhorJogadorVotos: resultadoLivre.melhorJogadorVotos,
        votosPorJogador: resultadoLivre.votosPorJogador,
      };
    }
    return null;
  }, [currentReveal, resultadoLivre, activeRodada, statusPrazo.aberta, currentPrazo.encerraEm]);

  const inviteAssocCandidates = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return associados
      .filter((a) => {
        if (!q) return true;
        return (
          a.nome.toLowerCase().includes(q) ||
          (a.apelido || '').toLowerCase().includes(q) ||
          (teamMap.get(a.timeId || '')?.nomeTime || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome));
  }, [associados, inviteSearch, teamMap]);

  const renderPitchCard = (playerId: string, currentZona: ZonaCampo) => {
    const assoc = associadoMap.get(playerId);
    if (!assoc) return null;
    const team = assoc.timeId ? teamMap.get(assoc.timeId) : undefined;
    const isStarred = melhorJogadorId === playerId;
    const isCaptain = Boolean(assoc.ehCapitao || captainIdSet.has(assoc.id));

    return (
      <div
        key={playerId}
        draggable={statusPrazo.aberta && Boolean(activeVoter)}
        onDragStart={(e) => handleDragStart(e, playerId)}
        onClick={(e) => e.stopPropagation()}
        className={`relative rounded-xl p-2 bg-[#071716]/95 border-2 transition-all flex flex-col gap-1.5 min-w-[116px] max-w-[165px] ${
          isStarred ? 'border-amber-400 shadow-lg shadow-amber-400/15' : 'border-white/35'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            disabled={!statusPrazo.aberta || !activeVoter}
            onClick={() =>
              setMelhorJogadorId((prev) => (prev === playerId ? null : playerId))
            }
            title="Marcar como Melhor Jogador da Rodada"
            className={`min-h-[26px] px-1.5 rounded-lg inline-flex items-center gap-1 text-[10px] font-extrabold cursor-pointer ${
              isStarred
                ? 'bg-amber-400 text-slate-950'
                : 'bg-[#112E2B] text-slate-300 hover:text-amber-300'
            }`}
          >
            <Star className={`w-3 h-3 ${isStarred ? 'fill-slate-950' : ''}`} />
            <span>{isStarred ? 'Melhor' : 'Craque'}</span>
          </button>

          {statusPrazo.aberta && activeVoter && (
            <button
              type="button"
              onClick={() => removePlayerFromPitch(playerId)}
              className="w-6 h-6 rounded-lg bg-red-500/15 text-red-300 hover:text-red-200 text-xs font-bold flex items-center justify-center cursor-pointer"
              aria-label={`Remover ${assoc.apelido || assoc.nome}`}
            >
              ×
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center font-mono text-[10px] font-extrabold text-white border-2 shrink-0"
            style={{
              borderColor: team?.corPrimaria || '#A3E635',
              backgroundColor: '#112E2B',
            }}
          >
            {String(assoc.numeroCamisa ?? 0).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-white truncate">
              {assoc.apelido || assoc.nome}
              {isCaptain ? ' (C)' : ''}
            </p>
            <p className="text-[9px] text-[#A3E635] font-mono truncate">
              {team?.sigla || 'BABA'}
            </p>
          </div>
        </div>

        {/* Trocar setor livremente entre ZAG / MEI / ATA */}
        {currentZona !== 'GOL' && statusPrazo.aberta && activeVoter && (
          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {(['ZAG', 'MEI', 'ATA'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => assignPlayerToZone(playerId, z)}
                className={`py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer ${
                  currentZona === z
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-[#112E2B] text-slate-300 hover:text-white'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Tela dedicada e enxuta para CONVIDADO por link individual (somente nome, prazo e lista de jogadores do dia)
  if (isStandalone && isGuestVoter && activeVoter) {
    const selectedPlayer = melhorJogadorId ? associadoMap.get(melhorJogadorId) ?? null : null;
    const selectedPlayerTeam = selectedPlayer?.timeId
      ? teamMap.get(selectedPlayer.timeId)
      : undefined;

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1">
              <Star className="w-3 h-3 fill-current" />
              <span>Convidado · {activeRodada}ª Rodada</span>
            </span>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {activeVoter.nome}
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
              Você foi convidado para escolher o melhor jogador do dia.
            </p>
          </div>

          <VotacaoPrazoControls
            titulo={`Prazo da ${activeRodada}ª Rodada`}
            prazo={currentPrazo}
            canEdit={false}
            canSeeVoteCount={false}
            voteCount={0}
            onChangePrazo={() => {}}
          />
        </div>

        {!statusPrazo.aberta ? (
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-5 text-center space-y-1">
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Votação encerrada nesta rodada
              </p>
              {existingVoteForActiveVoter?.melhorJogadorId && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Seu voto registrado:{' '}
                  <strong className="text-[#65A30D] dark:text-[#A3E635]">
                    {associadoMap.get(existingVoteForActiveVoter.melhorJogadorId)?.apelido ||
                      associadoMap.get(existingVoteForActiveVoter.melhorJogadorId)?.nome ||
                      'Atleta'}
                  </strong>
                </p>
              )}
            </div>
            {canCurrentUserSeeResult && revealForDisplay && (
              <SelecaoRodadaSvg
                rodada={activeRodada}
                jogadores={[]}
                revelacao={revealForDisplay}
                associados={associados}
                times={times}
                isYuri={false}
              />
            )}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            {existingVoteForActiveVoter && (
              <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    Seu voto atual:{' '}
                    <strong>
                      {associadoMap.get(existingVoteForActiveVoter.melhorJogadorId)?.apelido ||
                        associadoMap.get(existingVoteForActiveVoter.melhorJogadorId)?.nome ||
                        'Selecionado'}
                    </strong>
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#65A30D] dark:text-[#A3E635] shrink-0">
                  {new Date(existingVoteForActiveVoter.enviadoEm).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={guestSearch}
                onChange={(e) => setGuestSearch(e.target.value)}
                placeholder="Buscar jogador por apelido, nome ou time..."
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>

            {!jogadoresDoDia.usouEscalacaoRegistrada && jogadoresDoDia.jogadores.length > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Listando os atletas dos times que entram em campo nesta {activeRodada}ª Rodada.
              </p>
            )}

            {filteredGuestPlayers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/50">
                Nenhum jogador encontrado com esse filtro na {activeRodada}ª Rodada.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
                {filteredGuestPlayers.map((p) => {
                  const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                  const isSelected = melhorJogadorId === p.id;
                  const displayName = p.apelido || p.nome;
                  const initials = displayName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase() || '')
                    .join('');

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setMelhorJogadorId(p.id);
                        setSubmitError('');
                        setSubmitMessage('');
                      }}
                      className={`p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-400/15 border-amber-400 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {p.fotoDataUrl ? (
                          <img
                            src={p.fotoDataUrl}
                            alt={displayName}
                            className="w-11 h-11 rounded-full object-cover shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          />
                        ) : (
                          <span
                            className="w-11 h-11 rounded-full bg-[#112E2B] text-white font-display text-xs font-extrabold flex items-center justify-center shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          >
                            {initials || String(p.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {displayName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: team?.corPrimaria || '#A3E635' }}
                            />
                            <span className="truncate">{team?.nomeTime || 'Baba da Chácara'}</span>
                          </p>
                        </div>
                      </div>

                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-400'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${isSelected ? 'fill-slate-950' : ''}`} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {submitError && (
              <p className="text-xs font-semibold text-red-500">{submitError}</p>
            )}
            {submitMessage && (
              <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submitMessage}</span>
              </div>
            )}

            <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {selectedPlayer ? (
                  <span>
                    Selecionado:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedPlayer.apelido || selectedPlayer.nome}
                    </strong>
                    {selectedPlayerTeam ? ` (${selectedPlayerTeam.nomeTime})` : ''}
                  </span>
                ) : (
                  <span>Toque em um jogador da lista acima.</span>
                )}
              </div>

              <button
                type="button"
                disabled={!melhorJogadorId}
                onClick={handleSubmitVote}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <Star className="w-4 h-4 fill-[#071716]" />
                <span>
                  {existingVoteForActiveVoter
                    ? 'Alterar voto no melhor jogador'
                    : 'Votar no melhor jogador'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Seletor de Rodada + Prazo Dinâmico */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold inline-flex items-center gap-1">
                <Crown className="w-3 h-3" />
                <span>
                  {isStandalone
                    ? `Votação por Link Individual · ${activeRodada}ª Rodada`
                    : 'Seleção da Rodada (Formação Livre)'}
                </span>
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                1 Goleiro + 6 Linha (sem limite por posição) + ★ Melhor Jogador
              </span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
              {standaloneVoter
                ? `Votando como: ${standaloneVoter.nome}`
                : `Votação Oficial — ${activeRodada}ª Rodada`}
            </h2>
          </div>

          {!isStandalone && (
            <div className="flex flex-wrap items-center gap-2">
              {[1, 2, 3].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedRodada(r);
                    setConfirmClosePending(false);
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeRodada === r
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {r}ª Rodada
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Controle Dinâmico de Prazo */}
        <VotacaoPrazoControls
          titulo={`Prazo da ${activeRodada}ª Rodada`}
          prazo={currentPrazo}
          canEdit={isYuri && !isStandalone}
          canSeeVoteCount={isYuri && !isStandalone}
          voteCount={roundVotes.length}
          editLabel="Yuri"
          onChangePrazo={(next) => {
            setConfirmClosePending(false);
            onUpdateSelecaoPrazo(activeRodada, next);
          }}
          onRequestClose={() => {
            if (pendingCaptains.length > 0) {
              setConfirmClosePending(true);
              return false;
            }
            return true;
          }}
        />

        {confirmClosePending && isYuri && (
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  Ainda faltam {pendingCaptains.length} capitão(ões) obrigatório(s):{' '}
                  {pendingCaptains.map((c) => c.associado.apelido || c.associado.nome).join(', ')}.
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  Deseja encerrar a votação mesmo assim?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClosePending(false)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClosePending(false);
                  onUpdateSelecaoPrazo(activeRodada, { ...currentPrazo, encerrada: true });
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold cursor-pointer"
              >
                Encerrar mesmo assim
              </button>
            </div>
          </div>
        )}

        {/* Jogos da Rodada para Referência */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Jogos da {activeRodada}ª Rodada ({roundGames.filter((j) => j.status === 'finalizado').length}/
            {roundGames.length} encerrados)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {roundGames.map((j) => {
              const m = teamMap.get(j.timeMandanteId);
              const v = teamMap.get(j.timeVisitanteId);
              const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
              return (
                <div
                  key={j.id}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: m?.corPrimaria || '#64748b' }}
                    />
                    <span className="font-semibold truncate text-slate-800 dark:text-slate-200">
                      {m?.sigla || m?.nomeTime}
                    </span>
                  </div>
                  <span className="font-mono font-extrabold text-slate-900 dark:text-[#A3E635] shrink-0">
                    {placar ? `${placar.mandante} x ${placar.visitante}` : j.horario || 'vs'}
                  </span>
                  <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
                    <span className="font-semibold truncate text-slate-800 dark:text-slate-200">
                      {v?.sigla || v?.nomeTime}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: v?.corPrimaria || '#64748b' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Resultado Final após encerramento (para não-eleitores ou link encerrado) */}
      {!statusPrazo.aberta && canCurrentUserSeeResult && revealForDisplay && (
        <SelecaoRodadaSvg
          rodada={activeRodada}
          jogadores={[]}
          revelacao={revealForDisplay}
          associados={associados}
          times={times}
          isYuri={isYuri}
          onSelectAssociado={isStandalone ? undefined : onSelectAssociado}
        />
      )}

      {/* Aviso de convidado sem link */}
      {!isStandalone && nivelAcesso === 'convidado' && statusPrazo.aberta && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-6 text-center space-y-2">
          <Lock className="w-8 h-8 text-amber-500 mx-auto" />
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Votação Restrita aos Eleitores da Rodada
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Votam os 5 capitães obrigatórios e os eleitores convidados pelo presidente Yuri. Se você recebeu um link individual, abra-o diretamente para votar sem login. O resultado final aparecerá aqui após o encerramento.
          </p>
        </div>
      )}

      {/* Cédula de Votação (Standalone ou Associado/Direção autorizado) */}
      {(isStandalone || nivelAcesso !== 'convidado') && (
        <div className="space-y-5">
          {/* Painel de Identificação dentro do app (oculto no link individual) */}
          {!isStandalone && isYuri ? (
            <div className="bg-white dark:bg-[#0C2422] border border-[#A3E635]/50 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    <span>Presidente</span>
                  </span>
                  {isPresidentCaptain && presidentCaptainTeam && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      Capitão · {presidentCaptainTeam.nomeTime} (1 voto único)
                    </span>
                  )}
                  {presidentVote ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-extrabold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        Você votou ·{' '}
                        {new Date(presidentVote.enviadoEm).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      Pendente nesta rodada
                    </span>
                  )}
                </div>

                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {loggedAssociado?.apelido || loggedAssociado?.nome || ADMIN_NOME}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {statusPrazo.aberta
                    ? presidentVote
                      ? 'Seu voto já está contabilizado com peso igual (1 voto). Você pode alterá-lo até o encerramento do prazo.'
                      : 'Eleitor automático com peso igual (1 voto): escale 1 Goleiro + 6 de Linha e marque o ★ Melhor Jogador.'
                    : presidentVote
                    ? 'Votação encerrada. Seu voto foi contabilizado no resultado final.'
                    : 'Votação encerrada sem voto registrado da Presidência nesta rodada.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {statusPrazo.aberta && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showPresidentBallot) {
                        setShowPresidentBallot(false);
                      } else {
                        openPresidentBallot();
                      }
                    }}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                      showPresidentBallot
                        ? 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                        : 'bg-[#A3E635] hover:bg-[#84CC16] text-[#071716]'
                    }`}
                  >
                    <Crown className="w-4 h-4" />
                    <span>
                      {showPresidentBallot
                        ? 'Fechar meu voto'
                        : presidentVote
                        ? 'Meu voto · Alterar'
                        : 'Meu voto'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            !isStandalone && (
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {activeVoter
                          ? `Eleitor Identificado: ${activeVoter.nome}`
                          : 'Identificação de Eleitor Autorizado (Capitães + Presidente + Convidados)'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Capitães dos 5 times e o Presidente votam automaticamente; demais associados/convidados podem votar via convite ou link individual.
                      </p>
                    </div>
                  </div>

                  {activeVoter && !autoLoggedVoter && (
                    <button
                      type="button"
                      onClick={() => setVerifiedVoterId(null)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Trocar eleitor
                    </button>
                  )}
                </div>

                {!activeVoter && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Eleitor autorizado nesta rodada
                      </label>
                      <select
                        value={selectedVoterLogin}
                        onChange={(e) => {
                          setSelectedVoterLogin(e.target.value);
                          setVoterAuthError('');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                      >
                        {eligibleInAppVoters.map((v) => (
                          <option key={v.associadoId} value={v.associadoId}>
                            {v.nome} ({v.subtitulo})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Senha de acesso (padrão {SENHA_PADRAO_UNICA})
                      </label>
                      <input
                        type="password"
                        value={voterPassword}
                        onChange={(e) => {
                          setVoterPassword(e.target.value);
                          setVoterAuthError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleAuthenticateVoter();
                        }}
                        placeholder="Digite 987654321"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={checkingAuth}
                        onClick={() => void handleAuthenticateVoter()}
                        className="w-full min-h-[42px] px-4 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        {checkingAuth ? 'Validando...' : 'Liberar Minha Cédula'}
                      </button>
                    </div>
                  </div>
                )}

                {voterAuthError && (
                  <p className="text-xs font-semibold text-red-500">{voterAuthError}</p>
                )}
              </div>
            )
          )}

          {/* Se o eleitor ativo dentro do app for Convidado, mostra APENAS lista de Melhor Jogador (sem campinho) */}
          {activeVoter && statusPrazo.aberta && isGuestVoter && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-extrabold inline-flex items-center gap-1">
                  <Star className="w-3 h-3 fill-current" />
                  <span>Convidado • só melhor jogador</span>
                </span>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
                  Você foi convidado para escolher o melhor jogador do dia.
                </h3>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guestSearch}
                  onChange={(e) => setGuestSearch(e.target.value)}
                  placeholder="Buscar jogador por apelido, nome ou time..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {filteredGuestPlayers.map((p) => {
                  const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                  const isSelected = melhorJogadorId === p.id;
                  const displayName = p.apelido || p.nome;
                  const initials = displayName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase() || '')
                    .join('');

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setMelhorJogadorId(p.id);
                        setSubmitError('');
                        setSubmitMessage('');
                      }}
                      className={`p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-2.5 cursor-pointer ${
                        isSelected
                          ? 'bg-amber-400/15 border-amber-400'
                          : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {p.fotoDataUrl ? (
                          <img
                            src={p.fotoDataUrl}
                            alt={displayName}
                            className="w-10 h-10 rounded-full object-cover shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          />
                        ) : (
                          <span
                            className="w-10 h-10 rounded-full bg-[#112E2B] text-white font-display text-xs font-extrabold flex items-center justify-center shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          >
                            {initials || String(p.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {team?.nomeTime || 'Baba da Chácara'}
                          </p>
                        </div>
                      </div>
                      <Star
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {submitError && <p className="text-xs font-semibold text-red-500">{submitError}</p>}
              {submitMessage && (
                <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{submitMessage}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!melhorJogadorId}
                  onClick={handleSubmitVote}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Star className="w-4 h-4 fill-[#071716]" />
                  <span>
                    {existingVoteForActiveVoter
                      ? 'Alterar voto no melhor jogador'
                      : 'Votar no melhor jogador'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Campinho Livre + Bancada (APENAS para Capitães e Presidente) */}
          {activeVoter && statusPrazo.aberta && !isGuestVoter && (!isYuri || isStandalone || showPresidentBallot) && (
            <div ref={ballotSectionRef} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Coluna Esquerda: Campinho Formação Livre (1 GOL + 6 Linha + ★) */}
              <div className="xl:col-span-6 space-y-4">
                <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-3">
                  {isYuri && !isStandalone && (
                    <div className="p-2.5 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>
                          Identificado como: Presidente ({activeVoter.nome})
                          {isPresidentCaptain && presidentCaptainTeam
                            ? ` · Capitão (${presidentCaptainTeam.nomeTime})`
                            : ''}
                        </span>
                      </span>
                      {existingVoteForActiveVoter && (
                        <span className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                          Você votou ·{' '}
                          {new Date(existingVoteForActiveVoter.enviadoEm).toLocaleTimeString(
                            'pt-BR',
                            { hour: '2-digit', minute: '2-digit' }
                          )}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Campinho Livre — Time da Rodada (7 Atletas)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Coloque 1 Goleiro + 6 de Linha em qualquer formação (ex: 6 na Defesa ou 3 ATA + 3 MEI) e marque a ★ do Melhor Jogador.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-mono font-bold">
                      GOL {goleiroId ? '1' : '0'}/1 · LINHA {linhaEscalacao.length}/6
                    </span>
                  </div>

                  {/* Resumo obrigatório do Melhor Jogador (★ entre os 7) */}
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      melhorJogadorId
                        ? 'bg-amber-400/15 border-amber-400/60 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#071716]/70 border-dashed border-amber-400/50 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Star
                        className={`w-4 h-4 shrink-0 ${
                          melhorJogadorId ? 'text-amber-400 fill-amber-400' : 'text-amber-400'
                        }`}
                      />
                      <span className="font-semibold truncate">
                        {melhorJogadorId && associadoMap.get(melhorJogadorId)
                          ? `Melhor Jogador (★): #${String(
                              associadoMap.get(melhorJogadorId)?.numeroCamisa ?? 0
                            ).padStart(2, '0')} ${
                              associadoMap.get(melhorJogadorId)?.apelido ||
                              associadoMap.get(melhorJogadorId)?.nome
                            }`
                          : 'Obrigatório: toque no botão ★ de um dos 7 jogadores no campinho para eleger o Melhor Jogador.'}
                      </span>
                    </div>
                  </div>

                  {/* Gramado Livre */}
                  <div className="relative rounded-2xl p-3.5 sm:p-4 bg-gradient-to-b from-[#0C2D26] via-[#0E382F] to-[#09241F] border-2 border-[#A3E635]/35 shadow-inner space-y-3 overflow-hidden">
                    <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-[#A3E635]/20" />
                    <div className="pointer-events-none absolute left-2.5 right-2.5 top-1/2 border-t border-[#A3E635]/20" />

                    {/* Zonas de Linha: Ataque, Meio, Defesa */}
                    {ZONES_LINHA.map((zone) => {
                      const zonePlayers = linhaEscalacao.filter((item) => item.zona === zone.id);
                      const isActive = activeZone === zone.id;
                      return (
                        <div
                          key={zone.id}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => handleDropOnZone(e, zone.id)}
                          onClick={() => handleZoneTap(zone.id)}
                          className={`relative z-10 rounded-xl p-2.5 border-2 transition-all cursor-pointer min-h-[84px] ${
                            isActive
                              ? 'bg-[#071716]/80 border-[#A3E635] ring-2 ring-[#A3E635]/30'
                              : 'bg-[#071716]/45 border-dashed border-[#A3E635]/40 hover:border-[#A3E635]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A3E635]">
                              {zone.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-300">
                              {zonePlayers.length} jogador(es)
                            </span>
                          </div>

                          {zonePlayers.length === 0 ? (
                            <p className="text-[11px] text-slate-300/80 text-center py-2">
                              Toque aqui ou arraste atletas da bancada para {zone.badge}
                            </p>
                          ) : (
                            <div className="flex flex-wrap justify-center gap-2">
                              {zonePlayers.map((item) => renderPitchCard(item.associadoId, item.zona))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Zona do Goleiro (1 vaga) */}
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnZone(e, 'GOL')}
                      onClick={() => handleZoneTap('GOL')}
                      className={`relative z-10 rounded-xl p-2.5 border-2 transition-all cursor-pointer min-h-[82px] ${
                        activeZone === 'GOL'
                          ? 'bg-[#071716]/85 border-amber-400 ring-2 ring-amber-400/35'
                          : 'bg-[#071716]/55 border-dashed border-amber-400/55 hover:border-amber-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300">
                          Goleiro (GOL · 1 vaga)
                        </span>
                        <span className="text-[10px] font-mono text-amber-200">
                          {goleiroId ? '1/1' : '0/1'}
                        </span>
                      </div>

                      {goleiroId ? (
                        <div className="flex justify-center">
                          {renderPitchCard(goleiroId, 'GOL')}
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-100/80 text-center py-2">
                          Toque aqui ou arraste o Goleiro da bancada
                        </p>
                      )}
                    </div>
                  </div>

                  {submitError && (
                    <p className="text-xs font-semibold text-red-500">{submitError}</p>
                  )}
                  {submitMessage && (
                    <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{submitMessage}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setGoleiroId(null);
                        setLinhaEscalacao([]);
                        setMelhorJogadorId(null);
                        setSubmitError('');
                        setSubmitMessage('');
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Limpar Cédula
                    </button>

                    <button
                      type="button"
                      disabled={!statusPrazo.aberta || !isBallotComplete}
                      onClick={handleSubmitVote}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs font-extrabold cursor-pointer"
                    >
                      {existingVoteForActiveVoter ? 'Atualizar Meu Voto' : 'Enviar Voto'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Bancada dos 5 Times */}
              <div className="xl:col-span-6 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>Jogadores da Rodada (5 Times)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Zona ativa para toque rápido: <strong>{activeZone}</strong> (ou arraste direto para Ataque, Meio, Defesa ou Goleiro).
                  </p>
                </div>

                {/* Filtros por time */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBenchTeamFilter('todos')}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${
                      benchTeamFilter === 'todos'
                        ? 'bg-[#A3E635] text-[#071716]'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Todos (5)
                  </button>
                  {times.slice(0, 5).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBenchTeamFilter(t.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        benchTeamFilter === t.id
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: t.corPrimaria }}
                      />
                      <span>{t.sigla || t.nomeTime}</span>
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={benchSearch}
                    onChange={(e) => setBenchSearch(e.target.value)}
                    placeholder="Buscar por nome ou número da camisa..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[540px] overflow-y-auto pr-1">
                  {filteredBenchPlayers.map((p) => {
                    const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                    const isGol = goleiroId === p.id;
                    const linhaItem = linhaEscalacao.find((item) => item.associadoId === p.id);
                    const isCraque = melhorJogadorId === p.id;
                    const isCap = Boolean(p.ehCapitao || captainIdSet.has(p.id));
                    const isSelectedBench = selectedBenchPlayerId === p.id;

                    return (
                      <div
                        key={p.id}
                        draggable={statusPrazo.aberta}
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onClick={() => handleBenchPlayerTap(p.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-grab active:cursor-grabbing ${
                          isSelectedBench
                            ? 'bg-[#A3E635]/20 border-[#A3E635]'
                            : isGol || linhaItem
                            ? 'bg-emerald-500/10 border-[#A3E635]/50'
                            : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-lg bg-[#112E2B] text-[#A3E635] font-mono text-xs font-extrabold flex items-center justify-center shrink-0 border"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          >
                            {String(p.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {p.apelido || p.nome}
                              {p.ehGoleiro ? ' (G)' : ''}
                              {isCap ? ' (C)' : ''}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {team?.nomeTime || 'Clube'} · {p.ehGoleiro ? 'Goleiro' : 'Linha'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isCraque && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold">
                              ★
                            </span>
                          )}
                          {isGol && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[9px] font-bold">
                              GOL
                            </span>
                          )}
                          {linhaItem && (
                            <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-bold">
                              {linhaItem.zona}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Aviso de privacidade durante votação aberta para quem não é Yuri */}
          {!isYuri && statusPrazo.aberta && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <EyeOff className="w-5 h-5 text-slate-400 shrink-0" />
              <span>
                Os votos individuais são sigilosos durante a votação. O resultado final (Time Ideal + Melhor Jogador) será exibido automaticamente após o encerramento do prazo.
              </span>
            </div>
          )}

          {/* PAINEL DO PRESIDENTE YURI: QUEM VOTA NESTA RODADA + APURAÇÃO */}
          {isYuri && !isStandalone && (
            <div className="bg-white dark:bg-[#0C2422] border-2 border-[#A3E635]/50 rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                    Exclusivo de Yuri Nogueira · Controle de Eleitores e Apuração
                  </span>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                    Quem vota na {activeRodada}ª Rodada ({roundVotes.length} voto(s) registrado(s))
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(true)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Convidar eleitor (só melhor jogador)</span>
                  </button>

                  <label className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showIndividualVotes}
                      onChange={(e) =>
                        onToggleMostrarVotosIndividuais(activeRodada, e.target.checked)
                      }
                      className="rounded border-slate-300 text-[#A3E635]"
                    />
                    <span>
                      Mostrar votos individuais{!isFinalResultRevealed ? ' (no resultado final)' : ''}
                    </span>
                  </label>

                  {currentReveal?.revelada ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSelecaoOficial?.(activeRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ver em Time Ideal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onHideRevealRodada(activeRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-500 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ocultar Publicação</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !resultadoLivre.goleiroId ||
                        resultadoLivre.linhaIds.length !== 6 ||
                        !resultadoLivre.melhorJogadorId
                      }
                      onClick={handlePublishReveal}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-40 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Publicar Resultado Agora</span>
                    </button>
                  )}
                </div>
              </div>

              {!isFinalResultRevealed && showIndividualVotes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <EyeOff className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    Você vê quem já votou em tempo real, mas o conteúdo dos votos individuais (inclusive o seu) só aparece quando o resultado final for exibido.
                  </span>
                </div>
              )}

              {/* 1. Eleitores Automáticos: Presidente + Capitães dos 5 Times (1 voto por pessoa) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Eleitores Automáticos — Capitães dos 5 Times & Presidência ({automaticVoters.length})
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {automaticVoters.map((voterItem) => {
                    const { associado: cap, time, isCapitao, isPresidente, eleitorId } = voterItem;
                    const voto = roundVotes.find(
                      (v) =>
                        v.eleitorId === eleitorId ||
                        v.capitaoAssociadoId === cap.id ||
                        (isPresidente &&
                          (v.eleitorId === `cap_${PRESIDENTE_ID}` ||
                            v.eleitorId === `pres_${PRESIDENTE_ID}`))
                    );
                    const token = isCapitao ? getVoterToken(`cap_${cap.id}`) : '';
                    const voterUrl = token ? buildVoterLink(token) : '';
                    const key = `auto_${activeRodada}_${cap.id}`;

                    return (
                      <div
                        key={cap.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          voto
                            ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                            : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-slate-900 dark:text-white truncate">
                                {cap.apelido || cap.nome}
                                {isCapitao ? ' (C)' : ''}
                              </strong>
                              {isPresidente && (
                                <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/25 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-extrabold inline-flex items-center gap-0.5">
                                  <Crown className="w-2.5 h-2.5" />
                                  <span>Presidente • time + melhor jogador</span>
                                </span>
                              )}
                              {isCapitao && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[9px] font-bold">
                                  Capitão • time + melhor jogador
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {isCapitao && time
                                ? time.nomeTime
                                : 'Eleitor automático · 1 voto'}
                            </p>
                          </div>

                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              voto ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
                            }`}
                          >
                            {voto
                              ? `Votou · ${new Date(voto.enviadoEm).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : 'Pendente'}
                          </span>
                        </div>

                        {isPresidente ? (
                          statusPrazo.aberta && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={openPresidentBallot}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Crown className="w-3 h-3" />
                                <span>{voto ? 'Alterar meu voto' : 'Meu voto'}</span>
                              </button>
                            </div>
                          )
                        ) : (
                          voterUrl && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void copyLink(key, voterUrl)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedTokenKey === key ? (
                                  <Check className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedTokenKey === key ? 'Copiado!' : 'Copiar link'}</span>
                              </button>

                              <a
                                href={buildWhatsAppShareUrl(
                                  cap.apelido || cap.nome,
                                  cap.telefone,
                                  voterUrl,
                                  !voto,
                                  false
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>{voto ? 'Enviar pelo WhatsApp' : 'Lembrar pelo WhatsApp'}</span>
                              </a>
                            </div>
                          )
                        )}

                        {isFinalResultRevealed && showIndividualVotes && voto && (
                          <div className="pt-1.5 border-t border-slate-200 dark:border-emerald-900/40 text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
                            <p>
                              <strong>★ Melhor:</strong>{' '}
                              {associadoMap.get(voto.melhorJogadorId)?.apelido ||
                                associadoMap.get(voto.melhorJogadorId)?.nome ||
                                '-'}
                            </p>
                            {voto.goleiroId && (
                              <p>
                                <strong>GOL:</strong>{' '}
                                {associadoMap.get(voto.goleiroId)?.apelido ||
                                  associadoMap.get(voto.goleiroId)?.nome ||
                                  '-'}
                              </p>
                            )}
                            {Array.isArray(voto.linhaIds) && voto.linhaIds.length > 0 && (
                              <p className="line-clamp-2">
                                <strong>Linha:</strong>{' '}
                                {voto.linhaIds
                                  .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome)
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Eleitores extras convidados por Yuri (votam somente no Melhor Jogador) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Convidados por Yuri — Voto Só no Melhor Jogador ({roundExtras.length})
                </p>

                {roundExtras.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhum convidado adicionado nesta rodada. Clique em &quot;Convidar eleitor (só melhor jogador)&quot; para liberar qualquer associado ou convidado externo por link.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {roundExtras.map((extra) => {
                      const voto = roundVotes.find((v) => v.eleitorId === extra.id);
                      const token = getVoterToken(extra.id, extra.token);
                      const voterUrl = buildVoterLink(token);
                      const key = `extra_${extra.id}`;

                      return (
                        <div
                          key={extra.id}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            voto
                              ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                              : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className="text-slate-900 dark:text-white truncate">
                                  {extra.nome}
                                </strong>
                                <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[9px] font-bold">
                                  Convidado • só melhor jogador
                                </span>
                              </div>
                              <p
                                className={`text-[10px] font-bold mt-0.5 ${
                                  voto ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
                                }`}
                              >
                                {voto
                                  ? `Votou · ${new Date(voto.enviadoEm).toLocaleTimeString('pt-BR', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}`
                                  : 'Pendente'}
                              </p>
                            </div>

                            {statusPrazo.aberta && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (voto) {
                                    setPendingRemoveExtra(extra);
                                  } else {
                                    onRemoveEleitorExtra(extra.id, false);
                                  }
                                }}
                                title="Remover eleitor"
                                className="w-6 h-6 rounded-lg bg-red-500/15 text-red-500 text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>

                          {voterUrl && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void copyLink(key, voterUrl)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedTokenKey === key ? (
                                  <Check className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedTokenKey === key ? 'Copiado!' : 'Copiar link'}</span>
                              </button>

                              <a
                                href={buildWhatsAppShareUrl(
                                  extra.nome,
                                  extra.telefone,
                                  voterUrl,
                                  !voto,
                                  true
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Enviar pelo WhatsApp</span>
                              </a>
                            </div>
                          )}

                          {isFinalResultRevealed && showIndividualVotes && voto && (
                            <div className="pt-1.5 border-t border-slate-200 dark:border-emerald-900/40 text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
                              <p>
                                <strong>★ Melhor:</strong>{' '}
                                {associadoMap.get(voto.melhorJogadorId)?.apelido ||
                                  associadoMap.get(voto.melhorJogadorId)?.nome ||
                                  '-'}
                              </p>
                              <p className="text-[9px] text-slate-500 dark:text-slate-400">
                                Voto exclusivo para Melhor Jogador
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Confirmação ao remover eleitor que já votou */}
              {pendingRemoveExtra && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    <strong>{pendingRemoveExtra.nome}</strong> já registrou voto nesta rodada. Deseja manter ou apagar o voto?
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveEleitorExtra(pendingRemoveExtra.id, false);
                        setPendingRemoveExtra(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                    >
                      Manter voto
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveEleitorExtra(pendingRemoveExtra.id, true);
                        setPendingRemoveExtra(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Apagar voto
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRemoveExtra(null)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#071716] text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {/* Rankings consolidados + Observação */}
              {roundVotes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-amber-500 uppercase tracking-wider">
                      Melhor Jogador (★)
                    </h4>
                    <div className="space-y-1.5">
                      {resultadoLivre.rankingMelhor.slice(0, 5).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-amber-500">
                            {item.votos} ★
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635] uppercase tracking-wider">
                      Goleiro Mais Votado (1 vaga)
                    </h4>
                    <div className="space-y-1.5">
                      {resultadoLivre.rankingGoleiro.slice(0, 4).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635]">
                            {item.votos}v
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-sky-500 uppercase tracking-wider">
                      Top 6 Linha (Formação Livre)
                    </h4>
                    <div className="space-y-1.5">
                      {resultadoLivre.rankingLinha.slice(0, 7).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className={`w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            i < 6
                              ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/40'
                          }`}
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome} ({item.zonaPreferida})
                          </span>
                          <span className="font-mono font-bold text-sky-500">{item.votos}v</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Observação opcional para a publicação do resultado
                </label>
                <input
                  type="text"
                  value={revealObsDraft}
                  onChange={(e) => setRevealObsDraft(e.target.value)}
                  placeholder="Ex.: Seleção oficial da rodada eleita com formação livre."
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Convidar Eleitor (Yuri) */}
      {showInviteModal && isYuri && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Convidar Eleitor — {activeRodada}ª Rodada
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Convidados (associados ou externos) votam <strong>somente no melhor jogador do dia</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setInviteTab('associado')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  inviteTab === 'associado'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                }`}
              >
                Associado do Clube ({associados.length})
              </button>
              <button
                type="button"
                onClick={() => setInviteTab('convidado')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  inviteTab === 'convidado'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                }`}
              >
                Convidado Externo
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {inviteTab === 'associado' ? (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={inviteSearch}
                      onChange={(e) => setInviteSearch(e.target.value)}
                      placeholder="Buscar qualquer associado (ativo, inativo ou pendente)..."
                      className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-2">
                    {inviteAssocCandidates.map((a) => {
                      const isCap = captainIdSet.has(a.id);
                      const isPres = a.id === PRESIDENTE_ID;
                      const alreadyExtra = roundExtras.some((e) => e.associadoId === a.id);
                      const team = a.timeId ? teamMap.get(a.timeId) : undefined;
                      return (
                        <div
                          key={a.id}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {a.apelido || a.nome}
                              {a.nome !== a.apelido && a.apelido ? ` (${a.nome})` : ''}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              Status: {a.status} · {team?.nomeTime || 'Sem time no campeonato'}
                            </p>
                          </div>

                          {isPres ? (
                            <span className="px-2 py-1 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold shrink-0">
                              {isCap ? 'Presidente / Capitão' : 'Já é Presidente'}
                            </span>
                          ) : isCap ? (
                            <span className="px-2 py-1 rounded-lg bg-amber-400/20 text-amber-500 text-[10px] font-bold shrink-0">
                              Já é Capitão
                            </span>
                          ) : alreadyExtra ? (
                            <span className="px-2 py-1 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold shrink-0">
                              Já convidado
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onAddEleitorExtra({
                                  rodada: activeRodada,
                                  tipo: 'convidado',
                                  ehAssociado: true,
                                  associadoId: a.id,
                                  nome: a.apelido || a.nome,
                                  telefone: a.telefone || undefined,
                                });
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold shrink-0 cursor-pointer"
                            >
                              Convidar (só melhor)
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guestName.trim()) return;
                    onAddEleitorExtra({
                      rodada: activeRodada,
                      tipo: 'convidado',
                      ehAssociado: false,
                      nome: guestName.trim(),
                      telefone: normalizarCelular(guestPhone) || undefined,
                    });
                    setGuestName('');
                    setGuestPhone('');
                    setShowInviteModal(false);
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Nome do Convidado Externo *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Ex.: Árbitro João / Convidado"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Telefone / WhatsApp (opcional)
                    </label>
                    <input
                      type="tel"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="75999999999"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Convidados externos votam apenas por link individual nesta rodada e não são cadastrados na lista de associados do clube.
                  </p>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                  >
                    Gerar Link de Voto para Convidado
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
