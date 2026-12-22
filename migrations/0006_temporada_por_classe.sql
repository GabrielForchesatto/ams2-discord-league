-- Temporada de um mês, por classe. Carro vazio = livre: cada inscrito escolhe o seu.
ALTER TABLE temporadas ADD COLUMN mes TEXT;       -- 'AAAA-MM'
ALTER TABLE temporadas ADD COLUMN classe TEXT;    -- chave da classe no jogo, como CopaClassicB
ALTER TABLE temporadas ADD COLUMN carro TEXT;     -- VehicleId quando todos correm com o mesmo

-- Formato da noite
ALTER TABLE etapas ADD COLUMN qualy INTEGER;      -- minutos
ALTER TABLE etapas ADD COLUMN prova INTEGER;      -- minutos
ALTER TABLE etapas ADD COLUMN combustivel TEXT;
ALTER TABLE etapas ADD COLUMN pneu TEXT;

-- Carro com que cada um correu, para conferir com o escolhido
ALTER TABLE resultados ADD COLUMN veiculo TEXT;

-- Um carro por inscrito em cada temporada
CREATE TABLE escolhas (
  temporada_id  INTEGER NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
  piloto_id     INTEGER NOT NULL REFERENCES pilotos(id) ON DELETE CASCADE,
  carro         TEXT NOT NULL,                    -- VehicleId
  PRIMARY KEY (temporada_id, piloto_id)
);

-- Links das páginas de etapa e temporada. O token da interação serve para atualizar o painel ao salvar.
CREATE TABLE links (
  id          TEXT PRIMARY KEY,
  discord_id  TEXT NOT NULL,
  formulario  TEXT NOT NULL,                      -- etapa | temp
  alvo        TEXT NOT NULL,                      -- nova | id
  interacao   TEXT NOT NULL,
  criado      INTEGER NOT NULL,                   -- unix
  usado       INTEGER NOT NULL DEFAULT 0
);
