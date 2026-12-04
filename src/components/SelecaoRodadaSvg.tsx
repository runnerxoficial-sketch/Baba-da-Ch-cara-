import { Award, Eye, Sparkles } from 'lucide-react';
import { Associado, RevelacaoRodada, TimeCampeonato } from '../types/club';
import { SelecaoJogadorSlot } from '../utils/tournamentEngine';

interface SelecaoRodadaSvgProps {
  rodada: number;
  jogadores: SelecaoJogadorSlot[];
  revelacao?: RevelacaoRodada | null;
  associados?: Associado[];
  times?: TimeCampeonato[];
  isYuri?: boolean;
  onSelectAssociado?: (associado: Associado) => void;
}

const SLOT_COORDS: Record<SelecaoJogadorSlot['setor'], Array<{ x: number; y: number }>> = {
  GOL: [{ x: 180, y: 405 }],
  ZAG: [
    { x: 105, y: 315 },
    { x: 255, y: 315 },
  ],
  MEI: [
    { x: 100, y: 205 },
    { x: 260, y: 205 },
  ],
  ATA: [
    { x: 112, y: 95 },
    { x: 248, y: 95 },
  ],
};

export function SelecaoRodadaSvg({
  rodada,
  jogadores,
  revelacao,
  associados = [],
  times = [],
  isYuri = false,
  onSelectAssociado,
}: SelecaoRodadaSvgProps) {
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const teamMap = new Map(times.map((t) => [t.id, t]));

  // Se houver revelação oficial da votação dos capitães, prioriza os eleitos
  const slotsOficiais: SelecaoJogadorSlot[] | null =
    revelacao?.revelada && revelacao.goleiroId && revelacao.linhaIds.length === 6
      ? (() => {
          const list: SelecaoJogadorSlot[] = [];
          const gol = assocMap.get(revelacao.goleiroId);
          if (gol) {
            const team = gol.timeId ? teamMap.get(gol.timeId) : undefined;
            list.push({
              associado: gol,
              setor: 'GOL',
              timeCor: team?.corPrimaria || '#F59E0B',
              timeNome: team?.nomeTime || 'Baba da Chácara',
              pontos: 10,
              gols: 0,
              assistencias: 0,
              votosCraque: 0,
            });
          }
          const setores: Array<SelecaoJogadorSlot['setor']> = [
            'ZAG',
            'ZAG',
            'MEI',
            'MEI',
            'ATA',
            'ATA',
          ];
          revelacao.linhaIds.slice(0, 6).forEach((id, idx) => {
            const player = assocMap.get(id);
            if (!player) return;
            const team = player.timeId ? teamMap.get(player.timeId) : undefined;
            list.push({
              associado: player,
              setor: setores[idx] || 'MEI',
              timeCor: team?.corPrimaria || '#A3E635',
              timeNome: team?.nomeTime || 'Baba da Chácara',
              pontos: 10,
              gols: 0,
              assistencias: 0,
              votosCraque: 0,
            });
          });
          return list;
        })()
      : null;

  const activeSlots = slotsOficiais ?? (isYuri ? jogadores : []);

  const melhorJogador = revelacao?.revelada
    ? assocMap.get(revelacao.melhorJogadorId) ?? null
    : null;
  const melhorJogadorTeam = melhorJogador?.timeId
    ? teamMap.get(melhorJogador.timeId)
    : undefined;

  const sectorCounters: Record<SelecaoJogadorSlot['setor'], number> = {
    GOL: 0,
    ZAG: 0,
    MEI: 0,
    ATA: 0,
  };

  const positioned = activeSlots.map((slot) => {
    const idx = sectorCounters[slot.setor]++;
    const coords = SLOT_COORDS[slot.setor][idx] ?? { x: 180, y: 230 };
    return { ...slot, ...coords };
  });

  return (
    <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Vencedores & Time Ideal — {rodada}ª Rodada
            </h3>
            {revelacao?.revelada ? (
              <span className="px-2 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                <span>Revelado Oficialmente</span>
              </span>
            ) : (
              isYuri && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-500 text-[10px] font-bold inline-flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  <span>Prévia exclusiva de Yuri</span>
                </span>
              )
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {revelacao?.revelada
              ? revelacao.observacao ||
                'Eleitos pela votação oficial dos 5 capitães (1 Goleiro + 6 Linha + Melhor Jogador).'
              : 'Apuração e prévia exclusivas de Yuri Nogueira antes da revelação oficial.'}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
          1 Goleiro + 6 Linha
        </span>
      </div>

      {/* Destaque Melhor Jogador da Rodada */}
      {melhorJogador && (
        <button
          type="button"
          onClick={() => onSelectAssociado?.(melhorJogador)}
          className="w-full p-4 rounded-2xl bg-gradient-to-r from-[#071716] to-[#112E2B] border border-[#A3E635]/50 text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
                Melhor Jogador da {rodada}ª Rodada
              </p>
              <p className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                #{String(melhorJogador.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                {melhorJogador.apelido || melhorJogador.nome}
              </p>
              <p className="text-xs text-slate-300 truncate">
                {melhorJogadorTeam?.nomeTime || 'Baba da Chácara'}
              </p>
            </div>
          </div>
        </button>
      )}

      {positioned.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-2xl border border-dashed border-slate-300 dark:border-emerald-900/60">
          {isYuri
            ? `Ainda não há votos ou súmulas encerradas suficientes na ${rodada}ª Rodada para montar o Time Ideal.`
            : `O Time Ideal da ${rodada}ª Rodada ainda não foi revelado oficialmente por Yuri Nogueira.`}
        </div>
      ) : (
        <div className="max-w-sm mx-auto">
          <svg
            viewBox="0 0 360 470"
            className="w-full h-auto rounded-2xl shadow-lg border border-emerald-900/70"
            role="img"
            aria-label={`Campinho do Time Ideal da ${rodada}ª Rodada`}
          >
            <defs>
              <linearGradient id="pitchGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0C2D26" />
                <stop offset="50%" stopColor="#0E382F" />
                <stop offset="100%" stopColor="#09241F" />
              </linearGradient>
            </defs>
            <rect width="360" height="470" rx="18" fill="url(#pitchGrad)" />

            {/* Faixas do gramado */}
            <rect x="0" y="60" width="360" height="58" fill="#ffffff" opacity="0.03" />
            <rect x="0" y="176" width="360" height="58" fill="#ffffff" opacity="0.03" />
            <rect x="0" y="292" width="360" height="58" fill="#ffffff" opacity="0.03" />

            {/* Linhas do campo */}
            <rect
              x="18"
              y="18"
              width="324"
              height="434"
              rx="8"
              fill="none"
              stroke="#A3E635"
              strokeOpacity="0.35"
              strokeWidth="2"
            />
            <line
              x1="18"
              y1="235"
              x2="342"
              y2="235"
              stroke="#A3E635"
              strokeOpacity="0.3"
              strokeWidth="2"
            />
            <circle
              cx="180"
              cy="235"
              r="42"
              fill="none"
              stroke="#A3E635"
              strokeOpacity="0.3"
              strokeWidth="2"
            />
            <rect
              x="95"
              y="18"
              width="170"
              height="54"
              fill="none"
              stroke="#A3E635"
              strokeOpacity="0.3"
              strokeWidth="2"
            />
            <rect
              x="95"
              y="398"
              width="170"
              height="54"
              fill="none"
              stroke="#A3E635"
              strokeOpacity="0.3"
              strokeWidth="2"
            />

            {positioned.map((slot) => (
              <g
                key={slot.associado.id}
                transform={`translate(${slot.x}, ${slot.y})`}
                onClick={() => onSelectAssociado?.(slot.associado)}
                className="cursor-pointer"
              >
                <circle r="24" fill="#071716" stroke={slot.timeCor} strokeWidth="3.5" />
                <circle r="20" fill={slot.timeCor} fillOpacity="0.22" />
                <text
                  textAnchor="middle"
                  dy="5"
                  fill="#FFFFFF"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  #{String(slot.associado.numeroCamisa ?? 0).padStart(2, '0')}
                </text>
                <rect
                  x="-56"
                  y="27"
                  width="112"
                  height="22"
                  rx="7"
                  fill="#071716"
                  fillOpacity="0.92"
                  stroke="#A3E635"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
                <text
                  y="41.5"
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {(slot.associado.apelido || slot.associado.nome).slice(0, 14)}
                </text>
                <text
                  y="61"
                  textAnchor="middle"
                  fill="#A3E635"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {slot.setor === 'GOL' ? 'GOLEIRO' : slot.setor}
                  {!slotsOficiais ? ` · ${slot.pontos} pts` : ''}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
