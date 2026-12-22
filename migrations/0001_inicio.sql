-- Banco da liga (Cloudflare D1 / SQLite)

CREATE TABLE pilotos (
  id          INTEGER PRIMARY KEY,
  nome        TEXT NOT NULL,
  steam_id    TEXT UNIQUE,
  discord_id  TEXT UNIQUE,
  numero      INTEGER,
  criado      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE temporadas (
  id           INTEGER PRIMARY KEY,
  nome         TEXT NOT NULL,
  pontos       TEXT NOT NULL DEFAULT '25,18,15,12,10,8,6,4,2,1',
  ponto_pole   INTEGER NOT NULL DEFAULT 1,
  ponto_volta  INTEGER NOT NULL DEFAULT 1,
  regras       TEXT,
  ativa        INTEGER NOT NULL DEFAULT 0,
  criado       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE etapas (
  id            INTEGER PRIMARY KEY,
  temporada_id  INTEGER NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
  numero        INTEGER NOT NULL,
  data          TEXT NOT NULL,          -- 'AAAA-MM-DDTHH:MM', horário de Brasília
  pista         TEXT NOT NULL,
  carro         TEXT,
  observacao    TEXT,
  UNIQUE (temporada_id, numero)
);

CREATE TABLE corridas (
  id         INTEGER PRIMARY KEY,
  etapa_id   INTEGER NOT NULL REFERENCES etapas(id) ON DELETE CASCADE,
  numero     INTEGER NOT NULL,          -- 1 ou 2 na noite
  pista      TEXT,
  inicio     INTEGER,                   -- unix, vindo do servidor
  sessao_ts  INTEGER,                   -- start_time da sessão no sms_stats
  UNIQUE (etapa_id, numero)
);

CREATE TABLE resultados (
  corrida_id     INTEGER NOT NULL REFERENCES corridas(id) ON DELETE CASCADE,
  piloto_id      INTEGER NOT NULL REFERENCES pilotos(id),
  posicao        INTEGER,               -- null = não largou
  estado         TEXT NOT NULL,         -- Finished, Retired, DNS...
  voltas         INTEGER,
  tempo_total    INTEGER,               -- ms
  melhor_volta   INTEGER,               -- ms, 0 = sem volta
  posicao_qualy  INTEGER,
  volta_qualy    INTEGER,               -- ms
  PRIMARY KEY (corrida_id, piloto_id)
);

CREATE TABLE punicoes (
  id          INTEGER PRIMARY KEY,
  corrida_id  INTEGER NOT NULL REFERENCES corridas(id) ON DELETE CASCADE,
  piloto_id   INTEGER NOT NULL REFERENCES pilotos(id),
  pontos      INTEGER NOT NULL,         -- pontos descontados
  motivo      TEXT NOT NULL,
  criado      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inscricoes (
  piloto_id  INTEGER NOT NULL REFERENCES pilotos(id) ON DELETE CASCADE,
  mes        TEXT NOT NULL,             -- 'AAAA-MM'
  pago_em    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (piloto_id, mes)
);

CREATE INDEX idx_etapas_temporada ON etapas(temporada_id);
CREATE INDEX idx_corridas_etapa ON corridas(etapa_id);
CREATE INDEX idx_resultados_piloto ON resultados(piloto_id);
