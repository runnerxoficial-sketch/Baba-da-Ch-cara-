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
  PlanilhaAnualAtletaRegistro,
  SumulaJogo,
} from '../types/club';
import {
  buildAssociadoCandidateTokens,
  buildFirstNameTokenCounts,
  calcularEstatisticasJogadores,
  getAssociadoApelidosList,
  normalizePersonToken,
  resolverAssociadoParaItemElenco,
} from './tournamentEngine';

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
  planilhaCapas?: number;
  golsSofridos?: number;
  jogosPlanilha?: number;
  eventosDetalhe: CapaEventoDetalhe[];
}

export interface ArtilhariaAnoItem {
  associado: Associado;
  totalGols: number;
  golsBabas: number;
  golsQuadrangulares: number;
  golsCampeonato: number;
  golsPlanilha?: number;
  golsSofridos?: number;
  eventosDisputados: number;
  mediaPorEvento: number;
}

export type AuditMatchStatus =
  | 'vinculado_exato'
  | 'vinculado_apelido'
  | 'ambiguo'
  | 'sem_vinculo';

export interface NomeAuditResultado {
  nomeOriginal: string;
  nomeNormalizado: string;
  status: AuditMatchStatus;
  associado?: Associado;
  motivo: string;
  sugestoes: Associado[];
}

export function isAtletaGoleiro(
  a?: Pick<Associado, 'ehGoleiro' | 'posicao'> | null
): boolean {
  if (!a) return false;
  return Boolean(a.ehGoleiro || a.posicao === 'Goleiro');
}

export function atribuirApelidoSemDuplicar(
  associado: Associado,
  novoApelidoRaw: string
): Pick<Associado, 'apelidos' | 'apelidosHistoricos'> {
  const cleaned = (novoApelidoRaw || '').trim();
  const existentes = getAssociadoApelidosList(associado);
  if (!cleaned) {
    return {
      apelidos: existentes,
      apelidosHistoricos: existentes,
    };
  }
  const normNovo = normalizePersonToken(cleaned);
  const normNome = normalizePersonToken(associado.nome);
  const normApelidoMain = normalizePersonToken(associado.apelido || '');
  const jaExiste =
    normNovo === normNome ||
    normNovo === normApelidoMain ||
    existentes.some((al) => normalizePersonToken(al) === normNovo);

  const listaFinal = jaExiste ? existentes : [...existentes, cleaned];
  return {
    apelidos: listaFinal,
    apelidosHistoricos: listaFinal,
  };
}

export function auditarNomeExtraidoContraAssociados(params: {
  rawNome: string;
  associados: Associado[];
  explicitAssociadoId?: string;
  preferGoleiro?: boolean;
  firstTokenCounts?: Map<string, number>;
}): NomeAuditResultado {
  const {
    rawNome,
    associados,
    explicitAssociadoId,
    preferGoleiro,
    firstTokenCounts: providedCounts,
  } = params;
  const cleaned = (rawNome || '').trim();
  const norm = normalizePersonToken(cleaned);
  const counts = providedCounts || buildFirstNameTokenCounts(associados);

  if (!norm) {
    return {
      nomeOriginal: rawNome,
      nomeNormalizado: '',
      status: 'sem_vinculo',
      motivo: 'Nome vazio',
      sugestoes: [],
    };
  }

  // 1) Usa exatamente o mesmo resolvedor oficial da Auditoria de Títulos (rankingTitulos.ts / tournamentEngine.ts)
  const resolved = resolverAssociadoParaItemElenco(
    {
      id: 'audit-img',
      nome: cleaned,
      associadoId: explicitAssociadoId,
    },
    associados,
    counts
  );

  if (resolved.status === 'vinculado' && resolved.associado) {
    const a = resolved.associado;
    const normNome = normalizePersonToken(a.nome);
    const normApelido = normalizePersonToken(a.apelido || '');
    const isExactPrimary = norm === normNome || (normApelido.length >= 3 && norm === normApelido);
    return {
      nomeOriginal: rawNome,
      nomeNormalizado: norm,
      status: isExactPrimary && !explicitAssociadoId ? 'vinculado_exato' : 'vinculado_apelido',
      associado: a,
      motivo:
        resolved.matchSource === 'id'
          ? 'Vinculado ao perfil selecionado'
          : isExactPrimary
          ? 'Correspondência exata (Auditoria de Títulos)'
          : 'Reconhecido por apelido/variação (Auditoria de Títulos)',
      sugestoes: [],
    };
  }

  // 2) Detecta ambiguidade ou gera sugestões ordenadas por afinidade (considerando posição e apelidos)
  const rawTokens = norm.split(' ').filter((t) => t.length >= 2);
  const candidateScores: Array<{ a: Associado; score: number }> = [];

  for (const a of associados) {
    const tokens = buildAssociadoCandidateTokens(a, counts);
    const aNormNome = normalizePersonToken(a.nome);
    const aNormAp = normalizePersonToken(a.apelido || '');
    const aliasesNorm = getAssociadoApelidosList(a).map((al) => normalizePersonToken(al));
    let score = 0;

    if (tokens.has(norm)) score += 100;
    else if (aliasesNorm.some((al) => al === norm)) score += 95;
    else {
      const wordsInA = new Set(
        [aNormNome, aNormAp, ...aliasesNorm]
          .join(' ')
          .split(' ')
          .filter((t) => t.length >= 2)
      );
      let hits = 0;
      for (const rt of rawTokens) {
        if (wordsInA.has(rt)) hits += 1;
        else {
          for (const wa of wordsInA) {
            if (wa.startsWith(rt) || rt.startsWith(wa)) {
              hits += 0.6;
              break;
            }
          }
        }
      }
      if (hits > 0) score += Math.round((hits / Math.max(1, rawTokens.length)) * 70);
    }

    if (score > 0 && typeof preferGoleiro === 'boolean') {
      if (isAtletaGoleiro(a) === preferGoleiro) score += 12;
    }
    if (score > 0) candidateScores.push({ a, score });
  }

  candidateScores.sort(
    (x, y) =>
      y.score - x.score ||
      (x.a.apelido || x.a.nome).localeCompare(y.a.apelido || y.a.nome, 'pt-BR')
  );

  const sugestoes = candidateScores.slice(0, 6).map((c) => c.a);
  const firstTok = rawTokens[0] || '';
  const isAmbiguo =
    (firstTok.length >= 3 && (counts.get(firstTok) || 0) > 1) ||
    candidateScores.filter((c) => c.score >= 70).length > 1;

  return {
    nomeOriginal: rawNome,
    nomeNormalizado: norm,
    status: isAmbiguo ? 'ambiguo' : 'sem_vinculo',
    motivo: isAmbiguo
      ? 'Mais de um atleta compatível — confirme ou atribua o apelido'
      : 'Sem vínculo encontrado na Auditoria de Títulos — atribua a um perfil existente',
    sugestoes,
  };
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
  apenasLinha?: boolean;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
}): RankingCapasItem[] {
  const {
    associados,
    eventosPontuacao,
    capasConfig,
    ano,
    apenasGoleiros = false,
    apenasLinha = false,
    planilhaRegistros = [],
  } = params;
  const map = new Map<string, RankingCapasItem>();

  for (const a of associados) {
    const gk = isAtletaGoleiro(a);
    if (apenasGoleiros && !gk) continue;
    if (apenasLinha && gk) continue;
    map.set(a.id, {
      associado: a,
      totalCapas: 0,
      babas: 0,
      quadrangulares: 0,
      campeonatos: 0,
      planilhaCapas: 0,
      golsSofridos: 0,
      jogosPlanilha: 0,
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

  // Soma registros importados/editados via Planilha Anual (respeitando separação Linha × Goleiros)
  const firstCounts = buildFirstNameTokenCounts(associados);
  for (const reg of planilhaRegistros) {
    if (Number(reg.ano) !== ano) continue;
    if (apenasGoleiros && !reg.ehGoleiro) continue;
    if (apenasLinha && reg.ehGoleiro) continue;

    const resolved = resolverAssociadoParaItemElenco(
      {
        id: reg.id,
        nome: reg.nomeExtraido,
        associadoId: reg.associadoId,
      },
      associados,
      firstCounts
    );
    const pid = resolved.associado?.id || reg.associadoId;
    if (!pid) continue;
    const item = map.get(pid);
    if (!item) continue;

    const capasVal = Math.max(0, Number(reg.capas) || 0);
    const gsVal = Math.max(0, Math.trunc(Number(reg.golsSofridos) || 0));
    const jogosVal = Math.max(0, Math.trunc(Number(reg.jogos) || 0));

    item.planilhaCapas = (item.planilhaCapas || 0) + capasVal;
    item.golsSofridos = (item.golsSofridos || 0) + gsVal;
    item.jogosPlanilha = (item.jogosPlanilha || 0) + jogosVal;
    item.totalCapas += capasVal;

    if (capasVal > 0) {
      item.eventosDetalhe.push({
        eventoId: `planilha-${reg.id}`,
        titulo: reg.observacao?.trim() || `Planilha Anual ${ano}${reg.ehGoleiro ? ' (Goleiros)' : ''}`,
        data: `${ano}-12-31`,
        tipo: 'baba',
        papel: 'campeao',
        pontos: capasVal,
      });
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

export function calcularRankingCapasSeparado(params: {
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  capasConfig: CapasConfig;
  ano: number;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
}): {
  jogadoresLinha: RankingCapasItem[];
  goleiros: RankingCapasItem[];
} {
  return {
    jogadoresLinha: calcularRankingCapasDoAno({
      ...params,
      apenasLinha: true,
      apenasGoleiros: false,
    }),
    goleiros: calcularRankingCapasDoAno({
      ...params,
      apenasLinha: false,
      apenasGoleiros: true,
    }),
  };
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
  apenasGoleiros?: boolean;
  apenasLinha?: boolean;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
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
    apenasGoleiros = false,
    apenasLinha = false,
    planilhaRegistros = [],
  } = params;

  const map = new Map<
    string,
    {
      associado: Associado;
      golsBabas: number;
      golsQuadrangulares: number;
      golsCampeonato: number;
      golsPlanilha: number;
      golsSofridos: number;
      jogosPlanilha: number;
      eventosBabaQuad: Set<string>;
      jogosCampeonato: number;
    }
  >();

  for (const a of associados) {
    const gk = isAtletaGoleiro(a);
    if (apenasGoleiros && !gk) continue;
    if (apenasLinha && gk) continue;
    map.set(a.id, {
      associado: a,
      golsBabas: 0,
      golsQuadrangulares: 0,
      golsCampeonato: 0,
      golsPlanilha: 0,
      golsSofridos: 0,
      jogosPlanilha: 0,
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

  // 3) Gols e jogos importados via Planilha Anual (respeitando separação Linha × Goleiros)
  if (filtroCompeticao === 'todas' || filtroCompeticao === 'baba') {
    const firstCounts = buildFirstNameTokenCounts(associados);
    for (const reg of planilhaRegistros) {
      if (Number(reg.ano) !== ano) continue;
      if (apenasGoleiros && !reg.ehGoleiro) continue;
      if (apenasLinha && reg.ehGoleiro) continue;

      const resolved = resolverAssociadoParaItemElenco(
        {
          id: reg.id,
          nome: reg.nomeExtraido,
          associadoId: reg.associadoId,
        },
        associados,
        firstCounts
      );
      const pid = resolved.associado?.id || reg.associadoId;
      if (!pid) continue;
      const rec = map.get(pid);
      if (!rec) continue;

      const gVal = Math.max(0, Math.trunc(Number(reg.gols) || 0));
      const jVal = Math.max(0, Math.trunc(Number(reg.jogos) || 0));
      const gsVal = Math.max(0, Math.trunc(Number(reg.golsSofridos) || 0));

      rec.golsPlanilha += gVal;
      rec.jogosPlanilha += jVal;
      rec.golsSofridos += gsVal;
      if (filtroCompeticao === 'baba') {
        rec.golsBabas += gVal;
      }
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
          : rec.golsBabas + rec.golsQuadrangulares + rec.golsCampeonato + rec.golsPlanilha;

      const eventosDisputados =
        filtroCompeticao === 'baba'
          ? rec.eventosBabaQuad.size + rec.jogosPlanilha
          : filtroCompeticao === 'quadrangular'
          ? rec.eventosBabaQuad.size
          : filtroCompeticao === 'campeonato'
          ? rec.jogosCampeonato
          : rec.eventosBabaQuad.size + rec.jogosCampeonato + rec.jogosPlanilha;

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
        golsPlanilha: rec.golsPlanilha,
        golsSofridos: rec.golsSofridos,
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

export function calcularArtilhariaSeparada(params: {
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  campeonatoAtual: Campeonato;
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  golsLegacy?: GolRegistro[];
  ano: number;
  filtroCompeticao?: 'todas' | 'baba' | 'quadrangular' | 'campeonato';
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
}): {
  jogadoresLinha: ArtilhariaAnoItem[];
  goleiros: ArtilhariaAnoItem[];
} {
  return {
    jogadoresLinha: calcularArtilhariaDoAno({
      ...params,
      apenasLinha: true,
      apenasGoleiros: false,
    }),
    goleiros: calcularArtilhariaDoAno({
      ...params,
      apenasLinha: false,
      apenasGoleiros: true,
    }),
  };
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
