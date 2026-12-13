import { Associado, TimeCampeonato } from '../types/club';

export const ADMIN_CELULAR = '75991997866';
export const ADMIN_NOME = 'Yuri Nogueira';
export const SENHA_PADRAO_UNICA = '987654321';
export const DEFAULT_PASSWORD_HASH =
  '0b34e38812cb2ccac341b0f6bd124b341978332f1b9ab7da6e4f3202e6031ad7';

// Somente os 6 integrantes da Diretoria / Súmula possuem perfil individual de edição
export const DIRETORIA_IDS = [
  'assoc-of-01', // Yuri Nogueira
  'assoc-of-28', // Quequeu
  'assoc-of-24', // Matheus Araújo
  'assoc-of-23', // Lismar (Mismá / Linsmar)
  'assoc-of-05', // Marcos
  'assoc-of-29', // Lucas Matos (Afastado / Machucado — ativo para diretoria/súmula)
] as const;

export function normalizarCelular(valor: string): string {
  return (valor || '').replace(/\D/g, '');
}

export function formatarCelular(valor: string): string {
  const digits = normalizarCelular(valor);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

export async function hashSenhaCelular(senha: string): Promise<string> {
  const clean = `baba-chacara-auth-v1:${senha.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(clean);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16)}`;
}

export function isDefaultPasswordHash(senhaHash?: string | null): boolean {
  return !senhaHash || senhaHash === DEFAULT_PASSWORD_HASH;
}

export async function verificarSenhaUnica(
  senhaDigitada: string,
  senhaHashCustomizada?: string
): Promise<boolean> {
  const limpa = senhaDigitada.trim();
  if (!limpa) return false;
  const hashDigitado = await hashSenhaCelular(limpa);
  if (senhaHashCustomizada) {
    return hashDigitado === senhaHashCustomizada;
  }
  const hashPadrao = await hashSenhaCelular(SENHA_PADRAO_UNICA);
  return hashDigitado === hashPadrao;
}

export function isDiretoriaId(id?: string | null): boolean {
  if (!id) return false;
  return (DIRETORIA_IDS as readonly string[]).includes(id);
}

export function isYuriDirecao(associado: Associado | null | undefined): boolean {
  if (!associado) return false;
  return (
    isDiretoriaId(associado.id) &&
    associado.perfil === 'direcao' &&
    associado.status === 'ativo' &&
    associado.aprovado !== false
  );
}

export interface CapitaoOficial {
  associadoId: string;
  nomeExibicao: string;
  timeId: string;
  timeNome: string;
}

export const CAPITAES_OFICIAIS: readonly CapitaoOficial[] = [
  {
    associadoId: 'assoc-of-13',
    nomeExibicao: 'Denilson',
    timeId: 'time-penarol',
    timeNome: 'Peñarol',
  },
  {
    associadoId: 'assoc-of-28',
    nomeExibicao: 'Quequeu',
    timeId: 'time-river',
    timeNome: 'River Plate',
  },
  {
    associadoId: 'assoc-of-05',
    nomeExibicao: 'Marcos',
    timeId: 'time-boca',
    timeNome: 'Boca Juniors',
  },
  {
    associadoId: 'assoc-of-07',
    nomeExibicao: 'Tauã (Tauan)',
    timeId: 'time-del-valle',
    timeNome: 'Independiente del Valle',
  },
  {
    associadoId: 'assoc-of-01',
    nomeExibicao: 'Yuri Nogueira',
    timeId: 'time-cruzeiro',
    timeNome: 'Cruzeiro',
  },
] as const;

export function getCapitaesObrigatoriosDosTimes(
  times: TimeCampeonato[],
  associados: Associado[]
): Array<{
  associado: Associado;
  time: TimeCampeonato;
}> {
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const result: Array<{ associado: Associado; time: TimeCampeonato }> = [];
  const seen = new Set<string>();

  for (const time of times.slice(0, 5)) {
    let cap: Associado | undefined;
    if (time.capitaoAssociadoId) {
      cap = assocMap.get(time.capitaoAssociadoId);
    }
    if (!cap) {
      cap = associados.find((a) => a.timeId === time.id && a.ehCapitao);
    }
    if (cap && !seen.has(cap.id)) {
      seen.add(cap.id);
      result.push({ associado: cap, time });
    }
  }
  return result;
}

export function isCapitaoAutorizado(
  associadoId?: string | null,
  times?: TimeCampeonato[],
  associados?: Associado[]
): boolean {
  if (!associadoId) return false;
  if (times && times.length > 0 && associados && associados.length > 0) {
    return getCapitaesObrigatoriosDosTimes(times, associados).some(
      (item) => item.associado.id === associadoId
    );
  }
  return CAPITAES_OFICIAIS.some((c) => c.associadoId === associadoId);
}

export function isYuriPrincipal(associado: Associado | null | undefined): boolean {
  if (!associado) return false;
  return associado.id === 'assoc-of-01' && isYuriDirecao(associado);
}

export function isAssociadoAprovado(associado: Associado | null | undefined): boolean {
  if (!associado) return false;
  return associado.status === 'ativo' && associado.aprovado !== false;
}
