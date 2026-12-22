// Teste local dos painéis: clica nos botões e envia os formulários como o Discord faria,
// e confere cada mensagem contra os limites do Discord. Roda depois da parte2 do testar.mjs.
import { sign, createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'http://127.0.0.1:8788';
const privada = createPrivateKey(JSON.parse(readFileSync(fileURLToPath(new URL('./.chave-teste.json', import.meta.url)), 'utf8')).privada);
const ADM = { user: { id: '111111111111111111', username: 'adm', global_name: 'ADM' }, roles: [], permissions: '8' };
const pessoa = (id, nome) => ({ user: { id, username: nome.toLowerCase(), global_name: nome }, roles: [], permissions: '0' });
const VALDIR = pessoa('222222222222222222', 'Valdir');
let falhas = 0;

function conferir(nome, cond, detalhe = '') {
  if (!cond) falhas++;
  console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${detalhe && !cond ? ` · ${detalhe}` : ''}`);
}

// Anda por todos os componentes e confere os limites da documentação.
function problemas(data, formulario) {
  const erros = [], ids = new Set();
  let total = 0;
  const V2 = (data.flags || 0) & (1 << 15);
  const ver = (c, pai) => {
    total++;
    if (c.custom_id !== undefined) {
      if (ids.has(c.custom_id)) erros.push(`custom_id repetido: ${c.custom_id}`);
      if (!c.custom_id || c.custom_id.length > 100) erros.push(`custom_id inválido: ${c.custom_id}`);
      ids.add(c.custom_id);
    }
    if (c.type === 1 && (c.components.length < 1 || c.components.length > 5)) erros.push(`linha com ${c.components.length} botões`);
    if (c.type === 2 && (!c.label || c.label.length > 80 || (c.style === 5) !== !!c.url || (c.style === 5) === !!c.custom_id)) erros.push(`botão: ${c.label}`);
    if (c.type === 9 && !c.accessory) erros.push('seção sem botão');
    if (c.type === 10 && (!c.content || c.content.length > 4000)) erros.push('texto vazio ou longo');
    if ([3, 21].includes(c.type)) {
      const max = c.type === 3 ? 25 : 10;
      if (c.options.length < 1 || c.options.length > max) erros.push(`${c.custom_id}: ${c.options.length} opções`);
      if (c.options.filter((o) => o.default).length > (c.max_values || 1)) erros.push(`${c.custom_id}: mais de uma opção marcada`);
      if (new Set(c.options.map((o) => o.value)).size !== c.options.length) erros.push(`${c.custom_id}: opção repetida`);
      if (c.options.some((o) => !o.label || o.label.length > 100)) erros.push(`${c.custom_id}: rótulo inválido`);
      if (c.max_values > c.options.length) erros.push(`${c.custom_id}: max_values`);
    }
    if (c.type === 4 && c.value && c.value.length > c.max_length) erros.push(`${c.custom_id}: valor maior que o limite`);
    if (c.type === 18 && (c.label.length > 45 || (c.description || '').length > 100)) erros.push(`rótulo longo: ${c.label}`);
    if (formulario && pai === null && ![10, 18].includes(c.type)) erros.push(`tipo ${c.type} solto no formulário`);
    for (const f of c.components || []) ver(f, c);
    if (c.component) ver(c.component, c);
    if (c.accessory) ver(c.accessory, c);
  };
  for (const c of data.components || []) ver(c, null);
  if (formulario && (data.title.length > 45 || data.components.length > 5)) erros.push('formulário grande demais');
  if (!formulario && total > 40) erros.push(`${total} componentes`);
  if (V2 && (data.content || data.embeds)) erros.push('content/embeds com Components V2');
  return erros;
}

async function enviar(corpo) {
  const texto = JSON.stringify({ guild_id: '999', token: 'tok', ...corpo });
  const ts = String(Math.floor(Date.now() / 1000));
  const r = await fetch(`${BASE}/discord`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature-Ed25519': sign(null, Buffer.from(ts + texto), privada).toString('hex'), 'X-Signature-Timestamp': ts }, body: texto });
  const d = await r.json();
  if (d.data?.components) {
    const e = problemas(d.data, d.type === 9);
    conferir(`limites do Discord em ${corpo.data.custom_id}`, !e.length, e.join('; '));
  }
  return d;
}
// Clique e envio de dentro de uma tela que só a pessoa vê
const NA_TELA = { message: { flags: 64 } };
const naTela = (custom_id, quem, values) => enviar({ type: 3, member: quem, ...NA_TELA, data: { custom_id, values } });
const mandarNaTela = (custom_id, valores, quem, resolved = {}) => enviar({ type: 5, member: quem, ...NA_TELA, data: { custom_id, resolved,
  components: Object.entries(valores).map(([id, v]) => ({ type: 18, component: { custom_id: id, ...(Array.isArray(v) ? { values: v } : { value: v }) } })) } });
const clicar = (custom_id, quem = ADM, extra = {}) => enviar({ type: 3, member: quem, data: { custom_id, ...extra } });
// valores: texto vira value; lista vira values
const mandar = (custom_id, valores, quem = ADM, resolved = {}) => enviar({ type: 5, member: quem, data: { custom_id, resolved,
  components: Object.entries(valores).map(([id, v]) => ({ type: 18, component: { custom_id: id, ...(Array.isArray(v) ? { values: v } : { value: v }) } })) } });
const tudo = (d) => JSON.stringify(d.data || {});
const achar = (d, label) => { let r = null; const ver = (c) => { if (c.label?.startsWith(label) && c.custom_id) r ??= c.custom_id; [...(c.components || []), c.accessory, c.component].filter(Boolean).forEach(ver); }; (d.data?.components || []).forEach(ver); return r; };
const campoDe = (d, id) => d.data.components.map((c) => c.component).find((c) => c?.custom_id === id);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const ETAPA = { dia: '15/01/2027', hora: ['21:00'], pista: 'Taruma Internacional', observacao: 'Chegar 15 min antes' };
const textoDaTela = (d) => d.data.components[0].components.flatMap((c) => (c.type === 9 ? c.components : [c])).filter((c) => c.type === 10).map((c) => c.content).join('\n');
const idDaEtapa = (d, numero) => d.data.components[0].components.filter((c) => c.accessory).map((c) => [c.components[0].content, c.accessory.custom_id]).find(([t]) => t.includes(`Etapa ${numero}:`))?.[1];
const CHAVE = JSON.parse(readFileSync(fileURLToPath(new URL('./enviar-resultados.config.json', import.meta.url)), 'utf8')).chave;
const ingest = async (corpo) => (await fetch(`${BASE}/api/ingest`, { method: 'POST', headers: { Authorization: `Bearer ${CHAVE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();

// ---------- Acesso ----------
let r = await clicar('a:abrir', VALDIR);
conferir('piloto não abre o painel do ADM', /Só quem tem o cargo/.test(tudo(r)), tudo(r));
r = await mandar('m:pix:dados', { chave: 'x@y.com', valor: '', recebedor: '' }, VALDIR);
conferir('piloto não envia formulário do ADM', /Só quem tem o cargo/.test(tudo(r)), tudo(r));
r = await clicar('a:abrir');
conferir('painel abre só para quem clicou', r.type === 4 && (r.data.flags & 64) && (r.data.flags & (1 << 15)));
conferir('painel abre em Etapas com as 4 telas', ['Etapas', 'Pilotos', 'Temporada', 'Pix'].every((x) => achar(r, x)) && /disputadas/.test(tudo(r)), tudo(r));

// ---------- Etapas ----------
r = await clicar('a:f:etapa:nova');
conferir('Marcar etapa abre o formulário do Discord', r.type === 9 && r.data.title === 'Marcar etapa 2' && r.data.components.length === 4, r.data?.title);
conferir('horário numa lista de 19:30 a 22:00', campoDe(r, 'hora').options.map((o) => o.value).join(' ') === '19:30 20:00 20:30 21:00 21:30 22:00', campoDe(r, 'hora').options.map((o) => o.value).join(' '));
conferir('pista já vem como a da etapa anterior', campoDe(r, 'pista').value === 'Cascavel');
r = await mandar('m:etapa:nova', { ...ETAPA, dia: '31/02/2027' });
conferir('data que não existe é recusada com Corrigir', /Essa data não existe/.test(tudo(r)) && achar(r, 'Corrigir') === 'a:c:etapa:nova');
r = await clicar('a:c:etapa:nova');
conferir('Corrigir traz o que foi digitado', campoDe(r, 'dia').value === '31/02/2027' && campoDe(r, 'observacao').value === 'Chegar 15 min antes' && campoDe(r, 'hora').options.find((o) => o.default)?.value === '21:00');
r = await mandar('m:etapa:nova', { ...ETAPA, pista: 'taru' });
conferir('pista com dois nomes vira lista', /Falta escolher a pista/.test(tudo(r)) && /Taruma Chicane/.test(tudo(r)));
r = await clicar('a:ps:etapa:nova', ADM, { values: ['Taruma Internacional'] });
conferir('escolher a pista marca a etapa com o formato padrão', /Etapa 2 marcada\*\*: Taruma Internacional, sex, 15\/01 às 21:00/.test(tudo(r)) && /Qualy de 10 min, prova de 20 min\. Combustível 3x, pneu 2x/.test(tudo(r)), textoDaTela(r));
const mudarFormato = achar(r, 'Mudar formato');
conferir('depois de marcar aparece Mudar formato', /^a:f:formato:\d+$/.test(mudarFormato || ''), mudarFormato);
r = await clicar(mudarFormato);
conferir('formato vem preenchido, consumo de 1x a 5x', r.data.title === 'Formato da etapa 2' && campoDe(r, 'qualy').value === '10' && campoDe(r, 'pneu').options.find((o) => o.default)?.value === '2x' && campoDe(r, 'combustivel').options.map((o) => o.value).join(' ') === '1x 2x 3x 4x 5x');
r = await mandar(mudarFormato.replace('a:f:', 'm:'), { qualy: '0', prova: '0', combustivel: ['3x'], pneu: ['1x'] });
conferir('prova de 0 minuto é recusada', /Tempo de prova/.test(tudo(r)) && achar(r, 'Corrigir'));
r = await mandar(mudarFormato.replace('a:f:', 'm:'), { qualy: '0', prova: '25', combustivel: ['3x'], pneu: ['1x'] });
conferir('formato alterado', /Etapa 2 alterada/.test(tudo(r)) && /Sem qualy, prova de 25 min\. Combustível 3x, pneu 1x/.test(tudo(r)), textoDaTela(r));
r = await mandar('m:etapa:nova', { ...ETAPA, dia: '22/01/2027', hora: ['20:30'], pista: 'Pista que não existe' });
conferir('pista desconhecida pede confirmação', /Nenhuma do jogo/.test(tudo(r)) && achar(r, 'Usar essa pista'));
r = await clicar('a:pa:nova');
conferir('usar a pista assim mesmo, com o formato da última', /Etapa 3 marcada\*\*: Pista que não existe/.test(tudo(r)) && /Sem qualy, prova de 25 min/.test(tudo(r)), textoDaTela(r));
const idEtapa3 = idDaEtapa(await clicar('a:t:etapas'), 3);
r = await clicar(idEtapa3);
conferir('Editar etapa vem preenchido', r.data.title === 'Editar etapa 3' && campoDe(r, 'dia').value === '22/01/2027' && campoDe(r, 'hora').options.find((o) => o.default)?.value === '20:30' && campoDe(r, 'pista').value === 'Pista que não existe');
r = await mandar(idEtapa3.replace('a:f:', 'm:'), { dia: '29/01', hora: ['20:30'], pista: 'Pista que não existe', observacao: '' });
conferir('editar não pergunta de novo a pista que não mudou, e aceita data sem ano', /Etapa 3 alterada.*29\/01 às 20:30/.test(tudo(r)), textoDaTela(r));
r = await clicar('a:f:etapa:nova');
conferir('a próxima sugere uma semana depois, no mesmo horário', campoDe(r, 'dia').value === '05/02/2027' && campoDe(r, 'hora').options.find((o) => o.default)?.value === '20:30', campoDe(r, 'dia').value);
for (let n = 4; n <= 9; n++) await mandar('m:etapa:nova', { ...ETAPA, dia: `0${n}/02/2027` });
r = await clicar('a:t:etapas');
conferir('com mais de 6 etapas, a lista tem páginas', achar(r, 'Próximos') === 'a:t:etapas:1:prox');
r = await clicar('a:t:etapas:1:prox');
conferir('segunda página mostra a etapa disputada', /Etapa 1: Cascavel/.test(tudo(r)) && achar(r, 'Ver resultados'));
const telaEtapa1 = achar(r, 'Ver resultados');

// ---------- Corridas recebidas ----------
r = await clicar('a:r:0');
const usar = achar(r, 'Usar na liga');
conferir('corridas recebidas em lista', !!usar && /venceu/.test(tudo(r)));
r = await clicar(usar);
conferir('formulário sugere a corrida que falta', campoDe(r, 'numero').options.length === 2);
r = await mandar(usar.replace('a:f:', 'm:'), { etapa: [telaEtapa1.split(':')[2]], numero: '2' });
conferir('usar corrida recebida', /Salva como corrida 2 da etapa 1/.test(tudo(r)), tudo(r).slice(0, 300));
r = await mandar(usar.replace('a:f:', 'm:'), { etapa: [telaEtapa1.split(':')[2]], numero: '2' });
conferir('a mesma corrida não é usada duas vezes', /já foi usada/.test(tudo(r)));

// ---------- Punição ----------
r = await clicar(`a:f:punir:${telaEtapa1.split(':')[2]}`);
const corridaPunir = campoDe(r, 'corrida').options[0].value, quemPunir = campoDe(r, 'piloto').options[0];
conferir('punir pela etapa lista quem correu nela', r.data.title === 'Aplicar punição' && campoDe(r, 'corrida').options.length === 2);
r = await mandar(`m:punir:${telaEtapa1.split(':')[2]}`, { piloto: [quemPunir.value], corrida: [corridaPunir], pontos: 'dois', motivo: 'Contato' });
conferir('pontos inválidos são recusados', /número de 1 a 100/.test(tudo(r)) && achar(r, 'Corrigir'));
r = await mandar(`m:punir:${telaEtapa1.split(':')[2]}`, { piloto: [quemPunir.value], corrida: [corridaPunir], pontos: '2', motivo: 'Contato' });
conferir('punição aplicada', /Punição.*perde 2 pontos/.test(tudo(r)) && achar(r, 'Tirar punição'), tudo(r).slice(0, 300));
r = await clicar(achar(r, 'Tirar punição'));
conferir('punição tirada', /Punição tirada/.test(tudo(r)));

// ---------- Apagar resultado ----------
r = await clicar(telaEtapa1);
const apagar = achar(r, 'Apagar resultado');
r = await clicar(apagar);
conferir('apagar pede confirmação, com a saída segura primeiro', achar(r, 'Manter resultado') === telaEtapa1 && achar(r, 'Apagar resultado') === apagar.replace('a:ap:', 'a:apx:'));
r = await clicar(apagar.replace('a:ap:', 'a:apx:'));
conferir('resultado apagado', /apagado\. A classificação foi refeita/.test(tudo(r)), tudo(r).slice(0, 300));

// ---------- Pilotos ----------
for (let n = 1; n <= 30; n++) await mandar('l:inscrever', { nick: n === 1 ? 'nick *1*' : '' }, pessoa(`7000000000000000${String(n).padStart(2, '0')}`, `Piloto ${String(n).padStart(2, '0')}`));
r = await clicar('a:t:pilotos');
conferir('Pilotos mostra quantos pagaram', /inscritos pagaram/.test(tudo(r)), tudo(r).slice(0, 300));
conferir('asterisco no nick não vira negrito', /nick \\\\\*1\\\\\*/.test(tudo(r)));
const pagar = achar(r, 'Confirmar pagamento');
r = await clicar(pagar);
conferir('confirmar pagamento responde na hora', r.type === 6);
await esperar(400);
r = await clicar(pagar.replace(/:1:0$/, ':0:0'));
conferir('desfazer pagamento', r.type === 6);
await esperar(400);
r = await clicar('a:f:pagos:todos');
conferir('vários pagamentos: só quem falta, até 15', campoDe(r, 'pilotos').options.length === 15 && campoDe(r, 'pilotos').max_values === 15);
const primeiros = campoDe(r, 'pilotos').options.slice(0, 10).map((o) => o.value);
r = await mandar('m:pagos:todos', { pilotos: campoDe(r, 'pilotos').options.slice(0, 10).map((o) => o.value) });
conferir('confirmar 10 de uma vez', r.type === 6);
await esperar(600);
r = await clicar('a:f:pagos:todos');
conferir('quem pagou sai da lista', !campoDe(r, 'pilotos').options.some((o) => primeiros.includes(o.value)));
r = await clicar('a:f:ligar:nick');
const semDono = campoDe(r, 'piloto').options[0];
r = await mandar('m:ligar:nick', { membro: ['700000000000000002'], piloto: [semDono.value] }, ADM, { users: { '700000000000000002': { username: 'p2' } } });
conferir('ligar piloto ao nick', /ligado às corridas/.test(tudo(r)), tudo(r).slice(0, 300));
r = await clicar('a:f:punir:todas');
conferir('punir pela tela Pilotos', r.type === 9, tudo(r).slice(0, 300));

// ---------- Temporada ----------
const lista = (d, campo) => d.data.components[0].components.find((c) => c.components?.[0]?.custom_id?.startsWith(`a:ts:${campo}:`))?.components[0];
const escolhido = (d, campo) => lista(d, campo)?.options.find((o) => o.default)?.value;
r = await clicar('a:t:temporada');
const temporadaVelha = achar(r, 'Editar temporada');
r = await clicar(temporadaVelha);
conferir('editar temporada que já correu: classe e carro travados', /não mudam mais/.test(tudo(r)) && lista(r, 'classe')?.disabled === true && lista(r, 'mes')?.disabled !== true);

r = await clicar('a:tn:nova');
conferir('criar temporada abre por listas, sem formulário', r.type === 7 && !!lista(r, 'mes') && !!lista(r, 'grupo') && !!lista(r, 'classe'));
conferir('as listas cabem no Discord', ['mes', 'grupo', 'classe'].every((k) => lista(r, k).options.length <= 25));
const [mes1, mes2] = lista(r, 'mes').options.map((o) => o.value);
r = await clicar('a:tsv:nova');
conferir('sem classe não salva', /Escolha a classe/.test(tudo(r)));
r = await clicar('a:ts:mes:nova', ADM, { values: [mes2] });
r = await clicar('a:ts:grupo:nova', ADM, { values: ['GT'] });
conferir('tipo GT mostra só classes de GT', lista(r, 'classe').options.some((o) => o.label.startsWith('GT4')) && !lista(r, 'classe').options.some((o) => /Copa/.test(o.label)) && escolhido(r, 'mes') === mes2);
r = await clicar('a:ts:grupo:nova', ADM, { values: ['Brasil e turismo'] });
r = await clicar('a:ts:classe:nova', ADM, { values: ['CopaClassicB'] });
conferir('classe escolhida carrega os carros com Livre', lista(r, 'carro')?.options.length === 7 && escolhido(r, 'carro') === 'livre' && escolhido(r, 'classe') === 'CopaClassicB');
r = await clicar('a:ts:classe:nova', ADM, { values: ['GT4'] });
conferir('classe de outro tipo é recusada', /Escolha a classe na lista/.test(tudo(r)));
r = await clicar('a:f:pontos:nova');
conferir('pontuação vem preenchida', campoDe(r, 'pontos').value === '25,18,15,12,10,8,6,4,2,1');
r = await mandar('m:pontos:nova', { pontos: 'trinta', pole: '2', volta: '0' });
conferir('pontuação errada avisa e não muda', /Pontuação não mudou/.test(tudo(r)) && /25, 18/.test(tudo(r)));
r = await mandar('m:pontos:nova', { pontos: '30, 20,10', pole: '2', volta: '0' });
conferir('pontuação nova aparece na tela', /30, 20, 10/.test(tudo(r)) && /\*\*Pole:\*\* 2 pontos/.test(tudo(r)) && escolhido(r, 'classe') === 'CopaClassicB');
r = await clicar('a:tsv:nova');
conferir('temporada criada sem tirar a atual, que ainda tem etapa', /Copa Classic B, \S+ de 20\d\d\*\* criada\. A Temporada teste continua/.test(tudo(r)), textoDaTela(r));
r = await clicar(achar(r, 'Tornar atual'));
conferir('tornar atual a temporada nova, com os rótulos em negrito', /agora é a temporada atual/.test(textoDaTela(r)) && /\*\*Classe:\*\* Copa Classic B\n\*\*Pontuação:\*\* 30, 20, 10\n\*\*Pole:\*\* 2 pontos\n\*\*Volta mais rápida:\*\* 0 pontos/.test(textoDaTela(r)), textoDaTela(r));
const carroMarcado = (d) => d.data.components[0].components.find((c) => c.components?.[0]?.custom_id?.startsWith('a:car:'))?.components[0].options.find((o) => o.default)?.label;
const listaCarro = r.data.components[0].components.find((c) => c.components?.[0]?.custom_id?.startsWith('a:car:'))?.components[0];
conferir('lista do carro da temporada com Livre e os 6 carros', listaCarro?.options.length === 7 && listaCarro.options[0].default === true);
r = await clicar(listaCarro.custom_id, ADM, { values: ['-1155860123'] });
conferir('todos de Chevette', carroMarcado(r) === 'Todos de Chevrolet Chevette', textoDaTela(r));
r = await clicar(listaCarro.custom_id, ADM, { values: ['livre'] });
conferir('volta para carro livre', /^Livre/.test(carroMarcado(r)));
r = await clicar('a:tn:nova');
conferir('mês já usado sai da lista', !lista(r, 'mes').options.some((o) => o.value === mes2) && escolhido(r, 'mes') === mes1);
conferir('temporada nova já abre no tipo da última', escolhido(r, 'grupo') === 'Brasil e turismo');
await clicar('a:ts:classe:nova', ADM, { values: ['CopaClassicB'] });
r = await clicar('a:tsv:nova');
conferir('a nova vira a atual porque a anterior não tem etapa pela frente', /Copa Classic B, \S+ de 20\d\d\*\* criada\. Ela é a temporada atual/.test(tudo(r)), textoDaTela(r));
const tornarAtual = (d, trecho) => d.data.components[0].components.filter((c) => c.accessory?.custom_id?.startsWith('a:ta:')).find((c) => c.components[0].content.includes(trecho))?.accessory.custom_id;
r = await clicar(tornarAtual(r, 'Copa Classic B'));
conferir('volta para a temporada do mês seguinte', /agora é a temporada atual/.test(tudo(r)));
r = await clicar('a:t:etapas');
conferir('temporada nova começa sem etapas', /nenhuma etapa marcada ainda/.test(tudo(r)));

// ---------- Carro do inscrito ----------
const CHEVETTE = '-1155860123', GOL = '-333355648';
const CHICO = pessoa('810000000000000001', 'Chico'), DORA = pessoa('810000000000000002', 'Dora');
r = await clicar('l:inscrever', CHICO);
conferir('inscrição com carro livre pede o carro', campoDe(r, 'carro')?.options.length === 6 && campoDe(r, 'carro').options.some((o) => o.label === 'Chevrolet Chevette'));
r = await mandar('l:inscrever', { nick: '', carro: [CHEVETTE] }, CHICO);
conferir('inscrição com carro cai no perfil', r.type === 4 && /Inscrição feita/.test(textoDaTela(r)) && /Carro: Chevrolet Chevette, dá para trocar/.test(textoDaTela(r)) && /falta pagar/.test(textoDaTela(r)), textoDaTela(r));
r = await clicar('l:carro', DORA);
conferir('quem não se inscreveu e clica em Escolher carro cai na inscrição', r.data?.title === 'Inscrição na liga' && !!campoDe(r, 'carro'));
r = await mandar('l:inscrever', { nick: 'Dora' }, DORA);
conferir('sem carro, o próximo passo do perfil é escolher', /falta escolher/.test(textoDaTela(r)) && achar(r, 'Escolher carro') === 'l:carro', textoDaTela(r));
r = await naTela('l:v:tabela', DORA);
conferir('antes da primeira corrida, a classificação mostra os inscritos e os carros', r.type === 7 && /Já inscritos: \d+/.test(textoDaTela(r)) && /Chico, de Chevrolet Chevette/.test(textoDaTela(r)) && !achar(r, 'Inscrever-se'), textoDaTela(r));
r = await clicar('l:carro', DORA);
conferir('escolher carro depois', r.data?.title === 'Seu carro na temporada');
r = await mandar('l:carro', { carro: [GOL] }, DORA);
conferir('carro escolhido', /Gol Classic B/.test(tudo(r)), tudo(r));
r = await mandar('l:carro', { carro: ['-1966031044'] }, DORA);
conferir('carro de outra classe é recusado para o piloto', /não é da Copa Classic B/.test(tudo(r)), tudo(r));
r = await mandar('l:carro', { carro: [CHEVETTE] }, DORA);
conferir('antes da primeira corrida dá para trocar', /Chevrolet Chevette/.test(tudo(r)));
r = await clicar('a:t:pilotos');
conferir('Pilotos mostra quem está sem carro', /ainda sem carro escolhido/.test(tudo(r)) && /Sem carro escolhido/.test(tudo(r)));
r = await clicar('a:f:pagos:todos');
conferir('pagamento vale para o mês da temporada', r.data.title === `Pagamentos de ${mes2.split('-').reverse().join('/')}`, r.data?.title);

r = await mandar('m:etapa:nova', { ...ETAPA, dia: `20/${mes2.slice(5)}/${mes2.slice(0, 4)}` });
conferir('aviso da etapa traz a classe', /Copa Classic B, carro livre/.test(tudo(r)), textoDaTela(r));
const inicio = Math.floor(Date.parse(`${mes2}-20T21:30:00-03:00`) / 1000);
const corredor = (n, nome, veiculo) => ({ steam_id: `7656119900000000${n}`, nome, posicao: n, estado: 'Finished', voltas: 10, tempo_total: 900000 + n, melhor_volta: 70000 + n, posicao_qualy: n, volta_qualy: 69000 + n, veiculo });
await ingest({ sessao_ts: inicio - 700, inicio, pista: 'Taruma Internacional', resultados: [corredor(1, 'Chico', CHEVETTE), corredor(2, 'Dora', GOL), corredor(3, 'Piloto 03', Number(GOL)), corredor(4, 'Visitante', GOL)] });
r = await clicar('a:r:0');
const usarNova = achar(r, 'Usar na liga');
r = await clicar(usarNova);
r = await mandar(usarNova.replace('a:f:', 'm:'), { etapa: [campoDe(r, 'etapa').options[0].value], numero: '1' });
conferir('avisa quem correu com outro carro', /Carro diferente:\*\* Dora correu de Gol Classic B, o carro dele é Chevrolet Chevette/.test(tudo(r)), tudo(r).slice(0, 700));
conferir('avisa inscrito sem carro, e não quem é de fora', /Sem carro escolhido:\*\* Piloto 03 \(Gol Classic B\)\./.test(tudo(r)));
r = await clicar('l:carro', DORA);
conferir('depois da primeira corrida o piloto não troca', /já começou/.test(tudo(r)), tudo(r));
r = await mandar('l:carro', { carro: [GOL] }, DORA);
conferir('nem por um formulário que já estava aberto', /já começou/.test(tudo(r)));
r = await clicar('a:f:carro:atual');
conferir('ADM muda o carro de um piloto', campoDe(r, 'carro').options.length === 6);
r = await mandar('m:carro:atual', { membro: [DORA.user.id], carro: [GOL] });
conferir('troca feita pelo ADM', /Dora corre de Gol Classic B/.test(tudo(r)), tudo(r).slice(0, 300));
const ATRASADO = pessoa('810000000000000003', 'Atrasado');
await mandar('l:inscrever', { nick: '', carro: [GOL] }, ATRASADO);
r = await clicar('l:inscrever', ATRASADO);
conferir('quem entra no meio escolhe na inscrição e não troca mais', /Gol Classic B/.test(textoDaTela(r)) && !achar(r, 'Trocar carro') && !achar(r, 'Escolher carro'), textoDaTela(r));
r = await naTela('l:v:tabela', DORA);
conferir('classificação diz a posição e quanto falta', /Você está em 2º, com \d+ pontos\. Faltam \d+ para o 1º lugar\./.test(textoDaTela(r)) && / você/.test(textoDaTela(r)), textoDaTela(r));
r = await naTela('l:v:tabela', CHICO);
conferir('quem lidera vê a vantagem', /Você lidera, com \d+ pontos, \d+ à frente do 2º lugar/.test(textoDaTela(r)), textoDaTela(r));
const quemMais = r.data.components[0].components.flatMap((c) => c.components || []).find((c) => c.custom_id === 'l:pil').options[0].value;
const doOutro = textoDaTela(await naTela('l:pil', CHICO, [quemMais]));
conferir('página do piloto separa a temporada da liga toda', /\*\*Nesta temporada\*\*\n```\n.*Você\nPontos/.test(doOutro) && !/Corridas +\d+ +\d+\nVitórias[^]*Pontos/.test(doOutro), doOutro);
conferir('dá para ver outra temporada', /"l:temp"/.test(tudo(r)));
const outra = r.data.components[0].components.flatMap((c) => c.components || []).find((c) => c.custom_id === 'l:temp').options.find((o) => !o.default);
r = await naTela('l:temp', CHICO, [outra.value]);
conferir('ver a classificação de outra temporada', r.type === 7 && textoDaTela(r).includes(outra.label), textoDaTela(r));

r = await clicar('a:t:temporada');
r = await clicar(tornarAtual(r, 'Temporada teste'));
conferir('tornar atual a temporada anterior', /agora é a temporada atual/.test(tudo(r)));
r = await clicar('l:carro', CHICO);
conferir('temporada sem classe não pede carro', /Não há carro para escolher/.test(textoDaTela(r)));

// ---------- Pix ----------
r = await mandar('m:pix:dados', { chave: 'pix_da_liga@exemplo.com', qrcode: ['55'], valor: '30', recebedor: 'Fulano' }, ADM, { attachments: { 55: { id: '55', content_type: 'image/png', size: 70, url: `${BASE}/_teste-qr.png` } } });
conferir('salvar Pix responde na hora', r.type === 6);
await esperar(500);
r = await clicar('a:t:pix');
conferir('tela mostra chave, valor e QR code', /pix\\\\_da\\\\_liga@exemplo\.com/.test(tudo(r)) && /R\$ 30,00/.test(tudo(r)) && /cadastrado/.test(tudo(r)), tudo(r).slice(0, 400));
r = await mandar('m:pix:dados', { chave: 'outra@exemplo.com', qrcode: ['56'], valor: '', recebedor: '' }, ADM, { attachments: { 56: { id: '56', content_type: 'application/pdf', size: 70, url: `${BASE}/_teste-qr.png` } } });
await esperar(500);
r = await clicar('a:c:pix:dados');
conferir('imagem errada: nada é salvo e Corrigir traz os dados', campoDe(r, 'chave').value === 'outra@exemplo.com' && /pix\\\\_da/.test(tudo(await clicar('a:t:pix'))));
r = await clicar('a:vp');
conferir('ver o que o piloto recebe', r.type === 5 && r.data.flags === 64);
r = await clicar('a:tq');
conferir('tirar QR code pede confirmação', achar(r, 'Manter QR code') === 'a:t:pix');
r = await clicar('a:tqx');
conferir('QR code tirado, chave continua', /sem imagem/.test(tudo(r)) && achar(r, 'Editar Pix'));

// ---------- Painel do piloto ----------
await mandar('m:pix:dados', { chave: 'pix_da_liga@exemplo.com', qrcode: ['55'], valor: '30', recebedor: 'Fulano' }, ADM, { attachments: { 55: { id: '55', content_type: 'image/png', size: 70, url: `${BASE}/_teste-qr.png` } } });
await esperar(600);
const NOVA = pessoa('888888888888888888', 'Nova');
r = await clicar('l:v:perfil', NOVA);
conferir('botão do #liga abre uma tela só para a pessoa', r.type === 4 && (r.data.flags & 64) && /ainda não está inscrito/.test(textoDaTela(r)) && /R\$ 30,00 por Pix/.test(textoDaTela(r)), textoDaTela(r));
r = await naTela('l:v:corridas', NOVA);
conferir('dentro da tela, o clique troca a própria tela', r.type === 7 && /## Corridas/.test(textoDaTela(r)), textoDaTela(r));
conferir('a próxima corrida aparece marcada, com o lembrete', /É a próxima/.test(textoDaTela(r)) && /"url":"https:\/\/discord\.com\/events\/999\//.test(tudo(r)), tudo(r).slice(0, 600));
r = await naTela('l:v:corridas:0:ant', NOVA);
const verResultado = achar(r, 'Ver resultado');
conferir('etapa disputada mostra quem venceu', /Venceu:/.test(textoDaTela(r)) && !!verResultado, textoDaTela(r));
r = await naTela(verResultado, NOVA);
conferir('resultado da etapa com volta para as corridas', /# +Piloto +Melhor +Pts/.test(textoDaTela(r)) && /Volta mais rápida/.test(textoDaTela(r)) && achar(r, 'Voltar às corridas') === 'l:v:corridas', textoDaTela(r));
r = await naTela('l:inscrever', NOVA);
conferir('Inscrever-se abre o formulário já com o nome do Discord', r.type === 9 && r.data.components.length === 1 && campoDe(r, 'nick').value === 'Nova');
r = await mandarNaTela('l:inscrever', { nick: 'NovaRacing' }, NOVA);
conferir('inscrição troca a tela pelo perfil', r.type === 7 && /Inscrição feita/.test(textoDaTela(r)) && /falta pagar R\$ 30,00/.test(textoDaTela(r)) && /NovaRacing/.test(textoDaTela(r)), textoDaTela(r));
conferir('o botão principal é pagar', r.data.components[0].components.flatMap((c) => c.components || []).filter((c) => c.style === 1).map((c) => c.label).join() === 'Pagar inscrição');
r = await clicar('l:inscrever', NOVA);
conferir('quem já é inscrito e clica em Inscrever-se vai para o perfil', r.type === 4 && /já está inscrito/.test(textoDaTela(r)));
r = await naTela('l:nick', NOVA);
conferir('Mudar nick vem preenchido', r.data.title === 'Mudar nick' && campoDe(r, 'nick').value === 'NovaRacing');
r = await mandarNaTela('l:nick', { nick: 'Nova' }, NOVA);
conferir('nick igual ao nome não aparece repetido', /Nick salvo/.test(textoDaTela(r)) && !/Nick no AMS2/.test(textoDaTela(r)), textoDaTela(r));
r = await naTela('l:pagar', NOVA);
conferir('Pagar com QR code troca a tela em seguida', r.type === 6);
r = await naTela('l:chave', NOVA);
conferir('a chave vai sozinha, para copiar', r.data.content === 'pix_da_liga@exemplo.com' && r.data.flags === 64);
r = await naTela('l:comp', NOVA);
conferir('Enviar comprovante pede o arquivo', r.type === 9 && campoDe(r, 'arquivo').type === 19);
const ARQUIVO = { id: '77', content_type: 'image/png', size: 70, url: `${BASE}/_teste-qr.png` };
r = await mandarNaTela('l:comp', { arquivo: ['77'] }, NOVA, { attachments: { 77: { ...ARQUIVO, content_type: 'application/zip' } } });
await esperar(500);
r = await naTela('l:v:perfil', NOVA);
conferir('arquivo de outro tipo não vale como comprovante', /falta pagar/.test(textoDaTela(r)));
r = await mandarNaTela('l:comp', { arquivo: ['77'] }, NOVA, { attachments: { 77: ARQUIVO } });
conferir('comprovante responde na hora', r.type === 6);
await esperar(700);
r = await naTela('l:v:perfil', NOVA);
conferir('perfil mostra que o comprovante espera um ADM', /comprovante enviado, esperando um ADM confirmar/.test(textoDaTela(r)) && !achar(r, 'Pagar inscrição'), textoDaTela(r));
const telaNova = async () => { for (let p = 0; p < 12; p++) { const x = await clicar(`a:t:pilotos:${p}`); const c = x.data.components[0].components.find((k) => k.type === 9 && k.components[0].content.startsWith('**Nova**')); if (c) return c.accessory.custom_id.split(':')[2]; } return null; };
const idNova = await telaNova();
const mesAtual = (await clicar('a:f:pagos:todos')).data.title.match(/(\d\d)\/(\d{4})/);
const mesNova = `${mesAtual[2]}-${mesAtual[1]}`;
r = await clicar(`outro:${idNova}:${mesNova}`, VALDIR);
conferir('piloto não decide comprovante', /Só quem tem o cargo/.test(tudo(r)));
r = await clicar(`outro:${idNova}:${mesNova}`);
conferir('ADM pede outro comprovante', r.type === 7 && /outro comprovante pedido/.test(r.data.content), tudo(r));
r = await naTela('l:v:perfil', NOVA);
conferir('o perfil avisa que é preciso mandar de novo', /Um ADM pediu outro comprovante/.test(textoDaTela(r)) && achar(r, 'Pagar inscrição') === 'l:pagar', textoDaTela(r));
await mandarNaTela('l:comp', { arquivo: ['77'] }, NOVA, { attachments: { 77: ARQUIVO } });
await esperar(700);
r = await clicar(`pago:${idNova}:${mesNova}`);
conferir('ADM confirma o pagamento', r.type === 7 && /pago, confirmado por/.test(r.data.content), tudo(r));
r = await naTela('l:v:perfil', NOVA);
conferir('perfil mostra pago', /confirmado/.test(textoDaTela(r)) && !achar(r, 'Pagar inscrição') && !achar(r, 'Enviar outro'), textoDaTela(r));
r = await clicar(`outro:${idNova}:${mesNova}`);
conferir('depois de pago, não dá para pedir outro', /já está com/.test(tudo(r)));
r = await naTela('l:v:perfil', VALDIR);
conferir('perfil com corridas', /## Valdir/.test(textoDaTela(r)) && /Suas corridas nesta temporada/.test(textoDaTela(r)) && /Na liga toda/.test(textoDaTela(r)), textoDaTela(r));
r = await naTela('l:sair', NOVA);
conferir('Sair pede confirmação, com a saída segura primeiro', achar(r, 'Continuar inscrito') === 'l:v:perfil' && achar(r, 'Sair da liga') === 'l:sairx');
r = await naTela('l:sairx', NOVA);
conferir('saiu da liga', r.type === 7 && /Você saiu/.test(textoDaTela(r)));
r = await clicar('l:historico', NOVA);
conferir('botão antigo indica o #liga', /versão antiga/.test(tudo(r)));

console.log(falhas ? `\n${falhas} falha(s) nos painéis.` : '\nPainéis ok.');
process.exitCode = falhas ? 1 : 0;
