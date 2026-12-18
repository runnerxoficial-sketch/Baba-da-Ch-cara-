import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck2,
  Flame,
  Scale,
  Shield,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Associado,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CapasConfig,
  DisciplinaConfig,
  EventoPontuacao,
  GolRegistro,
  Jogo,
  JogoEvento,
  PlanilhaAnualAtletaRegistro,
  RecopaEdicao,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotoCapitaoRodada,
} from '../types/club';
import {
  atuaComoGoleiro,
  atuaComoLinha,
  calcularArtilhariaSeparada,
  calcularRankingCapasDoAno,
} from '../utils/capasArtilharia';
import { compartilharImagemArtilheiros } from '../utils/compartilharImagem';
import {
  buildTextoArtilheirosWhatsApp,
  compartilharTextoWhatsApp,
  copiarTextoSeguro,
} from '../utils/whatsappShare';
import {
  calcularDisciplina,
  calcularEstatisticasJogadores,
  calcularTitulosEParticipacoesJogador,
  RODADA_SELECAO_CAMPEONATO,
} from '../utils/tournamentEngine';
import { ShareMenuButton } from './ShareMenuButton';
import { TeamEscudo } from './TeamEscudo';

interface RankingsTabProps {
  associados: Associado[];
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  golsLegacy: GolRegistro[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  melhoresPorJogador: Record<string, number>;
  campeoesHistoricos: CampeaoHistorico[];
  recopas?: RecopaEdicao[];
  eventosPontuacao?: EventoPontuacao[];
  calendarioPresencas?: CalendarioPresencaRegistro[];
  capasConfig?: CapasConfig;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  disciplinaConfig: DisciplinaConfig;
  campeonato: Campeonato;
  onSelectAssociado: (associado: Associado) => void;
}

type EscopoRanking = 'atual' | 'historico';

function getInitials(nome: string): string {
  const parts = nome
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function RankingsTab({
  associados,
  times,
  jogos,
  eventos,
  sumulas,
  golsLegacy,
  votosCapitaes,
  revelacoesRodada,
  melhoresPorJogador,
  campeoesHistoricos,
  recopas = [],
  eventosPontuacao = [],
  calendarioPresencas = [],
  capasConfig = {
    baba: 1,
    quadrangularCampeao: 2,
    campeonatoCampeao: 4,
    campeonatoVice: 2,
  },
  planilhaRegistros = [],
  disciplinaConfig,
  campeonato,
  onSelectAssociado,
}: RankingsTabProps) {
  const [escopo, setEscopo] = useState<EscopoRanking>('atual');

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);

  const statsMap = useMemo(
    () =>
      calcularEstatisticasJogadores(
        associados,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        melhoresPorJogador
      ),
    [associados, jogos, eventos, sumulas, golsLegacy, melhoresPorJogador]
  );

  const disciplina = useMemo(
    () => calcularDisciplina(associados, jogos, eventos, disciplinaConfig),
    [associados, jogos, eventos, disciplinaConfig]
  );

  const presencasVouPorJogador = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of calendarioPresencas) {
      if (p.resposta === 'vou') {
        counts.set(p.associadoId, (counts.get(p.associadoId) || 0) + 1);
      }
    }
    return counts;
  }, [calendarioPresencas]);

  const votosCraqueRodadaRecebidos = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of votosCapitaes) {
      if (v.rodada >= 1 && v.rodada < RODADA_SELECAO_CAMPEONATO && v.melhorJogadorId) {
        counts.set(v.melhorJogadorId, (counts.get(v.melhorJogadorId) || 0) + 1);
      }
    }
    for (const r of revelacoesRodada) {
      if (r.rodada >= 1 && r.rodada < RODADA_SELECAO_CAMPEONATO && r.revelada && r.votosPorJogador) {
        for (const [pid, qtd] of Object.entries(r.votosPorJogador)) {
          if (!counts.has(pid) && qtd > 0) {
            counts.set(pid, qtd);
          }
        }
      }
    }
    return counts;
  }, [votosCapitaes, revelacoesRodada]);

  const artilhariaSeparada = useMemo(
    () =>
      calcularArtilhariaSeparada({
        associados,
        eventosPontuacao,
        campeonatoAtual: campeonato,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        ano: campeonato.ano,
        filtroCompeticao: 'todas',
        planilhaRegistros,
      }),
    [associados, eventosPontuacao, campeonato, jogos, eventos, sumulas, golsLegacy, planilhaRegistros]
  );

  const artilhariaAno = artilhariaSeparada.jogadoresLinha;

  const rankingCapasGoleiros = useMemo(
    () =>
      calcularRankingCapasDoAno({
        associados,
        eventosPontuacao,
        capasConfig,
        ano: campeonato.ano,
        apenasGoleiros: true,
        planilhaRegistros,
      }),
    [associados, eventosPontuacao, capasConfig, campeonato.ano, planilhaRegistros]
  );

  const historicoPorAtleta = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calcularTitulosEParticipacoesJogador>>();
    for (const a of associados) {
      map.set(
        a.id,
        calcularTitulosEParticipacoesJogador(
          a,
          campeoesHistoricos,
          {
            rotuloEdicao: campeonato.rotuloEdicao,
            tema: campeonato.tema,
            participou: Boolean(a.timeId),
          },
          recopas,
          associados
        )
      );
    }
    return map;
  }, [associados, campeoesHistoricos, recopas, campeonato.rotuloEdicao, campeonato.tema]);

  const rankingArtilharia = useMemo(() => {
    if (escopo === 'atual') {
      return Object.values(statsMap)
        .filter((s) => atuaComoLinha(s.associado) && (s.gols > 0 || s.assistencias > 0))
        .sort(
          (a, b) =>
            b.gols - a.gols ||
            b.assistencias - a.assistencias ||
            b.mediaGols - a.mediaGols ||
            a.associado.nome.localeCompare(b.associado.nome, 'pt-BR')
        )
        .slice(0, 10)
        .map((s) => ({
          associado: s.associado,
          valorPrincipal: s.gols,
          rotuloPrincipal: `${s.gols}G`,
          detalhe: `${s.assistencias}A · ${s.jogos}J · média ${s.mediaGols.toFixed(2)}`,
        }));
    }
    return artilhariaAno
      .filter((item) => item.totalGols > 0)
      .slice(0, 10)
      .map((item) => ({
        associado: item.associado,
        valorPrincipal: item.totalGols,
        rotuloPrincipal: `${item.totalGols}G`,
        detalhe: `Camp: ${item.golsCampeonato} · Baba/Quad: ${
          item.golsBabas + item.golsQuadrangulares
        }${(item.golsPlanilha || 0) > 0 ? ` · Plan: ${item.golsPlanilha}` : ''} · ${item.eventosDisputados} part.`,
      }));
  }, [escopo, statsMap, artilhariaAno]);

  const top5ArtilheirosShare = useMemo(() => {
    if (escopo === 'atual') {
      return Object.values(statsMap)
        .filter((s) => atuaComoLinha(s.associado) && s.gols > 0)
        .sort(
          (a, b) =>
            b.gols - a.gols ||
            b.assistencias - a.assistencias ||
            b.mediaGols - a.mediaGols ||
            a.associado.nome.localeCompare(b.associado.nome, 'pt-BR')
        )
        .slice(0, 5)
        .map((s) => ({
          associado: s.associado,
          time: s.associado.timeId ? teamMap.get(s.associado.timeId) : undefined,
          gols: s.gols,
          assistencias: s.assistencias,
          jogos: s.jogos,
        }));
    }
    return artilhariaAno
      .filter((item) => item.totalGols > 0)
      .slice(0, 5)
      .map((item) => ({
        associado: item.associado,
        time: item.associado.timeId ? teamMap.get(item.associado.timeId) : undefined,
        gols: item.totalGols,
        assistencias: statsMap[item.associado.id]?.assistencias ?? 0,
        jogos: item.eventosDisputados,
      }));
  }, [escopo, statsMap, artilhariaAno, teamMap]);

  const rankingGoleiros = useMemo(() => {
    const capasGkMap = new Map(rankingCapasGoleiros.map((c) => [c.associado.id, c]));
    const artGkMap = new Map(artilhariaSeparada.goleiros.map((g) => [g.associado.id, g]));
    return associados
      .filter((a) => atuaComoGoleiro(a) && (a.status === 'ativo' || Boolean(a.timeId)))
      .map((a) => {
        const st = statsMap[a.id];
        const capaGk = capasGkMap.get(a.id);
        const artGk = artGkMap.get(a.id);
        const hist = historicoPorAtleta.get(a.id);
        const jogosGk =
          escopo === 'atual'
            ? st?.jogos ?? 0
            : Math.max(st?.jogos ?? 0, capaGk?.jogosPlanilha ?? 0, artGk?.eventosDisputados ?? 0);
        const capasGk = capaGk?.totalCapas ?? 0;
        const golsSofridosGk = capaGk?.golsSofridos || artGk?.golsSofridos || 0;
        const golsMarcadosGk = escopo === 'atual' ? st?.gols ?? 0 : artGk?.totalGols ?? st?.gols ?? 0;
        const destaquesGk = (st?.craquesDoJogo ?? 0) + (st?.melhoresDaRodada ?? 0);
        return {
          associado: a,
          jogos: jogosGk,
          capas: capasGk,
          golsSofridos: golsSofridosGk,
          golsMarcados: golsMarcadosGk,
          destaques: destaquesGk,
          titulos: hist?.totalTitulos ?? 0,
          amarelos: st?.amarelos ?? 0,
          vermelhos: st?.vermelhos ?? 0,
        };
      })
      .sort((a, b) => {
        if (escopo === 'historico' && b.capas !== a.capas) return b.capas - a.capas;
        if (b.jogos !== a.jogos) return b.jogos - a.jogos;
        if (b.destaques !== a.destaques) return b.destaques - a.destaques;
        return (a.associado.apelido || a.associado.nome).localeCompare(
          b.associado.apelido || b.associado.nome,
          'pt-BR'
        );
      });
  }, [associados, rankingCapasGoleiros, artilhariaSeparada.goleiros, statsMap, historicoPorAtleta, escopo]);

  const rankingCraques = useMemo(() => {
    return associados
      .map((a) => {
        const st = statsMap[a.id];
        const hist = historicoPorAtleta.get(a.id);
        const titulos = hist?.totalTitulos ?? 0;
        const recopasAtleta = hist?.totalRecopas ?? 0;
        const destaquesAtual = (st?.craquesDoJogo ?? 0) + (st?.melhoresDaRodada ?? 0);
        const votos = votosCraqueRodadaRecebidos.get(a.id) ?? 0;
        const score =
          escopo === 'atual'
            ? destaquesAtual * 10 + votos
            : titulos * 15 + destaquesAtual * 10 + votos;
        return {
          associado: a,
          destaquesAtual,
          craquesJogo: st?.craquesDoJogo ?? 0,
          melhoresRodada: st?.melhoresDaRodada ?? 0,
          votos,
          titulos,
          recopas: recopasAtleta,
          score,
        };
      })
      .filter((item) => item.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.destaquesAtual - a.destaquesAtual ||
          a.associado.nome.localeCompare(b.associado.nome, 'pt-BR')
      )
      .slice(0, 10);
  }, [associados, statsMap, historicoPorAtleta, votosCraqueRodadaRecebidos, escopo]);

  const rankingAssiduos = useMemo(() => {
    const anoMap = new Map(artilhariaAno.map((x) => [x.associado.id, x]));
    return associados
      .filter((a) => a.status === 'ativo')
      .map((a) => {
        const st = statsMap[a.id];
        const jogosCamp = st?.jogos ?? 0;
        const presencasCal = presencasVouPorJogador.get(a.id) ?? 0;
        const eventosAno = anoMap.get(a.id)?.eventosDisputados ?? 0;
        const edicoesHist = historicoPorAtleta.get(a.id)?.edicoesDisputadas.length ?? 0;
        const score =
          escopo === 'atual'
            ? jogosCamp * 2 + presencasCal
            : Math.max(eventosAno, jogosCamp) + presencasCal + edicoesHist * 2;
        return {
          associado: a,
          jogosCamp,
          presencasCal,
          eventosAno,
          edicoesHist,
          score,
        };
      })
      .filter((item) => item.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.jogosCamp - a.jogosCamp ||
          a.associado.nome.localeCompare(b.associado.nome, 'pt-BR')
      )
      .slice(0, 10);
  }, [associados, statsMap, presencasVouPorJogador, artilhariaAno, historicoPorAtleta, escopo]);

  const rankingDisciplina = useMemo(() => {
    const discMap = new Map(disciplina.todosComCartao.map((d) => [d.associado.id, d]));
    return associados
      .filter((a) => {
        const st = statsMap[a.id];
        return Boolean(a.timeId) || (st?.jogos ?? 0) > 0 || discMap.has(a.id);
      })
      .map((a) => {
        const st = statsMap[a.id];
        const d = discMap.get(a.id);
        const amarelos = escopo === 'atual' ? d?.amarelosAtivos ?? st?.amarelos ?? 0 : st?.amarelos ?? 0;
        const vermelhos = escopo === 'atual' ? d?.vermelhos ?? st?.vermelhos ?? 0 : st?.vermelhos ?? 0;
        const jogosAtuados = st?.jogos ?? 0;
        const pontosIndisciplina = vermelhos * 3 + amarelos;
        return {
          associado: a,
          amarelos,
          vermelhos,
          jogosAtuados,
          pontosIndisciplina,
          suspenso: Boolean(d?.suspenso),
          pendurado: Boolean(d?.pendurado),
        };
      })
      .sort(
        (a, b) =>
          a.pontosIndisciplina - b.pontosIndisciplina ||
          b.jogosAtuados - a.jogosAtuados ||
          a.associado.nome.localeCompare(b.associado.nome, 'pt-BR')
      )
      .slice(0, 10);
  }, [associados, disciplina.todosComCartao, statsMap, escopo]);

  const atletasOrdenados = useMemo(
    () =>
      [...associados]
        .filter((a) => a.status === 'ativo' || Boolean(a.timeId))
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')),
    [associados]
  );

  const [atletaAId, setAtletaAId] = useState<string>(() => rankingArtilharia[0]?.associado.id || atletasOrdenados[0]?.id || '');
  const [atletaBId, setAtletaBId] = useState<string>(() => rankingArtilharia[1]?.associado.id || atletasOrdenados[1]?.id || '');

  const resolvedAId = atletasOrdenados.some((a) => a.id === atletaAId)
    ? atletaAId
    : atletasOrdenados[0]?.id || '';
  const resolvedBId = atletasOrdenados.some((a) => a.id === atletaBId)
    ? atletaBId
    : atletasOrdenados[1]?.id || atletasOrdenados[0]?.id || '';

  const atletaA = useMemo(
    () => associados.find((a) => a.id === resolvedAId) || null,
    [associados, resolvedAId]
  );
  const atletaB = useMemo(
    () => associados.find((a) => a.id === resolvedBId) || null,
    [associados, resolvedBId]
  );

  const buildCompareMetrics = (atleta: Associado | null) => {
    if (!atleta) {
      return { jogos: 0, gols: 0, assistencias: 0, destaques: 0, titulos: 0, recopas: 0, cartoes: 0 };
    }
    const st = statsMap[atleta.id];
    const hist = historicoPorAtleta.get(atleta.id);
    const anoItem =
      artilhariaAno.find((x) => x.associado.id === atleta.id) ||
      artilhariaSeparada.goleiros.find((x) => x.associado.id === atleta.id);
    return {
      jogos: escopo === 'atual' ? st?.jogos ?? 0 : anoItem?.eventosDisputados ?? st?.jogos ?? 0,
      gols: escopo === 'atual' ? st?.gols ?? 0 : anoItem?.totalGols ?? st?.gols ?? 0,
      assistencias: st?.assistencias ?? 0,
      destaques: (st?.craquesDoJogo ?? 0) + (st?.melhoresDaRodada ?? 0),
      titulos: hist?.totalTitulos ?? 0,
      recopas: hist?.totalRecopas ?? 0,
      cartoes: (st?.amarelos ?? 0) + (st?.vermelhos ?? 0) * 2,
    };
  };

  const metricsA = buildCompareMetrics(atletaA);
  const metricsB = buildCompareMetrics(atletaB);

  const metricRows: Array<{
    label: string;
    valA: number;
    valB: number;
    inverseBetter?: boolean;
  }> = [
    { label: escopo === 'atual' ? 'Jogos (Súmula)' : 'Participações', valA: metricsA.jogos, valB: metricsB.jogos },
    { label: 'Gols', valA: metricsA.gols, valB: metricsB.gols },
    { label: 'Assistências', valA: metricsA.assistencias, valB: metricsB.assistencias },
    { label: 'Craque + Melhor da Rodada', valA: metricsA.destaques, valB: metricsB.destaques },
    { label: 'Títulos Históricos', valA: metricsA.titulos, valB: metricsB.titulos },
    { label: 'Recopas', valA: metricsA.recopas, valB: metricsB.recopas },
    { label: 'Índice Disciplinar (menor é melhor)', valA: metricsA.cartoes, valB: metricsB.cartoes, inverseBetter: true },
  ];

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Alternância Atual / Histórico */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Rankings Oficiais &amp; Comparador de Atletas</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Consulta pública aberta. Toque em qualquer jogador para abrir a Ficha Completa do Atleta.
          </p>
        </div>

        <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setEscopo('atual')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              escopo === 'atual'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Campeonato Atual
          </button>
          <button
            type="button"
            onClick={() => setEscopo('historico')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              escopo === 'historico'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Histórico / Temporada
          </button>
        </div>
      </div>

      {/* 4 Cards de Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Artilharia */}
        <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Artilharia ({escopo === 'atual' ? campeonato.rotuloEdicao : `${campeonato.ano} Geral`})</span>
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Top {rankingArtilharia.length}
              </span>
              <ShareMenuButton
                compact
                label="Compartilhar Top 5"
                disabledReason={
                  top5ArtilheirosShare.length === 0 ? 'Sem gols registrados ainda' : undefined
                }
                onShareImage={() => {
                  const subtitulo =
                    escopo === 'atual'
                      ? `${campeonato.rotuloEdicao} · ${campeonato.tema}`
                      : `Temporada ${campeonato.ano} (Geral)`;
                  const texto = buildTextoArtilheirosWhatsApp({
                    campeonato,
                    subtitulo,
                    items: top5ArtilheirosShare,
                  });
                  return compartilharImagemArtilheiros({
                    campeonato,
                    subtitulo,
                    items: top5ArtilheirosShare,
                    shareText: texto,
                  });
                }}
                onShareText={() => {
                  const subtitulo =
                    escopo === 'atual'
                      ? `${campeonato.rotuloEdicao} · ${campeonato.tema}`
                      : `Temporada ${campeonato.ano} (Geral)`;
                  const texto = buildTextoArtilheirosWhatsApp({
                    campeonato,
                    subtitulo,
                    items: top5ArtilheirosShare,
                  });
                  return compartilharTextoWhatsApp('Top 5 Artilharia — Baba da Chácara', texto);
                }}
                onCopyText={() => {
                  const subtitulo =
                    escopo === 'atual'
                      ? `${campeonato.rotuloEdicao} · ${campeonato.tema}`
                      : `Temporada ${campeonato.ano} (Geral)`;
                  const texto = buildTextoArtilheirosWhatsApp({
                    campeonato,
                    subtitulo,
                    items: top5ArtilheirosShare,
                  });
                  return copiarTextoSeguro(texto);
                }}
              />
            </div>
          </div>

          {rankingArtilharia.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhum gol registrado neste recorte ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {rankingArtilharia.map((item, idx) => {
                const tm = item.associado.timeId ? teamMap.get(item.associado.timeId) : undefined;
                return (
                  <button
                    key={item.associado.id}
                    type="button"
                    onClick={() => onSelectAssociado(item.associado)}
                    className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-[#A3E635] text-[#071716]'
                            : 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate inline-flex items-center gap-1 max-w-full">
                          {tm && <TeamEscudo team={tm} size="2xs" />}
                          <span className="truncate">
                            {item.associado.apelido || item.associado.nome}
                            {tm ? ` · ${tm.sigla || tm.nomeTime}` : ''}
                          </span>
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {item.detalhe}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                      {item.rotuloPrincipal}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Craques da Rodada & Títulos */}
        <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              <span>Craques da Rodada {escopo === 'historico' ? '& Títulos' : ''}</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Destaques
            </span>
          </div>

          {rankingCraques.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhuma premiação ou voto registrado ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {escopo === 'historico' && (
                <div className="grid grid-cols-[1fr_54px_62px_48px] gap-2 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Atleta</span>
                  <span className="text-center">Títulos</span>
                  <span className="text-center">Recopas</span>
                  <span className="text-right">Destaq.</span>
                </div>
              )}
              {rankingCraques.map((item, idx) => (
                <button
                  key={item.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado(item.associado)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 hover:border-amber-400 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.associado.apelido || item.associado.nome}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        Melhor Rodada: {item.melhoresRodada} · Craque Jogo: {item.craquesJogo}
                        {escopo === 'historico'
                          ? ` · ${item.titulos} título(s) · ${item.recopas} Recopa(s)`
                          : ''}
                      </p>
                    </div>
                  </div>
                  {escopo === 'historico' ? (
                    <div className="grid grid-cols-[54px_62px_48px] gap-2 items-center font-mono text-xs font-extrabold shrink-0 tabular-nums">
                      <span className="text-center text-[#65A30D] dark:text-[#A3E635]">
                        {item.titulos}🏆
                      </span>
                      <span className="text-center text-amber-500">
                        {item.recopas}
                      </span>
                      <span className="text-right text-slate-600 dark:text-slate-300">
                        {item.destaquesAtual}★
                      </span>
                    </div>
                  ) : (
                    <span className="font-mono text-xs font-extrabold text-amber-500 shrink-0">
                      {`${item.destaquesAtual}★ (${item.votos}v)`}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 3. Mais Assíduos */}
        <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-sky-500" />
              <span>Mais Assíduos (Jogos &amp; Presenças)</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Participação
            </span>
          </div>

          {rankingAssiduos.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhuma participação registrada ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {rankingAssiduos.map((item, idx) => (
                <button
                  key={item.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado(item.associado)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 hover:border-sky-400 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-sky-500 text-white'
                          : 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.associado.apelido || item.associado.nome}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {item.jogosCamp} jogo(s) súmula · {item.presencasCal} presença(s) calendário
                        {escopo === 'historico' ? ` · ${item.edicoesHist} ed.` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-extrabold text-sky-500 shrink-0">
                    {escopo === 'atual' ? `${item.jogosCamp}J` : `${item.eventosAno + item.presencasCal} part.`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 4. Disciplina (Menos cartões) */}
        <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-500" />
              <span>Fair Play / Disciplina (Menos Cartões)</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Súmulas
            </span>
          </div>

          {rankingDisciplina.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhum atleta listado ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {rankingDisciplina.map((item, idx) => (
                <button
                  key={item.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado(item.associado)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 hover:border-emerald-400 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full text-[11px] font-extrabold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.associado.apelido || item.associado.nome}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {item.jogosAtuados} jogo(s) ·{' '}
                        {item.suspenso
                          ? 'Suspenso'
                          : item.pendurado
                          ? 'Pendurado'
                          : 'Ficha limpa'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0">
                    🟨 {item.amarelos} · 🟥 {item.vermelhos}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quadro Separado — Goleiros (Dados Independentes) */}
      <section className="bg-white dark:bg-[#0C2422] border border-amber-400/35 dark:border-amber-500/35 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-amber-500" />
              <span>Quadro Separado — Goleiros ({rankingGoleiros.length})</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Estatísticas e capas dos goleiros isoladas da artilharia de linha ({escopo === 'atual' ? campeonato.rotuloEdicao : `Temporada ${campeonato.ano}`}).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Pontuação Independente
          </span>
        </div>

        {rankingGoleiros.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Nenhum goleiro ativo cadastrado neste recorte.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {rankingGoleiros.map((gk, idx) => {
              const tm = gk.associado.timeId ? teamMap.get(gk.associado.timeId) : undefined;
              return (
                <button
                  key={gk.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado(gk.associado)}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 hover:border-amber-400 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full text-[11px] font-extrabold bg-amber-400/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate inline-flex items-center gap-1 max-w-full">
                        {tm && <TeamEscudo team={tm} size="2xs" />}
                        <span className="truncate">
                          {gk.associado.apelido || gk.associado.nome}
                          {tm ? ` · ${tm.sigla || tm.nomeTime}` : ''}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {gk.jogos}J · {gk.golsSofridos} GS · {gk.golsMarcados}G · {gk.destaques}★ · 🟨{gk.amarelos} 🟥{gk.vermelhos}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs font-extrabold text-amber-600 dark:text-amber-300 block">
                      {escopo === 'historico' ? `${gk.capas} capa(s)` : `${gk.jogos}J`}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {gk.titulos}🏆
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Comparador de Atletas */}
      <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Comparador de Atletas (1 × 1)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Escolha dois jogadores para comparar desempenho com barras proporcionais.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
            <Flame className="w-3.5 h-3.5" />
            <span>{escopo === 'atual' ? 'Edição Atual' : 'Histórico / Ano'}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
              Atleta A
            </label>
            <select
              value={resolvedAId}
              onChange={(e) => setAtletaAId(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
            >
              {atletasOrdenados.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.apelido || a.nome} ({a.posicao})
                </option>
              ))}
            </select>
            {atletaA && (
              <button
                type="button"
                onClick={() => onSelectAssociado(atletaA)}
                className="w-full flex items-center gap-2.5 pt-1 text-left cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl bg-[#112E2B] border border-[#A3E635]/50 overflow-hidden flex items-center justify-center shrink-0">
                  {atletaA.fotoDataUrl ? (
                    <img src={atletaA.fotoDataUrl} alt={atletaA.nome} className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-display text-xs font-extrabold text-[#A3E635]">
                      {getInitials(atletaA.apelido || atletaA.nome)}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:underline truncate">
                    {atletaA.nome}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                    {atletaA.timeId ? (
                      <TeamEscudo
                        team={teamMap.get(atletaA.timeId)}
                        teamId={atletaA.timeId}
                        size="2xs"
                      />
                    ) : (
                      <Shield className="w-3 h-3 text-[#A3E635]" />
                    )}
                    <span className="truncate">
                      {atletaA.timeId ? teamMap.get(atletaA.timeId)?.nomeTime : 'Baba Semanal'} ·{' '}
                      {atletaA.posicao}
                    </span>
                  </p>
                </div>
              </button>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-sky-500">
              Atleta B
            </label>
            <select
              value={resolvedBId}
              onChange={(e) => setAtletaBId(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
            >
              {atletasOrdenados.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.apelido || a.nome} ({a.posicao})
                </option>
              ))}
            </select>
            {atletaB && (
              <button
                type="button"
                onClick={() => onSelectAssociado(atletaB)}
                className="w-full flex items-center gap-2.5 pt-1 text-left cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl bg-[#112E2B] border border-sky-400/50 overflow-hidden flex items-center justify-center shrink-0">
                  {atletaB.fotoDataUrl ? (
                    <img src={atletaB.fotoDataUrl} alt={atletaB.nome} className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-display text-xs font-extrabold text-sky-400">
                      {getInitials(atletaB.apelido || atletaB.nome)}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:underline truncate">
                    {atletaB.nome}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                    {atletaB.timeId ? (
                      <TeamEscudo
                        team={teamMap.get(atletaB.timeId)}
                        teamId={atletaB.timeId}
                        size="2xs"
                      />
                    ) : (
                      <Sparkles className="w-3 h-3 text-sky-400" />
                    )}
                    <span className="truncate">
                      {atletaB.timeId ? teamMap.get(atletaB.timeId)?.nomeTime : 'Baba Semanal'} ·{' '}
                      {atletaB.posicao}
                    </span>
                  </p>
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Barras visuais de comparação */}
        <div className="space-y-3 pt-1">
          {metricRows.map((row) => {
            const total = row.valA + row.valB;
            const pctA = total > 0 ? Math.round((row.valA / total) * 100) : 50;
            const pctB = total > 0 ? 100 - pctA : 50;
            const aWins = row.inverseBetter ? row.valA < row.valB : row.valA > row.valB;
            const bWins = row.inverseBetter ? row.valB < row.valA : row.valB > row.valA;

            return (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-mono font-extrabold tabular-nums ${
                      aWins
                        ? 'text-[#65A30D] dark:text-[#A3E635]'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {row.valA}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center px-2">
                    {row.label}
                  </span>
                  <span
                    className={`font-mono font-extrabold tabular-nums ${
                      bWins ? 'text-sky-500' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {row.valB}
                  </span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden bg-slate-100 dark:bg-[#071716] flex">
                  <div
                    className="h-full bg-[#A3E635] transition-all duration-300"
                    style={{ width: `${pctA}%` }}
                  />
                  <div
                    className="h-full bg-sky-500 transition-all duration-300"
                    style={{ width: `${pctB}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
