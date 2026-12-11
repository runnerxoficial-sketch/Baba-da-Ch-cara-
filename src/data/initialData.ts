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
import { chaveCanonicaJogo } from '../utils/tournamentEngine';

const CAMP_ID = 'camp-12-libertadores-2026';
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
  { id: 'assoc-of-01', nome: 'Yuri Nogueira', apelido: 'Yuri', telefone: '75991997866', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula · Presidente', ehCapitao: true, timeId: 'time-cruzeiro', numeroCamisa: 9 },
  { id: 'assoc-of-02', nome: 'Bruno', apelido: 'Bruno', timeId: 'time-del-valle', numeroCamisa: 2 },
  { id: 'assoc-of-03', nome: 'Gleidson', apelido: 'Gleidson', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-04', nome: 'Tiago Gonçalves', apelido: 'Tiago Gonçalves', timeId: 'time-boca', numeroCamisa: 8 },
  { id: 'assoc-of-05', nome: 'Marcos', apelido: 'Marcos', perfil: 'direcao', ehCapitao: true, cargoDirecao: 'Diretoria / Súmula · Capitão', timeId: 'time-boca', numeroCamisa: 6 },
  { id: 'assoc-of-06', nome: 'Gabriel Alves', apelido: 'Gabriel Alves', timeId: 'time-penarol', numeroCamisa: 4 },
  { id: 'assoc-of-07', nome: 'Tauan', apelido: 'Tauan', ehCapitao: true, cargoDirecao: 'Capitão de Equipe', timeId: 'time-del-valle', numeroCamisa: 8 },
  { id: 'assoc-of-08', nome: 'Graumman', apelido: 'Graumman', timeId: 'time-boca', numeroCamisa: 4 },
  { id: 'assoc-of-09', nome: 'Alex', apelido: 'Alex', timeId: 'time-del-valle', numeroCamisa: 1 },
  { id: 'assoc-of-10', nome: 'Léo Macêdo', apelido: 'Léo Macêdo', timeId: 'time-river', numeroCamisa: 8 },
  { id: 'assoc-of-11', nome: 'Pedro', apelido: 'Pedro', timeId: 'time-boca', numeroCamisa: 7 },
  { id: 'assoc-of-12', nome: 'Ronny', apelido: 'Rony', timeId: 'time-penarol', numeroCamisa: 9, observacoes: 'Associado oficial (inscrito como Rony no Peñarol)' },
  { id: 'assoc-of-13', nome: 'Denilson', apelido: 'Denilson', ehCapitao: true, cargoDirecao: 'Capitão de Equipe', timeId: 'time-penarol', numeroCamisa: 3 },
  { id: 'assoc-of-14', nome: 'Alan', apelido: 'Alan', timeId: 'time-boca', numeroCamisa: 1 },
  { id: 'assoc-of-15', nome: 'Gabriel Moraes', apelido: 'Gabriel Moraes', timeId: 'time-river', numeroCamisa: 2 },
  { id: 'assoc-of-16', nome: 'David', apelido: 'David', timeId: 'time-del-valle', numeroCamisa: 3 },
  { id: 'assoc-of-17', nome: 'André', apelido: 'André', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-18', nome: 'Matheus Costa', apelido: 'Matheus Costa', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-19', nome: 'Roniere', apelido: 'Roniere', timeId: 'time-penarol', numeroCamisa: 8 },
  { id: 'assoc-of-20', nome: 'Val', apelido: 'Val', observacoes: 'Associado oficial (baba semanal)' },
  { id: 'assoc-of-21', nome: 'Taiuri', apelido: 'Taiuri', timeId: 'time-del-valle', numeroCamisa: 9 },
  { id: 'assoc-of-22', nome: 'Mbappe', apelido: 'Mbappe', timeId: 'time-penarol', numeroCamisa: 7 },
  { id: 'assoc-of-23', nome: 'Lismar', apelido: 'Lismar', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula', observacoes: 'Diretoria / Súmula (grafado também como Mismá / Linsmar)' },
  { id: 'assoc-of-24', nome: 'Matheus Araújo', apelido: 'Matheus Araújo', perfil: 'direcao', cargoDirecao: 'Diretoria / Súmula', timeId: 'time-cruzeiro', numeroCamisa: 7 },
  // Extras / Goleiros / Diretoria (25 a 29)
  { id: 'assoc-of-25', nome: 'Feliphe', apelido: 'Feliphe', timeId: 'time-boca', numeroCamisa: 3 },
  { id: 'assoc-of-26', nome: 'Álisson', apelido: 'Álisson', timeId: 'time-penarol', numeroCamisa: 1 },
  { id: 'assoc-of-27', nome: 'Tairan', apelido: 'Tairan', timeId: 'time-cruzeiro', numeroCamisa: 8 },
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
}> = [
  // Boca Juniors (3 convidados)
  { id: 'assoc-conv-01', nome: 'Dinho', timeId: 'time-boca', numeroCamisa: 2, ehGoleiro: true },
  { id: 'assoc-conv-02', nome: 'Junior Prof', timeId: 'time-boca', numeroCamisa: 5 },
  { id: 'assoc-conv-03', nome: 'Tiago Ribeiro', timeId: 'time-boca', numeroCamisa: 9 },
  // Cruzeiro (6 convidados)
  { id: 'assoc-conv-04', nome: 'Ayrk Ítalo', timeId: 'time-cruzeiro', numeroCamisa: 1 },
  { id: 'assoc-conv-05', nome: 'Ederson Paz', timeId: 'time-cruzeiro', numeroCamisa: 2 },
  { id: 'assoc-conv-06', nome: 'Erick', timeId: 'time-cruzeiro', numeroCamisa: 3 },
  { id: 'assoc-conv-07', nome: 'Jonnes', timeId: 'time-cruzeiro', numeroCamisa: 4 },
  { id: 'assoc-conv-08', nome: 'Léo Paredão', timeId: 'time-cruzeiro', numeroCamisa: 5, ehGoleiro: true },
  { id: 'assoc-conv-09', nome: 'Léo Santos', timeId: 'time-cruzeiro', numeroCamisa: 6 },
  // Independiente del Valle (4 convidados)
  { id: 'assoc-conv-10', nome: 'Kayo', timeId: 'time-del-valle', numeroCamisa: 4 },
  { id: 'assoc-conv-11', nome: 'Lucas Carmo', timeId: 'time-del-valle', numeroCamisa: 5 },
  { id: 'assoc-conv-12', nome: 'Railan', timeId: 'time-del-valle', numeroCamisa: 6, ehGoleiro: true },
  { id: 'assoc-conv-13', nome: 'Rapha Freitas', timeId: 'time-del-valle', numeroCamisa: 7 },
  // Peñarol (3 convidados)
  { id: 'assoc-conv-14', nome: 'Daniel', timeId: 'time-penarol', numeroCamisa: 2 },
  { id: 'assoc-conv-15', nome: 'Liédson', timeId: 'time-penarol', numeroCamisa: 5, ehGoleiro: true },
  { id: 'assoc-conv-16', nome: 'Maddson', timeId: 'time-penarol', numeroCamisa: 6 },
  // River Plate (6 convidados)
  { id: 'assoc-conv-17', nome: 'José', timeId: 'time-river', numeroCamisa: 3 },
  { id: 'assoc-conv-18', nome: 'Magrão', timeId: 'time-river', numeroCamisa: 4 },
  { id: 'assoc-conv-19', nome: 'Igor', timeId: 'time-river', numeroCamisa: 5 },
  { id: 'assoc-conv-20', nome: 'Rafael Portugal', timeId: 'time-river', numeroCamisa: 6 },
  { id: 'assoc-conv-21', nome: 'Junior Gonçalves', timeId: 'time-river', numeroCamisa: 7 },
  { id: 'assoc-conv-22', nome: 'Ronieri Rios', timeId: 'time-river', numeroCamisa: 9 },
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
  ...GUEST_PLAYERS_SEED.map((g) => ({
    id: g.id,
    nome: g.nome,
    apelido: g.nome,
    telefone: '',
    email: '',
    posicao: (g.ehGoleiro ? 'Goleiro' : 'Linha') as Associado['posicao'],
    perfil: 'associado' as const,
    ehAssociadoOficial: false,
    cargoDirecao: 'Convidado Campeonato',
    timeId: g.timeId,
    numeroCamisa: g.numeroCamisa,
    ehGoleiro: Boolean(g.ehGoleiro),
    ehCapitao: false,
    status: 'ativo' as const,
    aprovado: true,
    dataEntrada: '2026-11-20',
    observacoes: 'Convidado inscrito no 12º Campeonato',
  })),
];

export const INITIAL_ELENCO_JOGADORES: ElencoJogador[] = INITIAL_ASSOCIADOS.filter(
  (a) => Boolean(a.timeId && a.numeroCamisa)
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

export const RODADA_1_SEED_VERSION = 1;

const teamRosterIds = (teamId: string): string[] =>
  INITIAL_ASSOCIADOS.filter((a) => a.timeId === teamId).map((a) => a.id);

export const JOGOS_OFICIAIS_12_EDICAO: Jogo[] = [
  // 1ª Rodada — 05/12/2026 (Sábado) — Chácara Alegria
  {
    id: 'jogo-01',
    campeonatoId: CAMP_ID,
    numeroJogo: 1,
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
    observacoes: 'Gols: Daniel (Peñarol); Igor e Gabriel Moraes (River Plate). Amarelos: Roni e Álisson (Peñarol).',
  },
  {
    id: 'jogo-02',
    campeonatoId: CAMP_ID,
    numeroJogo: 2,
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
    observacoes: 'Gol: Pedro (Boca Juniors). Amarelo: Tatyuri (Independiente del Valle).',
  },
  {
    id: 'jogo-03',
    campeonatoId: CAMP_ID,
    numeroJogo: 3,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:30',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:30',
    status: 'em_andamento',
    observacoes: 'Placar final pendente de confirmação: gol registrado de Erick (Cruzeiro).',
  },
  {
    id: 'jogo-04',
    campeonatoId: CAMP_ID,
    numeroJogo: 4,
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
    observacoes: 'Gols: Felipe e Thiago Ribeiro (Boca Juniors).',
  },
  {
    id: 'jogo-05',
    campeonatoId: CAMP_ID,
    numeroJogo: 5,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:10',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:10',
    status: 'em_andamento',
    observacoes: 'Placar final pendente de confirmação: gol registrado de Tayran (Cruzeiro).',
  },
  {
    id: 'jogo-06',
    campeonatoId: CAMP_ID,
    numeroJogo: 6,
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
    observacoes: 'Gols: Roni / Ronielto (Peñarol); Felipe (Boca Juniors). Amarelos: Ronieli e M. Mbappé (Peñarol); Thiago Gonçalves (Boca Juniors).',
  },
  {
    id: 'jogo-07',
    campeonatoId: CAMP_ID,
    numeroJogo: 7,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-del-valle',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:50',
    status: 'em_andamento',
    observacoes: 'Placar final pendente de confirmação: gol contra de Tatyuri (IDV) pró River Plate + cartões registrados.',
  },

  // 2ª Rodada — 12/12/2026 (Sábado) — Chácara Alegria
  {
    id: 'jogo-08',
    campeonatoId: CAMP_ID,
    numeroJogo: 8,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: null,
    placarVisitante: null,
    horario: '15:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 15:50',
    status: 'agendado',
  },
  {
    id: 'jogo-09',
    campeonatoId: CAMP_ID,
    numeroJogo: 9,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-del-valle',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:10',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:10',
    status: 'agendado',
  },
  {
    id: 'jogo-10',
    campeonatoId: CAMP_ID,
    numeroJogo: 10,
    fase: 'turno',
    rodada: 2,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-cruzeiro',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:30',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:30',
    status: 'agendado',
  },
  {
    id: 'jogo-11',
    campeonatoId: CAMP_ID,
    numeroJogo: 11,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-penarol',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 16:50',
    status: 'agendado',
  },
  {
    id: 'jogo-12',
    campeonatoId: CAMP_ID,
    numeroJogo: 12,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-del-valle',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:10',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:10',
    status: 'agendado',
  },
  {
    id: 'jogo-13',
    campeonatoId: CAMP_ID,
    numeroJogo: 13,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-cruzeiro',
    timeVisitanteId: 'time-penarol',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:30',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:30',
    status: 'agendado',
  },
  {
    id: 'jogo-14',
    campeonatoId: CAMP_ID,
    numeroJogo: 14,
    fase: 'returno',
    rodada: 2,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-river',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:50',
    dataIso: '2026-12-12',
    local: 'Chácara Alegria',
    rotuloData: '12/12 (Sáb) · 17:50',
    status: 'agendado',
  },

  // 3ª Rodada — 19/12/2026 (Sábado) — Chácara Alegria
  {
    id: 'jogo-15',
    campeonatoId: CAMP_ID,
    numeroJogo: 15,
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
    fase: 'final',
    rodada: 4,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-cruzeiro',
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

export function gerarTabelaTurnoReturno(times: TimeCampeonato[], campeonatoId: string): Jogo[] {
  const lockedTimes = times.slice(0, 5);
  if (campeonatoId === CAMP_ID && lockedTimes.length === 5) {
    return JOGOS_OFICIAIS_12_EDICAO.map((j) => ({ ...j }));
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
        rotuloData: 'Sábado · Turno',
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
        rotuloData: 'Sábado · Returno',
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
    formato: '5 times em turno e returno (20 jogos) + Final (Jogo 21)',
    dataInicio: '2026-12-05',
    nomeTimeCampeao: 'Em disputa (Final dia 19/12)',
    nomeVice: 'A definir',
    artilheiro: 'Em disputa',
    observacoes: '5 equipes · 20 jogos em turno e returno + Grande Final na Chácara Alegria.',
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
  ...[5, 4, 3, 2, 1].map((ed) => ({
    id: `hist-${ed}`,
    numeroEdicao: ed,
    rotuloEdicao: `${ed}ª Edição`,
    semestre: null,
    ano: null,
    temaCampeonato: 'A preencher',
    nomeCopa: 'Copa Baba da Chácara',
    formato: 'A preencher',
    nomeTimeCampeao: 'A preencher',
    nomeVice: 'A preencher',
    artilheiro: 'A preencher',
    observacoes: 'Edição histórica aguardando preenchimento oficial pela Direção.',
    timesParticipantes: [],
    jogadoresCampeoes: [],
    elencoDetalhado: [],
    placarFinal: '',
  })),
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
  aberta: true,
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
    rotuloCriacao: 'A definir / Preencher ano oficial',
    historiaResumo:
      'O Baba da Chácara reúne 28 associados oficiais e atletas convidados em torno do futebol amador organizado na Chácara Alegria. Sob a presidência de Yuri Nogueira, realiza campeonatos semestrais (incluindo a Copa Vinícius Moreira em homenagem ao Bolt) culminando na grande RECOPA anual, com mensalidade variável ajustada conforme a quantidade de sábados e o campo definido.',
    marcosHistoricos: [
      'Fundação da associação Baba da Chácara — ano oficial em preenchimento pela Direção.',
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
      'Formato oficial: 5 times em turno e returno (20 jogos) + Final (Jogo 21) entre 1º e 2º colocados.',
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
      descricao: 'Sequência do turno e início dos confrontos de returno.',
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
  campeoesSchemaVersion: 2,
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
  rodada1SeedVersion: RODADA_1_SEED_VERSION,
};

export const INITIAL_SUMULAS_12_EDICAO: SumulaJogo[] = [
  {
    jogoId: 'jogo-01',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 15:50',
    duracaoTempoMin: 20,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol'),
    escalacaoVisitanteIds: teamRosterIds('time-river'),
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Daniel (Peñarol); Igor e Gabriel Moraes (River Plate). Amarelos: Roni e Álisson (Peñarol).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-02',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:10',
    duracaoTempoMin: 20,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-boca'),
    escalacaoVisitanteIds: teamRosterIds('time-del-valle'),
    observacoesArbitro:
      'Partida encerrada oficialmente. Gol: Pedro (Boca Juniors). Amarelo: Tatyuri (Independiente del Valle).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-03',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:30',
    duracaoTempoMin: 20,
    periodoAtual: '2T',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol'),
    escalacaoVisitanteIds: teamRosterIds('time-cruzeiro'),
    observacoesArbitro:
      'Placar final pendente de confirmação pela Direção: gol registrado de Erick (Cruzeiro). Complete os demais lances (se houver) e clique em Finalizar partida.',
    encerrada: false,
    parada: true,
  },
  {
    jogoId: 'jogo-04',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 16:50',
    duracaoTempoMin: 20,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-river'),
    escalacaoVisitanteIds: teamRosterIds('time-boca'),
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Felipe e Thiago Ribeiro (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-05',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:10',
    duracaoTempoMin: 20,
    periodoAtual: '2T',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-del-valle'),
    escalacaoVisitanteIds: teamRosterIds('time-cruzeiro'),
    observacoesArbitro:
      'Placar final pendente de confirmação pela Direção: gol registrado de Tayran (Cruzeiro). Complete os demais lances (se houver) e clique em Finalizar partida.',
    encerrada: false,
    parada: true,
  },
  {
    jogoId: 'jogo-06',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:30',
    duracaoTempoMin: 20,
    periodoAtual: 'encerrado',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-penarol'),
    escalacaoVisitanteIds: teamRosterIds('time-boca'),
    observacoesArbitro:
      'Partida encerrada oficialmente. Gols: Roni / Ronielto (Peñarol); Felipe (Boca Juniors). Amarelos: Ronieli e M. Mbappé (Peñarol); Thiago Gonçalves (Boca Juniors).',
    encerrada: true,
    parada: false,
  },
  {
    jogoId: 'jogo-07',
    arbitro: 'Yuri Nogueira',
    local: 'Chácara Alegria',
    dataHora: '05/12 (Sáb) · 17:50',
    duracaoTempoMin: 20,
    periodoAtual: '2T',
    cronometroIniciadoEm: null,
    segundosAcumulados: 1200,
    escalacaoMandanteIds: teamRosterIds('time-river'),
    escalacaoVisitanteIds: teamRosterIds('time-del-valle'),
    observacoesArbitro:
      'Placar final pendente de confirmação pela Direção: gol contra de Tatyuri (Independiente del Valle) a favor do River Plate + cartões registrados (amarelos: Júnior, Tatyuri Reis, Bolt/Davi, Lucas Carmo; vermelho: Alex). Complete os demais lances se houver e finalize a partida.',
    encerrada: false,
    parada: true,
  },
];

export const INITIAL_EVENTOS_12_EDICAO: JogoEvento[] = [
  // Jogo 1: Peñarol 1 x 2 River Plate
  {
    id: 'ev-r1-j01-01',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-conv-14', // Daniel
    tipo: 'gol',
    minuto: 6,
    periodo: '1T',
    criadoEm: '2026-12-05T15:56:00.000Z',
  },
  {
    id: 'ev-r1-j01-02',
    jogoId: 'jogo-01',
    timeId: 'time-river',
    associadoId: 'assoc-conv-19', // Igor
    tipo: 'gol',
    minuto: 11,
    periodo: '1T',
    criadoEm: '2026-12-05T16:01:00.000Z',
  },
  {
    id: 'ev-r1-j01-03',
    jogoId: 'jogo-01',
    timeId: 'time-river',
    associadoId: 'assoc-of-15', // Gabriel Moraes
    tipo: 'gol',
    minuto: 17,
    periodo: '2T',
    criadoEm: '2026-12-05T16:07:00.000Z',
  },
  {
    id: 'ev-r1-j01-04',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-12', // Roni
    tipo: 'amarelo',
    minuto: 14,
    periodo: '2T',
    criadoEm: '2026-12-05T16:04:00.000Z',
  },
  {
    id: 'ev-r1-j01-05',
    jogoId: 'jogo-01',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-26', // Álisson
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
    associadoId: 'assoc-of-11', // Pedro
    tipo: 'gol',
    minuto: 12,
    periodo: '2T',
    criadoEm: '2026-12-05T16:22:00.000Z',
  },
  {
    id: 'ev-r1-j02-02',
    jogoId: 'jogo-02',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // Tatyuri
    tipo: 'amarelo',
    minuto: 16,
    periodo: '2T',
    criadoEm: '2026-12-05T16:26:00.000Z',
  },

  // Jogo 3: Peñarol x Cruzeiro (placar pendente · gol de Erick)
  {
    id: 'ev-r1-j03-01',
    jogoId: 'jogo-03',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-conv-06', // Erick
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
    associadoId: 'assoc-of-25', // Felipe (Feliphe)
    tipo: 'gol',
    minuto: 7,
    periodo: '1T',
    criadoEm: '2026-12-05T16:57:00.000Z',
  },
  {
    id: 'ev-r1-j04-02',
    jogoId: 'jogo-04',
    timeId: 'time-boca',
    associadoId: 'assoc-conv-03', // Thiago Ribeiro
    tipo: 'gol',
    minuto: 15,
    periodo: '2T',
    criadoEm: '2026-12-05T17:05:00.000Z',
  },

  // Jogo 5: Independiente del Valle x Cruzeiro (placar pendente · gol de Tayran)
  {
    id: 'ev-r1-j05-01',
    jogoId: 'jogo-05',
    timeId: 'time-cruzeiro',
    associadoId: 'assoc-of-27', // Tayran (Tairan)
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
    associadoId: 'assoc-of-12', // Roni / Ronielto
    tipo: 'gol',
    minuto: 8,
    periodo: '1T',
    criadoEm: '2026-12-05T17:38:00.000Z',
  },
  {
    id: 'ev-r1-j06-02',
    jogoId: 'jogo-06',
    timeId: 'time-boca',
    associadoId: 'assoc-of-25', // Felipe (Feliphe)
    tipo: 'gol',
    minuto: 16,
    periodo: '2T',
    criadoEm: '2026-12-05T17:46:00.000Z',
  },
  {
    id: 'ev-r1-j06-03',
    jogoId: 'jogo-06',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-19', // Ronieli (Roniere)
    tipo: 'amarelo',
    minuto: 11,
    periodo: '1T',
    criadoEm: '2026-12-05T17:41:00.000Z',
  },
  {
    id: 'ev-r1-j06-04',
    jogoId: 'jogo-06',
    timeId: 'time-penarol',
    associadoId: 'assoc-of-22', // M. Mbappé
    tipo: 'amarelo',
    minuto: 14,
    periodo: '2T',
    criadoEm: '2026-12-05T17:44:00.000Z',
  },
  {
    id: 'ev-r1-j06-05',
    jogoId: 'jogo-06',
    timeId: 'time-boca',
    associadoId: 'assoc-of-04', // Thiago Gonçalves
    tipo: 'amarelo',
    minuto: 18,
    periodo: '2T',
    criadoEm: '2026-12-05T17:48:00.000Z',
  },

  // Jogo 7: River Plate x Independiente del Valle (placar pendente)
  {
    id: 'ev-r1-j07-01',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // Tatyuri (gol contra pró River Plate)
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
    associadoId: 'assoc-conv-21', // Júnior (Junior Gonçalves)
    tipo: 'amarelo',
    minuto: 12,
    periodo: '2T',
    criadoEm: '2026-12-05T18:02:00.000Z',
  },
  {
    id: 'ev-r1-j07-03',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-21', // Tatyuri Reis
    tipo: 'amarelo',
    minuto: 13,
    periodo: '2T',
    criadoEm: '2026-12-05T18:03:00.000Z',
  },
  {
    id: 'ev-r1-j07-04',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-16', // Bolt / Davi (David)
    tipo: 'amarelo',
    minuto: 15,
    periodo: '2T',
    criadoEm: '2026-12-05T18:05:00.000Z',
  },
  {
    id: 'ev-r1-j07-05',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-conv-11', // Lucas Carmo
    tipo: 'amarelo',
    minuto: 17,
    periodo: '2T',
    criadoEm: '2026-12-05T18:07:00.000Z',
  },
  {
    id: 'ev-r1-j07-06',
    jogoId: 'jogo-07',
    timeId: 'time-del-valle',
    associadoId: 'assoc-of-09', // Alex (cartão vermelho)
    tipo: 'vermelho',
    minuto: 19,
    periodo: '2T',
    criadoEm: '2026-12-05T18:09:00.000Z',
    observacao: 'Cartão vermelho na 1ª Rodada',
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

  const seededGameIds = new Set(['jogo-01', 'jogo-02', 'jogo-03', 'jogo-04', 'jogo-05', 'jogo-06', 'jogo-07']);
  const seededJogoList = JOGOS_OFICIAIS_12_EDICAO.filter((j) => seededGameIds.has(j.id));
  const seededJogoMap = new Map(seededJogoList.map((j) => [j.id, j]));
  const seededByCanonicalKey = new Map(seededJogoList.map((j) => [chaveCanonicaJogo(j), j]));
  const existingSumulasByJogo = new Set(state.sumulas.map((s) => s.jogoId));
  const existingEventosByJogo = new Set(state.eventos.map((e) => e.jogoId));

  const jogosToBackfill = new Set<string>();
  const matchedSeedIds = new Set<string>();

  const nextJogos = state.jogos.map((j) => {
    const seedJogo = seededJogoMap.get(j.id) || seededByCanonicalKey.get(chaveCanonicaJogo(j));
    if (!seedJogo) return j;
    matchedSeedIds.add(seedJogo.id);
    const hasExistingData =
      j.status !== 'agendado' ||
      existingSumulasByJogo.has(j.id) ||
      existingEventosByJogo.has(j.id);
    if (hasExistingData) return j;
    jogosToBackfill.add(seedJogo.id);
    const swapped =
      j.timeMandanteId === seedJogo.timeVisitanteId &&
      j.timeVisitanteId === seedJogo.timeMandanteId;
    return {
      ...j,
      placarMandante: swapped ? seedJogo.placarVisitante : seedJogo.placarMandante,
      placarVisitante: swapped ? seedJogo.placarMandante : seedJogo.placarVisitante,
      horario: seedJogo.horario,
      dataIso: seedJogo.dataIso,
      local: seedJogo.local,
      rotuloData: seedJogo.rotuloData,
      status: seedJogo.status,
      observacoes: seedJogo.observacoes,
    };
  });

  // Garante inclusão caso algum jogo-01..07 não existisse no array (mesmo por chave canônica)
  const existingCanonicalKeys = new Set(nextJogos.map((j) => chaveCanonicaJogo(j)));
  for (const [id, seedJogo] of seededJogoMap.entries()) {
    const canonical = chaveCanonicaJogo(seedJogo);
    if (!matchedSeedIds.has(id) && !nextJogos.some((j) => j.id === id) && !existingCanonicalKeys.has(canonical)) {
      nextJogos.push({ ...seedJogo });
      existingCanonicalKeys.add(canonical);
      jogosToBackfill.add(id);
    }
  }

  if (jogosToBackfill.size === 0) {
    return {
      ...state,
      rodada1SeedVersion: RODADA_1_SEED_VERSION,
    };
  }

  const existingSumulaIds = new Set(state.sumulas.map((s) => s.jogoId));
  const addedSumulas = INITIAL_SUMULAS_12_EDICAO.filter(
    (s) => jogosToBackfill.has(s.jogoId) && !existingSumulaIds.has(s.jogoId)
  );

  const existingEventIds = new Set(state.eventos.map((e) => e.id));
  const addedEventos = INITIAL_EVENTOS_12_EDICAO.filter(
    (e) => jogosToBackfill.has(e.jogoId) && !existingEventIds.has(e.id)
  );

  const hasOnlyEmptyClassImportada =
    Array.isArray(state.classificacaoImportada) &&
    state.classificacaoImportada.every((r) => r.jogos === 0 && r.pontos === 0 && r.golsPro === 0 && r.golsContra === 0);

  return {
    ...state,
    jogos: nextJogos,
    sumulas: [...state.sumulas, ...addedSumulas],
    eventos: [...state.eventos, ...addedEventos],
    classificacaoImportada: hasOnlyEmptyClassImportada ? null : state.classificacaoImportada,
    rodada1SeedVersion: RODADA_1_SEED_VERSION,
  };
}
