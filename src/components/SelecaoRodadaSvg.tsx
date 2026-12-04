import { SelecaoJogadorSlot } from '../utils/tournamentEngine';
import { Associado } from '../types/club';

interface SelecaoRodadaSvgProps {
  rodada: number;
  jogadores: SelecaoJogadorSlot[];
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
  onSelectAssociado,
}: SelecaoRodadaSvgProps) {
  const sectorCounters: Record<SelecaoJogadorSlot['setor'], number> = {
    GOL: 0,
    ZAG: 0,
    MEI: 0,
    ATA: 0,
  };

  const positioned = jogadores.map((slot) => {
    const idx = sectorCounters[slot.setor]++;
    const coords = SLOT_COORDS[slot.setor][idx] ?? { x: 180, y: 230 };
    return { ...slot, ...coords };
  });

  return (
    <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Seleção da {rodada}ª Rodada
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Escalação automática por gols, assistências, clean sheet e votos de Craque do Jogo.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
          1-2-2-2
        </span>
      </div>

      {positioned.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-2xl border border-dashed border-slate-300 dark:border-emerald-900/60">
          Encerre ao menos uma súmula da {rodada}ª Rodada para montar automaticamente o campinho da Seleção da Rodada.
        </div>
      ) : (
        <div className="max-w-sm mx-auto">
          <svg
            viewBox="0 0 360 470"
            className="w-full h-auto rounded-2xl shadow-lg border border-emerald-900/70"
            role="img"
            aria-label={`Campinho da Seleção da ${rodada}ª Rodada`}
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
                  {slot.setor}
                </text>
                <rect
                  x="-54"
                  y="27"
                  width="108"
                  height="22"
                  rx="7"
                  fill="#071716"
                  fillOpacity="0.9"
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
                  {slot.pontos} pts {slot.gols > 0 ? `· ${slot.gols}G` : ''}
                  {slot.assistencias > 0 ? ` · ${slot.assistencias}A` : ''}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
