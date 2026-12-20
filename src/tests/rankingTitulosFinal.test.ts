import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Campeonato,
  Jogo,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { calcularTitulos } from '../utils/rankingTitulos';
import { isPlaceholderTeamName } from '../utils/teamEscudos';

// Protege o fechamento da 12ª edição: o campeão só entra no ranking de
// títulos quando a Grande Final (jogo 21) está encerrada com vencedor
// definido (placar ou pênaltis) e times reais — nunca com o marcador
// "1º LUGAR x 2º LUGAR" que o Copa Fácil mostra antes do lançamento.

function time(id: string, nomeTime: string): TimeCampeonato {
  return { id, nomeTime } as unknown as TimeCampeonato;
}

function campeonato(status: Campeonato['status']): Campeonato {
  return {
    id: 'camp-12',
    numeroEdicao: 12,
    rotuloEdicao: '12ª Edição',
    tema: 'Champions League',
    ano: 2026,
    status,
  } as unknown as Campeonato;
}

function finalJogo(patch: Partial<Jogo>): Jogo {
  return {
    id: 'jogo-21',
    numeroJogo: 21,
    fase: 'final',
    status: 'finalizado',
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    ...patch,
  } as unknown as Jogo;
}

function sumulaComPenaltis(
  convertidosMandante: number,
  convertidosVisitante: number
): SumulaJogo {
  const penaltis = [
    ...Array.from({ length: convertidosMandante }, (_, i) => ({
      id: `pen-m-${i}`,
      timeId: 'time-cruzeiro',
      ordem: i + 1,
      convertido: true,
    })),
    ...Array.from({ length: convertidosVisitante }, (_, i) => ({
      id: `pen-v-${i}`,
      timeId: 'time-boca',
      ordem: i + 1,
      convertido: true,
    })),
  ];
  return {
    jogoId: 'jogo-21',
    periodoAtual: 'encerrado',
    penaltis,
  } as unknown as SumulaJogo;
}

const TIMES = [time('time-cruzeiro', 'Cruzeiro'), time('time-boca', 'Boca Juniors')];

function titulosDaFinal(params: {
  jogo: Jogo;
  sumulas?: SumulaJogo[];
  statusCamp?: Campeonato['status'];
  times?: TimeCampeonato[];
}) {
  return calcularTitulos({
    campeoesHistoricos: [],
    recopas: [],
    associados: [],
    times: params.times ?? TIMES,
    campeonatoAtual: campeonato(params.statusCamp ?? 'finalizado'),
    jogos: [params.jogo],
    eventos: [],
    sumulas: params.sumulas ?? [],
  });
}

test('final encerrada com placar define o campeão no ranking de títulos', () => {
  const resultado = titulosDaFinal({
    jogo: finalJogo({ placarMandante: 2, placarVisitante: 1 }),
  });
  assert.equal(resultado.porTime.length, 1);
  assert.equal(resultado.porTime[0].nomeDisplay, 'Cruzeiro');
  assert.equal(resultado.porTime[0].campeonatos, 1);
});

test('final empatada é decidida pelos pênaltis da súmula', () => {
  const resultado = titulosDaFinal({
    jogo: finalJogo({ placarMandante: 1, placarVisitante: 1 }),
    sumulas: [sumulaComPenaltis(2, 3)],
  });
  assert.equal(resultado.porTime.length, 1);
  assert.equal(resultado.porTime[0].nomeDisplay, 'Boca Juniors');
  assert.equal(resultado.porTime[0].campeonatos, 1);
});

test('final empatada sem pênaltis não inventa campeão', () => {
  const resultado = titulosDaFinal({
    jogo: finalJogo({ placarMandante: 0, placarVisitante: 0 }),
  });
  assert.equal(resultado.porTime.length, 0);
});

test('final ainda não lançada (agendada) não gera título', () => {
  const resultado = titulosDaFinal({
    jogo: finalJogo({ status: 'agendado' }),
    statusCamp: 'em_andamento',
  });
  assert.equal(resultado.porTime.length, 0);
});

test('marcador "1º LUGAR x 2º LUGAR" nunca vira campeão', () => {
  assert.equal(isPlaceholderTeamName('1º LUGAR'), true);
  assert.equal(isPlaceholderTeamName('2º Lugar'), true);
  assert.equal(isPlaceholderTeamName('Cruzeiro'), false);

  const resultado = titulosDaFinal({
    jogo: finalJogo({ placarMandante: 1, placarVisitante: 0 }),
    times: [time('time-cruzeiro', '1º LUGAR'), time('time-boca', '2º LUGAR')],
  });
  assert.equal(resultado.porTime.length, 0);
});
