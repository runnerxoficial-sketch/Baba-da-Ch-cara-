import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMP_ID_12_EDICAO,
  isConfrontoJaRealizadoUltimoSabadoEdicao12,
} from '../config/edicao12Regras';
import { normalizeDateToIso } from '../components/ImportarCopaFacilModal';
import {
  applyJacareLesaoMigrationIfNeeded,
  applyRodada2UpdatesIfNeeded,
  INITIAL_STATE,
  restaurarCalendarioOficial12Edicao,
} from '../data/initialData';
import {
  formatTopFieldsBreakdown,
  getPayloadFieldBreakdownKb,
  MAX_PUBLIC_DOC_KB,
  pushPublicStateConfirmedToFirestore,
} from '../services/firestoreSync';
import {
  Associado,
  CapasConfig,
  ClubStoreState,
  EventoPontuacao,
  Jogo,
  PlanilhaAnualAtletaRegistro,
  TimeCampeonato,
} from '../types/club';
import {
  aplicarAuditoriaCalendario,
  agruparJogosPorData,
  auditarCalendarioState,
  getDefaultTabelaGroupKey,
} from '../utils/calendarioAudit';
import {
  atribuirApelidoSemDuplicar,
  calcularArtilhariaSeparada,
  calcularRankingCapasSeparado,
  classifyCapasExtractError,
  parseCapasTabelaTextoDeterministico,
  somarLinhaEGolArtilharia,
  somarLinhaEGolRankingCapas,
} from '../utils/capasArtilharia';
import {
  atualizarConfrontoFinalSeGruposEncerrados,
  formatAppBuildVersion,
} from '../utils/rosterRepair';
import {
  getDiretoriaAssociados,
  isDiretoriaMember,
  temPermissaoDirecao,
} from '../utils/phoneAuth';
import { calcularTitulos } from '../utils/rankingTitulos';
import {
  isEscudoRefString,
  parseEscudoRefDocId,
  resolveTeamEscudo,
  toEscudoDocId,
} from '../utils/teamEscudos';
import {
  calcularAlertaFinalDia15Min,
  calcularClassificacaoCompleta,
  calcularMinutagemAcumuladaDia,
  calcularTitulosEParticipacoesJogador,
  getDiasDeVotacao,
  isMarcacaoGoleiro,
  limparJogosDuplicadosState,
  stripMarcacaoGoleiro,
  validateCompletarLancesPlacar,
} from '../utils/tournamentEngine';

const TEST_TIMES: TimeCampeonato[] = [
  {
    id: 'time-boca',
    campeonatoId: CAMP_ID_12_EDICAO,
    slotNumero: 1,
    nomeTime: 'Boca Juniors',
    sigla: 'BOC',
    definido: true,
    corPrimaria: '#003B7A',
    corSecundaria: '#FACC15',
  },
  {
    id: 'time-river',
    campeonatoId: CAMP_ID_12_EDICAO,
    slotNumero: 2,
    nomeTime: 'River Plate',
    sigla: 'RIV',
    definido: true,
    corPrimaria: '#FFFFFF',
    corSecundaria: '#DC2626',
  },
  {
    id: 'time-cruzeiro',
    campeonatoId: CAMP_ID_12_EDICAO,
    slotNumero: 3,
    nomeTime: 'Cruzeiro',
    sigla: 'CRU',
    definido: true,
    corPrimaria: '#1D4ED8',
    corSecundaria: '#FFFFFF',
  },
];

function cloneBaseStore(): ClubStoreState {
  return JSON.parse(JSON.stringify(INITIAL_STATE)) as ClubStoreState;
}

test('Workstream 1: agrupamento por dataIso nunca mistura jogo de 19/12 nos sábados anteriores', () => {
  const jogos: Jogo[] = [
    {
      id: 'j1',
      campeonatoId: CAMP_ID_12_EDICAO,
      fase: 'turno',
      rodada: 1,
      timeMandanteId: 'time-boca',
      timeVisitanteId: 'time-river',
      placarMandante: 1,
      placarVisitante: 0,
      dataIso: '2026-12-05',
      rotuloData: '05/12 (Sáb)',
      status: 'finalizado',
    },
    {
      id: 'j2',
      campeonatoId: CAMP_ID_12_EDICAO,
      fase: 'turno',
      rodada: 2,
      timeMandanteId: 'time-river',
      timeVisitanteId: 'time-cruzeiro',
      placarMandante: 2,
      placarVisitante: 1,
      dataIso: '2026-12-12',
      rotuloData: '12/12 (Sáb)',
      status: 'finalizado',
    },
    {
      id: 'j3',
      campeonatoId: CAMP_ID_12_EDICAO,
      fase: 'returno',
      rodada: 1,
      rodadaGlobal: 3,
      timeMandanteId: 'time-cruzeiro',
      timeVisitanteId: 'time-river',
      placarMandante: null,
      placarVisitante: null,
      dataIso: '2026-12-19',
      rotuloData: '19/12 (Sáb)',
      status: 'agendado',
    },
  ];

  const diasVotacao = getDiasDeVotacao(jogos);
  assert.equal(diasVotacao.length, 3);
  assert.equal(diasVotacao[0].dataIso, '2026-12-05');
  assert.deepEqual(
    diasVotacao[0].jogosDoDia.map((j) => j.id),
    ['j1']
  );
  assert.equal(diasVotacao[1].dataIso, '2026-12-12');
  assert.deepEqual(
    diasVotacao[1].jogosDoDia.map((j) => j.id),
    ['j2']
  );
  assert.equal(diasVotacao[2].dataIso, '2026-12-19');
  assert.deepEqual(
    diasVotacao[2].jogosDoDia.map((j) => j.id),
    ['j3']
  );

  const grupos = agruparJogosPorData(jogos);
  assert.equal(grupos.length, 3);
  assert.equal(grupos[2].dataIso, '2026-12-19');
  assert.deepEqual(
    grupos[2].jogos.map((j) => j.id),
    ['j3']
  );
});

test('Workstream 1: normalizeDateToIso não deduz data pela rodada', () => {
  assert.equal(normalizeDateToIso('', '2026'), undefined);
  assert.equal(normalizeDateToIso('Rodada 1', '2026'), undefined);
  assert.equal(normalizeDateToIso('SEM DATA', '2026'), undefined);
  assert.equal(normalizeDateToIso('19/12', '2026'), '2026-12-19');
  assert.equal(normalizeDateToIso('2026-12-12', '2026'), '2026-12-12');
});

test('Workstream 1: auditoria de calendário protege finalizados e registra historicoAjusteCalendario', () => {
  const base = cloneBaseStore();
  base.times = TEST_TIMES;
  base.jogos = [
    {
      id: 'jogo-divergente',
      campeonatoId: CAMP_ID_12_EDICAO,
      fase: 'turno',
      rodada: 2,
      timeMandanteId: 'time-boca',
      timeVisitanteId: 'time-cruzeiro',
      placarMandante: 1,
      placarVisitante: 1,
      dataIso: '2026-12-13',
      rotuloData: '12/12 (Sáb)',
      status: 'finalizado',
    },
  ];

  const report = auditarCalendarioState(base.jogos, base.times);
  assert.ok(report.temFinalizados);
  const naoSabado = report.items.find((i) => i.tipo === 'nao_sabado');
  assert.ok(naoSabado, 'Deveria detectar data fora de sábado');

  // Bloqueado sem confirmação explícita para jogos finalizados
  const blocked = aplicarAuditoriaCalendario({
    store: base,
    selections: [{ item: naoSabado }],
    autor: 'Diretoria Teste',
    confirmarJogosFinalizados: false,
  });
  assert.equal(blocked.appliedCount, 0);
  assert.equal(blocked.skippedFinalizadosCount, 1);
  assert.equal(blocked.nextStore.jogos[0].dataIso, '2026-12-13');

  // Aplicado com confirmação explícita + trilha historicoAjusteCalendario
  const applied = aplicarAuditoriaCalendario({
    store: base,
    selections: [{ item: naoSabado }],
    autor: 'Diretoria Teste',
    confirmarJogosFinalizados: true,
  });
  assert.equal(applied.appliedCount, 1);
  assert.equal(applied.nextStore.jogos[0].dataIso, '2026-12-12');
  assert.equal(applied.nextStore.jogos[0].historicoAjusteCalendario?.length, 1);
  assert.equal(applied.nextStore.jogos[0].historicoAjusteCalendario?.[0].autor, 'Diretoria Teste');
});

test('Workstream 1: regra de confrontos já realizados da 12ª Edição é restrita ao camp-12-libertadores-2026', () => {
  const jogoFinalizado: Jogo = {
    id: 'jogo-custom-river-cruzeiro',
    campeonatoId: CAMP_ID_12_EDICAO,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 1,
    placarVisitante: 1,
    dataIso: '2026-12-12',
    rotuloData: '12/12 (Sáb)',
    status: 'finalizado',
  };
  assert.equal(
    isConfrontoJaRealizadoUltimoSabadoEdicao12(jogoFinalizado, TEST_TIMES, CAMP_ID_12_EDICAO),
    true
  );

  // Jogos agendados de 19/12 (inclusive Cruzeiro x Boca e Cruzeiro x River) retornam false
  const jogoCruzeiroBoca19: Jogo = {
    ...jogoFinalizado,
    id: 'jogo-18',
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    dataIso: '2026-12-19',
    rotuloData: '19/12 (Sáb)',
    status: 'agendado',
  };
  assert.equal(
    isConfrontoJaRealizadoUltimoSabadoEdicao12(jogoCruzeiroBoca19, TEST_TIMES, CAMP_ID_12_EDICAO),
    false
  );

  const jogoCruzeiroRiver19: Jogo = {
    ...jogoCruzeiroBoca19,
    id: 'jogo-20',
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-river',
  };
  assert.equal(
    isConfrontoJaRealizadoUltimoSabadoEdicao12(jogoCruzeiroRiver19, TEST_TIMES, CAMP_ID_12_EDICAO),
    false
  );

  // Em outra edição/campeonato retorna false (mesmo finalizado com placar)
  const jogoOutraEdicao: Jogo = {
    ...jogoFinalizado,
    campeonatoId: 'camp-13-copa-2027',
  };
  assert.equal(
    isConfrontoJaRealizadoUltimoSabadoEdicao12(jogoOutraEdicao, TEST_TIMES, 'camp-13-copa-2027'),
    false
  );
});

test('Workstream 2B: limite de 900 KB com top campos no erro, erro de permissão com PIN e escudos/{timeId}', async () => {
  assert.equal(MAX_PUBLIC_DOC_KB, 900);

  const oversized = cloneBaseStore();
  // Adiciona payload grande em campeoesHistoricos para passar 900 KB
  oversized.campeoesHistoricos = [
    {
      id: 'camp-gigante',
      numeroEdicao: 1,
      rotuloEdicao: '1ª Edição',
      semestre: 1,
      ano: 2020,
      temaCampeonato: 'Teste',
      nomeTimeCampeao: 'Boca',
      nomeVice: 'River',
      artilheiro: 'Yuri',
      observacoes: 'Texto grande de teste com pontuação! '.repeat(28 * 1024),
    },
  ];

  const breakdown = getPayloadFieldBreakdownKb({
    campeoesHistoricos: oversized.campeoesHistoricos,
    times: oversized.times,
  });
  assert.equal(breakdown[0].key, 'campeoesHistoricos');
  assert.ok(breakdown[0].kb > 900);
  const formatted = formatTopFieldsBreakdown(
    { campeoesHistoricos: oversized.campeoesHistoricos, times: oversized.times },
    5
  );
  assert.ok(formatted.includes('campeoesHistoricos'));

  const sizeResult = await pushPublicStateConfirmedToFirestore(oversized, {
    bypassRosterGuard: true,
    skipNormalization: true,
  });
  assert.equal(sizeResult.ok, false);
  assert.equal(sizeResult.sizeExceeded, true);
  assert.ok(sizeResult.message.includes('900 KB'));
  assert.ok(sizeResult.message.includes('campeoesHistoricos'));

  // Erro de permissão retorna mensagem orientando reativar Acesso Diretoria com PIN
  const normalStore = cloneBaseStore();
  const permResult = await pushPublicStateConfirmedToFirestore(normalStore, {
    bypassRosterGuard: true,
    skipNormalization: true,
    forceFullTransaction: true,
    _transport: {
      runSectionUpdate: async () => undefined,
      runMergeTransaction: async () => {
        throw { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
      },
    },
  });
  assert.equal(permResult.ok, false);
  assert.ok(permResult.message.includes('PIN da Diretoria'));

  // Resolução de escudos/{timeId}
  const docId = toEscudoDocId('time-boca');
  assert.equal(docId, 'time-boca');
  assert.equal(isEscudoRefString('escudos/time-boca'), true);
  assert.equal(parseEscudoRefDocId('escudos/time-boca'), 'time-boca');

  const resolvedFromCollection = resolveTeamEscudo({
    team: {
      ...TEST_TIMES[0],
      escudoRef: 'escudos/time-boca',
      escudoUrl: 'data:image/png;base64,LEGACY',
    },
    escudosCollection: {
      'time-boca': 'data:image/webp;base64,FROM_COLLECTION',
    },
  });
  assert.equal(resolvedFromCollection.imageUrl, 'data:image/webp;base64,FROM_COLLECTION');

  const resolvedFallbackLegacy = resolveTeamEscudo({
    team: {
      ...TEST_TIMES[0],
      escudoRef: 'escudos/time-boca',
      escudoUrl: 'data:image/png;base64,LEGACY',
    },
    escudosCollection: {},
  });
  assert.equal(resolvedFallbackLegacy.imageUrl, 'data:image/png;base64,LEGACY');
});

test('Workstream 3: atleta jogaLinhaEGol (Quequeu) separa Linha vs Gol sem duplicar e soma opcionalmente', () => {
  const quequeu: Associado = {
    id: 'assoc-quequeu',
    nome: 'Quequeu Silva',
    apelido: 'Quequeu',
    telefone: '75999990001',
    email: '',
    posicao: 'Goleiro',
    perfil: 'associado',
    ehAssociadoOficial: true,
    ehGoleiro: true,
    jogaLinhaEGol: true,
    status: 'ativo',
    aprovado: true,
    dataEntrada: '2024-01-01',
  };
  const goleiroPuro: Associado = {
    id: 'assoc-gk-puro',
    nome: 'Bruno Goleiro',
    apelido: 'Bruno GK',
    telefone: '75999990002',
    email: '',
    posicao: 'Goleiro',
    perfil: 'associado',
    ehAssociadoOficial: true,
    ehGoleiro: true,
    jogaLinhaEGol: false,
    status: 'ativo',
    aprovado: true,
    dataEntrada: '2024-01-01',
  };
  const linhaPuro: Associado = {
    id: 'assoc-linha-puro',
    nome: 'Carlos Linha',
    apelido: 'Carlos',
    telefone: '75999990003',
    email: '',
    posicao: 'Atacante',
    perfil: 'associado',
    ehAssociadoOficial: true,
    ehGoleiro: false,
    jogaLinhaEGol: false,
    status: 'ativo',
    aprovado: true,
    dataEntrada: '2024-01-01',
  };

  const associados = [quequeu, goleiroPuro, linhaPuro];
  const capasConfig: CapasConfig = {
    baba: 1,
    quadrangularCampeao: 2,
    campeonatoCampeao: 5,
    campeonatoVice: 2,
  };

  // Planilha: 4 capas/gols na linha + 7 capas/gols no gol
  const planilhaRegistros: PlanilhaAnualAtletaRegistro[] = [
    {
      id: 'plan-q-linha',
      ano: 2026,
      associadoId: quequeu.id,
      nomeExtraido: 'Quequeu',
      ehGoleiro: false,
      capas: 4,
      gols: 4,
      jogos: 6,
      atualizadoEm: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'plan-q-gol',
      ano: 2026,
      associadoId: quequeu.id,
      nomeExtraido: 'Quequeu',
      ehGoleiro: true,
      capas: 7,
      gols: 1,
      jogos: 10,
      golsSofridos: 12,
      atualizadoEm: '2026-12-01T00:00:00.000Z',
    },
  ];

  // Eventos: 1 baba como linha, 1 baba como goleiro, 1 baba sem posição informada
  const eventosPontuacao: EventoPontuacao[] = [
    {
      id: 'ev-baba-linha',
      data: '2026-11-07',
      tipo: 'baba',
      titulo: 'Baba 07/11',
      times: [
        {
          id: 't1',
          nome: 'Time A',
          jogadorIds: [quequeu.id, linhaPuro.id],
          posicoesPorJogador: { [quequeu.id]: 'linha' },
        },
        { id: 't2', nome: 'Time B', jogadorIds: [goleiroPuro.id] },
      ],
      campeaoTimeId: 't1',
      gols: [{ jogadorId: quequeu.id, quantidade: 2 }],
    },
    {
      id: 'ev-baba-gol',
      data: '2026-11-14',
      tipo: 'baba',
      titulo: 'Baba 14/11',
      times: [
        {
          id: 't1',
          nome: 'Time A',
          jogadorIds: [quequeu.id],
          posicoesPorJogador: { [quequeu.id]: 'goleiro' },
        },
        { id: 't2', nome: 'Time B', jogadorIds: [linhaPuro.id] },
      ],
      campeaoTimeId: 't1',
      gols: [{ jogadorId: quequeu.id, quantidade: 1 }],
    },
    {
      id: 'ev-baba-sem-pos',
      data: '2026-11-21',
      tipo: 'baba',
      titulo: 'Baba 21/11',
      times: [
        { id: 't1', nome: 'Time A', jogadorIds: [quequeu.id] },
        { id: 't2', nome: 'Time B', jogadorIds: [linhaPuro.id] },
      ],
      campeaoTimeId: 't1',
    },
  ];

  // Primeiro testa planilha pura (4 Linha + 7 Gol = 11 combinado)
  const capasPlanilhaOnly = calcularRankingCapasSeparado({
    associados,
    eventosPontuacao: [],
    capasConfig,
    ano: 2026,
    planilhaRegistros,
  });
  assert.equal(
    capasPlanilhaOnly.jogadoresLinha.find((r) => r.associado.id === quequeu.id)?.totalCapas,
    4
  );
  assert.equal(
    capasPlanilhaOnly.goleiros.find((r) => r.associado.id === quequeu.id)?.totalCapas,
    7
  );
  const combinadoPlanilhaOnly = somarLinhaEGolRankingCapas(
    capasPlanilhaOnly.jogadoresLinha,
    capasPlanilhaOnly.goleiros
  );
  const qCombPlan = combinadoPlanilhaOnly.find((r) => r.associado.id === quequeu.id);
  assert.equal(qCombPlan?.capasLinha, 4);
  assert.equal(qCombPlan?.capasGoleiro, 7);
  assert.equal(qCombPlan?.totalCapas, 11);

  // Testa combinação completa (Planilha + Eventos com e sem posicoesPorJogador)
  const capasCompletas = calcularRankingCapasSeparado({
    associados,
    eventosPontuacao,
    capasConfig,
    ano: 2026,
    planilhaRegistros,
  });
  const qLinha = capasCompletas.jogadoresLinha.find((r) => r.associado.id === quequeu.id);
  const qGol = capasCompletas.goleiros.find((r) => r.associado.id === quequeu.id);
  // Linha = 4 (planilha) + 1 (ev-baba-linha) = 5
  assert.equal(qLinha?.totalCapas, 5);
  assert.equal(qLinha?.papeisNaoInformados, 0);
  // Goleiro = 7 (planilha) + 1 (ev-baba-gol) + 1 (ev-baba-sem-pos fallback primário) = 9
  assert.equal(qGol?.totalCapas, 9);
  assert.equal(qGol?.papeisNaoInformados, 1);
  assert.equal(
    qGol?.eventosDetalhe.find((d) => d.eventoId === 'ev-baba-sem-pos')?.papelNaoInformado,
    true
  );

  // Soma opcional Linha + Gol = 5 + 9 = 14 (sem dupla contagem do evento sem posição)
  const combinadoCompleto = somarLinhaEGolRankingCapas(
    capasCompletas.jogadoresLinha,
    capasCompletas.goleiros
  );
  assert.equal(
    combinadoCompleto.find((r) => r.associado.id === quequeu.id)?.totalCapas,
    14
  );

  // Atletas exclusivos não mudam
  assert.equal(
    capasCompletas.jogadoresLinha.some((r) => r.associado.id === goleiroPuro.id),
    false
  );
  assert.equal(
    capasCompletas.goleiros.some((r) => r.associado.id === linhaPuro.id),
    false
  );

  // Artilharia separada e combinada respeita função do evento e planilha
  const baseStore = cloneBaseStore();
  const artSep = calcularArtilhariaSeparada({
    associados,
    eventosPontuacao,
    campeonatoAtual: baseStore.campeonatoAtual,
    jogos: [],
    eventos: [],
    sumulas: [],
    ano: 2026,
    planilhaRegistros,
  });
  const artQLinha = artSep.jogadoresLinha.find((r) => r.associado.id === quequeu.id);
  const artQGol = artSep.goleiros.find((r) => r.associado.id === quequeu.id);
  assert.equal(artQLinha?.totalGols, 6); // 4 planilha + 2 ev-baba-linha
  assert.equal(artQGol?.totalGols, 2); // 1 planilha + 1 ev-baba-gol
  const artComb = somarLinhaEGolArtilharia(artSep.jogadoresLinha, artSep.goleiros);
  assert.equal(artComb.find((r) => r.associado.id === quequeu.id)?.totalGols, 8);
});

test('Workstream 4: R2 12/12 atualizada sem apagar R1 e R3 posicionada em 19/12', () => {
  const base = cloneBaseStore();
  base.rodada2SyncVersion = 0;
  const migrated = applyRodada2UpdatesIfNeeded(base);

  const expectedR2: Record<string, [number, number]> = {
    'jogo-08': [1, 1],
    'jogo-09': [4, 1],
    'jogo-10': [2, 2],
    'jogo-11': [0, 0],
    'jogo-12': [0, 2],
    'jogo-13': [2, 0],
    'jogo-14': [5, 0],
  };

  for (const [id, [pm, pv]] of Object.entries(expectedR2)) {
    const j = migrated.jogos.find((item) => item.id === id);
    assert.ok(j, `Jogo ${id} deve existir`);
    assert.equal(j.dataIso, '2026-12-12');
    assert.equal(j.status, 'finalizado');
    assert.equal(j.placarMandante, pm);
    assert.equal(j.placarVisitante, pv);
  }

  for (const id of ['jogo-15', 'jogo-16', 'jogo-17', 'jogo-18', 'jogo-19', 'jogo-20']) {
    const j = migrated.jogos.find((item) => item.id === id);
    assert.ok(j, `Jogo ${id} da 3ª rodada deve existir`);
    assert.equal(j.dataIso, '2026-12-19');
  }

  const r1Jogo = migrated.jogos.find((j) => j.id === 'jogo-01');
  assert.ok(r1Jogo);
  assert.equal(r1Jogo.dataIso, '2026-12-05');
});

test('Workstream 5: substituição por lesão de Kayo por Jacaré #8 preserva súmulas anteriores do Del Valle', () => {
  const base = cloneBaseStore();
  base.jacareLesaoMigrated = false;
  const migrated = applyJacareLesaoMigrationIfNeeded(base);

  const kayo = migrated.associados.find((a) => a.id === 'assoc-conv-10');
  const jacare = migrated.associados.find((a) => a.id === 'assoc-conv-23');
  assert.ok(kayo);
  assert.ok(jacare);
  assert.equal(kayo.substituidoPorLesao, true);
  assert.equal(kayo.substituidoPorId, 'assoc-conv-23');
  assert.equal(kayo.statusClinico, 'afastado_machucado');

  assert.equal(jacare.substituiuAssociadoId, 'assoc-conv-10');
  assert.equal(jacare.timeId, 'time-del-valle');
  assert.equal(jacare.numeroCamisa, 8);
  assert.notEqual(jacare.statusClinico, 'afastado_machucado');

  // R1 Del Valle (jogo-01..07) preserva Kayo na súmula e não injeta Jacaré rétroativamente
  const r1DelValleSumula = migrated.sumulas.find(
    (s) => s.jogoId === 'jogo-01' || s.jogoId === 'jogo-02'
  );
  if (r1DelValleSumula) {
    const hasJacare =
      r1DelValleSumula.escalacaoMandanteIds.includes('assoc-conv-23') ||
      r1DelValleSumula.escalacaoVisitanteIds.includes('assoc-conv-23');
    assert.equal(hasJacare, false);
  }
});

test('Workstream 6: marcação (G)/(Goleiro) classifica para Goleiros e limpa sufixo', () => {
  assert.equal(isMarcacaoGoleiro('Felipe (G)'), true);
  assert.equal(isMarcacaoGoleiro('Lucas (Goleiro)'), true);
  assert.equal(isMarcacaoGoleiro('Marcos - Gol'), true);
  assert.equal(isMarcacaoGoleiro('Yuri Nogueira', { ehGoleiro: false }), false);

  assert.equal(stripMarcacaoGoleiro('Felipe (G)'), 'Felipe');
  assert.equal(stripMarcacaoGoleiro('Lucas (Goleiro)'), 'Lucas');
});

test('Workstream 7: perfis dinâmicos de Direção, apelidos sem duplicar e RECOPA com peso oficial no ranking', () => {
  const customDir: Associado = {
    id: 'assoc-custom-dir',
    nome: 'Diretor Novo',
    apelido: 'DirNovo',
    telefone: '75988887777',
    email: '',
    posicao: 'Linha',
    perfil: 'direcao',
    ehDirecao: true,
    permissoesDirecao: ['sumula', 'disciplina'],
    ehAssociadoOficial: true,
    status: 'ativo',
    aprovado: true,
    dataEntrada: '2026-12-18',
  };

  assert.equal(isDiretoriaMember(customDir), true);
  assert.equal(temPermissaoDirecao(customDir, 'sumula'), true);
  assert.equal(temPermissaoDirecao(customDir, 'financeiro'), false);
  assert.ok(getDiretoriaAssociados([...INITIAL_STATE.associados, customDir]).some((d) => d.id === 'assoc-custom-dir'));

  const assocTeste: Associado = {
    ...customDir,
    id: 'assoc-apelido-teste',
    nome: 'Matheus Oliveira',
    apelido: 'Matheus',
    apelidos: ['Graumman'],
    apelidosHistoricos: ['Graumman'],
  };
  const updatedAlias = atribuirApelidoSemDuplicar(assocTeste, 'Graumman');
  assert.equal((updatedAlias.apelidos || []).length, 1);
  const addedAlias = atribuirApelidoSemDuplicar(assocTeste, 'Matheus G.');
  assert.equal((addedAlias.apelidos || []).length, 2);

  // Peso oficial da RECOPA mantido tanto no cálculo por jogador quanto no ranking geral
  const campeoes = cloneBaseStore().campeoesHistoricos;
  const recopas = cloneBaseStore().recopas.map((r) =>
    r.ano === 2026
      ? {
          ...r,
          vencedorRecopa: 'Time Campeão Recopa',
          elencoDetalhado: [{ id: 'el-r1', nome: 'Matheus G.', associadoId: assocTeste.id }],
        }
      : r
  );

  const resumoJogador = calcularTitulosEParticipacoesJogador(
    { ...assocTeste, ...addedAlias },
    campeoes,
    { rotuloEdicao: '12ª Edição', tema: 'Libertadores', participou: true },
    recopas,
    [{ ...assocTeste, ...addedAlias }]
  );
  assert.equal(resumoJogador.totalRecopas >= 1, true);
  assert.equal(resumoJogador.titulos.some((t) => t.tipo === 'recopa'), true);

  const ranking = calcularTitulos({
    campeoesHistoricos: campeoes,
    associados: [{ ...assocTeste, ...addedAlias }],
    recopas,
  });
  const itemRanking = ranking.porJogador.find(
    (item) => item.associadoId === assocTeste.id || item.associado?.id === assocTeste.id
  );
  assert.ok(itemRanking);
  assert.equal(itemRanking.total >= 1, true);
  assert.equal(itemRanking.recopas >= 1, true);
  assert.equal(itemRanking.conquistas.some((c) => c.tipo === 'recopa'), true);
});

test('Workstream 8: erros claros na leitura de imagem, Plano B sem IA, 3 sábados com 7 jogos (final no dia 19) e versão completa', () => {
  // 1) Classificação de erros HTTP/rede
  const errOffline = classifyCapasExtractError({ online: false });
  assert.equal(errOffline.category, 'offline');
  assert.match(errOffline.message, /Sem internet/i);

  const errHtml = classifyCapasExtractError({
    httpStatus: 200,
    contentType: 'text/html; charset=utf-8',
    rawBody: '<!doctype html><html><body>SPA</body></html>',
  });
  assert.equal(errHtml.category, 'route_missing');
  assert.ok(errHtml.message.includes('O servidor deste site não tem a leitura de imagens'));

  const err404 = classifyCapasExtractError({ httpStatus: 404, serverMessage: 'Not found' });
  assert.equal(err404.category, 'route_missing');
  assert.equal(err404.httpCode, 404);

  const err413 = classifyCapasExtractError({ httpStatus: 413 });
  assert.equal(err413.category, 'payload_too_large');
  assert.equal(err413.httpCode, 413);

  const err401 = classifyCapasExtractError({ httpStatus: 401, serverMessage: 'API key inválida' });
  assert.equal(err401.category, 'api_key');

  const err429 = classifyCapasExtractError({ httpStatus: 429 });
  assert.equal(err429.category, 'quota');

  const err504 = classifyCapasExtractError({ httpStatus: 504 });
  assert.equal(err504.category, 'timeout');

  const err422 = classifyCapasExtractError({ httpStatus: 422 });
  assert.equal(err422.category, 'unrecognized');

  // 2) Plano B determinístico ("Colar texto da tabela")
  const parsed = parseCapasTabelaTextoDeterministico(
    [
      'ARTILHARIA 2026',
      '1. Yuri Nogueira\t12\t10\t15',
      '2. Feliphe | 8 capas | 9 gols | 14 jogos',
      'GOLEIROS',
      'Quequeu (G) - 7 capas - 12 gols sofridos - 10 jogos',
    ].join('\n'),
    'ambos'
  );
  assert.equal(parsed.ano, 2026);
  assert.equal(parsed.jogadoresLinha.length, 2);
  assert.equal(parsed.jogadoresLinha[0].nome, 'Yuri Nogueira');
  assert.equal(parsed.jogadoresLinha[0].ehGoleiro, false);
  assert.equal(parsed.jogadoresLinha[1].capas, 8);
  assert.equal(parsed.jogadoresLinha[1].gols, 9);
  assert.equal(parsed.goleiros.length, 1);
  assert.equal(parsed.goleiros[0].nome, 'Quequeu');
  assert.equal(parsed.goleiros[0].ehGoleiro, true);
  assert.equal(parsed.goleiros[0].capas, 7);
  assert.equal(parsed.goleiros[0].golsSofridos, 12);

  // 3) Tabela oficial do 12º Campeonato: 3 dias com 7 jogos cada; a Grande
  // Final é o jogo 21 dentro do Sáb 19/12 (sem aba/grupo separado, sem SEM DATA)
  const base = cloneBaseStore();
  const grupos = agruparJogosPorData(base.jogos, base.campeonatoAtual.localPadrao);
  assert.equal(grupos.length, 3);
  assert.equal(grupos[0].label, 'Sáb 05/12');
  assert.equal(grupos[0].jogos.length, 7);
  assert.equal(grupos[1].label, 'Sáb 12/12');
  assert.equal(grupos[1].jogos.length, 7);
  assert.equal(grupos[2].label, 'Sáb 19/12');
  assert.equal(grupos[2].jogos.length, 7);
  assert.equal(grupos[2].jogos[6].id, 'jogo-21');
  assert.equal(grupos[2].jogos[6].fase, 'final');
  assert.deepEqual(
    grupos.flatMap((g) => g.jogos.map((j) => j.numeroJogo)),
    Array.from({ length: 21 }, (_, i) => i + 1)
  );

  // 4) Versão do app no rodapé inclui ano completo e hora
  const formattedVersion = formatAppBuildVersion('2026-12-18T14:30:00.000Z');
  assert.match(formattedVersion, /^v\d{4}\.\d{2}\.\d{2} · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test('Workstream 10 — Restaurar calendário oficial 12ª edição, 3 dias com 7 jogos, lances e minutagem 15m histórica', () => {
  const base = cloneBaseStore();
  const corrupted: ClubStoreState = {
    ...base,
    jogos: base.jogos.slice(0, 4).map((j) => ({ ...j, numeroJogo: 0, placarMandante: 9 })),
    sumulas: [],
    eventos: [],
    associados: base.associados.map((a, i) =>
      i === 0 ? { ...a, apelido: 'ApelidoPreservado' } : a
    ),
    votosCraque: [
      {
        id: 'vc-preservado',
        jogoId: 'jogo-01',
        eleitorAssociadoId: base.associados[0].id,
        candidatoAssociadoId: base.associados[1].id,
        criadoEm: '2026-12-05T19:00:00.000Z',
      },
    ],
    votosCapitaes: [
      {
        id: 'vcap-preservado',
        rodada: 1,
        capitaoAssociadoId: base.associados[0].id,
        timeId: 'time-boca',
        eleitorId: 'cap-1',
        eleitorNome: 'Capitão',
        goleiroId: base.associados[0].id,
        linhaIds: [base.associados[1].id],
        melhorJogadorId: base.associados[1].id,
        enviadoEm: '2026-12-05T19:05:00.000Z',
      },
    ],
  };

  const restoreRes = restaurarCalendarioOficial12Edicao(corrupted);
  assert.equal(restoreRes.stats.jogos, 21);
  assert.equal(restoreRes.stats.sumulas, 14);
  assert.equal(restoreRes.stats.eventos, 45);

  const restored = restoreRes.nextState;
  // Preserva associados, financeiro, votos, capas e campeões históricos intactos
  assert.equal(restored.associados[0].apelido, 'ApelidoPreservado');
  assert.equal(restored.votosCraque.length, 1);
  assert.equal(restored.votosCapitaes?.length, 1);
  assert.deepEqual(restored.pagamentos, corrupted.pagamentos);
  assert.deepEqual(restored.capasConfig, corrupted.capasConfig);
  assert.deepEqual(restored.campeoesHistoricos, corrupted.campeoesHistoricos);

  // Zero duplicados e zero Jogo 00
  const dupAudit = limparJogosDuplicadosState(restored);
  assert.equal(dupAudit.removedCount, 0);
  assert.equal(
    restored.jogos.every((j) => Number.isInteger(j.numeroJogo) && (j.numeroJogo ?? 0) >= 1),
    true
  );

  // 3 dias com 7 jogos cada (final dentro do dia 19) e aba padrão por data
  const grupos = agruparJogosPorData(restored.jogos, restored.campeonatoAtual.localPadrao);
  assert.equal(grupos.length, 3);
  assert.deepEqual(grupos.map((g) => g.jogos.length), [7, 7, 7]);
  assert.equal(getDefaultTabelaGroupKey(grupos, '2026-12-18'), 'date:2026-12-12');
  assert.equal(getDefaultTabelaGroupKey(grupos, '2026-12-19'), 'date:2026-12-19');

  // Classificação oficial conferida (Boca 14, Cruzeiro 11, River 8, Peñarol 5, Del Valle 0)
  const classif = calcularClassificacaoCompleta(
    restored.times,
    restored.jogos,
    restored.eventos,
    restored.sumulas
  );
  assert.deepEqual(
    classif.linhas.map((l) => ({
      id: l.time.id,
      pts: l.pontos,
      j: l.jogos,
      sg: l.saldoGols,
    })),
    [
      { id: 'time-boca', pts: 14, j: 6, sg: 10 },
      { id: 'time-cruzeiro', pts: 11, j: 5, sg: 4 },
      { id: 'time-river', pts: 8, j: 6, sg: -5 },
      { id: 'time-penarol', pts: 5, j: 6, sg: -1 },
      { id: 'time-del-valle', pts: 0, j: 5, sg: -8 },
    ]
  );

  // Todos os 7 jogos de 05/12 preservam súmula encerrada e duração 10 min
  const jogos0512 = restored.jogos.filter((j) => j.dataIso === '2026-12-05');
  assert.equal(jogos0512.length, 7);
  for (const j05 of jogos0512) {
    const s = restored.sumulas.find((sum) => sum.jogoId === j05.id);
    assert.equal(Boolean(s?.encerrada), true);
    assert.equal(s?.duracaoTempoMin, 10);
  }

  // Final fica pendente antes dos 20 jogos encerrados e preenche 1º x 2º automaticamente ao concluir o 20º
  const beforeFinal = atualizarConfrontoFinalSeGruposEncerrados(restored);
  const finalPending = beforeFinal.jogos.find((j) => j.id === 'jogo-21');
  assert.equal(finalPending?.timeMandanteId, '');
  assert.equal(finalPending?.timeVisitanteId, '');

  const all20DoneState: ClubStoreState = {
    ...restored,
    jogos: restored.jogos.map((j) =>
      j.fase === 'final' || j.status === 'finalizado'
        ? j
        : { ...j, status: 'finalizado', placarMandante: 1, placarVisitante: 0 }
    ),
  };
  const afterFinalAuto = atualizarConfrontoFinalSeGruposEncerrados(all20DoneState);
  const finalAuto = afterFinalAuto.jogos.find((j) => j.id === 'jogo-21');
  assert.equal(Boolean(finalAuto?.timeMandanteId), true);
  assert.equal(Boolean(finalAuto?.timeVisitanteId), true);
  assert.notEqual(finalAuto?.timeMandanteId, finalAuto?.timeVisitanteId);

  // Validação de completar lances sem alterar placar oficial (ex.: jogo-14 Boca 5 x 0 River)
  const jogo14 = restored.jogos.find((j) => j.id === 'jogo-14')!;
  const invalidCheck = validateCompletarLancesPlacar(jogo14, []);
  assert.equal(invalidCheck.matchesOfficialScore, false);
  assert.equal(invalidCheck.placarOficialMandante, 5);
  assert.equal(invalidCheck.placarOficialVisitante, 0);

  const validEventos14 = Array.from({ length: 5 }, (_, idx) => ({
    id: `ev-test-${idx}`,
    jogoId: jogo14.id,
    minuto: idx + 1,
    periodo: '1T' as const,
    tipo: 'gol' as const,
    timeId: 'time-boca',
    associadoId: restored.associados[0].id,
    criadoEm: '2026-12-12T18:00:00.000Z',
  }));
  const validCheck = validateCompletarLancesPlacar(jogo14, validEventos14);
  assert.equal(validCheck.matchesOfficialScore, true);

  // Regra retroativa dos 15 min: 05/12 e 12/12 cumpridos em histórico, ausentes permanecem ausentes, 19/12 ao vivo mantém alerta, 0 jogos seguro
  const refNow = Date.parse('2026-12-18T12:00:00');
  const firstAssocId =
    restored.associados.find((a) => a.timeId === 'time-boca')?.id || restored.associados[0].id;
  const alerta05 = calcularAlertaFinalDia15Min({
    diaChave: '2026-12-05',
    times: restored.times,
    jogos: restored.jogos,
    sumulas: restored.sumulas,
    eventos: restored.eventos,
    associados: restored.associados,
    elencoJogadores: restored.elencoJogadores,
    ausentesDiaIds: [firstAssocId],
    nowMs: refNow,
  });
  assert.equal(alerta05.isHistoricoEncerrado, true);
  assert.equal(alerta05.regraCumprida, true);
  assert.equal(alerta05.abaixoDe15.length, 0);
  assert.equal(
    alerta05.ausentesNoDia.some((x) => x.associado.id === firstAssocId),
    true
  );

  const alerta12 = calcularAlertaFinalDia15Min({
    diaChave: '2026-12-12',
    times: restored.times,
    jogos: restored.jogos,
    sumulas: restored.sumulas,
    eventos: restored.eventos,
    associados: restored.associados,
    elencoJogadores: restored.elencoJogadores,
    nowMs: refNow,
  });
  assert.equal(alerta12.isHistoricoEncerrado, true);
  assert.equal(alerta12.regraCumprida, true);
  assert.equal(alerta12.abaixoDe15.length, 0);

  const minBoca12 = calcularMinutagemAcumuladaDia({
    diaChave: '2026-12-12',
    timeId: 'time-boca',
    jogos: restored.jogos,
    sumulas: restored.sumulas,
    eventos: restored.eventos,
    associados: restored.associados,
    elencoJogadores: restored.elencoJogadores,
    ausentesDiaIds: [firstAssocId],
    nowMs: refNow,
  });
  const ausenteItem = minBoca12.find((m) => m.associado.id === firstAssocId);
  const presenteItem = minBoca12.find((m) => m.associado.id !== firstAssocId);
  assert.equal(ausenteItem?.statusMeta, 'ausente');
  assert.equal(presenteItem?.statusMeta, 'cumprida');
  assert.equal(presenteItem?.historicoDispensado, true);

  const alerta19 = calcularAlertaFinalDia15Min({
    diaChave: '2026-12-19',
    times: restored.times,
    jogos: restored.jogos,
    sumulas: restored.sumulas,
    eventos: restored.eventos,
    associados: restored.associados,
    elencoJogadores: restored.elencoJogadores,
    nowMs: refNow,
  });
  assert.equal(Boolean(alerta19.isHistoricoEncerrado), false);
  assert.equal(alerta19.abaixoDe15.length > 0, true);

  const alertaZero = calcularAlertaFinalDia15Min({
    diaChave: '2026-12-05',
    times: restored.times,
    jogos: [],
    sumulas: [],
    eventos: [],
    associados: restored.associados,
    nowMs: refNow,
  });
  assert.equal(alertaZero.jogosDoDiaCount, 0);
  assert.equal(alertaZero.abaixoDe15.length, 0);
});


