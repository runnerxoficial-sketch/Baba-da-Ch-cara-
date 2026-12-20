import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENTOS_CONFERENCIA_OFICIAL_1_A_14,
  INITIAL_EVENTOS_12_EDICAO,
  INITIAL_STATE,
  INITIAL_SUMULAS_12_EDICAO,
  OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  SUMULA_GOLS_CARTOES_SYNC_VERSION,
  reconciliarEventosOficiaisJogos1a14,
  resolverAssociadoParaConferencia,
} from '../data/initialData';
import { mergePublicPayloads } from '../services/firestoreSync';
import {
  calcularClassificacaoComImportada,
  calcularClassificacaoCompleta,
  calcularEstatisticasJogadores,
  calcularPlacarPorEventos,
  hasJogoFinalizadoComPlacarReal,
} from '../utils/tournamentEngine';
import { buildSimulacaoSnapshot } from '../utils/simuladorEngine';
import { buildTextoSumulaWhatsApp } from '../utils/whatsappShare';
import { ClubStoreState, JogoEvento } from '../types/club';

function cloneState(): ClubStoreState {
  return JSON.parse(JSON.stringify(INITIAL_STATE)) as ClubStoreState;
}

function getAssocName(state: ClubStoreState, id: string): string {
  const found = state.associados.find((a) => a.id === id);
  return found?.apelido || found?.nome || id;
}

test('Súmulas Jogos 1 a 14: todos os nomes casam com segurança e sem duplicar associados', () => {
  const state = cloneState();
  const seenAssocIds = new Set(state.associados.map((a) => a.id));
  assert.equal(seenAssocIds.size, state.associados.length);

  const unresolved: string[] = [];
  for (const spec of EVENTOS_CONFERENCIA_OFICIAL_1_A_14) {
    const resolved = resolverAssociadoParaConferencia(
      state.associados,
      spec.nomeAtleta,
      spec.timeId
    );
    if (!resolved) {
      unresolved.push(`J${spec.numeroJogo} ${spec.nomeAtleta} (${spec.timeId})`);
    }
  }
  assert.deepEqual(unresolved, []);

  // Nome inexistente não casa e não inventa vínculo
  const unknown = resolverAssociadoParaConferencia(
    state.associados,
    'Jogador Inexistente XYZ',
    'time-boca'
  );
  assert.equal(unknown, null);
});

test('Súmulas Jogos 1 a 14: placares fecham, multiplicidade exata, gol contra fora da artilharia, artilharia/cartões/classificação conferem', () => {
  const state = cloneState();
  assert.equal(INITIAL_SUMULAS_12_EDICAO.length, 14);
  assert.equal(INITIAL_EVENTOS_12_EDICAO.length, 45);

  // Todos os placares dos jogos 1–14 fecham exatamente com a soma dos eventos (incluindo gol contra)
  for (let num = 1; num <= 14; num++) {
    const jogo = state.jogos.find((j) => j.numeroJogo === num)!;
    assert.ok(jogo, `Jogo ${num} deve existir`);
    const calc = calcularPlacarPorEventos(jogo, state.eventos);
    assert.equal(
      calc.mandante,
      jogo.placarMandante,
      `Jogo ${num} placar mandante divergente (${calc.mandante} vs ${jogo.placarMandante})`
    );
    assert.equal(
      calc.visitante,
      jogo.placarVisitante,
      `Jogo ${num} placar visitante divergente (${calc.visitante} vs ${jogo.placarVisitante})`
    );
    const sumula = state.sumulas.find((s) => s.jogoId === jogo.id);
    assert.equal(Boolean(sumula?.encerrada), true, `Súmula do Jogo ${num} deve estar encerrada`);
  }

  // Multiplicidade: Roniere 3 eventos de gol no Jogo 9; Feliphe 3 eventos de gol no Jogo 14
  const roniereJ9 = state.eventos.filter(
    (e) =>
      e.jogoId === 'jogo-09' &&
      e.tipo === 'gol' &&
      e.associadoId === 'assoc-of-19' &&
      e.timeId === 'time-penarol'
  );
  assert.equal(roniereJ9.length, 3);

  const felipheJ14 = state.eventos.filter(
    (e) =>
      e.jogoId === 'jogo-14' &&
      e.tipo === 'gol' &&
      e.associadoId === 'assoc-of-25' &&
      e.timeId === 'time-boca'
  );
  assert.equal(felipheJ14.length, 3);

  // Gol contra do Taiuri Reis no Jogo 7: conta para River Plate, não entra na artilharia do Taiuri
  const gcJ7 = state.eventos.filter(
    (e) =>
      e.jogoId === 'jogo-07' &&
      e.tipo === 'gol_contra' &&
      e.associadoId === 'assoc-of-21' &&
      e.timeId === 'time-del-valle'
  );
  assert.equal(gcJ7.length, 1);

  // Eventos da Rodada 2 (jogos 8–14) têm minutoNaoInformado=true e observação oficial
  const r2Eventos = state.eventos.filter((e) => e.id.startsWith('ev-r2-'));
  assert.equal(r2Eventos.length, 23);
  for (const ev of r2Eventos) {
    assert.equal(ev.minutoNaoInformado, true);
    assert.equal(ev.observacao, OBS_CONFERENCIA_MINUTO_NAO_INFORMADO);
  }

  // WhatsApp resumo do Jogo 9 não exibe minuto falso "1'", "2'" etc.
  const jogo9 = state.jogos.find((j) => j.id === 'jogo-09')!;
  const txtJ9 = buildTextoSumulaWhatsApp({
    campeonato: state.campeonatoAtual,
    jogo: jogo9,
    mandante: state.times.find((t) => t.id === 'time-penarol'),
    visitante: state.times.find((t) => t.id === 'time-del-valle'),
    placarMandante: 4,
    placarVisitante: 1,
    eventos: state.eventos,
    associados: state.associados,
  });
  assert.doesNotMatch(txtJ9, /⚽ \d+'/);

  // Conferência exata da ARTILHARIA
  const stats = calcularEstatisticasJogadores(
    state.associados,
    state.jogos,
    state.eventos,
    state.sumulas,
    []
  );
  const golsPorNome: Record<string, number> = {};
  for (const [id, st] of Object.entries(stats)) {
    if (st.gols > 0) golsPorNome[getAssocName(state, id)] = st.gols;
  }
  assert.deepEqual(golsPorNome, {
    Feliphe: 5,
    Pedro: 4,
    Tairan: 3,
    'Tiago Ribeiro': 3,
    Roniere: 3,
    Jonnes: 2,
    Daniel: 1,
    Igor: 1,
    'Gabriel Moraes': 1,
    Erick: 1,
    Ronyelton: 1,
    'Junior Gonçalves': 1,
    'Gabriel Alves': 1,
    Boltinho: 1,
    'Júnior Prof': 1,
    Yuri: 1,
  });
  assert.equal(stats['assoc-of-21']?.gols ?? 0, 0); // Taiuri Reis: 0 gols na artilharia
  assert.equal(stats['assoc-of-21']?.golsContra ?? 0, 1);

  // Conferência exata dos CARTÕES AMARELOS
  const amarelosPorNome: Record<string, number> = {};
  for (const [id, st] of Object.entries(stats)) {
    if (st.amarelos > 0) amarelosPorNome[getAssocName(state, id)] = st.amarelos;
  }
  assert.deepEqual(amarelosPorNome, {
    'Taiuri Reis': 3,
    Roniere: 2,
    Álisson: 1,
    Mbappe: 1,
    'Tiago Gonçalves': 1,
    'Junior Gonçalves': 1,
    Boltinho: 1,
    'Lucas Couto': 1,
    'Rafael Portugal': 1,
    Dinho: 1,
  });

  // Conferência exata dos CARTÕES VERMELHOS
  const vermelhosPorNome: Record<string, number> = {};
  for (const [id, st] of Object.entries(stats)) {
    if (st.vermelhos > 0) vermelhosPorNome[getAssocName(state, id)] = st.vermelhos;
  }
  assert.deepEqual(vermelhosPorNome, {
    Alex: 1,
  });

  // Conferência exata da CLASSIFICAÇÃO
  const classif = calcularClassificacaoCompleta(
    state.times,
    state.jogos,
    state.eventos,
    state.sumulas
  );
  assert.deepEqual(
    classif.linhas.map((l) => ({ id: l.time.id, pts: l.pontos })),
    [
      { id: 'time-boca', pts: 14 },
      { id: 'time-cruzeiro', pts: 11 },
      { id: 'time-river', pts: 8 },
      { id: 'time-penarol', pts: 5 },
      { id: 'time-del-valle', pts: 0 },
    ]
  );
});

test('Reconciliação idempotente: preserva existentes, cria faltantes, remove duplicados, guarda histórico e impede ressurreição no merge', () => {
  const base = cloneState();
  // Simula base antiga v0 (apenas R1 com 22 eventos + duplicado indevido + substituição legítima + sem R2)
  const r1Only = base.eventos.filter((e) => e.id.startsWith('ev-r1-'));
  const duplicateWrong: JogoEvento = {
    id: 'ev-dup-errado-j01',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-conv-14',
    tipo: 'gol',
    minuto: 19,
    periodo: '2T',
    criadoEm: '2026-12-05T16:09:00.000Z',
  };
  const legitSub: JogoEvento = {
    id: 'ev-sub-legit-j09',
    jogoId: 'jogo-09',
    timeId: 'time-del-valle',
    associadoId: 'assoc-conv-23',
    jogadorSaiId: 'assoc-conv-10',
    tipo: 'substituicao',
    minuto: 8,
    periodo: '1T',
    criadoEm: '2026-12-12T16:18:00.000Z',
  };

  const legacyState: ClubStoreState = {
    ...base,
    sumulaEventos1a14SyncVersion: 0,
    sumulaEventosRemovidosIds: [],
    sumulas: base.sumulas.filter((s) => Number(s.jogoId.replace(/\D/g, '')) <= 7),
    eventos: [...r1Only, duplicateWrong, legitSub],
  };

  const run1 = reconciliarEventosOficiaisJogos1a14(legacyState, {
    nowIso: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(run1.stats.naoCasados.length, 0);
  assert.equal(run1.stats.jaExistiam, 22);
  assert.equal(run1.stats.criados, 23);
  assert.equal(run1.stats.duplicadosCorrigidos, 1);
  assert.equal(run1.stats.sumulasAdicionadas, 7);
  assert.deepEqual(run1.stats.idsRemovidos, ['ev-dup-errado-j01']);
  assert.equal(run1.nextState.sumulaEventos1a14SyncVersion, SUMULA_GOLS_CARTOES_SYNC_VERSION);

  // Substituição legítima preservada e minuto oficial da R1 preservado
  assert.equal(
    run1.nextState.eventos.some((e) => e.id === 'ev-sub-legit-j09'),
    true
  );
  assert.equal(
    run1.nextState.eventos.find((e) => e.id === 'ev-r1-j01-01')?.minuto,
    6
  );
  assert.equal(
    Boolean(run1.nextState.eventos.find((e) => e.id === 'ev-r1-j01-01')?.minutoNaoInformado),
    false
  );

  // Histórico registrado no jogo onde o duplicado foi removido
  const sumJ1 = run1.nextState.sumulas.find((s) => s.jogoId === 'jogo-01');
  assert.ok((sumJ1?.historico?.length ?? 0) >= 1);

  // Rodar novamente (normal e forçado) é 100% idempotente
  const run2 = reconciliarEventosOficiaisJogos1a14(run1.nextState);
  assert.equal(run2.stats.criados, 0);
  assert.equal(run2.stats.duplicadosCorrigidos, 0);

  const run3Force = reconciliarEventosOficiaisJogos1a14(run1.nextState, { force: true });
  assert.equal(run3Force.stats.criados, 0);
  assert.equal(run3Force.stats.duplicadosCorrigidos, 0);
  assert.equal(run3Force.stats.jaExistiam, 45);
  assert.equal(run3Force.nextState.eventos.length, 46); // 45 oficiais + 1 substituição legítima

  // Merge com servidor antigo contendo o duplicado NÃO ressuscita o duplicado
  const merged = mergePublicPayloads(
    legacyState as unknown as Record<string, unknown>,
    run1.nextState as unknown as Record<string, unknown>,
    '2026-12-10T10:00:00.000Z',
    '2026-12-19T12:00:00.000Z'
  ) as unknown as ClubStoreState;
  assert.equal(
    merged.eventos.some((e) => e.id === 'ev-dup-errado-j01'),
    false
  );
  assert.equal(
    merged.eventos.filter((e) => e.tipo !== 'substituicao').length,
    45
  );
  assert.equal(
    merged.eventos.some((e) => e.id === 'ev-sub-legit-j09'),
    true
  );
  assert.equal(merged.sumulaEventos1a14SyncVersion, SUMULA_GOLS_CARTOES_SYNC_VERSION);
});

test('Reconciliação para item não casado sem inventar vínculo nem apagar evento do jogo', () => {
  const base = cloneState();
  const res = reconciliarEventosOficiaisJogos1a14(base, {
    force: true,
    specs: [
      ...EVENTOS_CONFERENCIA_OFICIAL_1_A_14.filter((s) => s.numeroJogo === 1),
      {
        id: 'ev-fantasma-j01',
        numeroJogo: 1,
        jogoId: 'jogo-01',
        timeId: 'time-penarol',
        nomeAtleta: 'Nome Sem Cadastro 999',
        tipo: 'gol',
        criadoEm: '2026-12-05T16:10:00.000Z',
      },
    ],
  });
  assert.equal(res.stats.naoCasados.length, 1);
  assert.equal(res.stats.naoCasados[0].nomeAtleta, 'Nome Sem Cadastro 999');
  assert.equal(res.nextState.associados.length, base.associados.length);
  assert.equal(res.nextState.eventos.some((e) => e.id === 'ev-fantasma-j01'), false);
});

test('Classificação Oficial usa a mesma regra do Simulador: deduplica jogos e ignora classificacaoImportada quando há jogo finalizado', () => {
  const base = cloneState();
  const jogo1 = base.jogos.find((j) => j.id === 'jogo-01')!;
  const duplicado = {
    ...jogo1,
    id: 'jogo-01-dup',
    placarMandante: 9,
    placarVisitante: 0,
  };
  const tabelaAntigaErrada = base.times.map((t) => ({
    timeId: t.id,
    pontos: 99,
    jogos: 9,
    vitorias: 9,
    empates: 0,
    derrotas: 0,
    golsPro: 50,
    golsContra: 0,
  }));

  const jogosComDup = [...base.jogos, duplicado];
  assert.equal(hasJogoFinalizadoComPlacarReal(jogosComDup, base.eventos, base.sumulas), true);

  const oficial = calcularClassificacaoComImportada(
    base.times,
    jogosComDup,
    base.eventos,
    base.sumulas,
    tabelaAntigaErrada
  );
  const sim = buildSimulacaoSnapshot({
    times: base.times,
    jogos: jogosComDup,
    eventos: base.eventos,
    sumulas: base.sumulas,
    classificacaoImportada: tabelaAntigaErrada,
    simulados: {},
    incluirEmAndamento: false,
  });

  assert.equal(sim.baseImportadaIgnoradaPorJogosReais, true);
  assert.deepEqual(
    oficial.linhas.map((l) => ({
      id: l.time.id,
      pts: l.pontos,
      j: l.jogos,
      v: l.vitorias,
      e: l.empates,
      d: l.derrotas,
      gp: l.golsPro,
      gc: l.golsContra,
      sg: l.saldoGols,
    })),
    sim.linhasOficiais.map((l) => ({
      id: l.time.id,
      pts: l.pontos,
      j: l.jogos,
      v: l.vitorias,
      e: l.empates,
      d: l.derrotas,
      gp: l.golsPro,
      gc: l.golsContra,
      sg: l.saldoGols,
    }))
  );

  // Quando NÃO há nenhum jogo finalizado, classificacaoImportada continua sendo usada
  const semFinalizados = base.jogos.map((j) => ({
    ...j,
    status: 'agendado' as const,
    placarMandante: null,
    placarVisitante: null,
  }));
  assert.equal(hasJogoFinalizadoComPlacarReal(semFinalizados, [], []), false);
  const fallbackImp = calcularClassificacaoComImportada(
    base.times,
    semFinalizados,
    [],
    [],
    tabelaAntigaErrada
  );
  assert.equal(fallbackImp.linhas[0].pontos, 99);
});
