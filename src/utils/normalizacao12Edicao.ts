import { CAMP_ID_12_EDICAO } from '../config/edicao12Regras';
import {
  INITIAL_EVENTOS_12_EDICAO,
  JOGOS_OFICIAIS_12_EDICAO,
} from '../data/initialData';
import {
  CalendarioAjusteRegistro,
  ClubStoreState,
  Jogo,
  JogoEvento,
} from '../types/club';
import { limparJogosDuplicadosState, ordenarJogos } from './tournamentEngine';

/**
 * Normalização definitiva do calendário da 12ª edição.
 *
 * O `numeroJogo` (1–21) é a fonte da verdade do calendário: ao carregar dados
 * locais ou do Firestore, cada jogo oficial é corrigido para a data, horário,
 * rodada/fase oficiais e — nos jogos já encerrados (1–14) — status e placar
 * oficiais. IDs, escalações (súmulas), eventos e votos existentes são
 * preservados; eventos oficiais (gols/cartões) que estiverem faltando são
 * criados uma única vez, sem duplicar os que já existem.
 *
 * A função é idempotente: rodar de novo sobre o estado já normalizado não
 * altera nada (retorna o mesmo estado e `changed: false`).
 *
 * Jogos 15–21 (3º sábado + final): somente o calendário é normalizado. Se já
 * tiverem sido jogados (finalizado/em andamento), status, placar e — na
 * final — os times definidos são preservados, para a normalização nunca
 * apagar um resultado futuro ao recarregar.
 */

type EventoOficialSpec = {
  jogoNumero: number;
  timeId: string;
  associadoId: string;
  tipo: JogoEvento['tipo'];
  minuto: number;
  observacao?: string;
};

// Gols e cartões oficiais da 2ª rodada (12/12/2026), conforme relatório oficial.
// A 1ª rodada já está em INITIAL_EVENTOS_12_EDICAO (initialData.ts).
const EVENTOS_OFICIAIS_RODADA_2: EventoOficialSpec[] = [
  // Jogo 8: River Plate 1 x 1 Cruzeiro — Junior Gonçalves (River), Tairan (Cruzeiro)
  { jogoNumero: 8, timeId: 'time-river', associadoId: 'assoc-conv-21', tipo: 'gol', minuto: 6 },
  { jogoNumero: 8, timeId: 'time-cruzeiro', associadoId: 'assoc-of-27', tipo: 'gol', minuto: 14 },
  // Jogo 9: Peñarol 4 x 1 Independiente del Valle — Gabriel Alves, Roniere 3x (Peñarol), Boltinho (Del Valle)
  { jogoNumero: 9, timeId: 'time-penarol', associadoId: 'assoc-of-06', tipo: 'gol', minuto: 4 },
  { jogoNumero: 9, timeId: 'time-penarol', associadoId: 'assoc-of-19', tipo: 'gol', minuto: 8 },
  { jogoNumero: 9, timeId: 'time-del-valle', associadoId: 'assoc-of-16', tipo: 'gol', minuto: 12 },
  { jogoNumero: 9, timeId: 'time-penarol', associadoId: 'assoc-of-19', tipo: 'gol', minuto: 16 },
  { jogoNumero: 9, timeId: 'time-penarol', associadoId: 'assoc-of-19', tipo: 'gol', minuto: 19 },
  // Jogo 10: Boca Juniors 2 x 2 Cruzeiro — Pedro, Júnior Prof (Boca), Jonnes, Tairan (Cruzeiro)
  { jogoNumero: 10, timeId: 'time-boca', associadoId: 'assoc-of-11', tipo: 'gol', minuto: 5 },
  { jogoNumero: 10, timeId: 'time-cruzeiro', associadoId: 'assoc-conv-07', tipo: 'gol', minuto: 9 },
  { jogoNumero: 10, timeId: 'time-boca', associadoId: 'assoc-conv-02', tipo: 'gol', minuto: 15 },
  { jogoNumero: 10, timeId: 'time-cruzeiro', associadoId: 'assoc-of-27', tipo: 'gol', minuto: 18 },
  // Jogo 11: River Plate 0 x 0 Peñarol — amarelo Rafael Portugal (River)
  { jogoNumero: 11, timeId: 'time-river', associadoId: 'assoc-conv-20', tipo: 'amarelo', minuto: 13 },
  // Jogo 12: Independiente del Valle 0 x 2 Boca Juniors — Tiago Ribeiro, Pedro (Boca);
  // amarelos Taiuri Reis (Del Valle) e Dinho (Boca)
  { jogoNumero: 12, timeId: 'time-boca', associadoId: 'assoc-conv-03', tipo: 'gol', minuto: 7 },
  { jogoNumero: 12, timeId: 'time-boca', associadoId: 'assoc-of-11', tipo: 'gol', minuto: 16 },
  { jogoNumero: 12, timeId: 'time-del-valle', associadoId: 'assoc-of-21', tipo: 'amarelo', minuto: 11 },
  { jogoNumero: 12, timeId: 'time-boca', associadoId: 'assoc-conv-01', tipo: 'amarelo', minuto: 18 },
  // Jogo 13: Cruzeiro 2 x 0 Peñarol — Jonnes, Yuri (Cruzeiro)
  { jogoNumero: 13, timeId: 'time-cruzeiro', associadoId: 'assoc-conv-07', tipo: 'gol', minuto: 6 },
  { jogoNumero: 13, timeId: 'time-cruzeiro', associadoId: 'assoc-of-01', tipo: 'gol', minuto: 15 },
  // Jogo 14: Boca Juniors 5 x 0 River Plate — Tiago Ribeiro, Pedro, Feliphe 3x (Boca)
  { jogoNumero: 14, timeId: 'time-boca', associadoId: 'assoc-conv-03', tipo: 'gol', minuto: 3 },
  { jogoNumero: 14, timeId: 'time-boca', associadoId: 'assoc-of-11', tipo: 'gol', minuto: 8 },
  { jogoNumero: 14, timeId: 'time-boca', associadoId: 'assoc-of-25', tipo: 'gol', minuto: 12 },
  { jogoNumero: 14, timeId: 'time-boca', associadoId: 'assoc-of-25', tipo: 'gol', minuto: 16 },
  { jogoNumero: 14, timeId: 'time-boca', associadoId: 'assoc-of-25', tipo: 'gol', minuto: 19 },
];

function criadoEmOficial(dataIso: string, horario: string, minuto: number): string {
  const [hh, mm] = (horario || '15:50').split(':').map(Number);
  const totalMin = (hh || 0) * 60 + (mm || 0) + minuto;
  const h = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const m = String(totalMin % 60).padStart(2, '0');
  return `${dataIso}T${h}:${m}:00.000Z`;
}

const EVENTOS_OFICIAIS_BRUTOS: JogoEvento[] = [
  ...INITIAL_EVENTOS_12_EDICAO,
  ...EVENTOS_OFICIAIS_RODADA_2.map((spec, idx) => {
    const oficial = JOGOS_OFICIAIS_12_EDICAO.find(
      (j) => j.numeroJogo === spec.jogoNumero
    )!;
    const seqNoJogo =
      EVENTOS_OFICIAIS_RODADA_2.slice(0, idx + 1).filter(
        (s) => s.jogoNumero === spec.jogoNumero
      ).length;
    return {
      id: `ev-r2-j${String(spec.jogoNumero).padStart(2, '0')}-${String(seqNoJogo).padStart(2, '0')}`,
      jogoId: oficial.id,
      timeId: spec.timeId,
      associadoId: spec.associadoId,
      tipo: spec.tipo,
      minuto: spec.minuto,
      periodo: spec.minuto <= 10 ? ('1T' as const) : ('2T' as const),
      ...(spec.observacao ? { observacao: spec.observacao } : {}),
      criadoEm: criadoEmOficial(oficial.dataIso!, oficial.horario!, spec.minuto),
    };
  }),
];

// Gols/cartões oficiais da 3ª rodada e da Grande Final (19/12/2026, Copa Fácil).
const EVENTOS_OFICIAIS_RODADA_3_E_FINAL: EventoOficialSpec[] = [
  // J15 Cruzeiro 0x0 Del Valle — sem gols/cartões registrados
  // J16 Boca 1x3 Peñarol — Tiago Ribeiro (Boca); Ronyelton, Roniere 2x (Peñarol); amarelo Júnior Prof (Boca)
  { jogoNumero: 16, timeId: 'time-penarol', associadoId: 'assoc-of-12', tipo: 'gol', minuto: 5 },
  { jogoNumero: 16, timeId: 'time-boca', associadoId: 'assoc-conv-03', tipo: 'gol', minuto: 9 },
  { jogoNumero: 16, timeId: 'time-penarol', associadoId: 'assoc-of-19', tipo: 'gol', minuto: 13 },
  { jogoNumero: 16, timeId: 'time-penarol', associadoId: 'assoc-of-19', tipo: 'gol', minuto: 17 },
  { jogoNumero: 16, timeId: 'time-boca', associadoId: 'assoc-conv-02', tipo: 'amarelo', minuto: 15 },
  // J17 Del Valle 0x1 River — Gabriel Moraes
  { jogoNumero: 17, timeId: 'time-river', associadoId: 'assoc-of-15', tipo: 'gol', minuto: 11 },
  // J18 Cruzeiro 3x0 Boca — Tairan, Léo Santos, Jonnes
  { jogoNumero: 18, timeId: 'time-cruzeiro', associadoId: 'assoc-of-27', tipo: 'gol', minuto: 4 },
  { jogoNumero: 18, timeId: 'time-cruzeiro', associadoId: 'assoc-conv-09', tipo: 'gol', minuto: 10 },
  { jogoNumero: 18, timeId: 'time-cruzeiro', associadoId: 'assoc-conv-07', tipo: 'gol', minuto: 16 },
  // J19 Del Valle 1x0 Peñarol — Lucas Couto; amarelo Tauan Matos
  { jogoNumero: 19, timeId: 'time-del-valle', associadoId: 'assoc-conv-11', tipo: 'gol', minuto: 12 },
  { jogoNumero: 19, timeId: 'time-del-valle', associadoId: 'assoc-of-07', tipo: 'amarelo', minuto: 14 },
  // J20 Cruzeiro 1x2 River — Yuri (Cruzeiro); Rafael Portugal, Gabriel Moraes (River);
  // amarelos Junior Gonçalves e José (River)
  { jogoNumero: 20, timeId: 'time-river', associadoId: 'assoc-conv-20', tipo: 'gol', minuto: 6 },
  { jogoNumero: 20, timeId: 'time-cruzeiro', associadoId: 'assoc-of-01', tipo: 'gol', minuto: 11 },
  { jogoNumero: 20, timeId: 'time-river', associadoId: 'assoc-of-15', tipo: 'gol', minuto: 17 },
  { jogoNumero: 20, timeId: 'time-river', associadoId: 'assoc-conv-21', tipo: 'amarelo', minuto: 13 },
  { jogoNumero: 20, timeId: 'time-river', associadoId: 'assoc-conv-17', tipo: 'amarelo', minuto: 18 },
  // J21 Grande Final Cruzeiro 1x1 Boca — Matheus Araújo (Cruzeiro), Tiago Gonçalves (Boca), sem cartões
  { jogoNumero: 21, timeId: 'time-cruzeiro', associadoId: 'assoc-of-24', tipo: 'gol', minuto: 8 },
  { jogoNumero: 21, timeId: 'time-boca', associadoId: 'assoc-of-04', tipo: 'gol', minuto: 14 },
];

const EVENTOS_RODADA_3_E_FINAL: JogoEvento[] = EVENTOS_OFICIAIS_RODADA_3_E_FINAL.map(
  (spec, idx) => {
    const oficial = JOGOS_OFICIAIS_12_EDICAO.find(
      (j) => j.numeroJogo === spec.jogoNumero
    )!;
    const seqNoJogo =
      EVENTOS_OFICIAIS_RODADA_3_E_FINAL.slice(0, idx + 1).filter(
        (s) => s.jogoNumero === spec.jogoNumero
      ).length;
    return {
      id: `ev-r3-j${String(spec.jogoNumero).padStart(2, '0')}-${String(seqNoJogo).padStart(2, '0')}`,
      jogoId: oficial.id,
      timeId: spec.timeId,
      associadoId: spec.associadoId,
      tipo: spec.tipo,
      minuto: spec.minuto,
      periodo: spec.minuto <= 10 ? ('1T' as const) : ('2T' as const),
      criadoEm: criadoEmOficial(oficial.dataIso!, oficial.horario!, spec.minuto),
    };
  }
);

// Resultados oficiais dos jogos 15–21 (a base seed ainda os traz agendados).
const RESULTADOS_OFICIAIS_15_A_21: Record<
  number,
  { mandante: string; visitante: string; placarMandante: number; placarVisitante: number }
> = {
  15: { mandante: 'time-cruzeiro', visitante: 'time-del-valle', placarMandante: 0, placarVisitante: 0 },
  16: { mandante: 'time-boca', visitante: 'time-penarol', placarMandante: 1, placarVisitante: 3 },
  17: { mandante: 'time-del-valle', visitante: 'time-river', placarMandante: 0, placarVisitante: 1 },
  18: { mandante: 'time-cruzeiro', visitante: 'time-boca', placarMandante: 3, placarVisitante: 0 },
  19: { mandante: 'time-del-valle', visitante: 'time-penarol', placarMandante: 1, placarVisitante: 0 },
  20: { mandante: 'time-cruzeiro', visitante: 'time-river', placarMandante: 1, placarVisitante: 2 },
  21: { mandante: 'time-cruzeiro', visitante: 'time-boca', placarMandante: 1, placarVisitante: 1 },
};

export function jogoOficial12Edicao(numero: number): Jogo {
  const base = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.numeroJogo === numero)!;
  const resultado = RESULTADOS_OFICIAIS_15_A_21[numero];
  if (!resultado) return base;
  return {
    ...base,
    timeMandanteId: resultado.mandante,
    timeVisitanteId: resultado.visitante,
    placarMandante: resultado.placarMandante,
    placarVisitante: resultado.placarVisitante,
    status: 'finalizado' as const,
    ...(numero === 21
      ? {
          rotuloConfronto: 'Grande Final',
          observacoes:
            'Grande Final: Cruzeiro 1 x 1 Boca Juniors; Cruzeiro campeão nos pênaltis por 3 a 2. Gols: Matheus Araújo (Cruzeiro) e Tiago Gonçalves (Boca Juniors). Sem cartões.',
        }
      : {}),
  };
}

// A base atual já traz os eventos oficiais das rodadas 1 e 2 (minuto não
// informado); manter, por chave jogo/tipo/atleta/time, a maior multiplicidade
// entre a base e os specs locais, para nunca contar o mesmo gol duas vezes
// nem apagar gol repetido legítimo (ex.: Roniere 3x no jogo 9).
export const EVENTOS_OFICIAIS_12_EDICAO: JogoEvento[] = (() => {
  const chave = (ev: JogoEvento) =>
    `${ev.jogoId}::${ev.tipo}::${ev.associadoId}::${ev.timeId}`;
  const specs = [
    ...EVENTOS_OFICIAIS_BRUTOS.slice(INITIAL_EVENTOS_12_EDICAO.length),
    ...EVENTOS_RODADA_3_E_FINAL,
  ];
  const limite = new Map<string, number>();
  for (const fonte of [INITIAL_EVENTOS_12_EDICAO, specs]) {
    const contagem = new Map<string, number>();
    for (const ev of fonte) contagem.set(chave(ev), (contagem.get(chave(ev)) || 0) + 1);
    for (const [k, v] of contagem) limite.set(k, Math.max(limite.get(k) || 0, v));
  }
  const mantidos = new Map<string, number>();
  const idsVistos = new Set<string>();
  return [...EVENTOS_OFICIAIS_BRUTOS, ...EVENTOS_RODADA_3_E_FINAL].filter((ev) => {
    if (idsVistos.has(ev.id)) return false;
    const k = chave(ev);
    const atual = mantidos.get(k) || 0;
    if (atual >= (limite.get(k) || 0)) return false;
    mantidos.set(k, atual + 1);
    idsVistos.add(ev.id);
    return true;
  });
})();

export const RECONCILIACAO_12_VERSAO = 2;

export interface Normalizacao12EdicaoResult {
  state: ClubStoreState;
  changed: boolean;
  jogosCorrigidos: number;
  eventosCriados: number;
  jogosCriados: number;
  jogosArquivados: number;
  eventosArquivados: number;
}

function mesmoParDeTimes(a: Jogo, b: Jogo): boolean {
  if (!a.timeMandanteId || !a.timeVisitanteId) return false;
  return (
    (a.timeMandanteId === b.timeMandanteId &&
      a.timeVisitanteId === b.timeVisitanteId) ||
    (a.timeMandanteId === b.timeVisitanteId &&
      a.timeVisitanteId === b.timeMandanteId)
  );
}

function placarConfere(j: Jogo, oficial: Jogo): boolean {
  if (j.placarMandante === null || j.placarVisitante === null) return false;
  return (
    (j.timeMandanteId === oficial.timeMandanteId &&
      j.timeVisitanteId === oficial.timeVisitanteId &&
      j.placarMandante === oficial.placarMandante &&
      j.placarVisitante === oficial.placarVisitante) ||
    (j.timeMandanteId === oficial.timeVisitanteId &&
      j.timeVisitanteId === oficial.timeMandanteId &&
      j.placarMandante === oficial.placarVisitante &&
      j.placarVisitante === oficial.placarMandante)
  );
}

// O numeroJogo salvo pode estar embaralhado (print de 20/12: o jogo oficial
// 18 aparecia como "Jogo 02"). Por isso o conteúdo manda: times + placar
// oficiais valem mais que número/id; número certo com times errados é
// penalizado, para um registro não roubar o lugar de outro jogo.
function rankCandidato(j: Jogo, oficial: Jogo, idsComSumula: Set<string>, eventosPorJogo: Map<string, number>): number {
  const mesmoPar = mesmoParDeTimes(j, oficial);
  const semTimes = !j.timeMandanteId && !j.timeVisitanteId;
  let rank = 0;
  if (mesmoPar) rank += 100;
  if (mesmoPar && placarConfere(j, oficial)) rank += 100;
  if (Number(j.numeroJogo) === oficial.numeroJogo) rank += mesmoPar || semTimes ? 30 : -80;
  if (j.id === oficial.id) rank += mesmoPar || semTimes ? 30 : -40;
  if (j.dataIso && j.dataIso === oficial.dataIso) rank += 10;
  if (idsComSumula.has(j.id)) rank += 20;
  rank += Math.min(20, (eventosPorJogo.get(j.id) || 0) * 4);
  if (j.status === 'finalizado') rank += 10;
  return rank;
}

function elegivelParaOficial(j: Jogo, oficial: Jogo): boolean {
  if (mesmoParDeTimes(j, oficial)) return true;
  // Final ainda como marcador (sem times): casa por fase/número/id.
  if (oficial.fase === 'final' && !j.timeMandanteId && !j.timeVisitanteId) {
    return j.fase === 'final' || Number(j.numeroJogo) === 21 || j.id === oficial.id;
  }
  return false;
}

export function normalizarCalendario12Edicao(
  state: ClubStoreState
): Normalizacao12EdicaoResult {
  const semMudanca: Normalizacao12EdicaoResult = {
    state,
    changed: false,
    jogosCorrigidos: 0,
    eventosCriados: 0,
    jogosCriados: 0,
    jogosArquivados: 0,
    eventosArquivados: 0,
  };
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== CAMP_ID_12_EDICAO) {
    return semMudanca;
  }

  const jogosOriginais = state.jogos || [];
  const eventosOriginais = state.eventos || [];
  const idsComSumula = new Set((state.sumulas || []).map((s) => s.jogoId));
  const eventosPorJogo = new Map<string, number>();
  for (const ev of eventosOriginais) {
    eventosPorJogo.set(ev.jogoId, (eventosPorJogo.get(ev.jogoId) || 0) + 1);
  }

  const elegivel = (j: Jogo) =>
    !j.manualExtra &&
    (!j.campeonatoId || j.campeonatoId === CAMP_ID_12_EDICAO);

  const claimedIds = new Set<string>();
  const jogoIdPorNumero = new Map<number, string>();
  const normalizadosPorId = new Map<string, Jogo>();
  const jogosInseridos: Jogo[] = [];
  let jogosCorrigidos = 0;

  // Atribuição global gulosa pelo melhor casamento conteúdo x oficial, para
  // registros com número embaralhado voltarem ao jogo certo sem roubar outro.
  const oficiais = JOGOS_OFICIAIS_12_EDICAO.map((j) => jogoOficial12Edicao(j.numeroJogo!));
  const pares: Array<{ numero: number; jogo: Jogo; rank: number }> = [];
  for (const oficial of oficiais) {
    for (const j of jogosOriginais) {
      if (!elegivel(j) || !elegivelParaOficial(j, oficial)) continue;
      pares.push({
        numero: oficial.numeroJogo!,
        jogo: j,
        rank: rankCandidato(j, oficial, idsComSumula, eventosPorJogo),
      });
    }
  }
  pares.sort((a, b) => b.rank - a.rank);
  const escolhidoPorNumero = new Map<number, Jogo>();
  const idsAtribuidos = new Set<string>();
  for (const par of pares) {
    if (escolhidoPorNumero.has(par.numero) || idsAtribuidos.has(par.jogo.id)) continue;
    escolhidoPorNumero.set(par.numero, par.jogo);
    idsAtribuidos.add(par.jogo.id);
  }

  for (const oficial of oficiais) {
    const numero = oficial.numeroJogo!;
    const escolhido = escolhidoPorNumero.get(numero);

    if (!escolhido) {
      const inserido = { ...oficial };
      jogosInseridos.push(inserido);
      claimedIds.add(inserido.id);
      jogoIdPorNumero.set(numero, inserido.id);
      jogosCorrigidos += 1;
      continue;
    }

    claimedIds.add(escolhido.id);
    jogoIdPorNumero.set(numero, escolhido.id);

    // Preserva a orientação mandante/visitante existente quando o confronto é o
    // mesmo (súmula/escalações apontam para esses lados); placar oficial é
    // aplicado na orientação existente.
    const invertido =
      oficial.fase !== 'final' &&
      mesmoParDeTimes(escolhido, oficial) &&
      escolhido.timeMandanteId === oficial.timeVisitanteId &&
      escolhido.timeVisitanteId === oficial.timeMandanteId;

    const corrigido: Jogo = {
      ...escolhido,
      campeonatoId: CAMP_ID_12_EDICAO,
      numeroJogo: numero,
      ordem: oficial.ordem ?? numero,
      fase: oficial.fase,
      rodada: oficial.rodada,
      timeMandanteId: invertido ? escolhido.timeMandanteId : oficial.timeMandanteId,
      timeVisitanteId: invertido ? escolhido.timeVisitanteId : oficial.timeVisitanteId,
      horario: oficial.horario,
      dataIso: oficial.dataIso,
      rotuloData: oficial.rotuloData,
      local: escolhido.local || oficial.local,
      // Todos os 21 jogos já foram disputados: status e placar oficiais
      // sempre, inclusive 15–21 (antes só 1–14 eram forçados e jogo
      // agendado/sem placar ficava fora da classificação).
      status: 'finalizado' as const,
      placarMandante: invertido ? oficial.placarVisitante : oficial.placarMandante,
      placarVisitante: invertido ? oficial.placarMandante : oficial.placarVisitante,
      ...(oficial.rotuloConfronto
        ? { rotuloConfronto: oficial.rotuloConfronto }
        : {}),
      observacoes:
        oficial.fase === 'final'
          ? oficial.observacoes
          : escolhido.observacoes || oficial.observacoes,
    };

    const camposCalendario: Array<keyof Jogo> = [
      'numeroJogo',
      'ordem',
      'fase',
      'rodada',
      'timeMandanteId',
      'timeVisitanteId',
      'horario',
      'dataIso',
      'rotuloData',
      'status',
      'placarMandante',
      'placarVisitante',
    ];
    const mudou = camposCalendario.some(
      (campo) => escolhido[campo] !== corrigido[campo]
    );
    if (mudou) {
      jogosCorrigidos += 1;
      const registroId = `cal-norm12-jogo-${String(numero).padStart(2, '0')}`;
      const historico = escolhido.historicoAjusteCalendario || [];
      if (!historico.some((h) => h.id === registroId)) {
        const registro: CalendarioAjusteRegistro = {
          id: registroId,
          ajustadoEm: new Date().toISOString(),
          autor: 'Normalização oficial 12ª edição',
          motivo: `Calendário corrigido pelo numeroJogo ${numero} (data/horário/rodada oficiais).`,
          antes: {
            dataIso: escolhido.dataIso,
            rotuloData: escolhido.rotuloData,
            rodada: escolhido.rodada,
            fase: escolhido.fase,
            horario: escolhido.horario,
          },
          depois: {
            dataIso: corrigido.dataIso,
            rotuloData: corrigido.rotuloData,
            rodada: corrigido.rodada,
            fase: corrigido.fase,
            horario: corrigido.horario,
          },
        };
        corrigido.historicoAjusteCalendario = [...historico, registro];
      }
    }
    normalizadosPorId.set(escolhido.id, corrigido);
  }

  // Reconciliação do site real: qualquer registro do campeonato 12 que não
  // foi escolhido como um dos 21 oficiais (duplicado 18/19, jogo inexistente
  // como Del Valle 1x1 River, extra/manual) sai da lista oficial, mas fica
  // arquivado no backup de reconciliação — nada é apagado sem rastro.
  const jogosArquivados = jogosOriginais.filter((j) => {
    if (claimedIds.has(j.id)) return false;
    return (
      !j.campeonatoId ||
      j.campeonatoId === CAMP_ID_12_EDICAO ||
      (Number(j.numeroJogo) >= 1 && Number(j.numeroJogo) <= 21)
    );
  });
  const idsArquivados = new Set(jogosArquivados.map((j) => j.id));
  let nextJogos = jogosOriginais
    .filter((j) => !idsArquivados.has(j.id))
    .map((j) => normalizadosPorId.get(j.id) || j);
  if (jogosInseridos.length > 0) {
    nextJogos = [...nextJogos, ...jogosInseridos];
  }

  // Eventos oficiais 1–21: mantém exatamente a multiplicidade oficial.
  // Evento de outra base/exemplo ou colado no jogo errado é arquivado no
  // backup (não some sem rastro) e deixa de contar em artilharia/cartões.
  const chaveEvento = (ev: Pick<JogoEvento, 'jogoId' | 'tipo' | 'associadoId' | 'timeId'>) =>
    `${ev.jogoId}::${ev.tipo}::${ev.associadoId}::${ev.timeId}`;
  const limiteOficial = new Map<string, number>();
  for (const oficialEv of EVENTOS_OFICIAIS_12_EDICAO) {
    const numero = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.id === oficialEv.jogoId)?.numeroJogo;
    const targetJogoId = (numero !== undefined && jogoIdPorNumero.get(numero)) || oficialEv.jogoId;
    const chave = chaveEvento({ ...oficialEv, jogoId: targetJogoId });
    limiteOficial.set(chave, (limiteOficial.get(chave) || 0) + 1);
  }
  const contagemMantida = new Map<string, number>();
  const eventosMantidos: JogoEvento[] = [];
  const eventosArquivados: JogoEvento[] = [];
  for (const ev of eventosOriginais) {
    if (idsArquivados.has(ev.jogoId)) { eventosArquivados.push(ev); continue; }
    if (!['gol', 'gol_contra', 'amarelo', 'vermelho'].includes(ev.tipo)) {
      eventosMantidos.push(ev);
      continue;
    }
    const chave = chaveEvento(ev);
    const limite = limiteOficial.get(chave) || 0;
    const mantidos = contagemMantida.get(chave) || 0;
    if (mantidos < limite) {
      contagemMantida.set(chave, mantidos + 1);
      eventosMantidos.push(ev);
    } else {
      eventosArquivados.push(ev);
    }
  }
  const idsEventosExistentes = new Set(eventosOriginais.map((ev) => ev.id));
  const eventosCriados: JogoEvento[] = [];
  const contagemOficial = new Map<string, number>();
  for (const oficialEv of EVENTOS_OFICIAIS_12_EDICAO) {
    const numero = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.id === oficialEv.jogoId)?.numeroJogo;
    const targetJogoId = (numero !== undefined && jogoIdPorNumero.get(numero)) || oficialEv.jogoId;
    const alvo: JogoEvento = { ...oficialEv, jogoId: targetJogoId };
    const chave = chaveEvento(alvo);
    const jaOficiais = (contagemOficial.get(chave) || 0) + 1;
    contagemOficial.set(chave, jaOficiais);
    if ((contagemMantida.get(chave) || 0) >= jaOficiais) continue;
    if (idsEventosExistentes.has(alvo.id)) {
      alvo.id = `${alvo.id}-norm12`;
      if (idsEventosExistentes.has(alvo.id)) continue;
    }
    idsEventosExistentes.add(alvo.id);
    eventosCriados.push(alvo);
  }

  const golsLegacy = state.gols || [];
  const campeonatoCorrigido = state.campeonatoAtual
    ? {
        ...state.campeonatoAtual,
        id: CAMP_ID_12_EDICAO,
        numeroEdicao: 12,
        rotuloEdicao: '12ª Edição',
        tema:
          !state.campeonatoAtual.tema ||
          /a definir/i.test(state.campeonatoAtual.tema)
            ? 'Libertadores da América 2026'
            : state.campeonatoAtual.tema,
        nomeCopa: state.campeonatoAtual.nomeCopa || 'Copa Baba da Chácara',
        localPadrao: 'Chácara Alegria',
        semestre: 2 as const,
        ano: 2026,
        status: 'finalizado' as const,
      }
    : state.campeonatoAtual;
  const cabecalhoMudou =
    JSON.stringify(campeonatoCorrigido) !== JSON.stringify(state.campeonatoAtual);
  const versaoAtual = state.reconciliacao12Versao || 0;
  const precisaReconciliar =
    jogosCorrigidos > 0 ||
    eventosCriados.length > 0 ||
    jogosArquivados.length > 0 ||
    eventosArquivados.length > 0 ||
    golsLegacy.length > 0 ||
    Boolean(state.classificacaoImportada?.length) ||
    cabecalhoMudou ||
    versaoAtual < RECONCILIACAO_12_VERSAO;
  if (!precisaReconciliar) return semMudanca;

  const backupAnterior = state.reconciliacao12Backup;
  const backup = {
    versao: RECONCILIACAO_12_VERSAO,
    criadoEm: backupAnterior?.criadoEm || new Date().toISOString(),
    jogosArquivados: [
      ...(backupAnterior?.jogosArquivados || []),
      ...jogosArquivados.filter(
        (j) => !(backupAnterior?.jogosArquivados || []).some((b) => b.id === j.id)
      ),
    ],
    eventosArquivados: [
      ...(backupAnterior?.eventosArquivados || []),
      ...eventosArquivados.filter(
        (e) => !(backupAnterior?.eventosArquivados || []).some((b) => b.id === e.id)
      ),
    ],
    golsLegacyArquivados: [
      ...(backupAnterior?.golsLegacyArquivados || []),
      ...golsLegacy.filter(
        (g) => !(backupAnterior?.golsLegacyArquivados || []).some((b) => b.id === g.id)
      ),
    ],
    classificacaoImportadaArquivada:
      state.classificacaoImportada?.length
        ? state.classificacaoImportada
        : backupAnterior?.classificacaoImportadaArquivada ?? null,
  };

  // Súmula da Grande Final: pênaltis oficiais Cruzeiro 3 x 2 Boca, para
  // campeão/vice saírem da súmula onde o app já exibe. Cobradores não são
  // inventados (sem associadoId); súmula existente é preservada.
  const finalId = jogoIdPorNumero.get(21);
  const sumulasOriginais = state.sumulas || [];
  const sumulaFinalExistente = finalId
    ? sumulasOriginais.find((s) => s.jogoId === finalId)
    : undefined;
  const penaltisOficiais = [
    ...[1, 2, 3].map((ordem) => ({
      id: `pen-final-cru-${ordem}`,
      timeId: 'time-cruzeiro',
      ordem,
      convertido: true,
    })),
    ...[1, 2].map((ordem) => ({
      id: `pen-final-boca-${ordem}`,
      timeId: 'time-boca',
      ordem,
      convertido: true,
    })),
  ];
  const penaltisJaOficiais =
    (sumulaFinalExistente?.penaltis || []).filter(
      (p) => p.timeId === 'time-cruzeiro' && p.convertido
    ).length === 3 &&
    (sumulaFinalExistente?.penaltis || []).filter(
      (p) => p.timeId === 'time-boca' && p.convertido
    ).length === 2;
  const sumulasCorrigidas = !finalId
    ? sumulasOriginais
    : sumulaFinalExistente
      ? sumulasOriginais.map((s) =>
          s.jogoId === finalId
            ? {
                ...s,
                encerrada: true,
                periodoAtual: 'encerrado' as const,
                penaltis: penaltisJaOficiais ? s.penaltis : penaltisOficiais,
              }
            : s
        )
      : [
          ...sumulasOriginais,
          {
            jogoId: finalId,
            arbitro: '',
            local: 'Chácara Alegria',
            dataHora: '2026-12-19T18:00:00.000Z',
            duracaoTempoMin: 20,
            periodoAtual: 'encerrado' as const,
            cronometroIniciadoEm: null,
            segundosAcumulados: 0,
            escalacaoMandanteIds: [],
            escalacaoVisitanteIds: [],
            observacoesArbitro:
              'Grande Final: Cruzeiro 1 x 1 Boca Juniors; Cruzeiro campeão nos pênaltis por 3 a 2.',
            encerrada: true,
            penaltis: penaltisOficiais,
          },
        ];
  const sumulaFinalMudou =
    JSON.stringify(sumulasCorrigidas) !== JSON.stringify(sumulasOriginais);

  const nextState: ClubStoreState = {
    ...state,
    sumulas: sumulasCorrigidas,
    campeonatoAtual: campeonatoCorrigido,
    classificacaoImportada: null,
    reconciliacao12Versao: RECONCILIACAO_12_VERSAO,
    reconciliacao12Backup: backup,
    gols: [],
    jogos: ordenarJogos(nextJogos),
    eventos: [...eventosMantidos, ...eventosCriados],
  };
  const deduped = limparJogosDuplicadosState(nextState);
  return {
    state: { ...deduped.nextState, jogos: ordenarJogos(deduped.nextState.jogos) },
    changed: true,
    jogosCorrigidos,
    eventosCriados: eventosCriados.length,
    jogosCriados: jogosInseridos.length,
    jogosArquivados: jogosArquivados.length,
    eventosArquivados: eventosArquivados.length,
  };
}

/**
 * Verifica se um payload (local ou Firestore) ainda precisa da normalização,
 * para disparar a republicação do estado corrigido pela Direção.
 */
export function precisaNormalizacao12Edicao(
  parcial: Partial<ClubStoreState> | null | undefined
): boolean {
  if (!parcial || !Array.isArray(parcial.jogos)) return false;
  if (
    parcial.campeonatoAtual?.id &&
    parcial.campeonatoAtual.id !== CAMP_ID_12_EDICAO
  ) {
    return false;
  }
  const resultado = normalizarCalendario12Edicao({
    ...(parcial as ClubStoreState),
    jogos: parcial.jogos,
    eventos: Array.isArray(parcial.eventos) ? parcial.eventos : [],
    sumulas: Array.isArray(parcial.sumulas) ? parcial.sumulas : [],
  });
  return resultado.changed;
}
