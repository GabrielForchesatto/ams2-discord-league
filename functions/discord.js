// Endpoint de interações do Discord: botões, formulários, comandos de barra e autocompletar.
// Pilotos usam o #liga ou /liga; ADMs, o painel do #adm-liga, com os comandos /adm como reserva.
import { assinaturaValida, editarResposta, enviarComArquivo, rotaResposta } from '../src/discord.js';
import { telaDoPix, guardarQrCode, apagarQrCode, salvarPix, gravarComprovante } from '../src/pagamento.js';
import { ErroDeEntrada, exigir } from '../src/corridas.js';
import { lerConfig, atualizarFixas, avisarNoPrivado } from '../src/mensagens.js';
import { configurar } from '../src/configurar.js';
import { dataUnix, mesPorExtenso } from '../src/formato.js';
import {
  NOMES_PISTAS, lerDataHora, salvarEtapa, salvarTemporada, temporadaAtiva, apagarCorrida, aplicarPunicao,
  usarCorridaRecebida, marcarPagamento, avisoSemCargo, ligarMembro, publicarDepois, publicarMudanca, mesDaLiga, nomeMes,
} from '../src/acoes.js';
import { cliquePainel, envioPainel } from '../src/painel-cliques.js';
import { abrirTelas, cliquePiloto, envioPiloto } from '../src/piloto.js';
import { json, responder, adiar, atualizarMensagem, quem, nomeMembro, ehAdm } from '../src/respostas.js';

const SO_ADM = 'Só quem tem o cargo ADM Liga pode fazer isso.';

export async function onRequestPost(context) {
  const { request, env } = context;
  const corpo = await request.text();
  if (!(await assinaturaValida(request, corpo, env.DISCORD_PUBLIC_KEY))) return new Response('Assinatura inválida', { status: 401 });
  const i = JSON.parse(corpo);
  if (i.type === 1) return json({ type: 1 });
  try {
    if (i.type === 4) return json({ type: 8, data: { choices: await autocompletar(env, i) } });
    if (!i.guild_id) return responder({ content: 'Use o bot da liga dentro do servidor.' });
    if (i.type === 2) return await comando(context, i);
    if (i.type === 3) return await clique(context, i);
    if (i.type === 5) return await envio(context, i);
  } catch (e) {
    if (e instanceof ErroDeEntrada) return responder({ content: e.message });
    console.error(e);
    return responder({ content: 'O bot falhou ao fazer isso. Tente de novo em instantes; se continuar, avise o organizador.' });
  }
  return responder({ content: 'Interação desconhecida.' });
}

// ---------- Botões e formulários ----------
async function clique(context, i) {
  const { env } = context;
  const [tipo, x, etapaId, numero] = i.data.custom_id.split(':');
  if (tipo === 'l') return cliquePiloto(context, i);
  if (!(await ehAdm(env, i))) return responder({ content: SO_ADM });
  if (tipo === 'a') return cliquePainel(context, i);

  // Comprovante em #adm-liga
  if (tipo === 'pago' || tipo === 'outro') {
    const p = await env.DB.prepare('SELECT id, nome, discord_id FROM pilotos WHERE id = ? AND discord_id IS NOT NULL').bind(Number(x)).first();
    exigir(p, 'Esse piloto não está mais inscrito.');
    const mes = /^\d{4}-\d{2}$/.test(etapaId || '') ? etapaId : await mesDaLiga(env.DB);
    if (tipo === 'outro') {
      const pago = await env.DB.prepare('SELECT 1 FROM inscricoes WHERE piloto_id = ? AND mes = ?').bind(p.id, mes).first();
      exigir(!pago, `${p.nome} já está com ${nomeMes(mes)} pago. Para desfazer, use Pilotos, no painel.`);
      await gravarComprovante(env.DB, p.id, mes, 'recusado');
      const cfg = await lerConfig(env.DB);
      const texto = `<@${p.discord_id}> (**${p.nome}**), ${nomeMes(mes)}: outro comprovante pedido por <@${quem(i).id}>.`;
      context.waitUntil((async () => {
        const chegou = await avisarNoPrivado(env, p.discord_id, { content: `Um ADM pediu outro comprovante do pagamento de ${mesPorExtenso(mes)}. Envie por <#${cfg.canal_liga}>, em Meu perfil, Pagar inscrição.` });
        if (!chegou) await editarResposta(env, i.token, { content: `${texto} O privado dessa pessoa está fechado: ela só vê o pedido em Meu perfil.`, components: [], allowed_mentions: { parse: [] } });
      })().catch((e) => console.error(e)));
      return atualizarMensagem({ content: texto, components: [] });
    }
    const semCargo = await marcarPagamento(context, i.guild_id, [p], true, mes);
    return atualizarMensagem({ content: `<@${p.discord_id}> (**${p.nome}**): ${nomeMes(mes)} pago, confirmado por <@${quem(i).id}>.${avisoSemCargo(semCargo)}`, components: [] });
  }

  // Aviso de corrida recebida em #adm-liga
  const pend = await env.DB.prepare('SELECT * FROM pendentes WHERE id = ?').bind(Number(x)).first();
  exigir(pend, 'Essa corrida não está mais na lista.');
  exigir(pend.estado === 'pendente', 'Essa corrida já foi decidida por outro ADM.');
  if (tipo === 'descartar') {
    await env.DB.prepare("UPDATE pendentes SET estado = 'descartada' WHERE id = ?").bind(pend.id).run();
    return atualizarMensagem({ content: `Não é da liga, marcado por <@${quem(i).id}>. Se foi engano, ela está em Etapas, Corridas recebidas, no painel.`, components: [] });
  }
  const etapa = await env.DB.prepare('SELECT * FROM etapas WHERE id = ?').bind(Number(etapaId)).first();
  exigir(etapa, 'A etapa dessa corrida foi apagada.');
  return atualizarMensagem({ content: await usarCorridaRecebida(context, quem(i).id, pend, etapa, Number(numero), false), components: [] });
}

async function envio(context, i) {
  if (i.data.custom_id.startsWith('l:')) return envioPiloto(context, i);
  if (!(await ehAdm(context.env, i))) return responder({ content: SO_ADM });
  return envioPainel(context, i);
}

// ---------- Autocompletar ----------
function opcoes(i) {
  let lista = i.data.options || [];
  let sub = null;
  if (lista[0]?.type === 1) { sub = lista[0].name; lista = lista[0].options || []; }
  return { sub, o: Object.fromEntries(lista.map((x) => [x.name, x.value])), focado: lista.find((x) => x.focused) };
}

async function autocompletar(env, i) {
  const { focado } = opcoes(i);
  const busca = String(focado?.value || '').toLowerCase();
  if (focado?.name === 'piloto') {
    const { results } = await env.DB.prepare('SELECT id, nome FROM pilotos WHERE nome LIKE ? ORDER BY nome COLLATE NOCASE LIMIT 25').bind(`%${busca}%`).all();
    return results.map((p) => ({ name: p.nome.slice(0, 100), value: String(p.id) }));
  }
  if (focado?.name === 'pista') {
    return NOMES_PISTAS.filter((n) => n.toLowerCase().includes(busca)).slice(0, 25).map((n) => ({ name: n, value: n }));
  }
  if (focado?.name === 'recebida') {
    const { results } = await env.DB.prepare("SELECT id, inicio, pista, dados FROM pendentes WHERE estado != 'usada' ORDER BY inicio DESC LIMIT 25").all();
    return results.map((p) => ({ name: `${dataUnix(p.inicio)} · ${p.pista || 'pista ?'} · ${JSON.parse(p.dados).resultados.length} pilotos`.slice(0, 100), value: String(p.id) }));
  }
  return [];
}

// ---------- Comandos ----------
async function acharPiloto(db, valor) {
  if (valor == null || valor === '') return null;
  if (/^\d+$/.test(String(valor))) {
    const p = await db.prepare('SELECT * FROM pilotos WHERE id = ?').bind(Number(valor)).first();
    if (p) return p;
  }
  return db.prepare('SELECT * FROM pilotos WHERE nome = ? COLLATE NOCASE').bind(String(valor)).first();
}

async function comando(context, i) {
  const { sub, o } = opcoes(i);
  if (i.data.name === 'liga') return abrirTelas(context, i);
  if (i.data.name === 'adm') {
    if (!(await ehAdm(context.env, i))) return responder({ content: SO_ADM });
    return admin(context, i, sub, o);
  }
  return responder({ content: 'Esse comando saiu do bot. Mande /liga para ver corridas, classificação e o seu perfil.' });
}

async function etapaDaTemporadaAtual(db, numero) {
  const t = await temporadaAtiva(db);
  exigir(t, 'Não há temporada atual. Crie com /adm temporada.');
  const e = await db.prepare('SELECT * FROM etapas WHERE temporada_id = ? AND numero = ?').bind(t.id, numero).first();
  exigir(e, `A ${t.nome} não tem etapa ${numero}. Marque com /adm etapa.`);
  return e;
}

async function admin(context, i, sub, o) {
  const { env } = context;
  const db = env.DB;

  if (sub === 'configurar') {
    context.waitUntil((async () => {
      try {
        const { feito, falta } = await configurar(env, i.guild_id);
        await editarResposta(env, i.token, { content: `Canais, permissões e mensagens conferidos.${feito.length ? ` Mudou agora: ${feito.join(', ')}.` : ''}${falta ? `\n${falta}` : ''}` });
      } catch (e) {
        console.error(e);
        await editarResposta(env, i.token, { content: `Não consegui configurar: ${e.message}. Confira se o bot tem as permissões Gerenciar canais e Gerenciar cargos e se o cargo dele está acima de ADM Liga e Piloto da liga.` });
      }
    })());
    return adiar();
  }

  if (sub === 'atualizar') {
    context.waitUntil(atualizarFixas(env).then(
      () => editarResposta(env, i.token, { content: 'Mensagens do #liga e do painel atualizadas.' }),
      (e) => editarResposta(env, i.token, { content: `Não consegui atualizar: ${e.message}` }),
    ));
    return adiar();
  }

  if (sub === 'pix') {
    const cfg = await lerConfig(db);
    exigir(!cfg.canal_adm || i.channel_id === cfg.canal_adm, `Use esse comando no <#${cfg.canal_adm}>.`);
    const chave = String(o.chave || '').trim();
    exigir(chave.length >= 5 && chave.length <= 140, 'Informe a chave Pix: CPF, CNPJ, e-mail, telefone ou chave aleatória.');
    const anexo = o.qrcode ? i.data.resolved?.attachments?.[o.qrcode] : null;
    context.waitUntil((async () => {
      try {
        if (anexo) await guardarQrCode(db, anexo);
        else if (o.remover_qrcode) await apagarQrCode(db);
        await salvarPix(db, {
          chave,
          valor: o.valor === undefined ? undefined : String(o.valor).trim(),
          titular: o.recebedor === undefined ? undefined : String(o.recebedor).trim(),
        });
        publicarDepois(context);
        const msg = await telaDoPix(db, await mesDaLiga(db));
        await enviarComArquivo(env, 'PATCH', rotaResposta(env, i.token), msg.payload, msg.arquivo, false);
      } catch (e) {
        console.error(e);
        await editarResposta(env, i.token, { content: `Não salvei: ${e.message}` });
      }
    })());
    return adiar();
  }

  if (sub === 'temporada') {
    const t = await salvarTemporada(db, { nome: o.nome, pontos: o.pontos || '25,18,15,12,10,8,6,4,2,1', pole: o.pole ?? 1, volta: o.volta ?? 1 });
    publicarMudanca(context, { temporada: t.aviso });
    return responder({ content: `${t.nome} criada e marcada como a temporada atual. Agora marque as etapas com /adm etapa.` });
  }

  if (sub === 'etapa') {
    const r = await salvarEtapa(db, { numero: o.numero, data: lerDataHora(`${o.data} ${o.hora}`), pista: o.pista, carro: o.carro, observacao: o.observacao });
    publicarMudanca(context, { etapa: r });
    return responder({ content: `${r.texto}\nAviso postado em #avisos.` });
  }

  if (sub === 'usar') {
    const pend = await db.prepare('SELECT * FROM pendentes WHERE id = ?').bind(Number(o.recebida)).first();
    exigir(pend, 'Escolha a corrida na lista que aparece ao digitar.');
    const e = await etapaDaTemporadaAtual(db, o.etapa);
    return responder({ content: await usarCorridaRecebida(context, quem(i).id, pend, e, o.corrida, true) });
  }

  if (sub === 'desfazer') {
    const e = await etapaDaTemporadaAtual(db, o.etapa);
    const c = await db.prepare('SELECT id FROM corridas WHERE etapa_id = ? AND numero = ?').bind(e.id, o.corrida).first();
    exigir(c, `A etapa ${o.etapa} não tem resultado na corrida ${o.corrida}.`);
    await apagarCorrida(db, c.id);
    publicarDepois(context);
    return responder({ content: `Resultado da corrida ${o.corrida} da etapa ${o.etapa} apagado. A corrida voltou para as recebidas, e a classificação foi refeita.` });
  }

  if (sub === 'punir') {
    const p = await acharPiloto(db, o.piloto);
    exigir(p, 'Escolha o piloto na lista que aparece ao digitar.');
    let c;
    if (o.etapa) {
      const e = await etapaDaTemporadaAtual(db, o.etapa);
      c = await db.prepare('SELECT id FROM corridas WHERE etapa_id = ? AND numero = ?').bind(e.id, o.corrida || 1).first();
      exigir(c, `A etapa ${o.etapa} ainda não tem a corrida ${o.corrida || 1}.`);
    } else {
      c = await db.prepare('SELECT c.id FROM corridas c JOIN etapas e ON e.id = c.etapa_id JOIN temporadas t ON t.id = e.temporada_id WHERE t.ativa = 1 ORDER BY e.numero DESC, c.numero DESC LIMIT 1').first();
      exigir(c, 'A temporada atual ainda não tem corridas.');
    }
    const texto = await aplicarPunicao(db, { pilotoId: p.id, corridaId: c.id, pontos: o.pontos, motivo: o.motivo });
    publicarDepois(context, 'canal_avisos', texto);
    return responder({ content: `${texto}\nPublicada em #avisos.` });
  }

  if (sub === 'pago') {
    const p = await db.prepare('SELECT id, nome, discord_id FROM pilotos WHERE discord_id = ?').bind(o.membro).first();
    exigir(p, `<@${o.membro}> ainda não se inscreveu na liga.`);
    const pago = o.pago !== false;
    const mes = await mesDaLiga(db);
    const semCargo = await marcarPagamento(context, i.guild_id, [p], pago, mes);
    return responder({ content: `${p.nome}: inscrição de ${nomeMes(mes)} ${pago ? 'paga' : 'desmarcada'}.${avisoSemCargo(semCargo)}` });
  }

  if (sub === 'vincular') {
    const alvo = await acharPiloto(db, o.piloto);
    exigir(alvo, 'Escolha o piloto na lista que aparece ao digitar.');
    const meu = await db.prepare('SELECT nome FROM pilotos WHERE discord_id = ?').bind(o.membro).first();
    const p = await ligarMembro(db, o.membro, alvo, meu?.nome || nomeMembro(i, o.membro));
    publicarDepois(context);
    return responder({ content: `<@${o.membro}> ligado às corridas de **${alvo.nome}**. Na liga, aparece como **${p.nome}**.` });
  }

  return responder({ content: 'Subcomando desconhecido.' });
}
