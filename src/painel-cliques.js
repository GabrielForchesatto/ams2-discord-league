// Cliques e envios de formulário do painel do ADM. Os botões começam com "a:", os formulários com "m:".
import { editarResposta, enviarComArquivo, rotaResposta } from './discord.js';
import { ErroDeEntrada, exigir } from './corridas.js';
import { tela, formulario, confirmar, valoresDoFormulario } from './painel.js';
import { escolherCarro, definirCarroDaTemporada, classe as classeDoJogo, classesDoGrupo, GRUPOS } from './carros.js';
import { telaDoPix, guardarQrCode, apagarQrCode, salvarPix } from './pagamento.js';
import {
  apagarCorrida, aplicarPunicao, usarCorridaRecebida, temporadaAtiva, avisoDaTemporada,
  acharPistas, lerDataHora, salvarEtapa, salvarTemporada, mesesLivres,
  marcarPagamento, avisoSemCargo, ligarMembro, publicarDepois, publicarMudanca, mesDaLiga, nomeMes,
} from './acoes.js';
import { responder, adiar, atualizarMensagem, adiarAtualizacao, abrirFormulario, quem, nomeMembro } from './respostas.js';

// ---------- Rascunho do formulário recusado ----------
const guardarRascunho = (db, quemId, form, valores) => db.prepare('INSERT OR REPLACE INTO rascunhos (discord_id, formulario, valores, criado) VALUES (?, ?, ?, CURRENT_TIMESTAMP)')
  .bind(quemId, form, JSON.stringify(valores)).run();
const apagarRascunho = (db, quemId) => db.prepare('DELETE FROM rascunhos WHERE discord_id = ?').bind(quemId).run();
async function lerRascunho(db, quemId, form) {
  const r = await db.prepare('SELECT valores FROM rascunhos WHERE discord_id = ? AND formulario = ?').bind(quemId, form).first();
  return r ? JSON.parse(r.valores) : null;
}

const corridaPorId = (db, id) => db.prepare('SELECT c.id, c.numero, c.etapa_id, e.numero AS etapa, e.pista FROM corridas c JOIN etapas e ON e.id = c.etapa_id WHERE c.id = ?').bind(Number(id)).first();

// ---------- Cliques ----------
export async function cliquePainel(context, i) {
  const { env } = context;
  const db = env.DB;
  const [, acao, x, y, z] = i.data.custom_id.split(':');
  const mostrar = async (nome, arg, aviso) => atualizarMensagem(await tela(env, nome, arg, aviso && { texto: aviso }));

  try {
    if (acao === 'abrir') return responder(await tela(env, 'etapas', 0));
    if (acao === 't') return await mostrar(x, y);
    if (acao === 'e') return await mostrar('etapa', x);
    if (acao === 'r') return await mostrar('recebidas', x);
    // A pontuação abre com o que já está escolhido na temporada em edição.
    if (acao === 'f') return abrirFormulario(await formulario(env, x, y, x === 'pontos' ? await lerRascunho(db, quem(i).id, `temp:${y}`) : null));
    if (acao === 'c') return abrirFormulario(await formulario(env, x, y, await lerRascunho(db, quem(i).id, `${x}:${y}`)));

    // Temporada por listas: abre (tn), muda uma lista (ts) e salva (tsv).
    if (acao === 'tn') {
      const r = await rascunhoInicial(db, x);
      await guardarRascunho(db, quem(i).id, `temp:${x}`, r);
      return atualizarMensagem(await tela(env, 'edicao', { alvo: x, rascunho: r }));
    }
    if (acao === 'ts') {
      const r = await lerRascunho(db, quem(i).id, `temp:${y}`);
      exigir(r, 'A edição expirou. Abra a temporada de novo.');
      const v = i.data.values[0];
      if (x === 'grupo') {
        exigir(GRUPOS.some((g) => g.nome === v), 'Escolha o tipo na lista.');
        if (r.grupo !== v) Object.assign(r, { grupo: v, classe: '', carro: 'livre' });
      } else if (x === 'classe') {
        exigir(classesDoGrupo(r.grupo).some((c) => c.chave === v), 'Escolha a classe na lista.');
        if (r.classe !== v) Object.assign(r, { classe: v, carro: 'livre' });
      } else if (x === 'mes' || x === 'carro') r[x] = v;
      await guardarRascunho(db, quem(i).id, `temp:${y}`, r);
      return atualizarMensagem(await tela(env, 'edicao', { alvo: y, rascunho: r }));
    }
    if (acao === 'tsv') {
      const r = await lerRascunho(db, quem(i).id, `temp:${x}`);
      exigir(r, 'A edição expirou. Abra a temporada de novo.');
      try {
        return await salvarEdicao(context, i, x, r);
      } catch (e) {
        if (!(e instanceof ErroDeEntrada)) throw e;
        return atualizarMensagem(await tela(env, 'edicao', { alvo: x, rascunho: r }, { texto: `**Não salvei:** ${e.message}` }));
      }
    }

    // Pista escolhida na lista (ps) ou usada como foi escrita (pa).
    if (acao === 'ps' || acao === 'pa') {
      const arg = acao === 'pa' ? x : y;
      const valores = await lerRascunho(db, quem(i).id, `etapa:${arg}`);
      exigir(valores, 'O formulário expirou. Preencha de novo.');
      return await gravarEtapa(context, i, arg, valores, acao === 'ps' ? i.data.values[0] : valores.pista);
    }

    if (acao === 'car') {
      const { t, mudou } = await definirCarroDaTemporada(db, Number(x), i.data.values[0]);
      if (mudou && t.ativa) publicarMudanca(context, { temporada: avisoDaTemporada(t) });
      const regra = t.carro ? 'todos correm com o mesmo carro' : 'cada piloto escolhe o seu carro';
      return await mostrar('temporada', 0, mudou ? `Carro da temporada salvo: ${regra}.${t.ativa ? ' Aviso postado em #avisos.' : ''}` : null);
    }

    if (acao === 'ap') {
      const c = await corridaPorId(db, x);
      exigir(c, 'Esse resultado já foi apagado.');
      return atualizarMensagem(confirmar(
        `Apagar o resultado da corrida ${c.numero}?`,
        `Etapa ${c.etapa}, ${c.pista}. Os pontos e as punições dessa corrida saem da classificação. A corrida volta para Corridas recebidas.`,
        [`a:e:${c.etapa_id}`, 'Manter resultado'], [`a:apx:${c.id}`, 'Apagar resultado'],
      ));
    }
    if (acao === 'apx') {
      const c = await corridaPorId(db, x);
      exigir(c, 'Esse resultado já foi apagado.');
      await apagarCorrida(db, c.id);
      publicarDepois(context);
      return await mostrar('etapa', c.etapa_id, `Resultado da corrida ${c.numero} apagado. A classificação foi refeita.`);
    }
    if (acao === 'tp') {
      const p = await db.prepare('DELETE FROM punicoes WHERE id = ? RETURNING pontos').bind(Number(x)).first();
      exigir(p, 'Essa punição já tinha sido tirada.');
      publicarDepois(context);
      return await mostrar('etapa', y, `Punição tirada: ${p.pontos} de volta para o piloto na classificação.`);
    }

    if (acao === 'pg') {
      const piloto = await db.prepare('SELECT id, nome, discord_id FROM pilotos WHERE id = ? AND discord_id IS NOT NULL').bind(Number(x)).first();
      exigir(piloto, 'Esse piloto não está mais inscrito.');
      return pagarEMostrar(context, i, [piloto], y === '1', z);
    }

    if (acao === 'ta') {
      const t = await db.prepare('SELECT * FROM temporadas WHERE id = ?').bind(Number(x)).first();
      exigir(t, 'Essa temporada não existe mais.');
      await db.batch([db.prepare('UPDATE temporadas SET ativa = 0'), db.prepare('UPDATE temporadas SET ativa = 1 WHERE id = ?').bind(t.id)]);
      // Temporada que ainda não teve etapa está começando agora: avisa os pilotos.
      const jaTemEtapa = await db.prepare('SELECT 1 FROM etapas WHERE temporada_id = ? LIMIT 1').bind(t.id).first();
      publicarMudanca(context, { temporada: jaTemEtapa ? null : avisoDaTemporada(t) });
      return await mostrar('temporada', 0, `${t.nome} agora é a temporada atual.`);
    }

    if (acao === 'vp') {
      context.waitUntil((async () => {
        const msg = await telaDoPix(db, await mesDaLiga(db));
        await enviarComArquivo(env, 'PATCH', rotaResposta(env, i.token), msg.payload, msg.arquivo, false);
      })().catch((e) => console.error(e)));
      return adiar();
    }
    if (acao === 'tq') {
      return atualizarMensagem(confirmar('Tirar o QR code?', 'Os pilotos passam a receber só a chave Pix. Para voltar, anexe a imagem de novo em Editar Pix.', ['a:t:pix', 'Manter QR code'], ['a:tqx', 'Tirar QR code']));
    }
    if (acao === 'tqx') {
      await apagarQrCode(db);
      return await mostrar('pix', 0, 'QR code tirado. Os pilotos recebem só a chave.');
    }
  } catch (e) {
    if (!(e instanceof ErroDeEntrada)) throw e;
    return responder({ content: e.message });
  }
  return responder({ content: 'Esse botão é de uma versão antiga do painel. Abra o painel de novo.' });
}

// O cargo de cada piloto é uma chamada ao Discord: responde na hora e troca a tela quando termina.
function pagarEMostrar(context, i, pilotos, pago, pagina = 0) {
  const { env } = context;
  context.waitUntil((async () => {
    let aviso;
    try {
      const mes = await mesDaLiga(env.DB);
      const semCargo = await marcarPagamento(context, i.guild_id, pilotos, pago, mes);
      const nomes = pilotos.map((p) => p.nome).join(', ');
      aviso = `${pago ? 'Pagamento confirmado' : 'Pagamento desfeito'} em ${nomeMes(mes)}: ${nomes}.${avisoSemCargo(semCargo)}`;
    } catch (e) {
      console.error(e);
      aviso = 'Não consegui salvar o pagamento. Tente de novo em instantes.';
    }
    await editarResposta(env, i.token, await tela(env, 'pilotos', pagina, { texto: aviso }));
  })().catch((e) => console.error(e)));
  return adiarAtualizacao();
}

// ---------- Formulários enviados ----------
const TELA_DO_FORMULARIO = { etapa: 'etapas', formato: 'etapas', usar: 'recebidas', punir: 'pilotos', pagos: 'pilotos', ligar: 'pilotos', carro: 'pilotos', pix: 'pix' };

export async function envioPainel(context, i) {
  const { env } = context;
  const db = env.DB;
  const [, form, arg] = i.data.custom_id.split(':');
  const valores = valoresDoFormulario(i);
  const daEtapa = form === 'punir' && arg !== 'todas';
  const [nomeTela, argTela] = daEtapa ? ['etapa', arg] : [TELA_DO_FORMULARIO[form], 0];
  const mostrar = async (texto) => atualizarMensagem(await tela(env, nomeTela, argTela, { texto }));

  try {
    if (form === 'etapa') return await gravarEtapa(context, i, arg, valores, null);
    if (form === 'pontos') {
      const r = await lerRascunho(db, quem(i).id, `temp:${arg}`);
      exigir(r, 'A edição expirou. Abra a temporada de novo.');
      const pontos = String(valores.pontos).replace(/\s/g, '');
      const aviso = !/^\d+(,\d+)*$/.test(pontos) ? 'Escreva os pontos por posição separados por vírgula, como 25,18,15.'
        : [valores.pole, valores.volta].some((x) => !/^\d{1,2}$/.test(String(x).trim()) || Number(x) > 50) ? 'Pole e volta mais rápida: use um número de 0 a 50.' : null;
      if (!aviso) Object.assign(r, { pontos, pole: Number(valores.pole), volta: Number(valores.volta) });
      await guardarRascunho(db, quem(i).id, `temp:${arg}`, r);
      return atualizarMensagem(await tela(env, 'edicao', { alvo: arg, rascunho: r }, aviso ? { texto: `**Pontuação não mudou:** ${aviso}` } : null));
    }

    if (form === 'formato') {
      const e = await db.prepare('SELECT * FROM etapas WHERE id = ?').bind(Number(arg)).first();
      exigir(e, 'Essa etapa não existe mais.');
      const r = await salvarEtapa(db, { id: e.id, data: e.data, pista: e.pista, qualy: valores.qualy, prova: valores.prova, combustivel: valores.combustivel[0], pneu: valores.pneu[0] });
      publicarMudanca(context, { etapa: r });
      return await mostrar(`${r.texto}\nAviso postado em #avisos.`);
    }

    if (form === 'usar') {
      const pend = await db.prepare('SELECT * FROM pendentes WHERE id = ?').bind(Number(arg)).first();
      exigir(pend && pend.estado !== 'usada', 'Essa corrida já foi usada por outro ADM.');
      const etapa = await db.prepare('SELECT * FROM etapas WHERE id = ?').bind(Number(valores.etapa[0])).first();
      exigir(etapa, 'Essa etapa não existe mais.');
      return await mostrar(await usarCorridaRecebida(context, quem(i).id, pend, etapa, Number(valores.numero), true));
    }

    if (form === 'punir') {
      const escolhidos = [...(valores.piloto || []), ...(valores.piloto1 || [])];
      exigir(escolhidos.length === 1, escolhidos.length ? 'Escolha um piloto só, em uma das duas listas.' : 'Escolha o piloto.');
      const texto = await aplicarPunicao(db, { pilotoId: Number(escolhidos[0]), corridaId: Number(valores.corrida[0]), pontos: String(valores.pontos).trim(), motivo: valores.motivo });
      publicarDepois(context, 'canal_avisos', texto);
      return await mostrar(`${texto}\nPublicada em #avisos.`);
    }

    if (form === 'pagos') {
      const ids = valores.pilotos.map(Number);
      const { results } = await db.prepare(`SELECT id, nome, discord_id FROM pilotos WHERE discord_id IS NOT NULL AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
      exigir(results.length, 'Esses pilotos não estão mais inscritos.');
      return pagarEMostrar(context, i, results, true);
    }

    if (form === 'ligar') {
      const membro = valores.membro[0];
      const alvo = await db.prepare('SELECT * FROM pilotos WHERE id = ?').bind(Number(valores.piloto[0])).first();
      exigir(alvo, 'Esse piloto não está mais na lista.');
      const meu = await db.prepare('SELECT nome FROM pilotos WHERE discord_id = ?').bind(membro).first();
      const p = await ligarMembro(db, membro, alvo, meu?.nome || nomeMembro(i, membro));
      publicarDepois(context);
      return await mostrar(`<@${membro}> ligado às corridas de **${alvo.nome}**. Na liga, aparece como **${p.nome}**.`);
    }

    if (form === 'carro') {
      const p = await db.prepare('SELECT id, nome FROM pilotos WHERE discord_id = ?').bind(valores.membro[0]).first();
      exigir(p, `<@${valores.membro[0]}> não está inscrito na liga.`);
      const carro = await escolherCarro(db, await temporadaAtiva(db), p.id, valores.carro[0], true);
      return await mostrar(`${p.nome} corre de ${carro} nesta temporada.`);
    }

    if (form === 'pix') {
      const chave = String(valores.chave).trim();
      exigir(chave.length >= 5, 'A chave Pix está incompleta. Use CPF, CNPJ, e-mail, telefone ou chave aleatória.');
      const anexo = i.data.resolved?.attachments?.[valores.qrcode?.[0]];
      // Baixar a imagem pode passar dos 3 segundos: responde na hora e troca a tela no fim.
      context.waitUntil((async () => {
        let aviso;
        try {
          if (anexo) await guardarQrCode(db, anexo);
          await salvarPix(db, { chave, valor: valores.valor.trim(), titular: valores.recebedor.trim() });
          publicarDepois(context);
          aviso = { texto: `Pix salvo${anexo ? ' com o QR code novo' : ''}. Confira em Ver o que o piloto recebe.` };
        } catch (e) {
          if (!(e instanceof ErroDeEntrada)) console.error(e);
          await guardarRascunho(db, quem(i).id, 'pix:dados', { ...valores, qrcode: [] });
          aviso = { texto: `**Não salvei:** ${e instanceof ErroDeEntrada ? e.message : 'o bot falhou ao guardar os dados. Tente de novo.'}`, corrigir: 'pix:dados' };
        }
        await editarResposta(env, i.token, await tela(env, 'pix', 0, aviso));
      })().catch((e) => console.error(e)));
      return adiarAtualizacao();
    }
  } catch (e) {
    if (!(e instanceof ErroDeEntrada)) throw e;
    await guardarRascunho(db, quem(i).id, `${form}:${arg}`, valores);
    return atualizarMensagem(await tela(env, nomeTela, argTela, { texto: `**Não salvei:** ${e.message}`, corrigir: `${form}:${arg}` }));
  }
  return responder({ content: 'Esse formulário é de uma versão antiga do painel. Abra o painel de novo.' });
}

// pistaCerta vem preenchida quando a pessoa já resolveu a dúvida sobre a pista.
async function gravarEtapa(context, i, arg, valores, pistaCerta) {
  const { env } = context;
  const db = env.DB;
  const data = lerDataHora(`${valores.dia} ${[valores.hora].flat()[0]}`);
  let pista = pistaCerta;
  if (!pista) {
    const escrito = String(valores.pista).trim();
    exigir(escrito, 'Escreva a pista.');
    const antes = arg === 'nova' ? null : await db.prepare('SELECT pista FROM etapas WHERE id = ?').bind(Number(arg)).first();
    const achadas = antes?.pista === escrito ? [escrito] : acharPistas(escrito);
    exigir(achadas.length <= 25, `Há ${achadas.length} pistas com “${escrito}” no nome. Escreva mais uma parte.`);
    if (achadas.length !== 1) {
      await guardarRascunho(db, quem(i).id, `etapa:${arg}`, valores);
      return atualizarMensagem(await tela(env, 'etapas', 0, achadas.length
        ? { texto: `**Falta escolher a pista.** Há ${achadas.length} com “${escrito}” no nome.`, lista: { id: `a:ps:etapa:${arg}`, placeholder: 'Escolha a pista', opcoes: achadas.map((p) => [p, p]) }, corrigir: `etapa:${arg}` }
        : { texto: `**Falta confirmar a pista.** Nenhuma do jogo tem “${escrito}” no nome.`, corrigir: `etapa:${arg}`, usarAssim: arg }));
    }
    [pista] = achadas;
  }
  const r = await salvarEtapa(db, { id: arg === 'nova' ? null : Number(arg), data, pista, observacao: valores.observacao });
  await apagarRascunho(db, quem(i).id);
  publicarMudanca(context, { etapa: r });
  return atualizarMensagem(await tela(env, 'etapas', 0, { texto: `${r.texto}\nAviso postado em #avisos.`, acoes: [[`a:f:formato:${r.id}`, 'Mudar formato']] }));
}

// Escolhas iniciais: as da temporada, ou para uma nova o próximo mês livre e a pontuação da última.
async function rascunhoInicial(db, alvo) {
  const t = alvo === 'nova' ? null : await db.prepare('SELECT * FROM temporadas WHERE id = ?').bind(Number(alvo)).first();
  exigir(alvo === 'nova' || t, 'Essa temporada não existe mais.');
  const base = t || await db.prepare('SELECT pontos, ponto_pole, ponto_volta, classe FROM temporadas ORDER BY id DESC LIMIT 1').first();
  const meses = await mesesLivres(db, t?.id ?? 0);
  exigir(t || meses.length, 'Todos os próximos 12 meses já têm temporada.');
  const c = classeDoJogo(t?.classe);
  return {
    mes: t?.mes || meses[0], grupo: (c || classeDoJogo(base?.classe))?.grupo || GRUPOS[0].nome, classe: c?.chave || '', carro: t?.carro || 'livre',
    pontos: base?.pontos || '25,18,15,12,10,8,6,4,2,1', pole: base?.ponto_pole ?? 1, volta: base?.ponto_volta ?? 1,
  };
}

async function salvarEdicao(context, i, arg, r) {
  const { env } = context;
  const db = env.DB;
  exigir(r.classe, 'Escolha a classe.');
  const nova = arg === 'nova';
  // Temporada nova só vira a atual se a de agora não tiver etapa pela frente.
  const atual = await temporadaAtiva(db);
  const pendente = atual && await db.prepare('SELECT 1 FROM etapas e WHERE e.temporada_id = ? AND NOT EXISTS (SELECT 1 FROM corridas c WHERE c.etapa_id = e.id) LIMIT 1').bind(atual.id).first();
  const comecar = nova && !pendente;
  const t = await salvarTemporada(db, {
    id: nova ? null : Number(arg), mes: r.mes, classe: r.classe, carro: r.carro === 'livre' ? null : r.carro,
    pontos: r.pontos, pole: r.pole, volta: r.volta, atual: comecar,
  });
  await apagarRascunho(db, quem(i).id);
  const avisar = nova ? comecar : t.avisar;
  publicarMudanca(context, { temporada: avisar ? t.aviso : null });
  let texto;
  if (!nova) texto = `**${t.nome}** alterada.${avisar ? ' Aviso postado em #avisos.' : ''}`;
  else if (comecar) texto = `**${t.nome}** criada. Ela é a temporada atual, e o aviso saiu em #avisos.`;
  else texto = `**${t.nome}** criada. A ${atual.nome} continua como atual porque ainda tem etapa; use Tornar atual quando for a hora.`;
  return atualizarMensagem(await tela(env, 'temporada', 0, { texto }));
}
