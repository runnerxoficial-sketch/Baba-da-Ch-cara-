import {
  Associado,
  Campeonato,
  Jogo,
  JogoEvento,
  LinhaEscalacaoItem,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { obterPlacarEfetivoJogo, ordenarJogos } from './tournamentEngine';

const WIDTH = 1080;
const HEIGHT = 1350;

export interface ShareImageResult {
  shared: boolean;
  downloaded: boolean;
  cancelled?: boolean;
}

function loadCrestImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = '/icon.svg';
  });
}

function createBaseCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, ctx: null };

  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, '#071716');
  bg.addColorStop(0.55, '#0C2422');
  bg.addColorStop(1, '#071716');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Subtle decorative emerald glows
  const glowTop = ctx.createRadialGradient(900, 120, 10, 900, 120, 420);
  glowTop.addColorStop(0, 'rgba(163, 230, 53, 0.14)');
  glowTop.addColorStop(1, 'rgba(163, 230, 53, 0)');
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const glowBottom = ctx.createRadialGradient(140, 1200, 10, 140, 1200, 460);
  glowBottom.addColorStop(0, 'rgba(16, 185, 129, 0.12)');
  glowBottom.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glowBottom;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Outer subtle border frame
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(28, 28, WIDTH - 56, HEIGHT - 56, 36);
  ctx.stroke();

  return { canvas, ctx };
}

function drawHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  crest: HTMLImageElement | null,
  params: {
    campeonato: Campeonato;
    badgeText: string;
    titleText: string;
    subtitleText: string;
  }
): number {
  const { campeonato, badgeText, titleText, subtitleText } = params;

  // Top crest + club identity
  const crestX = 64;
  const crestY = 64;
  ctx.fillStyle = '#112E2B';
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(crestX, crestY, 84, 84, 22);
  ctx.fill();
  ctx.stroke();

  if (crest) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(crestX + 6, crestY + 6, 72, 72, 16);
    ctx.clip();
    ctx.drawImage(crest, crestX + 6, crestY + 6, 72, 72);
    ctx.restore();
  } else {
    ctx.fillStyle = '#A3E635';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BC', crestX + 42, crestY + 53);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#A3E635';
  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.fillText('BABA DA CHÁCARA', 170, 96);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  const edicaoLabel = `${campeonato.rotuloEdicao || '12º Campeonato'} · ${
    campeonato.tema || 'Libertadores da América'
  } ${campeonato.ano || 2026}`;
  ctx.fillText(edicaoLabel.slice(0, 54), 170, 134);

  // Category badge on top right
  ctx.font = '800 18px "JetBrains Mono", monospace';
  const badgeW = Math.min(340, Math.max(170, ctx.measureText(badgeText).width + 40));
  ctx.fillStyle = '#A3E635';
  ctx.beginPath();
  ctx.roundRect(WIDTH - 64 - badgeW, 74, badgeW, 48, 14);
  ctx.fill();
  ctx.fillStyle = '#071716';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, WIDTH - 64 - badgeW / 2, 105);

  // Main Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px "Outfit", sans-serif';
  ctx.fillText(titleText.slice(0, 38), 64, 218);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitleText.slice(0, 62), 64, 258);

  // Accent bar
  ctx.fillStyle = '#A3E635';
  ctx.beginPath();
  ctx.roundRect(64, 282, 110, 6, 3);
  ctx.fill();

  // Footer
  ctx.fillStyle = '#112E2B';
  ctx.beginPath();
  ctx.roundRect(64, HEIGHT - 108, WIDTH - 128, 52, 16);
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${campeonato.localPadrao || 'CHÁCARA ALEGRIA'} · BABA DA CHÁCARA`,
    88,
    HEIGHT - 76
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A3E635';
  ctx.fillText(
    new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    WIDTH - 88,
    HEIGHT - 76
  );
  ctx.textAlign = 'left';

  return 316;
}

async function shareOrDownloadPng1080(params: {
  canvas: HTMLCanvasElement;
  filename: string;
  title: string;
  text: string;
}): Promise<ShareImageResult> {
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
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { shared: false, downloaded: false, cancelled: true };
      }
      // Fallback para download direto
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

function getRowXs(count: number, centerX: number, width: number): number[] {
  if (count <= 1) return [centerX];
  if (count === 2) return [centerX - width * 0.24, centerX + width * 0.24];
  return [centerX - width * 0.32, centerX, centerX + width * 0.32];
}

function splitRows<T>(items: T[]): T[][] {
  if (items.length === 0) return [];
  if (items.length <= 3) return [items];
  if (items.length === 4) return [items.slice(0, 2), items.slice(2, 4)];
  if (items.length === 5) return [items.slice(0, 3), items.slice(3, 5)];
  return [items.slice(0, 3), items.slice(3, 6)];
}

export async function compartilharImagemTimeDaRodada(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  dataLabel?: string;
  goleiro?: Associado | null;
  linha: Array<{ associado: Associado; zona: LinhaEscalacaoItem['zona'] }>;
  melhorJogadorId?: string;
  votosPorJogador?: Record<string, number>;
  times: TimeCampeonato[];
  shareText?: string;
}): Promise<ShareImageResult> {
  const {
    campeonato,
    tituloRodada,
    dataLabel,
    goleiro,
    linha,
    melhorJogadorId,
    votosPorJogador,
    times,
    shareText = '',
  } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const teamMap = new Map(times.map((t) => [t.id, t]));
  const captainIds = new Set(
    times.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
  );

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: 'TIME DA RODADA',
    titleText: tituloRodada,
    subtitleText: dataLabel
      ? `Seleção oficial em campo (1 GOL + 6 Linha) · ${dataLabel}`
      : 'Seleção oficial em campo (1 GOL + 6 Linha)',
  });

  // Pitch box
  const pitchX = 84;
  const pitchY = topY + 8;
  const pitchW = WIDTH - 168;
  const pitchH = HEIGHT - 134 - pitchY;

  const pitchGrad = ctx.createLinearGradient(0, pitchY, 0, pitchY + pitchH);
  pitchGrad.addColorStop(0, '#0C2D26');
  pitchGrad.addColorStop(0.5, '#0F3B31');
  pitchGrad.addColorStop(1, '#09241F');
  ctx.fillStyle = pitchGrad;
  ctx.beginPath();
  ctx.roundRect(pitchX, pitchY, pitchW, pitchH, 32);
  ctx.fill();

  // Grass stripes
  const stripeH = pitchH / 7;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let i = 1; i < 7; i += 2) {
    ctx.fillRect(pitchX + 12, pitchY + i * stripeH, pitchW - 24, stripeH);
  }

  // Pitch markings
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pitchX + 26, pitchY + 26, pitchW - 52, pitchH - 52, 16);
  ctx.stroke();

  const midY = pitchY + pitchH / 2;
  const centerX = pitchX + pitchW / 2;
  ctx.beginPath();
  ctx.moveTo(pitchX + 26, midY);
  ctx.lineTo(pitchX + pitchW - 26, midY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerX, midY, 82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeRect(centerX - 180, pitchY + 26, 360, 96);
  ctx.strokeRect(centerX - 180, pitchY + pitchH - 122, 360, 96);

  // Position slots
  const ata = linha.filter((s) => s.zona === 'ATA');
  const mei = linha.filter((s) => s.zona === 'MEI');
  const zag = linha.filter((s) => s.zona === 'ZAG');
  const zoneRows: Array<{ zona: string; items: typeof linha }> = [];
  for (const r of splitRows(ata)) zoneRows.push({ zona: 'ATA', items: r });
  for (const r of splitRows(mei)) zoneRows.push({ zona: 'MEI', items: r });
  for (const r of splitRows(zag)) zoneRows.push({ zona: 'ZAG', items: r });

  const drawNode = (
    assoc: Associado,
    zona: string,
    x: number,
    y: number
  ) => {
    const team = assoc.timeId ? teamMap.get(assoc.timeId) : undefined;
    const isMelhor = assoc.id === melhorJogadorId;
    const isCap = Boolean(assoc.ehCapitao || captainIds.has(assoc.id));
    const cor = team?.corPrimaria || (zona === 'GOL' ? '#FBBF24' : '#A3E635');
    void votosPorJogador;

    if (isMelhor) {
      ctx.save();
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#071716';
    ctx.strokeStyle = isMelhor ? '#FBBF24' : cor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`#${String(assoc.numeroCamisa ?? 0).padStart(2, '0')}`, x, y + 8);

    if (isMelhor) {
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(x + 34, y - 34, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#071716';
      ctx.font = '900 18px sans-serif';
      ctx.fillText('★', x + 34, y - 28);
    }

    const label = `${(assoc.apelido || assoc.nome).slice(0, isCap ? 12 : 15)}${
      isCap ? ' (C)' : ''
    }`;
    ctx.fillStyle = 'rgba(7, 23, 22, 0.94)';
    ctx.strokeStyle = isMelhor ? 'rgba(251, 191, 36, 0.9)' : 'rgba(163, 230, 53, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 105, y + 48, 210, 38, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, x, y + 74);

    ctx.fillStyle = isMelhor ? '#FBBF24' : '#A3E635';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(`${zona}${team?.sigla ? ` · ${team.sigla}` : ''}`, x, y + 106);
  };

  if (goleiro) {
    drawNode(goleiro, 'GOL', centerX, pitchY + pitchH - 134);
  }

  const totalRows = zoneRows.length;
  const minY = totalRows <= 2 ? pitchY + 150 : pitchY + 122;
  const maxY = totalRows <= 2 ? pitchY + pitchH - 360 : pitchY + pitchH - 320;
  zoneRows.forEach((row, idx) => {
    const rowY =
      totalRows === 1
        ? pitchY + pitchH * 0.42
        : minY + ((maxY - minY) * idx) / Math.max(1, totalRows - 1);
    const xs = getRowXs(row.items.length, centerX, pitchW - 80);
    row.items.forEach((item, colIdx) => {
      drawNode(item.associado, item.zona, xs[colIdx] ?? centerX, rowY);
    });
  });

  ctx.textAlign = 'left';

  return shareOrDownloadPng1080({
    canvas,
    filename: `time_ideal_baba_chacara_${Date.now()}.png`,
    title: `${tituloRodada} — Baba da Chácara`,
    text: shareText,
  });
}

export async function compartilharImagemMvp(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  dataLabel?: string;
  melhorJogador: Associado;
  time?: TimeCampeonato;
  votos?: number;
  gols?: number;
  assistencias?: number;
  shareText?: string;
}): Promise<ShareImageResult> {
  const {
    campeonato,
    tituloRodada,
    dataLabel,
    melhorJogador,
    time,
    votos,
    gols,
    assistencias,
    shareText = '',
  } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: 'CRAQUE / MVP',
    titleText: 'Melhor Jogador',
    subtitleText: `${tituloRodada}${dataLabel ? ` · ${dataLabel}` : ''}`,
  });

  const cardX = 84;
  const cardY = topY + 34;
  const cardW = WIDTH - 168;
  const cardH = 810;

  ctx.fillStyle = '#0F2B27';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 36);
  ctx.fill();
  ctx.stroke();

  // Golden star crest
  const cx = WIDTH / 2;
  const cy = cardY + 185;
  const starGlow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 175);
  starGlow.addColorStop(0, 'rgba(251, 191, 36, 0.35)');
  starGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = starGlow;
  ctx.fillRect(cardX, cardY, cardW, 380);

  ctx.fillStyle = '#071716';
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FBBF24';
  ctx.font = '800 58px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`#${String(melhorJogador.numeroCamisa ?? 0).padStart(2, '0')}`, cx, cy + 20);

  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(cx + 82, cy - 82, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#071716';
  ctx.font = '900 30px sans-serif';
  ctx.fillText('★', cx + 82, cy - 71);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 54px "Outfit", sans-serif';
  ctx.fillText(
    (melhorJogador.apelido || melhorJogador.nome).slice(0, 24),
    cx,
    cy + 188
  );

  ctx.fillStyle = time?.corPrimaria || '#A3E635';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(time?.nomeTime || 'Baba da Chácara', cx, cy + 238);

  // Metric pills inside card (sem expor quantidade de votos)
  void votos;
  const pills: Array<{ label: string; value: string; accent: string }> = [];
  if (typeof gols === 'number' && gols > 0) {
    pills.push({ label: 'GOLS', value: `${gols}`, accent: '#A3E635' });
  }
  if (typeof assistencias === 'number' && assistencias > 0) {
    pills.push({ label: 'ASSISTÊNCIAS', value: `${assistencias}`, accent: '#38BDF8' });
  }
  if (pills.length === 0) {
    pills.push({
      label: 'POSIÇÃO',
      value: melhorJogador.posicao.toUpperCase(),
      accent: '#A3E635',
    });
  }

  const gap = 24;
  const pillW = Math.min(260, (cardW - 120 - gap * (pills.length - 1)) / pills.length);
  const startX = cx - (pills.length * pillW + (pills.length - 1) * gap) / 2;
  const pillY = cardY + 515;

  pills.forEach((p, idx) => {
    const px = startX + idx * (pillW + gap);
    ctx.fillStyle = '#071716';
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, pillY, pillW, 140, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent;
    ctx.font = '800 46px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.value, px + pillW / 2, pillY + 74);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(p.label, px + pillW / 2, pillY + 112);
  });

  ctx.textAlign = 'left';

  return shareOrDownloadPng1080({
    canvas,
    filename: `mvp_baba_chacara_${Date.now()}.png`,
    title: `Melhor Jogador — ${tituloRodada}`,
    text: shareText,
  });
}

export async function compartilharImagemArtilheiros(params: {
  campeonato: Campeonato;
  subtitulo: string;
  items: Array<{
    associado: Associado;
    time?: TimeCampeonato;
    gols: number;
    assistencias: number;
    jogos: number;
  }>;
  shareText?: string;
}): Promise<ShareImageResult> {
  const { campeonato, subtitulo, items, shareText = '' } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: 'TOP 5 ARTILHARIA',
    titleText: 'Artilheiros em Destaque',
    subtitleText: subtitulo,
  });

  const rows = items.slice(0, 5);
  rows.forEach((item, idx) => {
    const y = topY + 26 + idx * 170;
    const isFirst = idx === 0;
    ctx.fillStyle = isFirst ? 'rgba(163, 230, 53, 0.14)' : '#112E2B';
    ctx.strokeStyle = isFirst ? '#A3E635' : 'rgba(16, 185, 129, 0.32)';
    ctx.lineWidth = isFirst ? 3.5 : 2;
    ctx.beginPath();
    ctx.roundRect(64, y, WIDTH - 128, 144, 24);
    ctx.fill();
    ctx.stroke();

    // Rank circle
    ctx.fillStyle = isFirst ? '#A3E635' : '#071716';
    ctx.beginPath();
    ctx.arc(124, y + 72, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isFirst ? '#071716' : '#E2E8F0';
    ctx.font = '800 30px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${idx + 1}º`, 124, y + 83);

    // Team dot + player name
    ctx.fillStyle = item.time?.corPrimaria || '#A3E635';
    ctx.beginPath();
    ctx.arc(190, y + 54, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.fillText((item.associado.apelido || item.associado.nome).slice(0, 22), 216, y + 64);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${item.time?.nomeTime || 'Baba da Chácara'} · ${item.assistencias} assist. · ${item.jogos} jogos`,
      216,
      y + 104
    );

    // Goals pill
    ctx.fillStyle = '#071716';
    ctx.beginPath();
    ctx.roundRect(WIDTH - 224, y + 34, 136, 76, 18);
    ctx.fill();

    ctx.fillStyle = '#A3E635';
    ctx.font = '800 38px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${item.gols}G`, WIDTH - 156, y + 85);
  });

  ctx.textAlign = 'left';

  return shareOrDownloadPng1080({
    canvas,
    filename: `artilharia_baba_chacara_${Date.now()}.png`,
    title: 'Artilharia — Baba da Chácara',
    text: shareText,
  });
}

export async function compartilharImagemTabelaRodada(params: {
  campeonato: Campeonato;
  tituloRodada: string;
  jogos: Jogo[];
  times: TimeCampeonato[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  shareText?: string;
}): Promise<ShareImageResult> {
  const { campeonato, tituloRodada, jogos, times, eventos, sumulas, shareText = '' } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const teamMap = new Map(times.map((t) => [t.id, t]));
  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const sorted = ordenarJogos(jogos).slice(0, 8);

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: 'JOGOS DA RODADA',
    titleText: tituloRodada,
    subtitleText: `${sorted.length} confronto(s) · ${campeonato.localPadrao || 'Chácara Alegria'}`,
  });

  const availH = HEIGHT - 134 - (topY + 18);
  const rowStep = Math.min(130, Math.floor(availH / Math.max(1, sorted.length)));
  const cardH = Math.max(82, rowStep - 16);

  sorted.forEach((j, idx) => {
    const y = topY + 18 + idx * rowStep;
    const sum = sumulaMap.get(j.id);
    const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
    const mandante = teamMap.get(j.timeMandanteId);
    const visitante = teamMap.get(j.timeVisitanteId);

    ctx.fillStyle = '#112E2B';
    ctx.strokeStyle =
      j.status === 'finalizado'
        ? 'rgba(163, 230, 53, 0.5)'
        : j.status === 'em_andamento'
        ? 'rgba(251, 191, 36, 0.65)'
        : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(64, y, WIDTH - 128, cardH, 20);
    ctx.fill();
    ctx.stroke();

    if (j.rotuloConfronto && (!j.timeMandanteId || !j.timeVisitanteId)) {
      ctx.fillStyle = '#A3E635';
      ctx.font = '800 26px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(j.rotuloConfronto, WIDTH / 2, y + cardH / 2 + 10);
      return;
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      j.fase === 'final' ? 'FINAL' : `J${String(j.numeroJogo ?? idx + 1).padStart(2, '0')}`,
      88,
      y + cardH / 2 + 6
    );

    const centerY = y + cardH / 2;

    // Mandante
    ctx.fillStyle = mandante?.corPrimaria || '#A3E635';
    ctx.beginPath();
    ctx.arc(432, centerY, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText((mandante?.nomeTime || j.timeMandanteId).slice(0, 16), 412, centerY + 8);

    // Scorebox
    ctx.fillStyle = '#071716';
    ctx.beginPath();
    ctx.roundRect(475, centerY - 29, 130, 58, 14);
    ctx.fill();
    ctx.fillStyle = placar ? '#A3E635' : '#94A3B8';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(placar ? `${placar.mandante} × ${placar.visitante}` : '×', 540, centerY + 11);

    // Visitante
    ctx.fillStyle = visitante?.corPrimaria || '#38BDF8';
    ctx.beginPath();
    ctx.arc(648, centerY, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText((visitante?.nomeTime || j.timeVisitanteId).slice(0, 16), 668, centerY + 8);

    // Status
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
        : j.horario || 'AGEND.';
    ctx.fillText(statusLabel, WIDTH - 88, centerY + 6);
  });

  ctx.textAlign = 'left';

  return shareOrDownloadPng1080({
    canvas,
    filename: `tabela_rodada_baba_chacara_${Date.now()}.png`,
    title: `${tituloRodada} — Baba da Chácara`,
    text: shareText,
  });
}

export async function compartilharImagemDisciplina(params: {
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
  shareText?: string;
}): Promise<ShareImageResult> {
  const { campeonato, suspensos, pendurados, limiteAmarelos, shareText = '' } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: 'BOLETIM DISCIPLINAR',
    titleText: 'Disciplina & Cartões',
    subtitleText: `Suspensões e pendurados exclusivos do campeonato (${limiteAmarelos} amarelos = 1 jogo)`,
  });

  let cursorY = topY + 24;

  // Section 1: Suspensos
  ctx.fillStyle = '#F87171';
  ctx.font = '800 24px "Outfit", sans-serif';
  ctx.fillText(`SUSPENSOS PARA A PRÓXIMA RODADA (${suspensos.length})`, 64, cursorY);
  cursorY += 18;

  if (suspensos.length === 0) {
    ctx.fillStyle = '#112E2B';
    ctx.beginPath();
    ctx.roundRect(64, cursorY, WIDTH - 128, 80, 18);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Nenhum atleta suspenso no momento.', 92, cursorY + 48);
    cursorY += 108;
  } else {
    for (const item of suspensos.slice(0, 4)) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(64, cursorY, WIDTH - 128, 92, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 26px "Outfit", sans-serif';
      ctx.fillText(
        (item.associado.apelido || item.associado.nome).slice(0, 30),
        92,
        cursorY + 38
      );
      ctx.fillStyle = '#FCA5A5';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText((item.motivoSuspensao || 'Suspenso na competição').slice(0, 56), 92, cursorY + 70);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#F87171';
      ctx.font = '800 22px "JetBrains Mono", monospace';
      ctx.fillText(
        `${item.vermelhos}V · ${item.amarelosAtivos}A`,
        WIDTH - 92,
        cursorY + 54
      );
      ctx.textAlign = 'left';
      cursorY += 106;
    }
    cursorY += 14;
  }

  // Section 2: Pendurados
  ctx.fillStyle = '#FBBF24';
  ctx.font = '800 24px "Outfit", sans-serif';
  ctx.fillText(`PENDURADOS (${pendurados.length})`, 64, cursorY);
  cursorY += 18;

  if (pendurados.length === 0) {
    ctx.fillStyle = '#112E2B';
    ctx.beginPath();
    ctx.roundRect(64, cursorY, WIDTH - 128, 80, 18);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Nenhum atleta pendurado no momento.', 92, cursorY + 48);
  } else {
    const maxPend = Math.max(1, Math.min(6, Math.floor((HEIGHT - 134 - cursorY) / 76)));
    for (const item of pendurados.slice(0, maxPend)) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(64, cursorY, WIDTH - 128, 64, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px "Outfit", sans-serif';
      ctx.fillText(
        (item.associado.apelido || item.associado.nome).slice(0, 34),
        92,
        cursorY + 40
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FBBF24';
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText(`${item.amarelosAtivos}/${limiteAmarelos} A`, WIDTH - 92, cursorY + 40);
      ctx.textAlign = 'left';
      cursorY += 76;
    }
  }

  return shareOrDownloadPng1080({
    canvas,
    filename: `disciplina_baba_chacara_${Date.now()}.png`,
    title: 'Boletim Disciplinar — Baba da Chácara',
    text: shareText,
  });
}

export async function compartilharImagemMaioresCampeoes(params: {
  campeonato: Campeonato;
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
  shareText?: string;
}): Promise<ShareImageResult> {
  const { campeonato, modo, items, shareText = '' } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: modo === 'jogador' ? 'TOP CAMPEÕES · ATLETAS' : 'TOP CAMPEÕES · TIMES',
    titleText: 'Maiores Campeões',
    subtitleText:
      modo === 'jogador'
        ? 'Ranking histórico de títulos por jogador (Top 10)'
        : 'Ranking histórico de títulos por equipe (Top 10)',
  });

  const top10 = items.slice(0, 10);
  let y = topY + 22;

  if (top10.length === 0) {
    ctx.fillStyle = '#112E2B';
    ctx.beginPath();
    ctx.roundRect(64, y, WIDTH - 128, 120, 22);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Nenhum título registrado ainda.', 96, y + 68);
  } else {
    top10.forEach((item) => {
      const isPodium = item.posicao <= 3;
      const accent =
        item.posicao === 1
          ? '#FBBF24'
          : item.posicao === 2
          ? '#E2E8F0'
          : item.posicao === 3
          ? '#F59E0B'
          : '#A3E635';

      ctx.fillStyle = isPodium ? '#112E2B' : '#0B201E';
      ctx.strokeStyle = isPodium ? 'rgba(251, 191, 36, 0.55)' : 'rgba(163, 230, 53, 0.25)';
      ctx.lineWidth = isPodium ? 3 : 2;
      ctx.beginPath();
      ctx.roundRect(64, y, WIDTH - 128, 76, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '800 26px "JetBrains Mono", monospace';
      ctx.fillText(`${item.posicao}º`, 90, y + 48);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 25px "Outfit", sans-serif';
      const flag = item.aConfirmar ? ' ⚠' : '';
      ctx.fillText(`${item.nomeDisplay.slice(0, 26)}${flag}`, 160, y + 36);

      const details: string[] = [];
      if (item.campeonatos > 0) details.push(`${item.campeonatos} Camp.`);
      if (item.copas > 0) details.push(`${item.copas} Copa${item.copas > 1 ? 's' : ''}`);
      if (item.recopas > 0) details.push(`${item.recopas} Recopa${item.recopas > 1 ? 's' : ''}`);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(details.join(' · ') || 'Título oficial', 160, y + 62);

      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.font = '800 28px "JetBrains Mono", monospace';
      ctx.fillText(
        `${item.total} ${item.total === 1 ? 'taça' : 'taças'}`,
        WIDTH - 92,
        y + 49
      );
      ctx.textAlign = 'left';

      y += 88;
    });
  }

  return shareOrDownloadPng1080({
    canvas,
    filename: `maiores_campeoes_${modo}_baba_chacara_${Date.now()}.png`,
    title: `Maiores Campeões (${modo === 'jogador' ? 'Jogadores' : 'Times'}) — Baba da Chácara`,
    text: shareText,
  });
}

export async function compartilharImagemVirgensDeTitulos(params: {
  campeonato: Campeonato;
  items: Array<{
    nomeDisplay: string;
    ehGoleiro?: boolean;
  }>;
  shareText?: string;
}): Promise<ShareImageResult> {
  const { campeonato, items, shareText = '' } = params;
  const crest = await loadCrestImage();
  const { canvas, ctx } = createBaseCanvas();
  if (!ctx) return { shared: false, downloaded: false };

  const topY = drawHeaderAndFooter(ctx, crest, {
    campeonato,
    badgeText: `${items.length} ASSOCIADOS`,
    titleText: 'Virgens de Títulos',
    subtitleText: 'Quem ainda sonha com a primeira taça no Baba da Chácara',
  });

  let y = topY + 22;
  if (items.length === 0) {
    ctx.fillStyle = '#112E2B';
    ctx.beginPath();
    ctx.roundRect(64, y, WIDTH - 128, 120, 22);
    ctx.fill();
    ctx.fillStyle = '#A3E635';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.fillText('Todos os associados oficiais ativos já levantaram taça!', 92, y + 68);
  } else {
    const visible = items.slice(0, 22);
    const colW = (WIDTH - 128 - 20) / 2;
    const rowH = 74;
    visible.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 64 + col * (colW + 20);
      const cy = y + row * (rowH + 12);

      ctx.fillStyle = '#0F2B27';
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, cy, colW, rowH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#A3E635';
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText(`${String(idx + 1).padStart(2, '0')}.`, x + 20, cy + 45);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 21px "Outfit", sans-serif';
      const nameStr = `${item.nomeDisplay.slice(0, 20)}${item.ehGoleiro ? ' (G)' : ''}`;
      ctx.fillText(nameStr, x + 70, cy + 45);
    });

    if (items.length > visible.length) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `+ ${items.length - visible.length} outros associados oficiais em busca da 1ª taça`,
        64,
        HEIGHT - 134
      );
    }
  }

  return shareOrDownloadPng1080({
    canvas,
    filename: `virgens_de_titulos_baba_chacara_${Date.now()}.png`,
    title: 'Virgens de Títulos — Baba da Chácara',
    text: shareText,
  });
}

