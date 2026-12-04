import { Associado } from '../types/club';

export const ADMIN_CELULAR = '75991997866';
export const ADMIN_NOME = 'Yuri Nogueira';
export const SENHA_PADRAO_UNICA = '987654321';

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
    timeId: 'time-idv',
    timeNome: 'Independiente del Valle',
  },
  {
    associadoId: 'assoc-of-01',
    nomeExibicao: 'Yuri Nogueira',
    timeId: 'time-cruzeiro',
    timeNome: 'Cruzeiro',
  },
] as const;

export function isCapitaoAutorizado(associadoId?: string | null): boolean {
  if (!associadoId) return false;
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
