import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  CapasConfig,
  ClubStoreState,
  ElencoJogador,
  FinanceiroConfig,
  Jogo,
  JogoEvento,
  MemorialData,
  Pagamento,
  ProcessoDisciplinarAnual,
  RecopaEdicao,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { chaveCanonicaJogo, ordenarJogos } from '../utils/tournamentEngine';
import { CAMP_ID_12_EDICAO } from '../config/edicao12Regras';

const CAMP_ID = CAMP_ID_12_EDICAO;
const COMP_DEZ_2026_ID = 'comp-2026-12';

export const INITIAL_TIMES: TimeCampeonato[] = [
  {
    id: 'time-boca',
    campeonatoId: CAMP_ID,
    slotNumero: 1,
    nomeTime: 'Boca Juniors',
    sigla: 'CABJ',
    definido: true,
    corPrimaria: '#1E3A8A',
    corSecundaria: '#FACC15',
    capitaoAssociadoId: 'assoc-of-05',
  },
  {
    id: 'time-cruzeiro',
    campeonatoId: CAMP_ID,
    slotNumero: 2,
    nomeTime: 'Cruzeiro',
    sigla: 'CRU',
    definido: true,
    corPrimaria: '#1D4ED8',
    corSecundaria: '#FFFFFF',
    capitaoAssociadoId: 'assoc-of-01',
  },
  {
    id: 'time-del-valle',
    campeonatoId: CAMP_ID,
    slotNumero: 3,
    nomeTime: 'Independiente del Valle',
    sigla: 'IDV',
    definido: true,
    corPrimaria: '#0F172A',
    corSecundaria: '#38BDF8',
    capitaoAssociadoId: 'assoc-of-07',
  },
  {
    id: 'time-penarol',
    campeonatoId: CAMP_ID,
    slotNumero: 4,
    nomeTime: 'Peñarol',
    sigla: 'PEN',
    definido: true,
    corPrimaria: '#111827',
    corSecundaria: '#F59E0B',
    capitaoAssociadoId: 'assoc-of-13',
  },
  {
    id: 'time-river',
    campeonatoId: CAMP_ID,
    slotNumero: 5,
    nomeTime: 'River Plate',
    sigla: 'CARP',
    definido: true,
    corPrimaria: '#DC2626',
    corSecundaria: '#FFFFFF',
    capitaoAssociadoId: 'assoc-of-28',
  },
];

// 28 Associados Oficiais da Associação Baba da Chácara
const OFFICIAL_ASSOCIATES_SEED: Array<{
  id: string;
  nome: string;
  apelido: string;
  perfil?: 'associado' | 'direcao';
  cargoDirecao?: string;
  telefone?: string;
  statusClinico?: 'ativo' | 'afastado_machucado';
  ehGoleiro?: boolean;
  ehCapitao?: boolean;
  timeId?: string;
  numeroCamisa?: number;
  observacoes?: string;
}> = [
  { id: 'assoc-of-01', nome: 'Yuri Nogueira', apelido: 'Yuri', telefone: '75991997866', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula · Presidente', ehCapitao: true, timeId: 'time-cruzeiro', numeroCamisa: 10 },
  { id: 'assoc-of-02', nome: 'Bruno', apelido: 'Bruno', timeId: 'time-del-valle', numeroCamisa: 81 },
  { id: 'assoc-of-03', nome: 'Gleidson', apelido: 'Gleidson', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-04', nome: 'Tiago Gonçalves', apelido: 'Tiago Gonçalves', timeId: 'time-boca', numeroCamisa: 7 },
  { id: 'assoc-of-05', nome: 'Marcos', apelido: 'Marcos', perfil: 'direcao', ehCapitao: true, cargoDirecao: 'Diretoria / Súmula · Capitão', timeId: 'time-boca', numeroCamisa: 8 },
  { id: 'assoc-of-06', nome: 'Gabriel Alves', apelido: 'Gabriel Alves', timeId: 'time-penarol', numeroCamisa: 8 },
  { id: 'assoc-of-07', nome: 'Tauan Matos', apelido: 'Tauan Matos', ehCapitao: true, cargoDirecao: 'Capitão de Equipe', timeId: 'time-del-valle', numeroCamisa: 76 },
  { id: 'assoc-of-08', nome: 'Graumman', apelido: 'Graumman', timeId: 'time-boca', numeroCamisa: 17 },
  { id: 'assoc-of-09', nome: 'Alex', apelido: 'Alex', timeId: 'time-del-valle', numeroCamisa: 7 },
  { id: 'assoc-of-10', nome: 'Léo Macedo', apelido: 'Léo Macedo', timeId: 'time-river', numeroCamisa: 3 },
  { id: 'assoc-of-11', nome: 'Pedro', apelido: 'Pedro', timeId: 'time-boca', numeroCamisa: 77 },
  { id: 'assoc-of-12', nome: 'Ronyelton', apelido: 'Ronyelton', timeId: 'time-penarol', numeroCamisa: 10, observacoes: 'Associado oficial (inscrito como Ronyelton no Peñarol)' },
  { id: 'assoc-of-13', nome: 'Denilson', apelido: 'Denilson', ehCapitao: true, cargoDirecao: 'Capitão de Equipe', timeId: 'time-penarol', numeroCamisa: 4 },
  { id: 'assoc-of-14', nome: 'Alan', apelido: 'Alan', timeId: 'time-boca', numeroCamisa: 5 },
  { id: 'assoc-of-15', nome: 'Gabriel Moraes', apelido: 'Gabriel Moraes', timeId: 'time-river', numeroCamisa: 99 },
  { id: 'assoc-of-16', nome: 'Boltinho', apelido: 'Boltinho', timeId: 'time-del-valle', numeroCamisa: 10 },
  { id: 'assoc-of-17', nome: 'André', apelido: 'André', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-18', nome: 'Matheus Costa', apelido: 'Matheus Costa', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-19', nome: 'Roniere', apelido: 'Roniere', timeId: 'time-penarol', numeroCamisa: 9 },
  { id: 'assoc-of-20', nome: 'Val', apelido: 'Val', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-21', nome: 'Taiuri Reis', apelido: 'Taiuri Reis', timeId: 'time-del-valle', numeroCamisa: 9 },
  { id: 'assoc-of-22', nome: 'Mbappe', apelido: 'Mbappe', timeId: 'time-penarol', numeroCamisa: 99 },
  { id: 'assoc-of-23', nome: 'Lismar', apelido: 'Lismar', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula', observacoes: 'Diretoria / Súmula (grafado também como Mismá / Linsmar)' },
  { id: 'assoc-of-24', nome: 'Matheus Araújo', apelido: 'Matheus Araújo', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula', timeId: 'time-cruzeiro', numeroCamisa: 8 },
  // Extras / Goleiros / Diretoria (25 a 29)
  { id: 'assoc-of-25', nome: 'Feliphe', apelido: 'Feliphe', timeId: 'time-boca', numeroCamisa: 10 },
  { id: 'assoc-of-26', nome: 'Álisson', apelido: 'Álisson', timeId: 'time-penarol', numeroCamisa: 23 },
  { id: 'assoc-of-27', nome: 'Tairan', apelido: 'Tairan', timeId: 'time-cruzeiro', numeroCamisa: 14 },
  { id: 'assoc-of-28', nome: 'Quequeu', apelido: 'Quequeu', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula · Goleiro', ehGoleiro: true, ehCapitao: true, timeId: 'time-river', numeroCamisa: 1 },
  { id: 'assoc-of-29', nome: 'Lucas Matos', apelido: 'Lucas Matos', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula', statusClinico: 'afastado_machucado', observacoes: 'Status: Afastado / Machucado — perfil ativo para atuar na diretoria/súmula' },
];

// 22 Convidados participantes do 12º Campeonato (completam os 45 atletas dos 5 elencos)
const GUEST_PLAYERS_SEED: Array<{
  id: string;
  nome: string;
  timeId: string;
  numeroCamisa: number;
  ehGoleiro?: boolean;
  substituidoPorLesao?: boolean;
  substituidoPorId?: string;
  substituiuAssociadoId?: string;
}> = [
  // Boca Juniors (3 convidados)
  { id: 'assoc-conv-01', nome: 'Dinho', timeId: 'time-boca', numeroCamisa: 18, ehGoleiro: true },
  { id: 'assoc-conv-02', nome: 'Júnior Prof', timeId: 'time-boca', numeroCamisa: 2 },
  { id: 'assoc-conv-03', nome: 'Tiago Ribeiro', timeId: 'time-boca', numeroCamisa: 11 },
  // Cruzeiro (6 convidados)
  { id: 'assoc-conv-04', nome: 'Ayrk', timeId: 'time-cruzeiro', numeroCamisa: 21 },
  { id: 'assoc-conv-05', nome: 'Ederson Paz (Geromel)', timeId: 'time-cruzeiro', numeroCamisa: 5 },
  { id: 'assoc-conv-06', nome: 'Erick', timeId: 'time-cruzeiro', numeroCamisa: 9 },
  { id: 'assoc-conv-07', nome: 'Jonnes', timeId: 'time-cruzeiro', numeroCamisa: 7 },
  { id: 'assoc-conv-08', nome: 'Léo Paredão', timeId: 'time-cruzeiro', numeroCamisa: 12, ehGoleiro: true },
  { id: 'assoc-conv-09', nome: 'Léo Santos', timeId: 'time-cruzeiro', numeroCamisa: 18 },
  // Independiente del Valle (4 convidados ativos + Kayo substituído por lesão)
  { id: 'assoc-conv-10', nome: 'Kayo Santos', timeId: 'time-del-valle', numeroCamisa: 8, substituidoPorLesao: true, substituidoPorId: 'assoc-conv-23' },
  { id: 'assoc-conv-23', nome: 'Jacaré', timeId: 'time-del-valle', numeroCamisa: 8, substituiuAssociadoId: 'assoc-conv-10' },
  { id: 'assoc-conv-11', nome: 'Lucas Couto', timeId: 'time-del-valle', numeroCamisa: 15 },
  { id: 'assoc-conv-12', nome: 'Railan Santos', timeId: 'time-del-valle', numeroCamisa: 23, ehGoleiro: true },
  { id: 'assoc-conv-13', nome: 'Rapha Freitas', timeId: 'time-del-valle', numeroCamisa: 14 },
  // Peñarol (3 convidados)
  { id: 'assoc-conv-14', nome: 'Daniel', timeId: 'time-penarol', numeroCamisa: 11 },
  { id: 'assoc-conv-15', nome: 'Liédson', timeId: 'time-penarol', numeroCamisa: 1, ehGoleiro: true },
  { id: 'assoc-conv-16', nome: 'Maddsaum', timeId: 'time-penarol', numeroCamisa: 5 },
  // River Plate (6 convidados)
  { id: 'assoc-conv-17', nome: 'José', timeId: 'time-river', numeroCamisa: 10 },
  { id: 'assoc-conv-18', nome: 'Júnior (Magrão)', timeId: 'time-river', numeroCamisa: 11 },
  { id: 'assoc-conv-19', nome: 'Igor', timeId: 'time-river', numeroCamisa: 9 },
  { id: 'assoc-conv-20', nome: 'Rafael Portugal', timeId: 'time-river', numeroCamisa: 4 },
  { id: 'assoc-conv-21', nome: 'Junior Gonçalves', timeId: 'time-river', numeroCamisa: 7 },
  { id: 'assoc-conv-22', nome: 'Ronieri Rios', timeId: 'time-river', numeroCamisa: 8 },
];

export const INITIAL_ASSOCIADOS: Associado[] = [
  ...OFFICIAL_ASSOCIATES_SEED.map((a) => ({
    id: a.id,
    nome: a.nome,
    apelido: a.apelido,
    telefone: a.telefone || '',
    email: '',
    posicao: (a.ehGoleiro ? 'Goleiro' : 'Linha') as Associado['posicao'],
    perfil: (a.perfil === 'direcao' ? 'direcao' : 'associado') as Associado['perfil'],
    ehAssociadoOficial: true,
    cargoDirecao: a.cargoDirecao,
    timeId: a.timeId,
    numeroCamisa: a.numeroCamisa,
    ehGoleiro: Boolean(a.ehGoleiro),
    ehCapitao: Boolean(a.ehCapitao),
    status: 'ativo' as const,
    statusClinico: a.statusClinico || 'ativo',
    aprovado: true,
    dataEntrada: '2026-01-10',
    observacoes: a.observacoes,
  })),
  ...GUEST_PLAYERS_SEED.map((g: {
    id: string;
    nome: string;
    timeId: string;
    numeroCamisa: number;
    ehGoleiro?: boolean;
    substituidoPorLesao?: boolean;
    substituidoPorId?: string;
    substituiuAssociadoId?: string;
  }) => ({
    id: g.id,
    nome: g.nome,
    apelido: g.nome,
    telefone: '',
    email: '',
    posicao: (g.ehGoleiro ? 'Goleiro' : 'Linha') as Associado['posicao'],
    perfil: 'visitante' as const,
    ehAssociadoOficial: false,
    cargoDirecao: 'Visitante Campeonato',
    timeId: g.substituidoPorLesao ? undefined : g.timeId,
    numeroCamisa: g.substituidoPorLesao ? undefined : g.numeroCamisa,
    ehGoleiro: Boolean(g.ehGoleiro),
    ehCapitao: false,
    status: 'ativo' as const,
    ...(g.substituidoPorLesao
      ? {
          statusClinico: 'afastado_machucado' as const,
          substituidoPorLesao: true,
          substituidoPorId: g.substituidoPorId,
          motivoAfastamento: 'Lesão — substituído por Jacaré no Independiente del Valle',
        }
      : {}),
    ...(g.substituiuAssociadoId
      ? {
          substituiuAssociadoId: g.substituiuAssociadoId,
        }
      : {}),
    aprovado: true,
    dataEntrada: g.id === 'assoc-conv-23' ? '2026-12-12' : '2026-11-20',
    observacoes: g.substituidoPorLesao
      ? 'Substituído por lesão no Independiente del Valle por Jacaré.'
      : g.substituiuAssociadoId
      ? 'Entrou no Independiente del Valle substituindo Kayo Santos por lesão.'
      : 'Visitante inscrito no 12º Campeonato',
  })),
];

export const INITIAL_ELENCO_JOGADORES: ElencoJogador[] = INITIAL_ASSOCIADOS.filter(
  (a) => Boolean(a.timeId && a.numeroCamisa && !a.substituidoPorLesao)
)
  .sort((a, b) => (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99))
  .map((a) => ({
    id: `elenco-${a.timeId}-${a.numeroCamisa}`,
    campeonatoId: CAMP_ID,
    timeId: a.timeId!,
    associadoId: a.id,
    numeroCamisa: a.numeroCamisa!,
    ehGoleiro: Boolean(a.ehGoleiro),
    ehCapitao: Boolean(a.ehCapitao),
  }));

export const RODADA_1_SEED_VERSION = 3;
export const RODADA_2_SYNC_VERSION = 3;
export const RODADA_3_FINAL_SYNC_VERSION = 1;
export const SUMULA_GOLS_CARTOES_SYNC_VERSION = 1;
export const OBS_CONFERENCIA_MINUTO_NAO_INFORMADO =
  'Minuto não registrado (dados do Copa Fácil)';

const teamRosterIds = (teamId: string): string[] =>
  INITIAL_ASSOCIADOS.filter((a) => a.timeId === teamId && !a.substituidoPorLesao).map((a) => a.id);

const r1DelValleRosterIds = (): string[] => {
  const base = teamRosterIds('time-del-valle').filter((id) => id !== 'assoc-conv-23');
  if (!base.includes('assoc-conv-10')) base.push('assoc-conv-10');
  return base;
};

export const JOGOS_OFICIAIS_12_EDICAO: Jogo[] = [
  // 1ª Rodada — sáb., 05/12 • CHÁCARA ALEGRIA [ENCERRADOS]
  {
    id: 'jogo-01',
    campeonatoId: CAMP_ID,
    numeroJogo: 1,
    ordem: 1,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-river',
    placarMandante: 1,
    placarVisitante: 2,
    horario: '15:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 15:50',
    status: 'finalizado',
    observacoes:
      'Gols: Daniel (Peñarol); Igor, Gabriel Moraes (River Plate). Amarelos: Roniere, Álisson (Peñarol). Reserva River Plate: 11 Júnior (Magrão).',
  },
  {
    id: 'jogo-02',
    campeonatoId: CAMP_ID,
    numeroJogo: 2,
    ordem: 2,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-del-valle',
    placarMandante: 1,
    placarVisitante: 0,
    horario: '16:10',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:10',
    status: 'finalizado',
    observacoes: 'Gol: Pedro (Boca Juniors). Amarelo: Taiuri Reis (Independiente del Valle).',
  },
  {
    id: 'jogo-03',
    campeonatoId: CAMP_ID,
    numeroJogo: 3,
    ordem: 3,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 0,
    placarVisitante: 1,
    horario: '16:30',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:30',
    status: 'finalizado',
    observacoes: 'Gol: Erick (Cruzeiro).',
  },
  {
    id: 'jogo-04',
    campeonatoId: CAMP_ID,
    numeroJogo: 4,
    ordem: 4,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-boca',
    placarMandante: 0,
    placarVisitante: 2,
    horario: '16:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:50',
    status: 'finalizado',
    observacoes: 'Gols: Feliphe, Tiago Ribeiro (Boca Juniors).',
  },
  {
    id: 'jogo-05',
    campeonatoId: CAMP_ID,
    numeroJogo: 5,
    ordem: 5,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 0,
    placarVisitante: 1,
    horario: '17:10',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:10',
    status: 'finalizado',
    observacoes: 'Gol: Tairan (Cruzeiro).',
  },
  {
    id: 'jogo-06',
    campeonatoId: CAMP_ID,
    numeroJogo: 6,
    ordem: 6,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-boca',
    placarMandante: 1,
    placarVisitante: 1,
    horario: '17:30',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:30',
    status: 'finalizado',
    observacoes:
      'Gols: Ronyelton (Peñarol); Feliphe (Boca Juniors). Amarelos: Roniere, Mbappe (Peñarol); Tiago Gonçalves (Boca Juniors).',
  },
  {
    id: 'jogo-07',
    campeonatoId: CAMP_ID,
    numeroJogo: 7,
    ordem: 7,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-del-valle',
    placarMandante: 1,
    placarVisitante: 0,
    horario: '17:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:50',
    status: 'finalizado',
    observacoes:
      'Gol: Taiuri Reis (contra, a favor do River Plate). Amarelos: Junior Gonçalves (River Plate); Taiuri Reis, Boltinho, Lucas Couto (IDV). Vermelho: Alex (IDV).',
  },

  // 2ª Rodada — 12/12/2026 (Sábado) — Chácara Alegria
  {
    id: 'jogo-08',
    campeonatoId: CAMP_ID,
    numeroJogo: 8,
    ordem: 8,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 1,
    placarVisitante: 1,
    horario: '15:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 15:50',
    status: 'finalizado',
    observacoes: 'Gols: Junior Gonçalves (River Plate); Tairan (Cruzeiro).',
  },
  {
    id: 'jogo-09',
    campeonatoId: CAMP_ID,
    numeroJogo: 9,
    ordem: 9,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-del-valle',
    placarMandante: 4,
    placarVisitante: 1,
    horario: '16:10',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:10',
    status: 'finalizado',
    observacoes: 'Gols: Gabriel Alves, Roniere (3) (Peñarol); Boltinho (Independiente del Valle).',
  },
  {
    id: 'jogo-10',
    campeonatoId: CAMP_ID,
    numeroJogo: 10,
    ordem: 10,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: 2,
    placarVisitante: 2,
    horario: '16:30',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:30',
    status: 'finalizado',
    observacoes: 'Gols: Pedro, Júnior Prof (Boca Juniors); Jonnes, Tairan (Cruzeiro).',
  },
  {
    id: 'jogo-11',
    campeonatoId: CAMP_ID,
    numeroJogo: 11,
    ordem: 11,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-penarol',
    placarMandante: 0,
    placarVisitante: 0,
    horario: '16:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:50',
    status: 'finalizado',
    observacoes: 'Amarelo: Rafael Portugal (River Plate).',
  },
  {
    id: 'jogo-12',
    campeonatoId: CAMP_ID,
    numeroJogo: 12,
    ordem: 12,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-boca',
    placarMandante: 0,
    placarVisitante: 2,
    horario: '17:10',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:10',
    status: 'finalizado',
    observacoes:
      'Gols: Tiago Ribeiro, Pedro (Boca Juniors). Amarelos: Taiuri Reis (Independiente del Valle); Dinho (Boca Juniors).',
  },
  {
    id: 'jogo-13',
    campeonatoId: CAMP_ID,
    numeroJogo: 13,
    ordem: 13,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-penarol',
    placarMandante: 2,
    placarVisitante: 0,
    horario: '17:30',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:30',
    status: 'finalizado',
    observacoes: 'Gols: Jonnes, Yuri (Cruzeiro).',
  },
  {
    id: 'jogo-14',
    campeonatoId: CAMP_ID,
    numeroJogo: 14,
    ordem: 14,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-river',
    placarMandante: 5,
    placarVisitante: 0,
    horario: '17:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:50',
    status: 'finalizado',
    observacoes: 'Gols: Tiago Ribeiro, Pedro, Feliphe (3) (Boca Juniors).',
  },

  // 3ª Rodada — 19/12/2026 (Sábado) — Chácara Alegria
  {
    id: 'jogo-15',
    campeonatoId: CAMP_ID,
    numeroJogo: 15,
    ordem: 15,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-del-valle',
    placarMandante: null,
    placarVisitante: null,
    horario: '15:50',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 15:50',
    status: 'agendado',
  },
  {
    id: 'jogo-16',
    campeonatoId: CAMP_ID,
    numeroJogo: 16,
    ordem: 16,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-penarol',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:10',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 16:10',
    status: 'agendado',
  },
  {
    id: 'jogo-17',
    campeonatoId: CAMP_ID,
    numeroJogo: 17,
    ordem: 17,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-river',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:30',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 16:30',
    status: 'agendado',
  },
  {
    id: 'jogo-18',
    campeonatoId: CAMP_ID,
    numeroJogo: 18,
    ordem: 18,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:50',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 16:50',
    status: 'agendado',
  },
  {
    id: 'jogo-19',
    campeonatoId: CAMP_ID,
    numeroJogo: 19,
    ordem: 19,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-penarol',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:10',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 17:10',
    status: 'agendado',
  },
  {
    id: 'jogo-20',
    campeonatoId: CAMP_ID,
    numeroJogo: 20,
    ordem: 20,
    fase: 'returno',
    rodada: 3,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-river',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:30',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 17:30',
    status: 'agendado',
  },

  // Jogo 21 — Grande Final (18:00)
  {
    id: 'jogo-21',
    campeonatoId: CAMP_ID,
    numeroJogo: 21,
    ordem: 21,
    fase: 'final',
    rodada: 4,
    timeMandanteId: '',
    timeVisitanteId: '',
    placarMandante: null,
    placarVisitante: null,
    horario: '18:00',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 18:00 · FINAL',
    rotuloConfronto: '1º Colocado × 2º Colocado',
    status: 'agendado',
    observacoes: 'Disputada entre 1º Colocado x 2º Colocado da classificação geral. Em caso de empate, decisão nos pênaltis.',
  },
];

function normalizeTableTeamName(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function gerarTabelaTurnoReturno(times: TimeCampeonato[], campeonatoId: string): Jogo[] {
  const lockedTimes = times.slice(0, 5);
  if (campeonatoId === CAMP_ID) {
    const matchedOfficialIdBySourceId = new Map<string, string>();
    for (const official of INITIAL_TIMES) {
      const targetNorm = normalizeTableTeamName(official.nomeTime);
      const found = lockedTimes.find(
        (t) =>
          t.id === official.id || normalizeTableTeamName(t.nomeTime) === targetNorm
      );
      if (found) {
        matchedOfficialIdBySourceId.set(official.id, found.id);
      }
    }
    const resolvedJogos = JOGOS_OFICIAIS_12_EDICAO.filter(
      (j) =>
        j.fase === 'final' ||
        (matchedOfficialIdBySourceId.has(j.timeMandanteId) &&
          matchedOfficialIdBySourceId.has(j.timeVisitanteId))
    ).map((j) => ({
      ...j,
      timeMandanteId: matchedOfficialIdBySourceId.get(j.timeMandanteId) || j.timeMandanteId,
      timeVisitanteId: matchedOfficialIdBySourceId.get(j.timeVisitanteId) || j.timeVisitanteId,
    }));
    if (resolvedJogos.length > 0) {
      return resolvedJogos;
    }
    return [];
  }

  const ids = [...lockedTimes]
    .sort((a, b) => a.slotNumero - b.slotNumero)
    .map((t) => t.id);

  if (ids.length < 2) return [];

  const jogos: Jogo[] = [];
  let count = 1;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      jogos.push({
        id: `jogo-auto-${count}`,
        campeonatoId,
        numeroJogo: count,
        fase: 'turno',
        rodada: 1,
        timeMandanteId: ids[i],
        timeVisitanteId: ids[j],
        placarMandante: null,
        placarVisitante: null,
        rotuloData: 'Sábado · 1ª Fase',
        status: 'agendado',
      });
      count++;
      jogos.push({
        id: `jogo-auto-${count}`,
        campeonatoId,
        numeroJogo: count,
        fase: 'returno',
        rodada: 2,
        timeMandanteId: ids[j],
        timeVisitanteId: ids[i],
        placarMandante: null,
        placarVisitante: null,
        rotuloData: 'Sábado · Fase Classificatória',
        status: 'agendado',
      });
      count++;
    }
  }
  const seenKeys = new Set<string>();
  const deduped: Jogo[] = [];
  for (const j of jogos) {
    const key = chaveCanonicaJogo(j);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(j);
  }
  return deduped;
}

const INITIAL_PARTICIPACOES = INITIAL_ASSOCIADOS.filter((a) => a.ehAssociadoOficial).map((a) => ({
  id: `part-dez-${a.id}`,
  competenciaId: COMP_DEZ_2026_ID,
  associadoId: a.id,
  status: 'pendente' as const,
  dataAviso: null,
  dataPagamento: null,
}));

const INITIAL_PAGAMENTOS: Pagamento[] = [];

function makeElencoItem(
  idSuffix: string,
  nome: string,
  opts: Omit<CampeaoElencoItem, 'id' | 'nome'> = {}
): CampeaoElencoItem {
  return {
    id: `el-${idSuffix}`,
    nome,
    ...opts,
  };
}

export const INITIAL_CAMPEOES: CampeaoHistorico[] = [
  {
    id: 'hist-12',
    numeroEdicao: 12,
    rotuloEdicao: '12ª Edição',
    semestre: 2,
    ano: 2026,
    temaCampeonato: 'Libertadores da América 2026',
    nomeCopa: 'Copa Baba da Chácara',
    formato: '5 times em 3 sábados (20 jogos) + Final (Jogo 21)',
    dataInicio: '2026-12-05',
    nomeTimeCampeao: 'Em disputa (Final dia 19/12)',
    nomeVice: 'A definir',
    artilheiro: 'Em disputa',
    observacoes: '5 equipes · 20 jogos classificatórios + Grande Final na Chácara Alegria.',
    timesParticipantes: ['Boca Juniors', 'Cruzeiro', 'Independiente del Valle', 'Peñarol', 'River Plate'],
    jogadoresCampeoes: [],
    elencoDetalhado: [],
    placarFinal: 'A disputar em 19/12',
  },
  {
    id: 'hist-11',
    numeroEdicao: 11,
    rotuloEdicao: '11ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'Copa do Nordeste',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'Confiança',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Confirmar se a 11ª edição oficial corresponde à Copa do Nordeste (anteriormente constava Copa do Mundo 2026 no aplicativo).',
    timesParticipantes: [],
    jogadoresCampeoes: [],
    elencoDetalhado: [],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'No app anterior constava "Copa do Mundo 2026" como tema da 11ª edição; confirmar Copa do Nordeste / Confiança.',
  },
  {
    id: 'hist-copa-vm-inter',
    numeroEdicao: 1,
    rotuloEdicao: '1ª Copa Vinícius Moreira · Reg. A',
    semestre: 1,
    ano: 2025,
    temaCampeonato: 'Copa Vinícius Moreira (Edição em homenagem a Bolt)',
    nomeCopa: 'Copa Vinícius Moreira',
    formato: 'Torneio de meio do ano',
    dataInicio: '2025-05-25',
    nomeTimeCampeao: 'Internazionale',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Torneio do meio do ano em homenagem a Vinícius "Bolt" Moreira (início em 25/05/2025).',
    timesParticipantes: [],
    jogadoresCampeoes: [],
    elencoDetalhado: [],
    confirmar: true,
    confirmarMotivo: 'Foram informados dois campeões para a 1ª Copa Vinícius Moreira (Internazionale e Seleção Holandesa). Confirmar qual edição cada equipe venceu.',
  },
  {
    id: 'hist-copa-vm-holanda',
    numeroEdicao: 1,
    rotuloEdicao: 'Copa Vinícius Moreira · Reg. B',
    semestre: null,
    ano: 2025,
    temaCampeonato: 'Copa Vinícius Moreira (Seleção Holandesa)',
    nomeCopa: 'Copa Vinícius Moreira',
    formato: 'Torneio de meio do ano',
    dataInicio: '2025-05-25',
    nomeTimeCampeao: 'Seleção Holandesa',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Torneio em homenagem a Vinícius "Bolt" Moreira (grafia corrigida de Moreno para Moreira).',
    timesParticipantes: [],
    jogadoresCampeoes: [],
    elencoDetalhado: [],
    confirmar: true,
    confirmarMotivo: 'Confirmar a edição exata vencida pela Seleção Holandesa na Copa Vinícius Moreira (1ª edição em 25/05/2025 ou outra).',
  },
  {
    id: 'hist-10',
    numeroEdicao: 10,
    rotuloEdicao: '10ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'Premier League',
    nomeCopa: 'Copa Baba da Chácara',
    formato: '5 times',
    nomeTimeCampeao: 'Chelsea',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Edição com tema Premier League.',
    timesParticipantes: ['Chelsea', 'Arsenal', 'Liverpool', 'Leicester', 'Manchester City'],
    jogadoresCampeoes: [
      'Eliabe',
      'Gabriel Alves',
      'Josuel',
      'Júnior Prof',
      'Railan (goleiro)',
      'Tairan',
      'Tayuri',
      'Thiago',
      'Yuri (capitão)',
    ],
    elencoDetalhado: [
      makeElencoItem('10-1', 'Eliabe'),
      makeElencoItem('10-2', 'Gabriel Alves', { associadoId: 'assoc-of-06' }),
      makeElencoItem('10-3', 'Josuel'),
      makeElencoItem('10-4', 'Júnior Prof', { associadoId: 'assoc-conv-02' }),
      makeElencoItem('10-5', 'Railan', { associadoId: 'assoc-conv-12', ehGoleiro: true }),
      makeElencoItem('10-6', 'Tairan', { associadoId: 'assoc-of-27' }),
      makeElencoItem('10-7', 'Tayuri', { associadoId: 'assoc-of-21' }),
      makeElencoItem('10-8', 'Thiago'),
      makeElencoItem('10-9', 'Yuri', { associadoId: 'assoc-of-01', ehCapitao: true }),
    ],
  },
  {
    id: 'hist-9',
    numeroEdicao: 9,
    rotuloEdicao: '9ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'Copa América',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'Argentina',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Campeã Argentina. Confirmar se Adriano foi o goleiro desta edição.',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Tauan',
      'Daniel',
      'Mbappé',
      'Alex',
      'Adriano (goleiro - Confirmar)',
      'Ederson',
      'Matheus Araújo',
      'David',
      'Tayuri',
    ],
    elencoDetalhado: [
      makeElencoItem('9-1', 'Tauan', { associadoId: 'assoc-of-07' }),
      makeElencoItem('9-2', 'Daniel', { associadoId: 'assoc-conv-14' }),
      makeElencoItem('9-3', 'Mbappé', { associadoId: 'assoc-of-22' }),
      makeElencoItem('9-4', 'Alex', { associadoId: 'assoc-of-09' }),
      makeElencoItem('9-5', 'Adriano', {
        ehGoleiro: true,
        confirmar: true,
        observacao: 'Confirmar se foi o goleiro campeão',
      }),
      makeElencoItem('9-6', 'Ederson', { associadoId: 'assoc-conv-05' }),
      makeElencoItem('9-7', 'Matheus Araújo', { associadoId: 'assoc-of-24' }),
      makeElencoItem('9-8', 'David', { associadoId: 'assoc-of-16' }),
      makeElencoItem('9-9', 'Tayuri', { associadoId: 'assoc-of-21' }),
    ],
    confirmar: true,
    confirmarMotivo: 'Confirmar se Adriano atuou como goleiro campeão da Argentina na 9ª edição.',
  },
  {
    id: 'hist-8',
    numeroEdicao: 8,
    rotuloEdicao: '8ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'Champions League',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'Bayern de Munique',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Informada originalmente como 9ª edição; alocada como 8ª edição pois a 9ª edição é Copa América (Argentina).',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Yuri',
      'Eliabe',
      'Diego',
      'Matheus Grauman',
      'Dinho (goleiro)',
      'Tayuri',
      'Ederson',
      'Marcos Ribeiro',
      'Anderson',
    ],
    elencoDetalhado: [
      makeElencoItem('8-1', 'Yuri', { associadoId: 'assoc-of-01' }),
      makeElencoItem('8-2', 'Eliabe'),
      makeElencoItem('8-3', 'Diego'),
      makeElencoItem('8-4', 'Matheus Grauman', { associadoId: 'assoc-of-08' }),
      makeElencoItem('8-5', 'Dinho', { associadoId: 'assoc-conv-01', ehGoleiro: true }),
      makeElencoItem('8-6', 'Tayuri', { associadoId: 'assoc-of-21' }),
      makeElencoItem('8-7', 'Ederson', { associadoId: 'assoc-conv-05' }),
      makeElencoItem('8-8', 'Marcos Ribeiro'),
      makeElencoItem('8-9', 'Anderson'),
    ],
    confirmar: true,
    confirmarMotivo: 'Confirmar numeração como 8ª edição (foi informada como "9ª", porém a 9ª já é Copa América — Argentina).',
  },
  {
    id: 'hist-7',
    numeroEdicao: 7,
    rotuloEdicao: '7ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'Sem times nomeados, jogado com coletes (parecido com um quadrangular)',
    nomeTimeCampeao: 'Time Laranja (colete)',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Disputada com coletes sem nomes de clubes (formato semelhante a quadrangular).',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Lucas Matos',
      'Marcos Ribeiro',
      'Vinícius Lima',
      'Mateuzinho',
      'Marcos Talisca',
      'Tayuri',
      'Galego',
      'Vago (Goleiro - A preencher)',
    ],
    elencoDetalhado: [
      makeElencoItem('7-1', 'Lucas Matos', { associadoId: 'assoc-of-29' }),
      makeElencoItem('7-2', 'Marcos Ribeiro'),
      makeElencoItem('7-3', 'Vinícius Lima'),
      makeElencoItem('7-4', 'Mateuzinho'),
      makeElencoItem('7-5', 'Marcos Talisca'),
      makeElencoItem('7-6', 'Tayuri', { associadoId: 'assoc-of-21' }),
      makeElencoItem('7-7', 'Galego'),
      makeElencoItem('7-8', 'A preencher', {
        ehGoleiro: true,
        vagaPreencher: true,
        observacao: 'Vaga de goleiro',
      }),
    ],
  },
  {
    id: 'hist-6',
    numeroEdicao: 6,
    rotuloEdicao: '6ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'A definir',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Elenco parcial confirmado com 3 vagas a preencher pela Direção.',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Diego',
      'Grauman',
      'Marcos Talisca',
      'Anderson',
      'A preencher',
      'A preencher',
      'A preencher',
    ],
    elencoDetalhado: [
      makeElencoItem('6-1', 'Diego'),
      makeElencoItem('6-2', 'Grauman', { associadoId: 'assoc-of-08' }),
      makeElencoItem('6-3', 'Marcos Talisca'),
      makeElencoItem('6-4', 'Anderson'),
      makeElencoItem('6-5', 'A preencher', { vagaPreencher: true }),
      makeElencoItem('6-6', 'A preencher', { vagaPreencher: true }),
      makeElencoItem('6-7', 'A preencher', { vagaPreencher: true }),
    ],
    confirmar: true,
    confirmarMotivo: 'Confirmar nome do time/cor campeã da 6ª edição (atualmente "A definir") e completar as 3 vagas do elenco.',
  },
  {
    id: 'hist-5',
    numeroEdicao: 5,
    rotuloEdicao: '5ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'A preencher',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Elenco campeão da 5ª edição informado pela Diretoria; nome do time e vínculos marcados aguardam confirmação.',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Afonso',
      'Marcos Talisca',
      'Matheus Araújo',
      'Ralian (goleiro)',
      'Antônio',
      'Bruno Sobral',
      'Boltinho',
    ],
    elencoDetalhado: [
      makeElencoItem('5-1', 'Afonso', { confirmar: true, observacao: 'Vincular perfil' }),
      makeElencoItem('5-2', 'Marcos Talisca', { confirmar: true, observacao: 'Confirmar vínculo no cadastro' }),
      makeElencoItem('5-3', 'Matheus Araújo', { associadoId: 'assoc-of-24' }),
      makeElencoItem('5-4', 'Ralian', {
        ehGoleiro: true,
        confirmar: true,
        observacao: 'Confirmar se é Railan Santos',
      }),
      makeElencoItem('5-5', 'Antônio', { confirmar: true, observacao: 'Vincular perfil' }),
      makeElencoItem('5-6', 'Bruno Sobral'),
      makeElencoItem('5-7', 'Boltinho', { associadoId: 'assoc-of-16' }),
    ],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'Confirmar o nome do time campeão da 5ª edição e os vínculos marcados no elenco.',
  },
  {
    id: 'hist-4',
    numeroEdicao: 4,
    rotuloEdicao: '4ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'Time Verde',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Campeão: Time Verde. Confirmar vínculos marcados no elenco.',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Junior Professor',
      'Edersin (Geromel)',
      'Adriano (goleiro)',
      'Afonso',
      'Eliab',
      'Matheusinho',
    ],
    elencoDetalhado: [
      makeElencoItem('4-1', 'Junior Professor', { associadoId: 'assoc-conv-02' }),
      makeElencoItem('4-2', 'Edersin (Geromel)', {
        confirmar: true,
        observacao: 'Confirmar se corresponde a Ederson Paz (Geromel)',
      }),
      makeElencoItem('4-3', 'Adriano', { ehGoleiro: true }),
      makeElencoItem('4-4', 'Afonso', { confirmar: true, observacao: 'Vincular perfil' }),
      makeElencoItem('4-5', 'Eliab'),
      makeElencoItem('4-6', 'Matheusinho', {
        confirmar: true,
        observacao: 'Confirmar se corresponde a Mateuzinho',
      }),
    ],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'Confirmar vínculos de Edersin (Geromel), Afonso e Matheusinho na 4ª edição.',
  },
  {
    id: 'hist-3',
    numeroEdicao: 3,
    rotuloEdicao: '3ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'A preencher',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Elenco campeão da 3ª edição informado pela Diretoria; nome do time e vínculos marcados aguardam confirmação.',
    timesParticipantes: [],
    jogadoresCampeoes: ['Hugo', 'Junior Professor', 'Caça Rato', 'Léo'],
    elencoDetalhado: [
      makeElencoItem('3-1', 'Hugo', { confirmar: true, observacao: 'Vincular perfil' }),
      makeElencoItem('3-2', 'Junior Professor', { associadoId: 'assoc-conv-02' }),
      makeElencoItem('3-3', 'Caça Rato'),
      makeElencoItem('3-4', 'Léo', { confirmar: true, observacao: 'Vincular perfil' }),
    ],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'Confirmar o nome do time campeão da 3ª edição e os vínculos de Hugo e Léo.',
  },
  {
    id: 'hist-2',
    numeroEdicao: 2,
    rotuloEdicao: '2ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'Time Azul',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Campeão: Time Azul. Confirmar vínculos marcados no elenco.',
    timesParticipantes: [],
    jogadoresCampeoes: [
      'Adriano (goleiro)',
      'Clayton',
      'Antônio',
      'Flávio',
      'Lucas',
      'Junior Professor',
      'Luiz Jr',
      'Léo',
    ],
    elencoDetalhado: [
      makeElencoItem('2-1', 'Adriano', { ehGoleiro: true }),
      makeElencoItem('2-2', 'Clayton'),
      makeElencoItem('2-3', 'Antônio', { confirmar: true, observacao: 'Vincular perfil' }),
      makeElencoItem('2-4', 'Flávio'),
      makeElencoItem('2-5', 'Lucas'),
      makeElencoItem('2-6', 'Junior Professor', { associadoId: 'assoc-conv-02' }),
      makeElencoItem('2-7', 'Luiz Jr'),
      makeElencoItem('2-8', 'Léo', { confirmar: true, observacao: 'Vincular perfil' }),
    ],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'Confirmar vínculos de Antônio e Léo na 2ª edição.',
  },
  {
    id: 'hist-1',
    numeroEdicao: 1,
    rotuloEdicao: '1ª Edição',
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'A preencher',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Apenas Junior Professor informado até o momento para a 1ª edição.',
    timesParticipantes: [],
    jogadoresCampeoes: ['Junior Professor'],
    elencoDetalhado: [
      makeElencoItem('1-1', 'Junior Professor', { associadoId: 'assoc-conv-02' }),
    ],
    placarFinal: '',
    confirmar: true,
    confirmarMotivo: 'Elenco campeão da 1ª edição possivelmente incompleto: só um nome informado.',
  },
];

export const FINANCEIRO_CATEGORIAS_SAIDA_PADRAO: string[] = [
  'Arbitragem',
  'Bola e material',
  'Coletes e uniformes',
  'Troféus e medalhas',
  'Aluguel da chácara/quadra',
  'Água e gelo',
  'Confraternização',
  'Premiação',
  'Outros',
];

export const INITIAL_FINANCEIRO_CONFIG: FinanceiroConfig = {
  saldoInicial: 0,
  saldoInicialData: '2026-12-01',
  categoriasSaida: FINANCEIRO_CATEGORIAS_SAIDA_PADRAO,
  mostrarCaixaEGastos: false,
  mostrarRecebimentos: false,
  mostrarNomes: false,
  atualizadoPor: 'Yuri Nogueira',
  atualizadoEm: '2026-12-01T00:00:00.000Z',
};

export const INITIAL_CAPAS_CONFIG: CapasConfig = {
  baba: 1,
  quadrangularCampeao: 2,
  campeonatoCampeao: 5,
  campeonatoVice: 3,
};

export const INITIAL_DISCIPLINA_REGULAMENTO_ANUAL = [
  '1. Esta Comissão Disciplinar Anual rege exclusivamente os Babas de sábado e Quadrangulares realizados pelo Baba da Chácara durante o ano.',
  '2. Cartões e ocorrências disciplinares de Campeonatos oficiais e da Copa Vinícius Moreira seguem regulamento próprio e exclusivo no ambiente Campeonatos — sem gerar suspensão automática nos Babas de sábado.',
  '3. Faltas graves, agressões, desrespeito ao árbitro/direção ou conduta antidesportiva nos Babas de sábado podem gerar suspensão de Babas e multa disciplinar.',
  '4. Multas aplicadas pela Comissão passam a constar automaticamente no Financeiro do atleta e no controle "A receber" da Presidência.',
  '5. Jogadores com suspensão ativa no Baba de Sábado ficam sinalizados na lista de Associados e na aba Calendário até o cumprimento integral.',
].join('\n');

export const INITIAL_REGULAMENTO_CAMPEONATOS_EXCLUSIVO = [
  '1. Este regulamento aplica-se exclusivamente aos Campeonatos oficiais do Baba da Chácara e à Copa Vinícius Moreira (sem interferir nos Babas de sábado comuns).',
  '2. Acúmulo de 3 cartões amarelos ou recebimento de cartão vermelho direto em jogo oficial gera suspensão automática para a partida/rodada seguinte do Campeonato.',
  '3. Ocorrências disciplinares de Campeonato (como cartões vermelhos aplicados em súmula — inclusive o cartão vermelho da 1ª Rodada) são avaliadas e cumpridas exclusivamente dentro das regras do Campeonato.',
  '4. Critérios oficiais de classificação: 1º Pontos ganhos; 2º Vitórias; 3º Confronto direto (quando empate entre 2 times); 4º Saldo de gols; 5º Gols pró; 6º Menos vermelhos; 7º Menos amarelos.',
  '5. As votações de Time Ideal / Melhor do Dia são agrupadas por dia real de jogo e abertas a Capitães/Presidência (Time Ideal + Melhor) e Convidados (Melhor). Já a eleição de Capitães dos próximos campeonatos é restrita exclusivamente aos Associados oficiais.',
].join('\n');

export const INITIAL_ELEICAO_CAPITAES_CONFIG = {
  edicaoKey: 'copa_2027',
  titulo: 'Votação de Capitães — Somente Associados',
  edicaoAlvo: 'Próximos Campeonatos & Copa Vinícius Moreira 2027',
  aberta: true,
  encerraEm: null,
  vagasCapitaes: 5,
  resultadoPublicado: false,
  observacao:
    'Apenas associados oficiais e ativos do Baba da Chácara podem votar e ser votados como capitães das equipes.',
  atualizadoEm: '2026-12-01T00:00:00.000Z',
};

export const INITIAL_INSCRICOES_2027_CONFIG = {
  edicaoKey: '2027_jj',
  titulo: 'Inscrição Próximos Campeonatos (2027)',
  previsaoPeriodo: 'Junho ou Julho de 2027',
  aberta: false,
  liberadaPelaDiretoria: false,
  taxaPrevista: 'Valor e forma de pagamento a confirmar pela Presidência em 2027',
  observacoes:
    'Lista oficial de pré-inscrição para os próximos campeonatos (Copa Vinícius Moreira e Campeonato 2027 previstos para junho ou julho de 2027). Não altera nem interfere no 12º Campeonato em andamento.',
  atualizadoEm: '2026-12-01T00:00:00.000Z',
};

export const INITIAL_MEMORIAL: MemorialData = {
  titulo: 'Vinícius Moreira de Souza · Bolt',
  apelido: 'Bolt',
  dataNascimento: '1996-06-04',
  dataNascimentoConfirmar: true,
  dataFalecimento: '2025-01-18',
  dataFalecimentoConfirmar: true,
  fraseHomenagem:
    'Presença marcante nas resenhas e dentro das quatro linhas. Sua alegria, velocidade e amizade seguem vivas em cada sábado do Baba da Chácara.',
  textoCopa:
    'A Copa do meio do ano passou a se chamar Copa Vinícius Moreira em homenagem ao Bolt, falecido no início de 2025. A primeira edição começou em 25/05/2025.',
  marcos: [
    {
      id: 'marco-falecimento',
      data: '18/01/2025',
      titulo: 'Despedida de Vinícius "Bolt" Moreira',
      descricao: 'A família Baba da Chácara presta homenagem eterna ao amigo e atleta.',
    },
    {
      id: 'marco-copa',
      data: '25/05/2025',
      titulo: 'Início da 1ª Copa Vinícius Moreira',
      descricao: 'Torneio do meio do ano batizado oficialmente com o nome do Bolt.',
    },
  ],
  atualizadoEm: '2026-12-01T00:00:00.000Z',
};

const INITIAL_RECOPAS: RecopaEdicao[] = [
  {
    id: 'recopa-2026',
    ano: 2026,
    titulo: 'RECOPA Baba da Chácara 2026',
    campeao1Semestre: 'Confiança (11ª Ed. · Confirmar)',
    tema1Semestre: 'Copa do Nordeste (11ª Ed.)',
    campeao2Semestre: 'Campeão Libertadores 2026 (12ª Ed.)',
    tema2Semestre: 'Libertadores da América 2026 (2º Sem)',
    placar1Semestre: null,
    placar2Semestre: null,
    vencedorRecopa: 'A definir após a 12ª Edição',
    dataJogo: '26/12/2026',
    local: 'Chácara Alegria',
    observacoes: 'Finalíssima anual em jogo único entre os campeões do 1º e 2º semestres.',
  },
  {
    id: 'recopa-2025',
    ano: 2025,
    titulo: 'RECOPA Baba da Chácara 2025',
    campeao1Semestre: 'A preencher (1º Sem 2025)',
    tema1Semestre: '1º Semestre 2025',
    campeao2Semestre: 'A preencher (2º Sem 2025)',
    tema2Semestre: '2º Semestre 2025',
    placar1Semestre: null,
    placar2Semestre: null,
    vencedorRecopa: 'A preencher',
    dataJogo: 'Dezembro/2025',
    local: 'Chácara Alegria',
    observacoes: 'Editável pela Direção para compor o acervo oficial das Recopas.',
  },
];

export const INITIAL_STATE: ClubStoreState = {
  configuracoes: {
    id: 1,
    nomeAssociacao: 'Baba da Chácara',
    presidente: 'Yuri Nogueira',
    chavePix: 'A definir pela Presidência (Yuri Nogueira)',
    tipoChavePix: 'Chave PIX da Associação',
    anoCriacao: null,
    rotuloCriacao: 'Tradição · Chácara Alegria',
    historiaResumo:
      'O Baba da Chácara reúne 28 associados oficiais e atletas convidados em torno do futebol amador organizado na Chácara Alegria. Sob a presidência de Yuri Nogueira, realiza campeonatos semestrais (incluindo a Copa Vinícius Moreira em homenagem ao Bolt) culminando na grande RECOPA anual, com mensalidade variável ajustada conforme a quantidade de sábados e o campo definido.',
    marcosHistoricos: [
      'Fundação da associação Baba da Chácara na Chácara Alegria.',
      'Consolidação do calendário semestral com 2 campeonatos oficiais por ano + RECOPA anual.',
      'Criação da Copa Vinícius Moreira (início em 25/05/2025) em homenagem eterna ao Bolt.',
      'Realização do 12º Campeonato (Libertadores da América 2026) na Chácara Alegria.',
    ],
    frequenciaCampeonatos: '2 campeonatos por ano (1º e 2º semestre) + RECOPA anual',
    redeSocialNome: 'Instagram (@babadachacara)',
    redeSocialUrl: '',
    whatsappGrupoLink: 'Link vazio',
    linkCopaFacil: 'https://copafacil.com/12campeonatobabadachacara',
    avisoDirecao:
      '12º Campeonato (Libertadores da América 2026) nos sábados 05/12, 12/12 e 19/12 na Chácara Alegria (início 15:50). Confira a agenda anual e presenças na aba Calendário.',
    prazoPresencaHoras: 2,
    tesoureiroIds: ['assoc-of-01'],
  },
  campeonatoAtual: {
    id: CAMP_ID,
    numeroEdicao: 12,
    rotuloEdicao: '12ª Edição',
    tema: 'Libertadores da América 2026',
    nomeCopa: 'Copa Baba da Chácara',
    localPadrao: 'Chácara Alegria',
    linkCopaFacil: 'https://copafacil.com/12campeonatobabadachacara',
    semestre: 2,
    ano: 2026,
    dataInicio: '2026-12-05',
    descricaoInicio: 'Início no sábado, 05/12/2026 · Chácara Alegria',
    regulamento:
      'Formato oficial: 5 times em 3 sábados (20 jogos) + Final (Jogo 21) entre 1º e 2º colocados.',
    layoutTabelaUrl: 'https://copafacil.com/12campeonatobabadachacara',
    layoutObservacoes:
      'Tabela oficial sincronizada com os 21 jogos do Copa Fácil. Os placares e a artilharia são calculados automaticamente pelas súmulas encerradas.',
    status: 'em_andamento',
  },
  times: INITIAL_TIMES,
  elencoJogadores: INITIAL_ELENCO_JOGADORES,
  jogos: JOGOS_OFICIAIS_12_EDICAO,
  associados: INITIAL_ASSOCIADOS,
  pagamentos: INITIAL_PAGAMENTOS,
  competencias: [
    {
      id: COMP_DEZ_2026_ID,
      mesAno: 'Dezembro/2026',
      qtdSabados: 4,
      campoLocal: 'Chácara Alegria',
      valorMensal: 80,
      observacoes:
        'Valor calculado pela Presidência (Yuri Nogueira) considerando 4 sábados de dezembro e locação da Chácara Alegria.',
      ativa: true,
    },
  ],
  participacoesMensais: INITIAL_PARTICIPACOES,
  calendario: [
    {
      id: 'cal-1',
      dataIso: '2026-12-05',
      rotuloData: '05/12/2026 (Sábado)',
      horario: '15:50 - 18:10',
      titulo: '1ª Rodada — 12º Campeonato (Jogos 01 a 07)',
      tipo: 'rodada',
      campoLocal: 'Chácara Alegria',
      descricao: 'Abertura oficial da Libertadores da América 2026 com 7 confrontos.',
    },
    {
      id: 'cal-2',
      dataIso: '2026-12-12',
      rotuloData: '12/12/2026 (Sábado)',
      horario: '15:50 - 18:10',
      titulo: '2ª Rodada — 12º Campeonato (Jogos 08 a 14)',
      tipo: 'rodada',
      campoLocal: 'Chácara Alegria',
      descricao: '2º sábado oficial da Libertadores da América 2026 com 7 confrontos.',
    },
    {
      id: 'cal-3',
      dataIso: '2026-12-19',
      rotuloData: '19/12/2026 (Sábado)',
      horario: '15:50 - 18:30',
      titulo: '3ª Rodada + Grande Final (Jogos 15 a 21)',
      tipo: 'final',
      campoLocal: 'Chácara Alegria',
      descricao: 'Fechamento da fase classificatória e Grande Final (1º x 2º) às 18:00.',
    },
    {
      id: 'cal-4',
      dataIso: '2026-12-26',
      rotuloData: '26/12/2026 (Sábado)',
      horario: '16:00',
      titulo: 'RECOPA Baba da Chácara 2026 & Confraternização',
      tipo: 'baba_normal',
      campoLocal: 'Chácara Alegria',
      descricao: 'Finalíssima anual entre os campeões das duas edições de 2026.',
    },
  ],
  campeoesHistoricos: INITIAL_CAMPEOES,
  campeoesSchemaVersion: 3,
  gols: [],
  escalacoes: [],
  eventos: [],
  sumulas: [],
  presencas: [],
  calendarioPresencas: [],
  votosCraque: [],
  votosCapitaes: [],
  revelacoesRodada: [],
  votacaoRodadasLiberadas: [],
  eleitoresExtras: [],
  eleitoresTokens: {},
  selecaoPrazos: {},
  presencaPrazos: {},
  mostrarVotosIndividuaisPorRodada: {},
  copaFacilMeta: {
    link: 'https://copafacil.com/12campeonatobabadachacara',
    ultimaImportacaoEm: null,
  },
  recopas: INITIAL_RECOPAS,
  disciplinaConfig: {
    amarelosParaSuspensao: 3,
    jogosSuspensaoVermelho: 1,
    zeradoParaMataMata: false,
    zeradoEm: null,
    suspensoesExtrasPorJogador: {},
  },
  financeiroConfig: INITIAL_FINANCEIRO_CONFIG,
  financeiroMovimentos: [],
  memorial: INITIAL_MEMORIAL,
  memorialHomenagens: [],
  eventosPontuacao: [],
  capasConfig: INITIAL_CAPAS_CONFIG,
  disciplinaProcessos: [],
  disciplinaRegulamentoAnual: INITIAL_DISCIPLINA_REGULAMENTO_ANUAL,
  disciplinaRegulamentoCampeonato: INITIAL_REGULAMENTO_CAMPEONATOS_EXCLUSIVO,
  disciplinaScopeVersion: 2,
  eleicaoCapitaesConfig: INITIAL_ELEICAO_CAPITAES_CONFIG,
  votosEleicaoCapitaes: [],
  inscricoes2027Config: INITIAL_INSCRICOES_2027_CONFIG,
  inscricoes2027: [],
  ausenciasDia: {},
  rodada1SeedVersion: RODADA_1_SEED_VERSION,
  rodada2SyncVersion: RODADA_2_SYNC_VERSION,
  rodada3FinalSyncVersion: RODADA_3_FINAL_SYNC_VERSION,
  sumulaEventos1a14SyncVersion: SUMULA_GOLS_CARTOES_SYNC_VERSION,
  sumulaEventosRemovidosIds: [],
};

export const INITIAL_SUMULAS_12_EDICAO: SumulaJogo[] = [
  {
    jogoId: 'jogo-01',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 15:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol'),
    escalacaoVisitanteIds: teamRosterIds('time-river'),
    titularesMandanteIds: teamRosterIds('time-penarol'),
    bancoMandanteIds: [],
    titularesVisitanteIds: teamRosterIds('time-river').filter((id) => id !== 'assoc-conv-18'),
    bancoVisitanteIds: ['assoc-conv-18'], // 11 Júnior (Magrão) - Reserva
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Daniel (Peñarol); Igor, Gabriel Moraes (River Plate). Amarelos: Roniere, Álisson (Peñarol). Reserva River Plate: 11 Júnior (Magrão).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-02',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:10',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-boca'),
    escalacaoVisitanteIds: r1DelValleRosterIds(),
    titularesMandanteIds: teamRosterIds('time-boca'),
    bancoMandanteIds: [],
    titularesVisitanteIds: r1DelValleRosterIds(),
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gol: Pedro (Boca Juniors). Amarelo: Taiuri Reis (Independiente del Valle).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-03',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:30',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol').filter((id) => id !== 'assoc-conv-14'),
    escalacaoVisitanteIds: teamRosterIds('time-cruzeiro').filter((id) => id !== 'assoc-conv-04'),
    titularesMandanteIds: teamRosterIds('time-penarol').filter((id) => id !== 'assoc-conv-14'),
    bancoMandanteIds: [],
    titularesVisitanteIds: teamRosterIds('time-cruzeiro').filter((id) => id !== 'assoc-conv-04'),
    bancoVisitanteIds: [],
    observacoesArbitro: 'Partida encerrada oficialmente. Gol: Erick (Cruzeiro).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-04',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-river'),
    escalacaoVisitanteIds: teamRosterIds('time-boca'),
    titularesMandanteIds: teamRosterIds('time-river'),
    bancoMandanteIds: [],
    titularesVisitanteIds: teamRosterIds('time-boca'),
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Feliphe, Tiago Ribeiro (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-05',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:10',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: r1DelValleRosterIds(),
    escalacaoVisitanteIds: teamRosterIds('time-cruzeiro'),
    titularesMandanteIds: r1DelValleRosterIds(),
    bancoMandanteIds: [],
    titularesVisitanteIds: teamRosterIds('time-cruzeiro'),
    bancoVisitanteIds: [],
    observacoesArbitro: 'Partida encerrada oficialmente. Gol: Tairan (Cruzeiro).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-06',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:30',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol'),
    escalacaoVisitanteIds: teamRosterIds('time-boca'),
    titularesMandanteIds: teamRosterIds('time-penarol'),
    bancoMandanteIds: [],
    titularesVisitanteIds: teamRosterIds('time-boca'),
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Ronyelton (Peñarol); Feliphe (Boca Juniors). Amarelos: Roniere, Mbappe (Peñarol); Tiago Gonçalves (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-07',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-river'),
    escalacaoVisitanteIds: r1DelValleRosterIds(),
    titularesMandanteIds: teamRosterIds('time-river'),
    bancoMandanteIds: [],
    titularesVisitanteIds: r1DelValleRosterIds(),
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gol contra de Taiuri Reis (IDV) a favor do River Plate. Amarelos: Junior Gonçalves (River Plate); Taiuri Reis, Boltinho, Lucas Couto (IDV). Vermelho: Alex (IDV).',
    encerrada: true,
    parada: false,
  },

  // 2ª Rodada — sáb., 12/12 • CHÁCARA ALEGRIA [ENCERRADOS]
  {
    jogoId: 'jogo-08',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 15:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Junior Gonçalves (River Plate); Tairan (Cruzeiro).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-09',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 16:10',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Gabriel Alves, Roniere (3) (Peñarol); Boltinho (Independiente del Valle).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-10',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 16:30',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Pedro, Júnior Prof (Boca Juniors); Jonnes, Tairan (Cruzeiro).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-11',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 16:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Amarelo: Rafael Portugal (River Plate).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-12',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 17:10',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Tiago Ribeiro, Pedro (Boca Juniors). Amarelos: Taiuri Reis (Independiente del Valle); Dinho (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-13',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 17:30',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Jonnes, Yuri (Cruzeiro).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-14',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '12/12 (Sáb) · 17:50',
    duracaoTempoMin: 10,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: [],
    escalacaoVisitanteIds: [],
    titularesMandanteIds: [],
    bancoMandanteIds: [],
    titularesVisitanteIds: [],
    bancoVisitanteIds: [],
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Tiago Ribeiro, Pedro, Feliphe (3) (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
];

export const INITIAL_EVENTOS_12_EDICAO: JogoEvento[] = [
  // Jogo 1: Peñarol 1 x 2 River Plate
  {
    id: 'ev-r1-j01-01',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-conv-14', // 11 Daniel
    tipo: 'gol',
    minuto: 6,
    periodo: '1T',
    criadoEm: '2026-12-05T15:56:00.000Z',
  },
  {
    id: 'ev-r1-j01-02',
    jogoId: 'jogo-01',
    timeId: 'time-river',
    associadoId: 'assoc-conv-19', // 9 Igor
    tipo: 'gol',
    minuto: 11,
    periodo: '1T',
    criadoEm: '2026-12-05T16:01:00.000Z',
  },
  {
    id: 'ev-r1-j01-03',
    jogoId: 'jogo-01',
    timeId: 'time-river',
    associadoId: 'assoc-of-15', // 99 Gabriel Moraes
    tipo: 'gol',
    minuto: 17,
    periodo: '2T',
    criadoEm: '2026-12-05T16:07:00.000Z',
  },
  {
    id: 'ev-r1-j01-04',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // 9 Roniere
    tipo: 'amarelo',
    minuto: 14,
    periodo: '2T',
    criadoEm: '2026-12-05T16:04:00.000Z',
  },
  {
    id: 'ev-r1-j01-05',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-26', // 23 Álisson
    tipo: 'amarelo',
    minuto: 18,
    periodo: '2T',
    criadoEm: '2026-12-05T16:08:00.000Z',
  },

  // Jogo 2: Boca Juniors 1 x 0 Independiente del Valle
  {
    id: 'ev-r1-j02-01',
    jogoId: 'jogo-02',
    timeId: 'time-boca',
    associadoId: 'assoc-of-11', // 77 Pedro
    tipo: 'gol',
    minuto: 12,
    periodo: '2T',
    criadoEm: '2026-12-05T16:22:00.000Z',
  },
  {
    id: 'ev-r1-j02-02',
    jogoId: 'jogo-02',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // 9 Taiuri Reis
    tipo: 'amarelo',
    minuto: 16,
    periodo: '2T',
    criadoEm: '2026-12-05T16:26:00.000Z',
  },

  // Jogo 3: Peñarol 0 x 1 Cruzeiro
  {
    id: 'ev-r1-j03-01',
    jogoId: 'jogo-03',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-conv-06', // 9 Erick
    tipo: 'gol',
    minuto: 10,
    periodo: '1T',
    criadoEm: '2026-12-05T16:40:00.000Z',
  },

  // Jogo 4: River Plate 0 x 2 Boca Juniors
  {
    id: 'ev-r1-j04-01',
    jogoId: 'jogo-04',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // 10 Feliphe
    tipo: 'gol',
    minuto: 7,
    periodo: '1T',
    criadoEm: '2026-12-05T16:57:00.000Z',
  },
  {
    id: 'ev-r1-j04-02',
    jogoId: 'jogo-04',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-03', // 11 Tiago Ribeiro
    tipo: 'gol',
    minuto: 15,
    periodo: '2T',
    criadoEm: '2026-12-05T17:05:00.000Z',
  },

  // Jogo 5: Independiente del Valle 0 x 1 Cruzeiro
  {
    id: 'ev-r1-j05-01',
    jogoId: 'jogo-05',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-of-27', // 14 Tairan
    tipo: 'gol',
    minuto: 13,
    periodo: '2T',
    criadoEm: '2026-12-05T17:23:00.000Z',
  },

  // Jogo 6: Peñarol 1 x 1 Boca Juniors
  {
    id: 'ev-r1-j06-01',
    jogoId: 'jogo-06',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-12', // 10 Ronyelton
    tipo: 'gol',
    minuto: 8,
    periodo: '1T',
    criadoEm: '2026-12-05T17:38:00.000Z',
  },
  {
    id: 'ev-r1-j06-02',
    jogoId: 'jogo-06',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // 10 Feliphe
    tipo: 'gol',
    minuto: 16,
    periodo: '2T',
    criadoEm: '2026-12-05T17:46:00.000Z',
  },
  {
    id: 'ev-r1-j06-03',
    jogoId: 'jogo-06',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // 9 Roniere
    tipo: 'amarelo',
    minuto: 11,
    periodo: '1T',
    criadoEm: '2026-12-05T17:41:00.000Z',
  },
  {
    id: 'ev-r1-j06-04',
    jogoId: 'jogo-06',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-22', // 99 Mbappe
    tipo: 'amarelo',
    minuto: 14,
    periodo: '2T',
    criadoEm: '2026-12-05T17:44:00.000Z',
  },
  {
    id: 'ev-r1-j06-05',
    jogoId: 'jogo-06',
    timeId: 'time-boca',
    associadoId: 'assoc-of-04', // 7 Tiago Gonçalves
    tipo: 'amarelo',
    minuto: 18,
    periodo: '2T',
    criadoEm: '2026-12-05T17:48:00.000Z',
  },

  // Jogo 7: River Plate 1 x 0 Independiente del Valle
  {
    id: 'ev-r1-j07-01',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // 9 Taiuri Reis (gol contra pró River Plate)
    tipo: 'gol_contra',
    minuto: 9,
    periodo: '1T',
    criadoEm: '2026-12-05T17:59:00.000Z',
    observacao: 'Gol contra (computado para o River Plate)',
  },
  {
    id: 'ev-r1-j07-02',
    jogoId: 'jogo-07',
    timeId: 'time-river',
    associadoId: 'assoc-conv-21', // 7 Junior Gonçalves
    tipo: 'amarelo',
    minuto: 12,
    periodo: '2T',
    criadoEm: '2026-12-05T18:02:00.000Z',
  },
  {
    id: 'ev-r1-j07-03',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // 9 Taiuri Reis
    tipo: 'amarelo',
    minuto: 13,
    periodo: '2T',
    criadoEm: '2026-12-05T18:03:00.000Z',
  },
  {
    id: 'ev-r1-j07-04',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-16', // 10 Boltinho
    tipo: 'amarelo',
    minuto: 15,
    periodo: '2T',
    criadoEm: '2026-12-05T18:05:00.000Z',
  },
  {
    id: 'ev-r1-j07-05',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-conv-11', // 15 Lucas Couto
    tipo: 'amarelo',
    minuto: 17,
    periodo: '2T',
    criadoEm: '2026-12-05T18:07:00.000Z',
  },
  {
    id: 'ev-r1-j07-06',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-09', // 7 Alex (cartão vermelho)
    tipo: 'vermelho',
    minuto: 19,
    periodo: '2T',
    criadoEm: '2026-12-05T18:09:00.000Z',
    observacao: 'Cartão vermelho na 1ª Rodada',
  },

  // ===== 2ª RODADA (12/12/2026) — dados oficiais do Copa Fácil, minuto não registrado =====
  // Jogo 8: River Plate 1 x 1 Cruzeiro
  {
    id: 'ev-r2-j08-01',
    jogoId: 'jogo-08',
    timeId: 'time-river',
    associadoId: 'assoc-conv-21', // 7 Junior Gonçalves
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j08-02',
    jogoId: 'jogo-08',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-of-27', // 14 Tairan
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 9: Peñarol 4 x 1 Independiente del Valle
  {
    id: 'ev-r2-j09-01',
    jogoId: 'jogo-09',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-06', // 8 Gabriel Alves
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j09-02',
    jogoId: 'jogo-09',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // 9 Roniere (1º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j09-03',
    jogoId: 'jogo-09',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // 9 Roniere (2º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j09-04',
    jogoId: 'jogo-09',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // 9 Roniere (3º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j09-05',
    jogoId: 'jogo-09',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-16', // 10 Boltinho
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 10: Boca Juniors 2 x 2 Cruzeiro
  {
    id: 'ev-r2-j10-01',
    jogoId: 'jogo-10',
    timeId: 'time-boca',
    associadoId: 'assoc-of-11', // 77 Pedro
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j10-02',
    jogoId: 'jogo-10',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-02', // 2 Júnior Prof
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j10-03',
    jogoId: 'jogo-10',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-conv-07', // 7 Jonnes
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j10-04',
    jogoId: 'jogo-10',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-of-27', // 14 Tairan
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 11: River Plate 0 x 0 Peñarol
  {
    id: 'ev-r2-j11-01',
    jogoId: 'jogo-11',
    timeId: 'time-river',
    associadoId: 'assoc-conv-20', // 4 Rafael Portugal
    tipo: 'amarelo',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 12: Independiente del Valle 0 x 2 Boca Juniors
  {
    id: 'ev-r2-j12-01',
    jogoId: 'jogo-12',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-03', // 11 Tiago Ribeiro
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j12-02',
    jogoId: 'jogo-12',
    timeId: 'time-boca',
    associadoId: 'assoc-of-11', // 77 Pedro
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j12-03',
    jogoId: 'jogo-12',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // 9 Taiuri Reis
    tipo: 'amarelo',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j12-04',
    jogoId: 'jogo-12',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-01', // 18 Dinho
    tipo: 'amarelo',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 13: Cruzeiro 2 x 0 Peñarol
  {
    id: 'ev-r2-j13-01',
    jogoId: 'jogo-13',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-conv-07', // 7 Jonnes
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j13-02',
    jogoId: 'jogo-13',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-of-01', // 10 Yuri Nogueira
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },

  // Jogo 14: Boca Juniors 5 x 0 River Plate
  {
    id: 'ev-r2-j14-01',
    jogoId: 'jogo-14',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-03', // 11 Tiago Ribeiro
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j14-02',
    jogoId: 'jogo-14',
    timeId: 'time-boca',
    associadoId: 'assoc-of-11', // 77 Pedro
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j14-03',
    jogoId: 'jogo-14',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // 10 Feliphe (1º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j14-04',
    jogoId: 'jogo-14',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // 10 Feliphe (2º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
  {
    id: 'ev-r2-j14-05',
    jogoId: 'jogo-14',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // 10 Feliphe (3º gol)
    tipo: 'gol',
    minuto: 0,
    minutoNaoInformado: true,
    periodo: '1T',
    criadoEm: '2026-12-12T21:00:00.000Z',
    observacao: OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
  },
];

export const INITIAL_DISCIPLINA_PROCESSOS_R1: ProcessoDisciplinarAnual[] = [];

INITIAL_STATE.sumulas = INITIAL_SUMULAS_12_EDICAO;
INITIAL_STATE.eventos = INITIAL_EVENTOS_12_EDICAO;
INITIAL_STATE.disciplinaProcessos = [];

export function applyRodada1SeedIfMissing(state: ClubStoreState): ClubStoreState {
  if ((state.rodada1SeedVersion ?? 0) >= RODADA_1_SEED_VERSION) {
    return state;
  }
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== CAMP_ID_12_EDICAO) {
    return {
      ...state,
      rodada1SeedVersion: RODADA_1_SEED_VERSION,
    };
  }

  // 1. Atualiza nomes/apelidos/numeração oficial dos atletas mantendo vínculos e dados pessoais existentes
  const initialAssocMap = new Map(INITIAL_ASSOCIADOS.map((a) => [a.id, a]));
  const nextAssociados = state.associados.map((a) => {
    const seed = initialAssocMap.get(a.id);
    if (!seed) return a;
    return {
      ...a,
      nome: seed.nome,
      apelido: seed.apelido,
      timeId: seed.timeId ?? a.timeId,
      numeroCamisa: seed.numeroCamisa ?? a.numeroCamisa,
      ehGoleiro: seed.ehGoleiro ?? a.ehGoleiro,
      ehCapitao: seed.ehCapitao ?? a.ehCapitao,
      posicao: seed.posicao,
    };
  });
  const existingAssocIds = new Set(nextAssociados.map((a) => a.id));
  for (const seed of INITIAL_ASSOCIADOS) {
    if (!existingAssocIds.has(seed.id)) {
      nextAssociados.push(seed);
    }
  }

  // Sincroniza elencoJogadores com as novas numerações oficiais preservando adições manuais extras
  const seedElencoAssocIds = new Set(INITIAL_ELENCO_JOGADORES.map((e) => e.associadoId));
  const extraElenco = (state.elencoJogadores || []).filter(
    (e) => !seedElencoAssocIds.has(e.associadoId)
  );
  const nextElencoJogadores = [...INITIAL_ELENCO_JOGADORES, ...extraElenco];

  // 2. Desduplica eventual duplicidade de River Plate × Peñarol na 2ª rodada entre turno/returno
  const mergedGameIdRemap = new Map<string, string>();
  const r2RiverPenarol = state.jogos.filter((j) => {
    if (Number(j.rodada) !== 2) return false;
    const ids = new Set([j.timeMandanteId, j.timeVisitanteId]);
    return ids.has('time-river') && ids.has('time-penarol');
  });
  let workingJogos = [...state.jogos];
  if (r2RiverPenarol.length > 1) {
    const sumulaJogoIds = new Set(state.sumulas.map((s) => s.jogoId));
    const sortedDupes = [...r2RiverPenarol].sort((a, b) => {
      const rank = (j: Jogo) =>
        (j.status === 'finalizado' ? 1000 : j.status === 'em_andamento' ? 500 : 0) +
        (j.placarMandante !== null && j.placarVisitante !== null ? 200 : 0) +
        (sumulaJogoIds.has(j.id) ? 100 : 0) +
        (j.id === 'jogo-11' ? 50 : 0) +
        (j.fase === 'returno' ? 20 : 0);
      return rank(b) - rank(a);
    });
    const keeper = sortedDupes[0];
    const discardIds = new Set(sortedDupes.slice(1).map((j) => j.id));
    for (const did of discardIds) {
      mergedGameIdRemap.set(did, keeper.id);
    }
    workingJogos = workingJogos.filter((j) => !discardIds.has(j.id));
  }

  // 3. Atualiza todos os 7 jogos da 1ª Rodada para o estado oficial encerrado e normaliza agenda/ordem das Rodadas 2, 3 e Final
  const seededGameIds = new Set([
    'jogo-01',
    'jogo-02',
    'jogo-03',
    'jogo-04',
    'jogo-05',
    'jogo-06',
    'jogo-07',
  ]);
  const officialById = new Map(JOGOS_OFICIAIS_12_EDICAO.map((j) => [j.id, j]));
  const officialByCanonicalKey = new Map(
    JOGOS_OFICIAIS_12_EDICAO.map((j) => [chaveCanonicaJogo(j), j])
  );
  const jogo11Seed = officialById.get('jogo-11');

  const findOfficialSeed = (j: Jogo): Jogo | undefined => {
    const byId = officialById.get(j.id);
    if (byId) return byId;
    const byKey = officialByCanonicalKey.get(chaveCanonicaJogo(j));
    if (byKey) return byKey;
    if (
      jogo11Seed &&
      Number(j.rodada) === 2 &&
      ((j.timeMandanteId === 'time-river' && j.timeVisitanteId === 'time-penarol') ||
        (j.timeMandanteId === 'time-penarol' && j.timeVisitanteId === 'time-river'))
    ) {
      return jogo11Seed;
    }
    return undefined;
  };

  const matchedSeedIds = new Set<string>();
  const swappedByTargetJogoId = new Map<string, boolean>();
  const canonicalIdBySeedId = new Map<string, string>();

  const nextJogos = workingJogos.map((j) => {
    const seedJogo = findOfficialSeed(j);
    if (!seedJogo) {
      return j.ordem !== undefined ? j : { ...j, ordem: j.numeroJogo };
    }
    matchedSeedIds.add(seedJogo.id);
    const swapped =
      j.timeMandanteId === seedJogo.timeVisitanteId &&
      j.timeVisitanteId === seedJogo.timeMandanteId;
    swappedByTargetJogoId.set(j.id, swapped);
    canonicalIdBySeedId.set(seedJogo.id, j.id);

    if (seededGameIds.has(seedJogo.id)) {
      return {
        ...j,
        numeroJogo: seedJogo.numeroJogo,
        ordem: seedJogo.ordem ?? seedJogo.numeroJogo,
        fase: seedJogo.fase,
        rodada: seedJogo.rodada,
        placarMandante: swapped ? seedJogo.placarVisitante : seedJogo.placarMandante,
        placarVisitante: swapped ? seedJogo.placarMandante : seedJogo.placarVisitante,
        horario: seedJogo.horario,
        dataIso: seedJogo.dataIso,
        local: seedJogo.local,
        rotuloData: seedJogo.rotuloData,
        status: seedJogo.status,
        observacoes: seedJogo.observacoes,
      };
    }

    // Rodadas 2, 3 e Final: preserva placares/status caso já iniciados/encerrados, garantindo ordem, data, horário e fase oficiais
    const isUntouched =
      j.status === 'agendado' && j.placarMandante === null && j.placarVisitante === null;
    return {
      ...j,
      numeroJogo: seedJogo.numeroJogo,
      ordem: seedJogo.ordem ?? seedJogo.numeroJogo,
      fase: seedJogo.fase,
      rodada: seedJogo.rodada,
      horario: seedJogo.horario,
      dataIso: seedJogo.dataIso,
      local: seedJogo.local,
      rotuloData: seedJogo.rotuloData,
      ...(isUntouched && seedJogo.rotuloConfronto
        ? { rotuloConfronto: seedJogo.rotuloConfronto }
        : {}),
      ...(isUntouched && seedJogo.observacoes ? { observacoes: seedJogo.observacoes } : {}),
    };
  });

  const existingCanonicalKeys = new Set(nextJogos.map((j) => chaveCanonicaJogo(j)));
  for (const seedJogo of JOGOS_OFICIAIS_12_EDICAO) {
    const canonical = chaveCanonicaJogo(seedJogo);
    if (
      !matchedSeedIds.has(seedJogo.id) &&
      !nextJogos.some((j) => j.id === seedJogo.id) &&
      !existingCanonicalKeys.has(canonical)
    ) {
      nextJogos.push({ ...seedJogo });
      existingCanonicalKeys.add(canonical);
      canonicalIdBySeedId.set(seedJogo.id, seedJogo.id);
      swappedByTargetJogoId.set(seedJogo.id, false);
    }
  }

  // 4. Atualiza as 7 súmulas da 1ª Rodada preservando votos de Craque/histórico já registrados
  const remappedStateSumulas = state.sumulas.map((s) => {
    const targetId = mergedGameIdRemap.get(s.jogoId);
    return targetId ? { ...s, jogoId: targetId } : s;
  });
  const existingSumulaByJogo = new Map(remappedStateSumulas.map((s) => [s.jogoId, s]));
  const seedSumulaMap = new Map(
    INITIAL_SUMULAS_12_EDICAO.map((s) => {
      const targetJogoId = canonicalIdBySeedId.get(s.jogoId) || s.jogoId;
      const swapped = swappedByTargetJogoId.get(targetJogoId) ?? false;
      const prev = existingSumulaByJogo.get(targetJogoId);
      const merged: SumulaJogo = {
        ...s,
        jogoId: targetJogoId,
        escalacaoMandanteIds: swapped ? s.escalacaoVisitanteIds : s.escalacaoMandanteIds,
        escalacaoVisitanteIds: swapped ? s.escalacaoMandanteIds : s.escalacaoVisitanteIds,
        titularesMandanteIds: swapped ? s.titularesVisitanteIds : s.titularesMandanteIds,
        titularesVisitanteIds: swapped ? s.titularesMandanteIds : s.titularesVisitanteIds,
        bancoMandanteIds: swapped ? s.bancoVisitanteIds : s.bancoMandanteIds,
        bancoVisitanteIds: swapped ? s.bancoMandanteIds : s.bancoVisitanteIds,
        ...(prev?.votacaoCraqueEncerrada !== undefined
          ? { votacaoCraqueEncerrada: prev.votacaoCraqueEncerrada }
          : {}),
        ...(prev?.craqueVencedorId ? { craqueVencedorId: prev.craqueVencedorId } : {}),
        ...(prev?.craqueEncerraEm !== undefined ? { craqueEncerraEm: prev.craqueEncerraEm } : {}),
        ...(prev?.historico && prev.historico.length > 0 ? { historico: prev.historico } : {}),
      };
      return [targetJogoId, merged];
    })
  );

  const nonR1Sumulas = remappedStateSumulas.filter((s) => !seedSumulaMap.has(s.jogoId));
  const nextSumulas = [...Array.from(seedSumulaMap.values()), ...nonR1Sumulas];

  // 5. Atualiza os eventos oficiais da 1ª Rodada preservando substituições e lançamentos de outras rodadas
  const r1TargetJogoIds = new Set<string>(seededGameIds);
  for (const seedId of seededGameIds) {
    const mapped = canonicalIdBySeedId.get(seedId);
    if (mapped) r1TargetJogoIds.add(mapped);
  }
  const customNonR1SeedEventos = state.eventos
    .map((ev) => {
      const targetId = mergedGameIdRemap.get(ev.jogoId);
      return targetId ? { ...ev, jogoId: targetId } : ev;
    })
    .filter(
      (e) =>
        !e.id.startsWith('ev-r1-') &&
        (!r1TargetJogoIds.has(e.jogoId) || e.tipo === 'substituicao')
    );
  const normalizedSeedEventos = INITIAL_EVENTOS_12_EDICAO.map((ev) => ({
    ...ev,
    jogoId: canonicalIdBySeedId.get(ev.jogoId) || ev.jogoId,
  }));

  return {
    ...state,
    associados: nextAssociados,
    elencoJogadores: nextElencoJogadores,
    jogos: ordenarJogos(nextJogos),
    sumulas: nextSumulas,
    eventos: [...normalizedSeedEventos, ...customNonR1SeedEventos],
    classificacaoImportada: null,
    ausenciasDia: state.ausenciasDia || {},
    rodada1SeedVersion: RODADA_1_SEED_VERSION,
  };
}

export function applyRodada2UpdatesIfNeeded(state: ClubStoreState): ClubStoreState {
  if ((state.rodada2SyncVersion ?? 0) >= RODADA_2_SYNC_VERSION) {
    return state;
  }
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== CAMP_ID) {
    return {
      ...state,
      rodada2SyncVersion: RODADA_2_SYNC_VERSION,
    };
  }

  const nextJogos = [...(state.jogos || [])];
  const matchesPair = (j: Jogo, teamA: string, teamB: string) =>
    (j.timeMandanteId === teamA && j.timeVisitanteId === teamB) ||
    (j.timeMandanteId === teamB && j.timeVisitanteId === teamA);

  const officialById = new Map(JOGOS_OFICIAIS_12_EDICAO.map((j) => [j.id, j]));

  // Helper para aplicar/atualizar placar oficial da 2ª Rodada (12/12/2026) respeitando mandante/visitante e preservando súmulas
  const applyR2OfficialResult = (params: {
    seedId: string;
    teamA: string;
    teamB: string;
    placarA: number;
    placarB: number;
    horario: string;
    fase: 'turno' | 'returno';
    numeroJogo: number;
    excludeIds?: string[];
  }) => {
    const exclude = new Set(params.excludeIds || []);
    const idx = nextJogos.findIndex(
      (j) =>
        j.id === params.seedId ||
        (!exclude.has(j.id) &&
          Number(j.rodada) !== 1 &&
          j.dataIso?.slice(0, 10) !== '2026-12-19' &&
          j.dataIso?.slice(0, 10) !== '2026-12-05' &&
          matchesPair(j, params.teamA, params.teamB) &&
          (j.dataIso?.slice(0, 10) === '2026-12-12' || Number(j.rodada) === 2 || j.fase === params.fase))
    );
    if (idx >= 0) {
      const curr = nextJogos[idx];
      const aIsMandante = curr.timeMandanteId === params.teamA;
      nextJogos[idx] = {
        ...curr,
        numeroJogo: curr.numeroJogo ?? params.numeroJogo,
        ordem: curr.ordem ?? params.numeroJogo,
        rodada: 2,
        fase: params.fase,
        dataIso: '2026-12-12',
        horario: params.horario,
        rotuloData: `12/12 (Sáb) · ${params.horario}`,
        placarMandante: aIsMandante ? params.placarA : params.placarB,
        placarVisitante: aIsMandante ? params.placarB : params.placarA,
        status: 'finalizado',
      };
    } else {
      const seed = officialById.get(params.seedId);
      if (seed) nextJogos.push({ ...seed });
    }
  };

  // Jogo 8 (15:50): River Plate 1 x 1 Cruzeiro
  applyR2OfficialResult({
    seedId: 'jogo-08',
    teamA: 'time-river',
    teamB: 'time-cruzeiro',
    placarA: 1,
    placarB: 1,
    horario: '15:50',
    fase: 'turno',
    numeroJogo: 8,
    excludeIds: ['jogo-20'],
  });

  // Jogo 9 (16:10): Peñarol 4 x 1 Independiente del Valle
  applyR2OfficialResult({
    seedId: 'jogo-09',
    teamA: 'time-penarol',
    teamB: 'time-del-valle',
    placarA: 4,
    placarB: 1,
    horario: '16:10',
    fase: 'turno',
    numeroJogo: 9,
    excludeIds: ['jogo-19'],
  });

  // Jogo 10 (16:30): Boca Juniors 2 x 2 Cruzeiro
  applyR2OfficialResult({
    seedId: 'jogo-10',
    teamA: 'time-boca',
    teamB: 'time-cruzeiro',
    placarA: 2,
    placarB: 2,
    horario: '16:30',
    fase: 'turno',
    numeroJogo: 10,
    excludeIds: ['jogo-18'],
  });

  // Jogo 11 (16:50): River Plate 0 x 0 Peñarol
  applyR2OfficialResult({
    seedId: 'jogo-11',
    teamA: 'time-river',
    teamB: 'time-penarol',
    placarA: 0,
    placarB: 0,
    horario: '16:50',
    fase: 'returno',
    numeroJogo: 11,
    excludeIds: ['jogo-01'],
  });

  // Jogo 12 (17:10): Independiente del Valle 0 x 2 Boca Juniors
  applyR2OfficialResult({
    seedId: 'jogo-12',
    teamA: 'time-del-valle',
    teamB: 'time-boca',
    placarA: 0,
    placarB: 2,
    horario: '17:10',
    fase: 'returno',
    numeroJogo: 12,
    excludeIds: ['jogo-02'],
  });

  // Jogo 13 (17:30): Cruzeiro 2 x 0 Peñarol
  applyR2OfficialResult({
    seedId: 'jogo-13',
    teamA: 'time-cruzeiro',
    teamB: 'time-penarol',
    placarA: 2,
    placarB: 0,
    horario: '17:30',
    fase: 'returno',
    numeroJogo: 13,
    excludeIds: ['jogo-03'],
  });

  // Jogo 14 (17:50): Boca Juniors 5 x 0 River Plate
  applyR2OfficialResult({
    seedId: 'jogo-14',
    teamA: 'time-boca',
    teamB: 'time-river',
    placarA: 5,
    placarB: 0,
    horario: '17:50',
    fase: 'returno',
    numeroJogo: 14,
    excludeIds: ['jogo-04'],
  });

  // Garante presença dos 6 jogos da 3ª Rodada (19/12/2026) na data correta sem apagar placares já lançados
  const r3Specs: Array<{ seedId: string; horario: string; teamA: string; teamB: string }> = [
    { seedId: 'jogo-15', horario: '15:50', teamA: 'time-cruzeiro', teamB: 'time-del-valle' },
    { seedId: 'jogo-16', horario: '16:10', teamA: 'time-boca', teamB: 'time-penarol' },
    { seedId: 'jogo-17', horario: '16:30', teamA: 'time-del-valle', teamB: 'time-river' },
    { seedId: 'jogo-18', horario: '16:50', teamA: 'time-cruzeiro', teamB: 'time-boca' },
    { seedId: 'jogo-19', horario: '17:10', teamA: 'time-del-valle', teamB: 'time-penarol' },
    { seedId: 'jogo-20', horario: '17:30', teamA: 'time-cruzeiro', teamB: 'time-river' },
  ];

  r3Specs.forEach((spec, idx) => {
    const existingIdx = nextJogos.findIndex(
      (j) =>
        j.id === spec.seedId ||
        (j.dataIso?.slice(0, 10) === '2026-12-19' && matchesPair(j, spec.teamA, spec.teamB))
    );
    if (existingIdx >= 0) {
      const curr = nextJogos[existingIdx];
      nextJogos[existingIdx] = {
        ...curr,
        fase: 'returno',
        rodada: 3,
        numeroJogo: curr.numeroJogo ?? 15 + idx,
        ordem: curr.ordem ?? 15 + idx,
        dataIso: '2026-12-19',
        horario: curr.horario || spec.horario,
        rotuloData: `19/12 (Sáb) · ${curr.horario || spec.horario}`,
      };
    } else {
      const seed = officialById.get(spec.seedId);
      if (seed) nextJogos.push({ ...seed });
    }
  });

  // Etapa R2 (v3): sincroniza eventos, súmulas e observacoes dos jogos 8 a 14 sem tocar nos jogos 1-7 ou 15-21
  const nextEventos: JogoEvento[] = [...(state.eventos || [])];
  const existingEventoIds = new Set(nextEventos.map((e) => e.id));
  const nextSumulas: SumulaJogo[] = [...(state.sumulas || [])];
  const existingSumulaJogoIds = new Set(nextSumulas.map((s) => s.jogoId));
  const seedSumulaByJogoId = new Map(INITIAL_SUMULAS_12_EDICAO.map((s) => [s.jogoId, s]));

  for (let num = 8; num <= 14; num++) {
    const seedId = `jogo-${String(num).padStart(2, '0')}`;
    const seedJogo = officialById.get(seedId);
    if (!seedJogo) continue;

    const targetIdx = nextJogos.findIndex(
      (j) =>
        j.id === seedId ||
        (j.dataIso?.slice(0, 10) === '2026-12-12' &&
          matchesPair(j, seedJogo.timeMandanteId, seedJogo.timeVisitanteId))
    );
    if (targetIdx < 0) continue;

    const targetJogo = nextJogos[targetIdx];
    const realJogoId = targetJogo.id;

    // (a) Adiciona eventos da PARTE A que ainda não existam, usando o jogoId real do estado
    const seedEventosJogo = INITIAL_EVENTOS_12_EDICAO.filter((ev) => ev.jogoId === seedId);
    for (const ev of seedEventosJogo) {
      if (existingEventoIds.has(ev.id)) continue;
      nextEventos.push({
        ...ev,
        jogoId: realJogoId,
      });
      existingEventoIds.add(ev.id);
    }

    // (b) Adiciona súmula da PARTE C somente se o jogo ainda não tiver súmula
    if (!existingSumulaJogoIds.has(realJogoId)) {
      const seedSumula = seedSumulaByJogoId.get(seedId);
      if (seedSumula) {
        nextSumulas.push({
          ...seedSumula,
          jogoId: realJogoId,
          escalacaoMandanteIds: [...(seedSumula.escalacaoMandanteIds || [])],
          escalacaoVisitanteIds: [...(seedSumula.escalacaoVisitanteIds || [])],
          titularesMandanteIds: [...(seedSumula.titularesMandanteIds || [])],
          bancoMandanteIds: [...(seedSumula.bancoMandanteIds || [])],
          titularesVisitanteIds: [...(seedSumula.titularesVisitanteIds || [])],
          bancoVisitanteIds: [...(seedSumula.bancoVisitanteIds || [])],
        });
        existingSumulaJogoIds.add(realJogoId);
      }
    }

    // (c) Preenche observacoes do jogo somente se estiver vazio
    if ((!targetJogo.observacoes || !targetJogo.observacoes.trim()) && seedJogo.observacoes) {
      nextJogos[targetIdx] = {
        ...targetJogo,
        observacoes: seedJogo.observacoes,
      };
    }
  }

  return {
    ...state,
    jogos: ordenarJogos(nextJogos),
    eventos: nextEventos,
    sumulas: nextSumulas,
    classificacaoImportada: null,
    rodada2SyncVersion: RODADA_2_SYNC_VERSION,
  };
}

export function applyJacareLesaoMigrationIfNeeded(state: ClubStoreState): ClubStoreState {
  if (state.jacareLesaoMigrated) return state;
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== CAMP_ID) {
    return { ...state, jacareLesaoMigrated: true };
  }

  const assocList = [...(state.associados || [])];
  const jacareExists = assocList.some(
    (a) =>
      a.id === 'assoc-conv-23' ||
      a.apelido?.trim().toLowerCase() === 'jacaré' ||
      a.nome?.trim().toLowerCase() === 'jacaré'
  );

  const kayoIdx = assocList.findIndex((a) => a.id === 'assoc-conv-10');
  const nextAssociados = assocList.map((a, idx) => {
    if (idx !== kayoIdx) return a;
    return {
      ...a,
      nome: a.nome.includes('Kayo') ? 'Kayo Santos' : a.nome,
      apelido: a.apelido.includes('Kayo') ? 'Kayo Santos' : a.apelido,
      statusClinico: 'afastado_machucado' as const,
      substituidoPorLesao: true,
      substituidoPorId: 'assoc-conv-23',
      motivoAfastamento: a.motivoAfastamento || 'Lesão — substituído por Jacaré no Independiente del Valle',
      timeId: undefined,
      numeroCamisa: undefined,
    };
  });

  if (!jacareExists) {
    const kayoShirt = kayoIdx >= 0 ? assocList[kayoIdx]?.numeroCamisa || 8 : 8;
    nextAssociados.push({
      id: 'assoc-conv-23',
      nome: 'Jacaré',
      apelido: 'Jacaré',
      telefone: '',
      email: '',
      posicao: 'Linha',
      perfil: 'visitante',
      ehAssociadoOficial: false,
      cargoDirecao: 'Visitante Campeonato',
      timeId: 'time-del-valle',
      numeroCamisa: kayoShirt,
      ehGoleiro: false,
      ehCapitao: false,
      status: 'ativo',
      aprovado: true,
      substituiuAssociadoId: 'assoc-conv-10',
      dataEntrada: '2026-12-12',
      observacoes: 'Entrou no Independiente del Valle substituindo Kayo Santos por lesão.',
    });
  }

  const nextElenco = (state.elencoJogadores || []).filter(
    (e) => !(e.associadoId === 'assoc-conv-10' && e.timeId === 'time-del-valle')
  );
  if (!nextElenco.some((e) => e.associadoId === 'assoc-conv-23' && e.timeId === 'time-del-valle')) {
    nextElenco.push({
      id: 'elenco-time-del-valle-assoc-conv-23',
      campeonatoId: state.campeonatoAtual?.id || CAMP_ID,
      timeId: 'time-del-valle',
      associadoId: 'assoc-conv-23',
      numeroCamisa: 8,
      ehGoleiro: false,
      ehCapitao: false,
    });
  }

  return {
    ...state,
    associados: nextAssociados,
    elencoJogadores: nextElenco,
    jacareLesaoMigrated: true,
  };
}

export interface RestoreCalendarioOficialResult {
  nextState: ClubStoreState;
  stats: {
    jogos: number;
    sumulas: number;
    eventos: number;
  };
}

export function restaurarCalendarioOficial12Edicao(
  state: ClubStoreState
): RestoreCalendarioOficialResult {
  const targetCampId = 'camp-12-libertadores-2026';
  const prevJogos = Array.isArray(state.jogos) ? state.jogos : [];
  const otherCampJogos = prevJogos.filter(
    (j) => j.campeonatoId && j.campeonatoId !== targetCampId
  );
  const removedCamp12JogoIds = new Set(
    prevJogos
      .filter((j) => !j.campeonatoId || j.campeonatoId === targetCampId)
      .map((j) => j.id)
  );
  for (const j of JOGOS_OFICIAIS_12_EDICAO) {
    removedCamp12JogoIds.add(j.id);
  }
  for (const s of INITIAL_SUMULAS_12_EDICAO) {
    removedCamp12JogoIds.add(s.jogoId);
  }
  for (const e of INITIAL_EVENTOS_12_EDICAO) {
    removedCamp12JogoIds.add(e.jogoId);
  }

  const officialJogos: Jogo[] = JOGOS_OFICIAIS_12_EDICAO.map((j) => ({
    ...j,
    campeonatoId: targetCampId,
    local: 'Chácara Alegria',
  }));
  const officialSumulas: SumulaJogo[] = INITIAL_SUMULAS_12_EDICAO.map((s) => ({
    ...s,
    duracaoTempoMin: 10,
    local: 'Chácara Alegria',
    escalacaoMandanteIds: [...s.escalacaoMandanteIds],
    escalacaoVisitanteIds: [...s.escalacaoVisitanteIds],
    ...(s.titularesMandanteIds ? { titularesMandanteIds: [...s.titularesMandanteIds] } : {}),
    ...(s.titularesVisitanteIds ? { titularesVisitanteIds: [...s.titularesVisitanteIds] } : {}),
    ...(s.bancoMandanteIds ? { bancoMandanteIds: [...s.bancoMandanteIds] } : {}),
    ...(s.bancoVisitanteIds ? { bancoVisitanteIds: [...s.bancoVisitanteIds] } : {}),
    ...(s.penaltis ? { penaltis: [...s.penaltis] } : {}),
    ...(s.historico ? { historico: [...s.historico] } : {}),
  }));
  const officialEventos: JogoEvento[] = INITIAL_EVENTOS_12_EDICAO.map((ev) => ({
    ...ev,
  }));

  const keptOtherSumulas = (state.sumulas || []).filter(
    (s) => !removedCamp12JogoIds.has(s.jogoId)
  );
  const keptOtherEventos = (state.eventos || []).filter(
    (e) => !removedCamp12JogoIds.has(e.jogoId)
  );

  return {
    nextState: {
      ...state,
      classificacaoImportada: null,
      jogos: [...otherCampJogos, ...officialJogos],
      sumulas: [...keptOtherSumulas, ...officialSumulas],
      eventos: [...keptOtherEventos, ...officialEventos],
      rodada1SeedVersion: RODADA_1_SEED_VERSION,
      rodada2SyncVersion: RODADA_2_SYNC_VERSION,
      rodada3FinalSyncVersion: RODADA_3_FINAL_SYNC_VERSION,
      sumulaEventos1a14SyncVersion: SUMULA_GOLS_CARTOES_SYNC_VERSION,
      sumulaEventosRemovidosIds: [],
    },
    stats: {
      jogos: officialJogos.length,
      sumulas: officialSumulas.length,
      eventos: officialEventos.length,
    },
  };
}

export interface EventoConferenciaSpec {
  id: string;
  numeroJogo: number;
  jogoId: string;
  timeId: string;
  nomeAtleta: string;
  tipo: Exclude<JogoEvento['tipo'], 'substituicao'>;
  criadoEm: string;
  observacaoPadrao?: string;
}

export const EVENTOS_CONFERENCIA_OFICIAL_1_A_14: EventoConferenciaSpec[] = [
  // Jogo 1 (05/12) — Peñarol 1 x 2 River Plate
  { id: 'ev-r1-j01-01', numeroJogo: 1, jogoId: 'jogo-01', timeId: 'time-penarol', nomeAtleta: 'Daniel', tipo: 'gol', criadoEm: '2026-12-05T15:56:00.000Z' },
  { id: 'ev-r1-j01-02', numeroJogo: 1, jogoId: 'jogo-01', timeId: 'time-river', nomeAtleta: 'Igor', tipo: 'gol', criadoEm: '2026-12-05T16:01:00.000Z' },
  { id: 'ev-r1-j01-03', numeroJogo: 1, jogoId: 'jogo-01', timeId: 'time-river', nomeAtleta: 'Gabriel Moraes', tipo: 'gol', criadoEm: '2026-12-05T16:07:00.000Z' },
  { id: 'ev-r1-j01-04', numeroJogo: 1, jogoId: 'jogo-01', timeId: 'time-penarol', nomeAtleta: 'Roniere', tipo: 'amarelo', criadoEm: '2026-12-05T16:04:00.000Z' },
  { id: 'ev-r1-j01-05', numeroJogo: 1, jogoId: 'jogo-01', timeId: 'time-penarol', nomeAtleta: 'Álisson', tipo: 'amarelo', criadoEm: '2026-12-05T16:08:00.000Z' },
  // Jogo 2 (05/12) — Boca Juniors 1 x 0 Independiente del Valle
  { id: 'ev-r1-j02-01', numeroJogo: 2, jogoId: 'jogo-02', timeId: 'time-boca', nomeAtleta: 'Pedro', tipo: 'gol', criadoEm: '2026-12-05T16:22:00.000Z' },
  { id: 'ev-r1-j02-02', numeroJogo: 2, jogoId: 'jogo-02', timeId: 'time-del-valle', nomeAtleta: 'Taiuri Reis', tipo: 'amarelo', criadoEm: '2026-12-05T16:26:00.000Z' },
  // Jogo 3 (05/12) — Peñarol 0 x 1 Cruzeiro
  { id: 'ev-r1-j03-01', numeroJogo: 3, jogoId: 'jogo-03', timeId: 'time-cruzeiro', nomeAtleta: 'Erick', tipo: 'gol', criadoEm: '2026-12-05T16:40:00.000Z' },
  // Jogo 4 (05/12) — River Plate 0 x 2 Boca Juniors
  { id: 'ev-r1-j04-01', numeroJogo: 4, jogoId: 'jogo-04', timeId: 'time-boca', nomeAtleta: 'Feliphe', tipo: 'gol', criadoEm: '2026-12-05T16:57:00.000Z' },
  { id: 'ev-r1-j04-02', numeroJogo: 4, jogoId: 'jogo-04', timeId: 'time-boca', nomeAtleta: 'Tiago Ribeiro', tipo: 'gol', criadoEm: '2026-12-05T17:05:00.000Z' },
  // Jogo 5 (05/12) — Independiente del Valle 0 x 1 Cruzeiro
  { id: 'ev-r1-j05-01', numeroJogo: 5, jogoId: 'jogo-05', timeId: 'time-cruzeiro', nomeAtleta: 'Tairan', tipo: 'gol', criadoEm: '2026-12-05T17:23:00.000Z' },
  // Jogo 6 (05/12) — Peñarol 1 x 1 Boca Juniors
  { id: 'ev-r1-j06-01', numeroJogo: 6, jogoId: 'jogo-06', timeId: 'time-penarol', nomeAtleta: 'Ronyelton', tipo: 'gol', criadoEm: '2026-12-05T17:38:00.000Z' },
  { id: 'ev-r1-j06-02', numeroJogo: 6, jogoId: 'jogo-06', timeId: 'time-boca', nomeAtleta: 'Feliphe', tipo: 'gol', criadoEm: '2026-12-05T17:46:00.000Z' },
  { id: 'ev-r1-j06-03', numeroJogo: 6, jogoId: 'jogo-06', timeId: 'time-penarol', nomeAtleta: 'Roniere', tipo: 'amarelo', criadoEm: '2026-12-05T17:41:00.000Z' },
  { id: 'ev-r1-j06-04', numeroJogo: 6, jogoId: 'jogo-06', timeId: 'time-penarol', nomeAtleta: 'Mbappe', tipo: 'amarelo', criadoEm: '2026-12-05T17:44:00.000Z' },
  { id: 'ev-r1-j06-05', numeroJogo: 6, jogoId: 'jogo-06', timeId: 'time-boca', nomeAtleta: 'Tiago Gonçalves', tipo: 'amarelo', criadoEm: '2026-12-05T17:48:00.000Z' },
  // Jogo 7 (05/12) — River Plate 1 x 0 Independiente del Valle
  { id: 'ev-r1-j07-01', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-del-valle', nomeAtleta: 'Taiuri Reis', tipo: 'gol_contra', criadoEm: '2026-12-05T17:59:00.000Z', observacaoPadrao: 'Gol contra (computado para o River Plate)' },
  { id: 'ev-r1-j07-02', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-river', nomeAtleta: 'Junior Gonçalves', tipo: 'amarelo', criadoEm: '2026-12-05T18:02:00.000Z' },
  { id: 'ev-r1-j07-03', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-del-valle', nomeAtleta: 'Taiuri Reis', tipo: 'amarelo', criadoEm: '2026-12-05T18:03:00.000Z' },
  { id: 'ev-r1-j07-04', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-del-valle', nomeAtleta: 'Boltinho', tipo: 'amarelo', criadoEm: '2026-12-05T18:05:00.000Z' },
  { id: 'ev-r1-j07-05', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-del-valle', nomeAtleta: 'Lucas Couto', tipo: 'amarelo', criadoEm: '2026-12-05T18:07:00.000Z' },
  { id: 'ev-r1-j07-06', numeroJogo: 7, jogoId: 'jogo-07', timeId: 'time-del-valle', nomeAtleta: 'Alex', tipo: 'vermelho', criadoEm: '2026-12-05T18:09:00.000Z', observacaoPadrao: 'Cartão vermelho na 1ª Rodada' },
  // Jogo 8 (12/12) — River Plate 1 x 1 Cruzeiro
  { id: 'ev-r2-j08-01', numeroJogo: 8, jogoId: 'jogo-08', timeId: 'time-river', nomeAtleta: 'Junior Gonçalves', tipo: 'gol', criadoEm: '2026-12-12T15:51:00.000Z' },
  { id: 'ev-r2-j08-02', numeroJogo: 8, jogoId: 'jogo-08', timeId: 'time-cruzeiro', nomeAtleta: 'Tairan', tipo: 'gol', criadoEm: '2026-12-12T15:52:00.000Z' },
  // Jogo 9 (12/12) — Peñarol 4 x 1 Independiente del Valle
  { id: 'ev-r2-j09-01', numeroJogo: 9, jogoId: 'jogo-09', timeId: 'time-penarol', nomeAtleta: 'Gabriel Alves', tipo: 'gol', criadoEm: '2026-12-12T16:11:00.000Z' },
  { id: 'ev-r2-j09-02', numeroJogo: 9, jogoId: 'jogo-09', timeId: 'time-penarol', nomeAtleta: 'Roniere', tipo: 'gol', criadoEm: '2026-12-12T16:12:00.000Z' },
  { id: 'ev-r2-j09-03', numeroJogo: 9, jogoId: 'jogo-09', timeId: 'time-penarol', nomeAtleta: 'Roniere', tipo: 'gol', criadoEm: '2026-12-12T16:13:00.000Z' },
  { id: 'ev-r2-j09-04', numeroJogo: 9, jogoId: 'jogo-09', timeId: 'time-penarol', nomeAtleta: 'Roniere', tipo: 'gol', criadoEm: '2026-12-12T16:14:00.000Z' },
  { id: 'ev-r2-j09-05', numeroJogo: 9, jogoId: 'jogo-09', timeId: 'time-del-valle', nomeAtleta: 'Boltinho', tipo: 'gol', criadoEm: '2026-12-12T16:15:00.000Z' },
  // Jogo 10 (12/12) — Boca Juniors 2 x 2 Cruzeiro
  { id: 'ev-r2-j10-01', numeroJogo: 10, jogoId: 'jogo-10', timeId: 'time-boca', nomeAtleta: 'Pedro', tipo: 'gol', criadoEm: '2026-12-12T16:31:00.000Z' },
  { id: 'ev-r2-j10-02', numeroJogo: 10, jogoId: 'jogo-10', timeId: 'time-boca', nomeAtleta: 'Júnior Prof', tipo: 'gol', criadoEm: '2026-12-12T16:32:00.000Z' },
  { id: 'ev-r2-j10-03', numeroJogo: 10, jogoId: 'jogo-10', timeId: 'time-cruzeiro', nomeAtleta: 'Jonnes', tipo: 'gol', criadoEm: '2026-12-12T16:33:00.000Z' },
  { id: 'ev-r2-j10-04', numeroJogo: 10, jogoId: 'jogo-10', timeId: 'time-cruzeiro', nomeAtleta: 'Tairan', tipo: 'gol', criadoEm: '2026-12-12T16:34:00.000Z' },
  // Jogo 11 (12/12) — River Plate 0 x 0 Peñarol
  { id: 'ev-r2-j11-01', numeroJogo: 11, jogoId: 'jogo-11', timeId: 'time-river', nomeAtleta: 'Rafael Portugal', tipo: 'amarelo', criadoEm: '2026-12-12T16:51:00.000Z' },
  // Jogo 12 (12/12) — Independiente del Valle 0 x 2 Boca Juniors
  { id: 'ev-r2-j12-01', numeroJogo: 12, jogoId: 'jogo-12', timeId: 'time-boca', nomeAtleta: 'Tiago Ribeiro', tipo: 'gol', criadoEm: '2026-12-12T17:11:00.000Z' },
  { id: 'ev-r2-j12-02', numeroJogo: 12, jogoId: 'jogo-12', timeId: 'time-boca', nomeAtleta: 'Pedro', tipo: 'gol', criadoEm: '2026-12-12T17:12:00.000Z' },
  { id: 'ev-r2-j12-03', numeroJogo: 12, jogoId: 'jogo-12', timeId: 'time-del-valle', nomeAtleta: 'Taiuri Reis', tipo: 'amarelo', criadoEm: '2026-12-12T17:13:00.000Z' },
  { id: 'ev-r2-j12-04', numeroJogo: 12, jogoId: 'jogo-12', timeId: 'time-boca', nomeAtleta: 'Dinho', tipo: 'amarelo', criadoEm: '2026-12-12T17:14:00.000Z' },
  // Jogo 13 (12/12) — Cruzeiro 2 x 0 Peñarol
  { id: 'ev-r2-j13-01', numeroJogo: 13, jogoId: 'jogo-13', timeId: 'time-cruzeiro', nomeAtleta: 'Jonnes', tipo: 'gol', criadoEm: '2026-12-12T17:31:00.000Z' },
  { id: 'ev-r2-j13-02', numeroJogo: 13, jogoId: 'jogo-13', timeId: 'time-cruzeiro', nomeAtleta: 'Yuri', tipo: 'gol', criadoEm: '2026-12-12T17:32:00.000Z' },
  // Jogo 14 (12/12) — Boca Juniors 5 x 0 River Plate
  { id: 'ev-r2-j14-01', numeroJogo: 14, jogoId: 'jogo-14', timeId: 'time-boca', nomeAtleta: 'Tiago Ribeiro', tipo: 'gol', criadoEm: '2026-12-12T17:51:00.000Z' },
  { id: 'ev-r2-j14-02', numeroJogo: 14, jogoId: 'jogo-14', timeId: 'time-boca', nomeAtleta: 'Pedro', tipo: 'gol', criadoEm: '2026-12-12T17:52:00.000Z' },
  { id: 'ev-r2-j14-03', numeroJogo: 14, jogoId: 'jogo-14', timeId: 'time-boca', nomeAtleta: 'Feliphe', tipo: 'gol', criadoEm: '2026-12-12T17:53:00.000Z' },
  { id: 'ev-r2-j14-04', numeroJogo: 14, jogoId: 'jogo-14', timeId: 'time-boca', nomeAtleta: 'Feliphe', tipo: 'gol', criadoEm: '2026-12-12T17:54:00.000Z' },
  { id: 'ev-r2-j14-05', numeroJogo: 14, jogoId: 'jogo-14', timeId: 'time-boca', nomeAtleta: 'Feliphe', tipo: 'gol', criadoEm: '2026-12-12T17:55:00.000Z' },
];

export interface ReconciliarEventos1a14Stats {
  criados: number;
  jaExistiam: number;
  duplicadosCorrigidos: number;
  sumulasAdicionadas: number;
  naoCasados: Array<{ numeroJogo: number; nomeAtleta: string; timeId: string; tipo: string }>;
  idsRemovidos: string[];
}

export interface ReconciliarEventos1a14Result {
  nextState: ClubStoreState;
  stats: ReconciliarEventos1a14Stats;
}

function normNomeAtleta(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolverAssociadoParaConferencia(
  associados: Associado[],
  nomeAlvo: string,
  timeId: string
): Associado | null {
  const alvo = normNomeAtleta(nomeAlvo);
  if (!alvo) return null;
  const doTime = associados.filter((a) => a.timeId === timeId);
  const matchExact = (pool: Associado[]) =>
    pool.filter(
      (a) => normNomeAtleta(a.apelido) === alvo || normNomeAtleta(a.nome) === alvo
    );
  const noTime = matchExact(doTime);
  if (noTime.length === 1) return noTime[0];
  const globalExact = matchExact(associados);
  if (globalExact.length === 1) return globalExact[0];
  // Primeiro nome exato somente se for único no time (sem ambiguidade)
  const firstInTeam = doTime.filter((a) => {
    const fnNome = normNomeAtleta(a.nome).split(' ')[0];
    const fnApelido = normNomeAtleta(a.apelido).split(' ')[0];
    return fnNome === alvo || fnApelido === alvo;
  });
  if (firstInTeam.length === 1) return firstInTeam[0];
  return null;
}

/**
 * Reconcilia de forma estritamente idempotente os gols e cartões oficiais
 * dos jogos 1 a 14 do 12º Campeonato (camp-12-libertadores-2026).
 * NÃO altera datas, horários, confrontos, placares, associados, votos,
 * financeiro, capas, regras ou outros campeonatos.
 */
export function reconciliarEventosOficiaisJogos1a14(
  state: ClubStoreState,
  options?: {
    specs?: EventoConferenciaSpec[];
    force?: boolean;
    nowIso?: string;
  }
): ReconciliarEventos1a14Result {
  const force = Boolean(options?.force);
  const nowIso = options?.nowIso || new Date().toISOString();
  const emptyStats: ReconciliarEventos1a14Stats = {
    criados: 0,
    jaExistiam: 0,
    duplicadosCorrigidos: 0,
    sumulasAdicionadas: 0,
    naoCasados: [],
    idsRemovidos: [],
  };

  if (!force && (state.sumulaEventos1a14SyncVersion ?? 0) >= SUMULA_GOLS_CARTOES_SYNC_VERSION) {
    return { nextState: state, stats: emptyStats };
  }
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== CAMP_ID_12_EDICAO) {
    return {
      nextState: {
        ...state,
        sumulaEventos1a14SyncVersion: SUMULA_GOLS_CARTOES_SYNC_VERSION,
      },
      stats: emptyStats,
    };
  }

  const specs = options?.specs || EVENTOS_CONFERENCIA_OFICIAL_1_A_14;
  const jogos = Array.isArray(state.jogos) ? state.jogos : [];
  const associados = Array.isArray(state.associados) ? state.associados : [];
  const prevEventos = Array.isArray(state.eventos) ? state.eventos : [];
  const prevSumulas = Array.isArray(state.sumulas) ? state.sumulas : [];
  const prevTombstones = Array.isArray(state.sumulaEventosRemovidosIds)
    ? state.sumulaEventosRemovidosIds
    : [];

  // Mapa numeroJogo -> jogo.id real no estado (fallback para jogo-XX)
  const targetJogoByNum = new Map<number, string>();
  const targetJogoIds = new Set<string>();
  for (let num = 1; num <= 14; num++) {
    const pad = String(num).padStart(2, '0');
    const found =
      jogos.find((j) => Number(j.numeroJogo) === num && (!j.campeonatoId || j.campeonatoId === CAMP_ID_12_EDICAO)) ||
      jogos.find((j) => j.id === `jogo-${pad}`);
    const jId = found?.id || `jogo-${pad}`;
    targetJogoByNum.set(num, jId);
    targetJogoIds.add(jId);
  }

  // Agrupa specs resolvidos por jogoId real
  const specsByJogo = new Map<
    string,
    Array<EventoConferenciaSpec & { associadoId: string }>
  >();
  const naoCasados: ReconciliarEventos1a14Stats['naoCasados'] = [];

  for (const spec of specs) {
    const assoc = resolverAssociadoParaConferencia(associados, spec.nomeAtleta, spec.timeId);
    if (!assoc) {
      naoCasados.push({
        numeroJogo: spec.numeroJogo,
        nomeAtleta: spec.nomeAtleta,
        timeId: spec.timeId,
        tipo: spec.tipo,
      });
      continue;
    }
    const jId = targetJogoByNum.get(spec.numeroJogo) || spec.jogoId;
    const arr = specsByJogo.get(jId) || [];
    arr.push({ ...spec, associadoId: assoc.id });
    specsByJogo.set(jId, arr);
  }

  // Preserva todos os eventos fora dos jogos 1–14 e todas as substituições
  const keptEventos: JogoEvento[] = prevEventos.filter(
    (e) => !targetJogoIds.has(e.jogoId) || e.tipo === 'substituicao'
  );
  const removedIds: string[] = [];
  const histUpdatesByJogo = new Map<string, string>();
  let criados = 0;
  let jaExistiam = 0;
  let duplicadosCorrigidos = 0;

  const isSeedR1Id = (id: string) => id.startsWith('ev-r1-');

  for (const [jogoId, jogoSpecs] of specsByJogo.entries()) {
    const existingForGame = prevEventos.filter(
      (e) => e.jogoId === jogoId && e.tipo !== 'substituicao'
    );
    const usedExistingIds = new Set<string>();
    const keptForGame: JogoEvento[] = [];
    let nextSeq = 1;

    // Primeiro preserva eventos que já existem com o mesmo (timeId, associadoId, tipo)
    // priorizando ID canônico ou eventos que já possuam minuto oficial informado
    const sortedCandidates = [...existingForGame].sort((a, b) => {
      const aCanon = a.id.startsWith('ev-r1-') || a.id.startsWith('ev-r2-') ? 1 : 0;
      const bCanon = b.id.startsWith('ev-r1-') || b.id.startsWith('ev-r2-') ? 1 : 0;
      const aHasRealMin = a.minutoNaoInformado ? 0 : 1;
      const bHasRealMin = b.minutoNaoInformado ? 0 : 1;
      if (bHasRealMin !== aHasRealMin) return bHasRealMin - aHasRealMin;
      if (bCanon !== aCanon) return bCanon - aCanon;
      return (a.minuto || 0) - (b.minuto || 0);
    });

    let createdInGame = 0;
    const usedSpecIdx = new Set<number>();

    // Passa 1: casamento exato por ID
    jogoSpecs.forEach((spec, idx) => {
      const byId = sortedCandidates.find(
        (c) =>
          !usedExistingIds.has(c.id) &&
          c.id === spec.id &&
          c.timeId === spec.timeId &&
          c.associadoId === spec.associadoId &&
          c.tipo === spec.tipo
      );
      if (byId) {
        usedExistingIds.add(byId.id);
        usedSpecIdx.add(idx);
        keptForGame.push(byId);
        jaExistiam += 1;
        nextSeq = Math.max(nextSeq, (Number(byId.minuto) || 0) + 1);
      }
    });

    // Passa 2: casamento por (timeId, associadoId, tipo) respeitando multiplicidade
    jogoSpecs.forEach((spec, idx) => {
      if (usedSpecIdx.has(idx)) return;
      const match = sortedCandidates.find(
        (c) =>
          !usedExistingIds.has(c.id) &&
          c.timeId === spec.timeId &&
          c.associadoId === spec.associadoId &&
          c.tipo === spec.tipo
      );
      if (match) {
        usedExistingIds.add(match.id);
        usedSpecIdx.add(idx);
        keptForGame.push(match);
        jaExistiam += 1;
        nextSeq = Math.max(nextSeq, (Number(match.minuto) || 0) + 1);
      }
    });

    // Passa 3: cria somente o evento faltante
    jogoSpecs.forEach((spec, idx) => {
      if (usedSpecIdx.has(idx)) return;
      const usedSeedEv = INITIAL_EVENTOS_12_EDICAO.find((e) => e.id === spec.id);
      const isR1WithMinute = isSeedR1Id(spec.id) && usedSeedEv && !usedSeedEv.minutoNaoInformado;
      const novoEvento: JogoEvento = isR1WithMinute
        ? { ...usedSeedEv, jogoId, timeId: spec.timeId, associadoId: spec.associadoId }
        : {
            id: spec.id,
            jogoId,
            timeId: spec.timeId,
            associadoId: spec.associadoId,
            tipo: spec.tipo,
            minuto: nextSeq++,
            minutoNaoInformado: true,
            periodo: '1T',
            criadoEm: spec.criadoEm,
            observacao: spec.observacaoPadrao
              ? `${spec.observacaoPadrao} · ${OBS_CONFERENCIA_MINUTO_NAO_INFORMADO}`
              : OBS_CONFERENCIA_MINUTO_NAO_INFORMADO,
          };
      keptForGame.push(novoEvento);
      criados += 1;
      createdInGame += 1;
    });

    // Passa 4: remove duplicados ou divergentes restantes deste jogo e guarda tombstone
    let removedInGame = 0;
    for (const c of existingForGame) {
      if (!usedExistingIds.has(c.id)) {
        // Se algum nome do mesmo jogo não casou com segurança, não apaga evento do jogo
        if (naoCasados.some((n) => targetJogoByNum.get(n.numeroJogo) === jogoId)) {
          keptForGame.push(c);
          continue;
        }
        removedIds.push(c.id);
        duplicadosCorrigidos += 1;
        removedInGame += 1;
      }
    }

    // Ordena mantendo sequência interna limpa
    keptForGame.sort(
      (a, b) => (Number(a.minuto) || 0) - (Number(b.minuto) || 0) || a.id.localeCompare(b.id)
    );
    keptEventos.push(...keptForGame);

    if (createdInGame > 0 || removedInGame > 0) {
      const parts: string[] = [];
      if (createdInGame > 0) parts.push(`${createdInGame} lance(s) incluído(s)`);
      if (removedInGame > 0) parts.push(`${removedInGame} duplicado(s)/incorreto(s) removido(s)`);
      histUpdatesByJogo.set(
        jogoId,
        `Conferência oficial da súmula: ${parts.join(' e ')} (${OBS_CONFERENCIA_MINUTO_NAO_INFORMADO}).`
      );
    }
  }

  // Garante súmulas encerradas para jogos 1–14 sem sobrescrever escalações/votos existentes
  const seedSumulaByJogo = new Map<string, SumulaJogo>();
  for (const s of INITIAL_SUMULAS_12_EDICAO) {
    const num = Number(s.jogoId.replace(/\D/g, ''));
    const realJogoId = targetJogoByNum.get(num) || s.jogoId;
    seedSumulaByJogo.set(realJogoId, { ...s, jogoId: realJogoId });
  }

  let sumulasAdicionadas = 0;
  const nextSumulasMap = new Map(prevSumulas.map((s) => [s.jogoId, s]));

  for (const [jogoId, seedSum] of seedSumulaByJogo.entries()) {
    const prevSum = nextSumulasMap.get(jogoId);
    const histDesc = histUpdatesByJogo.get(jogoId);
    const histEntry = histDesc
      ? {
          id: `hist-conf-${jogoId}-${nowIso.slice(0, 10)}-${criados}-${duplicadosCorrigidos}`,
          acao: 'gravou' as const,
          descricao: histDesc,
          autorNome: 'Conferência Oficial',
          dataHora: nowIso,
        }
      : null;
    if (!prevSum) {
      nextSumulasMap.set(jogoId, {
        ...seedSum,
        ...(histEntry ? { historico: [...(seedSum.historico || []), histEntry] } : {}),
      });
      sumulasAdicionadas += 1;
    } else {
      const nextHist = histEntry
        ? [...(prevSum.historico || []), histEntry]
        : prevSum.historico;
      nextSumulasMap.set(jogoId, {
        ...prevSum,
        encerrada: true,
        periodoAtual: 'encerrado',
        observacoesArbitro: prevSum.observacoesArbitro?.trim()
          ? prevSum.observacoesArbitro
          : seedSum.observacoesArbitro,
        ...(nextHist ? { historico: nextHist } : {}),
      });
    }
  }

  const nextTombstones = Array.from(new Set([...prevTombstones, ...removedIds]));

  return {
    nextState: {
      ...state,
      eventos: keptEventos,
      sumulas: Array.from(nextSumulasMap.values()),
      sumulaEventos1a14SyncVersion: SUMULA_GOLS_CARTOES_SYNC_VERSION,
      sumulaEventosRemovidosIds: nextTombstones,
    },
    stats: {
      criados,
      jaExistiam,
      duplicadosCorrigidos,
      sumulasAdicionadas,
      naoCasados,
      idsRemovidos: removedIds,
    },
  };
}
