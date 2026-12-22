// Dados de pagamento da inscrição (chave Pix e QR code), configurados pelos ADMs no painel ou com /adm pix.
import { lerConfig, gravarConfig } from './mensagens.js';
import { bloco, emReais, mesPorExtenso } from './formato.js';
import { montar, texto, linha, md } from './pecas.js';
import { ErroDeEntrada } from './corridas.js';

const TIPOS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export const TAMANHO_MAXIMO = 1_000_000;

function paraBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const deBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Baixa a imagem enviada no comando e guarda no banco (o link do Discord expira).
export async function guardarQrCode(db, anexo) {
  const tipo = String(anexo.content_type || '').split(';')[0];
  if (!TIPOS[tipo]) throw new ErroDeEntrada('O QR code precisa ser uma imagem PNG, JPG, WEBP ou GIF.');
  if (anexo.size > TAMANHO_MAXIMO) throw new ErroDeEntrada('A imagem do QR code passa de 1 MB. Mande um print menor.');
  const resp = await fetch(anexo.url);
  if (!resp.ok) throw new ErroDeEntrada('Não consegui baixar a imagem do QR code. Mande de novo.');
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length > TAMANHO_MAXIMO) throw new ErroDeEntrada('A imagem do QR code passa de 1 MB. Mande um print menor.');
  await db.prepare('INSERT OR REPLACE INTO arquivos (nome, tipo, dados, atualizado) VALUES (?, ?, ?, CURRENT_TIMESTAMP)')
    .bind('qrcode_pix', tipo, paraBase64(bytes)).run();
}

export async function apagarQrCode(db) {
  await db.prepare("DELETE FROM arquivos WHERE nome = 'qrcode_pix'").run();
}

export async function salvarPix(db, { chave, valor, titular }) {
  const valores = { pix_chave: chave };
  if (valor !== undefined) valores.pix_valor = valor;
  if (titular !== undefined) valores.pix_titular = titular;
  await gravarConfig(db, valores);
}

async function qrCodePix(db) {
  const linha = await db.prepare("SELECT tipo, dados FROM arquivos WHERE nome = 'qrcode_pix'").first();
  return linha ? { nome: `qrcode-pix.${TIPOS[linha.tipo] || 'png'}`, tipo: linha.tipo, bytes: deBase64(linha.dados) } : null;
}

// Tela de pagamento. Devolve também a imagem do QR code, que vai junto como arquivo.
export async function telaDoPix(db, mes, ...botoes) {
  const cfg = await lerConfig(db);
  if (!cfg.pix_chave) return { payload: montar(null, texto('## Pagar inscrição\nO Pix da liga ainda não foi cadastrado. Fale com um ADM.'), linha(...botoes.slice(-1))), arquivo: null };
  const arquivo = await qrCodePix(db);
  return {
    payload: montar(
      null,
      texto(`## Pagar ${mesPorExtenso(mes)}${cfg.pix_valor ? `: ${md(emReais(cfg.pix_valor))}` : ''}\n${arquivo ? 'Copie a chave Pix ou leia o QR code.' : 'Copie a chave Pix.'} Depois de pagar, envie o comprovante.${cfg.pix_titular ? `\nRecebedor: ${md(cfg.pix_titular)}` : ''}`),
      texto(bloco([cfg.pix_chave.replace(/`/g, "'")])),
      arquivo && { type: 12, items: [{ media: { url: `attachment://${arquivo.nome}` }, description: 'QR code do Pix da liga' }] },
      linha(...botoes),
    ),
    arquivo,
  };
}

// ---------- Comprovante ----------
const TIPOS_COMPROVANTE = { ...TIPOS, 'application/pdf': 'pdf' };
const MAXIMO_COMPROVANTE = 8_000_000;

export async function baixarComprovante(anexo) {
  const tipo = String(anexo?.content_type || '').split(';')[0];
  if (!TIPOS_COMPROVANTE[tipo]) throw new ErroDeEntrada('O comprovante precisa ser uma imagem ou um PDF.');
  if (anexo.size > MAXIMO_COMPROVANTE) throw new ErroDeEntrada('O arquivo passa de 8 MB. Mande um print do comprovante.');
  const resp = await fetch(anexo.url);
  if (!resp.ok) throw new ErroDeEntrada('Não consegui baixar o arquivo. Mande de novo.');
  return { nome: `comprovante.${TIPOS_COMPROVANTE[tipo]}`, tipo, bytes: new Uint8Array(await resp.arrayBuffer()) };
}

export const estadoDoComprovante = async (db, pilotoId, mes) => (await db.prepare('SELECT estado FROM comprovantes WHERE piloto_id = ? AND mes = ?').bind(pilotoId, mes).first())?.estado || null;
export const gravarComprovante = (db, pilotoId, mes, estado) => db.prepare('INSERT OR REPLACE INTO comprovantes (piloto_id, mes, estado, enviado) VALUES (?, ?, ?, CURRENT_TIMESTAMP)').bind(pilotoId, mes, estado).run();
