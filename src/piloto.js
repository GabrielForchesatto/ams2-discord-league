// Cliques e formulários do piloto ("l:"), vindos do #liga, do #avisos ou do comando /liga.
// Clique numa mensagem de canal abre uma tela só para a pessoa; clique dentro da tela troca a própria tela.
import { discord, enviarComArquivo, editarResposta, rotaResposta } from './discord.js';
import { exigir, ErroDeEntrada } from './corridas.js';
import { lerConfig, postar, manterLigaEmDia } from './mensagens.js';
import { baixarComprovante, gravarComprovante } from './pagamento.js';
import { inscrever, publicarDepois, mesDaLiga } from './acoes.js';
import { regraDoCarro, escolherCarro, nomeCarro } from './carros.js';
import { valoresDoFormulario } from './painel.js';
import { contexto, telaPiloto, telaPagar } from './telas-piloto.js';
import { montar, texto, botao, linha, PRINCIPAL } from './pecas.js';
import { emReais, mesPorExtenso } from './formato.js';
import { responder, adiar, atualizarMensagem, adiarAtualizacao, abrirFormulario, quem, apelidoDe } from './respostas.js';

// Só as telas do piloto são mensagens que só ele vê (flag 64).
const naTela = (i) => !!((i.message?.flags || 0) & 64);
const mostrar = (i, tela) => (naTela(i) ? atualizarMensagem({ ...tela, attachments: [] }) : responder(tela));

export async function abrirTelas(context, i) {
  const c = await contexto(context.env, quem(i).id);
  context.waitUntil(manterLigaEmDia(context.env, c.cfg, c.liga).catch((e) => console.error(e)));
  return responder(await telaPiloto(c, 'corridas'));
}

export async function cliquePiloto(context, i) {
  const { env } = context;
  const [, acao, x, y] = i.data.custom_id.split(':');
  const c = await contexto(env, quem(i).id);
  const ir = async (nome, arg, aviso) => mostrar(i, await telaPiloto(c, nome, arg, aviso));

  if (acao === 'v') {
    context.waitUntil(manterLigaEmDia(env, c.cfg, c.liga).catch((e) => console.error(e)));
    return ir(x, y);
  }
  if (acao === 'res') return ir('resultado', x);
  if (acao === 'pil') return ir('piloto', i.data.values[0]);
  if (acao === 'temp') return ir('tabela', i.data.values[0]);

  if (acao === 'inscrever') return c.meu ? ir('perfil', null, 'Você já está inscrito.') : formularioDeInscricao(c, i);
  if (acao === 'carro') {
    if (!c.meu) return formularioDeInscricao(c, i);
    const regra = regraDoCarro(c.t?.ativa ? c.t : null);
    if (regra.tipo !== 'livre') return ir('perfil', null, regra.tipo === 'fixo' ? `Nesta temporada todos correm de ${nomeCarro(regra.carro)}.` : 'Não há carro para escolher nesta temporada.');
    const atual = c.carros.get(c.meu.id);
    if (atual && c.t.corridas_feitas) return ir('perfil', null, `A temporada já começou e o seu carro é o ${nomeCarro(atual)}. Só um ADM pode trocar.`);
    return abrirFormulario({ custom_id: 'l:carro', title: 'Seu carro na temporada', components: [campoDoCarro(c.t, regra, atual)] });
  }
  if (acao === 'nick') {
    exigir(c.meu, 'Você ainda não está inscrito. Use Inscrever-se, em #liga.');
    return abrirFormulario({ custom_id: 'l:nick', title: 'Mudar nick', components: [campoDoNick(c.meu.nick || c.meu.nome, 'O mesmo que aparece no AMS2. É por ele que o bot acha você nos resultados')] });
  }

  if (acao === 'pagar') {
    const { payload, arquivo } = await telaPagar(c);
    if (!arquivo) return mostrar(i, payload);
    // Com imagem, a tela vai por fora da resposta, que não leva arquivo.
    context.waitUntil(enviarComArquivo(env, 'PATCH', rotaResposta(env, i.token), payload, arquivo, false).catch((e) => console.error(e)));
    return naTela(i) ? adiarAtualizacao() : adiar();
  }
  // Mensagem só com a chave: no celular, é segurar e copiar.
  if (acao === 'chave') {
    exigir(c.cfg.pix_chave, 'O Pix da liga ainda não foi cadastrado. Fale com um ADM.');
    return responder({ content: c.cfg.pix_chave });
  }
  if (acao === 'comp') {
    exigir(c.meu, 'Você ainda não está inscrito. Use Inscrever-se, em #liga.');
    return abrirFormulario({
      custom_id: 'l:comp', title: 'Enviar comprovante',
      components: [{ type: 18, label: 'Comprovante do Pix', description: 'Print ou PDF, até 8 MB. Só os ADMs veem', component: { type: 19, custom_id: 'arquivo', required: true, min_values: 1, max_values: 1 } }],
    });
  }

  if (acao === 'sair') return ir('sair');
  if (acao === 'sairx') return sairDaLiga(context, i, c);
  return responder({ content: 'Esse botão é de uma versão antiga. Use os botões do #liga ou mande /liga.' });
}

// ---------- Formulários ----------
const campoDoCarro = (t, regra, atual) => ({
  type: 18, label: 'Seu carro na temporada', description: `Vale para todas as etapas de ${t.nome}`.slice(0, 100),
  component: { type: 3, custom_id: 'carro', required: true, placeholder: 'Escolha o carro', options: regra.carros.slice(0, 25).map((x) => ({ value: x.id, label: x.nome.slice(0, 100), default: x.id === atual })) },
});
const campoDoNick = (valor, ajuda) => ({
  type: 18, label: 'Nick do piloto', description: ajuda, component: { type: 4, custom_id: 'nick', style: 1, required: true, max_length: 60, value: valor.slice(0, 60) },
});

function formularioDeInscricao(c, i) {
  const regra = regraDoCarro(c.t?.ativa ? c.t : null);
  return abrirFormulario({
    custom_id: 'l:inscrever', title: 'Inscrição na liga',
    components: [
      ...(regra.tipo === 'fixo' ? [{ type: 10, content: `Todos correm de ${nomeCarro(regra.carro)}.` }] : []),
      ...(regra.tipo === 'livre' ? [campoDoCarro(c.t, regra, null)] : []),
      campoDoNick(apelidoDe(i), 'Já vem com o seu nome do Discord. Mude só se no AMS2 for outro'),
    ],
  });
}

export async function envioPiloto(context, i) {
  const { env } = context;
  const db = env.DB;
  const acao = i.data.custom_id.split(':')[1];
  const valores = valoresDoFormulario(i);
  const perfil = async (aviso) => mostrar(i, await telaPiloto(await contexto(env, quem(i).id), 'perfil', null, aviso));

  if (acao === 'inscrever') {
    const eu = quem(i);
    const { novo, nome } = await inscrever(db, eu.id, apelidoDe(i), valores.nick);
    const c = await contexto(env, eu.id);
    let carro = '';
    if (valores.carro?.[0]) {
      // A inscrição já foi feita: se o carro não valer mais, ela continua e o perfil pede outro.
      carro = await escolherCarro(db, c.t, c.meu.id, valores.carro[0]).catch((e) => {
        if (!(e instanceof ErroDeEntrada)) throw e;
        return '';
      });
      if (carro) c.carros.set(c.meu.id, valores.carro[0]);
    }
    if (novo) publicarDepois(context, 'canal_adm', `Nova inscrição: <@${eu.id}> como **${nome}**${carro ? `, de ${carro}` : ''}. O comprovante chega aqui quando a pessoa enviar.`);
    return mostrar(i, await telaPiloto(c, 'perfil', null, novo ? 'Inscrição feita.' : null));
  }
  if (acao === 'carro') {
    const c = await contexto(env, quem(i).id);
    exigir(c.meu, 'Você não está inscrito na liga.');
    const carro = await escolherCarro(db, c.t, c.meu.id, valores.carro[0]);
    return perfil(`Seu carro na temporada: ${carro}.`);
  }
  if (acao === 'nick') {
    exigir(await db.prepare('SELECT 1 FROM pilotos WHERE discord_id = ?').bind(quem(i).id).first(), 'Você não está inscrito na liga.');
    await inscrever(db, quem(i).id, apelidoDe(i), valores.nick);
    return perfil('Nick salvo.');
  }
  if (acao === 'comp') return receberComprovante(context, i, valores.arquivo?.[0]);
  return responder({ content: 'Esse formulário é de uma versão antiga. Use os botões do #liga ou mande /liga.' });
}

// ---------- Comprovante ----------
// Leva a imagem para o #adm-liga, com os botões de confirmar ou pedir outro.
async function receberComprovante(context, i, anexoId) {
  const { env } = context;
  const anexo = i.data.resolved?.attachments?.[anexoId];
  exigir(anexo, 'O arquivo não chegou. Tente de novo.');
  const c = await contexto(env, quem(i).id);
  exigir(c.meu, 'Você não está inscrito na liga.');
  // Baixar e subir a imagem pode passar dos 3 segundos: responde na hora e troca a tela no fim.
  context.waitUntil((async () => {
    let aviso;
    try {
      const pago = await env.DB.prepare('SELECT 1 FROM inscricoes WHERE piloto_id = ? AND mes = ?').bind(c.meu.id, c.mes).first();
      if (pago) aviso = 'Esse mês já está pago. Não precisa enviar de novo.';
      else {
        const arquivo = await baixarComprovante(anexo);
        const carro = c.carros.get(c.meu.id);
        const msg = await postar(env, 'canal_adm', {
          content: `**Comprovante de ${c.meu.nome}** (<@${c.meu.discord_id}>)\nPagamento de ${mesPorExtenso(c.mes)}${c.cfg.pix_valor ? `, ${emReais(c.cfg.pix_valor)}` : ''}${carro ? `. De ${nomeCarro(carro)}` : ''}.`,
          components: [linha(botao(`pago:${c.meu.id}:${c.mes}`, 'Confirmar pagamento', PRINCIPAL), botao(`outro:${c.meu.id}:${c.mes}`, 'Pedir outro'))],
        }, arquivo);
        exigir(msg, 'O canal dos ADMs ainda não foi criado. Fale com um ADM.');
        await gravarComprovante(env.DB, c.meu.id, c.mes, 'enviado');
        aviso = 'Comprovante enviado. Você recebe uma mensagem no privado quando um ADM confirmar.';
      }
    } catch (e) {
      if (!(e instanceof ErroDeEntrada)) console.error(e);
      aviso = `**O comprovante não foi enviado.** ${e instanceof ErroDeEntrada ? e.message : 'O bot falhou. Tente de novo em instantes.'}`;
    }
    await editarResposta(env, i.token, { ...(await telaPiloto(await contexto(env, quem(i).id), 'perfil', null, aviso)), attachments: [] });
  })().catch((e) => console.error(e)));
  return naTela(i) ? adiarAtualizacao() : adiar();
}

// ---------- Sair da liga ----------
// Com corridas, o histórico fica (só desliga a conta do Discord); sem corridas, apaga.
async function sairDaLiga(context, i, { db, meu }) {
  const { env } = context;
  if (!meu) return mostrar(i, montar(null, texto('Você já não estava inscrito.'), linha(botao('l:inscrever', 'Inscrever-se', PRINCIPAL))));
  const mes = await mesDaLiga(db);
  const pagouMes = await db.prepare('SELECT 1 FROM inscricoes WHERE piloto_id = ? AND mes = ?').bind(meu.id, mes).first();
  const temHistorico = await db.prepare('SELECT 1 FROM resultados WHERE piloto_id = ? UNION SELECT 1 FROM punicoes WHERE piloto_id = ? LIMIT 1').bind(meu.id, meu.id).first();
  if (temHistorico) await db.prepare('UPDATE pilotos SET discord_id = NULL, nick = NULL WHERE id = ?').bind(meu.id).run();
  else await db.prepare('DELETE FROM pilotos WHERE id = ?').bind(meu.id).run();
  context.waitUntil((async () => {
    const cfg = await lerConfig(db);
    if (cfg.cargo_piloto) await discord(env, 'DELETE', `/guilds/${i.guild_id}/members/${meu.discord_id}/roles/${cfg.cargo_piloto}`).catch(() => {});
  })());
  publicarDepois(context, 'canal_adm', `<@${meu.discord_id}> saiu da liga (**${meu.nome}**).${pagouMes ? ` Tinha pago ${mesPorExtenso(mes)}.` : ''}`);
  return mostrar(i, montar(
    null,
    texto(`## Você saiu da liga\n${temHistorico ? 'As suas corridas continuam na classificação. ' : ''}Para voltar, é só se inscrever de novo.`),
    linha(botao('l:inscrever', 'Inscrever-se de novo'), botao('l:v:corridas', 'Ver corridas')),
  ));
}
