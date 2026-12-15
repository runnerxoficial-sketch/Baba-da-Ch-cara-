import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Edit3,
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import {
  Associado,
  CalendarioEvento,
  CalendarioPresencaRegistro,
  Jogo,
  JogoEvento,
  NivelAcesso,
  RespostaPresenca,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
} from '../types/club';
import { obterPlacarEfetivoJogo, ordenarJogos } from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

interface CalendarioTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado?: Associado | null;
  eventos: CalendarioEvento[];
  associados: Associado[];
  jogos?: Jogo[];
  times?: TimeCampeonato[];
  eventosJogo?: JogoEvento[];
  sumulas?: SumulaJogo[];
  calendarioPresencas: CalendarioPresencaRegistro[];
  presencaPrazos?: Record<string, VotacaoPrazoConfig>;
  annualSuspendedPlayers?: Array<{
    associado: Associado;
    suspensaoBabas: number;
    motivo: string;
  }>;
  onUpdatePresencaPrazo?: (dataIso: string, next: VotacaoPrazoConfig) => void;
  onUpsertEvento: (dataIso: string, payload: Omit<CalendarioEvento, 'id'>) => void;
  onDeleteEvento: (id: string) => void;
  onRegistrarPresencaData: (
    dataIso: string,
    associadoId: string,
    resposta: RespostaPresenca
  ) => void;
}

const MESES_NOMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const CAMP_DATES_2026 = new Set(['2026-12-05', '2026-12-12', '2026-12-19']);

const TIPO_LABEL: Record<CalendarioEvento['tipo'], { text: string; cls: string }> = {
  rodada: {
    text: 'Rodada Oficial',
    cls: 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]',
  },
  final: {
    text: 'Grande Final',
    cls: 'bg-amber-400/20 text-amber-600 dark:text-amber-300',
  },
  baba_normal: {
    text: 'Baba',
    cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  },
  evento: {
    text: 'Evento Clube',
    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
};

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatBrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

function getWeekdayName(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  const full = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  return full[dt.getDay()] || '';
}

export function CalendarioTab({
  nivelAcesso,
  loggedAssociado = null,
  eventos,
  associados,
  jogos = [],
  times = [],
  eventosJogo = [],
  sumulas = [],
  calendarioPresencas,
  presencaPrazos = {},
  annualSuspendedPlayers = [],
  onUpdatePresencaPrazo,
  onUpsertEvento,
  onDeleteEvento,
  onRegistrarPresencaData,
}: CalendarioTabProps) {
  const isDirecao = nivelAcesso === 'direcao';

  // Inicia em Dezembro/2026 (mês do 12º Campeonato)
  const [ano, setAno] = useState<number>(2026);
  const [mesIndex, setMesIndex] = useState<number>(11); // 0..11 (11 = Dezembro)
  const [selectedIso, setSelectedIso] = useState<string>('2026-12-05');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const prazoPresencaAtual: VotacaoPrazoConfig = presencaPrazos[selectedIso] ?? {
    encerraEm: null,
    encerrada: false,
  };
  const statusPrazoPresenca = getStatusPrazoVotacao(prazoPresencaAtual, nowMs);

  // Edição da data selecionada pela Diretoria
  const [editingSelected, setEditingSelected] = useState(false);
  const [tituloDraft, setTituloDraft] = useState('');
  const [tipoDraft, setTipoDraft] = useState<CalendarioEvento['tipo']>('baba_normal');
  const [horarioDraft, setHorarioDraft] = useState('16:00');
  const [campoDraft, setCampoDraft] = useState('Chácara Alegria');
  const [descricaoDraft, setDescricaoDraft] = useState('');

  // Presença no calendário
  const [buscaPresenca, setBuscaPresenca] = useState('');
  const [copiedWhats, setCopiedWhats] = useState(false);
  const [quickPlayerId, setQuickPlayerId] = useState('');

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);

  const jogosDoDia = useMemo(
    () => ordenarJogos(jogos).filter((j) => j.dataIso === selectedIso),
    [jogos, selectedIso]
  );

  const eventosPorData = useMemo(() => {
    const map = new Map<string, CalendarioEvento>();
    eventos.forEach((ev) => map.set(ev.dataIso, ev));
    return map;
  }, [eventos]);

  // Monta grade mensal + marca automaticamente todos os sábados do ano como "Baba"
  const monthDays = useMemo(() => {
    const firstDay = new Date(ano, mesIndex, 1).getDay(); // 0..6
    const daysInMonth = new Date(ano, mesIndex + 1, 0).getDate();

    const cells: Array<{
      day: number | null;
      iso: string;
      isSaturday: boolean;
      isCampDate: boolean;
      customEvent?: CalendarioEvento;
      effectiveEvent?: {
        titulo: string;
        tipo: CalendarioEvento['tipo'];
        campoLocal: string;
        horario: string;
        descricao: string;
        isAutoBaba: boolean;
      };
    }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({
        day: null,
        iso: `empty-start-${i}`,
        isSaturday: false,
        isCampDate: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIsoDate(ano, mesIndex, d);
      const dt = new Date(ano, mesIndex, d);
      const isSaturday = dt.getDay() === 6;
      const customEvent = eventosPorData.get(iso);
      const isCampDate = CAMP_DATES_2026.has(iso);

      const effectiveEvent = customEvent
        ? {
            titulo: customEvent.titulo,
            tipo: customEvent.tipo,
            campoLocal: customEvent.campoLocal,
            horario: customEvent.horario,
            descricao: customEvent.descricao,
            isAutoBaba: false,
          }
        : isSaturday
        ? {
            titulo: 'Baba',
            tipo: 'baba_normal' as const,
            campoLocal: 'Chácara Alegria',
            horario: '16:00',
            descricao: 'Baba semanal automático de sábado na associação.',
            isAutoBaba: true,
          }
        : undefined;

      cells.push({
        day: d,
        iso,
        isSaturday,
        isCampDate,
        customEvent,
        effectiveEvent,
      });
    }

    return cells;
  }, [ano, mesIndex, eventosPorData]);

  // Lista de todos os sábados e eventos do mês selecionado
  const monthAgenda = useMemo(
    () => monthDays.filter((c) => c.day !== null && c.effectiveEvent),
    [monthDays]
  );

  // Detalhes do dia selecionado
  const selectedDayInfo = useMemo(() => {
    const [yStr, mStr, dStr] = selectedIso.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    const dt = y && m && d ? new Date(y, m - 1, d) : null;
    const isSaturday = dt ? dt.getDay() === 6 : false;
    const customEvent = eventosPorData.get(selectedIso);
    const isCampDate = CAMP_DATES_2026.has(selectedIso);

    const effective = customEvent
      ? {
          titulo: customEvent.titulo,
          tipo: customEvent.tipo,
          campoLocal: customEvent.campoLocal,
          horario: customEvent.horario,
          descricao: customEvent.descricao,
          isCustom: true,
        }
      : isSaturday
      ? {
          titulo: 'Baba',
          tipo: 'baba_normal' as const,
          campoLocal: 'Chácara Alegria',
          horario: '16:00',
          descricao: 'Baba semanal automático de sábado.',
          isCustom: false,
        }
      : null;

    return {
      iso: selectedIso,
      br: formatBrDate(selectedIso),
      dia: dStr || '--',
      mesNome: MESES_NOMES[(m || 1) - 1] || '',
      ano: yStr || String(ano),
      weekday: getWeekdayName(selectedIso),
      isSaturday,
      isCampDate,
      customEvent,
      effective,
    };
  }, [selectedIso, eventosPorData, ano]);

  // Presenças da data selecionada
  const presencasDataMap = useMemo(() => {
    const map = new Map<string, RespostaPresenca>();
    calendarioPresencas
      .filter((p) => p.dataIso === selectedIso)
      .forEach((p) => map.set(p.associadoId, p.resposta));
    return map;
  }, [calendarioPresencas, selectedIso]);

  const atletasAtivos = useMemo(() => {
    const q = buscaPresenca.trim().toLowerCase();
    return associados
      .filter((a) => a.status === 'ativo' && a.aprovado !== false)
      .filter((a) => {
        if (!q) return true;
        return a.nome.toLowerCase().includes(q) || a.apelido.toLowerCase().includes(q);
      })
      .sort(
        (a, b) =>
          Number(b.ehAssociadoOficial) - Number(a.ehAssociadoOficial) ||
          a.nome.localeCompare(b.nome)
      );
  }, [associados, buscaPresenca]);

  const presencaResumo = useMemo(() => {
    let vou = 0;
    let talvez = 0;
    let naoVou = 0;
    let goleiros = 0;
    associados.forEach((a) => {
      const resp = presencasDataMap.get(a.id);
      if (resp === 'vou') {
        vou++;
        if (a.ehGoleiro) goleiros++;
      } else if (resp === 'talvez') talvez++;
      else if (resp === 'nao_vou') naoVou++;
    });
    return { vou, talvez, naoVou, goleiros };
  }, [associados, presencasDataMap]);

  const selectDate = (iso: string) => {
    setSelectedIso(iso);
    setEditingSelected(false);
    const [yStr, mStr] = iso.split('-');
    const yNum = Number(yStr);
    const mNum = Number(mStr);
    if (yNum && mNum) {
      setAno(yNum);
      setMesIndex(mNum - 1);
    }
  };

  const handlePrevMonth = () => {
    if (mesIndex === 0) {
      setAno((prev) => prev - 1);
      setMesIndex(11);
    } else {
      setMesIndex((prev) => prev - 1);
    }
    setEditingSelected(false);
  };

  const handleNextMonth = () => {
    if (mesIndex === 11) {
      setAno((prev) => prev + 1);
      setMesIndex(0);
    } else {
      setMesIndex((prev) => prev + 1);
    }
    setEditingSelected(false);
  };

  const openEditorForSelected = () => {
    const eff = selectedDayInfo.effective;
    setTituloDraft(eff?.titulo || (selectedDayInfo.isSaturday ? 'Baba' : 'Evento Extra'));
    setTipoDraft(eff?.tipo || (selectedDayInfo.isSaturday ? 'baba_normal' : 'evento'));
    setHorarioDraft(eff?.horario || '16:00');
    setCampoDraft(eff?.campoLocal || 'Chácara Alegria');
    setDescricaoDraft(eff?.descricao || '');
    setEditingSelected(true);
  };

  const handleSaveDateEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirecao) return;
    const rotuloData = `${formatBrDate(selectedIso)} (${selectedDayInfo.weekday})`;
    onUpsertEvento(selectedIso, {
      dataIso: selectedIso,
      rotuloData,
      horario: horarioDraft.trim() || '16:00',
      titulo: tituloDraft.trim() || (selectedDayInfo.isSaturday ? 'Baba' : 'Evento Baba da Chácara'),
      tipo: tipoDraft,
      campoLocal: campoDraft.trim() || 'Chácara Alegria',
      descricao: descricaoDraft.trim(),
    });
    setEditingSelected(false);
  };

  const handleCopyPresencaWhats = async () => {
    const confirmados = associados
      .filter((a) => presencasDataMap.get(a.id) === 'vou')
      .map((a) => `• ${a.apelido || a.nome}${a.ehGoleiro ? ' (G)' : ''}`);
    const titulo = selectedDayInfo.effective?.titulo || 'Baba';
    const local = selectedDayInfo.effective?.campoLocal || 'Chácara Alegria';
    const texto = `⚽ *BABA DA CHÁCARA — ${selectedDayInfo.br} (${selectedDayInfo.weekday})*\n📌 ${titulo} · ${local}\n✅ Confirmados (${confirmados.length}):\n${
      confirmados.length > 0 ? confirmados.join('\n') : 'Nenhuma confirmação registrada ainda.'
    }`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiedWhats(true);
      setTimeout(() => setCopiedWhats(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho Anual com Seletor de Ano, Mês e Atalhos do Campeonato */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Calendário Anual &amp; Presença</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Todos os sábados do ano marcados automaticamente como <strong>Baba</strong>. Datas do 12º Campeonato destacadas em <strong>05/12, 12/12 e 19/12/2026 (Chácara Alegria)</strong>.
            </p>
          </div>

          {/* Seletor de Ano */}
          <div className="flex items-center gap-1.5 self-start md:self-auto bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setAno((y) => y - 1)}
              aria-label="Ano anterior"
              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 font-display text-sm font-extrabold text-slate-900 dark:text-[#A3E635] tabular-nums">
              {ano}
            </span>
            <button
              type="button"
              onClick={() => setAno((y) => y + 1)}
              aria-label="Próximo ano"
              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra de 12 Meses do Ano */}
        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
          {MESES_CURTOS.map((label, idx) => {
            const active = mesIndex === idx;
            const hasHighlight = ano === 2026 && idx === 11;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setMesIndex(idx);
                  setEditingSelected(false);
                }}
                className={`min-h-[36px] px-2 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer relative ${
                  active
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716]/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{label}</span>
                {hasHighlight && (
                  <span
                    className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-[#071716]' : 'bg-[#A3E635]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Atalhos rápidos das datas do 12º Campeonato */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>12º Campeonato (Chácara Alegria):</span>
          </span>
          {[
            { iso: '2026-12-05', label: '05/12/2026 · 1ª Rodada' },
            { iso: '2026-12-12', label: '12/12/2026 · 2ª Rodada' },
            { iso: '2026-12-19', label: '19/12/2026 · 3ª Rod. + Final' },
          ].map((c) => (
            <button
              key={c.iso}
              type="button"
              onClick={() => selectDate(c.iso)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                selectedIso === c.iso
                  ? 'bg-[#A3E635] border-[#A3E635] text-[#071716]'
                  : 'bg-[#A3E635]/10 border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grade Mensal + Painel Detalhado do Dia / Presença */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
        {/* Calendário Mensal (Dia / Mês / Ano) */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Anterior</span>
            </button>

            <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {MESES_NOMES[mesIndex]} de {ano}
            </h2>

            <button
              type="button"
              onClick={handleNextMonth}
              className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span className="hidden sm:inline">Próximo</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {DIAS_SEMANA.map((d, i) => (
              <div
                key={d}
                className={`py-1.5 ${i === 6 ? 'text-[#65A30D] dark:text-[#A3E635]' : ''}`}
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthDays.map((cell) => {
              if (cell.day === null) {
                return <div key={cell.iso} className="min-h-[60px] sm:min-h-[72px]" />;
              }
              const isSelected = selectedIso === cell.iso;
              const vouCount = calendarioPresencas.filter(
                (p) => p.dataIso === cell.iso && p.resposta === 'vou'
              ).length;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => selectDate(cell.iso)}
                  className={`min-h-[60px] sm:min-h-[74px] p-1.5 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#A3E635] ring-2 ring-[#A3E635]/50 bg-[#A3E635]/15'
                      : cell.isCampDate
                      ? 'border-[#A3E635]/70 bg-[#A3E635]/10'
                      : cell.effectiveEvent
                      ? 'border-sky-500/30 bg-sky-500/5 dark:bg-[#071716]/75'
                      : 'border-slate-200 dark:border-emerald-900/40 bg-slate-50/70 dark:bg-[#071716]/40 hover:border-emerald-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-mono text-xs font-bold ${
                        cell.isCampDate || isSelected
                          ? 'text-[#65A30D] dark:text-[#A3E635]'
                          : cell.isSaturday
                          ? 'text-sky-600 dark:text-sky-300'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {String(cell.day).padStart(2, '0')}
                    </span>
                    {vouCount > 0 && (
                      <span className="px-1 rounded bg-[#A3E635] text-[#071716] font-mono text-[9px] font-extrabold">
                        {vouCount}
                      </span>
                    )}
                  </div>

                  {cell.effectiveEvent && (
                    <div className="w-full space-y-0.5">
                      <span
                        className={`block truncate text-[9px] sm:text-[10px] font-bold px-1 py-0.5 rounded ${
                          cell.isCampDate || cell.effectiveEvent.tipo === 'final'
                            ? 'bg-[#A3E635] text-[#071716]'
                            : cell.effectiveEvent.tipo === 'rodada'
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-[#A3E635]'
                            : cell.effectiveEvent.tipo === 'baba_normal'
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {cell.isCampDate
                          ? cell.iso === '2026-12-19'
                            ? 'Final/3ª'
                            : cell.iso === '2026-12-12'
                            ? '2ª Rod.'
                            : '1ª Rod.'
                          : cell.effectiveEvent.titulo}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Painel do Dia Selecionado (Edição pela Diretoria + Presença no Calendário) */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono font-bold text-[#65A30D] dark:text-[#A3E635]">
                Dia {selectedDayInfo.dia} · {selectedDayInfo.mesNome} de {selectedDayInfo.ano}
              </span>
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {selectedDayInfo.weekday} · {selectedDayInfo.br}
              </h3>
            </div>

            {isDirecao && (
              <button
                type="button"
                onClick={() =>
                  editingSelected ? setEditingSelected(false) : openEditorForSelected()
                }
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editingSelected ? 'Fechar' : 'Editar Data'}</span>
              </button>
            )}
          </div>

          {selectedDayInfo.isCampDate && (
            <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/50 text-xs font-bold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
              <Trophy className="w-4 h-4 shrink-0" />
              <span>Data oficial do 12º Campeonato · Chácara Alegria</span>
            </div>
          )}

          {jogosDoDia.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Confrontos do Dia ({jogosDoDia.length})
              </p>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {jogosDoDia.map((j) => {
                  const mand = teamMap.get(j.timeMandanteId);
                  const vis = teamMap.get(j.timeVisitanteId);
                  const semTimes = !j.timeMandanteId || !j.timeVisitanteId;
                  const placar = obterPlacarEfetivoJogo(j, eventosJogo, sumulas);
                  return (
                    <div
                      key={j.id}
                      className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200/80 dark:border-emerald-900/40 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                        {j.fase === 'final' ? 'FINAL' : `J${String(j.numeroJogo ?? '').padStart(2, '0')}`}
                        {j.horario ? ` · ${j.horario}` : ''}
                      </span>
                      {semTimes ? (
                        <span className="font-semibold text-[#65A30D] dark:text-[#A3E635] truncate">
                          {j.rotuloConfronto || '1º Colocado × 2º Colocado'}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0 justify-end">
                          <TeamEscudo team={mand} teamId={j.timeMandanteId} size="2xs" />
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {mand?.sigla || mand?.nomeTime || j.timeMandanteId}
                          </span>
                          <span className="font-mono font-extrabold text-[#65A30D] dark:text-[#A3E635] px-1 shrink-0">
                            {placar ? `${placar.mandante}×${placar.visitante}` : '×'}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {vis?.sigla || vis?.nomeTime || j.timeVisitanteId}
                          </span>
                          <TeamEscudo team={vis} teamId={j.timeVisitanteId} size="2xs" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(selectedDayInfo.isSaturday ||
            selectedDayInfo.effective?.tipo === 'baba_normal' ||
            selectedDayInfo.effective?.tipo === 'rodada' ||
            selectedDayInfo.effective?.tipo === 'final') &&
            annualSuspendedPlayers.length > 0 && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    Suspensos pela Comissão para o Próximo Baba ({annualSuspendedPlayers.length})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {annualSuspendedPlayers.map((item) => (
                    <span
                      key={item.associado.id}
                      className="px-2 py-0.5 rounded-lg bg-red-500/15 text-[11px] font-bold text-red-700 dark:text-red-200"
                    >
                      {item.associado.apelido || item.associado.nome} ({item.suspensaoBabas}{' '}
                      {item.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'})
                    </span>
                  ))}
                </div>
              </div>
            )}

          {/* Formulário de Edição de Qualquer Data (exclusivo Diretoria) */}
          {editingSelected && isDirecao ? (
            <form
              onSubmit={handleSaveDateEdit}
              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-[#A3E635]/40 space-y-3"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Título / Evento do Dia
                </label>
                <input
                  type="text"
                  required
                  value={tituloDraft}
                  onChange={(e) => setTituloDraft(e.target.value)}
                  placeholder="Ex.: Baba, 1ª Rodada, Confraternização..."
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Tipo
                  </label>
                  <select
                    value={tipoDraft}
                    onChange={(e) => setTipoDraft(e.target.value as CalendarioEvento['tipo'])}
                    className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="baba_normal">Baba</option>
                    <option value="rodada">Rodada Oficial</option>
                    <option value="final">Grande Final</option>
                    <option value="evento">Evento Clube</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Horário
                  </label>
                  <input
                    type="text"
                    value={horarioDraft}
                    onChange={(e) => setHorarioDraft(e.target.value)}
                    placeholder="16:00"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Campo / Local
                </label>
                <input
                  type="text"
                  value={campoDraft}
                  onChange={(e) => setCampoDraft(e.target.value)}
                  placeholder="Chácara Alegria / Chácara de Baia"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={descricaoDraft}
                  onChange={(e) => setDescricaoDraft(e.target.value)}
                  placeholder="Detalhes do dia, alteração de campo ou recado..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  Salvar Data
                </button>
                {selectedDayInfo.customEvent && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteEvento(selectedDayInfo.customEvent!.id);
                      setEditingSelected(false);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 text-red-500 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar padrão</span>
                  </button>
                )}
              </div>
            </form>
          ) : selectedDayInfo.effective ? (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    TIPO_LABEL[selectedDayInfo.effective.tipo].cls
                  }`}
                >
                  {TIPO_LABEL[selectedDayInfo.effective.tipo].text}
                </span>
                <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {selectedDayInfo.effective.titulo}
                </span>
              </div>
              {selectedDayInfo.effective.descricao && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedDayInfo.effective.descricao}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  {selectedDayInfo.effective.horario}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  {selectedDayInfo.effective.campoLocal}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/50 border border-dashed border-slate-200 dark:border-emerald-900/50 text-xs text-slate-500 dark:text-slate-400">
              Sem atividade cadastrada nesta data.{isDirecao ? ' Clique em "Editar Data" para adicionar um evento ou baba extra.' : ''}
            </div>
          )}

          {/* Presença no Calendário para a Data Selecionada */}
          <div className="pt-2 border-t border-slate-200 dark:border-emerald-900/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Presença de {selectedDayInfo.br}</span>
              </h4>
              {isDirecao && (
                <button
                  type="button"
                  onClick={handleCopyPresencaWhats}
                  className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  {copiedWhats ? <Check className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}
                  <span>{copiedWhats ? 'Copiado!' : 'Copiar WhatsApp'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40">
                <div className="font-display text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                  {presencaResumo.vou}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300">
                  Vou ({presencaResumo.goleiros}G)
                </div>
              </div>
              <div className="p-2 rounded-xl bg-amber-400/15 border border-amber-400/40">
                <div className="font-display text-lg font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                  {presencaResumo.talvez}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300">Talvez</div>
              </div>
              <div className="p-2 rounded-xl bg-red-500/10 border border-red-500/30">
                <div className="font-display text-lg font-extrabold text-red-500 tabular-nums">
                  {presencaResumo.naoVou}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300">Não vou</div>
              </div>
            </div>

            <VotacaoPrazoControls
              titulo={`Prazo de Confirmação — ${selectedDayInfo.br}`}
              prazo={prazoPresencaAtual}
              canEdit={isDirecao && Boolean(onUpdatePresencaPrazo)}
              canSeeVoteCount={isDirecao}
              voteCount={presencaResumo.vou + presencaResumo.talvez + presencaResumo.naoVou}
              onChangePrazo={(next) => onUpdatePresencaPrazo?.(selectedIso, next)}
            />

            {/* Marcação rápida para Associado identificado (somente próprio nome) ou Diretoria */}
            {nivelAcesso === 'associado' && loggedAssociado && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                {!statusPrazoPresenca.aberta ? (
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-300">
                    Confirmação de presença encerrada para esta data ({statusPrazoPresenca.texto}).
                  </p>
                ) : (
                  <>
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Marcar sua presença neste dia:{' '}
                      <span className="text-[#65A30D] dark:text-[#A3E635]">
                        {loggedAssociado.apelido || loggedAssociado.nome}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'vou', label: 'Vou ✓', cls: 'bg-[#A3E635] text-[#071716]' },
                          { id: 'talvez', label: 'Talvez ?', cls: 'bg-amber-400 text-slate-950' },
                          { id: 'nao_vou', label: 'Não vou ✗', cls: 'bg-red-500 text-white' },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.id}
                          type="button"
                          onClick={() =>
                            onRegistrarPresencaData(selectedIso, loggedAssociado.id, btn.id)
                          }
                          className={`min-h-[36px] rounded-xl text-[11px] font-bold cursor-pointer ${btn.cls}`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Lista consultiva (e editável pela Diretoria) */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={buscaPresenca}
                  onChange={(e) => setBuscaPresenca(e.target.value)}
                  placeholder="Consultar ou filtrar jogador..."
                  className="w-full min-h-[34px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="max-h-[230px] overflow-y-auto space-y-1.5 pr-1">
                {atletasAtivos.map((p) => {
                  const resp = presencasDataMap.get(p.id);
                  return (
                    <div
                      key={p.id}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {p.apelido || p.nome}
                          {p.ehGoleiro ? ' (G)' : ''}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {p.statusClinico === 'afastado_machucado'
                            ? 'Afastado / Machucado'
                            : p.ehAssociadoOficial
                            ? 'Associado Oficial'
                            : 'Visitante'}
                        </p>
                      </div>

                      {isDirecao ? (
                        <div className="flex items-center gap-1 shrink-0">
                          {(
                            [
                              { id: 'vou', label: 'V', cls: 'bg-[#A3E635] text-[#071716]' },
                              { id: 'talvez', label: 'T', cls: 'bg-amber-400 text-slate-950' },
                              { id: 'nao_vou', label: 'N', cls: 'bg-red-500 text-white' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onRegistrarPresencaData(selectedIso, p.id, opt.id)}
                              className={`w-7 h-7 rounded-lg text-[10px] font-bold cursor-pointer ${
                                resp === opt.id
                                  ? opt.cls
                                  : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-500'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            resp === 'vou'
                              ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                              : resp === 'talvez'
                              ? 'bg-amber-400/20 text-amber-600 dark:text-amber-300'
                              : resp === 'nao_vou'
                              ? 'bg-red-500/15 text-red-500'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {resp === 'vou'
                            ? 'Vou'
                            : resp === 'talvez'
                            ? 'Talvez'
                            : resp === 'nao_vou'
                            ? 'Não vou'
                            : 'Pendente'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Agenda resumida dos sábados e eventos do mês atual */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
          Agenda de {MESES_NOMES[mesIndex]} de {ano} ({monthAgenda.length} datas)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {monthAgenda.map((item) => {
            const eff = item.effectiveEvent!;
            const badge = TIPO_LABEL[eff.tipo];
            return (
              <button
                key={item.iso}
                type="button"
                onClick={() => selectDate(item.iso)}
                className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                  selectedIso === item.iso
                    ? 'border-[#A3E635] bg-[#A3E635]/10'
                    : 'border-slate-200 dark:border-emerald-900/50 bg-slate-50/70 dark:bg-[#071716]/60 hover:border-emerald-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                    {badge.text}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                    {formatBrDate(item.iso)} ({getWeekdayName(item.iso)})
                  </span>
                </div>
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {eff.titulo}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                    {eff.horario}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                    {eff.campoLocal}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
