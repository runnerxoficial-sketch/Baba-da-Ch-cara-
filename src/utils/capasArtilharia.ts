import {
  Associado,
  CampeaoHistorico,
  Campeonato,
  CapasConfig,
  CapasZeroBackup,
  CapasZeroLogEntry,
  ClubStoreState,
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
  isMarcacaoGoleiro,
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
  categoriaContada?: 'linha' | 'goleiro';
  papelNaoInformado?: boolean;
  fonte?: 'evento' | 'planilha';
  observacao?: string;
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
  papeisNaoInformados?: number;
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
  a?: Pick<Associado, 'ehGoleiro' | 'posicao' | 'nome' | 'apelido'> | null
): boolean {
  if (!a) return false;
  return isMarcacaoGoleiro(a.apelido || a.nome, {
    ehGoleiro: a.ehGoleiro,
    posicao: a.posicao,
  });
}

export function atuaComoGoleiro(
  a?: Pick<Associado, 'ehGoleiro' | 'posicao' | 'jogaLinhaEGol' | 'nome' | 'apelido'> | null
): boolean {
  if (!a) return false;
  return isAtletaGoleiro(a) || Boolean(a.jogaLinhaEGol);
}

export function atuaComoLinha(
  a?: Pick<Associado, 'ehGoleiro' | 'posicao' | 'jogaLinhaEGol' | 'nome' | 'apelido'> | null
): boolean {
  if (!a) return false;
  return !isAtletaGoleiro(a) || Boolean(a.jogaLinhaEGol);
}

export function resolveCategoriaJogadorNoEvento(
  associado: Pick<Associado, 'ehGoleiro' | 'posicao' | 'jogaLinhaEGol' | 'nome' | 'apelido'> | null | undefined,
  posRaw?: string | null
): { categoria: 'linha' | 'goleiro'; papelNaoInformado: boolean } {
  const primaryIsGk = isAtletaGoleiro(associado);
  const cleaned = (posRaw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (cleaned) {
    if (isMarcacaoGoleiro(posRaw, { posicao: cleaned })) {
      return { categoria: 'goleiro', papelNaoInformado: false };
    }
    return { categoria: 'linha', papelNaoInformado: false };
  }

  return {
    categoria: primaryIsGk ? 'goleiro' : 'linha',
    papelNaoInformado: Boolean(associado?.jogaLinhaEGol),
  };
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
      if (preferGoleiro ? atuaComoGoleiro(a) : atuaComoLinha(a)) score += 12;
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
    if (apenasGoleiros && !atuaComoGoleiro(a)) continue;
    if (apenasLinha && !atuaComoLinha(a)) continue;
    map.set(a.id, {
      associado: a,
      totalCapas: 0,
      babas: 0,
      quadrangulares: 0,
      campeonatos: 0,
      planilhaCapas: 0,
      golsSofridos: 0,
      jogosPlanilha: 0,
      papeisNaoInformados: 0,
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
          const { categoria, papelNaoInformado } = resolveCategoriaJogadorNoEvento(
            item.associado,
            campTeam.posicoesPorJogador?.[pid]
          );
          if (item.associado.jogaLinhaEGol && (apenasGoleiros || apenasLinha)) {
            if (apenasGoleiros && categoria !== 'goleiro') continue;
            if (apenasLinha && categoria !== 'linha') continue;
          }
          item.totalCapas += pts;
          if (ev.tipo === 'baba') item.babas += pts;
          else if (ev.tipo === 'quadrangular') item.quadrangulares += pts;
          else item.campeonatos += pts;
          if (papelNaoInformado) {
            item.papeisNaoInformados = (item.papeisNaoInformados || 0) + 1;
          }
          item.eventosDetalhe.push({
            eventoId: ev.id,
            titulo: ev.titulo,
            data: ev.data,
            tipo: ev.tipo,
            papel: 'campeao',
            pontos: pts,
            categoriaContada: categoria,
            fonte: 'evento',
            ...(ev.observacoes ? { observacao: ev.observacoes } : {}),
            ...(papelNaoInformado ? { papelNaoInformado: true } : {}),
          });
        }
      }
    }

    if (viceTeam && ev.tipo === 'campeonato' && capasConfig.campeonatoVice > 0) {
      const pts = capasConfig.campeonatoVice;
      for (const pid of new Set(viceTeam.jogadorIds)) {
        const item = map.get(pid);
        if (!item) continue;
        const { categoria, papelNaoInformado } = resolveCategoriaJogadorNoEvento(
          item.associado,
          viceTeam.posicoesPorJogador?.[pid]
        );
        if (item.associado.jogaLinhaEGol && (apenasGoleiros || apenasLinha)) {
          if (apenasGoleiros && categoria !== 'goleiro') continue;
          if (apenasLinha && categoria !== 'linha') continue;
        }
        item.totalCapas += pts;
        item.campeonatos += pts;
        if (papelNaoInformado) {
          item.papeisNaoInformados = (item.papeisNaoInformados || 0) + 1;
        }
        item.eventosDetalhe.push({
          eventoId: ev.id,
          titulo: ev.titulo,
          data: ev.data,
          tipo: ev.tipo,
          papel: 'vice',
          pontos: pts,
          categoriaContada: categoria,
          fonte: 'evento',
          ...(ev.observacoes ? { observacao: ev.observacoes } : {}),
          ...(papelNaoInformado ? { papelNaoInformado: true } : {}),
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
        categoriaContada: reg.ehGoleiro ? 'goleiro' : 'linha',
        fonte: 'planilha',
        ...(reg.observacao ? { observacao: reg.observacao } : {}),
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

export interface CapasAuditoriaDuplicata {
  associadoId: string;
  nomeAtleta: string;
  motivo: string;
  eventosTotal: number;
  planilhaTotal: number;
}

export interface CapasAuditoriaResultado {
  ano: number;
  totalEventosAno: number;
  totalLinhasPlanilhaComCapas: number;
  totalAtletasAfetados: number;
  atletasComDuasFontes: Array<{
    associadoId: string;
    nomeAtleta: string;
    pontosEventos: number;
    pontosPlanilha: number;
    total: number;
  }>;
  possiveisDuplicatas: CapasAuditoriaDuplicata[];
}

export function auditarCapasDoAno(params: {
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  capasConfig: CapasConfig;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  ano: number;
}): CapasAuditoriaResultado {
  const { associados, eventosPontuacao, capasConfig, planilhaRegistros = [], ano } = params;
  const eventosAno = eventosPontuacao.filter((ev) => Number((ev.data || '').slice(0, 4)) === ano);
  const linhasPlanilhaComCapas = planilhaRegistros.filter(
    (r) => Number(r.ano) === ano && Math.max(0, Number(r.capas) || 0) > 0
  );

  const ranking = calcularRankingCapasDoAno({
    associados,
    eventosPontuacao,
    capasConfig,
    ano,
    planilhaRegistros,
  });

  const atletasComDuasFontes: CapasAuditoriaResultado['atletasComDuasFontes'] = [];
  const possiveisDuplicatas: CapasAuditoriaDuplicata[] = [];
  const atletasAfetados = new Set<string>();

  for (const row of ranking) {
    const ptsEventos = row.babas + row.quadrangulares + row.campeonatos;
    const ptsPlanilha = row.planilhaCapas || 0;
    if (ptsEventos > 0 || ptsPlanilha > 0) {
      atletasAfetados.add(row.associado.id);
    }
    if (ptsEventos > 0 && ptsPlanilha > 0) {
      const nomeAtleta = row.associado.apelido || row.associado.nome;
      atletasComDuasFontes.push({
        associadoId: row.associado.id,
        nomeAtleta,
        pontosEventos: ptsEventos,
        pontosPlanilha: ptsPlanilha,
        total: row.totalCapas,
      });

      const eventosList = row.eventosDetalhe.filter((d) => d.fonte !== 'planilha');
      const planilhaList = row.eventosDetalhe.filter((d) => d.fonte === 'planilha');
      const sameValue = eventosList.some((e) => planilhaList.some((p) => p.pontos === e.pontos));
      const similarTitle = eventosList.some((e) => {
        const te = normalizePersonToken(e.titulo);
        return planilhaList.some((p) => {
          const tp = normalizePersonToken(p.titulo);
          return te.length >= 4 && tp.length >= 4 && (te.includes(tp) || tp.includes(te));
        });
      });
      if (sameValue || similarTitle) {
        possiveisDuplicatas.push({
          associadoId: row.associado.id,
          nomeAtleta,
          motivo: sameValue && similarTitle
            ? 'Mesma pontuação e título semelhante em Eventos e Planilha'
            : sameValue
            ? 'Mesma pontuação lançada em Eventos e Planilha'
            : 'Título semelhante encontrado em Eventos e Planilha',
          eventosTotal: ptsEventos,
          planilhaTotal: ptsPlanilha,
        });
      }
    }
  }

  return {
    ano,
    totalEventosAno: eventosAno.length,
    totalLinhasPlanilhaComCapas: linhasPlanilhaComCapas.length,
    totalAtletasAfetados: atletasAfetados.size,
    atletasComDuasFontes,
    possiveisDuplicatas,
  };
}

export function zerarPontuacaoCapasDoAno(
  state: ClubStoreState,
  ano: number,
  autorNome: string
): { nextState: ClubStoreState; backup: CapasZeroBackup } {
  const nowIso = new Date().toISOString();
  const prevEventos = state.eventosPontuacao || [];
  const prevPlanilha = state.capasPlanilhaRegistros || [];

  const eventosDoAno = prevEventos.filter((ev) => Number((ev.data || '').slice(0, 4)) === ano);
  const eventosOutrosAnos = prevEventos.filter((ev) => Number((ev.data || '').slice(0, 4)) !== ano);

  const planilhaDoAnoComCapas = prevPlanilha.filter(
    (r) => Number(r.ano) === ano && Math.max(0, Number(r.capas) || 0) > 0
  );

  // Mantém gols, jogos, golsSofridos e outros anos INTACTOS; zera SOMENTE capas do ano
  const nextPlanilha = prevPlanilha.map((r) => {
    if (Number(r.ano) !== ano) return r;
    if ((Number(r.capas) || 0) === 0) return r;
    return {
      ...r,
      capas: 0,
      atualizadoEm: nowIso,
    };
  });

  const audit = auditarCapasDoAno({
    associados: state.associados,
    eventosPontuacao: prevEventos,
    capasConfig: state.capasConfig || {
      baba: 1,
      quadrangularCampeao: 2,
      campeonatoCampeao: 5,
      campeonatoVice: 3,
    },
    planilhaRegistros: prevPlanilha,
    ano,
  });

  const backup: CapasZeroBackup = {
    id: `capas-zero-${ano}-${Date.now()}`,
    ano,
    criadoEm: nowIso,
    autorNome: autorNome || 'Direção',
    eventosBackup: eventosDoAno,
    planilhaBackup: planilhaDoAnoComCapas,
    qtdEventos: eventosDoAno.length,
    qtdPlanilhaComCapas: planilhaDoAnoComCapas.length,
    qtdAtletasAfetados: audit.totalAtletasAfetados,
  };

  const logEntry: CapasZeroLogEntry = {
    id: `log-zerar-${ano}-${Date.now()}`,
    ano,
    acao: 'zerar',
    autorNome: autorNome || 'Direção',
    dataHora: nowIso,
    qtdEventos: backup.qtdEventos,
    qtdPlanilha: backup.qtdPlanilhaComCapas,
    qtdAtletas: backup.qtdAtletasAfetados,
  };

  const nextVersions = {
    ...(state.capasZeroVersions || {}),
    [String(ano)]: ((state.capasZeroVersions || {})[String(ano)] || 0) + 1,
  };

  const deletedSet = new Set(state.capasZeroDeletedEventoIds || []);
  for (const ev of eventosDoAno) deletedSet.add(ev.id);

  const nextState: ClubStoreState = {
    ...state,
    eventosPontuacao: eventosOutrosAnos,
    capasPlanilhaRegistros: nextPlanilha,
    capasZeroBackups: [backup, ...(state.capasZeroBackups || [])].slice(0, 12),
    capasZeroLog: [logEntry, ...(state.capasZeroLog || [])].slice(0, 40),
    capasZeroVersions: nextVersions,
    capasZeroDeletedEventoIds: Array.from(deletedSet),
  };

  return { nextState, backup };
}

export function restaurarPontuacaoCapasDoAno(
  state: ClubStoreState,
  backupId: string,
  autorNome: string
): { nextState: ClubStoreState; backupRestaurado: CapasZeroBackup | null } {
  const backups = state.capasZeroBackups || [];
  const target = backups.find((b) => b.id === backupId);
  if (!target) return { nextState: state, backupRestaurado: null };

  const nowIso = new Date().toISOString();
  const ano = target.ano;

  // Reinsere eventos salvos sem duplicar IDs
  const evMap = new Map<string, EventoPontuacao>();
  for (const ev of state.eventosPontuacao || []) evMap.set(ev.id, ev);
  for (const ev of target.eventosBackup) evMap.set(ev.id, ev);

  // Restaura somente o campo capas nas linhas da planilha (mantém gols/jogos/golsSofridos atuais)
  const backupPlanMap = new Map(target.planilhaBackup.map((r) => [r.id, r]));
  const seenIds = new Set<string>();
  const nextPlanilha = (state.capasPlanilhaRegistros || []).map((r) => {
    seenIds.add(r.id);
    const old = backupPlanMap.get(r.id);
    if (!old) return r;
    return {
      ...r,
      capas: old.capas,
      atualizadoEm: nowIso,
    };
  });
  for (const old of target.planilhaBackup) {
    if (!seenIds.has(old.id)) {
      nextPlanilha.push({ ...old, atualizadoEm: nowIso });
    }
  }

  const restoredIds = new Set(target.eventosBackup.map((e) => e.id));
  const nextDeleted = (state.capasZeroDeletedEventoIds || []).filter((id) => !restoredIds.has(id));

  const nextVersions = {
    ...(state.capasZeroVersions || {}),
    [String(ano)]: ((state.capasZeroVersions || {})[String(ano)] || 0) + 1,
  };

  const nextBackups = backups.map((b) =>
    b.id === backupId ? { ...b, restauradoEm: nowIso } : b
  );

  const logEntry: CapasZeroLogEntry = {
    id: `log-restaurar-${ano}-${Date.now()}`,
    ano,
    acao: 'restaurar',
    autorNome: autorNome || 'Direção',
    dataHora: nowIso,
    qtdEventos: target.qtdEventos,
    qtdPlanilha: target.qtdPlanilhaComCapas,
    qtdAtletas: target.qtdAtletasAfetados,
  };

  const nextState: ClubStoreState = {
    ...state,
    eventosPontuacao: Array.from(evMap.values()),
    capasPlanilhaRegistros: nextPlanilha,
    capasZeroBackups: nextBackups,
    capasZeroLog: [logEntry, ...(state.capasZeroLog || [])].slice(0, 40),
    capasZeroVersions: nextVersions,
    capasZeroDeletedEventoIds: nextDeleted,
  };

  return { nextState, backupRestaurado: target };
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

export interface RankingCapasCombinadoItem extends RankingCapasItem {
  capasLinha: number;
  capasGoleiro: number;
}

export function somarLinhaEGolRankingCapas(
  jogadoresLinha: RankingCapasItem[],
  goleiros: RankingCapasItem[]
): RankingCapasCombinadoItem[] {
  const combined = new Map<string, RankingCapasCombinadoItem>();

  const ensureEntry = (item: RankingCapasItem): RankingCapasCombinadoItem => {
    const existing = combined.get(item.associado.id);
    if (existing) return existing;
    const created: RankingCapasCombinadoItem = {
      associado: item.associado,
      totalCapas: 0,
      babas: 0,
      quadrangulares: 0,
      campeonatos: 0,
      planilhaCapas: 0,
      golsSofridos: 0,
      jogosPlanilha: 0,
      papeisNaoInformados: 0,
      eventosDetalhe: [],
      capasLinha: 0,
      capasGoleiro: 0,
    };
    combined.set(item.associado.id, created);
    return created;
  };

  for (const row of jogadoresLinha) {
    const target = ensureEntry(row);
    target.capasLinha += row.totalCapas;
    target.totalCapas += row.totalCapas;
    target.babas += row.babas;
    target.quadrangulares += row.quadrangulares;
    target.campeonatos += row.campeonatos;
    target.planilhaCapas = (target.planilhaCapas || 0) + (row.planilhaCapas || 0);
    target.papeisNaoInformados =
      (target.papeisNaoInformados || 0) + (row.papeisNaoInformados || 0);
    target.eventosDetalhe.push(...row.eventosDetalhe);
  }

  for (const row of goleiros) {
    const target = ensureEntry(row);
    target.capasGoleiro += row.totalCapas;
    target.totalCapas += row.totalCapas;
    target.babas += row.babas;
    target.quadrangulares += row.quadrangulares;
    target.campeonatos += row.campeonatos;
    target.planilhaCapas = (target.planilhaCapas || 0) + (row.planilhaCapas || 0);
    target.golsSofridos = (target.golsSofridos || 0) + (row.golsSofridos || 0);
    target.jogosPlanilha = (target.jogosPlanilha || 0) + (row.jogosPlanilha || 0);
    target.papeisNaoInformados =
      (target.papeisNaoInformados || 0) + (row.papeisNaoInformados || 0);
    target.eventosDetalhe.push(...row.eventosDetalhe);
  }

  return Array.from(combined.values())
    .map((item) => ({
      ...item,
      eventosDetalhe: [...item.eventosDetalhe].sort((a, b) => b.data.localeCompare(a.data)),
    }))
    .sort((a, b) => {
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
    if (apenasGoleiros && !atuaComoGoleiro(a)) continue;
    if (apenasLinha && !atuaComoLinha(a)) continue;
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
      if (rec.associado.jogaLinhaEGol && (apenasGoleiros || apenasLinha)) {
        const primaryIsGk = isAtletaGoleiro(rec.associado);
        if (apenasGoleiros && !primaryIsGk) continue;
        if (apenasLinha && primaryIsGk) continue;
      }
      rec.golsCampeonato += st.gols;
      rec.jogosCampeonato += st.jogos;
    }
  }

  // 2) Gols de Babas e Quadrangulares (NÃO soma eventosPontuacao.tipo === 'campeonato' para não duplicar)
  const yearNonChampEvents = eventosPontuacao.filter(
    (ev) => ev.tipo !== 'campeonato' && Number((ev.data || '').slice(0, 4)) === ano
  );

  for (const ev of yearNonChampEvents) {
    const evPosMap = new Map<string, string | undefined>();
    for (const t of ev.times) {
      for (const pid of t.jogadorIds) {
        if (!evPosMap.has(pid) || t.posicoesPorJogador?.[pid]) {
          evPosMap.set(pid, t.posicoesPorJogador?.[pid]);
        }
        const rec = map.get(pid);
        if (!rec) continue;
        if (rec.associado.jogaLinhaEGol && (apenasGoleiros || apenasLinha)) {
          const { categoria } = resolveCategoriaJogadorNoEvento(
            rec.associado,
            t.posicoesPorJogador?.[pid]
          );
          if (apenasGoleiros && categoria !== 'goleiro') continue;
          if (apenasLinha && categoria !== 'linha') continue;
        }
        rec.eventosBabaQuad.add(ev.id);
      }
    }
    for (const golItem of ev.gols || []) {
      const qtd = Math.max(0, Math.trunc(Number(golItem.quantidade) || 0));
      if (qtd <= 0) continue;
      const rec = map.get(golItem.jogadorId);
      if (!rec) continue;
      if (rec.associado.jogaLinhaEGol && (apenasGoleiros || apenasLinha)) {
        const { categoria } = resolveCategoriaJogadorNoEvento(
          rec.associado,
          evPosMap.get(golItem.jogadorId)
        );
        if (apenasGoleiros && categoria !== 'goleiro') continue;
        if (apenasLinha && categoria !== 'linha') continue;
      }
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

export interface ArtilhariaCombinadaItem extends ArtilhariaAnoItem {
  golsLinha: number;
  golsGoleiro: number;
}

export function somarLinhaEGolArtilharia(
  jogadoresLinha: ArtilhariaAnoItem[],
  goleiros: ArtilhariaAnoItem[]
): ArtilhariaCombinadaItem[] {
  const combined = new Map<string, ArtilhariaCombinadaItem>();

  const ensureEntry = (item: ArtilhariaAnoItem): ArtilhariaCombinadaItem => {
    const existing = combined.get(item.associado.id);
    if (existing) return existing;
    const created: ArtilhariaCombinadaItem = {
      associado: item.associado,
      totalGols: 0,
      golsBabas: 0,
      golsQuadrangulares: 0,
      golsCampeonato: 0,
      golsPlanilha: 0,
      golsSofridos: 0,
      eventosDisputados: 0,
      mediaPorEvento: 0,
      golsLinha: 0,
      golsGoleiro: 0,
    };
    combined.set(item.associado.id, created);
    return created;
  };

  for (const row of jogadoresLinha) {
    const target = ensureEntry(row);
    target.golsLinha += row.totalGols;
    target.totalGols += row.totalGols;
    target.golsBabas += row.golsBabas;
    target.golsQuadrangulares += row.golsQuadrangulares;
    target.golsCampeonato += row.golsCampeonato;
    target.golsPlanilha = (target.golsPlanilha || 0) + (row.golsPlanilha || 0);
    target.eventosDisputados += row.eventosDisputados;
  }

  for (const row of goleiros) {
    const target = ensureEntry(row);
    target.golsGoleiro += row.totalGols;
    target.totalGols += row.totalGols;
    target.golsBabas += row.golsBabas;
    target.golsQuadrangulares += row.golsQuadrangulares;
    target.golsCampeonato += row.golsCampeonato;
    target.golsPlanilha = (target.golsPlanilha || 0) + (row.golsPlanilha || 0);
    target.golsSofridos = (target.golsSofridos || 0) + (row.golsSofridos || 0);
    target.eventosDisputados += row.eventosDisputados;
  }

  return Array.from(combined.values())
    .map((item) => ({
      ...item,
      mediaPorEvento:
        item.eventosDisputados > 0
          ? Number((item.totalGols / item.eventosDisputados).toFixed(2))
          : 0,
    }))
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

export type CapasExtractErrorCategory =
  | 'offline'
  | 'route_missing'
  | 'payload_too_large'
  | 'api_key'
  | 'config'
  | 'quota'
  | 'timeout'
  | 'unrecognized'
  | 'network'
  | 'server';

export interface CapasExtractClassifiedError {
  category: CapasExtractErrorCategory;
  message: string;
  httpCode?: number;
  code?: string;
  retryable: boolean;
}

export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl) return 0;
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1).trim() : dataUrl.trim();
  if (!b64) return 0;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function classifyCapasExtractError(params: {
  online?: boolean;
  httpStatus?: number;
  contentType?: string;
  rawBody?: string;
  serverMessage?: string;
  serverCode?: string;
  isTimeout?: boolean;
  errorMessage?: string;
}): CapasExtractClassifiedError {
  const online = params.online !== false;
  const status = typeof params.httpStatus === 'number' && params.httpStatus > 0 ? params.httpStatus : undefined;
  const contentType = (params.contentType || '').toLowerCase();
  const rawBodyTrim = (params.rawBody || '').trim();
  const rawLower = rawBodyTrim.toLowerCase();
  const serverMsg = (params.serverMessage || '').trim();
  const serverCode = (params.serverCode || '').trim().toUpperCase();
  const errMsg = (params.errorMessage || '').trim();
  const combinedLower = `${serverCode} ${serverMsg} ${errMsg} ${rawLower.slice(0, 400)}`.toLowerCase();

  if (!online) {
    return {
      category: 'offline',
      message: 'Sem internet no aparelho. Conecte-se e tente novamente ou use "Colar texto da tabela".',
      httpCode: status,
      code: serverCode || 'SEM_INTERNET',
      retryable: false,
    };
  }

  const looksLikeHtml =
    contentType.includes('text/html') ||
    rawLower.startsWith('<!doctype html') ||
    rawLower.startsWith('<html') ||
    (rawLower.includes('<html') && rawLower.includes('<body'));

  if (serverCode === 'CONFIG_IA_INVALIDA' || serverCode === 'CHAVE_IA_AUSENTE') {
    return {
      category: serverCode === 'CHAVE_IA_AUSENTE' ? 'api_key' : 'config',
      message:
        serverMsg ||
        'A configuração/modelo de leitura de imagens está indisponível no servidor. Use "Colar texto da tabela".',
      httpCode: status ?? 502,
      code: serverCode,
      retryable: false,
    };
  }

  // HTML só significa rota ausente quando a resposta é 404 ou a SPA (200).
  // HTML com 502/504 é página de erro temporário do servidor/proxy.
  if (status === 404 || (looksLikeHtml && (status === 200 || status === undefined))) {
    return {
      category: 'route_missing',
      message: 'O servidor deste site não tem a leitura de imagens. Publique a versão mais recente.',
      httpCode: status ?? 404,
      code: serverCode || 'ROTA_API_NAO_ENCONTRADA',
      retryable: false,
    };
  }

  if (looksLikeHtml && status !== undefined && status >= 500 && status !== 504) {
    return {
      category: 'server',
      message:
        'O servidor de leitura de imagens falhou temporariamente. Tente novamente em instantes ou use "Colar texto da tabela".',
      httpCode: status,
      retryable: true,
    };
  }

  if (status === 413 || combinedLower.includes('entity.too.large') || combinedLower.includes('grande demais')) {
    return {
      category: 'payload_too_large',
      message:
        serverMsg ||
        'Foto grande demais para enviar ao servidor. Reduza, recorte a tabela ou envie menos imagens por vez.',
      httpCode: status ?? 413,
      code: serverCode || 'IMAGEM_GRANDE_DEMAIS',
      retryable: false,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    serverCode === 'CHAVE_IA_AUSENTE' ||
    serverCode === 'CONFIG_IA_INVALIDA' ||
    combinedLower.includes('gemini_api_key') ||
    combinedLower.includes('api_key') ||
    combinedLower.includes('chave de ia')
  ) {
    return {
      category: 'api_key',
      message:
        serverMsg ||
        'Chave de IA ausente ou inválida no servidor. Use "Colar texto da tabela" ou preencha manualmente.',
      httpCode: status ?? 401,
      code: serverCode || 'CHAVE_IA_AUSENTE',
      retryable: false,
    };
  }

  if (
    status === 429 ||
    serverCode === 'COTA_IA_EXCEDIDA' ||
    combinedLower.includes('cota') ||
    combinedLower.includes('quota') ||
    combinedLower.includes('resource_exhausted') ||
    combinedLower.includes('rate limit')
  ) {
    return {
      category: 'quota',
      message:
        serverMsg ||
        'Cota da IA excedida no momento. Aguarde alguns instantes ou use "Colar texto da tabela".',
      httpCode: status ?? 429,
      code: serverCode || 'COTA_IA_EXCEDIDA',
      retryable: false,
    };
  }

  if (
    params.isTimeout ||
    status === 504 ||
    status === 408 ||
    serverCode === 'TEMPO_ESGOTADO' ||
    combinedLower.includes('tempo esgotado') ||
    combinedLower.includes('timeout') ||
    combinedLower.includes('deadline_exceeded')
  ) {
    return {
      category: 'timeout',
      message:
        serverMsg ||
        'Tempo esgotado na leitura da imagem. Tente enviar menos imagens por vez ou use "Colar texto da tabela".',
      httpCode: status ?? 504,
      code: serverCode || 'TEMPO_ESGOTADO',
      retryable: false,
    };
  }

  if (
    status === 422 ||
    serverCode === 'NADA_RECONHECIDO' ||
    combinedLower.includes('nada reconhecido')
  ) {
    return {
      category: 'unrecognized',
      message:
        serverMsg ||
        'Nada reconhecido na imagem. Tente recortar só a tabela ou use "Colar texto da tabela".',
      httpCode: status ?? 422,
      code: serverCode || 'NADA_RECONHECIDO',
      retryable: false,
    };
  }

  if (!status) {
    return {
      category: 'network',
      message:
        errMsg ||
        'Não foi possível conectar ao servidor para ler a imagem. Verifique sua conexão ou use "Colar texto da tabela".',
      code: serverCode || 'ERRO_REDE',
      retryable: true,
    };
  }

  return {
    category: 'server',
    message:
      serverMsg ||
      'O servidor não conseguiu concluir a leitura automática da imagem. Use "Colar texto da tabela" ou edite as linhas manualmente.',
    httpCode: status,
    code: serverCode || 'ERRO_SERVIDOR',
    retryable: status >= 500,
  };
}

export interface ParsedPlanilhaTextoRow {
  nome: string;
  ehGoleiro: boolean;
  capas: number;
  gols: number;
  jogos: number;
  golsSofridos: number;
  observacao?: string;
}

export interface ParsedPlanilhaTextoResult {
  ano?: number;
  jogadoresLinha: ParsedPlanilhaTextoRow[];
  goleiros: ParsedPlanilhaTextoRow[];
}

function parsePtNumber(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function parseCapasTabelaTextoDeterministico(
  rawText: string,
  modo: 'ambos' | 'capas' | 'artilharia' = 'ambos'
): ParsedPlanilhaTextoResult {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const jogadoresLinha: ParsedPlanilhaTextoRow[] = [];
  const goleiros: ParsedPlanilhaTextoRow[] = [];
  let inGoleirosSection = false;
  let detectedAno: number | undefined;

  let colOrder: Array<'capas' | 'gols' | 'jogos' | 'gs'> | null = null;

  for (const originalLine of lines) {
    const lineNorm = originalLine
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (!detectedAno) {
      const yearMatch = originalLine.match(/\b(202[0-9]|203[0-5])\b/);
      if (yearMatch) {
        detectedAno = Number(yearMatch[1]);
      }
    }

    // Ignora títulos de tabela que contenham ano (ex.: "ARTILHARIA 2026", "CAPAS DO ANO 2026", "GOLEIROS 2026")
    if (
      /\b(202[0-9]|203[0-5])\b/.test(lineNorm) &&
      /(artilhari|capas?\b|ranking|baba\s+da\s+chacara|classificac|planilha|temporada|edicao|goleiro)/i.test(
        lineNorm
      )
    ) {
      if (lineNorm.includes('goleiro')) inGoleirosSection = true;
      continue;
    }

    // Detecta cabeçalhos de seção
    if (
      /^(goleiros?|ranking de goleiros?|quadro de goleiros?|artilheiros? goleiros?|pos[\s.:]*goleiros?)\b/i.test(
        lineNorm
      ) ||
      (lineNorm.includes('goleiro') && !/\d/.test(lineNorm))
    ) {
      inGoleirosSection = true;
      continue;
    }

    if (
      /^(jogadores( de linha)?|atletas( de linha)?|linha|ranking geral|capas do ano|artilheiros? do ano|artilharia)\b/i.test(
        lineNorm
      ) &&
      !/\d\s*$/.test(lineNorm)
    ) {
      inGoleirosSection = false;
      continue;
    }

    // Detecta linha de cabeçalho das colunas (Nome | Capas | Gols | Jogos | GS)
    if (
      /(nome|atleta|jogador)/i.test(lineNorm) &&
      /(capas?|pontos?|gols?|jogos?|partidas?|gs|sofridos?)/i.test(lineNorm)
    ) {
      const tokens = lineNorm.split(/[\t|;]+|\s{2,}/).map((t) => t.trim());
      const detectedCols: Array<'capas' | 'gols' | 'jogos' | 'gs'> = [];
      for (const tok of tokens) {
        if (/^(capas?|pts?|pontos?)$/.test(tok) || /\bcapa/.test(tok)) detectedCols.push('capas');
        else if (/^(gs|gols?\s*sofridos?|sofridos?)$/.test(tok)) detectedCols.push('gs');
        else if (/^(gols?|g)$/.test(tok) || /\bgol/.test(tok)) detectedCols.push('gols');
        else if (/^(jogos?|partidas?|j)$/.test(tok) || /\bjogo/.test(tok)) detectedCols.push('jogos');
      }
      if (detectedCols.length > 0) {
        colOrder = detectedCols;
      }
      continue;
    }

    // Ignora linhas puramente decorativas / separadores
    if (/^[-=_*.\s]+$/.test(originalLine)) continue;

    // Suporte a etiquetas inline: Ex. "Yuri - 10 capas - 8 gols - 12 jogos"
    const hasExplicitTags =
      /\b(\d+(?:[.,]\d+)?)\s*(capas?|pts?|pontos?|gols?|jogos?|partidas?|gs|gols?\s*sofridos?)\b/i.test(
        lineNorm
      );

    // Verifica marcação explícita de goleiro na linha
    const hasGkTag = /\((g|gol|goleiro)\)|\bgoleiro\b|-\s*gol\b/i.test(lineNorm);
    const isGk = inGoleirosSection || hasGkTag;

    // Remove numeração inicial de ranking ("1.", "1º", "01)", "1 - ")
    let bodyLine = originalLine
      .replace(/^\s*\d{1,3}\s*[º°.)\-–]+\s*/, '')
      .replace(/\s*\((g|gol|goleiro)\)\s*/gi, ' ')
      .replace(/\s*-\s*gol(?:eiro)?\b/gi, ' ')
      .trim();

    if (!bodyLine) continue;

    if (hasExplicitTags) {
      let capas = 0;
      let gols = 0;
      let jogos = 0;
      let golsSofridos = 0;

      const tagRegex =
        /(\d+(?:[.,]\d+)?)\s*(capas?|pts?|pontos?|gols?\s*sofridos?|gs|sofridos?|gols?|jogos?|partidas?)\b/gi;
      let m: RegExpExecArray | null;
      let firstTagIdx = bodyLine.length;
      while ((m = tagRegex.exec(lineNorm)) !== null) {
        const val = parsePtNumber(m[1]);
        const unit = m[2].toLowerCase();
        if (unit.startsWith('capa') || unit.startsWith('pt') || unit.startsWith('ponto')) {
          capas = val;
        } else if (unit.includes('sofrido') || unit === 'gs') {
          golsSofridos = Math.trunc(val);
        } else if (unit.startsWith('gol')) {
          gols = Math.trunc(val);
        } else if (unit.startsWith('jogo') || unit.startsWith('partida')) {
          jogos = Math.trunc(val);
        }
      }
      const origTagMatch = bodyLine.match(
        /(\d+(?:[.,]\d+)?)\s*(capas?|pts?|pontos?|gols?\s*sofridos?|gs|sofridos?|gols?|jogos?|partidas?)\b/i
      );
      if (origTagMatch && typeof origTagMatch.index === 'number') {
        firstTagIdx = origTagMatch.index;
      }
      const nomeRaw = bodyLine
        .slice(0, firstTagIdx)
        .replace(/[\s\-–—|;:,\t]+$/g, '')
        .trim();
      if (nomeRaw.length >= 2) {
        const row: ParsedPlanilhaTextoRow = {
          nome: nomeRaw,
          ehGoleiro: isGk,
          capas,
          gols,
          jogos,
          golsSofridos,
        };
        if (isGk) goleiros.push(row);
        else jogadoresLinha.push(row);
      }
      continue;
    }

    // Divide por tabulação, pipe, ponto e vírgula ou múltiplos espaços / separadores com números à direita
    let parts = bodyLine
      .split(/[\t|;]+|\s{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length <= 1) {
      // Fallback: "Nome 10 8 12" ou "Nome - 10 - 8"
      const trailingNums = bodyLine.match(
        /^(.+?)\s*(?:[-–—:]\s*|\s+)(\d+(?:[.,]\d+)?(?:\s*(?:[-–—/,:\s]+)\s*\d+(?:[.,]\d+)?)*)$/
      );
      if (trailingNums) {
        const namePart = trailingNums[1].replace(/[-–—:\s]+$/, '').trim();
        const nums = trailingNums[2].match(/\d+(?:[.,]\d+)?/g) || [];
        parts = [namePart, ...nums];
      }
    }

    if (parts.length === 0) continue;

    // Extrai nome e lista de números das colunas restantes
    const nonNumericParts: string[] = [];
    const numericCols: number[] = [];
    for (const p of parts) {
      const cleanNumCandidate = p.replace(',', '.');
      if (/^\d+(?:\.\d+)?$/.test(cleanNumCandidate) && nonNumericParts.length > 0) {
        numericCols.push(parsePtNumber(cleanNumCandidate));
      } else {
        // Caso uma coluna seja "10 gols" ou algo misto que não casou antes
        const stripped = p.replace(/[-–—:]+$/g, '').trim();
        if (stripped) nonNumericParts.push(stripped);
      }
    }

    const nome = nonNumericParts.join(' ').trim();
    if (!nome || /^\d+$/.test(nome)) continue;

    let capas = 0;
    let gols = 0;
    let jogos = 0;
    let golsSofridos = 0;

    if (colOrder && colOrder.length > 0) {
      numericCols.forEach((val, idx) => {
        const key = colOrder![idx];
        if (key === 'capas') capas = val;
        else if (key === 'gols') gols = Math.trunc(val);
        else if (key === 'jogos') jogos = Math.trunc(val);
        else if (key === 'gs') golsSofridos = Math.trunc(val);
      });
    } else if (numericCols.length === 1) {
      if (modo === 'artilharia') gols = Math.trunc(numericCols[0]);
      else capas = numericCols[0];
    } else if (numericCols.length === 2) {
      if (modo === 'artilharia') {
        gols = Math.trunc(numericCols[0]);
        jogos = Math.trunc(numericCols[1]);
      } else if (modo === 'capas') {
        capas = numericCols[0];
        jogos = Math.trunc(numericCols[1]);
      } else {
        capas = numericCols[0];
        gols = Math.trunc(numericCols[1]);
      }
    } else if (numericCols.length >= 3) {
      capas = numericCols[0];
      if (isGk && numericCols.length >= 4) {
        gols = Math.trunc(numericCols[1]);
        jogos = Math.trunc(numericCols[2]);
        golsSofridos = Math.trunc(numericCols[3]);
      } else {
        gols = Math.trunc(numericCols[1]);
        jogos = Math.trunc(numericCols[2]);
        if (isGk && numericCols.length === 3 && modo === 'capas') {
          jogos = Math.trunc(numericCols[1]);
          golsSofridos = Math.trunc(numericCols[2]);
          gols = 0;
        }
      }
    }

    const row: ParsedPlanilhaTextoRow = {
      nome,
      ehGoleiro: isGk,
      capas,
      gols,
      jogos,
      golsSofridos,
    };
    if (isGk) goleiros.push(row);
    else jogadoresLinha.push(row);
  }

  return {
    ...(detectedAno ? { ano: detectedAno } : {}),
    jogadoresLinha,
    goleiros,
  };
}
