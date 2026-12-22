-- Guarda o que a pessoa digitou num formulário recusado, para o botão Corrigir abrir já preenchido.
CREATE TABLE rascunhos (
  discord_id  TEXT PRIMARY KEY,
  formulario  TEXT NOT NULL,           -- ex.: etapa:nova
  valores     TEXT NOT NULL,           -- JSON
  criado      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
