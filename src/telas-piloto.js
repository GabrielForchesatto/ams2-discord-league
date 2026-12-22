// Telas do piloto: Corridas, Classificação e Meu perfil, e as que abrem a partir delas. Só quem clicou vê.
import { carregarLiga, estatisticasPiloto, hojeBrasilia } from './calculo.js';
import { lerConfig, temporadaAtual, proximaEtapa, etapasFeitas, inscritosDaLiga, tabelaDaCorrida } from './mensagens.js';
import { mesDaTemporada } from './acoes.js';
import { regraDoCarro, nomeCarro } from './carros.js';
import { exigir } from './corridas.js';
import { linkDoEvento } from './eventos.js';
import { telaDoPix, estadoDoComprovante } from './pagamento.js';
import { dataEtapa, daquiA, formatoDaEtapa, estado, media, col, bloco, emReais, mesPorExtenso as doMes, pontos } from './formato.js';
import { montar, texto, botao, link, linha, item, lista, md, paginas, recorte, paginaValida, POR_TELA, PRINCIPAL, PERIGO } from './pecas.js';

const ABAS = [['corridas', 'Corridas'], ['tabela', 'Classificação'], ['perfil', 'Meu perfil']];
const menu = (atual) => linha(...ABAS.map(([k, n]) => botao(`l:v:${k}`, n, 2, { disabled: k === atual })));

// Tudo o que as telas usam, lido de uma vez.
export async function contexto(env, discordId) {
  const db = env.DB;
  const [liga, cfg, meu] = await Promise.all([carregarLiga(db), lerConfig(db), db.prepare('SELECT * FROM pilotos WHERE discord_id = ?').bind(discordId).first()]);
  const t = temporadaAtual(liga);
  const mes = mesDaTemporada(t);
  const { results } = t ? await db.prepare('SELECT piloto_id, carro FROM escolhas WHERE temporada_id = ?').bind(t.id).all() : { results: [] };
  return { env, db, liga, cfg, meu, t, mes, carros: new Map(results.map((r) => [r.piloto_id, r.carro])) };
}

export async function telaPiloto(c, nome, arg = null, aviso = null) {
  const fn = { corridas, tabela, perfil, resultado, piloto, sair }[nome] || perfil;
  return fn(c, arg, aviso && { texto: aviso });
}

const carroDe = ({ t, carros }, pilotoId) => {
  const regra = regraDoCarro(t);
  if (regra.tipo === 'fixo') return nomeCarro(regra.carro);
  return regra.tipo === 'livre' && carros.has(pilotoId) ? nomeCarro(carros.get(pilotoId)) : '';
};

// ---------- Corridas ----------
function corridas({ t, cfg }, arg, aviso) {
  if (!t?.etapas.length) {
    return montar(aviso, menu('corridas'), texto(`## Corridas\n${t ? `${md(t.nome)} ainda não tem etapa marcada` : 'Nenhuma temporada aberta'}. O aviso sai em #avisos.`));
  }
  const prox = proximaEtapa(t);
  const pagina = arg == null ? Math.floor((prox ? t.etapas.indexOf(prox) : t.etapas.length - 1) / POR_TELA) : paginaValida(arg, t.etapas.length);
  const hoje = hojeBrasilia().slice(0, 10);
  const formatos = new Set(t.etapas.filter((e) => !e.corridas.length).map(formatoDaEtapa));
  const mesmoFormato = formatos.size === 1;
  return montar(
    aviso, menu('corridas'),
    texto(`## Corridas\n${md(t.nome)}: ${etapasFeitas(t)} de ${t.etapas.length} etapas disputadas`),
    recorte(t.etapas, pagina).map((e) => {
      const titulo = `**Etapa ${e.numero}, ${md(e.pista)}**`;
      if (e.corridas.length) {
        const venceu = e.corridas.map((c) => ({ n: c.numero, nome: c.resultados.find((r) => r.posicao === 1)?.nome || '—' }));
        const quem = venceu.length === 1 ? md(venceu[0].nome) : venceu.map((x) => `${md(x.nome)} na corrida ${x.n}`).join(', ');
        return item(`${titulo}\nVenceu: ${quem}`, botao(`l:res:${e.id}`, 'Ver resultado'));
      }
      if (e.data.slice(0, 10) < hoje) return item(`${titulo}\n${dataEtapa(e.data)}. O resultado ainda não saiu.`);
      const detalhes = [`${dataEtapa(e.data)}, ${daquiA(e.data)}${e === prox ? '. É a próxima.' : ''}`, e.carro && md(e.carro), !mesmoFormato && formatoDaEtapa(e), e.observacao && md(e.observacao)].filter(Boolean);
      const evento = e === prox && linkDoEvento(cfg, e);
      return item([titulo, ...detalhes].join('\n'), evento && link(evento, 'Quero ser avisado'));
    }),
    mesmoFormato && [...formatos][0] ? texto([...formatos][0]) : null,
    paginas('l:v:corridas', pagina, t.etapas.length),
  );
}

function resultado({ liga }, id) {
  const e = liga.temporadas.flatMap((t) => t.etapas).find((x) => x.id === Number(id));
  exigir(e?.corridas.length, 'O resultado dessa etapa não está mais aqui.');
  return montar(
    null,
    texto(`## Etapa ${e.numero}, ${md(e.pista)}`),
    e.corridas.map((c) => texto(`${e.corridas.length > 1 ? `**Corrida ${c.numero}**\n` : ''}${tabelaDaCorrida(c)}`)),
    linha(botao('l:v:corridas', 'Voltar às corridas')),
  );
}

// ---------- Classificação ----------
function minhaPosicao(t, meu) {
  const l = meu && t.classificacao.find((x) => x.piloto_id === meu.id);
  if (!l) return '';
  const frente = t.classificacao[l.posicao - 2], atras = t.classificacao[l.posicao];
  if (!frente) {
    const vantagem = atras ? l.pontos - atras.pontos : 0;
    return `Você lidera, com ${pontos(l.pontos)}${vantagem ? `, ${vantagem} à frente do 2º lugar` : ''}.`;
  }
  const faltam = frente.pontos - l.pontos;
  return `Você está em ${l.posicao}º, com ${pontos(l.pontos)}. ${faltam ? `${faltam === 1 ? 'Falta 1' : `Faltam ${faltam}`} para o ${frente.posicao}º lugar.` : `Empatado em pontos com o ${frente.posicao}º lugar.`}`;
}

function tabela({ liga, t: atual, meu, carros }, arg, aviso) {
  const t = arg ? liga.temporadas.find((x) => x.id === Number(arg)) || atual : atual;
  const comCorrida = liga.temporadas.filter((x) => x.corridas_feitas > 0);
  const outras = comCorrida.some((x) => x.id !== t?.id)
    ? lista('l:temp', 'Ver outra temporada', [...new Set([t, ...comCorrida.reverse()])].map((x) => [x.id, x.nome]), t.id) : null;
  if (!t) return montar(aviso, menu('tabela'), texto('## Classificação\nNenhuma temporada aberta.'));

  if (!t.classificacao.length) {
    const inscritos = inscritosDaLiga(liga);
    const prox = proximaEtapa(t);
    const nomes = inscritos.slice(0, 25).map((p) => `${md(p.nome)}${carros.has(p.id) ? `, de ${nomeCarro(carros.get(p.id))}` : ''}`);
    return montar(
      aviso, menu('tabela'),
      texto(`## Classificação\n${md(t.nome)}. Começa na ${prox ? `etapa ${prox.numero}, ${md(prox.pista)}, ${dataEtapa(prox.data)}` : 'primeira corrida'}.`),
      texto(inscritos.length ? `**Já inscritos: ${inscritos.length}**\n${nomes.join('\n')}${inscritos.length > 25 ? `\ne mais ${inscritos.length - 25}` : ''}` : '**Ninguém se inscreveu ainda.** Seja o primeiro.'),
      !meu && linha(botao('l:inscrever', 'Inscrever-se', PRINCIPAL)),
      outras,
    );
  }

  const linhaDa = (l) => `${col(l.posicao, 3)}${col(l.nome, 14)}${col(l.pontos, 5, true)}${col(l.vitorias, 4, true)}${col(l.podios, 4, true)}${l.piloto_id === meu?.id ? ' você' : ''}`;
  const visiveis = t.classificacao.slice(0, 30);
  const eu = t.classificacao.find((l) => l.piloto_id === meu?.id);
  const linhas = [`${col('#', 3)}${col('Piloto', 14)}${col('Pts', 5, true)}${col('Vit', 4, true)}${col('Pód', 4, true)}`, ...visiveis.map(linhaDa)];
  if (eu && !visiveis.includes(eu)) linhas.push('…', linhaDa(eu));
  const punidos = t.classificacao.filter((l) => l.punicao);
  const outros = t.classificacao.filter((l) => l.piloto_id !== meu?.id).slice(0, 25);
  return montar(
    aviso, menu('tabela'),
    texto(`## Classificação\n${md(t.nome)}: ${t.campeao ? `campeão ${md(t.campeao.nome)}` : `${etapasFeitas(t)} de ${t.etapas.length} etapas disputadas`}`),
    minhaPosicao(t, meu) && texto(minhaPosicao(t, meu)),
    texto(bloco(linhas)),
    punidos.length ? texto(`Punições já descontadas: ${punidos.map((l) => `${md(l.nome)} −${l.punicao}`).join(', ')}`) : null,
    outros.length ? lista('l:pil', 'Ver um piloto', outros.map((l) => [l.piloto_id, `${l.posicao}º ${l.nome}`])) : null,
    outras,
  );
}

// As mais recentes da temporada atual.
const corridasDaTemporada = (e, t, quantas = 6) => e.corridas.filter((c) => c.temporada_id === t?.id).slice(0, quantas).map((c) => {
  const fim = c.estado === 'Finished' ? `${c.posicao}º` : estado(c.estado);
  return `Etapa ${c.etapa}, ${md(c.pista)}, corrida ${c.corrida}: ${fim}, ${pontos(c.pontos)}`;
}).join('\n');

function piloto(c, id, aviso) {
  const { liga, t, meu } = c;
  const p = liga.pilotoPorId.get(Number(id));
  exigir(p, 'Esse piloto não está mais na liga.');
  const e = estatisticasPiloto(liga, p.id);
  const naTemporada = (pid) => t?.classificacao.find((l) => l.piloto_id === pid);
  const comigo = meu && meu.id !== p.id ? estatisticasPiloto(liga, meu.id) : null;
  // Uma tabela por alcance: pontos da temporada e números da liga toda não se misturam.
  const comparar = (titulo, dele, seu, campos) => texto(`**${titulo}**\n${bloco([
    `${col('', 11)}${col(p.nome, 12, true)}${comigo ? col('Você', 8, true) : ''}`,
    ...campos.map(([n, valor]) => `${col(n, 11)}${col(valor(dele), 12, true)}${comigo ? col(valor(seu), 8, true) : ''}`),
  ])}`);
  const num = (k) => (l) => l?.[k] ?? 0;
  const VITORIAS = [['Vitórias', num('vitorias')], ['Pódios', num('podios')], ['Poles', num('poles')]];
  const carro = carroDe(c, p.id);
  const l = naTemporada(p.id);
  const resumo = [l && `${l.posicao}º lugar, ${pontos(l.pontos)}`, carro && `Carro: ${carro}`].filter(Boolean).join('\n');
  return montar(
    aviso,
    texto(`## ${md(p.nome)}${resumo ? `\n${resumo}` : ''}`),
    comparar('Nesta temporada', l, naTemporada(meu?.id), [['Pontos', num('pontos')], ...VITORIAS]),
    e.por_temporada.length > 1 || comigo?.por_temporada.length > 1
      ? comparar('Na liga toda', e.total, comigo?.total, [['Corridas', num('corridas')], ...VITORIAS, ['Títulos', num('titulos')], ['Pos. média', (x) => media(x?.media)]]) : null,
    corridasDaTemporada(e, t) ? texto(`**Corridas nesta temporada**\n${corridasDaTemporada(e, t)}`) : null,
    linha(botao('l:v:tabela', 'Voltar à classificação')),
  );
}

// ---------- Meu perfil ----------
async function perfil(c, _arg, aviso) {
  const { db, liga, t, meu, mes, cfg } = c;
  const regra = regraDoCarro(t?.ativa ? t : null);
  const preco = cfg.pix_valor ? md(emReais(cfg.pix_valor)) : 'a inscrição';
  if (!meu) {
    const passos = [regra.tipo === 'livre' && 'escolha o carro', `pague ${preco} por Pix`, 'espere um ADM confirmar'].filter(Boolean);
    return montar(
      aviso, menu('perfil'),
      texto(`## Você ainda não está inscrito\nPara correr: ${passos.slice(0, -1).join(', ')} e ${passos.at(-1)}.`),
      linha(botao('l:inscrever', 'Inscrever-se', PRINCIPAL)),
    );
  }

  const pago = await db.prepare('SELECT 1 FROM inscricoes WHERE piloto_id = ? AND mes = ?').bind(meu.id, mes).first();
  const comprovante = pago ? null : await estadoDoComprovante(db, meu.id, mes);
  const aberta = !!t?.ativa;
  const comecou = !!t?.corridas_feitas;
  const carro = t?.ativa ? carroDe(c, meu.id) : '';
  const faltaCarro = regra.tipo === 'livre' && !carro;
  const enviado = comprovante === 'enviado';
  const faltaPagar = aberta && !pago && !enviado;

  const l = t?.classificacao.find((x) => x.piloto_id === meu.id);
  const situacao = [
    l && `${l.posicao}º lugar, ${pontos(l.pontos)}`,
    faltaCarro ? 'Carro: **falta escolher**' : carro && `Carro: ${carro}${regra.tipo === 'livre' && !comecou ? ', dá para trocar até a primeira corrida' : ''}`,
    !aberta ? 'Nenhuma temporada aberta. Quando abrir, o aviso sai em #avisos.' : `Pagamento de ${doMes(mes)}: ${pago ? 'confirmado' : enviado ? 'comprovante enviado, esperando um ADM confirmar' : `**falta pagar${cfg.pix_valor ? ` ${preco}` : ''}**${comprovante ? '. Um ADM pediu outro comprovante' : ''}`}`,
    meu.nick && `Nick no AMS2: ${md(meu.nick)}`,
  ].filter(Boolean);
  const e = estatisticasPiloto(liga, meu.id);
  const total = e.total;
  const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  return montar(
    aviso, menu('perfil'),
    texto(`## ${md(meu.nome)}\n${situacao.join('\n')}`),
    corridasDaTemporada(e, t) ? texto(`**Suas corridas nesta temporada**\n${corridasDaTemporada(e, t)}`) : null,
    e.corridas.length ? texto(`**Na liga toda**\n${[conta(total.corridas, 'corrida', 'corridas'), conta(total.vitorias, 'vitória', 'vitórias'), conta(total.podios, 'pódio', 'pódios'), conta(total.poles, 'pole', 'poles'), conta(total.titulos, 'título', 'títulos')].join(', ')}. Posição média: ${media(total.media)}.`) : null,
    // Um botão principal por vez: o próximo passo que falta.
    linha(
      faltaCarro && botao('l:carro', 'Escolher carro', PRINCIPAL),
      faltaPagar && botao('l:pagar', 'Pagar inscrição', faltaCarro ? 2 : PRINCIPAL),
      enviado && botao('l:comp', 'Enviar outro comprovante'),
      regra.tipo === 'livre' && carro && !comecou && botao('l:carro', 'Trocar carro'),
      botao('l:nick', 'Mudar nick'),
    ),
    linha(botao('l:sair', 'Sair da liga', PERIGO)),
  );
}

function sair({ liga, meu }) {
  exigir(meu, 'Você não está inscrito na liga.');
  const n = estatisticasPiloto(liga, meu.id).corridas.length;
  const perde = n ? `${n === 1 ? 'A sua corrida continua' : `As suas ${n} corridas continuam`} na classificação.` : 'A sua inscrição é apagada.';
  return montar(
    null,
    texto(`## Sair da liga?\nVocê perde o cargo Piloto da liga. ${perde} Para voltar, é só se inscrever de novo.`),
    linha(botao('l:v:perfil', 'Continuar inscrito', PRINCIPAL), botao('l:sairx', 'Sair da liga', PERIGO)),
  );
}

export function telaPagar({ db, meu, mes }) {
  exigir(meu, 'Você ainda não está inscrito. Use Inscrever-se, em #liga.');
  return telaDoPix(db, mes, botao('l:comp', 'Enviar comprovante', PRINCIPAL), botao('l:chave', 'Só a chave, para copiar'), botao('l:v:perfil', 'Voltar ao perfil'));
}
