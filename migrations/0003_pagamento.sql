-- Arquivos guardados pelo bot (por enquanto, o QR code do Pix).
CREATE TABLE arquivos (
  nome        TEXT PRIMARY KEY,
  tipo        TEXT NOT NULL,
  dados       TEXT NOT NULL,           -- base64
  atualizado  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
