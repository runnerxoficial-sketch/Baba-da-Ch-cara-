import {
  DecisaoMultaComissao,
  DecisaoSuspensaoComissao,
  ProcessoDisciplinarAnual,
  ResultadoDisciplinarComissao,
  TipoOcorrenciaDisciplinar,
} from '../types/club';
import { formatBRL, formatDataBR } from './financeiroHelpers';

export const TIPO_OCORRENCIA_LABEL: Record<TipoOcorrenciaDisciplinar, string> = {
  cartao_vermelho: 'Cartão vermelho',
  falta_grave: 'Falta grave / Agressão',
  desrespeito_arbitro: 'Desrespeito ao árbitro / Direção',
  conduta_antidesportiva: 'Conduta antidesportiva',
  outro: 'Outro motivo',
};

export interface AnaliseRegulamentoResult {
  baseEncontrada: boolean;
  dispositivoRegulamentar: string;
  trechoRegra: string;
  explicacaoAplicacao: string;
  haDuvidaParaComissao: boolean;
  ressalvaComissao: string;
}

export function inferirDecisoesProcesso(proc: ProcessoDisciplinarAnual): {
  resultadoDisciplinar: ResultadoDisciplinarComissao;
  decisaoMulta: DecisaoMultaComissao;
  suspensaoDecisao: DecisaoSuspensaoComissao;
} {
  const resultadoDisciplinar: ResultadoDisciplinarComissao =
    proc.resultadoDisciplinar ||
    (proc.status === 'absolvido'
      ? 'absolvido'
      : proc.suspensaoBabas === 0 &&
        /advert[êe]ncia/i.test(proc.decisaoComissao || '')
      ? 'advertencia'
      : 'responsavel');

  const decisaoMulta: DecisaoMultaComissao =
    proc.decisaoMulta ||
    (proc.statusMulta === 'dispensada'
      ? 'dispensada'
      : proc.geraMulta && (proc.valorMulta || 0) > 0 && proc.statusMulta !== 'isento'
      ? 'aplicada'
      : 'nao_aplicada');

  const suspensaoDecisao: DecisaoSuspensaoComissao =
    proc.suspensaoDecisao ||
    (proc.suspensaoBabas > 0 && proc.suspensaoStatus !== 'isenta'
      ? 'aplicada'
      : 'nao_aplicada');

  return { resultadoDisciplinar, decisaoMulta, suspensaoDecisao };
}

export function formatDataHoraBR(iso?: string): string {
  if (!iso) return formatDataBR(new Date().toISOString().slice(0, 10));
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return formatDataBR(iso.slice(0, 10));
  const dia = String(dt.getDate()).padStart(2, '0');
  const mes = String(dt.getMonth() + 1).padStart(2, '0');
  const ano = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${dia}/${mes}/${ano} às ${hh}:${mm}`;
}

export function getResultadoLabel(res: ResultadoDisciplinarComissao): string {
  if (res === 'absolvido') return 'Jogador absolvido';
  if (res === 'advertencia') return 'Advertência oficial';
  return 'Jogador considerado responsável pela infração';
}

export function getMultaDecisaoLabel(
  decisaoMulta: DecisaoMultaComissao,
  valorMulta?: number
): string {
  if (decisaoMulta === 'aplicada' && (valorMulta || 0) > 0) {
    return `Multa aplicada (${formatBRL(valorMulta || 0)})`;
  }
  if (decisaoMulta === 'dispensada') {
    return 'Multa dispensada pela Comissão';
  }
  return 'Multa não aplicada (isento)';
}

export function buildComunicadoOficialDisciplinar(params: {
  processo: ProcessoDisciplinarAnual;
  atletaNome: string;
  analise?: Partial<AnaliseRegulamentoResult>;
}): string {
  const { processo, atletaNome, analise } = params;
  const { resultadoDisciplinar, decisaoMulta, suspensaoDecisao } =
    inferirDecisoesProcesso(processo);

  const dataOcorrencia = formatDataBR(processo.dataIso);
  const origemLabel = processo.origem === 'baba' ? 'Baba de Sábado' : 'Campeonato';
  const tipoLabel = TIPO_OCORRENCIA_LABEL[processo.tipoOcorrencia] || 'Ocorrência disciplinar';

  let linhaResultado = '';
  if (resultadoDisciplinar === 'absolvido') {
    linhaResultado =
      'Jogador absolvido da infração disciplinar analisada pela Comissão.';
  } else if (resultadoDisciplinar === 'advertencia') {
    linhaResultado =
      'Aplicada advertência oficial ao jogador pela Comissão Disciplinar.';
  } else {
    linhaResultado =
      'Jogador considerado responsável pela infração disciplinar analisada pela Comissão.';
  }

  let linhaMulta = '';
  if (decisaoMulta === 'aplicada' && (processo.valorMulta || 0) > 0) {
    const sufixoPagamento =
      processo.statusMulta === 'pago'
        ? ' (já quitada no Financeiro)'
        : ' (com cobrança registrada no Financeiro)';
    linhaMulta = `Aplicada multa no valor de ${formatBRL(
      processo.valorMulta || 0
    )}, por decisão expressa da Comissão${sufixoPagamento}.`;
  } else if (decisaoMulta === 'dispensada') {
    linhaMulta =
      'Multa dispensada pela Comissão (sem geração de cobrança no Financeiro).';
  } else {
    linhaMulta =
      'Multa não aplicada (jogador isento de cobrança financeira).';
  }

  let linhaSuspensao = '';
  if (suspensaoDecisao === 'aplicada' && processo.suspensaoBabas > 0) {
    const unidade = processo.suspensaoBabas === 1 ? 'baba/jogo' : 'babas/jogos';
    const statusLabel =
      processo.suspensaoStatus === 'cumprida' ? ' (já cumprida)' : '';
    linhaSuspensao = `Aplicada suspensão de ${processo.suspensaoBabas} ${unidade}${statusLabel}.`;
  } else if (suspensaoDecisao === 'dispensada') {
    linhaSuspensao = 'Suspensão dispensada pela Comissão.';
  } else {
    linhaSuspensao = 'Sem suspensão aplicada.';
  }

  const dispositivo =
    analise?.dispositivoRegulamentar?.trim() ||
    processo.dispositivoRegulamentar?.trim() ||
    '';
  const explicacao =
    analise?.explicacaoAplicacao?.trim() ||
    processo.fundamentacaoRegulamento?.trim() ||
    '';
  const trechoRegra = analise?.trechoRegra?.trim() || '';
  const ressalva =
    analise?.ressalvaComissao?.trim() ||
    processo.ressalvaComissao?.trim() ||
    '';
  const parecerComissao = processo.decisaoComissao?.trim() || '';

  const linhasFundamentacao: string[] = [];
  if (dispositivo) {
    linhasFundamentacao.push(`• Regra identificada: ${dispositivo}`);
  }
  if (trechoRegra) {
    linhasFundamentacao.push(`• Texto do regulamento: "${trechoRegra}"`);
  }
  if (explicacao) {
    linhasFundamentacao.push(`• Análise regulamentar: ${explicacao}`);
  }
  if (parecerComissao) {
    linhasFundamentacao.push(`• Parecer da Comissão: ${parecerComissao}`);
  }
  if (ressalva) {
    linhasFundamentacao.push(`• Ressalva para registro: ${ressalva}`);
  }
  if (linhasFundamentacao.length === 0) {
    linhasFundamentacao.push(
      '• Análise realizada com base no Regulamento Anual vigente do Baba da Chácara.'
    );
  }

  const autorJulgamento = processo.decididoPor?.trim() || 'Comissão Disciplinar';
  const dataJulgamento = formatDataHoraBR(processo.decididoEm);

  return [
    'COMUNICADO OFICIAL — COMISSÃO DISCIPLINAR',
    '',
    `Jogador: ${atletaNome}`,
    `Ocorrência: ${dataOcorrencia} (${origemLabel} · ${tipoLabel})`,
    `Relato registrado: ${processo.descricao}`,
    '',
    `Decisão disciplinar: ${linhaResultado}`,
    `Suspensão: ${linhaSuspensao}`,
    `Decisão financeira: ${linhaMulta}`,
    '',
    'Fundamentação:',
    ...linhasFundamentacao,
    '',
    `Julgamento registrado por: ${autorJulgamento}`,
    `Data da decisão: ${dataJulgamento}`,
    '',
    'Baba da Chácara',
    'Comissão Disciplinar.',
  ].join('\n');
}
