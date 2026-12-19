import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_STATE } from '../data/initialData';
import { ClubStoreState, Jogo } from '../types/club';
import { agruparJogosPorData } from '../utils/calendarioAudit';
import {
  EVENTOS_OFICIAIS_12_EDICAO,
  normalizarCalendario12Edicao,
  precisaNormalizacao12Edicao,
} from '../utils/normalizacao12Edicao';
import { atualizarConfrontoFinalSeGruposEncerrados } from '../utils/rosterRepair';
import {
  calcularClassificacaoComImportada,
  calcularClassificacaoCompleta,
  getDiasDeVotacao,
  ordenarJogos,
} from '../utils/tournamentEngine';

function cloneBaseStore(): ClubStoreState {
  return JSON.parse(JSON.stringify(INITIAL_STATE)) as ClubStoreState;
}

/** Reproduz o estado quebrado salvo no Firestore/local. */
function estadoQuebrado(): ClubStoreState {
  const base = cloneBaseStore();
  base.jogos = base.jogos.map((j) => {
    const numero = j.numeroJogo ?? 0;
    if (numero >= 8 && numero <= 14) {
      // O bug real: 2º sábado sem data, rodada/fase/status/placar desconfigurados.
      return {
        ...j,
        dataIso: '',
        rotuloData: 'SEM DATA',
        horario: '',
        rodada: 9,
        fase: 'turno' as const,
        status: 'agendado' as const,
        placarMandante: null,
        placarVisitante: null,
      };
    }
    if (numero >= 15 && numero <= 20) {
      return { ...j, dataIso: undefined, rotuloData: 'SEM DATA', placarMandante: 9, placarVisitante: 9 };
    }
    if (numero === 21) {
      return { ...j, dataIso: '', rotuloData: 'SEM DATA', rodada: 3, fase: 'returno' as const };
    }
    return j;
  });
  // Eventos oficiais faltando (toda a 2ª rodada + parte da 1ª) e um evento
  // customizado da súmula que precisa ser preservado.
  base.eventos = base.eventos.filter(
    (ev) => !['ev-r1-j01-01', 'ev-r1-j07-06'].includes(ev.id)
  );
  base.eventos.push({
    id: 'ev-custom-sub-1',
    jogoId: 'jogo-08',
    timeId: 'time-river',
    associadoId: 'assoc-conv-17',
    tipo: 'substituicao',
    jogadorSaiId: 'assoc-conv-19',
    minuto: 15,
    periodo: '2T',
    criadoEm: '2026-12-12T16:05:00.000Z',
  });
  // Tabela manual/importada antiga zerada por cima do cálculo.
  base.classificacaoImportada = base.times.map((t) => ({
    timeId: t.id,
    pontos: 0,
    jogos: 0,
    vitorias: 0,
    empates: 0,
    derrotas: 0,
    golsPro: 0,
    golsContra: 0,
  }));
  return base;
}

test('normalização pelo numeroJogo: 7/7/7 por dia, nenhum SEM DATA, ordem 1..21', () => {
  const quebrado = estadoQuebrado();
  assert.equal(precisaNormalizacao12Edicao(quebrado), true);

  const { state, changed } = normalizarCalendario12Edicao(quebrado);
  assert.equal(changed, true);

  const grupos = agruparJogosPorData(
    ordenarJogos(state.jogos),
    state.campeonatoAtual.localPadrao
  );
  assert.deepEqual(
    grupos.map((g) => g.label),
    ['Sáb 05/12', 'Sáb 12/12', 'Sáb 19/12']
  );
  assert.deepEqual(
    grupos.map((g) => g.dataIso),
    ['2026-12-05', '2026-12-12', '2026-12-19']
  );
  assert.deepEqual(
    grupos.map((g) => g.jogos.length),
    [7, 7, 7]
  );
  assert.equal(
    grupos.some((g) => g.label.includes('SEM DATA') || g.titulo.includes('SEM DATA')),
    false
  );

  // Lista renderizada exatamente em ordem 1,2,3,...,21, sem repetir nem pular.
  const ordemRenderizada = grupos.flatMap((g) => g.jogos.map((j) => j.numeroJogo));
  assert.deepEqual(
    ordemRenderizada,
    Array.from({ length: 21 }, (_, i) => i + 1)
  );

  const porNumero = new Map(state.jogos.map((j) => [j.numeroJogo, j]));
  for (let n = 8; n <= 14; n += 1) {
    assert.equal(porNumero.get(n)?.dataIso, '2026-12-12', `jogo ${n} em 12/12`);
    assert.equal(porNumero.get(n)?.rodada, 2);
    assert.equal(porNumero.get(n)?.status, 'finalizado');
  }
  for (let n = 1; n <= 14; n += 1) {
    const jogo = porNumero.get(n)!;
    assert.equal(jogo.status, 'finalizado', `jogo ${n} encerrado`);
    assert.notEqual(jogo.placarMandante, null);
    assert.notEqual(jogo.placarVisitante, null);
  }
  for (let n = 15; n <= 21; n += 1) {
    const jogo = porNumero.get(n)!;
    assert.equal(jogo.dataIso, '2026-12-19', `jogo ${n} em 19/12`);
    assert.equal(jogo.status, 'agendado', `jogo ${n} agendado`);
    assert.equal(jogo.placarMandante, null);
    assert.equal(jogo.placarVisitante, null);
  }
  const final = porNumero.get(21)!;
  assert.equal(final.fase, 'final');
  assert.equal(final.horario, '18:00');
  assert.equal(final.rotuloConfronto, '1º Colocado × 2º Colocado');

  // Dias de votação acompanham os mesmos 3 sábados (índices estáveis).
  const dias = getDiasDeVotacao(state.jogos);
  assert.deepEqual(
    dias.map((d) => d.dataIso),
    ['2026-12-05', '2026-12-12', '2026-12-19']
  );
  assert.deepEqual(
    dias.map((d) => d.jogosDoDia.length),
    [7, 7, 7]
  );
});

test('classificação automática exata, ignorando classificacaoImportada zerada', () => {
  const { state } = normalizarCalendario12Edicao(estadoQuebrado());
  const { linhas } = calcularClassificacaoComImportada(
    state.times,
    state.jogos,
    state.eventos,
    state.sumulas,
    state.classificacaoImportada
  );
  const resumo = linhas.map((l) => ({
    time: l.time.nomeTime,
    pontos: l.pontos,
    jogos: l.jogos,
    vitorias: l.vitorias,
    empates: l.empates,
    derrotas: l.derrotas,
    golsPro: l.golsPro,
    golsContra: l.golsContra,
  }));
  assert.deepEqual(resumo, [
    { time: 'Boca Juniors', pontos: 14, jogos: 6, vitorias: 4, empates: 2, derrotas: 0, golsPro: 13, golsContra: 3 },
    { time: 'Cruzeiro', pontos: 11, jogos: 5, vitorias: 3, empates: 2, derrotas: 0, golsPro: 7, golsContra: 3 },
    { time: 'River Plate', pontos: 8, jogos: 6, vitorias: 2, empates: 2, derrotas: 2, golsPro: 4, golsContra: 9 },
    { time: 'Peñarol', pontos: 5, jogos: 6, vitorias: 1, empates: 2, derrotas: 3, golsPro: 6, golsContra: 7 },
    { time: 'Independiente del Valle', pontos: 0, jogos: 5, vitorias: 0, empates: 0, derrotas: 5, golsPro: 1, golsContra: 9 },
  ]);

  // Lançar/editar um placar e encerrar atualiza a tabela na hora.
  const jogosEditados = state.jogos.map((j) =>
    j.numeroJogo === 15
      ? { ...j, status: 'finalizado' as const, placarMandante: 1, placarVisitante: 0 }
      : j
  );
  const depois = calcularClassificacaoComImportada(
    state.times,
    jogosEditados,
    state.eventos,
    state.sumulas,
    state.classificacaoImportada
  );
  const cruzeiro = depois.linhas.find((l) => l.time.id === 'time-cruzeiro')!;
  assert.equal(cruzeiro.pontos, 14);
  assert.equal(cruzeiro.jogos, 6);
});

test('gols/cartões oficiais criados sem duplicar; idempotência e preservação', () => {
  const quebrado = estadoQuebrado();
  const sumulasAntes = JSON.stringify(quebrado.sumulas);
  const associadosAntes = quebrado.associados.length;

  const primeira = normalizarCalendario12Edicao(quebrado);
  assert.equal(primeira.changed, true);
  assert.ok(primeira.eventosCriados > 0);

  // Todos os eventos oficiais presentes, com multiplicidade (Roniere 3x, Feliphe 3x).
  const chave = (ev: (typeof primeira.state.eventos)[number]) =>
    `${ev.jogoId}::${ev.tipo}::${ev.associadoId}::${ev.timeId}`;
  const contagem = new Map<string, number>();
  for (const ev of primeira.state.eventos) {
    contagem.set(chave(ev), (contagem.get(chave(ev)) || 0) + 1);
  }
  for (const oficial of EVENTOS_OFICIAIS_12_EDICAO) {
    assert.ok(
      (contagem.get(chave(oficial)) || 0) >= 1,
      `evento oficial presente: ${oficial.id}`
    );
  }
  assert.equal(
    primeira.state.eventos.filter(
      (ev) => ev.jogoId === 'jogo-09' && ev.tipo === 'gol' && ev.associadoId === 'assoc-of-19'
    ).length,
    3,
    'Roniere: 3 gols no jogo 9'
  );
  assert.equal(
    primeira.state.eventos.filter(
      (ev) => ev.jogoId === 'jogo-14' && ev.tipo === 'gol' && ev.associadoId === 'assoc-of-25'
    ).length,
    3,
    'Feliphe: 3 gols no jogo 14'
  );
  assert.equal(
    primeira.state.eventos.filter((ev) => ev.id === 'ev-custom-sub-1').length,
    1,
    'evento customizado preservado'
  );
  assert.equal(JSON.stringify(primeira.state.sumulas), sumulasAntes, 'súmulas intactas');
  assert.equal(primeira.state.associados.length, associadosAntes);

  // Rodar de novo não duplica nem altera nada.
  const segunda = normalizarCalendario12Edicao(primeira.state);
  assert.equal(segunda.changed, false);
  assert.equal(segunda.eventosCriados, 0);
  assert.equal(segunda.state.eventos.length, primeira.state.eventos.length);
  assert.deepEqual(segunda.state.jogos, primeira.state.jogos);
  assert.equal(precisaNormalizacao12Edicao(primeira.state), false);
});

test('agruparJogosPorData resgata a data do rotuloData quando dataIso falta', () => {
  const jogoSemDataIso: Jogo = {
    id: 'jogo-08',
    campeonatoId: 'camp-12-libertadores-2026',
    numeroJogo: 8,
    ordem: 8,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 1,
    placarVisitante: 1,
    horario: '15:50',
    rotuloData: '12/12 (Sáb) · 15:50',
    status: 'finalizado',
  };
  const grupos = agruparJogosPorData([jogoSemDataIso]);
  assert.equal(grupos.length, 1);
  assert.equal(grupos[0].dataIso, '2026-12-12');
  assert.equal(grupos[0].label, 'Sáb 12/12');
});

test('normalização preserva resultado futuro dos jogos 15-21 ao recarregar', () => {
  const { state } = normalizarCalendario12Edicao(estadoQuebrado());
  const comResultado = {
    ...state,
    jogos: state.jogos.map((j) =>
      j.numeroJogo === 15
        ? { ...j, status: 'finalizado' as const, placarMandante: 2, placarVisitante: 1 }
        : j.numeroJogo === 21
          ? {
              ...j,
              timeMandanteId: 'time-boca',
              timeVisitanteId: 'time-cruzeiro',
              rotuloConfronto: '',
              finalDefinidaManualmente: true,
            }
          : j
    ),
  };
  const denovo = normalizarCalendario12Edicao(comResultado);
  const jogo15 = denovo.state.jogos.find((j) => j.numeroJogo === 15)!;
  assert.equal(jogo15.status, 'finalizado');
  assert.equal(jogo15.placarMandante, 2);
  assert.equal(jogo15.placarVisitante, 1);
  const final = denovo.state.jogos.find((j) => j.numeroJogo === 21)!;
  assert.equal(final.timeMandanteId, 'time-boca');
  assert.equal(final.timeVisitanteId, 'time-cruzeiro');
});

test('final preenche 1º x 2º ao encerrar os 20 classificatórios, mesmo com extra/duplicado agendado', () => {
  const { state } = normalizarCalendario12Edicao(estadoQuebrado());
  const encerrados = state.jogos.map((j) =>
    (j.numeroJogo ?? 0) >= 15 && (j.numeroJogo ?? 0) <= 20
      ? { ...j, status: 'finalizado' as const, placarMandante: 1, placarVisitante: 0 }
      : j
  );
  const jogo15 = encerrados.find((j) => j.numeroJogo === 15)!;
  const comRuido: ClubStoreState = {
    ...state,
    jogos: [
      ...encerrados,
      // Duplicado antigo do jogo 15 ainda agendado e jogo extra manual:
      // nenhum dos dois pode travar nem poluir a definição da final.
      { ...jogo15, id: 'jogo-15-duplicado-antigo', status: 'agendado', placarMandante: null, placarVisitante: null },
      { ...jogo15, id: 'jogo-extra-manual', numeroJogo: undefined, manualExtra: true, status: 'agendado', placarMandante: null, placarVisitante: null },
    ],
  };
  const esperado = calcularClassificacaoCompleta(
    state.times,
    encerrados.filter((j) => j.fase !== 'final'),
    state.eventos,
    state.sumulas
  ).linhas;
  const preenchido = atualizarConfrontoFinalSeGruposEncerrados(comRuido);
  const final = preenchido.jogos.find((j) => j.numeroJogo === 21)!;
  assert.equal(final.timeMandanteId, esperado[0].time.id);
  assert.equal(final.timeVisitanteId, esperado[1].time.id);
  assert.equal(final.rotuloConfronto, '');

  // Final definida manualmente nunca é sobrescrita.
  const manual: ClubStoreState = {
    ...comRuido,
    jogos: comRuido.jogos.map((j) =>
      j.numeroJogo === 21
        ? { ...j, timeMandanteId: 'time-river', timeVisitanteId: 'time-penarol', finalDefinidaManualmente: true }
        : j
    ),
  };
  const finalManual = atualizarConfrontoFinalSeGruposEncerrados(manual).jogos.find(
    (j) => j.numeroJogo === 21
  )!;
  assert.equal(finalManual.timeMandanteId, 'time-river');
  assert.equal(finalManual.timeVisitanteId, 'time-penarol');

  // Reabrir um classificatório volta a final automática para placeholder.
  const reaberto: ClubStoreState = {
    ...preenchido,
    jogos: preenchido.jogos.map((j) =>
      j.numeroJogo === 20 ? { ...j, status: 'agendado' as const } : j
    ),
  };
  const finalReaberta = atualizarConfrontoFinalSeGruposEncerrados(reaberto).jogos.find(
    (j) => j.numeroJogo === 21
  )!;
  assert.equal(finalReaberta.timeMandanteId, '');
  assert.equal(finalReaberta.timeVisitanteId, '');
});

test('reconciliação do site real: duplicados/faltantes/exemplo saem, oficial fica', () => {
  const base = cloneBaseStore();
  // Site real 19/12: faltam 01/04/12/13/15/21, duplicados 18/19, jogo
  // inexistente, cabeçalho errado, tabela importada e artilharia de exemplo.
  base.jogos = base.jogos.filter((j) => ![1, 4, 12, 13, 15, 21].includes(j.numeroJogo ?? 0));
  const jogo18 = base.jogos.find((j) => j.numeroJogo === 18)!;
  const jogo19 = base.jogos.find((j) => j.numeroJogo === 19)!;
  base.jogos.push(
    { ...jogo18, id: 'dup-18-delvalle-river', timeMandanteId: 'time-del-valle', timeVisitanteId: 'time-river', dataIso: '2026-12-12', status: 'finalizado', placarMandante: 1, placarVisitante: 1 },
    { ...jogo19, id: 'dup-19-penarol-delvalle', timeMandanteId: 'time-penarol', timeVisitanteId: 'time-del-valle', dataIso: '2026-12-12', status: 'finalizado', placarMandante: 4, placarVisitante: 1 }
  );
  base.campeonatoAtual = { ...base.campeonatoAtual, tema: 'A definir...', semestre: 1 };
  base.classificacaoImportada = base.times.map((t) => ({ timeId: t.id, pontos: 11, jogos: 5, vitorias: 3, empates: 2, derrotas: 0, golsPro: 11, golsContra: 3 }));
  base.eventos.push({ id: 'ev-exemplo-lucas', jogoId: 'jogo-09', timeId: 'time-penarol', associadoId: 'assoc-of-29', tipo: 'gol', minuto: 2, periodo: '1T', criadoEm: '2026-12-12T16:12:00.000Z' });
  base.gols = [{ id: 'gol-legacy-exemplo', jogoId: 'jogo-09', associadoId: 'assoc-of-29', timeId: 'time-penarol', quantidade: 3 }];

  const { state, jogosCriados, jogosArquivados } = normalizarCalendario12Edicao(base);
  assert.equal(state.jogos.length, 21);
  assert.deepEqual(state.jogos.map((j) => j.numeroJogo), Array.from({ length: 21 }, (_, i) => i + 1));
  assert.equal(jogosCriados, 6);
  assert.equal(jogosArquivados, 2);
  assert.equal(state.reconciliacao12Versao, 1);
  assert.equal(state.reconciliacao12Backup?.jogosArquivados.length, 2);
  assert.equal(state.classificacaoImportada, null);
  assert.equal(state.gols.length, 0);
  assert.equal(state.eventos.some((e) => e.id === 'ev-exemplo-lucas'), false);
  assert.equal(state.campeonatoAtual.semestre, 2);
  assert.notEqual(state.campeonatoAtual.tema, 'A definir...');
  const { linhas } = calcularClassificacaoCompleta(state.times, state.jogos, state.eventos, state.sumulas);
  assert.deepEqual(linhas.map((l) => [l.time.nomeTime, l.pontos]), [
    ['Boca Juniors', 14], ['Cruzeiro', 11], ['River Plate', 8], ['Peñarol', 5], ['Independiente del Valle', 0],
  ]);
  // Idempotente: rodar de novo não muda nem duplica backup.
  const denovo = normalizarCalendario12Edicao(state);
  assert.equal(denovo.changed, false);
});
