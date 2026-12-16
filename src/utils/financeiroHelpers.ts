import {
  Associado,
  Campeonato,
  CompetenciaMensal,
  FinanceiroConfig,
  FinanceiroFormaPagamento,
  FinanceiroMovimento,
  FinanceiroResumoPublico,
  Pagamento,
  ParticipacaoMensal,
  ProcessoDisciplinarAnual,
} from '../types/club';

export interface AutoEntradaAssociado {
  id: string;
  sourceType: 'pagamento' | 'participacao' | 'multa';
  sourceId: string;
  tipo: 'entrada';
  valor: number;
  data: string; // YYYY-MM-DD
  categoria: string;
  descricao: string;
  formaPagamento: FinanceiroFormaPagamento;
  associadoId: string;
  associadoNome: string;
  campeonatoId?: string;
  campeonatoRotulo?: string;
}

export interface AReceberItem {
  id: string;
  sourceType: 'pagamento' | 'participacao' | 'multa';
  sourceId: string;
  associadoId: string;
  associadoNome: string;
  tipo: 'mensalidade' | 'inscricao_campeonato' | 'taxa_extra' | 'multa_disciplinar';
  referencia: string;
  valor: number;
  status: 'pendente' | 'atrasado';
  dataVencimento: string;
  competenciaId?: string;
  campeonatoId?: string;
}

export interface ExtratoItem {
  id: string;
  origem: 'automatico_associado' | 'movimento_manual' | 'resumo_anonimizado';
  tipo: 'entrada' | 'saida' | 'estorno';
  estornoTipoOriginal?: 'entrada' | 'saida';
  valor: number;
  efeitoCaixa: number;
  saldoApos: number;
  data: string; // YYYY-MM-DD
  categoria: string;
  descricao: string;
  formaPagamento: FinanceiroFormaPagamento;
  quemPagou?: string;
  campeonatoId?: string;
  campeonatoRotulo?: string;
  criadoPorNome: string;
  criadoEm: string;
  comprovanteDataUrl?: string;
  estornoDe?: string;
  motivoEstorno?: string;
  jaEstornado?: boolean;
}

export function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isFutureDateIso(dataIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return false;
  return dataIso > getTodayIsoLocal();
}

export function formatBRL(valor: number): string {
  const abs = Math.abs(valor);
  const formatted = abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return valor < 0 ? `-R$ ${formatted}` : `R$ ${formatted}`;
}

export function formatDataBR(dataIso: string): string {
  if (!dataIso) return '-';
  const match = dataIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dataIso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatMesAnoLabel(yyyyMm: string): string {
  const match = yyyyMm.match(/^(\d{4})-(\d{2})$/);
  if (!match) return yyyyMm;
  const meses = [
    'Jan',
    'Fev',
    'Mar',
    'Abr',
    'Mai',
    'Jun',
    'Jul',
    'Ago',
    'Set',
    'Out',
    'Nov',
    'Dez',
  ];
  const idx = Number(match[2]) - 1;
  return `${meses[idx] || match[2]}/${match[1]}`;
}

function normalizeForma(raw?: string): FinanceiroFormaPagamento {
  if (!raw) return 'Pix';
  const low = raw.toLowerCase();
  if (low.includes('dinheiro')) return 'Dinheiro';
  if (low.includes('pix')) return 'Pix';
  return 'Outro';
}

function normalizeIsoDate(raw?: string | null, fallback = '2026-12-05'): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return fallback;
}

export function isMultaDisciplinarAtiva(
  proc: Pick<ProcessoDisciplinarAnual, 'geraMulta' | 'valorMulta' | 'decisaoMulta' | 'statusMulta'>
): boolean {
  if (!proc.geraMulta || !proc.valorMulta || proc.valorMulta <= 0) return false;
  if (proc.decisaoMulta === 'nao_aplicada' || proc.decisaoMulta === 'dispensada') return false;
  if (proc.statusMulta === 'isento' || proc.statusMulta === 'dispensada') return false;
  return true;
}

export function buildAutoEntradasEAreceber(params: {
  pagamentos: Pagamento[];
  participacoesMensais: ParticipacaoMensal[];
  competencias: CompetenciaMensal[];
  associados: Associado[];
  campeonatoAtual: Campeonato;
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
}): {
  autoEntradas: AutoEntradaAssociado[];
  aReceber: AReceberItem[];
  resumoPublico: FinanceiroResumoPublico;
} {
  const {
    pagamentos,
    participacoesMensais,
    competencias,
    associados,
    campeonatoAtual,
    disciplinaProcessos = [],
  } = params;
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const compMap = new Map(competencias.map((c) => [c.id, c]));
  const today = getTodayIsoLocal();

  const autoEntradas: AutoEntradaAssociado[] = [];
  const aReceber: AReceberItem[] = [];
  const seenMensalidadeKeys = new Set<string>();
  const seenPagamentoIds = new Set<string>();

  for (const pag of pagamentos) {
    seenPagamentoIds.add(pag.id);
    const assoc = assocMap.get(pag.associadoId);
    const assocNome = assoc?.nome || 'Associado';
    if (pag.tipo === 'mensalidade' && pag.competenciaId) {
      seenMensalidadeKeys.add(`${pag.competenciaId}:${pag.associadoId}`);
    }

    if (pag.status === 'pago' && pag.valor > 0) {
      const catLabel =
        pag.tipo === 'mensalidade'
          ? 'Mensalidade'
          : pag.tipo === 'inscricao_campeonato'
          ? 'Inscrição do campeonato'
          : pag.tipo === 'multa_disciplinar'
          ? 'Multa disciplinar'
          : 'Taxa extra';
      const campId =
        pag.campeonatoId ||
        (pag.tipo === 'inscricao_campeonato' ? campeonatoAtual.id : undefined);
      autoEntradas.push({
        id: `auto_pag_${pag.id}`,
        sourceType: 'pagamento',
        sourceId: pag.id,
        tipo: 'entrada',
        valor: pag.valor,
        data: normalizeIsoDate(pag.dataPagamento || pag.dataVencimento, today),
        categoria: catLabel,
        descricao: pag.referencia,
        formaPagamento: normalizeForma(pag.formaPagamento),
        associadoId: pag.associadoId,
        associadoNome: assocNome,
        campeonatoId: campId,
        campeonatoRotulo: campId === campeonatoAtual.id ? campeonatoAtual.rotuloEdicao : undefined,
      });
    } else if ((pag.status === 'pendente' || pag.status === 'atrasado') && pag.valor > 0) {
      const isAtrasado =
        pag.status === 'atrasado' ||
        (Boolean(pag.dataVencimento) && pag.dataVencimento < today);
      aReceber.push({
        id: `rec_pag_${pag.id}`,
        sourceType: 'pagamento',
        sourceId: pag.id,
        associadoId: pag.associadoId,
        associadoNome: assocNome,
        tipo: pag.tipo,
        referencia: pag.referencia,
        valor: pag.valor,
        status: isAtrasado ? 'atrasado' : 'pendente',
        dataVencimento: normalizeIsoDate(pag.dataVencimento, today),
        competenciaId: pag.competenciaId,
        campeonatoId: pag.campeonatoId,
      });
    }
  }

  // Participações mensais deduplicadas contra Pagamento
  for (const part of participacoesMensais) {
    const key = `${part.competenciaId}:${part.associadoId}`;
    if (seenMensalidadeKeys.has(key)) continue;
    const comp = compMap.get(part.competenciaId);
    const assoc = assocMap.get(part.associadoId);
    if (!comp || !assoc) continue;

    seenMensalidadeKeys.add(key);

    if (part.status === 'pago' && comp.valorMensal > 0) {
      autoEntradas.push({
        id: `auto_part_${part.id}`,
        sourceType: 'participacao',
        sourceId: part.id,
        tipo: 'entrada',
        valor: comp.valorMensal,
        data: normalizeIsoDate(part.dataPagamento, '2026-12-05'),
        categoria: 'Mensalidade',
        descricao: `Mensalidade ${comp.mesAno}`,
        formaPagamento: normalizeForma(part.formaPagamento),
        associadoId: part.associadoId,
        associadoNome: assoc.nome,
      });
    } else if (
      (part.status === 'pendente' || part.status === 'participando') &&
      comp.valorMensal > 0 &&
      assoc.ehAssociadoOficial &&
      assoc.status === 'ativo'
    ) {
      aReceber.push({
        id: `rec_part_${part.id}`,
        sourceType: 'participacao',
        sourceId: part.id,
        associadoId: part.associadoId,
        associadoNome: assoc.nome,
        tipo: 'mensalidade',
        referencia: `Mensalidade ${comp.mesAno}`,
        valor: comp.valorMensal,
        status: 'pendente',
        dataVencimento: today,
        competenciaId: comp.id,
      });
    }
  }

  // Garante associados oficiais ativos sem registro na competência ativa em A receber
  const compAtiva = competencias.find((c) => c.ativa) || competencias[0];
  if (compAtiva && compAtiva.valorMensal > 0) {
    for (const assoc of associados) {
      if (!assoc.ehAssociadoOficial || assoc.status !== 'ativo' || assoc.aprovado === false) {
        continue;
      }
      const key = `${compAtiva.id}:${assoc.id}`;
      if (seenMensalidadeKeys.has(key)) continue;
      seenMensalidadeKeys.add(key);
      aReceber.push({
        id: `rec_comp_${compAtiva.id}_${assoc.id}`,
        sourceType: 'participacao',
        sourceId: `part_${compAtiva.id}_${assoc.id}`,
        associadoId: assoc.id,
        associadoNome: assoc.nome,
        tipo: 'mensalidade',
        referencia: `Mensalidade ${compAtiva.mesAno}`,
        valor: compAtiva.valorMensal,
        status: 'pendente',
        dataVencimento: today,
        competenciaId: compAtiva.id,
      });
    }
  }

  // Multas da Comissão Disciplinar (sem duplicar registros já lançados em pagamentos)
  for (const proc of disciplinaProcessos) {
    if (!isMultaDisciplinarAtiva(proc) || !proc.valorMulta) continue;
    const expectedPagId = proc.pagamentoMultaId || `pag-multa-${proc.id}`;
    if (seenPagamentoIds.has(expectedPagId)) continue;

    const assoc = assocMap.get(proc.associadoId);
    const assocNome = assoc?.apelido || assoc?.nome || 'Atleta';
    const refLabel = `Multa disciplinar (${formatDataBR(proc.dataIso)})`;

    if (proc.statusMulta === 'pago') {
      autoEntradas.push({
        id: `auto_multa_${proc.id}`,
        sourceType: 'multa',
        sourceId: proc.id,
        tipo: 'entrada',
        valor: proc.valorMulta,
        data: normalizeIsoDate(proc.dataPagamentoMulta || proc.dataIso, today),
        categoria: 'Multa disciplinar',
        descricao: refLabel,
        formaPagamento: normalizeForma(proc.formaPagamentoMulta),
        associadoId: proc.associadoId,
        associadoNome: assocNome,
      });
    } else {
      aReceber.push({
        id: `rec_multa_${proc.id}`,
        sourceType: 'multa',
        sourceId: proc.id,
        associadoId: proc.associadoId,
        associadoNome: assocNome,
        tipo: 'multa_disciplinar',
        referencia: refLabel,
        valor: proc.valorMulta,
        status: proc.dataIso < today ? 'atrasado' : 'pendente',
        dataVencimento: normalizeIsoDate(proc.dataIso, today),
      });
    }
  }

  const entradasAssociadosPorMes: Record<string, number> = {};
  const entradasAssociadosPorCampeonato: Record<string, number> = {};
  let totalEntradasAssociados = 0;

  for (const item of autoEntradas) {
    totalEntradasAssociados += item.valor;
    const mes = item.data.slice(0, 7);
    entradasAssociadosPorMes[mes] = (entradasAssociadosPorMes[mes] || 0) + item.valor;
    if (item.campeonatoId) {
      entradasAssociadosPorCampeonato[item.campeonatoId] =
        (entradasAssociadosPorCampeonato[item.campeonatoId] || 0) + item.valor;
    }
  }

  const totalAReceber = aReceber.reduce((acc, r) => acc + r.valor, 0);

  return {
    autoEntradas: autoEntradas.sort((a, b) => b.data.localeCompare(a.data)),
    aReceber: aReceber.sort((a, b) => a.associadoNome.localeCompare(b.associadoNome)),
    resumoPublico: {
      totalEntradasAssociados,
      entradasAssociadosPorMes,
      entradasAssociadosPorCampeonato,
      totalAReceber,
      qtdAReceber: aReceber.length,
    },
  };
}

export function getEfeitoCaixaMovimento(m: Pick<FinanceiroMovimento, 'tipo' | 'estornoTipoOriginal' | 'valor'>): number {
  if (m.tipo === 'entrada') return m.valor;
  if (m.tipo === 'saida') return -m.valor;
  // estorno: inverte a operação original
  return m.estornoTipoOriginal === 'saida' ? m.valor : -m.valor;
}

export function calcularFluxoCaixaExtrato(params: {
  financeiroConfig: FinanceiroConfig;
  financeiroMovimentos: FinanceiroMovimento[];
  autoEntradas: AutoEntradaAssociado[];
  resumoPublico?: FinanceiroResumoPublico;
  canSeePersonalNames: boolean;
}): {
  caixaAtual: number;
  totalEntradasGeral: number;
  totalSaidasGeral: number;
  extratoOrdenado: ExtratoItem[];
  estornadosIds: Set<string>;
} {
  const {
    financeiroConfig,
    financeiroMovimentos,
    autoEntradas,
    resumoPublico,
    canSeePersonalNames,
  } = params;

  const estornadosIds = new Set<string>();
  for (const m of financeiroMovimentos) {
    if (m.tipo === 'estorno' && m.estornoDe) {
      estornadosIds.add(m.estornoDe);
    }
  }

  const rawItems: Array<Omit<ExtratoItem, 'saldoApos'>> = [];

  if (canSeePersonalNames || autoEntradas.length > 0) {
    for (const ae of autoEntradas) {
      rawItems.push({
        id: ae.id,
        origem: canSeePersonalNames ? 'automatico_associado' : 'resumo_anonimizado',
        tipo: 'entrada',
        valor: ae.valor,
        efeitoCaixa: ae.valor,
        data: ae.data,
        categoria: ae.categoria,
        descricao: canSeePersonalNames
          ? `${ae.descricao} · ${ae.associadoNome}`
          : `${ae.categoria} de associado (anonimizado)`,
        formaPagamento: ae.formaPagamento,
        quemPagou: canSeePersonalNames ? ae.associadoNome : undefined,
        campeonatoId: ae.campeonatoId,
        campeonatoRotulo: ae.campeonatoRotulo,
        criadoPorNome: 'Sistema (Pagamento Confirmado)',
        criadoEm: `${ae.data}T12:00:00.000Z`,
      });
    }
  } else if (resumoPublico && resumoPublico.totalEntradasAssociados > 0) {
    const mesesEntries = Object.entries(resumoPublico.entradasAssociadosPorMes);
    if (mesesEntries.length > 0) {
      for (const [mes, total] of mesesEntries) {
        if (total <= 0) continue;
        rawItems.push({
          id: `pub_assoc_${mes}`,
          origem: 'resumo_anonimizado',
          tipo: 'entrada',
          valor: total,
          efeitoCaixa: total,
          data: `${mes}-05`,
          categoria: 'Mensalidade / Inscrições',
          descricao: `Arrecadação consolidada de associados (${formatMesAnoLabel(mes)})`,
          formaPagamento: 'Pix',
          criadoPorNome: 'Tesouraria',
          criadoEm: `${mes}-05T12:00:00.000Z`,
        });
      }
    } else {
      rawItems.push({
        id: 'pub_assoc_total',
        origem: 'resumo_anonimizado',
        tipo: 'entrada',
        valor: resumoPublico.totalEntradasAssociados,
        efeitoCaixa: resumoPublico.totalEntradasAssociados,
        data: financeiroConfig.saldoInicialData || getTodayIsoLocal(),
        categoria: 'Mensalidade / Inscrições',
        descricao: 'Arrecadação consolidada de associados',
        formaPagamento: 'Pix',
        criadoPorNome: 'Tesouraria',
        criadoEm: `${financeiroConfig.saldoInicialData || getTodayIsoLocal()}T12:00:00.000Z`,
      });
    }
  }

  for (const m of financeiroMovimentos) {
    const efeito = getEfeitoCaixaMovimento(m);
    rawItems.push({
      id: m.id,
      origem: 'movimento_manual',
      tipo: m.tipo,
      estornoTipoOriginal: m.estornoTipoOriginal,
      valor: m.valor,
      efeitoCaixa: efeito,
      data: m.data,
      categoria: m.categoria,
      descricao: m.descricao,
      formaPagamento: m.formaPagamento,
      quemPagou: canSeePersonalNames ? m.quemPagou : undefined,
      campeonatoId: m.campeonatoId,
      campeonatoRotulo: m.campeonatoRotulo,
      criadoPorNome: m.criadoPorNome,
      criadoEm: m.criadoEm,
      comprovanteDataUrl: m.comprovanteDataUrl,
      estornoDe: m.estornoDe,
      motivoEstorno: m.motivoEstorno,
      jaEstornado: estornadosIds.has(m.id),
    });
  }

  // Ordena cronologicamente do mais antigo para o mais novo para calcular saldo acumulado
  const oldestFirst = [...rawItems].sort((a, b) => {
    const byDate = a.data.localeCompare(b.data);
    if (byDate !== 0) return byDate;
    return a.criadoEm.localeCompare(b.criadoEm);
  });

  let saldoCorrente = financeiroConfig.saldoInicial || 0;
  let totalEntradasGeral = 0;
  let totalSaidasGeral = 0;

  const comSaldo: ExtratoItem[] = oldestFirst.map((item) => {
    saldoCorrente += item.efeitoCaixa;
    if (item.efeitoCaixa > 0) {
      totalEntradasGeral += item.efeitoCaixa;
    } else if (item.efeitoCaixa < 0) {
      totalSaidasGeral += Math.abs(item.efeitoCaixa);
    }
    return {
      ...item,
      saldoApos: saldoCorrente,
    };
  });

  const extratoOrdenado = [...comSaldo].reverse();

  return {
    caixaAtual: saldoCorrente,
    totalEntradasGeral,
    totalSaidasGeral,
    extratoOrdenado,
    estornadosIds,
  };
}

export function exportFinanceiroCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (v: string | number) => {
    const str = String(v ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvContent = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function comprimirComprovanteBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 680;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        if (dataUrl.length > 420000) {
          resolve(canvas.toDataURL('image/jpeg', 0.45));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error('Falha ao carregar imagem do comprovante'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export interface PrestacaoContasPayload {
  periodoLabel: string;
  presidente: string;
  caixaAtual: number;
  saldoInicial: number;
  totalEntradas: number;
  totalSaidas: number;
  saldoPeriodo: number;
  totalAReceber: number;
  gastosPorCategoria: Array<{ categoria: string; total: number }>;
  ultimosLancamentos: Array<{
    data: string;
    tipoLabel: string;
    descricao: string;
    valor: number;
  }>;
}

export function buildPrestacaoContasWhatsApp(payload: PrestacaoContasPayload): string {
  const cats =
    payload.gastosPorCategoria.length > 0
      ? payload.gastosPorCategoria
          .slice(0, 8)
          .map((c) => `• ${c.categoria}: ${formatBRL(c.total)}`)
          .join('\n')
      : '• Nenhum gasto registrado no período.';

  return [
    `*PRESTAÇÃO DE CONTAS — BABA DA CHÁCARA*`,
    `Período: ${payload.periodoLabel}`,
    `Presidência: ${payload.presidente}`,
    ``,
    `*CAIXA ATUAL: ${formatBRL(payload.caixaAtual)}*`,
    `• Saldo inicial: ${formatBRL(payload.saldoInicial)}`,
    `• Entradas no período: ${formatBRL(payload.totalEntradas)}`,
    `• Saídas no período: ${formatBRL(payload.totalSaidas)}`,
    `• Saldo do período: ${formatBRL(payload.saldoPeriodo)}`,
    `• A receber (mensalidades/inscrições): ${formatBRL(payload.totalAReceber)}`,
    ``,
    `*Gastos por categoria:*`,
    cats,
    ``,
    `_Clube sem dívidas futuras — compras 100% à vista._`,
  ].join('\n');
}

export async function gerarPrestacaoContasPNG(
  payload: PrestacaoContasPayload
): Promise<{ shared: boolean; downloaded: boolean }> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { shared: false, downloaded: false };

  const grad = ctx.createLinearGradient(0, 0, 0, 1350);
  grad.addColorStop(0, '#071716');
  grad.addColorStop(1, '#0C2422');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  ctx.fillStyle = '#A3E635';
  ctx.fillRect(72, 72, 10, 86);

  ctx.fillStyle = '#A3E635';
  ctx.font = '700 26px "Outfit", sans-serif';
  ctx.fillText('BABA DA CHÁCARA · PRESTAÇÃO DE CONTAS', 102, 108);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Período: ${payload.periodoLabel} · Presidência: ${payload.presidente}`, 102, 146);

  // Big CAIXA ATUAL card
  ctx.fillStyle = '#112E2B';
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(72, 198, 936, 200, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('CAIXA ATUAL DISPONÍVEL', 112, 254);

  ctx.fillStyle = '#A3E635';
  ctx.font = '800 76px "Outfit", sans-serif';
  ctx.fillText(formatBRL(payload.caixaAtual), 112, 344);

  // Three summary boxes
  const boxes = [
    { label: 'ENTRADAS', val: formatBRL(payload.totalEntradas), color: '#4ADE80' },
    { label: 'SAÍDAS', val: formatBRL(payload.totalSaidas), color: '#F87171' },
    { label: 'A RECEBER', val: formatBRL(payload.totalAReceber), color: '#FBBF24' },
  ];
  boxes.forEach((b, i) => {
    const x = 72 + i * 320;
    ctx.fillStyle = '#0B2220';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, 428, 296, 130, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(b.label, x + 24, 472);

    ctx.fillStyle = b.color;
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.fillText(b.val, x + 24, 524);
  });

  // Gastos por categoria
  ctx.fillStyle = '#A3E635';
  ctx.font = '700 24px "Outfit", sans-serif';
  ctx.fillText('GASTOS POR CATEGORIA', 72, 622);

  let y = 668;
  if (payload.gastosPorCategoria.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Nenhuma saída registrada no período.', 72, y);
    y += 40;
  } else {
    payload.gastosPorCategoria.slice(0, 7).forEach((cat) => {
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 23px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`• ${cat.categoria}`, 72, y);
      ctx.fillStyle = '#F87171';
      ctx.textAlign = 'right';
      ctx.fillText(formatBRL(cat.total), 1008, y);
      ctx.textAlign = 'left';
      y += 42;
    });
  }

  y += 26;
  ctx.fillStyle = '#A3E635';
  ctx.font = '700 24px "Outfit", sans-serif';
  ctx.fillText('ÚLTIMOS LANÇAMENTOS', 72, y);
  y += 44;

  payload.ultimosLancamentos.slice(0, 6).forEach((item) => {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillText(formatDataBR(item.data), 72, y);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(item.descricao.slice(0, 44), 220, y);
    ctx.fillStyle = item.tipoLabel === 'Saída' ? '#F87171' : '#4ADE80';
    ctx.textAlign = 'right';
    ctx.fillText(formatBRL(item.valor), 1008, y);
    ctx.textAlign = 'left';
    y += 38;
  });

  ctx.fillStyle = '#64748B';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Regra do clube: gestão 100% à vista · Gerado em ${formatDataBR(getTodayIsoLocal())}`,
    72,
    1290
  );

  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return { shared: false, downloaded: false };

  const filename = `prestacao_contas_baba_chacara_${getTodayIsoLocal()}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: 'Prestação de Contas — Baba da Chácara',
        text: `Caixa atual: ${formatBRL(payload.caixaAtual)} (${payload.periodoLabel})`,
        files: [file],
      });
      return { shared: true, downloaded: false };
    } catch {
      // fallback download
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

export function imprimirPrestacaoContasPDF(payload: PrestacaoContasPayload): void {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rowsCats = payload.gastosPorCategoria
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.categoria)}</td><td style="text-align:right;color:#b91c1c;font-weight:700">${escapeHtml(formatBRL(c.total))}</td></tr>`
    )
    .join('');

  const rowsLanc = payload.ultimosLancamentos
    .map(
      (l) =>
        `<tr><td>${escapeHtml(formatDataBR(l.data))}</td><td>${escapeHtml(l.tipoLabel)}</td><td>${escapeHtml(l.descricao)}</td><td style="text-align:right;font-weight:700">${escapeHtml(formatBRL(l.valor))}</td></tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Prestação de Contas — Baba da Chácara</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; padding: 28px; max-width: 820px; margin: 0 auto; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .sub { color: #475569; font-size: 12px; margin-bottom: 18px; }
  .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
  .card .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; }
  .card .val { font-size: 16px; font-weight: 800; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 18px; font-size: 12px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 6px; text-align: left; }
  th { background: #f8fafc; font-weight: 700; }
</style>
</head>
<body>
  <h1>Baba da Chácara — Prestação de Contas</h1>
  <div class="sub">Período: ${escapeHtml(payload.periodoLabel)} · Presidência: ${escapeHtml(payload.presidente)} · Emitido em ${escapeHtml(formatDataBR(getTodayIsoLocal()))}</div>
  <div class="cards">
    <div class="card"><div class="lbl">Caixa Atual</div><div class="val">${escapeHtml(formatBRL(payload.caixaAtual))}</div></div>
    <div class="card"><div class="lbl">Entradas</div><div class="val" style="color:#15803d">${escapeHtml(formatBRL(payload.totalEntradas))}</div></div>
    <div class="card"><div class="lbl">Saídas</div><div class="val" style="color:#b91c1c">${escapeHtml(formatBRL(payload.totalSaidas))}</div></div>
    <div class="card"><div class="lbl">A Receber</div><div class="val" style="color:#b45309">${escapeHtml(formatBRL(payload.totalAReceber))}</div></div>
  </div>
  <h3>Gastos por Categoria</h3>
  <table><thead><tr><th>Categoria</th><th style="text-align:right">Total</th></tr></thead><tbody>${rowsCats || '<tr><td colspan="2">Sem saídas no período</td></tr>'}</tbody></table>
  <h3>Extrato Resumido</h3>
  <table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th style="text-align:right">Valor</th></tr></thead><tbody>${rowsLanc || '<tr><td colspan="4">Sem lançamentos no período</td></tr>'}</tbody></table>
  <p style="font-size:11px;color:#64748b">Regra do clube: não existem dívidas futuras nem contas a pagar; todos os gastos são quitados à vista.</p>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);
}
