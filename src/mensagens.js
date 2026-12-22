// Mensagens que ficam nos canais: a do #liga, a do painel do ADM e o resultado de cada corrida.
import { carregarLiga, hojeBrasilia } from './calculo.js';
import { discord, enviarComArquivo } from './discord.js';
import { regraDoCarro, nomeCarro } from './carros.js';
import { volta, dataEtapa, daquiA, formatoDaEtapa, estadoCurto, col, bloco, COR, emReais, pontos } from './formato.js';
import { montar, texto, botao, linha, md, PRINCIPAL } from './pecas.js';

export async function lerConfig(db) {
  const { results } = await db.prepare('SELECT chave, valor FROM config').all();
  return Object.fromEntries(results.map((r) => [r.chave, r.valor]));
}

export async function gravarConfig(db, valores) {
  await db.batch(Object.entries(valores).map(([k, v]) => db.prepare('INSERT OR REPLACE INTO config (chave, valor) VALUES (?, ?)').bind(k, v == null ? null : String(v))));
}

export const temporadaAtual = (liga) => liga.temporadas.find((t) => t.ativa) || liga.temporadas.at(-1) || null;

export function proximaEtapa(t) {
  if (!t) return null;
  const hoje = hojeBrasilia().slice(0, 10);
  return t.etapas.find((e) => !e.corridas.length && e.data.slice(0, 10) >= hoje) || null;
}

export const etapasFeitas = (t) => t.etapas.filter((e) => e.corridas.length).length;
export const inscritosDaLiga = (liga) => [...liga.pilotoPorId.values()].filter((p) => p.discord_id);

const podio = (t) => t.classificacao.slice(0, 3).map((l) => `${l.posicao}. ${md(l.nome)}, ${pontos(l.pontos)}`).join('\n');

// ---------- #liga ----------
// A mensagem é a mesma para todos: responde o que mais se procura e abre as telas de cada um.
export function mensagemLiga(cfg, liga) {
  const t = temporadaAtual(liga);
  const botoes = linha(
    botao('l:inscrever', 'Inscrever-se', PRINCIPAL), botao('l:v:corridas', 'Corridas'),
    botao('l:v:tabela', 'Classificação'), botao('l:v:perfil', 'Meu perfil'),
  );
  if (!t) return montar(null, texto('## Liga de AMS2\nNenhuma temporada aberta. Quando abrir, a próxima corrida aparece aqui.'), botoes);
  const regra = regraDoCarro(t);
  const carro = { sem: '', livre: 'Cada piloto escolhe o seu carro.', fixo: `Todos correm de ${nomeCarro(regra.carro)}.` }[regra.tipo];
  const preco = cfg.pix_valor ? `Inscrição: ${md(emReais(cfg.pix_valor))} por mês.` : '';
  const prox = proximaEtapa(t);
  const feitas = etapasFeitas(t);
  return montar(
    null,
    texto([`## ${md(t.nome)}`, [carro, preco].filter(Boolean).join(' ')].filter(Boolean).join('\n')),
    texto(prox
      ? [`**Próxima corrida ${daquiA(prox.data)}**`, `Etapa ${prox.numero}, ${md(prox.pista)}: ${dataEtapa(prox.data)}`, formatoDaEtapa(prox)].filter(Boolean).join('\n')
      : `**Próxima corrida**\n${t.etapas.length ? 'Nenhuma etapa pela frente.' : 'Ainda não marcada.'}`),
    texto(t.classificacao.length
      ? `**Classificação, ${feitas} de ${t.etapas.length} etapas**\n${podio(t)}`
      : `**Inscritos: ${inscritosDaLiga(liga).length}**\nA classificação começa na primeira corrida.`),
    botoes,
  );
}

// ---------- Resultado de uma corrida ----------
export function tabelaDaCorrida(c) {
  const linhas = [`${col('#', 3)}${col('Piloto', 16)}${col('Melhor', 10, true)}${col('Pts', 5, true)}`];
  for (const r of c.resultados.slice(0, 32)) {
    linhas.push(`${col(r.posicao ?? '—', 3)}${col(r.nome, 16)}${col(r.estado === 'Finished' ? volta(r.melhor_volta) : estadoCurto(r.estado), 10, true)}${col(r.pontos, 5, true)}`);
  }
  const pole = c.resultados.find((r) => r.pole);
  const rapida = c.resultados.find((r) => r.volta_rapida);
  const extras = [pole && `Pole: ${md(pole.nome)}.`, rapida && `Volta mais rápida: ${md(rapida.nome)}, ${volta(rapida.melhor_volta)}.`].filter(Boolean).join(' ');
  const punicoes = c.punicoes.map((p) => `Punição: ${md(p.nome)}, −${p.pontos}. ${md(p.motivo)}`);
  return [bloco(linhas), extras, ...punicoes].filter(Boolean).join('\n').slice(0, 1900);
}

const mensagemCorrida = (t, etapa, c) => montar(
  null,
  texto(`## Etapa ${etapa.numero}, ${md(etapa.pista)}: corrida ${c.numero}`),
  texto(tabelaDaCorrida(c)),
  texto(`**Classificação depois desta corrida**\n${podio(t)}`),
  linha(botao('l:v:tabela', 'Classificação'), botao('l:v:perfil', 'Meu perfil')),
);

// ---------- Mensagens que o bot mantém em dia ----------
// Painel do ADM em #adm-liga: a mensagem é de todos, mas o painel abre só para quem clicou.
export const mensagemPainelAdm = () => ({
  embeds: [{ color: COR, title: 'Painel da liga', description: 'Etapas, pilotos, temporada e Pix. O painel abre só para você.' }],
  components: [{ type: 1, components: [{ type: 2, style: 1, custom_id: 'a:abrir', label: 'Abrir painel' }] }],
});

// No #adm-liga o bot também posta avisos. O painel é repostado no fim, para ficar sempre à vista.
async function descerPainelAdm(env) {
  const cfg = await lerConfig(env.DB);
  const msg = await discord(env, 'POST', `/channels/${cfg.canal_adm}/messages`, mensagemPainelAdm());
  await gravarConfig(env.DB, { msg_painel_adm: msg.id });
  if (cfg.msg_painel_adm) await discord(env, 'DELETE', `/channels/${cfg.canal_adm}/messages/${cfg.msg_painel_adm}`).catch((e) => console.warn('Painel antigo:', e.message));
}

// Resumo do que está publicado no #liga, para só editar quando muda.
function resumo(mensagem) {
  let h = 5381;
  for (const letra of JSON.stringify(mensagem)) h = ((h * 33) ^ letra.codePointAt(0)) >>> 0;
  return String(h);
}

// Edita as mensagens dos canais. Se alguém apagou uma delas, cria de novo.
export async function atualizarFixas(env, liga) {
  const cfg = await lerConfig(env.DB);
  liga = liga || await carregarLiga(env.DB);
  const daLiga = mensagemLiga(cfg, liga);
  const alvos = [['canal_liga', 'msg_liga', daLiga], ['canal_adm', 'msg_painel_adm', mensagemPainelAdm()]];
  const falhas = [];
  for (const [canal, chaveMsg, mensagem] of alvos) {
    if (!cfg[canal]) continue;
    try {
      let id = cfg[chaveMsg];
      if (id) {
        await discord(env, 'PATCH', `/channels/${cfg[canal]}/messages/${id}`, mensagem).catch((e) => {
          // Só recria se a mensagem foi apagada; outra falha não pode gerar mensagem repetida.
          if (!e.message.startsWith('Discord 404')) throw e;
          id = null;
        });
      }
      if (!id) id = (await discord(env, 'POST', `/channels/${cfg[canal]}/messages`, mensagem)).id;
      await gravarConfig(env.DB, { [chaveMsg]: id, ...(chaveMsg === 'msg_liga' ? { resumo_liga: resumo(daLiga) } : {}) });
    } catch (e) {
      falhas.push(e.message);
    }
  }
  if (falhas.length) throw new Error(falhas.join('; '));
}

// O dia da corrida passa sem ninguém mexer no painel: quem clica já deixa a mensagem do #liga em dia.
export async function manterLigaEmDia(env, cfg, liga) {
  if (cfg.canal_liga && cfg.msg_liga && cfg.resumo_liga !== resumo(mensagemLiga(cfg, liga))) await atualizarFixas(env, liga);
}

// Publica o resultado de uma corrida em #avisos e atualiza as mensagens dos canais.
export async function publicarCorrida(env, corridaId) {
  const liga = await carregarLiga(env.DB);
  for (const t of liga.temporadas) {
    for (const e of t.etapas) {
      const c = e.corridas.find((x) => x.id === corridaId);
      if (c) await postar(env, 'canal_avisos', mensagemCorrida(t, e, c));
    }
  }
  await atualizarFixas(env, liga);
}

export async function postar(env, chaveCanal, mensagem, arquivo = null) {
  const cfg = await lerConfig(env.DB);
  if (!cfg[chaveCanal]) return null;
  const msg = await enviarComArquivo(env, 'POST', `/channels/${cfg[chaveCanal]}/messages`, { allowed_mentions: { parse: [] }, ...mensagem }, arquivo);
  if (chaveCanal === 'canal_adm') await descerPainelAdm(env).catch((e) => console.warn('Painel:', e.message));
  return msg;
}

// Mensagem no privado. Quem fechou o privado não recebe: devolve false.
export async function avisarNoPrivado(env, discordId, mensagem, arquivo = null) {
  try {
    const dm = await discord(env, 'POST', '/users/@me/channels', { recipient_id: discordId });
    await enviarComArquivo(env, 'POST', `/channels/${dm.id}/messages`, mensagem, arquivo);
    return true;
  } catch (e) {
    console.warn('Privado fechado ou falhou:', e.message);
    return false;
  }
}
