import { CampeaoHistorico, RecopaEdicao, TimeCampeonato } from '../types/club';

export interface EscudoPresetVisual {
  key: string;
  label: string;
  sigla: string;
  corPrimaria: string;
  corSecundaria: string;
  corDetalhe?: string;
  pattern: 'sash-h' | 'sash-diag' | 'stripes-v' | 'stars-blue' | 'half' | 'cross' | 'crown' | 'solid';
}

export const MAX_ESCUDO_DATA_URL_CHARS = 24_000;
export const MAX_ESCUDO_DOC_BYTES = 30_720;

export function toEscudoDocId(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = String(raw)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned;
}

export function isEscudoRefString(raw?: string | null): boolean {
  if (!raw) return false;
  return /^escudos\/[a-zA-Z0-9_-]{1,128}$/.test(String(raw).trim());
}

export function parseEscudoRefDocId(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('escudos/')) {
    const id = trimmed.slice('escudos/'.length);
    return /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : null;
  }
  return /^[a-zA-Z0-9_-]{1,128}$/.test(trimmed) ? trimmed : null;
}

export function normalizeTeamEscudoKey(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = String(raw)
    .trim()
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const aliases: Record<string, string> = {
    'time-boca': 'boca juniors',
    boca: 'boca juniors',
    boc: 'boca juniors',
    cabj: 'boca juniors',
    'boca juniors': 'boca juniors',

    'time-cruzeiro': 'cruzeiro',
    cruzeiro: 'cruzeiro',
    cru: 'cruzeiro',
    cec: 'cruzeiro',

    'time-del-valle': 'independiente del valle',
    'del valle': 'independiente del valle',
    'ind del valle': 'independiente del valle',
    'ind. del valle': 'independiente del valle',
    idv: 'independiente del valle',
    'independiente del valle': 'independiente del valle',

    'time-penarol': 'penarol',
    penarol: 'penarol',
    pen: 'penarol',
    cap: 'penarol',

    'time-river': 'river plate',
    river: 'river plate',
    riv: 'river plate',
    carp: 'river plate',
    'river plate': 'river plate',

    confianca: 'confianca',
    chelsea: 'chelsea',
    arsenal: 'arsenal',
    liverpool: 'liverpool',
    leicester: 'leicester',
    'manchester city': 'manchester city',
    'man city': 'manchester city',
    argentina: 'argentina',
    'selecao argentina': 'argentina',
    'bayern de munique': 'bayern de munique',
    'bayern munich': 'bayern de munique',
    bayern: 'bayern de munique',
    internazionale: 'internazionale',
    'inter de milao': 'internazionale',
    'selecao holandesa': 'selecao holandesa',
    holanda: 'selecao holandesa',
  };

  if (aliases[cleaned]) return aliases[cleaned];

  // Se vier algo como "Campeão Libertadores 2026" ou "A preencher", não força alias falso
  if (cleaned.startsWith('time-')) {
    const withoutPrefix = cleaned.replace(/^time-/, '').replace(/-/g, ' ').trim();
    if (aliases[withoutPrefix]) return aliases[withoutPrefix];
  }

  return cleaned;
}

export const BUILTIN_TEAM_PRESETS: Record<string, EscudoPresetVisual> = {
  'boca juniors': {
    key: 'boca juniors',
    label: 'Boca Juniors',
    sigla: 'BOC',
    corPrimaria: '#00338D',
    corSecundaria: '#FACC15',
    corDetalhe: '#001F5B',
    pattern: 'sash-h',
  },
  cruzeiro: {
    key: 'cruzeiro',
    label: 'Cruzeiro',
    sigla: 'CRU',
    corPrimaria: '#0038A8',
    corSecundaria: '#FFFFFF',
    corDetalhe: '#60A5FA',
    pattern: 'stars-blue',
  },
  'independiente del valle': {
    key: 'independiente del valle',
    label: 'Independiente del Valle',
    sigla: 'IDV',
    corPrimaria: '#0F172A',
    corSecundaria: '#0EA5E9',
    corDetalhe: '#F43F5E',
    pattern: 'sash-diag',
  },
  penarol: {
    key: 'penarol',
    label: 'Peñarol',
    sigla: 'PEN',
    corPrimaria: '#111827',
    corSecundaria: '#FACC15',
    corDetalhe: '#FDE047',
    pattern: 'stripes-v',
  },
  'river plate': {
    key: 'river plate',
    label: 'River Plate',
    sigla: 'RIV',
    corPrimaria: '#FFFFFF',
    corSecundaria: '#DC2626',
    corDetalhe: '#111827',
    pattern: 'sash-diag',
  },
  confianca: {
    key: 'confianca',
    label: 'Confiança',
    sigla: 'CON',
    corPrimaria: '#1D4ED8',
    corSecundaria: '#FFFFFF',
    corDetalhe: '#1E3A8A',
    pattern: 'stripes-v',
  },
  chelsea: {
    key: 'chelsea',
    label: 'Chelsea',
    sigla: 'CHE',
    corPrimaria: '#034694',
    corSecundaria: '#FFFFFF',
    corDetalhe: '#DBA111',
    pattern: 'crown',
  },
  arsenal: {
    key: 'arsenal',
    label: 'Arsenal',
    sigla: 'ARS',
    corPrimaria: '#EF0107',
    corSecundaria: '#FFFFFF',
    corDetalhe: '#063672',
    pattern: 'half',
  },
  liverpool: {
    key: 'liverpool',
    label: 'Liverpool',
    sigla: 'LIV',
    corPrimaria: '#C8102E',
    corSecundaria: '#00B2A9',
    corDetalhe: '#F6EB61',
    pattern: 'crown',
  },
  leicester: {
    key: 'leicester',
    label: 'Leicester',
    sigla: 'LEI',
    corPrimaria: '#003090',
    corSecundaria: '#FDBE11',
    corDetalhe: '#FFFFFF',
    pattern: 'crown',
  },
  'manchester city': {
    key: 'manchester city',
    label: 'Manchester City',
    sigla: 'MCI',
    corPrimaria: '#6CABDD',
    corSecundaria: '#1C2C5B',
    corDetalhe: '#FFC659',
    pattern: 'sash-diag',
  },
  argentina: {
    key: 'argentina',
    label: 'Argentina',
    sigla: 'ARG',
    corPrimaria: '#38BDF8',
    corSecundaria: '#FFFFFF',
    corDetalhe: '#FACC15',
    pattern: 'stripes-v',
  },
  'bayern de munique': {
    key: 'bayern de munique',
    label: 'Bayern de Munique',
    sigla: 'BAY',
    corPrimaria: '#DC052D',
    corSecundaria: '#0066B2',
    corDetalhe: '#FFFFFF',
    pattern: 'cross',
  },
  internazionale: {
    key: 'internazionale',
    label: 'Internazionale',
    sigla: 'INT',
    corPrimaria: '#010E80',
    corSecundaria: '#111827',
    corDetalhe: '#FACC15',
    pattern: 'stripes-v',
  },
  'selecao holandesa': {
    key: 'selecao holandesa',
    label: 'Seleção Holandesa',
    sigla: 'HOL',
    corPrimaria: '#F97316',
    corSecundaria: '#111827',
    corDetalhe: '#FFFFFF',
    pattern: 'crown',
  },
};

const FALLBACK_COLORS = [
  ['#166534', '#A3E635'],
  ['#1D4ED8', '#FACC15'],
  ['#B91C1C', '#FFFFFF'],
  ['#0F766E', '#99F6E4'],
  ['#7C2D12', '#FDBA74'],
  ['#3730A3', '#E0E7FF'],
];

export function deriveTeamSigla(nome?: string | null, explicitSigla?: string | null): string {
  if (explicitSigla && explicitSigla.trim()) {
    return explicitSigla.trim().slice(0, 3).toUpperCase();
  }
  const clean = (nome || '')
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!clean) return 'TIM';
  const words = clean.split(/\s+/).filter((w) => !['de', 'da', 'do', 'del', 'e'].includes(w.toLowerCase()));
  if (words.length >= 3) {
    return `${words[0][0]}${words[1][0]}${words[2][0]}`.toUpperCase();
  }
  if (words.length === 2) {
    return `${words[0].slice(0, 2)}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 3).toUpperCase();
}

export function isPlaceholderTeamName(nome?: string | null): boolean {
  const low = (nome || '').trim().toLowerCase();
  if (!low) return true;
  return (
    low.startsWith('a preencher') ||
    low.startsWith('a definir') ||
    low.startsWith('em disputa') ||
    low.startsWith('time não encontrado') ||
    low.startsWith('time nao encontrado') ||
    low.includes('1º colocado') ||
    low.includes('2º colocado') ||
    low.includes('1º lugar') ||
    low.includes('2º lugar') ||
    low.includes('1o lugar') ||
    low.includes('2o lugar') ||
    low.startsWith('campeão libertadores') ||
    low.startsWith('campeao libertadores')
  );
}

export function isValidEscudoInput(raw?: string | null): boolean {
  const val = (raw || '').trim();
  if (!val) return false;
  if (val.startsWith('preset:')) return Boolean(BUILTIN_TEAM_PRESETS[val.slice(7)]);
  if (/^https?:\/\/\S+/i.test(val)) return true;
  if (/^\/[a-zA-Z0-9_./-]+$/.test(val)) return true;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);(base64|utf8|charset=utf-8),/i.test(val)
  ) {
    return val.length <= 140_000;
  }
  return false;
}

export function sanitizeStoredEscudoUrl(raw?: string | null): string | undefined {
  const val = (raw || '').trim();
  if (!val) return undefined;
  return isValidEscudoInput(val) ? val : undefined;
}

export interface ResolvedTeamEscudo {
  key: string;
  displayName: string;
  sigla: string;
  corPrimaria: string;
  corSecundaria: string;
  corDetalhe: string;
  pattern: EscudoPresetVisual['pattern'];
  imageUrl?: string;
  isCustom: boolean;
  isPlaceholder: boolean;
}

export function resolveTeamEscudo(params: {
  team?: TimeCampeonato | null;
  teamId?: string | null;
  nomeTime?: string | null;
  sigla?: string | null;
  corPrimaria?: string | null;
  corSecundaria?: string | null;
  escudoUrlOverride?: string | null;
  escudosEquipes?: Record<string, string> | null;
  escudosCollection?: Record<string, string> | null;
}): ResolvedTeamEscudo {
  const {
    team,
    teamId,
    nomeTime,
    sigla,
    corPrimaria,
    corSecundaria,
    escudoUrlOverride,
    escudosEquipes,
    escudosCollection,
  } = params;

  const displayName = team?.nomeTime || nomeTime || 'Equipe';
  const normFromName = normalizeTeamEscudoKey(displayName);
  const normFromId = normalizeTeamEscudoKey(team?.id || teamId);
  const key = normFromName || normFromId || 'equipe';

  const preset = BUILTIN_TEAM_PRESETS[normFromName] || BUILTIN_TEAM_PRESETS[normFromId];

  const hasExplicitOverride = escudoUrlOverride !== undefined;
  const overrideUrl = hasExplicitOverride ? sanitizeStoredEscudoUrl(escudoUrlOverride) : undefined;

  const refCandidates = [
    parseEscudoRefDocId(team?.escudoRef),
    parseEscudoRefDocId(team?.id),
    parseEscudoRefDocId(teamId),
    toEscudoDocId(team?.id),
    toEscudoDocId(teamId),
    toEscudoDocId(normFromName),
    toEscudoDocId(normFromId),
    parseEscudoRefDocId(team?.id ? escudosEquipes?.[team.id] : undefined),
    parseEscudoRefDocId(teamId ? escudosEquipes?.[teamId] : undefined),
    parseEscudoRefDocId(normFromName ? escudosEquipes?.[normFromName] : undefined),
    parseEscudoRefDocId(normFromId ? escudosEquipes?.[normFromId] : undefined),
  ].filter((id): id is string => Boolean(id));

  let collectionUrl: string | undefined;
  if (escudosCollection) {
    for (const candidateId of refCandidates) {
      const val = sanitizeStoredEscudoUrl(escudosCollection[candidateId]);
      if (val) {
        collectionUrl = val;
        break;
      }
    }
  }

  const teamUrl = sanitizeStoredEscudoUrl(team?.escudoUrl);
  const mapUrl =
    sanitizeStoredEscudoUrl(team?.id ? escudosEquipes?.[team.id] : undefined) ||
    sanitizeStoredEscudoUrl(teamId ? escudosEquipes?.[teamId] : undefined) ||
    sanitizeStoredEscudoUrl(normFromName ? escudosEquipes?.[normFromName] : undefined) ||
    sanitizeStoredEscudoUrl(normFromId ? escudosEquipes?.[normFromId] : undefined);

  const chosenUrl = hasExplicitOverride ? overrideUrl : collectionUrl || teamUrl || mapUrl;

  let presetOverride: EscudoPresetVisual | undefined;
  let imageUrl: string | undefined = chosenUrl;
  if (chosenUrl && chosenUrl.startsWith('preset:')) {
    presetOverride = BUILTIN_TEAM_PRESETS[chosenUrl.slice(7)];
    imageUrl = undefined;
  }

  const activePreset = presetOverride || preset;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const palette = FALLBACK_COLORS[hash % FALLBACK_COLORS.length];

  const resolvedPrimary =
    activePreset?.corPrimaria || team?.corPrimaria || corPrimaria || palette[0];
  const resolvedSecondary =
    activePreset?.corSecundaria || team?.corSecundaria || corSecundaria || palette[1];

  return {
    key,
    displayName,
    sigla: activePreset?.sigla || deriveTeamSigla(displayName, sigla || team?.sigla),
    corPrimaria: resolvedPrimary,
    corSecundaria: resolvedSecondary,
    corDetalhe: activePreset?.corDetalhe || resolvedSecondary,
    pattern: activePreset?.pattern || 'solid',
    imageUrl,
    isCustom: Boolean(imageUrl || presetOverride),
    isPlaceholder: isPlaceholderTeamName(displayName),
  };
}

export function collectKnownHistoricalTeamNames(
  campeoes: CampeaoHistorico[] = [],
  recopas: RecopaEdicao[] = [],
  escudosEquipes: Record<string, string> = {}
): string[] {
  const map = new Map<string, string>();
  const addName = (raw?: string | null) => {
    if (!raw || isPlaceholderTeamName(raw)) return;
    const cleanName = raw.replace(/\s*\([^)]*confirmar[^)]*\)/gi, '').trim();
    if (!cleanName || isPlaceholderTeamName(cleanName)) return;
    const key = normalizeTeamEscudoKey(cleanName);
    if (!key) return;
    // Pula os 5 clubes oficiais do campeonato atual (têm aba própria)
    if (
      key === 'boca juniors' ||
      key === 'cruzeiro' ||
      key === 'independiente del valle' ||
      key === 'penarol' ||
      key === 'river plate'
    ) {
      return;
    }
    if (!map.has(key)) {
      map.set(key, cleanName);
    }
  };

  for (const c of campeoes) {
    addName(c.nomeTimeCampeao);
    addName(c.nomeVice);
    for (const p of c.timesParticipantes || []) addName(p);
    for (const cls of c.classificacaoSnapshot || []) addName(cls.timeNome);
    for (const jg of c.jogosSnapshot || []) {
      addName(jg.timeA);
      addName(jg.timeB);
    }
  }
  for (const r of recopas) {
    addName(r.campeao1Semestre);
    addName(r.campeao2Semestre);
    addName(r.vencedorRecopa);
  }
  for (const k of Object.keys(escudosEquipes)) {
    const preset = BUILTIN_TEAM_PRESETS[k];
    if (!k.startsWith('time-') && !map.has(k)) {
      map.set(k, preset?.label || k.replace(/\b\w/g, (ch) => ch.toUpperCase()));
    }
  }

  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function buildTeamShieldSvgMarkup(resolved: ResolvedTeamEscudo): string {
  const { sigla, corPrimaria, corSecundaria, corDetalhe, pattern, key } = resolved;
  const uid = key.replace(/[^a-z0-9]/g, '') || 'team';
  const strokeMain =
    corPrimaria.toLowerCase() === '#ffffff' || corPrimaria.toLowerCase() === '#f8fafc'
      ? '#1E293B'
      : '#E2E8F0';

  let patternSvg = '';
  if (pattern === 'sash-h') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <rect x="0" y="21" width="64" height="22" fill="${corSecundaria}"/>
      <circle cx="22" cy="13" r="2.1" fill="${corSecundaria}"/>
      <circle cx="32" cy="11" r="2.4" fill="${corSecundaria}"/>
      <circle cx="42" cy="13" r="2.1" fill="${corSecundaria}"/>
    `;
  } else if (pattern === 'sash-diag') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <polygon points="-8,46 48,-8 72,12 12,72" fill="${corSecundaria}"/>
      ${
        corDetalhe && corDetalhe !== corPrimaria && corDetalhe !== corSecundaria
          ? `<polygon points="36,64 64,36 64,64" fill="${corDetalhe}" opacity="0.88"/>`
          : ''
      }
    `;
  } else if (pattern === 'stripes-v') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <rect x="10" y="0" width="9" height="64" fill="${corSecundaria}"/>
      <rect x="27.5" y="0" width="9" height="64" fill="${corSecundaria}"/>
      <rect x="45" y="0" width="9" height="64" fill="${corSecundaria}"/>
    `;
  } else if (pattern === 'stars-blue') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <circle cx="32" cy="32" r="21" fill="none" stroke="${corSecundaria}" stroke-opacity="0.4" stroke-width="1.5"/>
      <circle cx="32" cy="19" r="2.3" fill="${corSecundaria}"/>
      <circle cx="23" cy="25" r="2.1" fill="${corSecundaria}"/>
      <circle cx="41" cy="25" r="2.1" fill="${corSecundaria}"/>
      <circle cx="27" cy="33" r="2.1" fill="${corSecundaria}"/>
      <circle cx="37" cy="33" r="2.1" fill="${corSecundaria}"/>
    `;
  } else if (pattern === 'half') {
    patternSvg = `
      <rect x="0" y="0" width="32" height="64" fill="${corPrimaria}"/>
      <rect x="32" y="0" width="32" height="64" fill="${corSecundaria}"/>
    `;
  } else if (pattern === 'cross') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <rect x="25" y="0" width="14" height="64" fill="${corSecundaria}"/>
      <rect x="0" y="25" width="64" height="14" fill="${corSecundaria}"/>
    `;
  } else if (pattern === 'crown') {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <polygon points="20,21 25,12 32,19 39,12 44,21" fill="${corDetalhe}" stroke="${corSecundaria}" stroke-width="1"/>
      <rect x="10" y="45" width="44" height="6" rx="3" fill="${corSecundaria}" opacity="0.9"/>
    `;
  } else {
    patternSvg = `
      <rect x="0" y="0" width="64" height="64" fill="${corPrimaria}"/>
      <rect x="0" y="42" width="64" height="22" fill="${corSecundaria}" opacity="0.9"/>
    `;
  }

  const labelBannerBg =
    pattern === 'sash-h'
      ? corSecundaria
      : pattern === 'stars-blue'
      ? '#00247D'
      : 'rgba(7, 23, 22, 0.78)';
  const finalTextFill =
    pattern === 'sash-h' ? '#0F172A' : '#FFFFFF';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <defs>
      <clipPath id="clip-${uid}">
        <path d="M10 8 C10 6.5 11.2 5.5 12.6 5.5 L51.4 5.5 C52.8 5.5 54 6.5 54 8 L54 29 C54 44.5 41.5 55.5 32 59 C22.5 55.5 10 44.5 10 29 Z"/>
      </clipPath>
    </defs>
    <g clip-path="url(#clip-${uid})">
      ${patternSvg}
      ${
        pattern === 'stars-blue'
          ? ''
          : `<rect x="11" y="25" width="42" height="15" rx="4" fill="${labelBannerBg}"/>`
      }
    </g>
    <path d="M10 8 C10 6.5 11.2 5.5 12.6 5.5 L51.4 5.5 C52.8 5.5 54 6.5 54 8 L54 29 C54 44.5 41.5 55.5 32 59 C22.5 55.5 10 44.5 10 29 Z" fill="none" stroke="${strokeMain}" stroke-width="2.6"/>
    <text x="32" y="${pattern === 'stars-blue' ? '49' : '36.5'}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="${
      pattern === 'stars-blue' ? '10.5' : '11.5'
    }" letter-spacing="0.4" fill="${finalTextFill}">${sigla}</text>
  </svg>`;
}

export async function comprimirEscudoParaBase64(file: File): Promise<string> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (PNG, JPG, WebP ou SVG).');
  }

  // SVG leve preservado diretamente sem scripts
  if (file.type === 'image/svg+xml' && file.size <= 32 * 1024) {
    const text = await file.text();
    const sanitized = text
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
      .trim();
    if (sanitized.toLowerCase().includes('<svg')) {
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized)}`;
      if (encoded.length <= MAX_ESCUDO_DATA_URL_CHARS) {
        return encoded;
      }
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const trySizes = [128, 96, 80];
        for (const maxSide of trySizes) {
          const canvas = document.createElement('canvas');
          canvas.width = maxSide;
          canvas.height = maxSide;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas indisponível para processar o escudo.'));
            return;
          }
          ctx.clearRect(0, 0, maxSide, maxSide);
          const pad = Math.round(maxSide * 0.06);
          const inner = maxSide - pad * 2;
          const scale = Math.min(inner / Math.max(1, img.width), inner / Math.max(1, img.height));
          const drawW = Math.max(1, Math.round(img.width * scale));
          const drawH = Math.max(1, Math.round(img.height * scale));
          const dx = Math.round((maxSide - drawW) / 2);
          const dy = Math.round((maxSide - drawH) / 2);
          ctx.drawImage(img, dx, dy, drawW, drawH);

          // Prioriza WebP com transparência dentro de 24_000 caracteres
          for (const q of [0.85, 0.72, 0.56]) {
            const webp = canvas.toDataURL('image/webp', q);
            if (webp.startsWith('data:image/webp') && webp.length <= MAX_ESCUDO_DATA_URL_CHARS) {
              resolve(webp);
              return;
            }
          }
          const png = canvas.toDataURL('image/png');
          if (png.length <= MAX_ESCUDO_DATA_URL_CHARS) {
            resolve(png);
            return;
          }
        }

        // Último recurso compacto (80 px JPEG dentro do limite)
        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = 80;
        fallbackCanvas.height = 80;
        const fctx = fallbackCanvas.getContext('2d');
        if (!fctx) {
          reject(new Error('Falha ao comprimir o escudo.'));
          return;
        }
        const scale = Math.min(70 / Math.max(1, img.width), 70 / Math.max(1, img.height));
        const dw = Math.max(1, Math.round(img.width * scale));
        const dh = Math.max(1, Math.round(img.height * scale));
        fctx.fillStyle = '#0C2422';
        fctx.fillRect(0, 0, 80, 80);
        fctx.drawImage(img, Math.round((80 - dw) / 2), Math.round((80 - dh) / 2), dw, dh);
        for (const q of [0.76, 0.6, 0.45]) {
          const jpg = fallbackCanvas.toDataURL('image/jpeg', q);
          if (jpg.length <= MAX_ESCUDO_DATA_URL_CHARS) {
            resolve(jpg);
            return;
          }
        }
        reject(new Error('escudo complexo demais; use uma imagem mais simples'));
      };
      img.onerror = () => reject(new Error('Não foi possível decodificar a imagem do escudo.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}
