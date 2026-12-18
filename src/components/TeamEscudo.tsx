import React, { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import { TimeCampeonato } from '../types/club';
import { normalizeTeamEscudoKey, resolveTeamEscudo } from '../utils/teamEscudos';

interface EscudosContextValue {
  times?: TimeCampeonato[];
  escudosEquipes?: Record<string, string>;
  escudosCollection?: Record<string, string>;
}

const EscudosContext = createContext<EscudosContextValue>({});

export const EscudosProvider: React.FC<{
  times?: TimeCampeonato[];
  escudosEquipes?: Record<string, string>;
  escudosCollection?: Record<string, string>;
  children: React.ReactNode;
}> = ({ times, escudosEquipes, escudosCollection, children }) => {
  const value = useMemo(
    () => ({ times, escudosEquipes, escudosCollection }),
    [times, escudosEquipes, escudosCollection]
  );
  return <EscudosContext.Provider value={value}>{children}</EscudosContext.Provider>;
};

export function useEscudosContext() {
  return useContext(EscudosContext);
}

export type TeamEscudoSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

const SIZE_MAP: Record<TeamEscudoSize, { box: string; px: number }> = {
  '2xs': { box: 'w-3.5 h-3.5', px: 14 },
  xs: { box: 'w-4 h-4', px: 16 },
  sm: { box: 'w-5 h-5', px: 20 },
  md: { box: 'w-7 h-7', px: 28 },
  lg: { box: 'w-9 h-9', px: 36 },
  xl: { box: 'w-12 h-12', px: 48 },
  '2xl': { box: 'w-16 h-16', px: 64 },
};

export interface TeamEscudoProps {
  team?: TimeCampeonato | null;
  teamId?: string | null;
  nomeTime?: string | null;
  sigla?: string | null;
  corPrimaria?: string | null;
  corSecundaria?: string | null;
  escudoUrlOverride?: string | null;
  escudosEquipes?: Record<string, string> | null;
  escudosCollection?: Record<string, string> | null;
  size?: TeamEscudoSize;
  className?: string;
  decorative?: boolean;
  onImageError?: () => void;
}

export const TeamEscudo: React.FC<TeamEscudoProps> = ({
  team,
  teamId,
  nomeTime,
  sigla,
  corPrimaria,
  corSecundaria,
  escudoUrlOverride,
  escudosEquipes,
  escudosCollection,
  size = 'sm',
  className = '',
  decorative = true,
  onImageError,
}) => {
  const ctx = useEscudosContext();
  const clipId = useId().replace(/:/g, '');
  const [imgFailed, setImgFailed] = useState(false);

  const matchedTeam = useMemo(() => {
    if (team) return team;
    const list = ctx.times || [];
    if (!list.length) return null;
    if (teamId) {
      const byId = list.find((t) => t.id === teamId);
      if (byId) return byId;
    }
    const normTarget = normalizeTeamEscudoKey(nomeTime || teamId);
    if (!normTarget) return null;
    return (
      list.find(
        (t) =>
          normalizeTeamEscudoKey(t.id) === normTarget ||
          normalizeTeamEscudoKey(t.nomeTime) === normTarget
      ) || null
    );
  }, [team, ctx.times, teamId, nomeTime]);

  const effectiveMap = escudosEquipes ?? ctx.escudosEquipes ?? null;
  const effectiveCollection = escudosCollection ?? ctx.escudosCollection ?? null;

  const resolved = useMemo(
    () =>
      resolveTeamEscudo({
        team: matchedTeam,
        teamId,
        nomeTime,
        sigla,
        corPrimaria,
        corSecundaria,
        escudoUrlOverride,
        escudosEquipes: effectiveMap,
        escudosCollection: effectiveCollection,
      }),
    [
      matchedTeam,
      teamId,
      nomeTime,
      sigla,
      corPrimaria,
      corSecundaria,
      escudoUrlOverride,
      effectiveMap,
      effectiveCollection,
    ]
  );

  useEffect(() => {
    setImgFailed(false);
  }, [resolved.imageUrl]);

  const dims = SIZE_MAP[size] || SIZE_MAP.sm;

  if (resolved.imageUrl && !imgFailed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-md bg-white/[0.06] border border-white/10 p-0.5 overflow-hidden select-none ${dims.box} ${className}`}
        title={decorative ? undefined : resolved.displayName}
      >
        <img
          src={resolved.imageUrl}
          alt={decorative ? '' : `Escudo ${resolved.displayName}`}
          aria-hidden={decorative ? true : undefined}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-contain"
          onError={() => {
            setImgFailed(true);
            onImageError?.();
          }}
        />
      </span>
    );
  }

  const { corPrimaria: pCol, corSecundaria: sCol, corDetalhe: dCol, pattern, sigla: code } = resolved;
  const strokeMain =
    pCol.toLowerCase() === '#ffffff' || pCol.toLowerCase() === '#f8fafc' ? '#334155' : '#E2E8F0';
  const labelBannerBg =
    pattern === 'sash-h'
      ? sCol
      : pattern === 'stars-blue'
      ? '#00247D'
      : 'rgba(7, 23, 22, 0.8)';
  const textFill = pattern === 'sash-h' ? '#0F172A' : '#FFFFFF';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center select-none ${dims.box} ${className}`}
      title={decorative ? undefined : resolved.displayName}
      aria-hidden={decorative ? true : undefined}
    >
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : `Escudo ${resolved.displayName}`}
      >
        <defs>
          <clipPath id={`escudo-clip-${clipId}`}>
            <path d="M10 8 C10 6.5 11.2 5.5 12.6 5.5 L51.4 5.5 C52.8 5.5 54 6.5 54 8 L54 29 C54 44.5 41.5 55.5 32 59 C22.5 55.5 10 44.5 10 29 Z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#escudo-clip-${clipId})`}>
          {pattern === 'sash-h' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <rect x="0" y="21" width="64" height="22" fill={sCol} />
              <circle cx="22" cy="13" r="2.1" fill={sCol} />
              <circle cx="32" cy="11" r="2.4" fill={sCol} />
              <circle cx="42" cy="13" r="2.1" fill={sCol} />
            </>
          )}
          {pattern === 'sash-diag' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <polygon points="-8,46 48,-8 72,12 12,72" fill={sCol} />
              {dCol && dCol !== pCol && dCol !== sCol && (
                <polygon points="36,64 64,36 64,64" fill={dCol} opacity="0.88" />
              )}
            </>
          )}
          {pattern === 'stripes-v' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <rect x="10" y="0" width="9" height="64" fill={sCol} />
              <rect x="27.5" y="0" width="9" height="64" fill={sCol} />
              <rect x="45" y="0" width="9" height="64" fill={sCol} />
            </>
          )}
          {pattern === 'stars-blue' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <circle
                cx="32"
                cy="32"
                r="21"
                fill="none"
                stroke={sCol}
                strokeOpacity="0.4"
                strokeWidth="1.5"
              />
              <circle cx="32" cy="19" r="2.3" fill={sCol} />
              <circle cx="23" cy="25" r="2.1" fill={sCol} />
              <circle cx="41" cy="25" r="2.1" fill={sCol} />
              <circle cx="27" cy="33" r="2.1" fill={sCol} />
              <circle cx="37" cy="33" r="2.1" fill={sCol} />
            </>
          )}
          {pattern === 'half' && (
            <>
              <rect x="0" y="0" width="32" height="64" fill={pCol} />
              <rect x="32" y="0" width="32" height="64" fill={sCol} />
            </>
          )}
          {pattern === 'cross' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <rect x="25" y="0" width="14" height="64" fill={sCol} />
              <rect x="0" y="25" width="64" height="14" fill={sCol} />
            </>
          )}
          {pattern === 'crown' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <polygon
                points="20,21 25,12 32,19 39,12 44,21"
                fill={dCol}
                stroke={sCol}
                strokeWidth="1"
              />
              <rect x="10" y="45" width="44" height="6" rx="3" fill={sCol} opacity="0.9" />
            </>
          )}
          {pattern === 'solid' && (
            <>
              <rect x="0" y="0" width="64" height="64" fill={pCol} />
              <rect x="0" y="42" width="64" height="22" fill={sCol} opacity="0.9" />
            </>
          )}
          {pattern !== 'stars-blue' && (
            <rect x="11" y="25" width="42" height="15" rx="4" fill={labelBannerBg} />
          )}
        </g>
        <path
          d="M10 8 C10 6.5 11.2 5.5 12.6 5.5 L51.4 5.5 C52.8 5.5 54 6.5 54 8 L54 29 C54 44.5 41.5 55.5 32 59 C22.5 55.5 10 44.5 10 29 Z"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.6"
        />
        <text
          x="32"
          y={pattern === 'stars-blue' ? 49 : 36.5}
          textAnchor="middle"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize={pattern === 'stars-blue' ? 10.5 : 11.5}
          letterSpacing="0.4"
          fill={textFill}
        >
          {code}
        </text>
      </svg>
    </span>
  );
};
