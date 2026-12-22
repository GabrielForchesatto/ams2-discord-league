// O que a liga faz: usado pelos comandos de barra e pelos painéis com botões.
import { discord } from './discord.js';
import { hojeBrasilia, carregarLiga } from './calculo.js';
import { exigir, salvarCorrida } from './corridas.js';
import { lerConfig, temporadaAtual, proximaEtapa, atualizarFixas, publicarCorrida, postar, avisarNoPrivado } from './mensagens.js';
import { sincronizarEventos, linkDoEvento } from './eventos.js';
import { dataEtapa, formatoDaEtapa, mesPorExtenso, CONSUMOS } from './formato.js';
import { classe as classeDoJogo, regraDoCarro, nomeCarro, conferirCarros } from './carros.js';
import { texto as bloco, botao, link, linha, montar, md, PRINCIPAL } from './pecas.js';
import PISTAS from './pistas.json';

export const NOMES_PISTAS = [...new Set(Object.values(PISTAS))].sort((a, b) => a.localeCompare(b));

export const mesAtual = () => hojeBrasilia().slice(0, 7);
export const nomeMes = (mes) => mes.split('-').reverse().join('/');

// O pagamento vale para o mês da temporada atual, não para o dia em que foi confirmado.
export const mesDaTemporada = (t) => (t?.ativa && t.mes) || mesAtual();
export const mesDaLiga = async (db) => mesDaTemporada(await db.prepare('SELECT mes, ativa FROM temporadas WHERE ativa = 1').first());

// Aceita 15/12/2026 21:00, 15/12 21h, 15/12/26 às 21:30. Sem ano, usa a próxima vez que a data cai.
const semAcento = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Procura a pista pelo nome inteiro ou por parte dele, sem ligar para acento e maiúscula.
export function acharPistas(busca) {
  const b = semAcento(busca);
  const igual = NOMES_PISTAS.find((n) => semAcento(n) === b);
  return igual ? [igual] : NOMES_PISTAS.filter((n) => semAcento(n).includes(b));
}

// Meses que ainda não têm temporada, a partir do mês atual. O da própria temporada entra também.
export async function mesesLivres(db, temporadaId = 0) {
  const { results } = await db.prepare('SELECT mes FROM temporadas WHERE mes IS NOT NULL AND id != ?').bind(temporadaId).all();
  const usados = new Set(results.map((r) => r.mes));
  const meses = [];
  for (let k = 0, [a, m] = mesAtual().split('-').map(Number); k < 12; k++, m++) {
    if (m > 12) { m = 1; a++; }
    const v = `${a}-${String(m).padStart(2, '0')}`;
    if (!usados.has(v)) meses.push(v);
  }
  return meses;
}

export function lerDataHora(texto) {
  const m = String(texto).trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?[\s,]*(?:às|as)?\s*(\d{1,2})(?::(\d{2})|h(\d{2})?)$/i);
  exigir(m, 'Escreva o dia e o horário como 15/12/2026 21:00.');
  const dia = Number(m[1]), mes = Number(m[2]), hora = Number(m[4]), min = Number(m[5] || m[6] || 0);
  const doisDigitos = (n) => String(n).padStart(2, '0');
  let ano = m[3] ? Number(m[3]) : Number(hojeBrasilia().slice(0, 4));
  if (ano < 100) ano += 2000;
  if (!m[3] && `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}` < hojeBrasilia().slice(0, 10)) ano += 1;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  exigir(d.getUTCDate() === dia && d.getUTCMonth() === mes - 1, 'Essa data não existe.');
  exigir(hora < 24 && min < 60, 'Esse horário não existe. Use como 21:00.');
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}T${doisDigitos(hora)}:${doisDigitos(min)}`;
}

// ---------- Temporada e etapa ----------
export const temporadaAtiva = (db) => db.prepare('SELECT * FROM temporadas WHERE ativa = 1').first();

// Com classe, o nome sai da classe e do mês. Sem classe (comando de reserva), vale o nome dado.
export async function salvarTemporada(db, { id = null, nome = null, mes = null, classe = null, carro = null, pontos, pole, volta, atual = true }) {
  const antes = id ? await db.prepare('SELECT * FROM temporadas WHERE id = ?').bind(id).first() : null;
  exigir(!id || antes, 'Essa temporada não existe mais.');
  const m = mes || antes?.mes || mesAtual();
  exigir(/^\d{4}-(0[1-9]|1[0-2])$/.test(m), 'Escolha o mês da temporada.');
  const c = classe ? classeDoJogo(classe) : null;
  exigir(!classe || c, 'Escolha uma classe da lista.');
  exigir(!carro || c?.carros.some((x) => x.id === String(carro)), 'Esse carro não é da classe escolhida.');
  // Classe de um carro só já é fixa por si.
  const fixo = carro && c.carros.length > 1 ? String(carro) : null;
  const n = (c ? `${c.nome}, ${mesPorExtenso(m)}` : String(nome || antes?.nome || '').trim()).slice(0, 80);
  exigir(n, 'Dê um nome à temporada.');

  const p = String(pontos || '').replace(/\s/g, '');
  exigir(/^\d+(,\d+)*$/.test(p), 'Escreva os pontos por posição separados por vírgula, como 25,18,15.');
  const numero = (v, rotulo) => {
    exigir(/^\d{1,2}$/.test(String(v).trim()) && Number(v) <= 50, `${rotulo}: use um número de 0 a 50.`);
    return Number(v);
  };
  const pPole = numero(pole, 'Pontos pela pole');
  const pVolta = numero(volta, 'Pontos pela volta mais rápida');

  const igual = c
    ? await db.prepare('SELECT nome FROM temporadas WHERE mes = ? AND id != ?').bind(m, id ?? 0).first()
    : await db.prepare('SELECT nome FROM temporadas WHERE nome = ? COLLATE NOCASE AND id != ?').bind(n, id ?? 0).first();
  exigir(!igual, `Já existe a temporada ${igual?.nome}.`);

  const mudouCarro = !!antes && ((antes.classe || null) !== (c?.chave || null) || (antes.carro || null) !== fixo);
  if (antes) {
    if (mudouCarro) {
      const correu = await db.prepare('SELECT 1 FROM corridas x JOIN etapas e ON e.id = x.etapa_id WHERE e.temporada_id = ? LIMIT 1').bind(id).first();
      exigir(!correu, 'A temporada já tem corrida. A classe e o carro não mudam mais.');
    }
    const mesAntes = antes.mes || mesAtual();
    const daClasse = c ? c.carros.map((x) => x.id) : [];
    const lote = [
      db.prepare('UPDATE temporadas SET nome = ?, mes = ?, classe = ?, carro = ?, pontos = ?, ponto_pole = ?, ponto_volta = ? WHERE id = ?').bind(n, m, c?.chave ?? null, fixo, p, pPole, pVolta, id),
      // Quem tinha escolhido um carro de outra classe escolhe de novo.
      db.prepare(`DELETE FROM escolhas WHERE temporada_id = ?${daClasse.length ? ` AND carro NOT IN (${daClasse.map(() => '?').join(',')})` : ''}`).bind(id, ...daClasse),
    ];
    if (antes.ativa && mesAntes !== m) lote.push(db.prepare('UPDATE OR IGNORE inscricoes SET mes = ? WHERE mes = ?').bind(m, mesAntes));
    await db.batch(lote);
  } else {
    const lote = [db.prepare('INSERT INTO temporadas (nome, mes, classe, carro, pontos, ponto_pole, ponto_volta, ativa) VALUES (?,?,?,?,?,?,?,?)').bind(n, m, c?.chave ?? null, fixo, p, pPole, pVolta, atual ? 1 : 0)];
    if (atual) lote.unshift(db.prepare('UPDATE temporadas SET ativa = 0'));
    await db.batch(lote);
  }
  const t = { nome: n, mes: m, classe: c?.chave ?? null, carro: fixo, pontos: p, ponto_pole: pPole, ponto_volta: pVolta };
  return { nome: n, aviso: avisoDaTemporada(t), avisar: mudouCarro && !!antes.ativa };
}

// Aviso de temporada nova em #avisos. Quem já é da liga cai no próprio perfil, onde escolhe o carro e paga o mês.
export function avisoDaTemporada(t) {
  const regra = regraDoCarro(t);
  const carro = { sem: '', fixo: `Todos correm de ${regra.tipo === 'fixo' ? nomeCarro(regra.carro) : ''}.`, livre: 'Cada piloto escolhe o seu carro, que vale para todas as etapas.' }[regra.tipo];
  return montar(
    null,
    bloco([`## ${md(t.nome)}: inscrições abertas`, carro, `Pontos por posição: ${t.pontos.replace(/,/g, ', ')}. Pole +${t.ponto_pole}, volta mais rápida +${t.ponto_volta}.`].filter(Boolean).join('\n')),
    bloco('Já é da liga? Em Meu perfil você escolhe o carro e paga o mês.'),
    linha(botao('l:inscrever', 'Inscrever-se', PRINCIPAL), botao('l:v:perfil', 'Meu perfil')),
  );
}

// Aviso de etapa marcada ou alterada. O botão de lembrete só entra se o evento do Discord existe.
export function avisoDaEtapa(texto, evento) {
  return montar(null, bloco(texto), linha(botao('l:inscrever', 'Inscrever-se', PRINCIPAL), evento && link(evento, 'Quero ser avisado'), botao('l:v:corridas', 'Corridas')));
}
// O que a etapa nova traz preenchido: o formato da última etapa, ou o padrão da liga.
export async function formatoPadrao(db, temporadaId) {
  const u = await db.prepare('SELECT qualy, prova, combustivel, pneu FROM etapas WHERE prova IS NOT NULL ORDER BY temporada_id = ? DESC, id DESC LIMIT 1').bind(temporadaId).first();
  return u || { qualy: 10, prova: 20, combustivel: '3x', pneu: '2x' };
}

// Com id, altera a etapa; sem id, usa o número dado ou o próximo da temporada.
// Campo que não vem (undefined) fica como estava, ou com o padrão se a etapa é nova.
export async function salvarEtapa(db, dados) {
  const { id = null, numero = null, data, pista } = dados;
  const t = await temporadaAtiva(db);
  exigir(t, 'Não há temporada atual. Crie uma antes de marcar etapas.');
  const antes = id
    ? await db.prepare('SELECT * FROM etapas WHERE id = ?').bind(id).first()
    : numero ? await db.prepare('SELECT * FROM etapas WHERE temporada_id = ? AND numero = ?').bind(t.id, numero).first() : null;
  exigir(!id || antes, 'Essa etapa não existe mais.');
  const base = antes?.prova != null ? antes : { ...(await formatoPadrao(db, t.id)), carro: antes?.carro, observacao: antes?.observacao };
  const valor = (k) => (dados[k] === undefined ? base[k] : dados[k]);
  const limpo = (v, max) => String(v || '').trim().slice(0, max) || null;
  const p = limpo(pista, 80), c = limpo(valor('carro'), 80), o = limpo(valor('observacao'), 300);
  exigir(p, 'Escolha a pista.');
  const minutos = (v, min, max, rotulo) => {
    const x = Number(v);
    exigir(String(v).trim() !== '' && Number.isInteger(x) && x >= min && x <= max, `${rotulo}: use de ${min} a ${max} minutos.`);
    return x;
  };
  const f = {
    qualy: minutos(valor('qualy'), 0, 120, 'Tempo de qualy'), prova: minutos(valor('prova'), 1, 600, 'Tempo de prova'),
    combustivel: valor('combustivel'), pneu: valor('pneu'),
  };
  exigir(CONSUMOS.includes(f.combustivel) && CONSUMOS.includes(f.pneu), 'Escolha o consumo de combustível e de pneu na lista.');
  const campos = [data, p, c, o, f.qualy, f.prova, f.combustivel, f.pneu];
  let n = antes?.numero ?? numero;
  if (antes) {
    await db.prepare('UPDATE etapas SET data = ?, pista = ?, carro = ?, observacao = ?, qualy = ?, prova = ?, combustivel = ?, pneu = ? WHERE id = ?').bind(...campos, antes.id).run();
  } else {
    n = n ?? (await db.prepare('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM etapas WHERE temporada_id = ?').bind(t.id).first()).n;
    await db.prepare('INSERT INTO etapas (data, pista, carro, observacao, qualy, prova, combustivel, pneu, temporada_id, numero) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(...campos, t.id, n).run();
  }
  const regra = regraDoCarro(t).texto;
  const id_ = antes?.id ?? (await db.prepare('SELECT id FROM etapas WHERE temporada_id = ? AND numero = ?').bind(t.id, n).first()).id;
  const texto = [`**Etapa ${n} ${antes ? 'alterada' : 'marcada'}**: ${p}, ${dataEtapa(data)}${c ? `, ${c}` : ''}.`, regra && `${regra}.`, formatoDaEtapa(f), o].filter(Boolean).join('\n');
  return { texto, id: id_, numero: n };
}

// ---------- Corridas e punições ----------
// Apaga o resultado; a corrida volta para a lista de recebidas.
export async function apagarCorrida(db, corridaId) {
  await db.batch([
    db.prepare("UPDATE pendentes SET estado = 'pendente', corrida_id = NULL WHERE corrida_id = ?").bind(corridaId),
    db.prepare('DELETE FROM corridas WHERE id = ?').bind(corridaId),
  ]);
}

export async function aplicarPunicao(db, { pilotoId, corridaId, pontos, motivo }) {
  const p = await db.prepare('SELECT nome FROM pilotos WHERE id = ?').bind(pilotoId).first();
  exigir(p, 'Esse piloto não está mais no cadastro.');
  const c = await db.prepare('SELECT c.numero, e.numero AS etapa, e.pista FROM corridas c JOIN etapas e ON e.id = c.etapa_id WHERE c.id = ?').bind(corridaId).first();
  exigir(c, 'Essa corrida não existe mais.');
  const n = Number(pontos);
  exigir(Number.isInteger(n) && n >= 1 && n <= 100, 'Pontos descontados: use um número de 1 a 100.');
  const m = String(motivo || '').trim().slice(0, 200);
  exigir(m, 'Escreva o motivo da punição.');
  await db.prepare('INSERT INTO punicoes (corrida_id, piloto_id, pontos, motivo) VALUES (?,?,?,?)').bind(corridaId, pilotoId, n, m).run();
  return `**Punição**: ${p.nome} perde ${n} ${n === 1 ? 'ponto' : 'pontos'} na etapa ${c.etapa} (${c.pista}), corrida ${c.numero}. Motivo: ${m}`;
}

// Usa uma corrida recebida do servidor na etapa e publica o resultado.
export async function usarCorridaRecebida(context, autorId, pend, etapa, numero, editarAviso) {
  const { env } = context;
  const r = await salvarCorrida(env.DB, etapa.id, numero, JSON.parse(pend.dados));
  await env.DB.prepare("UPDATE pendentes SET estado = 'usada', corrida_id = ? WHERE id = ?").bind(r.corrida_id, pend.id).run();
  let texto = `Salva como corrida ${numero} da etapa ${etapa.numero} (${etapa.pista}) por <@${autorId}>: ${r.pilotos} pilotos${r.substituiu ? ', no lugar do resultado anterior' : ''}. Resultado em #avisos.`;
  if (r.sem_inscricao.length) texto += `\nSem inscrição no Discord: ${r.sem_inscricao.join(', ')}. Se algum for da liga, ligue em Pilotos, no painel.`;
  const carros = await conferirCarros(env.DB, r.corrida_id);
  if (carros) texto += `\n${carros}`;
  texto = texto.slice(0, 1900);
  context.waitUntil((async () => {
    if (editarAviso && pend.mensagem_id) {
      const cfg = await lerConfig(env.DB);
      await discord(env, 'PATCH', `/channels/${cfg.canal_adm}/messages/${pend.mensagem_id}`, { content: texto, components: [], allowed_mentions: { parse: [] } }).catch(() => {});
    }
    await publicarCorrida(env, r.corrida_id);
  })().catch((e) => console.error(e)));
  return texto;
}

// ---------- Pilotos ----------
// Marca ou desmarca o mês, dá ou tira o cargo e avisa no privado quem acabou de ter o pagamento confirmado.
// Devolve os nomes em que o cargo falhou.
export async function marcarPagamento(context, guildId, pilotos, pago, mes) {
  const { env } = context;
  const feito = await env.DB.batch(pilotos.map((p) => (pago
    ? env.DB.prepare('INSERT OR IGNORE INTO inscricoes (piloto_id, mes) VALUES (?, ?)').bind(p.id, mes)
    : env.DB.prepare('DELETE FROM inscricoes WHERE piloto_id = ? AND mes = ?').bind(p.id, mes))));
  await env.DB.batch(pilotos.map((p) => env.DB.prepare('DELETE FROM comprovantes WHERE piloto_id = ? AND mes = ?').bind(p.id, mes)));
  const cfg = await lerConfig(env.DB);
  const semCargo = [];
  if (cfg.cargo_piloto) {
    for (const p of pilotos) {
      try {
        await discord(env, pago ? 'PUT' : 'DELETE', `/guilds/${guildId}/members/${p.discord_id}/roles/${cfg.cargo_piloto}`);
      } catch (e) {
        console.warn('Cargo:', e.message);
        semCargo.push(p.nome);
      }
    }
  }
  const novos = pago ? pilotos.filter((_, k) => feito[k].meta?.changes) : [];
  if (novos.length) {
    context.waitUntil((async () => {
      const prox = proximaEtapa(temporadaAtual(await carregarLiga(env.DB)));
      const proxima = prox ? `\nPróxima corrida: ${prox.pista}, ${dataEtapa(prox.data)}.` : '';
      for (const p of novos) {
        await avisarNoPrivado(env, p.discord_id, { content: `Pagamento de ${mesPorExtenso(mes)} confirmado. Você está na liga${semCargo.includes(p.nome) ? '' : ' e ganhou o cargo Piloto da liga'}.${proxima}${cfg.canal_liga ? `\nCorridas e classificação: <#${cfg.canal_liga}>` : ''}` });
      }
    })().catch((e) => console.error(e)));
  }
  return semCargo;
}
export const avisoSemCargo = (nomes) => (nomes.length
  ? ` Não consegui mudar o cargo de ${nomes.join(', ')}: em Configurações do servidor, Cargos, o cargo do bot precisa ficar acima de Piloto da liga.`
  : '');

const correuComNick = (db, nick) => db.prepare('SELECT * FROM pilotos WHERE discord_id IS NULL AND steam_id IS NOT NULL AND nome = ? COLLATE NOCASE LIMIT 1').bind(nick).first();

// Inscreve o membro, ou troca o nick de quem já está inscrito.
export async function inscrever(db, discordId, apelido, nickDigitado) {
  // O nick do AMS2 é texto livre: serve para o bot reconhecer o piloto nos resultados do servidor.
  const digitado = String(nickDigitado || '').trim().slice(0, 60);
  const meu = await db.prepare('SELECT * FROM pilotos WHERE discord_id = ?').bind(discordId).first();
  const nome = meu?.nome || apelido;
  // Igual ao nome da liga não precisa ficar guardado.
  const nick = digitado && digitado.toLowerCase() !== nome.toLowerCase() ? digitado : null;
  // Se alguém com esse nick já correu numa etapa antes de se inscrever, junta as corridas.
  const jaCorreu = meu?.steam_id || (meu && !digitado) ? null : await correuComNick(db, nick || nome);
  if (jaCorreu) await ligarMembro(db, discordId, jaCorreu, nome);
  else if (!meu) await db.prepare('INSERT INTO pilotos (nome, discord_id) VALUES (?, ?)').bind(apelido, discordId).run();
  if (digitado) await db.prepare('UPDATE pilotos SET nick = ? WHERE discord_id = ?').bind(nick, discordId).run();
  return { novo: !meu, nome };
}
// Liga um membro do Discord ao piloto das corridas. Se o membro já tinha um cadastro,
// junta os dois (corridas, punições e pagamentos) e fica o nome do Discord.
export async function ligarMembro(db, discordId, alvo, nome) {
  exigir(!alvo.discord_id || alvo.discord_id === discordId, `${alvo.nome} já está ligado a outra conta do Discord. Fale com um ADM.`);
  const meu = await db.prepare('SELECT * FROM pilotos WHERE discord_id = ?').bind(discordId).first();
  if (meu && meu.id !== alvo.id) {
    exigir(!meu.steam_id || !alvo.steam_id, `<@${discordId}> já está ligado a outro piloto das corridas (${meu.nome}). Fale com um ADM.`);
    await db.batch([
      db.prepare('UPDATE OR IGNORE resultados SET piloto_id = ? WHERE piloto_id = ?').bind(alvo.id, meu.id),
      db.prepare('UPDATE punicoes SET piloto_id = ? WHERE piloto_id = ?').bind(alvo.id, meu.id),
      db.prepare('UPDATE OR IGNORE inscricoes SET piloto_id = ? WHERE piloto_id = ?').bind(alvo.id, meu.id),
      db.prepare('DELETE FROM resultados WHERE piloto_id = ?').bind(meu.id),
      db.prepare('UPDATE OR IGNORE escolhas SET piloto_id = ? WHERE piloto_id = ?').bind(alvo.id, meu.id),
      db.prepare('UPDATE OR IGNORE comprovantes SET piloto_id = ? WHERE piloto_id = ?').bind(alvo.id, meu.id),
      db.prepare('DELETE FROM inscricoes WHERE piloto_id = ?').bind(meu.id),
      db.prepare('DELETE FROM comprovantes WHERE piloto_id = ?').bind(meu.id),
      db.prepare('DELETE FROM escolhas WHERE piloto_id = ?').bind(meu.id),
      db.prepare('DELETE FROM pilotos WHERE id = ?').bind(meu.id),
    ]);
  }
  const outro = meu && meu.id !== alvo.id ? meu : null;
  await db.prepare('UPDATE pilotos SET discord_id = ?, nome = ?, steam_id = COALESCE(steam_id, ?), nick = COALESCE(nick, ?) WHERE id = ?')
    .bind(discordId, nome, outro?.steam_id ?? null, outro?.nick ?? null, alvo.id).run();
  return { ...alvo, nome, discord_id: discordId };
}

// Posta um aviso e deixa a mensagem do #liga em dia, sem segurar a resposta de quem clicou.
export function publicarDepois(context, canal, conteudo) {
  context.waitUntil((async () => {
    if (canal) await postar(context.env, canal, typeof conteudo === 'string' ? { content: conteudo } : conteudo).catch((e) => console.error(e));
    await atualizarFixas(context.env);
  })().catch((e) => console.error(e)));
}

// Etapa ou temporada mudou: primeiro o evento do Discord, para o aviso já sair com o botão de lembrete.
export function publicarMudanca(context, { etapa = null, temporada = null } = {}) {
  const { env } = context;
  context.waitUntil((async () => {
    await sincronizarEventos(env).catch((e) => console.error(e));
    if (etapa) {
      const e = await env.DB.prepare('SELECT evento_id FROM etapas WHERE id = ?').bind(etapa.id).first();
      await postar(env, 'canal_avisos', avisoDaEtapa(etapa.texto, linkDoEvento(await lerConfig(env.DB), e))).catch((x) => console.error(x));
    }
    if (temporada) await postar(env, 'canal_avisos', temporada).catch((x) => console.error(x));
    await atualizarFixas(env);
  })().catch((e) => console.error(e)));
}