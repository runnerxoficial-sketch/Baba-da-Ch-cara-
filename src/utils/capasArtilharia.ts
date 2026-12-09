import {
  Associado,
  CampeaoHistorico,
  Campeonato,
  CapasConfig,
  EventoPontuacao,
  EventoPontuacaoTime,
  GolRegistro,
  Jogo,
  JogoEvento,
  SumulaJogo,
} from '../types/club';
import { calcularEstatisticasJogadores } from './tournamentEngine';

export interface CapaEventoDetalhe {
  eventoId: string;
  titulo: string;
  data: string;
  tipo: EventoPontuacao['tipo'];
  papel: 'campeao' | 'vice';
  pontos: number;
}

export interface RankingCapasItem {
  associado: Associado;
  totalCapas: number;
  babas: number;
  quadrangulares: number;
  campeonatos: number;
  eventosDetalhe: CapaEventoDetalhe[];
}

export interface ArtilhariaAnoItem {
  associado: Associado;
  totalGols: number;
  golsBabas: number;
  golsQuadrangulares: number;
  golsCampeonato: number;
  eventosDisputados: number;
  mediaPorEvento: number;
}

export function normalizeNameKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findDuplicatePlayersInTeams(
  times: EventoPontuacaoTime[],
  associadosMap: Map<string, Associado>
): Associado[] {
  const counts = new Map<string, number>();
  for (const t of times) {
    const uniqueInTeam = new Set(t.jogadorIds);
    for (const pid of uniqueInTeam) {
      counts.set(pid, (counts.get(pid) || 0) + 1);
    }
  }
  const dups: Associado[] = [];
  for (const [pid, count] of counts.entries()) {
    if (count > 1) {
      const a = associadosMap.get(pid);
      if (a) dups.push(a);
    }
  }
  return dups;
}

export function calcularRankingCapasDoAno(params: {
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  capasConfig: CapasConfig;
  ano: number;
  apenasGoleiros?: boolean;
}): RankingCapasItem[] {
  const { associados, eventosPontuacao, capasConfig, ano, apenasGoleiros = false } = params;
  const map = new Map<string, RankingCapasItem>();

  for (const a of associados) {
    if (apenasGoleiros && !(a.ehGoleiro || a.posicao === 'Goleiro')) continue;
    map.set(a.id, {
      associado: a,
      totalCapas: 0,
      babas: 0,
      quadrangulares: 0,
      campeonatos: 0,
      eventosDetalhe: [],
    });
  }

  const yearEvents = eventosPontuacao
    .filter((ev) => Number((ev.data || '').slice(0, 4)) === ano)
    .sort((a, b) => b.data.localeCompare(a.data));

  for (const ev of yearEvents) {
    const campTeam = ev.times.find((t) => t.id === ev.campeaoTimeId);
    const viceTeam =
      ev.viceTimeId && ev.viceTimeId !== ev.campeaoTimeId
        ? ev.times.find((t) => t.id === ev.viceTimeId)
        : undefined;

    if (campTeam) {
      const pts =
        typeof ev.pontosCustomCampeao === 'number' &&
        Number.isFinite(ev.pontosCustomCampeao) &&
        ev.pontosCustomCampeao >= 0
          ? ev.pontosCustomCampeao
          : ev.tipo === 'baba'
          ? capasConfig.baba
          : ev.tipo === 'quadrangular'
          ? capasConfig.quadrangularCampeao
          : capasConfig.campeonatoCampeao;

      if (pts > 0) {
        for (const pid of new Set(campTeam.jogadorIds)) {
          const item = map.get(pid);
          if (!item) continue;
          item.totalCapas += pts;
          if (ev.tipo === 'baba') item.babas += pts;
          else if (ev.tipo === 'quadrangular') item.quadrangulares += pts;
          else item.campeonatos += pts;
          item.eventosDetalhe.push({
            eventoId: ev.id,
            titulo: ev.titulo,
            data: ev.data,
            tipo: ev.tipo,
            papel: 'campeao',
            pontos: pts,
          });
        }
      }
    }

    if (viceTeam && ev.tipo === 'campeonato' && capasConfig.campeonatoVice > 0) {
      const pts = capasConfig.campeonatoVice;
      for (const pid of new Set(viceTeam.jogadorIds)) {
        const item = map.get(pid);
        if (!item) continue;
        item.totalCapas += pts;
        item.campeonatos += pts;
        item.eventosDetalhe.push({
          eventoId: ev.id,
          titulo: ev.titulo,
          data: ev.data,
          tipo: ev.tipo,
          papel: 'vice',
          pontos: pts,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalCapas !== a.totalCapas) return b.totalCapas - a.totalCapas;
    if (b.campeonatos !== a.campeonatos) return b.campeonatos - a.campeonatos;
    if (b.quadrangulares !== a.quadrangulares) return b.quadrangulares - a.quadrangulares;
    return (a.associado.apelido || a.associado.nome).localeCompare(
      b.associado.apelido || b.associado.nome,
      'pt-BR'
    );
  });
}

export interface AvulsoResumoItem {
  avulsoId: string;
  nome: string;
  pontos: number;
  gols: number;
  eventos: number;
}

export function calcularResumoAvulsosDoAno(params: {
  eventosPontuacao: EventoPontuacao[];
  capasConfig: CapasConfig;
  ano: number;
}): AvulsoResumoItem[] {
  const { eventosPontuacao, capasConfig, ano } = params;
  const map = new Map<string, AvulsoResumoItem>();

  const yearEvents = eventosPontuacao.filter(
    (ev) => Number((ev.data || '').slice(0, 4)) === ano
  );

  for (const ev of yearEvents) {
    const pts =
      typeof ev.pontosCustomCampeao === 'number' &&
      Number.isFinite(ev.pontosCustomCampeao) &&
      ev.pontosCustomCampeao >= 0
        ? ev.pontosCustomCampeao
        : ev.tipo === 'baba'
        ? capasConfig.baba
        : ev.tipo === 'quadrangular'
        ? capasConfig.quadrangularCampeao
        : capasConfig.campeonatoCampeao;

    for (const t of ev.times) {
      const isChamp = t.id === ev.campeaoTimeId;
      for (const av of t.avulsos || []) {
        const key = av.nome.trim().toLowerCase();
        if (!key) continue;
        const curr = map.get(key) || {
          avulsoId: av.id,
          nome: av.nome,
          pontos: 0,
          gols: 0,
          eventos: 0,
        };
        curr.eventos += 1;
        if (isChamp && pts > 0) curr.pontos += pts;
        map.set(key, curr);
      }
    }

    for (const ga of ev.golsAvulsos || []) {
      const key = (ga.nome || '').trim().toLowerCase();
      if (!key || ga.quantidade <= 0) continue;
      const curr = map.get(key) || {
        avulsoId: ga.avulsoId,
        nome: ga.nome,
        pontos: 0,
        gols: 0,
        eventos: 0,
      };
      curr.gols += ga.quantidade;
      map.set(key, curr);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.pontos - a.pontos || b.gols - a.gols || a.nome.localeCompare(b.nome, 'pt-BR')
  );
}

export function calcularArtilhariaDoAno(params: {
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  campeonatoAtual: Campeonato;
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  golsLegacy?: GolRegistro[];
  ano: number;
  filtroCompeticao?: 'todas' | 'baba' | 'quadrangular' | 'campeonato';
}): ArtilhariaAnoItem[] {
  const {
    associados,
    eventosPontuacao,
    campeonatoAtual,
    jogos,
    eventos,
    sumulas,
    golsLegacy = [],
    ano,
    filtroCompeticao = 'todas',
  } = params;

  const map = new Map<
    string,
    {
      associado: Associado;
      golsBabas: number;
      golsQuadrangulares: number;
      golsCampeonato: number;
      eventosBabaQuad: Set<string>;
      jogosCampeonato: number;
    }
  >();

  for (const a of associados) {
    map.set(a.id, {
      associado: a,
      golsBabas: 0,
      golsQuadrangulares: 0,
      golsCampeonato: 0,
      eventosBabaQuad: new Set(),
      jogosCampeonato: 0,
    });
  }

  // 1) Gols do Campeonato (gol + penalti_marcado; NUNCA gol_contra) filtrados pelo ano
  const jogosDoAno = jogos.filter((j) => {
    if (j.dataIso && /^\d{4}/.test(j.dataIso)) {
      return Number(j.dataIso.slice(0, 4)) === ano;
    }
    return campeonatoAtual.ano === ano;
  });

  if (jogosDoAno.length > 0) {
    const campStats = calcularEstatisticasJogadores(
      associados,
      jogosDoAno,
      eventos,
      sumulas,
      golsLegacy
    );
    for (const [pid, st] of Object.entries(campStats)) {
      const rec = map.get(pid);
      if (!rec) continue;
      rec.golsCampeonato += st.gols;
      rec.jogosCampeonato += st.jogos;
    }
  }

  // 2) Gols de Babas e Quadrangulares (NÃO soma eventosPontuacao.tipo === 'campeonato' para não duplicar)
  const yearNonChampEvents = eventosPontuacao.filter(
    (ev) => ev.tipo !== 'campeonato' && Number((ev.data || '').slice(0, 4)) === ano
  );

  for (const ev of yearNonChampEvents) {
    for (const t of ev.times) {
      for (const pid of t.jogadorIds) {
        map.get(pid)?.eventosBabaQuad.add(ev.id);
      }
    }
    for (const golItem of ev.gols || []) {
      const qtd = Math.max(0, Math.trunc(Number(golItem.quantidade) || 0));
      if (qtd <= 0) continue;
      const rec = map.get(golItem.jogadorId);
      if (!rec) continue;
      rec.eventosBabaQuad.add(ev.id);
      if (ev.tipo === 'baba') rec.golsBabas += qtd;
      else if (ev.tipo === 'quadrangular') rec.golsQuadrangulares += qtd;
    }
  }

  return Array.from(map.values())
    .map((rec): ArtilhariaAnoItem => {
      const totalGols =
        filtroCompeticao === 'baba'
          ? rec.golsBabas
          : filtroCompeticao === 'quadrangular'
          ? rec.golsQuadrangulares
          : filtroCompeticao === 'campeonato'
          ? rec.golsCampeonato
          : rec.golsBabas + rec.golsQuadrangulares + rec.golsCampeonato;

      const eventosDisputados =
        filtroCompeticao === 'baba' || filtroCompeticao === 'quadrangular'
          ? rec.eventosBabaQuad.size
          : filtroCompeticao === 'campeonato'
          ? rec.jogosCampeonato
          : rec.eventosBabaQuad.size + rec.jogosCampeonato;

      const mediaPorEvento =
        eventosDisputados > 0
          ? Number((totalGols / eventosDisputados).toFixed(2))
          : 0;

      return {
        associado: rec.associado,
        totalGols,
        golsBabas: rec.golsBabas,
        golsQuadrangulares: rec.golsQuadrangulares,
        golsCampeonato: rec.golsCampeonato,
        eventosDisputados,
        mediaPorEvento,
      };
    })
    .sort((a, b) => {
      if (b.totalGols !== a.totalGols) return b.totalGols - a.totalGols;
      if (b.golsCampeonato !== a.golsCampeonato) return b.golsCampeonato - a.golsCampeonato;
      if (b.mediaPorEvento !== a.mediaPorEvento) return b.mediaPorEvento - a.mediaPorEvento;
      return (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      );
    });
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const DEFAULT_TEAM_NAMES = [
  'Time A (Verde)',
  'Time B (Preto)',
  'Time C (Azul)',
  'Time D (Branco)',
  'Time E (Amarelo)',
];

export function sortearTimesBalanceados(params: {
  participantesIds: string[];
  associados: Associado[];
  qtdTimes: number;
}): EventoPontuacaoTime[] {
  const { participantesIds, associados, qtdTimes } = params;
  const safeQtd = Math.max(2, Math.min(5, Math.trunc(qtdTimes || 2)));
  const assocMap = new Map(associados.map((a) => [a.id, a]));

  const uniquePlayers = Array.from(new Set(participantesIds))
    .map((id) => assocMap.get(id))
    .filter((a): a is Associado => Boolean(a));

  const goleiros: Associado[] = [];
  const defensores: Associado[] = [];
  const meias: Associado[] = [];
  const atacantesELinha: Associado[] = [];

  for (const p of uniquePlayers) {
    if (p.ehGoleiro || p.posicao === 'Goleiro') goleiros.push(p);
    else if (p.posicao === 'Zagueiro' || p.posicao === 'Lateral') defensores.push(p);
    else if (p.posicao === 'Meio-campo') meias.push(p);
    else atacantesELinha.push(p);
  }

  const orderedPool = [
    ...shuffleArray(goleiros),
    ...shuffleArray(defensores),
    ...shuffleArray(meias),
    ...shuffleArray(atacantesELinha),
  ];

  const teams: EventoPontuacaoTime[] = Array.from({ length: safeQtd }, (_, idx) => ({
    id: `time-sort-${idx + 1}`,
    nome: DEFAULT_TEAM_NAMES[idx] || `Time ${idx + 1}`,
    jogadorIds: [],
  }));

  // Distribuição em cobra (snake draft) por faixa de posição para manter equilíbrio numérico e tático
  orderedPool.forEach((player, idx) => {
    const round = Math.floor(idx / safeQtd);
    const posInRound = idx % safeQtd;
    const teamIdx = round % 2 === 0 ? posInRound : safeQtd - 1 - posInRound;
    teams[teamIdx].jogadorIds.push(player.id);
  });

  return teams;
}

export function isHistoricoElegivelParaImportar(camp: CampeaoHistorico): boolean {
  const rawChamp = (camp.nomeTimeCampeao || '').trim().toLowerCase();
  if (
    !rawChamp ||
    rawChamp.includes('a preencher') ||
    rawChamp.includes('a definir') ||
    rawChamp.includes('em disputa')
  ) {
    return false;
  }
  const hasRoster =
    (camp.elencoDetalhado && camp.elencoDetalhado.some((e) => !e.vagaPreencher)) ||
    (camp.jogadoresCampeoes &&
      camp.jogadoresCampeoes.some((n) => !n.toLowerCase().includes('preencher')));
  return Boolean(hasRoster);
}

export function converterHistoricoParaEvento(params: {
  camp: CampeaoHistorico;
  associados: Associado[];
}): EventoPontuacao {
  const { camp, associados } = params;
  const nameLookup = new Map<string, string>();
  for (const a of associados) {
    const k1 = normalizeNameKey(a.nome);
    const k2 = normalizeNameKey(a.apelido || '');
    if (k1) nameLookup.set(k1, a.id);
    if (k2) nameLookup.set(k2, a.id);
  }

  const matchedIds = new Set<string>();
  for (const item of camp.elencoDetalhado || []) {
    if (item.vagaPreencher) continue;
    if (item.associadoId && associados.some((a) => a.id === item.associadoId)) {
      matchedIds.add(item.associadoId);
    } else {
      const found = nameLookup.get(normalizeNameKey(item.nome));
      if (found) matchedIds.add(found);
    }
  }
  if (matchedIds.size === 0) {
    for (const rawName of camp.jogadoresCampeoes || []) {
      const key = normalizeNameKey(rawName);
      if (!key || key.includes('preencher')) continue;
      const found = nameLookup.get(key);
      if (found) matchedIds.add(found);
    }
  }

  const inferredYear =
    camp.ano ??
    (camp.dataInicio && /^\d{4}/.test(camp.dataInicio)
      ? Number(camp.dataInicio.slice(0, 4))
      : new Date().getFullYear());
  const data =
    camp.dataInicio && /^\d{4}-\d{2}-\d{2}/.test(camp.dataInicio)
      ? camp.dataInicio
      : `${inferredYear}-12-01`;

  const campTeamId = `imp-camp-${camp.id}`;
  const viceName = (camp.nomeVice || '').trim();
  const hasVice =
    Boolean(viceName) &&
    !viceName.toLowerCase().includes('preencher') &&
    !viceName.toLowerCase().includes('definir');

  const times: EventoPontuacaoTime[] = [
    {
      id: campTeamId,
      nome: camp.nomeTimeCampeao,
      jogadorIds: Array.from(matchedIds),
    },
  ];
  let viceTimeId: string | undefined;
  if (hasVice) {
    viceTimeId = `imp-vice-${camp.id}`;
    times.push({
      id: viceTimeId,
      nome: viceName,
      jogadorIds: [],
    });
  }

  return {
    id: `ev-hist-${camp.id}`,
    data,
    tipo: 'campeonato',
    titulo:
      camp.temaCampeonato && camp.temaCampeonato !== 'A preencher'
        ? `${camp.rotuloEdicao} · ${camp.temaCampeonato}`
        : camp.rotuloEdicao,
    times,
    campeaoTimeId: campTeamId,
    ...(viceTimeId ? { viceTimeId } : {}),
    gols: [],
    observacoes: camp.observacoes || `Importado do histórico (${camp.rotuloEdicao}).`,
    campeaoHistoricoId: camp.id,
  };
}
