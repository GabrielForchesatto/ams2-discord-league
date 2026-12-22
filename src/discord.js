// Conversa com a API do Discord e confere a assinatura das interações.

const API = 'https://discord.com/api/v10';

function hexParaBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

// O Discord assina cada interação com Ed25519; quem não confere é recusado.
export async function assinaturaValida(request, corpo, chavePublica) {
  const assinatura = request.headers.get('X-Signature-Ed25519');
  const momento = request.headers.get('X-Signature-Timestamp');
  if (!assinatura || !momento || !chavePublica) return false;
  try {
    const chave = await crypto.subtle.importKey('raw', hexParaBytes(chavePublica), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', chave, hexParaBytes(assinatura), new TextEncoder().encode(momento + corpo));
  } catch {
    return false;
  }
}

// Chamada à API com o token do bot. Sem token (teste local), só registra no log.
export async function discord(env, metodo, rota, corpo, tentativa = 0) {
  if (!env.DISCORD_BOT_TOKEN) {
    console.log(`[discord sem token] ${metodo} ${rota}${corpo ? ` ${JSON.stringify(corpo).slice(0, 400)}` : ''}`);
    return metodo === 'GET' ? [] : { id: `teste-${Date.now()}` };
  }
  const resp = await fetch(API + rota, {
    method: metodo,
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN.trim()}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (resp.status === 429 && tentativa < 2) {
    const espera = Number((await resp.json().catch(() => ({}))).retry_after || 1);
    await new Promise((r) => setTimeout(r, Math.min(espera, 5) * 1000));
    return discord(env, metodo, rota, corpo, tentativa + 1);
  }
  if (resp.status === 204) return null;
  const dados = await resp.json().catch(() => null);
  if (!resp.ok) throw new Error(`Discord ${resp.status} em ${rota}: ${dados?.message || 'sem detalhe'}`);
  return dados;
}

// Edita a resposta de uma interação adiada (não precisa do token do bot).
export async function editarResposta(env, token, mensagem) {
  const rota = `/webhooks/${env.DISCORD_APP_ID}/${token}/messages/@original`;
  if (!env.DISCORD_BOT_TOKEN) {
    console.log(`[resposta] ${JSON.stringify(mensagem).slice(0, 300)}`);
    return;
  }
  const resp = await fetch(API + rota, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mensagem) });
  if (!resp.ok) console.error('Falha ao editar resposta', resp.status, await resp.text());
}

// Envia uma mensagem com arquivo (multipart). Com token = API do bot; sem token = webhook da interação.
export async function enviarComArquivo(env, metodo, rota, payload, arquivo, comToken = true) {
  if (comToken && !env.DISCORD_BOT_TOKEN) {
    console.log(`[discord sem token] ${metodo} ${rota} ${JSON.stringify(payload).slice(0, 300)}${arquivo ? ` + ${arquivo.nome}` : ''}`);
    return { id: `teste-${Date.now()}` };
  }
  if (!comToken && !env.DISCORD_BOT_TOKEN) {
    console.log(`[resposta] ${JSON.stringify(payload).slice(0, 400)}${arquivo ? ` + ${arquivo.nome} (${arquivo.bytes.length} bytes)` : ''}`);
    return null;
  }
  const form = new FormData();
  form.append('payload_json', JSON.stringify(arquivo ? { ...payload, attachments: [{ id: 0, filename: arquivo.nome }] } : payload));
  if (arquivo) form.append('files[0]', new Blob([arquivo.bytes], { type: arquivo.tipo }), arquivo.nome);
  const resp = await fetch(API + rota, { method: metodo, headers: comToken ? { Authorization: `Bot ${env.DISCORD_BOT_TOKEN.trim()}` } : {}, body: form });
  const dados = await resp.json().catch(() => null);
  if (!resp.ok) throw new Error(`Discord ${resp.status} em ${rota}: ${dados?.message || 'sem detalhe'}`);
  return dados;
}

export const rotaResposta = (env, token) => `/webhooks/${env.DISCORD_APP_ID}/${token}/messages/@original`;

export const PERM = {
  ADMINISTRADOR: 1n << 3n,
  GERENCIAR_CANAIS: 1n << 4n,
  GERENCIAR_SERVIDOR: 1n << 5n,
  VER_CANAL: 1n << 10n,
  ENVIAR: 1n << 11n,
  GERENCIAR_MENSAGENS: 1n << 13n,
  LINKS: 1n << 14n,
  ANEXAR: 1n << 15n,
  HISTORICO: 1n << 16n,
  GERENCIAR_CARGOS: 1n << 28n,
  USAR_COMANDOS: 1n << 31n,
  CRIAR_EVENTOS: 1n << 44n,
  FIXAR: 1n << 51n,
};

export const PERMISSOES_DO_BOT = PERM.GERENCIAR_CANAIS | PERM.VER_CANAL | PERM.ENVIAR | PERM.GERENCIAR_MENSAGENS
  | PERM.LINKS | PERM.HISTORICO | PERM.ANEXAR | PERM.GERENCIAR_CARGOS | PERM.CRIAR_EVENTOS | PERM.FIXAR;
