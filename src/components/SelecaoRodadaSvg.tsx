import { Award, Eye, Sparkles, Star } from 'lucide-react';
import { Associado, LinhaEscalacaoItem, RevelacaoRodada, TimeCampeonato } from '../types/club';
import { RODADA_SELECAO_CAMPEONATO, SelecaoJogadorSlot } from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';

interface SelecaoRodadaSvgProps {
  rodada: number;
  jogadores: SelecaoJogadorSlot[];
  revelacao?: RevelacaoRodada | null;
  associados?: Associado[];
  times?: TimeCampeonato[];
  isYuri?: boolean;
  showDiretoriaDetails?: boolean;
  tituloOverride?: string;
  melhorLabelOverride?: string;
  subtitleOverride?: string;
  onSelectAssociado?: (associado: Associado) => void;
}

interface PositionedSlot extends SelecaoJogadorSlot {
  x: number;
  y: number;
  votosCount?: number;
  isCaptain: boolean;
  isMelhor: boolean;
}

function getRowXCoords(count: number): number[] {
  if (count <= 1) return [180];
  if (count === 2) return [106, 254];
  return [68, 180, 292];
}

function splitIntoRows<T>(items: T[]): T[][] {
  if (items.length === 0) return [];
  if (items.length <= 3) return [items];
  if (items.length === 4) return [items.slice(0, 2), items.slice(2, 4)];
  if (items.length === 5) return [items.slice(0, 3), items.slice(3, 5)];
  return [items.slice(0, 3), items.slice(3, 6)];
}

function computeDynamicPositions(
  slots: SelecaoJogadorSlot[],
  captainIds: Set<string>,
  melhorJogadorId: string | undefined,
  votosPorJogador?: Record<string, number>
): PositionedSlot[] {
  const golSlot = slots.find((s) => s.setor === 'GOL');
  const ataSlots = slots.filter((s) => s.setor === 'ATA');
  const meiSlots = slots.filter((s) => s.setor === 'MEI');
  const zagSlots = slots.filter((s) => s.setor === 'ZAG');

  const zoneRows: Array<{ setor: 'ATA' | 'MEI' | 'ZAG'; items: SelecaoJogadorSlot[] }> = [];
  for (const row of splitIntoRows(ataSlots)) zoneRows.push({ setor: 'ATA', items: row });
  for (const row of splitIntoRows(meiSlots)) zoneRows.push({ setor: 'MEI', items: row });
  for (const row of splitIntoRows(zagSlots)) zoneRows.push({ setor: 'ZAG', items: row });

  const positioned: PositionedSlot[] = [];

  if (golSlot) {
    positioned.push({
      ...golSlot,
      x: 180,
      y: 412,
      votosCount: votosPorJogador?.[golSlot.associado.id],
      isCaptain: Boolean(golSlot.associado.ehCapitao || captainIds.has(golSlot.associado.id)),
      isMelhor: golSlot.associado.id === melhorJogadorId,
    });
  }

  const totalRows = zoneRows.length;
  const minY = totalRows <= 2 ? 105 : totalRows === 3 ? 88 : 74;
  const maxY = totalRows <= 2 ? 295 : totalRows === 3 ? 316 : 330;

  zoneRows.forEach((row, rowIdx) => {
    const y =
      totalRows === 1
        ? 210
        : minY + ((maxY - minY) * rowIdx) / Math.max(1, totalRows - 1);
    const xs = getRowXCoords(row.items.length);
    row.items.forEach((slot, colIdx) => {
      positioned.push({
        ...slot,
        x: xs[colIdx] ?? 180,
        y: Math.round(y),
        votosCount: votosPorJogador?.[slot.associado.id],
        isCaptain: Boolean(slot.associado.ehCapitao || captainIds.has(slot.associado.id)),
        isMelhor: slot.associado.id === melhorJogadorId,
      });
    });
  });

  return positioned;
}

export function SelecaoRodadaSvg({
  rodada,
  jogadores,
  revelacao,
  associados = [],
  times = [],
  isYuri = false,
  showDiretoriaDetails,
  tituloOverride,
  melhorLabelOverride,
  subtitleOverride,
  onSelectAssociado,
}: SelecaoRodadaSvgProps) {
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const captainIds = new Set(
    times.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
  );

  const hasOfficialData = Boolean(
    revelacao && revelacao.goleiroId && revelacao.linhaIds.length === 6
  );

  const slotsOficiais: SelecaoJogadorSlot[] | null = hasOfficialData && revelacao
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

        const lineItems: LinhaEscalacaoItem[] =
          revelacao.linhaEscalacao && revelacao.linhaEscalacao.length === 6
            ? revelacao.linhaEscalacao
            : revelacao.linhaIds.slice(0, 6).map((id, idx) => ({
                associadoId: id,
                zona: idx < 2 ? 'ZAG' : idx < 4 ? 'MEI' : 'ATA',
              }));

        lineItems.forEach((item) => {
          const player = assocMap.get(item.associadoId);
          if (!player) return;
          const team = player.timeId ? teamMap.get(player.timeId) : undefined;
          list.push({
            associado: player,
            setor: item.zona,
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

  const melhorJogador = revelacao?.melhorJogadorId
    ? assocMap.get(revelacao.melhorJogadorId) ?? null
    : null;
  const melhorJogadorTeam = melhorJogador?.timeId
    ? teamMap.get(melhorJogador.timeId)
    : undefined;

  const positioned = computeDynamicPositions(
    activeSlots,
    captainIds,
    revelacao?.melhorJogadorId,
    revelacao?.votosPorJogador
  );

  const formationLabel = (() => {
    if (activeSlots.length === 0) return '1 Goleiro + 6 Linha';
    const z = activeSlots.filter((s) => s.setor === 'ZAG').length;
    const m = activeSlots.filter((s) => s.setor === 'MEI').length;
    const a = activeSlots.filter((s) => s.setor === 'ATA').length;
    return `1 GOL + ${z}-${m}-${a}`;
  })();

  const isCampeonato = rodada === RODADA_SELECAO_CAMPEONATO;

  return (
    <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {tituloOverride
                ? tituloOverride
                : isCampeonato
                ? 'Seleção do Campeonato'
                : `Vencedores & Time Ideal — ${rodada}ª Rodada`}
            </h3>
            {revelacao?.revelada ? (
              <span className="px-2 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                <span>Resultado Oficial</span>
              </span>
            ) : hasOfficialData ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-500 text-[10px] font-bold inline-flex items-center gap-1">
                <Eye className="w-3 h-3" />
                <span>{isYuri ? 'Apuração em andamento / Prévia' : 'Resultado Final'}</span>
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
            {subtitleOverride ||
              (revelacao?.observacao
                ? revelacao.observacao
                : hasOfficialData
                ? isCampeonato
                  ? 'Seleção ideal mais votada (1 Goleiro + 6 Linha em formação livre) e Melhor Jogador do Campeonato.'
                  : 'Time ideal mais votado (1 Goleiro + 6 Linha em formação livre) e Melhor Jogador da rodada.'
                : 'Apuração e prévia exclusivas de Yuri Nogueira antes do encerramento da votação.')}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-mono font-bold">
          {formationLabel}
        </span>
      </div>

      {/* Destaque Melhor Jogador da Rodada */}
      {melhorJogador && (
        <button
          type="button"
          onClick={() => onSelectAssociado?.(melhorJogador)}
          className="w-full p-4 rounded-2xl bg-gradient-to-r from-[#071716] to-[#112E2B] border-2 border-amber-400/70 text-left flex items-center justify-between gap-3 cursor-pointer shadow-md"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-400/25 border border-amber-400/60 text-amber-300 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                <span>
                  {melhorLabelOverride
                    ? melhorLabelOverride
                    : isCampeonato
                    ? 'Melhor Jogador do Campeonato'
                    : `Melhor Jogador da ${rodada}ª Rodada`}
                </span>
              </p>
              <p className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                #{String(melhorJogador.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                {melhorJogador.apelido || melhorJogador.nome}
                {(melhorJogador.ehCapitao || captainIds.has(melhorJogador.id)) && ' (C)'}
              </p>
              <p className="text-xs text-slate-300 truncate inline-flex items-center gap-1.5">
                {melhorJogadorTeam && <TeamEscudo team={melhorJogadorTeam} size="2xs" />}
                <span className="truncate">
                  {melhorJogadorTeam?.nomeTime || 'Baba da Chácara'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {typeof revelacao?.melhorJogadorVotos === 'number' && revelacao.melhorJogadorVotos > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-extrabold">
                {revelacao.melhorJogadorVotos}{' '}
                {revelacao.melhorJogadorVotos === 1 ? 'voto' : 'votos'} ★
              </span>
            )}
            {(showDiretoriaDetails ?? isYuri) && revelacao?.desempateMelhorPorYuri && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[#A3E635] text-[10px] font-bold">
                Desempate: voto do Yuri
              </span>
            )}
          </div>
        </button>
      )}

      {positioned.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-2xl border border-dashed border-slate-300 dark:border-emerald-900/60">
          {melhorJogador
            ? isCampeonato
              ? 'Seleção do Campeonato ainda sem escalação completa de Capitães/Presidência.'
              : `Time Ideal da ${rodada}ª Rodada ainda sem escalação completa de Capitães/Presidência.`
            : isYuri
            ? isCampeonato
              ? 'Ainda não há votos suficientes para montar a Seleção do Campeonato.'
              : `Ainda não há votos suficientes na ${rodada}ª Rodada para montar o Time Ideal.`
            : isCampeonato
            ? 'O resultado da Seleção do Campeonato ficará visível assim que a votação for encerrada.'
            : `O resultado da ${rodada}ª Rodada ficará visível assim que a votação for encerrada.`}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="max-w-sm mx-auto">
            <svg
              viewBox="0 0 360 475"
              className="w-full h-auto rounded-2xl shadow-lg border border-emerald-900/70"
              role="img"
              aria-label={
                isCampeonato
                  ? 'Campinho da Seleção do Campeonato'
                  : `Campinho do Time Ideal da ${rodada}ª Rodada`
              }
            >
              <defs>
                <linearGradient id="pitchGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0C2D26" />
                  <stop offset="50%" stopColor="#0E382F" />
                  <stop offset="100%" stopColor="#09241F" />
                </linearGradient>
              </defs>
              <rect width="360" height="475" rx="18" fill="url(#pitchGrad)" />

              {/* Faixas do gramado */}
              <rect x="0" y="60" width="360" height="58" fill="#ffffff" opacity="0.03" />
              <rect x="0" y="176" width="360" height="58" fill="#ffffff" opacity="0.03" />
              <rect x="0" y="292" width="360" height="58" fill="#ffffff" opacity="0.03" />

              {/* Linhas do campo */}
              <rect
                x="18"
                y="18"
                width="324"
                height="439"
                rx="8"
                fill="none"
                stroke="#A3E635"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <line
                x1="18"
                y1="238"
                x2="342"
                y2="238"
                stroke="#A3E635"
                strokeOpacity="0.3"
                strokeWidth="2"
              />
              <circle
                cx="180"
                cy="238"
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
                height="50"
                fill="none"
                stroke="#A3E635"
                strokeOpacity="0.3"
                strokeWidth="2"
              />
              <rect
                x="95"
                y="407"
                width="170"
                height="50"
                fill="none"
                stroke="#A3E635"
                strokeOpacity="0.3"
                strokeWidth="2"
              />

              {positioned.map((slot) => {
                const displayName = `${(slot.associado.apelido || slot.associado.nome).slice(
                  0,
                  slot.isCaptain ? 11 : 14
                )}${slot.isCaptain ? ' (C)' : ''}`;
                return (
                  <g
                    key={slot.associado.id}
                    transform={`translate(${slot.x}, ${slot.y})`}
                    onClick={() => onSelectAssociado?.(slot.associado)}
                    className="cursor-pointer"
                  >
                    {slot.isMelhor && (
                      <circle
                        r="26"
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="2.5"
                        strokeDasharray="4 2"
                      />
                    )}
                    <circle
                      r="21"
                      fill="#071716"
                      stroke={slot.isMelhor ? '#FBBF24' : slot.timeCor}
                      strokeWidth="3.5"
                    />
                    <circle r="17" fill={slot.timeCor} fillOpacity="0.22" />
                    <text
                      textAnchor="middle"
                      dy="4.5"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      #{String(slot.associado.numeroCamisa ?? 0).padStart(2, '0')}
                    </text>

                    {/* Estrela dourada para o Melhor Jogador */}
                    {slot.isMelhor && (
                      <g transform="translate(17, -17)">
                        <circle r="9.5" fill="#FBBF24" stroke="#071716" strokeWidth="1.5" />
                        <text
                          textAnchor="middle"
                          dy="3.5"
                          fill="#071716"
                          fontSize="11"
                          fontWeight="900"
                        >
                          ★
                        </text>
                      </g>
                    )}

                    {/* Badge de votos recebidos */}
                    {typeof slot.votosCount === 'number' && slot.votosCount > 0 && (
                      <g transform="translate(-18, -17)">
                        <rect
                          x="-11"
                          y="-8"
                          width="22"
                          height="16"
                          rx="8"
                          fill="#A3E635"
                          stroke="#071716"
                          strokeWidth="1.2"
                        />
                        <text
                          textAnchor="middle"
                          dy="3"
                          fill="#071716"
                          fontSize="8.5"
                          fontWeight="800"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {slot.votosCount}v
                        </text>
                      </g>
                    )}

                    <rect
                      x="-50"
                      y="24"
                      width="100"
                      height="20"
                      rx="6"
                      fill="#071716"
                      fillOpacity="0.93"
                      stroke={slot.isMelhor ? '#FBBF24' : '#A3E635'}
                      strokeOpacity={slot.isMelhor ? 0.85 : 0.45}
                      strokeWidth="1"
                    />
                    <text
                      y="37.5"
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="9.8"
                      fontWeight="700"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {displayName}
                    </text>
                    <text
                      y="54"
                      textAnchor="middle"
                      fill={slot.isMelhor ? '#FBBF24' : '#A3E635'}
                      fontSize="8.8"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {slot.setor === 'GOL' ? 'GOL' : slot.setor}
                      {typeof slot.votosCount === 'number' && slot.votosCount > 0
                        ? ` · ${slot.votosCount} voto(s)`
                        : !slotsOficiais
                        ? ` · ${slot.pontos} pts`
                        : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Lista compacta dos 7 eleitos com contagem de votos */}
          {hasOfficialData && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {positioned.map((slot) => (
                <button
                  key={slot.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado?.(slot.associado)}
                  className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                    slot.isMelhor
                      ? 'bg-amber-400/10 border-amber-400/50'
                      : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#112E2B] text-[#A3E635] font-mono text-[10px] font-bold shrink-0">
                      {slot.setor}
                    </span>
                    <TeamEscudo
                      team={slot.associado.timeId ? teamMap.get(slot.associado.timeId) : null}
                      teamId={slot.associado.timeId}
                      nomeTime={slot.timeNome}
                      size="xs"
                    />
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      #{String(slot.associado.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                      {slot.associado.apelido || slot.associado.nome}
                      {slot.isCaptain ? ' (C)' : ''}
                      {slot.isMelhor ? ' ★' : ''}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                    {typeof slot.votosCount === 'number' ? `${slot.votosCount} voto(s)` : slot.timeNome}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
