import {
  Associado,
  ClubStoreState,
  ElencoJogador,
  Jogo,
  RecopaEdicao,
  TimeCampeonato,
} from '../types/club';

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
    placarMandante: null,
    placarVisitante: null,
    horario: '15:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 15:50',
    status: 'agendado',
  },
  {
    id: 'jogo-02',
    campeonatoId: CAMP_ID,
    numeroJogo: 2,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-boca',
    timeVisitanteId: 'time-del-valle',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:10',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:10',
    status: 'agendado',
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
    status: 'agendado',
  },
  {
    id: 'jogo-04',
    campeonatoId: CAMP_ID,
    numeroJogo: 4,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-river',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    horario: '16:50',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 16:50',
    status: 'agendado',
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
    status: 'agendado',
  },
  {
    id: 'jogo-06',
    campeonatoId: CAMP_ID,
    numeroJogo: 6,
    fase: 'turno',
    rodada: 1,
    timeMandanteId: 'time-penarol',
    timeVisitanteId: 'time-boca',
    placarMandante: null,
    placarVisitante: null,
    horario: '17:30',
    dataIso: '2026-12-05',
    local: 'Chácara Alegria',
    rotuloData: '05/12 (Sáb) · 17:30',
    status: 'agendado',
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
    status: 'agendado',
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
  return jogos;
}

const INITIAL_PARTICIPACOES = INITIAL_ASSOCIADOS.filter((a) => a.ehAssociadoOficial).map((a, idx) => ({
  id: `part-dez-${a.id}`,
  competenciaId: COMP_DEZ_2026_ID,
  associadoId: a.id,
  status: (idx < 14 ? 'pago' : idx === 16 || idx === 22 ? 'desistiu_mes' : 'pendente') as
    | 'pago'
    | 'pendente'
    | 'desistiu_mes',
  motivoDesistencia:
    idx === 16
      ? 'Viagem em família neste mês'
      : idx === 22
      ? 'Recuperação física'
      : undefined,
  dataAviso: idx === 16 || idx === 22 ? '2026-12-01' : null,
  dataPagamento: idx < 14 ? '2026-12-02' : null,
  formaPagamento: idx < 14 ? 'Pix' : undefined,
}));

const INITIAL_PAGAMENTOS = INITIAL_ASSOCIADOS.filter((a) => a.ehAssociadoOficial)
  .slice(0, 20)
  .map((a, idx) => ({
    id: `pag-${idx + 1}`,
    associadoId: a.id,
    campeonatoId: CAMP_ID,
    competenciaId: COMP_DEZ_2026_ID,
    tipo: (idx % 4 === 0 ? 'inscricao_campeonato' : 'mensalidade') as
      | 'inscricao_campeonato'
      | 'mensalidade',
    referencia:
      idx % 4 === 0 ? 'Inscrição · 12º Campeonato' : 'Mensalidade Dezembro/2026',
    valor: idx % 4 === 0 ? 120 : 80,
    status: (idx < 13 ? 'pago' : idx < 17 ? 'pendente' : 'atrasado') as
      | 'pago'
      | 'pendente'
      | 'atrasado',
    dataVencimento: '2026-12-05',
    dataPagamento: idx < 13 ? '2026-12-02' : null,
    formaPagamento: idx < 13 ? 'Pix' : undefined,
  }));

const INITIAL_CAMPEOES = [
  {
    id: 'hist-12',
    numeroEdicao: 12,
    rotuloEdicao: '12ª Edição',
    semestre: 2 as const,
    ano: 2026,
    temaCampeonato: 'Libertadores da América 2026',
    nomeTimeCampeao: 'Em disputa (Final dia 19/12)',
    nomeVice: 'A definir',
    artilheiro: 'Em disputa',
    observacoes: '5 equipes · 20 jogos em turno e returno + Grande Final na Chácara Alegria.',
    timesParticipantes: ['Boca Juniors', 'Cruzeiro', 'Independiente del Valle', 'Peñarol', 'River Plate'],
    jogadoresCampeoes: [],
    placarFinal: 'A disputar em 19/12',
  },
  {
    id: 'hist-11',
    numeroEdicao: 11,
    rotuloEdicao: '11ª Edição',
    semestre: 1 as const,
    ano: 2026,
    temaCampeonato: 'Copa do Mundo da FIFA 2026',
    nomeTimeCampeao: '[Preencher Seleção Campeã — 11ª Edição]',
    nomeVice: '[Preencher Vice-Campeão]',
    artilheiro: '[Preencher Artilheiro]',
    observacoes: '1º Semestre de 2026 · Tema Copa do Mundo da FIFA 2026. Preencha seleções participantes e elenco campeão.',
    timesParticipantes: ['[Seleção 1]', '[Seleção 2]', '[Seleção 3]', '[Seleção 4]', '[Seleção 5]'],
    jogadoresCampeoes: [],
    placarFinal: '[Placar da Final]',
  },
  ...Array.from({ length: 10 }, (_, i) => {
    const ed = 10 - i;
    const anoBase = 2025 - Math.floor(i / 2);
    const sem: 1 | 2 = ed % 2 === 1 ? 1 : 2;
    return {
      id: `hist-${ed}`,
      numeroEdicao: ed,
      rotuloEdicao: `${ed}ª Edição`,
      semestre: sem,
      ano: anoBase,
      temaCampeonato: ed === 1 ? 'Edição Inaugural Baba da Chácara' : 'Preencher tema oficial',
      nomeTimeCampeao: `[Preencher Campeão — ${ed}ª Edição]`,
      nomeVice: '[Preencher Vice]',
      artilheiro: '[Preencher Artilheiro]',
      observacoes: 'Espaço preparado para a Direção registrar os dados históricos.',
      timesParticipantes: [],
      jogadoresCampeoes: [],
      placarFinal: '',
    };
  }),
];

const INITIAL_RECOPAS: RecopaEdicao[] = [
  {
    id: 'recopa-2026',
    ano: 2026,
    titulo: 'RECOPA Baba da Chácara 2026',
    campeao1Semestre: 'Campeão Copa do Mundo FIFA 2026 (11ª Ed.)',
    tema1Semestre: 'Copa do Mundo da FIFA 2026 (1º Sem)',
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
    campeao1Semestre: '[Campeão 9ª Edição — 1º Sem 2025]',
    tema1Semestre: '9ª Edição (1º Sem 2025)',
    campeao2Semestre: '[Campeão 10ª Edição — 2º Sem 2025]',
    tema2Semestre: '10ª Edição (2º Sem 2025)',
    placar1Semestre: null,
    placar2Semestre: null,
    vencedorRecopa: '[Preencher Campeão da Recopa 2025]',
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
      'O Baba da Chácara reúne 28 associados oficiais e atletas convidados em torno do futebol amador organizado na Chácara Alegria. Sob a presidência de Yuri Nogueira, realiza dois campeonatos oficiais por ano (1º e 2º semestre) culminando na grande RECOPA anual, com mensalidade variável ajustada conforme a quantidade de sábados e o campo definido.',
    marcosHistoricos: [
      'Fundação da associação Baba da Chácara — ano oficial em preenchimento pela Direção.',
      'Consolidação do calendário semestral com 2 campeonatos oficiais por ano + RECOPA anual.',
      'Adoção do modelo de mensalidade variável por quantidade de sábados e local do campo (Chácara Alegria / Chácara de Baia).',
      'Realização da 11ª Edição (Copa do Mundo da FIFA 2026) e do 12º Campeonato (Libertadores da América 2026).',
    ],
    frequenciaCampeonatos: '2 campeonatos por ano (1º e 2º semestre) + RECOPA anual',
    redeSocialNome: 'Instagram (@babadachacara)',
    redeSocialUrl: '',
    whatsappGrupoLink: 'Link vazio',
    linkCopaFacil: 'https://copafacil.com/12campeonatobabadachacara',
    avisoDirecao:
      '12º Campeonato (Libertadores da América 2026) nos sábados 05/12, 12/12 e 19/12 na Chácara Alegria (início 15:50). Confira a agenda anual e presenças na aba Calendário.',
    prazoPresencaHoras: 2,
  },
  campeonatoAtual: {
    id: CAMP_ID,
    numeroEdicao: 12,
    rotuloEdicao: '12ª Edição',
    tema: 'Libertadores da América 2026',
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
      descricao: 'Finalíssima anual: Campeão Copa do Mundo FIFA 2026 vs Campeão Libertadores 2026.',
    },
  ],
  campeoesHistoricos: INITIAL_CAMPEOES,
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
};
