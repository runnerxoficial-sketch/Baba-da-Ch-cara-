import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  Campeonato,
  Jogo,
  JogoEvento,
  RecopaEdicao,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { isPlaceholderTeamName, normalizeTeamEscudoKey } from './teamEscudos';
import {
  buildFirstNameTokenCounts,
  getRecopaEdicaoVencedora,
  getRosterPlayersForTeam,
  obterPlacarEfetivoJogo,
  resolverAssociadoParaItemElenco,
} from './tournamentEngine';

export type TipoTituloConquista = 'campeonato' | 'copa' | 'recopa';

export interface ConquistaTituloItem {
  id: string;
  tipo: TipoTituloConquista;
  rotulo: string;
  tema?: string;
  ano?: number | null;
  timeNome?: string;
  confirmar?: boolean;
}

export interface RankingTituloJogadorItem {
  chave: string;
  associadoId?: string;
  nomeDisplay: string;
  associado?: Associado;
  team?: TimeCampeonato;
  total: number;
  campeonatos: number;
  copas: number;
  recopas: number;
  posicao: number;
  aConfirmar: boolean;
  conquistas: ConquistaTituloItem[];
}

export interface RankingTituloTimeItem {
  chave: string;
  nomeDisplay: string;
  team?: TimeCampeonato;
  total: number;
  campeonatos: number;
  copas: number;
  recopas: number;
  posicao: number;
  aConfirmar: boolean;
  conquistas: ConquistaTituloItem[];
}

export interface VirgemDeTituloItem {
  associadoId: string;
  nomeDisplay: string;
  posicaoCampo: Associado['posicao'];
  ehGoleiro: boolean;
  ehCapitao: boolean;
  timeId?: string;
  team?: TimeCampeonato;
}

export interface TitulosCalculoInput {
  campeoesHistoricos: CampeaoHistorico[];
  recopas?: RecopaEdicao[];
  associados?: Associado[];
  times?: TimeCampeonato[];
  campeonatoAtual?: Campeonato;
  jogos?: Jogo[];
  eventos?: JogoEvento[];
  sumulas?: SumulaJogo[];
}

export interface TitulosCalculoResultado {
  porJogador: RankingTituloJogadorItem[];
  porTime: RankingTituloTimeItem[];
  virgens: VirgemDeTituloItem[];
  hasAnyConfirmarJogador: boolean;
  hasAnyConfirmarTime: boolean;
}

function normalizePlayerLookupKey(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\((?:g|c|goleiro[^)]*|capit[aã]o[^)]*)\)/gi, ' ')
    .replace(/-\s*confirmar/gi, ' ')
    .replace(/\bvago\b/gi, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPlayerDisplayName(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\((?:g|c|goleiro[^)]*|capit[aã]o[^)]*)\)/gi, '')
    .replace(/-\s*confirmar/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlaceholderPlayerName(item: CampeaoElencoItem): boolean {
  if (item.vagaPreencher) return true;
  const low = (item.nome || '').trim().toLowerCase();
  if (!low) return true;
  return (
    low.startsWith('a preencher') ||
    low.startsWith('a definir') ||
    low.startsWith('vago')
  );
}

function resolveFinalChampionTeam(params: {
  campeonatoAtual?: Campeonato;
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  times: TimeCampeonato[];
}): TimeCampeonato | null {
  const { campeonatoAtual, jogos, eventos, sumulas, times } = params;
  if (!campeonatoAtual || campeonatoAtual.status !== 'finalizado') return null;

  const finalGame =
    jogos.find((j) => j.id === 'jogo-21' || j.fase === 'final') || null;
  if (!finalGame || finalGame.status !== 'finalizado') return null;

  const placar = obterPlacarEfetivoJogo(finalGame, eventos, sumulas);
  if (!placar || placar.mandante === null || placar.visitante === null) return null;

  let winnerTeamId: string | null = null;
  if (placar.mandante > placar.visitante) {
    winnerTeamId = finalGame.timeMandanteId;
  } else if (placar.visitante > placar.mandante) {
    winnerTeamId = finalGame.timeVisitanteId;
  } else {
    const finalSumula = sumulas.find((s) => s.jogoId === finalGame.id);
    const penaltis = finalSumula?.penaltis || [];
    const penMandante = penaltis.filter(
      (p) => p.timeId === finalGame.timeMandanteId && p.convertido
    ).length;
    const penVisitante = penaltis.filter(
      (p) => p.timeId === finalGame.timeVisitanteId && p.convertido
    ).length;
    if (penMandante !== penVisitante) {
      winnerTeamId =
        penMandante > penVisitante ? finalGame.timeMandanteId : finalGame.timeVisitanteId;
    }
  }

  if (!winnerTeamId) return null;
  const team = times.find((t) => t.id === winnerTeamId) || null;
  if (!team || isPlaceholderTeamName(team.nomeTime)) return null;
  return team;
}

export function calcularTitulos(input: TitulosCalculoInput): TitulosCalculoResultado {
  const {
    campeoesHistoricos = [],
    recopas = [],
    associados = [],
    times = [],
    campeonatoAtual,
    jogos = [],
    eventos = [],
    sumulas = [],
  } = input;

  const assocById = new Map(associados.map((a) => [a.id, a]));
  const teamById = new Map(times.map((t) => [t.id, t]));
  const teamByNormKey = new Map<string, TimeCampeonato>();
  for (const t of times) {
    const key = normalizeTeamEscudoKey(t.nomeTime);
    if (key) teamByNormKey.set(key, t);
  }

  const firstTokenCounts = buildFirstNameTokenCounts(associados);

  const playerAcc = new Map<
    string,
    {
      chave: string;
      associadoId?: string;
      nomeDisplay: string;
      associado?: Associado;
      campeonatos: number;
      copas: number;
      recopas: number;
      aConfirmar: boolean;
      conquistas: ConquistaTituloItem[];
      seenEditionKeys: Set<string>;
    }
  >();

  const teamAcc = new Map<
    string,
    {
      chave: string;
      nomeDisplay: string;
      team?: TimeCampeonato;
      campeonatos: number;
      copas: number;
      recopas: number;
      aConfirmar: boolean;
      conquistas: ConquistaTituloItem[];
      seenEditionKeys: Set<string>;
    }
  >();

  const addPlayerTitle = (params: {
    associadoId?: string;
    rawNome: string;
    conquista: ConquistaTituloItem;
    editionKey: string;
    itemConfirmar?: boolean;
  }) => {
    const { associadoId, rawNome, conquista, editionKey, itemConfirmar } = params;
    const cleanName = cleanPlayerDisplayName(rawNome);
    const normName = normalizePlayerLookupKey(cleanName || rawNome);
    const resolved = resolverAssociadoParaItemElenco(
      {
        id: 'lookup',
        nome: cleanName || rawNome,
        associadoId,
      },
      associados,
      firstTokenCounts
    );
    const matchedAssoc = resolved.associado;

    const key = matchedAssoc
      ? `id:${matchedAssoc.id}`
      : associadoId
      ? `id:${associadoId}`
      : `name:${normName}`;
    if (!key || key === 'name:') return;

    let entry = playerAcc.get(key);
    if (!entry) {
      entry = {
        chave: key,
        associadoId: matchedAssoc?.id || associadoId,
        nomeDisplay: matchedAssoc
          ? matchedAssoc.apelido || matchedAssoc.nome
          : cleanName || rawNome,
        associado: matchedAssoc,
        campeonatos: 0,
        copas: 0,
        recopas: 0,
        aConfirmar: false,
        conquistas: [],
        seenEditionKeys: new Set(),
      };
      playerAcc.set(key, entry);
    }

    if (entry.seenEditionKeys.has(editionKey)) {
      if (itemConfirmar || conquista.confirmar) {
        entry.aConfirmar = true;
      }
      return;
    }
    entry.seenEditionKeys.add(editionKey);

    if (conquista.tipo === 'campeonato') entry.campeonatos += 1;
    else if (conquista.tipo === 'copa') entry.copas += 1;
    else entry.recopas += 1;

    const itemNeedsConfirm = Boolean(itemConfirmar || conquista.confirmar);
    if (itemNeedsConfirm) entry.aConfirmar = true;
    entry.conquistas.push({
      ...conquista,
      confirmar: itemNeedsConfirm || undefined,
    });
  };

  const addTeamTitle = (params: {
    rawTeamName: string;
    teamOverride?: TimeCampeonato;
    conquista: ConquistaTituloItem;
    editionKey: string;
  }) => {
    const { rawTeamName, teamOverride, conquista, editionKey } = params;
    if (isPlaceholderTeamName(rawTeamName)) return;

    const cleanDisplay = rawTeamName.replace(/\([^)]*confirmar[^)]*\)/gi, '').trim();
    const normKey = normalizeTeamEscudoKey(cleanDisplay || rawTeamName);
    if (!normKey) return;

    const matchedTeam = teamOverride || teamByNormKey.get(normKey);
    let entry = teamAcc.get(normKey);
    if (!entry) {
      entry = {
        chave: normKey,
        nomeDisplay: matchedTeam?.nomeTime || cleanDisplay || rawTeamName,
        team: matchedTeam,
        campeonatos: 0,
        copas: 0,
        recopas: 0,
        aConfirmar: false,
        conquistas: [],
        seenEditionKeys: new Set(),
      };
      teamAcc.set(normKey, entry);
    }

    if (entry.seenEditionKeys.has(editionKey)) return;
    entry.seenEditionKeys.add(editionKey);

    if (conquista.tipo === 'campeonato') entry.campeonatos += 1;
    else if (conquista.tipo === 'copa') entry.copas += 1;
    else entry.recopas += 1;

    if (conquista.confirmar) entry.aConfirmar = true;
    entry.conquistas.push(conquista);
  };

  // (a) Campeões históricos e Copas Vinícius Moreira
  for (const c of campeoesHistoricos) {
    const isCopa =
      c.nomeCopa === 'Copa Vinícius Moreira' ||
      c.id.startsWith('hist-copa-') ||
      (c.temaCampeonato || '').toLowerCase().includes('vinícius moreira') ||
      (c.temaCampeonato || '').toLowerCase().includes('vinicius moreira');

    const tipo: TipoTituloConquista = isCopa ? 'copa' : 'campeonato';
    const hasDefinedTeam = !isPlaceholderTeamName(c.nomeTimeCampeao);
    const conquistaBase: ConquistaTituloItem = {
      id: `hist:${c.id}`,
      tipo,
      rotulo: c.rotuloEdicao || `${c.numeroEdicao ?? ''}ª Edição`,
      tema: c.temaCampeonato && c.temaCampeonato !== 'A preencher' ? c.temaCampeonato : undefined,
      ano: c.ano ?? null,
      timeNome: hasDefinedTeam ? c.nomeTimeCampeao : undefined,
      confirmar: Boolean(c.confirmar),
    };

    if (hasDefinedTeam) {
      addTeamTitle({
        rawTeamName: c.nomeTimeCampeao,
        conquista: conquistaBase,
        editionKey: `hist:${c.id}`,
      });
    }

    // Para jogadores, contamos mesmo se nomeTimeCampeao ainda estiver "A preencher" / "A definir" (ex.: hist-1, hist-3, hist-5, hist-6)
    const rosterItems: CampeaoElencoItem[] =
      c.elencoDetalhado && c.elencoDetalhado.length > 0
        ? c.elencoDetalhado
        : (c.jogadoresCampeoes || []).map((nome, idx) => ({
            id: `leg-${c.id}-${idx}`,
            nome,
            confirmar: nome.toLowerCase().includes('confirmar') || undefined,
            vagaPreencher:
              nome.toLowerCase().includes('preencher') ||
              nome.toLowerCase().includes('vago') ||
              undefined,
          }));

    for (const item of rosterItems) {
      if (isPlaceholderPlayerName(item)) continue;
      addPlayerTitle({
        associadoId: item.associadoId,
        rawNome: item.nome,
        conquista: conquistaBase,
        editionKey: `hist:${c.id}`,
        itemConfirmar: Boolean(item.confirmar || c.confirmar),
      });
    }
  }

  // (b) Recopas anuais
  for (const r of recopas) {
    if (isPlaceholderTeamName(r.vencedorRecopa)) continue;
    const rotuloRecopa = r.ano ? `RECOPA ${r.ano}` : r.titulo || 'RECOPA';
    const conquistaRecopa: ConquistaTituloItem = {
      id: `recopa:${r.id}`,
      tipo: 'recopa',
      rotulo: rotuloRecopa,
      tema: r.titulo && r.titulo !== rotuloRecopa ? r.titulo : undefined,
      ano: r.ano,
      timeNome: r.vencedorRecopa,
    };

    addTeamTitle({
      rawTeamName: r.vencedorRecopa,
      conquista: conquistaRecopa,
      editionKey: `recopa:${r.id}`,
    });

    const edicaoVencedora =
      !r.elencoDetalhado || r.elencoDetalhado.length === 0
        ? getRecopaEdicaoVencedora(r, campeoesHistoricos)
        : undefined;

    const recopaRosterItems: CampeaoElencoItem[] =
      r.elencoDetalhado && r.elencoDetalhado.length > 0
        ? r.elencoDetalhado
        : edicaoVencedora
        ? edicaoVencedora.elencoDetalhado && edicaoVencedora.elencoDetalhado.length > 0
          ? edicaoVencedora.elencoDetalhado
          : (edicaoVencedora.jogadoresCampeoes || []).map((nome, idx) => ({
              id: `leg-rec-${r.id}-${idx}`,
              nome,
              confirmar: nome.toLowerCase().includes('confirmar') || undefined,
              vagaPreencher:
                nome.toLowerCase().includes('preencher') ||
                nome.toLowerCase().includes('vago') ||
                undefined,
            }))
        : [];

    for (const item of recopaRosterItems) {
      if (isPlaceholderPlayerName(item)) continue;
      addPlayerTitle({
        associadoId: item.associadoId,
        rawNome: item.nome,
        conquista: conquistaRecopa,
        editionKey: `recopa:${r.id}`,
        itemConfirmar: Boolean(item.confirmar),
      });
    }
  }

  // (c) Campeonato atual apenas quando oficialmente finalizado com vencedor da Final definido
  const currentChampWinner = resolveFinalChampionTeam({
    campeonatoAtual,
    jogos,
    eventos,
    sumulas,
    times,
  });
  const alreadyHasCurrentInHist = Boolean(
    campeonatoAtual &&
      campeoesHistoricos.some(
        (c) =>
          (c.numeroEdicao === campeonatoAtual.numeroEdicao ||
            c.id === `hist-${campeonatoAtual.numeroEdicao}`) &&
          !isPlaceholderTeamName(c.nomeTimeCampeao)
      )
  );
  if (campeonatoAtual && currentChampWinner && !alreadyHasCurrentInHist) {
    const editionKey = `camp:${campeonatoAtual.id}`;
    const conquistaAtual: ConquistaTituloItem = {
      id: editionKey,
      tipo: 'campeonato',
      rotulo: campeonatoAtual.rotuloEdicao || `${campeonatoAtual.numeroEdicao}ª Edição`,
      tema: campeonatoAtual.tema,
      ano: campeonatoAtual.ano,
      timeNome: currentChampWinner.nomeTime,
    };

    addTeamTitle({
      rawTeamName: currentChampWinner.nomeTime,
      teamOverride: currentChampWinner,
      conquista: conquistaAtual,
      editionKey,
    });

    const winnerRoster = getRosterPlayersForTeam(currentChampWinner.id, associados, []);
    for (const player of winnerRoster) {
      addPlayerTitle({
        associadoId: player.id,
        rawNome: player.apelido || player.nome,
        conquista: conquistaAtual,
        editionKey,
      });
    }
  }

  // Ordenar e calcular posições compartilhadas (1º, 1º, 3º)
  const rawJogadores = Array.from(playerAcc.values())
    .map((e) => {
      const total = e.campeonatos + e.copas + e.recopas;
      return {
        chave: e.chave,
        associadoId: e.associadoId,
        nomeDisplay: e.nomeDisplay,
        associado: e.associado,
        team: e.associado?.timeId ? teamById.get(e.associado.timeId) : undefined,
        total,
        campeonatos: e.campeonatos,
        copas: e.copas,
        recopas: e.recopas,
        posicao: 1,
        aConfirmar: e.aConfirmar,
        conquistas: e.conquistas,
      };
    })
    .filter((x) => x.total > 0)
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.campeonatos - a.campeonatos ||
        a.nomeDisplay.localeCompare(b.nomeDisplay, 'pt-BR')
    );

  const porJogador: RankingTituloJogadorItem[] = rawJogadores.map((item, idx, arr) => ({
    ...item,
    posicao: idx > 0 && arr[idx - 1].total === item.total ? arr[idx - 1].posicao : idx + 1,
  }));
  // Propaga a posição calculada no array final para empates consecutivos
  for (let i = 1; i < porJogador.length; i++) {
    if (porJogador[i].total === porJogador[i - 1].total) {
      porJogador[i].posicao = porJogador[i - 1].posicao;
    } else {
      porJogador[i].posicao = i + 1;
    }
  }

  const rawTimes = Array.from(teamAcc.values())
    .map((e) => {
      const total = e.campeonatos + e.copas + e.recopas;
      return {
        chave: e.chave,
        nomeDisplay: e.nomeDisplay,
        team: e.team,
        total,
        campeonatos: e.campeonatos,
        copas: e.copas,
        recopas: e.recopas,
        posicao: 1,
        aConfirmar: e.aConfirmar,
        conquistas: e.conquistas,
      };
    })
    .filter((x) => x.total > 0)
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.campeonatos - a.campeonatos ||
        a.nomeDisplay.localeCompare(b.nomeDisplay, 'pt-BR')
    );

  const porTime: RankingTituloTimeItem[] = rawTimes.map((item, idx) => ({
    ...item,
    posicao: idx + 1,
  }));
  for (let i = 1; i < porTime.length; i++) {
    if (porTime[i].total === porTime[i - 1].total) {
      porTime[i].posicao = porTime[i - 1].posicao;
    } else {
      porTime[i].posicao = i + 1;
    }
  }

  // Virgens de Títulos: Associados oficiais ativos e aprovados (não visitantes) com 0 títulos
  const championAssocIds = new Set(
    porJogador.map((j) => j.associadoId).filter((id): id is string => Boolean(id))
  );

  const virgens: VirgemDeTituloItem[] = associados
    .filter(
      (a) =>
        a.ehAssociadoOficial === true &&
        a.perfil !== 'visitante' &&
        a.status === 'ativo' &&
        a.aprovado !== false &&
        !championAssocIds.has(a.id)
    )
    .map((a) => ({
      associadoId: a.id,
      nomeDisplay: a.apelido || a.nome,
      posicaoCampo: a.posicao,
      ehGoleiro: Boolean(a.ehGoleiro),
      ehCapitao: Boolean(a.ehCapitao),
      timeId: a.timeId,
      team: a.timeId ? teamById.get(a.timeId) : undefined,
    }))
    .sort((a, b) => a.nomeDisplay.localeCompare(b.nomeDisplay, 'pt-BR'));

  return {
    porJogador,
    porTime,
    virgens,
    hasAnyConfirmarJogador: porJogador.some((j) => j.aConfirmar),
    hasAnyConfirmarTime: porTime.some((t) => t.aConfirmar),
  };
}

export function rankingPorJogador(input: TitulosCalculoInput): RankingTituloJogadorItem[] {
  return calcularTitulos(input).porJogador;
}

export function rankingPorTime(input: TitulosCalculoInput): RankingTituloTimeItem[] {
  return calcularTitulos(input).porTime;
}

export function virgensDeTitulos(input: TitulosCalculoInput): VirgemDeTituloItem[] {
  return calcularTitulos(input).virgens;
}
