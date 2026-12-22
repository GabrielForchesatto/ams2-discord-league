// Evento do Discord para cada etapa pela frente. Quem marca interesse é avisado pelo próprio Discord quando ele começa.
// O evento começa 15 minutos antes da qualy, para dar tempo de entrar no servidor.
import { discord } from './discord.js';
import { carregarLiga, hojeBrasilia } from './calculo.js';
import { lerConfig, gravarConfig } from './mensagens.js';
import { unixDaEtapa, formatoDaEtapa } from './formato.js';
import { regraDoCarro } from './carros.js';

const ANTES = 15 * 60;
const iso = (unix) => new Date(unix * 1000).toISOString();

export const linkDoEvento = (cfg, etapa) => (etapa?.evento_id && cfg.guild_id ? `https://discord.com/events/${cfg.guild_id}/${etapa.evento_id}` : null);

function eventoDaEtapa(t, e) {
  const inicio = unixDaEtapa(e.data);
  const minutos = Math.max(60, 2 * ((e.qualy || 0) + (e.prova || 0)) + 30);
  return {
    name: `Etapa ${e.numero}, ${e.pista}`.slice(0, 100),
    description: [
      `${t.nome}. ${e.qualy ? 'A qualy' : 'A prova'} começa às ${e.data.slice(11, 16)}, horário de Brasília, 15 minutos depois do início deste evento.`,
      regraDoCarro(t).texto && `${regraDoCarro(t).texto}.`, formatoDaEtapa(e), e.observacao,
    ].filter(Boolean).join('\n').slice(0, 1000),
    scheduled_start_time: iso(inicio - ANTES),
    scheduled_end_time: iso(inicio + minutos * 60),
    entity_type: 3, privacy_level: 2, channel_id: null, entity_metadata: { location: 'Automobilista 2, servidor da liga' },
  };
}

// Cria os eventos que faltam e altera os que mudaram. Pode rodar quantas vezes for preciso.
export async function sincronizarEventos(env) {
  const cfg = await lerConfig(env.DB);
  const t = (await carregarLiga(env.DB)).temporadas.find((x) => x.ativa);
  if (!cfg.guild_id || !t) return;
  // Etapa de temporada que não é a atual não tem lembrete.
  const { results: sobras } = await env.DB.prepare('SELECT id, evento_id FROM etapas WHERE evento_id IS NOT NULL AND temporada_id != ? AND data > ? LIMIT 15').bind(t.id, hojeBrasilia()).all();
  for (const e of sobras) {
    try {
      await discord(env, 'DELETE', `/guilds/${cfg.guild_id}/scheduled-events/${e.evento_id}`);
    } catch (erro) {
      if (!erro.message.startsWith('Discord 404')) { console.error(erro); continue; }
    }
    await env.DB.prepare('UPDATE etapas SET evento_id = NULL, evento_dados = NULL WHERE id = ?').bind(e.id).run();
  }
  let falta = null;
  for (const e of t.etapas) {
    if (e.corridas.length || (unixDaEtapa(e.data) - ANTES) * 1000 < Date.now() + 60_000) continue;
    const dados = eventoDaEtapa(t, e);
    const publicado = JSON.stringify(dados);
    if (e.evento_id && e.evento_dados === publicado) continue;
    const rota = `/guilds/${cfg.guild_id}/scheduled-events`;
    try {
      let ev = null;
      if (e.evento_id) {
        ev = await discord(env, 'PATCH', `${rota}/${e.evento_id}`, dados).catch((erro) => {
          // Apagado ou já encerrado: cria outro.
          if (/^Discord 40[04]/.test(erro.message)) return null;
          throw erro;
        });
      }
      ev = ev || await discord(env, 'POST', rota, dados);
      await env.DB.prepare('UPDATE etapas SET evento_id = ?, evento_dados = ? WHERE id = ?').bind(ev.id, publicado, e.id).run();
    } catch (erro) {
      if (erro.message.startsWith('Discord 403')) { falta = 'permissao'; break; }
      console.error(erro);
    }
  }
  if ((cfg.evento_falta || null) !== falta) await gravarConfig(env.DB, { evento_falta: falta });
}

export const SEM_PERMISSAO_DE_EVENTO = 'O aviso da corrida está desligado: o bot não tem a permissão Criar eventos. Ligue em Configurações do servidor, Cargos, no cargo do bot, e mande /adm configurar.';
