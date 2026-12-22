-- Comprovante do Pix enviado pelo piloto. A imagem vai para o #adm-liga; aqui fica só a situação.
CREATE TABLE comprovantes (
  piloto_id  INTEGER NOT NULL REFERENCES pilotos(id) ON DELETE CASCADE,
  mes        TEXT NOT NULL,                       -- 'AAAA-MM'
  estado     TEXT NOT NULL DEFAULT 'enviado',     -- enviado | recusado
  enviado    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (piloto_id, mes)
);

-- Evento do Discord de cada etapa. evento_dados é o que foi publicado, para só editar quando muda.
ALTER TABLE etapas ADD COLUMN evento_id TEXT;
ALTER TABLE etapas ADD COLUMN evento_dados TEXT;
