-- ============================================================================
-- BABA DA CHÁCARA — ESQUEMA RELACIONAL COMPLETO (PostgreSQL / Supabase)
-- ============================================================================
-- Presidente da Associação: Yuri Nogueira
-- Localização Padrão: Chácara Alegria / Chácara de Baia
-- Base Oficial: 28 Associados Oficiais + Convidados de Campeonato
-- Campeonato Atual: 12º Campeonato (Libertadores da América 2026)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION fn_atualizar_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. CONFIGURACOES_ASSOCIACAO
-- ----------------------------------------------------------------------------
CREATE TABLE configuracoes_associacao (
  id                     INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nome_associacao        VARCHAR(150) NOT NULL DEFAULT 'Baba da Chácara',
  presidente             VARCHAR(120) NOT NULL DEFAULT 'Yuri Nogueira',
  chave_pix              VARCHAR(150) NOT NULL DEFAULT 'A definir pela Presidência',
  tipo_chave_pix         VARCHAR(50)  NOT NULL DEFAULT 'Chave PIX da Associação',
  ano_criacao            INTEGER CHECK (ano_criacao IS NULL OR (ano_criacao >= 1950 AND ano_criacao <= 2100)),
  rotulo_criacao         VARCHAR(120) NOT NULL DEFAULT 'A definir / Preencher ano oficial',
  historia_resumo        TEXT         NOT NULL DEFAULT '',
  frequencia_campeonatos VARCHAR(150) NOT NULL DEFAULT '2 campeonatos por ano (1º e 2º semestre) + RECOPA anual',
  rede_social_nome       VARCHAR(80)  NOT NULL DEFAULT 'Instagram (@babadachacara)',
  rede_social_url        TEXT         NOT NULL DEFAULT '',
  whatsapp_grupo_link    TEXT         NOT NULL DEFAULT 'Link vazio',
  link_copafacil         TEXT         NOT NULL DEFAULT 'https://copafacil.com/12campeonatobabadachacara',
  aviso_direcao          TEXT         NOT NULL DEFAULT '',
  prazo_presenca_horas   SMALLINT     NOT NULL DEFAULT 2,
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. ASSOCIADOS (28 Associados Oficiais + Convidados de Campeonato)
-- ----------------------------------------------------------------------------
CREATE TABLE associados (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_externo       VARCHAR(40) UNIQUE,
  auth_user_id         UUID UNIQUE,
  nome                 VARCHAR(150) NOT NULL,
  apelido              VARCHAR(80),
  telefone             VARCHAR(30),
  email                VARCHAR(150),
  posicao              VARCHAR(40)  NOT NULL DEFAULT 'Linha',
  perfil               VARCHAR(20)  NOT NULL DEFAULT 'associado' CHECK (perfil IN ('associado', 'direcao')),
  eh_associado_oficial BOOLEAN      NOT NULL DEFAULT TRUE,
  cargo_direcao        VARCHAR(80),
  eh_goleiro           BOOLEAN      NOT NULL DEFAULT FALSE,
  eh_capitao           BOOLEAN      NOT NULL DEFAULT FALSE,
  foto_data_url        TEXT,
  status               VARCHAR(20)  NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pendente', 'inativo')),
  data_entrada         DATE         NOT NULL DEFAULT CURRENT_DATE,
  observacoes          TEXT,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. COMPETENCIAS_MENSAIS & PARTICIPACOES_MENSAIS (Valor variável + Desistência)
-- ----------------------------------------------------------------------------
CREATE TABLE competencias_mensais (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mes_ano      VARCHAR(40)    NOT NULL UNIQUE,
  qtd_sabados  SMALLINT       NOT NULL CHECK (qtd_sabados BETWEEN 1 AND 5),
  campo_local  VARCHAR(120)   NOT NULL DEFAULT 'Chácara Alegria',
  valor_mensal NUMERIC(10, 2) NOT NULL CHECK (valor_mensal >= 0),
  observacoes  TEXT,
  ativa        BOOLEAN        NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE TABLE participacoes_mensais (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id      UUID        NOT NULL REFERENCES competencias_mensais(id) ON DELETE CASCADE,
  associado_id        UUID        NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  status              VARCHAR(20) NOT NULL DEFAULT 'pendente'
                        CHECK (status IN ('participando', 'pago', 'pendente', 'desistiu_mes', 'cancelado')),
  motivo_desistencia  TEXT,
  data_aviso          TIMESTAMPTZ,
  data_pagamento      DATE,
  forma_pagamento     VARCHAR(40),
  UNIQUE (competencia_id, associado_id)
);

-- ----------------------------------------------------------------------------
-- 4. CALENDARIO, CAMPEONATOS, TIMES & ELENCOS
-- ----------------------------------------------------------------------------
CREATE TABLE calendario_eventos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_evento DATE         NOT NULL,
  horario     VARCHAR(40),
  titulo      VARCHAR(150) NOT NULL,
  tipo        VARCHAR(30)  NOT NULL DEFAULT 'rodada' CHECK (tipo IN ('rodada', 'baba_normal', 'final', 'evento')),
  campo_local VARCHAR(120) NOT NULL DEFAULT 'Chácara Alegria',
  descricao   TEXT
);

CREATE TABLE campeonatos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_edicao     INTEGER,
  rotulo_edicao     VARCHAR(120) NOT NULL,
  tema              VARCHAR(150) NOT NULL,
  local_padrao      VARCHAR(120) NOT NULL DEFAULT 'Chácara Alegria',
  link_copafacil    TEXT,
  semestre          SMALLINT     NOT NULL CHECK (semestre IN (1, 2)),
  ano               INTEGER      NOT NULL,
  data_inicio       DATE,
  regulamento       TEXT         NOT NULL,
  status            VARCHAR(20)  NOT NULL DEFAULT 'planejado' CHECK (status IN ('planejado', 'em_andamento', 'finalizado'))
);

CREATE TABLE times_campeonato (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campeonato_id UUID         NOT NULL REFERENCES campeonatos(id) ON DELETE CASCADE,
  slot_numero   SMALLINT     NOT NULL CHECK (slot_numero BETWEEN 1 AND 5),
  nome_time     VARCHAR(120) NOT NULL,
  sigla         VARCHAR(10),
  cor_primaria  VARCHAR(20)  DEFAULT '#15803D',
  UNIQUE (campeonato_id, slot_numero)
);

CREATE TABLE elencos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campeonato_id UUID     NOT NULL REFERENCES campeonatos(id) ON DELETE CASCADE,
  time_id       UUID     NOT NULL REFERENCES times_campeonato(id) ON DELETE CASCADE,
  associado_id  UUID     NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  numero_camisa SMALLINT NOT NULL,
  eh_goleiro    BOOLEAN  NOT NULL DEFAULT FALSE,
  eh_capitao    BOOLEAN  NOT NULL DEFAULT FALSE,
  UNIQUE (campeonato_id, associado_id),
  UNIQUE (time_id, numero_camisa)
);

-- ----------------------------------------------------------------------------
-- 5. JOGOS, SUMULAS, EVENTOS (TEMPO REAL) & DISCIPLINA
-- ----------------------------------------------------------------------------
CREATE TABLE jogos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campeonato_id     UUID        NOT NULL REFERENCES campeonatos(id) ON DELETE CASCADE,
  numero_jogo       SMALLINT,
  fase              VARCHAR(20) NOT NULL CHECK (fase IN ('turno', 'returno', 'final')),
  rodada            SMALLINT    NOT NULL,
  time_mandante_id  UUID        NOT NULL REFERENCES times_campeonato(id) ON DELETE CASCADE,
  time_visitante_id UUID        NOT NULL REFERENCES times_campeonato(id) ON DELETE CASCADE,
  placar_mandante   INTEGER     CHECK (placar_mandante IS NULL OR placar_mandante >= 0),
  placar_visitante  INTEGER     CHECK (placar_visitante IS NULL OR placar_visitante >= 0),
  horario           VARCHAR(20),
  data_jogo         DATE,
  local_jogo        VARCHAR(120) DEFAULT 'Chácara Alegria',
  status            VARCHAR(20) NOT NULL DEFAULT 'agendado'
                      CHECK (status IN ('agendado', 'em_andamento', 'finalizado', 'adiado')),
  observacoes       TEXT,
  CHECK (time_mandante_id <> time_visitante_id)
);

CREATE TABLE sumulas_jogo (
  jogo_id                  UUID PRIMARY KEY REFERENCES jogos(id) ON DELETE CASCADE,
  arbitro                  VARCHAR(120),
  local_jogo               VARCHAR(120),
  data_hora                VARCHAR(60),
  duracao_tempo_min        SMALLINT NOT NULL DEFAULT 20,
  periodo_atual            VARCHAR(20) NOT NULL DEFAULT 'nao_iniciado'
                             CHECK (periodo_atual IN ('nao_iniciado', '1T', 'intervalo', '2T', 'encerrado')),
  cronometro_iniciado_em   BIGINT,
  segundos_acumulados      INTEGER NOT NULL DEFAULT 0,
  escalacao_mandante_ids   UUID[]  NOT NULL DEFAULT '{}',
  escalacao_visitante_ids  UUID[]  NOT NULL DEFAULT '{}',
  observacoes_arbitro      TEXT,
  encerrada                BOOLEAN NOT NULL DEFAULT FALSE,
  votacao_craque_encerrada BOOLEAN NOT NULL DEFAULT FALSE,
  craque_vencedor_id       UUID REFERENCES associados(id) ON DELETE SET NULL,
  penaltis_json            JSONB
);

CREATE TABLE jogo_eventos (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jogo_id         UUID        NOT NULL REFERENCES jogos(id) ON DELETE CASCADE,
  minuto          SMALLINT    NOT NULL CHECK (minuto >= 0),
  periodo         VARCHAR(20) NOT NULL CHECK (periodo IN ('1T', '2T', 'prorrogacao', 'penaltis')),
  tipo            VARCHAR(30) NOT NULL CHECK (tipo IN ('gol', 'gol_contra', 'penalti_marcado', 'penalti_perdido', 'amarelo', 'vermelho', 'substituicao')),
  time_id         UUID        NOT NULL REFERENCES times_campeonato(id) ON DELETE CASCADE,
  associado_id    UUID        NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  assistencia_id  UUID        REFERENCES associados(id) ON DELETE SET NULL,
  jogador_sai_id  UUID        REFERENCES associados(id) ON DELETE SET NULL,
  observacao      TEXT,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE disciplina_config (
  campeonato_id            UUID PRIMARY KEY REFERENCES campeonatos(id) ON DELETE CASCADE,
  amarelos_para_suspensao  SMALLINT NOT NULL DEFAULT 3,
  jogos_suspensao_vermelho SMALLINT NOT NULL DEFAULT 1,
  zerado_para_mata_mata    BOOLEAN  NOT NULL DEFAULT FALSE,
  zerado_em                TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 6. PRESENCA PRE-RODADA & VOTACAO CRAQUE DO JOGO
-- ----------------------------------------------------------------------------
CREATE TABLE presencas_rodada (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rodada       SMALLINT    NOT NULL,
  time_id      UUID        NOT NULL REFERENCES times_campeonato(id) ON DELETE CASCADE,
  associado_id UUID        NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  resposta     VARCHAR(20) NOT NULL CHECK (resposta IN ('vou', 'talvez', 'nao_vou')),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (rodada, associado_id)
);

CREATE TABLE votos_craque (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jogo_id                UUID NOT NULL REFERENCES jogos(id) ON DELETE CASCADE,
  eleitor_associado_id   UUID NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  candidato_associado_id UUID NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  criado_em              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (jogo_id, eleitor_associado_id)
);

-- ----------------------------------------------------------------------------
-- 7. PAGAMENTOS, CAMPEOES HISTORICOS & RECOPA ANUAL
-- ----------------------------------------------------------------------------
CREATE TABLE pagamentos (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  associado_id    UUID           NOT NULL REFERENCES associados(id) ON DELETE CASCADE,
  campeonato_id   UUID           REFERENCES campeonatos(id) ON DELETE SET NULL,
  competencia_id  UUID           REFERENCES competencias_mensais(id) ON DELETE SET NULL,
  tipo            VARCHAR(30)    NOT NULL DEFAULT 'mensalidade',
  referencia      VARCHAR(100)   NOT NULL,
  valor           NUMERIC(10, 2) NOT NULL CHECK (valor >= 0),
  status          VARCHAR(20)    NOT NULL DEFAULT 'pendente',
  data_vencimento DATE,
  data_pagamento  DATE,
  forma_pagamento VARCHAR(40)
);

CREATE TABLE campeoes_historicos (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_edicao       INTEGER,
  rotulo_edicao       VARCHAR(100) NOT NULL,
  semestre            SMALLINT     CHECK (semestre IS NULL OR semestre IN (1, 2)),
  ano                 INTEGER,
  tema_campeonato     VARCHAR(150),
  nome_time_campeao   VARCHAR(120) NOT NULL,
  nome_vice           VARCHAR(120),
  artilheiro          VARCHAR(120),
  times_participantes TEXT[],
  jogadores_campeoes  TEXT[],
  placar_final        VARCHAR(60),
  observacoes         TEXT
);

CREATE TABLE recopas (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ano                INTEGER      NOT NULL UNIQUE,
  titulo             VARCHAR(150) NOT NULL,
  campeao_1_semestre VARCHAR(150) NOT NULL,
  tema_1_semestre    VARCHAR(150),
  campeao_2_semestre VARCHAR(150) NOT NULL,
  tema_2_semestre    VARCHAR(150),
  placar_1_semestre  SMALLINT,
  placar_2_semestre  SMALLINT,
  penaltis_info      VARCHAR(100),
  vencedor_recopa    VARCHAR(150),
  data_jogo          VARCHAR(40),
  local_jogo         VARCHAR(120) DEFAULT 'Chácara Alegria',
  observacoes        TEXT
);

-- ============================================================================
-- SEED OFICIAL: 28 ASSOCIADOS OFICIAIS + 22 CONVIDADOS + 11ª/12ª EDICOES + RECOPA
-- ============================================================================
INSERT INTO configuracoes_associacao (id, nome_associacao, presidente)
VALUES (1, 'Baba da Chácara', 'Yuri Nogueira');

INSERT INTO competencias_mensais (mes_ano, qtd_sabados, campo_local, valor_mensal, observacoes, ativa)
VALUES ('Dezembro/2026', 4, 'Chácara Alegria', 80.00, '4 sábados previstos na Chácara Alegria.', TRUE);

INSERT INTO campeoes_historicos (numero_edicao, rotulo_edicao, semestre, ano, tema_campeonato, nome_time_campeao, nome_vice, artilheiro, observacoes)
VALUES
  (11, '11ª Edição', 1, 2026, 'Copa do Mundo da FIFA 2026', '[Preencher Seleção Campeã]', '[Preencher Vice]', '[Preencher Artilheiro]', '1º Semestre 2026'),
  (12, '12ª Edição', 2, 2026, 'Libertadores da América 2026', 'Em disputa', 'A definir', 'Em disputa', '5 equipes · 21 jogos na Chácara Alegria');

INSERT INTO recopas (ano, titulo, campeao_1_semestre, tema_1_semestre, campeao_2_semestre, tema_2_semestre, vencedor_recopa, data_jogo, local_jogo)
VALUES (
  2026,
  'RECOPA Baba da Chácara 2026',
  'Campeão Copa do Mundo FIFA 2026 (11ª Ed.)',
  'Copa do Mundo da FIFA 2026',
  'Campeão Libertadores 2026 (12ª Ed.)',
  'Libertadores da América 2026',
  'A definir após a 12ª Edição',
  '26/12/2026',
  'Chácara Alegria'
);
