-- Liga no Discord: configuração do servidor e corridas recebidas do servidor de AMS2

CREATE TABLE config (
  chave  TEXT PRIMARY KEY,
  valor  TEXT
);

CREATE TABLE pendentes (
  id           INTEGER PRIMARY KEY,
  sessao_ts    INTEGER NOT NULL UNIQUE,  -- start_time da sessão no sms_stats
  inicio       INTEGER,
  pista        TEXT,
  dados        TEXT NOT NULL,            -- JSON com os resultados
  estado       TEXT NOT NULL DEFAULT 'pendente',  -- pendente | usada | descartada
  corrida_id   INTEGER,
  mensagem_id  TEXT,
  recebido     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
