// Respostas às interações do Discord e leitura de quem clicou.
import { PERM } from './discord.js';
import { lerConfig } from './mensagens.js';

export const json = (d) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
export const responder = (data, efemera = true) => json({ type: 4, data: { allowed_mentions: { parse: [] }, ...data, flags: (data.flags || 0) | (efemera ? 64 : 0) } });
export const adiar = (efemera = true) => json({ type: 5, data: { flags: efemera ? 64 : 0 } });
export const atualizarMensagem = (data) => json({ type: 7, data: { allowed_mentions: { parse: [] }, ...data } });
export const adiarAtualizacao = () => json({ type: 6 });
export const abrirFormulario = (data) => json({ type: 9, data });

export const quem = (i) => i.member?.user || i.user;

export const apelidoDe = (i) => (i.member?.nick || quem(i).global_name || quem(i).username).slice(0, 60);

export const nomeMembro = (i, id) => {
  const m = i.data.resolved?.members?.[id];
  const u = i.data.resolved?.users?.[id];
  return (m?.nick || u?.global_name || u?.username || 'Piloto').slice(0, 60);
};

export async function ehAdm(env, i) {
  const perms = BigInt(i.member?.permissions || '0');
  if (perms & (PERM.ADMINISTRADOR | PERM.GERENCIAR_SERVIDOR)) return true;
  const cfg = await lerConfig(env.DB);
  return !!cfg.cargo_adm && (i.member?.roles || []).includes(cfg.cargo_adm);
}
