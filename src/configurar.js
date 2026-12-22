// Cria (ou repara) a categoria, os canais e os cargos da liga no servidor do Discord.
import { discord, PERM } from './discord.js';
import { lerConfig, gravarConfig, atualizarFixas } from './mensagens.js';
import { sincronizarEventos, SEM_PERMISSAO_DE_EVENTO } from './eventos.js';

const CANAIS = [
  { chave: 'canal_liga', nome: 'liga', topico: 'Próxima corrida, classificação, inscrição e o seu perfil. Tudo pelos botões.', tipo: 'leitura' },
  { chave: 'canal_avisos', nome: 'avisos', topico: 'Etapas marcadas, resultados e avisos da liga.', tipo: 'leitura' },
  { chave: 'canal_adm', nome: 'adm-liga', topico: 'Só ADM. Painel da liga, corridas recebidas, inscrições e comprovantes.', tipo: 'adm' },
];
// Canais de antes do #liga. O bot esconde uma vez, sem apagar, e depois não mexe mais neles.
const ANTIGOS = [
  { chave: 'canal_calendario', msg: 'msg_calendario' }, { chave: 'canal_classificacao', msg: 'msg_classificacao' },
  { chave: 'canal_resultados' }, { chave: 'canal_inscricoes', msg: 'msg_inscricoes' },
];

const s = (n) => n.toString();

export async function configurar(env, guildId) {
  const cfg = await lerConfig(env.DB);
  const bot = env.DISCORD_APP_ID;
  const feito = [];

  // Cargos
  const cargos = await discord(env, 'GET', `/guilds/${guildId}/roles`);
  const cargo = async (chave, nome, cor) => {
    const achado = cargos.find((r) => r.id === cfg[chave]) || cargos.find((r) => r.name === nome);
    if (achado) return achado.id;
    const novo = await discord(env, 'POST', `/guilds/${guildId}/roles`, { name: nome, color: cor, mentionable: false, hoist: false });
    feito.push(`cargo ${nome} criado`);
    return novo.id;
  };
  const cargoAdm = await cargo('cargo_adm', 'ADM Liga', 0x22d3ee);
  const cargoPiloto = await cargo('cargo_piloto', 'Piloto da liga', 0x5ee08f);

  // Categoria
  const canais = await discord(env, 'GET', `/guilds/${guildId}/channels`);
  let categoria = canais.find((c) => c.id === cfg.categoria) || canais.find((c) => c.type === 4 && c.name.toLowerCase() === 'liga');
  if (!categoria) {
    categoria = await discord(env, 'POST', `/guilds/${guildId}/channels`, { name: 'Liga', type: 4 });
    feito.push('categoria Liga criada');
  }

  // O bot só pode dar a si mesmo, num canal, permissão que ele já tem no servidor.
  const minhas = cargos.filter((r) => r.id === guildId || r.tags?.bot_id === bot).reduce((soma, r) => soma | BigInt(r.permissions), 0n);
  const podeAnexar = minhas & (PERM.ANEXAR | PERM.ADMINISTRADOR) ? PERM.ANEXAR : 0n;
  const botPode = PERM.VER_CANAL | PERM.ENVIAR | PERM.LINKS | PERM.HISTORICO | PERM.GERENCIAR_MENSAGENS | podeAnexar;
  const doBot = { id: bot, type: 1, allow: s(botPode), deny: '0' };
  const novos = { guild_id: guildId, categoria: categoria.id, cargo_adm: cargoAdm, cargo_piloto: cargoPiloto };
  for (const def of CANAIS) {
    const permissoes = [doBot];
    if (def.tipo === 'leitura') {
      permissoes.push({ id: guildId, type: 0, allow: '0', deny: s(PERM.ENVIAR) });
    } else {
      permissoes.push({ id: guildId, type: 0, allow: '0', deny: s(PERM.VER_CANAL) });
      permissoes.push({ id: cargoAdm, type: 0, allow: s(PERM.VER_CANAL | PERM.ENVIAR | PERM.HISTORICO), deny: '0' });
    }
    const atual = canais.find((c) => c.id === cfg[def.chave]) || canais.find((c) => c.type === 0 && c.name === def.nome && c.parent_id === categoria.id);
    const dados = { name: def.nome, type: 0, parent_id: categoria.id, topic: def.topico, permission_overwrites: permissoes };
    if (atual) {
      await discord(env, 'PATCH', `/channels/${atual.id}`, dados);
      novos[def.chave] = atual.id;
    } else {
      const criado = await discord(env, 'POST', `/guilds/${guildId}/channels`, dados);
      novos[def.chave] = criado.id;
      feito.push(`#${def.nome} criado`);
    }
  }

  // #liga entra no topo da categoria só quando é criado; depois vale a ordem que o servidor escolher.
  if (novos.canal_liga !== cfg.canal_liga) {
    const irmaos = canais.filter((c) => c.parent_id === categoria.id && c.type === 0).sort((a, b) => a.position - b.position);
    const topo = Math.min(...irmaos.map((c) => c.position), 0);
    const ordem = [novos.canal_liga, ...irmaos.map((c) => c.id).filter((id) => id !== novos.canal_liga)];
    await discord(env, 'PATCH', `/guilds/${guildId}/channels`, ordem.map((id, k) => ({ id, position: topo + k }))).catch((e) => console.warn('Ordem dos canais:', e.message));
    novos.msg_liga = null;
  }
  if (novos.canal_adm !== cfg.canal_adm) novos.msg_painel_adm = null;
  await gravarConfig(env.DB, novos);
  await atualizarFixas(env);

  // Só esconde os canais antigos depois que o #liga já está no ar.
  for (const { chave, msg } of ANTIGOS) {
    const canal = canais.find((c) => c.id === cfg[chave]);
    if (canal) {
      await discord(env, 'PATCH', `/channels/${canal.id}`, { permission_overwrites: [doBot, { id: guildId, type: 0, allow: '0', deny: s(PERM.VER_CANAL) }] });
      feito.push(`#${canal.name} escondido`);
    }
    if (cfg[chave]) await gravarConfig(env.DB, { [chave]: null, ...(msg ? { [msg]: null } : {}) });
  }

  await sincronizarEventos(env);
  return { feito, falta: (await lerConfig(env.DB)).evento_falta ? SEM_PERMISSAO_DE_EVENTO : '' };
}
