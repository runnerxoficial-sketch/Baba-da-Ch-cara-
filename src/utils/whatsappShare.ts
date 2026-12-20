import {
  Associado,
  Campeonato,
  ClassificacaoLinha,
  Jogo,
  JogoEvento,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { calcularAproveitamentoPct, formatarAproveitamento } from './simuladorEngine';
import { obterPlacarEfetivoJogo, ordenarJogos, VAGAS_CLASSIFICACAO } from './tournamentEngine';

async function shareOrDownloadCanvasPng(params: {
  canvas: HTMLCanvasElement;
  filename: string;
  title: string;
  text: string;
}): Promise<{ shared: boolean; downloaded: boolean }> {
  const { canvas, filename, title, text } = params;
  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return { shared: false, downloaded: false };

  const file = new File([blob], filename, { type: 'image/png' });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ title, text, files: [file] });
      return { shared: true, downloaded: false };
    } catch {
      // Fallback para download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { shared: false, downloaded: true };
}

function formatNowBr(): string {
  return new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildTextoClassificacaoWhatsApp(params: {
  campeonato: Campeonato;
  classificacao: ClassificacaoLinha[];
}): string {
  const { campeonato, classificacao } = params;
  const linhas = classificacao.slice(0, 5).map((r, idx) => {
    const aprov = formatarAproveitamento(calcularAproveitamentoPct(r.pontos, r.jogos));
    const sg = r.saldoGols >= 0 ? `+${r.saldoGols}` : String(r.saldoGols);
    const badge = idx < VAGAS_CLASSIFICACAO ? '🟢' : '⚪';
    return `${badge} *${idx + 1}º ${r.time.nomeTime}* — *${r.pontos} pts* (${r.jogos}J | ${r.vitorias}V ${r.empates}E ${r.derrotas}D | SG ${sg} | ${aprov})`;
  });
  return [
    `🏆 *CLASSIFICAÇÃO OFICIAL — BABA DA CHÁCARA*`,
    `📌 ${campeonato.rotuloEdicao} · ${campeonato.tema}`,
    `🕒 Atualizado em ${formatNowBr()}`,
    '',
    ...linhas,
    '',
    `🔥 Top ${VAGAS_CLASSIFICACAO} avançam à Grande Final!`,
  ].join('\n');
}

export async function compartilharClassificacaoWhatsApp(params: {
  campeonato: Campeonato;
  classificacao: ClassificacaoLinha[];
}): Promise<{ shared: boolean; downloaded: boolean; text: string }> {
  const { campeonato, classificacao } = params;
  const text = buildTextoClassificacaoWhatsApp({ campeonato, classificacao });

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1060;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { shared: false, downloaded: false, text };

  const grad = ctx.createLinearGradient(0, 0, 0, 1060);
  grad.addColorStop(0, '#071716');
  grad.addColorStop(1, '#0C2422');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1060);

  // Cabeçalho
  ctx.fillStyle = '#A3E635';
  ctx.fillRect(64, 64, 10, 96);

  ctx.fillStyle = '#A3E635';
  ctx.font = '800 28px "Outfit", sans-serif';
  ctx.fillText('BABA DA CHÁCARA · CLASSIFICAÇÃO OFICIAL', 92, 100);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${campeonato.rotuloEdicao} — ${campeonato.tema}`, 92, 144);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(`Atualizado em ${formatNowBr()} · Top ${VAGAS_CLASSIFICACAO} vão à Grande Final`, 92, 186);

  // Cabeçalho da Tabela
  const tableTop = 240;
  ctx.fillStyle = '#112E2B';
  ctx.beginPath();
  ctx.roundRect(64, tableTop, 952, 66, 16);
  ctx.fill();

  ctx.fillStyle = '#A3E635';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('#', 102, tableTop + 41);
  ctx.textAlign = 'left';
  ctx.fillText('TIME', 148, tableTop + 41);
  ctx.textAlign = 'center';
  ctx.fillText('P', 515, tableTop + 41);
  ctx.fillText('J', 585, tableTop + 41);
  ctx.fillText('V', 645, tableTop + 41);
  ctx.fillText('E', 705, tableTop + 41);
  ctx.fillText('D', 765, tableTop + 41);
  ctx.fillText('SG', 840, tableTop + 41);
  ctx.fillText('APROV', 945, tableTop + 41);

  const rows = classificacao.slice(0, 5);
  rows.forEach((row, idx) => {
    const y = tableTop + 86 + idx * 124;
    const isTop2 = idx < VAGAS_CLASSIFICACAO;
    ctx.fillStyle = isTop2 ? 'rgba(163, 230, 53, 0.12)' : '#0B201E';
    ctx.strokeStyle = isTop2 ? 'rgba(163, 230, 53, 0.45)' : 'rgba(16, 185, 129, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(64, y, 952, 106, 18);
    ctx.fill();
    ctx.stroke();

    // Posição
    ctx.fillStyle = isTop2 ? '#A3E635' : '#1E3A37';
    ctx.beginPath();
    ctx.arc(102, y + 53, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isTop2 ? '#071716' : '#E2E8F0';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1), 102, y + 61);

    // Cor do time + Nome
    ctx.fillStyle = row.time.corPrimaria;
    ctx.beginPath();
    ctx.arc(154, y + 53, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 28px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.time.nomeTime.slice(0, 19), 182, y + 63);

    // Números
    ctx.textAlign = 'center';
    ctx.fillStyle = '#A3E635';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.fillText(String(row.pontos), 515, y + 64);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.fillText(String(row.jogos), 585, y + 62);
    ctx.fillText(String(row.vitorias), 645, y + 62);
    ctx.fillText(String(row.empates), 705, y + 62);
    ctx.fillText(String(row.derrotas), 765, y + 62);
    ctx.fillText(row.saldoGols >= 0 ? `+${row.saldoGols}` : String(row.saldoGols), 840, y + 62);

    const aprov = formatarAproveitamento(calcularAproveitamentoPct(row.pontos, row.jogos));
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(aprov, 945, y + 62);
  });

  // Rodapé
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Baba da Chácara · ${campeonato.localPadrao} · Gerado em ${formatNowBr()}`,
    64,
    995
  );

  const res = await shareOrDownloadCanvasPng({
    canvas,
    filename: `classificacao_baba_chacara_${campeonato.numeroEdicao ?? 'atual'}.png`,
    title: `Classificação Oficial — ${campeonato.rotuloEdicao}`,
    text,
  });

  return { ...res, text };
}

export function buildTextoRodadaWhatsApp(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  jogos: Jogo[];
  times: TimeCampeonato[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
}): string {
  const { campeonato, tituloRodada, jogos, times, eventos, sumulas } = params;
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const sortedJogos = ordenarJogos(jogos);
  const linhas = sortedJogos.map((j) => {
    const m = j.rotuloConfronto
      ? j.rotuloConfronto
      : teamMap.get(j.timeMandanteId)?.nomeTime || `Time não encontrado (${j.timeMandanteId})`;
    const v = j.rotuloConfronto
      ? ''
      : teamMap.get(j.timeVisitanteId)?.nomeTime || `Time não encontrado (${j.timeVisitanteId})`;
    const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
    const sum = sumulaMap.get(j.id);
    if (j.rotuloConfronto) {
      return `🏆 ${j.rotuloConfronto}`;
    }
    const statusTag =
      j.status === 'finalizado'
        ? '✅'
        : j.status === 'em_andamento'
        ? sum?.parada
          ? '⏱️ Em andamento'
          : '🔴 AO VIVO'
        : j.status === 'adiado'
        ? '⏸️ Adiado'
        : j.status === 'cancelado'
        ? '❌ Cancelado'
        : `🕒 ${j.horario || ''}`;
    const scoreStr = placar ? `*${placar.mandante} × ${placar.visitante}*` : '×';
    return `⚽ *${m}* ${scoreStr} *${v}* (${statusTag})`;
  });

  return [
    `📋 *RESULTADOS DA RODADA — BABA DA CHÁCARA*`,
    `📌 ${tituloRodada} · ${campeonato.rotuloEdicao}`,
    `🕒 ${formatNowBr()}`,
    '',
    ...linhas,
  ].join('\n');
}

export async function compartilharRodadaWhatsApp(params: {
  campeonato: Campeonato;
  rodadaNumero: number;
  tituloRodada: string;
  jogos: Jogo[];
  times: TimeCampeonato[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
}): Promise<{ shared: boolean; downloaded: boolean; text: string }> {
  const { campeonato, rodadaNumero, tituloRodada, jogos, times, eventos, sumulas } = params;
  const sortedJogos = ordenarJogos(jogos);
  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const text = buildTextoRodadaWhatsApp({
    campeonato,
    tituloRodada,
    jogos: sortedJogos,
    times,
    eventos,
    sumulas,
  });

  const teamMap = new Map(times.map((t) => [t.id, t]));
  const rowCount = Math.max(1, sortedJogos.length);
  const canvasHeight = 290 + rowCount * 114 + 80;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { shared: false, downloaded: false, text };

  const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
  grad.addColorStop(0, '#071716');
  grad.addColorStop(1, '#0C2422');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, canvasHeight);

  ctx.fillStyle = '#A3E635';
  ctx.fillRect(64, 60, 10, 96);

  ctx.fillStyle = '#A3E635';
  ctx.font = '800 28px "Outfit", sans-serif';
  ctx.fillText('BABA DA CHÁCARA · RESULTADOS DA RODADA', 92, 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(tituloRodada.slice(0, 62), 92, 138);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(`${campeonato.rotuloEdicao} · ${formatNowBr()}`, 92, 178);

  sortedJogos.forEach((j, idx) => {
    const y = 240 + idx * 114;
    const sum = sumulaMap.get(j.id);
    ctx.fillStyle = '#112E2B';
    ctx.strokeStyle =
      j.status === 'finalizado'
        ? 'rgba(163, 230, 53, 0.45)'
        : j.status === 'em_andamento'
        ? sum?.parada
          ? 'rgba(251, 191, 36, 0.6)'
          : 'rgba(239, 68, 68, 0.6)'
        : 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(64, y, 952, 94, 18);
    ctx.fill();
    ctx.stroke();

    const mandante = teamMap.get(j.timeMandanteId);
    const visitante = teamMap.get(j.timeVisitanteId);
    const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);

    if (j.rotuloConfronto) {
      ctx.fillStyle = '#A3E635';
      ctx.font = '700 26px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(j.rotuloConfronto, 540, y + 56);
      return;
    }

    // Tag esquerda
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      j.fase === 'final' ? 'FINAL' : `J${String(j.numeroJogo ?? idx + 1).padStart(2, '0')}`,
      88,
      y + 54
    );

    // Mandante
    ctx.fillStyle = mandante?.corPrimaria || '#A3E635';
    ctx.beginPath();
    ctx.arc(435, y + 48, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      (mandante?.nomeTime || `Time não encontrado (${j.timeMandanteId})`).slice(0, 16),
      415,
      y + 56
    );

    // Placar
    ctx.fillStyle = '#071716';
    ctx.beginPath();
    ctx.roundRect(475, y + 18, 130, 58, 12);
    ctx.fill();
    ctx.fillStyle = placar ? '#A3E635' : '#94A3B8';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(placar ? `${placar.mandante} × ${placar.visitante}` : '×', 540, y + 58);

    // Time B
    ctx.fillStyle = visitante?.corPrimaria || '#38BDF8';
    ctx.beginPath();
    ctx.arc(645, y + 48, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      (visitante?.nomeTime || `Time não encontrado (${j.timeVisitanteId})`).slice(0, 16),
      665,
      y + 56
    );

    // Status direita
    ctx.fillStyle =
      j.status === 'finalizado'
        ? '#A3E635'
        : j.status === 'em_andamento'
        ? sum?.parada
          ? '#FBBF24'
          : '#F87171'
        : '#94A3B8';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    const statusLabel =
      j.status === 'finalizado'
        ? 'FIM'
        : j.status === 'em_andamento'
        ? sum?.parada
          ? 'EM JOGO'
          : 'AO VIVO'
        : j.status === 'adiado'
        ? 'ADIADO'
        : j.horario || 'AGEND.';
    ctx.fillText(statusLabel, 992, y + 54);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Baba da Chácara · ${campeonato.localPadrao}`, 64, canvasHeight - 36);

  const res = await shareOrDownloadCanvasPng({
    canvas,
    filename: `rodada_${rodadaNumero}_baba_chacara.png`,
    title: `${tituloRodada} — Baba da Chácara`,
    text,
  });
  return { ...res, text };
}

export function buildTextoSumulaWhatsApp(params: {
  campeonato: Campeonato;
  jogo: Jogo;
  mandante?: TimeCampeonato;
  visitante?: TimeCampeonato;
  placarMandante: number;
  placarVisitante: number;
  eventos: JogoEvento[];
  associados: Associado[];
}): string {
  const { campeonato, jogo, mandante, visitante, placarMandante, placarVisitante, eventos, associados } =
    params;
  const mandanteNome = mandante?.nomeTime || `Time não encontrado (${jogo.timeMandanteId})`;
  const visitanteNome = visitante?.nomeTime || `Time não encontrado (${jogo.timeVisitanteId})`;
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const gols = eventos.filter(
    (e) => e.jogoId === jogo.id && (e.tipo === 'gol' || e.tipo === 'penalti_marcado' || e.tipo === 'gol_contra')
  );
  const golsLinhas = gols.map((e) => {
    const nome = assocMap.get(e.associadoId)?.apelido || assocMap.get(e.associadoId)?.nome || 'Atleta';
    const timeNome =
      e.timeId === jogo.timeMandanteId
        ? mandanteNome
        : e.timeId === jogo.timeVisitanteId
        ? visitanteNome
        : `Time não encontrado (${e.timeId})`;
    return e.minutoNaoInformado
      ? `⚽ ${nome} (${timeNome})`
      : `⚽ ${e.minuto}' ${nome} (${timeNome})`;
  });

  return [
    `📝 *SÚMULA — BABA DA CHÁCARA (${campeonato.rotuloEdicao})*`,
    `⚽ *${mandanteNome}* ${placarMandante} × ${placarVisitante} *${visitanteNome}*`,
    `📅 ${jogo.rotuloData} · ${jogo.local || campeonato.localPadrao}`,
    ...(golsLinhas.length > 0 ? ['', '*Gols:*', ...golsLinhas] : []),
  ].join('\n');
}

export async function copiarTextoSeguro(texto: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      // Fallback textarea abaixo
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function compartilharTextoWhatsApp(
  titulo: string,
  texto: string
): Promise<{ shared: boolean; copied: boolean }> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: titulo, text: texto });
      return { shared: true, copied: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { shared: false, copied: false };
      }
      // Fallback para cópia local
    }
  }
  const copied = await copiarTextoSeguro(texto);
  return { shared: false, copied };
}

export function buildTextoTimeDaRodadaWhatsApp(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  dataLabel?: string;
  melhorJogador?: Associado | null;
  melhorVotos?: number;
  goleiro?: Associado | null;
  linha: Array<{ associado: Associado; zona: string }>;
  times: TimeCampeonato[];
}): string {
  const { campeonato, tituloRodada, dataLabel, melhorJogador, melhorVotos, goleiro, linha, times } =
    params;
  void melhorVotos;
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const formatPlayer = (a: Associado, prefix: string) => {
    const tNome = a.timeId ? teamMap.get(a.timeId)?.sigla || teamMap.get(a.timeId)?.nomeTime : '';
    return `${prefix} *${a.apelido || a.nome}*${tNome ? ` (${tNome})` : ''}`;
  };

  return [
    `⭐ *${tituloRodada.toUpperCase()} — BABA DA CHÁCARA*`,
    `📌 ${campeonato.rotuloEdicao} · ${campeonato.tema}${dataLabel ? ` · ${dataLabel}` : ''}`,
    '',
    ...(melhorJogador
      ? [`🏆 *Melhor Jogador:* ${melhorJogador.apelido || melhorJogador.nome}`, '']
      : []),
    ...(goleiro ? [formatPlayer(goleiro, '🧤 GOL:')] : []),
    ...linha.map((l) => formatPlayer(l.associado, `⚽ ${l.zona}:`)),
  ].join('\n');
}

export function buildTextoMvpWhatsApp(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  dataLabel?: string;
  melhorJogador: Associado;
  time?: TimeCampeonato;
  votos?: number;
}): string {
  const { campeonato, tituloRodada, dataLabel, melhorJogador, time, votos } = params;
  void votos;
  return [
    `⭐ *MELHOR JOGADOR — BABA DA CHÁCARA*`,
    `📌 ${tituloRodada}${dataLabel ? ` (${dataLabel})` : ''} · ${campeonato.rotuloEdicao}`,
    '',
    `🏆 *#${String(melhorJogador.numeroCamisa ?? 0).padStart(2, '0')} ${
      melhorJogador.apelido || melhorJogador.nome
    }*`,
    `🛡️ ${time?.nomeTime || 'Baba da Chácara'}`,
  ].join('\n');
}

export function buildTextoArtilheirosWhatsApp(params: {
  campeonato: Campeonato;
  subtitulo: string;
  items: Array<{
    associado: Associado;
    time?: TimeCampeonato;
    gols: number;
    assistencias: number;
    jogos: number;
  }>;
}): string {
  const { campeonato, subtitulo, items } = params;
  const lines = items.slice(0, 5).map((item, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`;
    const timeTag = item.time?.sigla || item.time?.nomeTime || '';
    return `${medal} *${item.associado.apelido || item.associado.nome}*${
      timeTag ? ` (${timeTag})` : ''
    } — *${item.gols}G* · ${item.assistencias}A (${item.jogos}J)`;
  });
  return [
    `⚽ *TOP 5 ARTILHARIA — BABA DA CHÁCARA*`,
    `📌 ${campeonato.rotuloEdicao} · ${subtitulo}`,
    '',
    ...lines,
  ].join('\n');
}

export function buildTextoDisciplinaWhatsApp(params: {
  campeonato: Campeonato;
  suspensos: Array<{
    associado: Associado;
    motivoSuspensao?: string;
    vermelhos: number;
    amarelosAtivos: number;
  }>;
  pendurados: Array<{
    associado: Associado;
    amarelosAtivos: number;
  }>;
  limiteAmarelos: number;
}): string {
  const { campeonato, suspensos, pendurados, limiteAmarelos } = params;
  return [
    `⚖️ *BOLETIM DISCIPLINAR — BABA DA CHÁCARA*`,
    `📌 ${campeonato.rotuloEdicao} · ${campeonato.tema}`,
    '',
    `🟥 *Suspensos (${suspensos.length}):*`,
    ...(suspensos.length === 0
      ? ['Nenhum atleta suspenso no momento.']
      : suspensos.map(
          (s) =>
            `• *${s.associado.apelido || s.associado.nome}* — ${
              s.motivoSuspensao || 'Suspenso na competição'
            }`
        )),
    '',
    `🟨 *Pendurados (${pendurados.length}):*`,
    ...(pendurados.length === 0
      ? ['Nenhum atleta pendurado no momento.']
      : pendurados.map(
          (p) =>
            `• *${p.associado.apelido || p.associado.nome}* (${p.amarelosAtivos}/${limiteAmarelos} amarelos)`
        )),
  ].join('\n');
}

export function buildTextoMaioresCampeoesWhatsApp(params: {
  modo: 'jogador' | 'time';
  items: Array<{
    posicao: number;
    nomeDisplay: string;
    total: number;
    campeonatos: number;
    copas: number;
    recopas: number;
    aConfirmar?: boolean;
  }>;
}): string {
  const { modo, items } = params;
  const top10 = items.slice(0, 10);
  const lines = top10.map((item) => {
    const medal =
      item.posicao === 1
        ? '🥇'
        : item.posicao === 2
        ? '🥈'
        : item.posicao === 3
        ? '🥉'
        : `${item.posicao}º`;
    const parts: string[] = [];
    if (item.campeonatos > 0) parts.push(`${item.campeonatos} Camp.`);
    if (item.copas > 0) parts.push(`${item.copas} Copa${item.copas > 1 ? 's' : ''}`);
    if (item.recopas > 0) parts.push(`${item.recopas} Recopa${item.recopas > 1 ? 's' : ''}`);
    const det = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
    const flag = item.aConfirmar ? ' ⚠ a confirmar' : '';
    return `${medal} *${item.nomeDisplay}* — *${item.total} título${
      item.total > 1 ? 's' : ''
    }*${det}${flag}`;
  });

  return [
    `🏆 *MAIORES CAMPEÕES (${modo === 'jogador' ? 'POR JOGADOR' : 'POR TIME'}) — BABA DA CHÁCARA*`,
    `📌 Ranking histórico de taças oficiais`,
    '',
    ...(lines.length === 0 ? ['Nenhum título registrado ainda.'] : lines),
  ].join('\n');
}

export function buildTextoVirgensDeTitulosWhatsApp(params: {
  items: Array<{
    nomeDisplay: string;
    posicaoCampo?: string;
    ehGoleiro?: boolean;
  }>;
}): string {
  const { items } = params;
  const lines = items.map(
    (item, idx) =>
      `${idx + 1}. *${item.nomeDisplay}*${item.ehGoleiro ? ' (Goleiro)' : ''}`
  );
  return [
    `🎯 *VIRGENS DE TÍTULOS (${items.length}) — BABA DA CHÁCARA*`,
    `📌 Quem ainda sonha com a primeira taça`,
    '',
    ...(lines.length === 0
      ? ['Todos os associados oficiais ativos já conquistaram ao menos 1 taça!']
      : lines),
  ].join('\n');
}


