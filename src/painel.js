// Painel do ADM: as telas (Etapas, Pilotos, Temporada, Pix) e os formulários que elas abrem.
// Cada tela é uma mensagem com componentes (Components V2), que só quem abriu vê.
// Limites do Discord: 40 componentes por mensagem, 5 campos por formulário, 25 opções por lista.
import { carregarLiga, hojeBrasilia } from './calculo.js';
import { lerConfig, temporadaAtual } from './mensagens.js';
import { temporadaAtiva, mesDaLiga, nomeMes, mesesLivres, formatoPadrao } from './acoes.js';
import { regraDoCarro, nomeCarro, classe as classeDoJogo, temporadaComecou, GRUPOS, classesDoGrupo } from './carros.js';
import { exigir } from './corridas.js';
import { montar, texto, botao, linha, item, md, paginas, recorte, paginaValida, POR_TELA, PRINCIPAL, PERIGO } from './pecas.js';
import { SEM_PERMISSAO_DE_EVENTO } from './eventos.js';
import { dataEtapa, dataUnix, emReais, formatoDaEtapa, mesPorExtenso, pontos as emPontos, CONSUMOS, HORARIOS } from './formato.js';

const TELAS = [['etapas', 'Etapas'], ['pilotos', 'Pilotos'], ['temporada', 'Temporada'], ['pix', 'Pix']];
const menu = (atual) => linha(...TELAS.map(([k, n]) => botao(`a:t:${k}`, n, 2, { disabled: k === atual })));

const contar = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).first()).n;
const SEM_LIGACAO = 'FROM pilotos WHERE steam_id IS NOT NULL AND discord_id IS NULL';
const CORRIDAS_ATUAIS = `SELECT c.id, c.numero, e.numero AS etapa, e.pista, e.id AS etapa_id FROM corridas c
  JOIN etapas e ON e.id = c.etapa_id JOIN temporadas t ON t.id = e.temporada_id WHERE t.ativa = 1`;

// ---------- Telas ----------
export async function tela(env, nome, arg, aviso = null) {
  const fn = { etapas, etapa, recebidas, pilotos, temporada, pix, edicao: edicaoDaTemporada }[nome] || etapas;
  return fn(env, arg, aviso);
}

async function etapas(env, arg, aviso) {
  const db = env.DB;
  const liga = await carregarLiga(db);
  const t = liga.temporadas.find((x) => x.ativa);
  if (!t) {
    return montar(aviso, menu('etapas'), texto('## Etapas\nAs etapas ficam dentro de uma temporada. Crie a primeira para começar.'), linha(botao('a:tn:nova', 'Criar temporada', PRINCIPAL)));
  }
  const { evento_falta: faltaEvento } = await lerConfig(db);
  const recebidasN = await contar(db, "SELECT COUNT(*) AS n FROM pendentes WHERE estado != 'usada'");
  const disputadas = t.etapas.filter((e) => e.corridas.length);
  const lista = [...t.etapas.filter((e) => !e.corridas.length), ...disputadas.reverse()];
  const p = paginaValida(arg, lista.length);
  const hoje = hojeBrasilia().slice(0, 10);
  return montar(
    aviso, menu('etapas'),
    texto(`## Etapas\n**${md(t.nome)}**: ${lista.length ? `${disputadas.length} de ${lista.length} disputadas` : 'nenhuma etapa marcada ainda'}`),
    recorte(lista, p).map((e) => {
      const quando = [`${dataEtapa(e.data)}${e.carro ? `, ${md(e.carro)}` : ''}`, formatoDaEtapa(e)].filter(Boolean).join('\n');
      const cabeca = `**Etapa ${e.numero}: ${md(e.pista)}**\n${quando}`;
      if (e.corridas.length) return item(`${cabeca}\n${e.corridas.length === 1 ? '1 corrida salva' : `${e.corridas.length} corridas salvas`}`, botao(`a:e:${e.id}`, 'Ver resultados'));
      return item(`${cabeca}${e.data.slice(0, 10) < hoje ? '\nSem resultado' : ''}`, botao(`a:f:etapa:${e.id}`, 'Editar etapa'));
    }),
    paginas('a:t:etapas', p, lista.length),
    linha(botao('a:f:etapa:nova', 'Marcar etapa', PRINCIPAL), botao('a:r:0', `Corridas recebidas (${recebidasN})`)),
    faltaEvento ? texto(SEM_PERMISSAO_DE_EVENTO) : null,
  );
}

async function etapa(env, id, aviso) {
  const liga = await carregarLiga(env.DB);
  const e = liga.temporadas.flatMap((t) => t.etapas).find((x) => x.id === Number(id));
  if (!e) return etapas(env, 0, aviso || { texto: 'Essa etapa não existe mais.' });
  const punicoes = e.corridas.flatMap((c) => c.punicoes.map((p) => ({ ...p, corrida: c.numero }))).reverse();
  return montar(
    aviso,
    texto(`## Etapa ${e.numero}: ${md(e.pista)}\n${dataEtapa(e.data)}${e.carro ? `, ${md(e.carro)}` : ''}`),
    e.corridas.length ? null : texto('Nenhuma corrida salva nesta etapa.'),
    e.corridas.map((c) => item(
      `**Corrida ${c.numero}**\n${c.resultados.length} pilotos, venceu ${md(c.resultados.find((r) => r.posicao === 1)?.nome || '—')}`,
      botao(`a:ap:${c.id}`, 'Apagar resultado'),
    )),
    punicoes.length ? texto('### Punições') : null,
    punicoes.slice(0, POR_TELA).map((p) => item(`**${md(p.nome)}** perdeu ${p.pontos} na corrida ${p.corrida}\n${md(p.motivo)}`, botao(`a:tp:${p.id}:${e.id}`, 'Tirar punição'))),
    linha(
      e.corridas.length && botao(`a:f:punir:${e.id}`, 'Aplicar punição', PRINCIPAL),
      botao(`a:f:etapa:${e.id}`, 'Editar etapa'),
      botao('a:t:etapas', 'Voltar para Etapas'),
    ),
  );
}

async function recebidas(env, arg, aviso) {
  const db = env.DB;
  const total = await contar(db, "SELECT COUNT(*) AS n FROM pendentes WHERE estado != 'usada'");
  const p = paginaValida(arg, total);
  const { results } = await db.prepare("SELECT id, inicio, pista, dados FROM pendentes WHERE estado != 'usada' ORDER BY inicio DESC LIMIT ? OFFSET ?").bind(POR_TELA, p * POR_TELA).all();
  return montar(
    aviso,
    texto(`## Corridas recebidas\n${total ? 'Corridas que o servidor mandou e que não estão em nenhuma etapa.' : 'Nenhuma corrida esperando. Elas chegam quando o iniciar-envio.bat está aberto no PC do servidor.'}`),
    results.map((r) => {
      const { resultados } = JSON.parse(r.dados);
      const venceu = resultados.find((x) => x.posicao === 1)?.nome;
      return item(`**${dataUnix(r.inicio)}, ${md(r.pista || 'pista não informada')}**\n${resultados.length} pilotos${venceu ? `, venceu ${md(venceu)}` : ''}`, botao(`a:f:usar:${r.id}`, 'Usar na liga'));
    }),
    paginas('a:r', p, total),
    linha(botao('a:t:etapas', 'Voltar para Etapas')),
  );
}

async function inscritos(db, t) {
  const { results } = await db.prepare(`SELECT p.id, p.nome, p.nick, p.discord_id, i.mes IS NOT NULL AS pago, x.carro FROM pilotos p
    LEFT JOIN inscricoes i ON i.piloto_id = p.id AND i.mes = ? LEFT JOIN escolhas x ON x.piloto_id = p.id AND x.temporada_id = ?
    WHERE p.discord_id IS NOT NULL ORDER BY pago, p.nome COLLATE NOCASE`).bind(await mesDaLiga(db), t?.id ?? 0).all();
  return results;
}

async function pilotos(env, arg, aviso) {
  const db = env.DB;
  const t = await temporadaAtiva(db);
  const livre = regraDoCarro(t).tipo === 'livre';
  const lista = await inscritos(db, t);
  const mes = nomeMes(await mesDaLiga(db));
  const faltam = lista.filter((x) => !x.pago).length;
  const semCarro = livre ? lista.filter((x) => !x.carro).length : 0;
  const carroDe = (x) => (livre ? `${x.carro ? nomeCarro(x.carro) : 'Sem carro escolhido'}\n` : '');
  const p = paginaValida(arg, lista.length);
  const semLigacao = await contar(db, `SELECT COUNT(*) AS n ${SEM_LIGACAO}`);
  const temCorrida = await db.prepare(`${CORRIDAS_ATUAIS} LIMIT 1`).first();
  return montar(
    aviso, menu('pilotos'),
    texto(`## Pilotos\n${lista.length ? `${lista.length - faltam} de ${lista.length} inscritos pagaram ${mes}${semCarro ? `\n${semCarro} ainda sem carro escolhido` : ''}` : 'Ninguém se inscreveu ainda. Os pilotos se inscrevem pelo botão em #liga.'}`),
    recorte(lista, p).map((x) => item(
      `**${md(x.nome)}**${x.nick ? `, no AMS2 ${md(x.nick)}` : ''}\n${carroDe(x)}${x.pago ? `Pagou ${mes}` : `Não pagou ${mes}`}`,
      x.pago ? botao(`a:pg:${x.id}:0:${p}`, 'Desfazer pagamento') : botao(`a:pg:${x.id}:1:${p}`, 'Confirmar pagamento'),
    )),
    paginas('a:t:pilotos', p, lista.length),
    linha(
      faltam > 1 && botao('a:f:pagos:todos', 'Confirmar vários pagamentos', PRINCIPAL),
      temCorrida && botao('a:f:punir:todas', 'Aplicar punição'),
      livre && lista.length > 0 && botao('a:f:carro:atual', 'Mudar carro de um piloto'),
      semLigacao > 0 && lista.length > 0 && botao('a:f:ligar:nick', `Ligar piloto ao nick (${semLigacao})`),
    ),
  );
}

const linhasDaPontuacao = (porPosicao, pole, volta) => [
  `**Pontuação:** ${String(porPosicao).replace(/,\s*/g, ', ')}`, `**Pole:** ${emPontos(Number(pole))}`, `**Volta mais rápida:** ${emPontos(Number(volta))}`,
];

async function temporada(env, _arg, aviso) {
  const db = env.DB;
  const liga = await carregarLiga(db);
  const atual = liga.temporadas.find((t) => t.ativa);
  const outras = liga.temporadas.filter((t) => !t.ativa).reverse().slice(0, 5);
  const c = atual && classeDoJogo(atual.classe);
  // Lista do carro: só para classe com mais de um carro, e muda só antes da primeira corrida.
  let carro = null;
  if (c && c.carros.length > 1) {
    const travado = await temporadaComecou(db, atual.id);
    carro = [
      texto(travado ? `**Carro:** ${atual.carro ? nomeCarro(atual.carro) : 'livre'}. A temporada já tem corrida, então não muda mais.` : '**Carro da temporada**'),
      !travado && linha({
        type: 3, custom_id: `a:car:${atual.id}`,
        options: [['livre', 'Livre: cada piloto escolhe o seu'], ...c.carros.map((x) => [x.id, `Todos de ${x.nome}`])].map(([value, label]) => ({ value, label, default: value === (atual.carro || 'livre') })),
      }),
    ];
  }
  return montar(
    aviso, menu('temporada'),
    texto(`## Temporada${atual ? '' : '\nNenhuma temporada em andamento.'}`),
    atual && item(
      [
        `### ${md(atual.nome)}`, `**Classe:** ${c ? md(c.nome) : 'não definida'}`, c?.carros.length === 1 && `**Carro:** ${c.carros[0].nome}`,
        ...linhasDaPontuacao(atual.pontos, atual.ponto_pole, atual.ponto_volta),
      ].filter(Boolean).join('\n'),
      botao(`a:tn:${atual.id}`, 'Editar temporada'),
    ),
    carro,
    outras.length ? texto('### Outras temporadas') : null,
    outras.map((t) => item(`**${md(t.nome)}**\n${t.campeao ? `Campeão: ${md(t.campeao.nome)}` : 'Sem corridas'}`, botao(`a:ta:${t.id}`, 'Tornar atual'))),
    linha(botao('a:tn:nova', 'Criar temporada', atual ? 2 : PRINCIPAL)),
  );
}

// Criar ou editar temporada por listas. "rascunho" guarda as escolhas entre um clique e outro.
// rascunho = { mes, grupo, classe, carro, pontos, pole, volta }
async function edicaoDaTemporada(env, { alvo, rascunho: r }, aviso) {
  const db = env.DB;
  const t = alvo === 'nova' ? null : await db.prepare('SELECT * FROM temporadas WHERE id = ?').bind(Number(alvo)).first();
  const travada = t ? await temporadaComecou(db, t.id) : false;
  const meses = await mesesLivres(db, t?.id ?? 0);
  if (t?.mes && !meses.includes(t.mes)) meses.unshift(t.mes);
  const c = classeDoJogo(r.classe);
  const escolha = (campo, opcoes, atual, placeholder, desligada = false) => linha({
    type: 3, custom_id: `a:ts:${campo}:${alvo}`, placeholder, disabled: desligada,
    options: opcoes.map(([value, label]) => ({ value: String(value), label: String(label).slice(0, 100), default: String(value) === String(atual) })),
  });
  let carro;
  if (!c) carro = texto('**Carro**\nEscolha a classe primeiro.');
  else if (c.carros.length === 1) carro = texto(`**Carro**\n${c.carros[0].nome}. A classe só tem este carro.`);
  else carro = [texto('**Carro**'), escolha('carro', [['livre', 'Livre: cada piloto escolhe o seu'], ...c.carros.map((x) => [x.id, `Todos de ${x.nome}`])], r.carro || 'livre', 'Carro', travada)];
  return montar(
    aviso,
    texto(`## ${t ? `Editar ${md(t.nome)}` : 'Criar temporada'}${travada ? '\nA temporada já tem corrida: a classe e o carro não mudam mais.' : ''}`),
    texto('**Mês**'), escolha('mes', meses.map((m) => [m, mesPorExtenso(m)]), r.mes, 'Mês'),
    texto('**Tipo de carro**'), escolha('grupo', GRUPOS.map((g) => [g.nome, g.nome]), r.grupo, 'Tipo de carro', travada),
    texto('**Classe**'), escolha('classe', classesDoGrupo(r.grupo).map((x) => [x.chave, x.carros.length === 1 ? x.nome : `${x.nome} (${x.carros.length} carros)`]), r.classe, 'Escolha a classe', travada),
    carro,
    texto(linhasDaPontuacao(r.pontos, r.pole, r.volta).join('\n')),
    linha(botao(`a:tsv:${alvo}`, t ? 'Salvar alterações' : 'Criar temporada', PRINCIPAL), botao(`a:f:pontos:${alvo}`, 'Mudar pontuação'), botao('a:t:temporada', 'Voltar')),
  );
}

async function pix(env, _arg, aviso) {
  const cfg = await lerConfig(env.DB);
  const qr = await env.DB.prepare("SELECT 1 FROM arquivos WHERE nome = 'qrcode_pix'").first();
  if (!cfg.pix_chave) {
    return montar(aviso, menu('pix'), texto('## Pix\nO piloto vê a chave e o QR code em Meu perfil, Pagar inscrição. Falta cadastrar os dados.'), linha(botao('a:f:pix:dados', 'Cadastrar Pix', PRINCIPAL)));
  }
  return montar(
    aviso, menu('pix'), texto('## Pix'),
    item(`**Chave:** ${md(cfg.pix_chave)}\n**Valor do mês:** ${md(emReais(cfg.pix_valor)) || '—'}\n**Recebedor:** ${md(cfg.pix_titular) || '—'}\n**QR code:** ${qr ? 'cadastrado' : 'sem imagem'}`, botao('a:f:pix:dados', 'Editar Pix')),
    linha(botao('a:vp', 'Ver o que o piloto recebe', PRINCIPAL), qr && botao('a:tq', 'Tirar QR code')),
  );
}

// Pergunta antes de apagar: a saída segura vem primeiro.
export const confirmar = (titulo, detalhe, manter, apagar) => montar(
  null, texto(`## ${titulo}\n${detalhe}`),
  linha(botao(manter[0], manter[1], PRINCIPAL), botao(apagar[0], apagar[1], PERIGO)),
);

// ---------- Formulários ----------
const rotulo = (label, description, component) => ({ type: 18, label, ...(description ? { description } : {}), component });
const campo = (custom_id, valor, { required = true, max = 100, longo = false } = {}) => ({
  type: 4, custom_id, style: longo ? 2 : 1, required, max_length: max, ...(valor ? { value: String(valor).slice(0, max) } : {}),
});
const opcao = (value, label, escolhidos = []) => ({ value: String(value), label: String(label).slice(0, 100), default: escolhidos.map(String).includes(String(value)) });
const lista = (custom_id, options, max = 1) => ({ type: 3, custom_id, options, required: true, max_values: max });

// Monta o formulário. "antes" traz o que a pessoa já tinha digitado, quando ela vem do botão Corrigir.
export async function formulario(env, nome, arg, antes = null) {
  const db = env.DB;
  const v = (chave, padrao) => antes?.[chave] ?? padrao;
  const marcado = (chave, padrao) => [v(chave, padrao)].flat().filter((x) => x != null);
  const montarForm = (title, components) => ({ custom_id: `m:${nome}:${arg}`, title: title.slice(0, 45), components });

  if (nome === 'etapa') {
    const t = await temporadaAtiva(db);
    exigir(t, 'Não há temporada atual. Crie uma em Temporada.');
    const e = arg === 'nova' ? null : await db.prepare('SELECT * FROM etapas WHERE id = ?').bind(Number(arg)).first();
    exigir(arg === 'nova' || e, 'Essa etapa não existe mais.');
    const ultima = await db.prepare('SELECT numero, data, pista FROM etapas WHERE temporada_id = ? ORDER BY numero DESC LIMIT 1').bind(t.id).first();
    const hora = (e || ultima)?.data.slice(11, 16) || '21:00';
    const horarios = HORARIOS.includes(hora) ? HORARIOS : [...HORARIOS, hora].sort();
    return montarForm(e ? `Editar etapa ${e.numero}` : `Marcar etapa ${(ultima?.numero || 0) + 1}`, [
      rotulo('Dia', 'Como 15/01/2027', campo('dia', v('dia', e ? paraDigitar(e.data) : semanaSeguinte(ultima?.data)), { max: 12 })),
      rotulo('Horário de Brasília', null, lista('hora', horarios.map((h) => opcao(h, h, marcado('hora', hora))))),
      rotulo('Pista', 'Pode ser parte do nome. Se houver mais de uma, o bot pergunta', campo('pista', v('pista', e?.pista || ultima?.pista), { max: 80 })),
      rotulo('Observação (opcional)', 'Aparece no aviso da etapa', campo('observacao', v('observacao', e?.observacao), { required: false, max: 300, longo: true })),
    ]);
  }

  if (nome === 'formato') {
    const e = await db.prepare('SELECT * FROM etapas WHERE id = ?').bind(Number(arg)).first();
    exigir(e, 'Essa etapa não existe mais.');
    const f = e.prova != null ? e : await formatoPadrao(db, e.temporada_id);
    const consumo = (id, rotuloTexto) => rotulo(rotuloTexto, null, lista(id, CONSUMOS.map((x) => opcao(x, x, marcado(id, f[id])))));
    return montarForm(`Formato da etapa ${e.numero}`, [
      rotulo('Tempo de qualy (minutos)', '0 é sem qualy', campo('qualy', v('qualy', String(f.qualy)), { max: 3 })),
      rotulo('Tempo de prova (minutos)', null, campo('prova', v('prova', String(f.prova)), { max: 3 })),
      consumo('combustivel', 'Consumo de combustível'),
      consumo('pneu', 'Consumo de pneu'),
    ]);
  }

  if (nome === 'pontos') {
    return montarForm('Pontuação da temporada', [
      rotulo('Pontos por posição', 'Do 1º em diante, separados por vírgula', campo('pontos', v('pontos'), { max: 200 })),
      rotulo('Pontos pela pole', null, campo('pole', v('pole'), { max: 2 })),
      rotulo('Pontos pela volta mais rápida', null, campo('volta', v('volta'), { max: 2 })),
    ]);
  }

  if (nome === 'usar') {
    const pend = await db.prepare('SELECT inicio, pista FROM pendentes WHERE id = ?').bind(Number(arg)).first();
    exigir(pend, 'Essa corrida não está mais na lista.');
    const t = temporadaAtual(await carregarLiga(db));
    exigir(t?.ativa && t.etapas.length, 'Marque a etapa antes de usar a corrida.');
    const dia = new Date((pend.inicio - 3 * 3600) * 1000).toISOString().slice(0, 10);
    const recentes = [...t.etapas].reverse().slice(0, 25);
    const sugerida = recentes.find((e) => e.data.slice(0, 10) === dia);
    const numero = sugerida?.corridas.some((c) => c.numero === 1) ? 2 : 1;
    return montarForm('Usar corrida na liga', [
      { type: 10, content: `${dataUnix(pend.inicio)}, ${md(pend.pista || 'pista não informada')}` },
      rotulo('Etapa', null, lista('etapa', recentes.map((e) => opcao(e.id, `Etapa ${e.numero}: ${e.pista}, ${dataEtapa(e.data)}`, marcado('etapa', sugerida?.id))))),
      rotulo('Corrida da noite', 'Se essa corrida já tiver resultado, este entra no lugar', {
        type: 21, custom_id: 'numero', options: [1, 2].map((n) => opcao(n, `Corrida ${n}`, marcado('numero', numero))),
      }),
    ]);
  }

  if (nome === 'punir') {
    const daEtapa = arg === 'todas' ? null : Number(arg);
    const { results: corridas } = await db.prepare(daEtapa
      ? 'SELECT c.id, c.numero, e.numero AS etapa, e.pista FROM corridas c JOIN etapas e ON e.id = c.etapa_id WHERE e.id = ? ORDER BY c.numero DESC'
      : `${CORRIDAS_ATUAIS} ORDER BY e.numero DESC, c.numero DESC LIMIT 25`).bind(...(daEtapa ? [daEtapa] : [])).all();
    exigir(corridas.length, 'Ainda não há corrida salva para punir.');
    const ids = corridas.map((c) => c.id);
    const { results: quemCorreu } = await db.prepare(`SELECT DISTINCT p.id, p.nome FROM pilotos p JOIN resultados r ON r.piloto_id = p.id
      WHERE r.corrida_id IN (${ids.map(() => '?').join(',')}) ORDER BY p.nome COLLATE NOCASE`).bind(...ids).all();
    // Cabem 25 por lista: com mais pilotos, a lista se divide em duas por ordem alfabética.
    const grupos = [quemCorreu.slice(0, 25), quemCorreu.slice(25, 50)].filter((g) => g.length);
    exigir(quemCorreu.length <= 50, 'Muitos pilotos correram na temporada para caber na lista. Abra a etapa em Ver resultados e aplique a punição por lá.');
    const deAte = (g) => `${g[0].nome.slice(0, 12)} até ${g.at(-1).nome.slice(0, 12)}`;
    return montarForm('Aplicar punição', [
      ...grupos.map((g, k) => rotulo(grupos.length > 1 ? `Piloto, de ${deAte(g)}` : 'Piloto', grupos.length > 1 ? 'Escolha em uma das duas listas' : null, {
        ...lista(`piloto${k || ''}`, g.map((p) => opcao(p.id, p.nome, marcado(`piloto${k || ''}`)))), ...(grupos.length > 1 ? { required: false, min_values: 0 } : {}),
      })),
      rotulo('Corrida', null, lista('corrida', corridas.map((c, k) => opcao(c.id, `Etapa ${c.etapa}, corrida ${c.numero}: ${c.pista}`, marcado('corrida', k === 0 ? c.id : null))))),
      rotulo('Pontos descontados', 'De 1 a 100', campo('pontos', v('pontos'), { max: 3 })),
      rotulo('Motivo', 'Aparece para todos em #avisos', campo('motivo', v('motivo'), { max: 200, longo: true })),
    ]);
  }

  if (nome === 'pagos') {
    const faltam = (await inscritos(db, null)).filter((p) => !p.pago);
    const mes = nomeMes(await mesDaLiga(db));
    exigir(faltam.length, `Todos os inscritos já pagaram ${mes}.`);
    // Cada confirmação são três chamadas ao Discord, e o plano grátis da Cloudflare aceita 50 por vez.
    const vis = faltam.slice(0, 15);
    return montarForm(`Pagamentos de ${mes}`, [
      rotulo('Quem pagou', faltam.length > 15 ? 'Os 15 primeiros; os outros aparecem depois destes' : 'Só aparece quem ainda não pagou o mês', lista('pilotos', vis.map((p) => opcao(p.id, p.nome, marcado('pilotos'))), vis.length)),
    ]);
  }

  if (nome === 'ligar') {
    const { results } = await db.prepare(`SELECT id, nome ${SEM_LIGACAO} ORDER BY id DESC LIMIT 25`).all();
    exigir(results.length, 'Todos que correram já estão ligados a um membro do Discord.');
    return montarForm('Ligar piloto ao nick', [
      rotulo('Membro do Discord', null, { type: 5, custom_id: 'membro', required: true, ...(antes?.membro?.length ? { default_values: antes.membro.map((id) => ({ id, type: 'user' })) } : {}) }),
      rotulo('Nick nas corridas', 'Só aparece quem correu sem inscrição', lista('piloto', results.map((p) => opcao(p.id, p.nome, marcado('piloto'))))),
    ]);
  }

  if (nome === 'carro') {
    const t = await temporadaAtiva(db);
    const regra = regraDoCarro(t);
    exigir(regra.tipo === 'livre', 'Nesta temporada o carro não é escolhido pelo piloto.');
    return montarForm('Mudar carro de um piloto', [
      rotulo('Piloto', null, { type: 5, custom_id: 'membro', required: true, ...(antes?.membro?.length ? { default_values: antes.membro.map((id) => ({ id, type: 'user' })) } : {}) }),
      rotulo('Carro na temporada', `Vale para todas as etapas de ${t.nome}`.slice(0, 100), lista('carro', regra.carros.map((c) => opcao(c.id, c.nome, marcado('carro'))))),
    ]);
  }

  if (nome === 'pix') {
    const cfg = await lerConfig(db);
    return montarForm('Pagamento por Pix', [
      rotulo('Chave Pix', 'CPF, CNPJ, e-mail, telefone ou chave aleatória', campo('chave', v('chave', cfg.pix_chave), { max: 140 })),
      rotulo('QR code (opcional)', 'Imagem de até 1 MB. Sem imagem nova, fica a que já está', { type: 19, custom_id: 'qrcode', required: false, min_values: 0, max_values: 1 }),
      rotulo('Valor do mês (opcional)', 'Como R$ 30,00', campo('valor', v('valor', cfg.pix_valor), { required: false, max: 40 })),
      rotulo('Recebedor (opcional)', 'Nome que o piloto vê no banco antes de pagar', campo('recebedor', v('recebedor', cfg.pix_titular), { required: false, max: 80 })),
    ]);
  }

  return exigir(false, 'Esse formulário não existe mais. Abra o painel de novo.');
}

// 2027-01-15T21:00 → 15/01/2027
const paraDigitar = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Sugere a mesma hora, uma semana depois da última etapa, se ainda não passou.
function semanaSeguinte(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  const nova = d.toISOString().slice(0, 16);
  return nova > hojeBrasilia() ? paraDigitar(nova) : '';
}

// Lê o que veio do formulário: { campo: 'texto' } ou { campo: ['id', ...] }.
export function valoresDoFormulario(i) {
  const campos = {};
  for (const c of i.data.components || []) {
    const x = c.component;
    if (x?.custom_id) campos[x.custom_id] = x.values ?? x.value ?? '';
  }
  return campos;
}
