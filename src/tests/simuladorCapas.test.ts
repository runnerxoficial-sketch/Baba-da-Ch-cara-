import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApiApp } from '../../server';
import {
  INITIAL_STATE,
  INITIAL_TIMES,
  JOGOS_OFICIAIS_12_EDICAO,
} from '../data/initialData';
import { mergePublicPayloads } from '../services/firestoreSync';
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
  auditarCapasDoAno,
  calcularArtilhariaDoAno,
  calcularRankingCapasDoAno,
  classifyCapasExtractError,
  restaurarPontuacaoCapasDoAno,
  zerarPontuacaoCapasDoAno,
} from '../utils/capasArtilharia';
import {
  buildSimulacaoSnapshot,
  calcularAvaliacaoModelo,
  calcularEvolucaoPorRodada,
  gerarTextoResumoSimulacao,
  mulberry32,
  rankearSimulado,
  runMonteCarloSimulacaoSync,
} from '../utils/simuladorEngine';

function makeTeam(id: string, nomeTime: string, slotNumero: number): TimeCampeonato {
  return {
    id,
    campeonatoId: 'camp-test',
    nomeTime,
    sigla: nomeTime.slice(0, 3).toUpperCase(),
    definido: true,
    corPrimaria: '#00AA55',
    corSecundaria: '#FFFFFF',
    slotNumero,
  };
}

test('Simulador 12ª edição: ignora tabela importada zerada, exclui Final e confere jogos 1-14 e pendentes 15-20', () => {
  const staleImport = INITIAL_TIMES.map((t) => ({
    timeId: t.id,
    nomeTime: t.nomeTime,
    pontos: 0,
    jogos: 0,
    vitorias: 0,
    empates: 0,
    derrotas: 0,
    golsPro: 0,
    golsContra: 0,
    saldoGols: 0,
    cartoesAmarelos: 0,
    cartoesVermelhos: 0,
  }));

  const snapshot = buildSimulacaoSnapshot({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    classificacaoImportada: staleImport,
    simulados: {},
    incluirEmAndamento: false,
    considerarMando: false,
    vagasClassificacao: 2,
  });

  assert.equal(snapshot.baseImportadaIgnoradaPorJogosReais, true);
  assert.equal(snapshot.usandoBaseImportada, false);
  assert.equal(snapshot.jogosFinalizadosBase.length, 14);
  assert.equal(snapshot.jogosRestantes.length, 6);
  // Final (jogo 21) não pode entrar como jogo pendente
  assert.equal(
    snapshot.jogosRestantes.some((j) => j.fase === 'final' || j.numeroJogo === 21),
    false
  );

  const ptsById = new Map(snapshot.linhasOficiais.map((l) => [l.time.id, l.pontos]));
  assert.equal(ptsById.get('time-boca'), 14);
  assert.equal(ptsById.get('time-cruzeiro'), 11);
  assert.equal(ptsById.get('time-river'), 8);
  assert.equal(ptsById.get('time-penarol'), 5);
  assert.equal(ptsById.get('time-del-valle'), 0);

  // Probabilidades de cada jogo pendente somam 100%
  for (const j of snapshot.jogosRestantes) {
    const p = snapshot.probabilidadePorJogo[j.id];
    assert.ok(p, `probabilidade ausente para ${j.id}`);
    const soma = p.probMandantePct + p.probEmpatePct + p.probVisitantePct;
    assert.ok(Math.abs(soma - 100) < 0.25, `soma inválida ${soma} no jogo ${j.id}`);
  }
});

test('Simulador Monte Carlo: determinístico por semente, duplas finalistas somam 100%, placar travado respeitado e garantido/eliminado corretos', () => {
  const mcA = runMonteCarloSimulacaoSync({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    simulados: {},
    considerarMando: false,
    incluirEmAndamento: false,
    vagasClassificacao: 2,
    iteracoesAlvo: 1500,
  });
  const mcB = runMonteCarloSimulacaoSync({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    simulados: {},
    considerarMando: false,
    incluirEmAndamento: false,
    vagasClassificacao: 2,
    iteracoesAlvo: 1500,
  });

  // Reprodutibilidade exata com semente determinística interna
  for (const t of INITIAL_TIMES) {
    assert.equal(
      mcA.porTime[t.id].probClassificarRaw,
      mcB.porTime[t.id].probClassificarRaw
    );
  }

  // Soma das duplas finalistas = 100%
  const somaDuplas = mcA.duplasFinalistas.reduce((acc, d) => acc + d.pct, 0);
  assert.ok(Math.abs(somaDuplas - 100) < 0.6, `soma das duplas deve ser 100%, deu ${somaDuplas}`);

  // Del Valle (0 pts, 3 jogos restantes = máx 9 pts) já está matematicamente eliminado frente a Boca (14) e Cruzeiro (11)
  assert.equal(mcA.porTime['time-del-valle'].matematicamenteEliminado, true);
  assert.equal(mcA.porTime['time-del-valle'].probClassificarRaw, 0);

  // Boca (14 pts) ainda pode empatar com Cruzeiro (máx 20) e River (máx 14), então não está garantido por pontos ainda
  assert.equal(mcA.porTime['time-boca'].matematicamenteGarantido, false);

  // Ao travar vitória do Boca no jogo 16 (vai a 17 pts > máx de River 14 e Peñarol 11), Boca fica garantido!
  const jogo16 = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.numeroJogo === 16)!;
  const mcBocaGarantido = runMonteCarloSimulacaoSync({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    simulados: {
      [jogo16.id]: {
        placarMandante: jogo16.timeMandanteId === 'time-boca' ? 2 : 0,
        placarVisitante: jogo16.timeVisitanteId === 'time-boca' ? 2 : 0,
        travado: true,
      },
    },
    considerarMando: false,
    incluirEmAndamento: false,
    vagasClassificacao: 2,
    iteracoesAlvo: 500,
  });
  assert.equal(mcBocaGarantido.porTime['time-boca'].matematicamenteGarantido, true);
  assert.equal(mcBocaGarantido.porTime['time-boca'].probClassificarRaw, 100);

  // Placar manual travado altera snapshot corretamente
  const jogo15 = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.numeroJogo === 15)!;
  const snapLocked = buildSimulacaoSnapshot({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    simulados: {
      [jogo15.id]: { placarMandante: 0, placarVisitante: 4, travado: true },
    },
    incluirEmAndamento: false,
    vagasClassificacao: 2,
  });
  const delValleSim = snapLocked.linhasSimuladas.find((l) => l.time.id === 'time-del-valle')!;
  assert.equal(delValleSim.pontos, 3);
  assert.equal(delValleSim.jogos, 6);
  assert.equal(delValleSim.jogosRestantes, 2);
  // Base oficial permanece intacta (jogo 15 continua em jogosRestantes)
  assert.equal(snapLocked.jogosRestantes.some((j) => j.id === jogo15.id), true);

  // Texto WhatsApp marcado como SIMULAÇÃO e com ordem exata PTS | J | V | E | D | GP | GC | SG | %
  const texto = gerarTextoResumoSimulacao({
    campeonatoRotulo: '12ª Edição',
    linhasSimuladas: snapLocked.linhasSimuladas,
    monteCarlo: mcA,
    times: INITIAL_TIMES,
  });
  assert.match(texto, /SIMULAÇÃO/);
  assert.match(texto, /PTS \| .*V .*E .*D \| GP .* GC .* SG /);
});

test('Simulador critérios de desempate (Seção 10): ordem exata e confronto direto somente com exatamente 2 times', () => {
  const tA = makeTeam('a', 'Alfa', 1);
  const tB = makeTeam('b', 'Beta', 2);
  const tC = makeTeam('c', 'Gama', 3);

  // 1) Empate em PTS e V -> decide por SG (maior)
  const rSG = rankearSimulado({
    times: [tA, tB, tC],
    partidasComPlacar: [
      { timeMandanteId: 'a', timeVisitanteId: 'c', gM: 1, gV: 0 },
      { timeMandanteId: 'b', timeVisitanteId: 'c', gM: 3, gV: 0 },
    ],
    cartoesPorTime: { a: { vermelhos: 0, amarelos: 0 }, b: { vermelhos: 0, amarelos: 0 }, c: { vermelhos: 0, amarelos: 0 } },
  });
  assert.equal(rSG.sorted[0].time.id, 'b');

  // 2) Empate em PTS, V, SG -> decide por GP (maior)
  const rGP = rankearSimulado({
    times: [tA, tB, tC],
    partidasComPlacar: [
      { timeMandanteId: 'a', timeVisitanteId: 'c', gM: 2, gV: 1 },
      { timeMandanteId: 'b', timeVisitanteId: 'c', gM: 3, gV: 2 },
    ],
    cartoesPorTime: { a: { vermelhos: 0, amarelos: 0 }, b: { vermelhos: 0, amarelos: 0 }, c: { vermelhos: 0, amarelos: 0 } },
  });
  assert.equal(rGP.sorted[0].time.id, 'b');

  // 3) Empate em PTS, V, SG, GP, GC, % entre 2 times -> confronto direto decide
  const rCD2 = rankearSimulado({
    times: [tA, tB, tC],
    partidasComPlacar: [
      { timeMandanteId: 'b', timeVisitanteId: 'a', gM: 1, gV: 0 },
      { timeMandanteId: 'a', timeVisitanteId: 'c', gM: 1, gV: 0 },
      { timeMandanteId: 'c', timeVisitanteId: 'b', gM: 1, gV: 0 },
    ],
    cartoesPorTime: { a: { vermelhos: 0, amarelos: 0 }, b: { vermelhos: 0, amarelos: 0 }, c: { vermelhos: 0, amarelos: 0 } },
  });
  // tA, tB e tC ficam todos 3 pts, 1V, 1D, 1GP, 1GC -> 3-way tie não usa confronto direto.
  // Vamos testar com um 4º time para criar empate EXATAMENTE entre 2 times (tA e tB):
  const tD = makeTeam('d', 'Delta', 4);
  const rCDExact2 = rankearSimulado({
    times: [tA, tB, tC, tD],
    partidasComPlacar: [
      { timeMandanteId: 'b', timeVisitanteId: 'a', gM: 1, gV: 0 }, // b vence a
      { timeMandanteId: 'a', timeVisitanteId: 'c', gM: 1, gV: 0 }, // a vence c
      { timeMandanteId: 'b', timeVisitanteId: 'd', gM: 0, gV: 1 }, // d vence b
      { timeMandanteId: 'd', timeVisitanteId: 'c', gM: 2, gV: 0 }, // d vence c (d=6, b=3, a=3, c=0)
    ],
    cartoesPorTime: {
      a: { vermelhos: 0, amarelos: 0 },
      b: { vermelhos: 0, amarelos: 0 },
      c: { vermelhos: 0, amarelos: 0 },
      d: { vermelhos: 0, amarelos: 0 },
    },
  });
  assert.ok(rCD2.sorted.length === 3);
  assert.equal(rCDExact2.sorted[0].time.id, 'd');
  assert.equal(rCDExact2.sorted[1].time.id, 'b');
  assert.equal(rCDExact2.sorted[2].time.id, 'a');
  assert.equal(rCDExact2.sorted[3].time.id, 'c');
  assert.ok(rCDExact2.explicacoesDesempate.some((e) => e.toLowerCase().includes('confronto direto')));

  // 4) Empate triplo idêntico -> confronto direto NÃO se aplica -> decide por menos vermelhos -> menos amarelos -> slotNumero
  const r3 = rankearSimulado({
    times: [tA, tB, tC],
    partidasComPlacar: [
      { timeMandanteId: 'a', timeVisitanteId: 'b', gM: 1, gV: 0 },
      { timeMandanteId: 'b', timeVisitanteId: 'c', gM: 1, gV: 0 },
      { timeMandanteId: 'c', timeVisitanteId: 'a', gM: 1, gV: 0 },
    ],
    cartoesPorTime: {
      a: { vermelhos: 2, amarelos: 0 },
      b: { vermelhos: 0, amarelos: 3 },
      c: { vermelhos: 0, amarelos: 1 },
    },
  });
  assert.equal(r3.sorted[0].time.id, 'c'); // 0V, 1A
  assert.equal(r3.sorted[1].time.id, 'b'); // 0V, 3A
  assert.equal(r3.sorted[2].time.id, 'a'); // 2V

  // 5) Semente PRNG determinística
  const rng1 = mulberry32(42);
  const rng2 = mulberry32(42);
  assert.equal(rng1(), rng2());
});

test('Simulador evolução por sábado e backtest walk-forward usam apenas jogos anteriores', () => {
  const evolucao = calcularEvolucaoPorRodada({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    considerarMando: false,
    vagasClassificacao: 2,
    iteracoesPorEtapa: 500,
  });

  // 2 sábados realizados (05/12 com 7 jogos, 12/12 com 14 acumulados)
  assert.equal(evolucao.length, 2);
  assert.equal(evolucao[0].dataIso, '2026-12-05');
  assert.equal(evolucao[0].jogosAcumulados, 7);
  assert.equal(evolucao[1].dataIso, '2026-12-12');
  assert.equal(evolucao[1].jogosAcumulados, 14);
  assert.equal(evolucao[0].deltasPpPorTime['time-boca'], null);
  assert.equal(typeof evolucao[1].deltasPpPorTime['time-boca'], 'number');

  const backtest = calcularAvaliacaoModelo({
    times: INITIAL_TIMES,
    jogos: JOGOS_OFICIAIS_12_EDICAO,
    eventos: [],
    sumulas: [],
    considerarMando: false,
    vagasClassificacao: 2,
  });
  assert.equal(backtest.totalJogos, 14);
  assert.equal(backtest.baselineUniformePct, 33.3);
  assert.ok(backtest.pontuacaoMediaModeloPct !== null);
});

test('Capas do Ano: origem Eventos+Planilha, auditoria, zeramento preserva gols/jogos/outros anos, restauração e anti-ressurreição no merge', () => {
  const atletas: Associado[] = [
    {
      id: 'atl-1',
      nome: 'Carlos Eduardo',
      apelido: 'Cadu',
      telefone: '11999999999',
      email: 'cadu@test.com',
      posicao: 'Meio-campo',
      perfil: 'associado',
      ehAssociadoOficial: true,
      status: 'ativo',
      dataEntrada: '2025-01-01',
    },
    {
      id: 'atl-2',
      nome: 'Rafael Goleiro',
      apelido: 'Rafa GK',
      telefone: '11888888888',
      email: 'rafa@test.com',
      posicao: 'Goleiro',
      ehGoleiro: true,
      perfil: 'associado',
      ehAssociadoOficial: true,
      status: 'ativo',
      dataEntrada: '2025-01-01',
    },
  ];
  const cfg: CapasConfig = {
    baba: 2,
    quadrangularCampeao: 4,
    campeonatoCampeao: 6,
    campeonatoVice: 3,
  };
  const eventosPontuacao: EventoPontuacao[] = [
    {
      id: 'ev-2026-1',
      titulo: 'Baba 01/03',
      data: '2026-03-01',
      tipo: 'baba',
      times: [{ id: 't1', nome: 'Azul', jogadorIds: ['atl-1'] }],
      campeaoTimeId: 't1',
      gols: [{ jogadorId: 'atl-1', quantidade: 3 }],
    },
    {
      id: 'ev-2025-1',
      titulo: 'Baba 2025',
      data: '2025-11-10',
      tipo: 'baba',
      times: [{ id: 't1', nome: 'Verde', jogadorIds: ['atl-1'] }],
      campeaoTimeId: 't1',
      gols: [],
    },
  ];
  const planilha: PlanilhaAnualAtletaRegistro[] = [
    {
      id: 'pl-2026-1',
      ano: 2026,
      nomeExtraido: 'Cadu',
      associadoId: 'atl-1',
      ehGoleiro: false,
      capas: 2,
      gols: 10,
      jogos: 12,
      observacao: 'Baba 01/03 planilha',
      atualizadoEm: '2026-12-01T12:00:00.000Z',
    },
    {
      id: 'pl-2026-gk',
      ano: 2026,
      nomeExtraido: 'Rafa GK',
      associadoId: 'atl-2',
      ehGoleiro: true,
      capas: 4,
      gols: 0,
      jogos: 8,
      golsSofridos: 15,
      atualizadoEm: '2026-12-01T12:00:00.000Z',
    },
    {
      id: 'pl-2025-1',
      ano: 2025,
      nomeExtraido: 'Cadu',
      associadoId: 'atl-1',
      ehGoleiro: false,
      capas: 5,
      gols: 7,
      jogos: 9,
      atualizadoEm: '2025-12-01T12:00:00.000Z',
    },
  ];

  // Ranking soma Eventos (2) + Planilha (2) = 4 e marca fonte
  const ranking = calcularRankingCapasDoAno({
    associados: atletas,
    eventosPontuacao,
    capasConfig: cfg,
    ano: 2026,
    planilhaRegistros: planilha,
  });
  const cadu = ranking.find((r) => r.associado.id === 'atl-1')!;
  assert.equal(cadu.totalCapas, 4);
  assert.equal(cadu.babas, 2);
  assert.equal(cadu.planilhaCapas, 2);
  assert.equal(cadu.eventosDetalhe.filter((d) => d.fonte === 'evento').length, 1);
  assert.equal(cadu.eventosDetalhe.filter((d) => d.fonte === 'planilha').length, 1);

  // Auditoria detecta as 2 fontes e provável duplicata
  const audit = auditarCapasDoAno({
    associados: atletas,
    eventosPontuacao,
    capasConfig: cfg,
    planilhaRegistros: planilha,
    ano: 2026,
  });
  assert.equal(audit.totalEventosAno, 1);
  assert.equal(audit.totalLinhasPlanilhaComCapas, 2);
  assert.equal(audit.atletasComDuasFontes.length, 1);
  assert.equal(audit.possiveisDuplicatas.length, 1);

  const baseState: ClubStoreState = {
    ...INITIAL_STATE,
    associados: atletas,
    capasConfig: cfg,
    eventosPontuacao,
    capasPlanilhaRegistros: planilha,
  };

  // Zera 2026
  const { nextState: zeroed, backup } = zerarPontuacaoCapasDoAno(baseState, 2026, 'Diretor Teste');
  assert.equal(backup.qtdEventos, 1);
  assert.equal(backup.qtdPlanilhaComCapas, 2);

  const rankZero2026 = calcularRankingCapasDoAno({
    associados: zeroed.associados,
    eventosPontuacao: zeroed.eventosPontuacao || [],
    capasConfig: cfg,
    ano: 2026,
    planilhaRegistros: zeroed.capasPlanilhaRegistros || [],
  });
  assert.equal(rankZero2026.every((r) => r.totalCapas === 0), true);

  // Preserva gols, jogos, golsSofridos, artilharia e outro ano (2025)
  const plCadu2026 = zeroed.capasPlanilhaRegistros!.find((r) => r.id === 'pl-2026-1')!;
  assert.equal(plCadu2026.capas, 0);
  assert.equal(plCadu2026.gols, 10);
  assert.equal(plCadu2026.jogos, 12);
  const plGk2026 = zeroed.capasPlanilhaRegistros!.find((r) => r.id === 'pl-2026-gk')!;
  assert.equal(plGk2026.golsSofridos, 15);
  assert.equal(plGk2026.jogos, 8);
  const plCadu2025 = zeroed.capasPlanilhaRegistros!.find((r) => r.id === 'pl-2025-1')!;
  assert.equal(plCadu2025.capas, 5);
  assert.equal(zeroed.eventosPontuacao!.some((e) => e.id === 'ev-2025-1'), true);

  const art2026 = calcularArtilhariaDoAno({
    associados: zeroed.associados,
    eventosPontuacao: zeroed.eventosPontuacao || [],
    campeonatoAtual: zeroed.campeonatoAtual,
    jogos: [],
    eventos: [],
    sumulas: [],
    golsLegacy: [],
    ano: 2026,
    planilhaRegistros: zeroed.capasPlanilhaRegistros || [],
  });
  assert.equal(art2026.find((a) => a.associado.id === 'atl-1')!.golsPlanilha, 10);

  // Merge Firestore com payload antigo do servidor NÃO ressuscita dados zerados de 2026
  const merged = mergePublicPayloads(
    baseState as unknown as Record<string, unknown>,
    zeroed as unknown as Record<string, unknown>,
    '2026-12-10T10:00:00.000Z',
    '2026-12-19T10:00:00.000Z'
  );
  const mergedEvs = (merged.eventosPontuacao as EventoPontuacao[]) || [];
  const mergedPlan = (merged.capasPlanilhaRegistros as PlanilhaAnualAtletaRegistro[]) || [];
  assert.equal(mergedEvs.some((e) => e.id === 'ev-2026-1'), false);
  assert.equal(mergedEvs.some((e) => e.id === 'ev-2025-1'), true);
  assert.equal(mergedPlan.find((r) => r.id === 'pl-2026-1')!.capas, 0);
  assert.equal(mergedPlan.find((r) => r.id === 'pl-2025-1')!.capas, 5);

  // Restaurar devolve a pontuação anterior de 2026
  const { nextState: restored, backupRestaurado } = restaurarPontuacaoCapasDoAno(
    zeroed,
    backup.id,
    'Diretor Teste'
  );
  assert.ok(backupRestaurado);
  const rankRestored = calcularRankingCapasDoAno({
    associados: restored.associados,
    eventosPontuacao: restored.eventosPontuacao || [],
    capasConfig: cfg,
    ano: 2026,
    planilhaRegistros: restored.capasPlanilhaRegistros || [],
  });
  assert.equal(rankRestored.find((r) => r.associado.id === 'atl-1')!.totalCapas, 4);
});

test('API /api/health, /api/capas/extract-image sem chave e /api/inexistente retornam JSON com códigos curtos', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // GET /api/health
    const rHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(rHealth.status, 200);
    assert.match(rHealth.headers.get('content-type') || '', /application\/json/i);
    const jHealth = (await rHealth.json()) as {
      ok: boolean;
      status: string;
      imageExtractionConfigured: boolean;
      routes: { capasExtractImage: boolean };
    };
    assert.equal(jHealth.ok, true);
    assert.equal(jHealth.status, 'ok');
    assert.equal(jHealth.imageExtractionConfigured, false);
    assert.equal(jHealth.routes.capasExtractImage, true);

    // POST /api/capas/extract-image sem GEMINI_API_KEY -> JSON 401 CHAVE_IA_AUSENTE (não 404/HTML)
    const rExtract = await fetch(`${baseUrl}/api/capas/extract-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: 'data:image/jpeg;base64,AA==',
        mimeType: 'image/jpeg',
      }),
    });
    assert.equal(rExtract.status, 401);
    assert.match(rExtract.headers.get('content-type') || '', /application\/json/i);
    const jExtract = (await rExtract.json()) as { ok: boolean; code: string; message: string };
    assert.equal(jExtract.ok, false);
    assert.equal(jExtract.code, 'CHAVE_IA_AUSENTE');

    const classified = classifyCapasExtractError({
      httpStatus: rExtract.status,
      contentType: rExtract.headers.get('content-type') || '',
      serverMessage: jExtract.message,
      serverCode: jExtract.code,
    });
    assert.equal(classified.category, 'api_key');
    assert.equal(classified.code, 'CHAVE_IA_AUSENTE');

    // GET /api/inexistente -> JSON 404 ROTA_API_NAO_ENCONTRADA
    const r404 = await fetch(`${baseUrl}/api/inexistente`);
    assert.equal(r404.status, 404);
    assert.match(r404.headers.get('content-type') || '', /application\/json/i);
    const j404 = (await r404.json()) as { ok: boolean; code: string };
    assert.equal(j404.ok, false);
    assert.equal(j404.code, 'ROTA_API_NAO_ENCONTRADA');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});
