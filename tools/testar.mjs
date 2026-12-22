// Teste local do bot: manda interações assinadas como o Discord faria. Uso: npm.cmd run testar
import { sign, createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'http://127.0.0.1:8788';
const privada = createPrivateKey(JSON.parse(readFileSync(fileURLToPath(new URL('./.chave-teste.json', import.meta.url)), 'utf8')).privada);
const ADM = { user: { id: '111111111111111111', username: 'adm' }, roles: [], permissions: '8', nick: 'ADM Teste' };
const PILOTO = { user: { id: '222222222222222222', username: 'valdir', global_name: 'Valdir' }, roles: [], permissions: '0' };
let falhas = 0;

async function enviar(corpo, assinar = true) {
  const texto = JSON.stringify(corpo);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = assinar ? sign(null, Buffer.from(ts + texto), privada).toString('hex') : '00'.repeat(64);
  const r = await fetch(`${BASE}/discord`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts }, body: texto });
  return { status: r.status, dados: await r.json().catch(() => null) };
}

const cmd = (name, options = [], member = ADM, extra = {}) => enviar({ type: 2, id: '1', token: 'tok', guild_id: '999', channel_id: 'outro', member, ...extra, data: { name, options, ...(extra.data || {}) } });
const op = (name, value) => ({ name, value });

if (process.argv[2] === 'pix') {
  const canal = process.argv[3];
  const anexo = { id: '55', filename: 'qr.png', content_type: 'image/png', size: 5000, url: `${BASE}/_teste-qr.png` };
  const r = await cmd('adm', [{ type: 1, name: 'pix', options: [op('chave', 'teste@exemplo.com'), op('qrcode', '55'), op('valor', 'R$ 30,00'), op('recebedor', 'Fulano de Tal')] }], ADM, { channel_id: canal, data: { resolved: { attachments: { 55: anexo } } } });
  console.log(r.dados?.type === 5 ? 'ok    /adm pix no #adm-liga adia a resposta (ver o log do servidor)' : `FALHA /adm pix · ${JSON.stringify(r.dados)}`);

  process.exit(0);
}
const adm = (sub, options = [], member = ADM) => cmd('adm', [{ type: 1, name: sub, options }], member);

function conferir(nome, cond, detalhe = '') {
  if (!cond) falhas++;
  console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ` · ${detalhe}` : ''}`);
}
const textoDe = (r) => r.dados?.data?.content || r.dados?.data?.embeds?.[0]?.title || '';
// Telas do piloto: clique, formulário e o texto que aparece
const clicar = (custom_id, member, values) => enviar({ type: 3, guild_id: '999', member, token: 'tok', message: { flags: 64 }, data: { custom_id, values } });
const mandar = (custom_id, valores, member) => enviar({ type: 5, guild_id: '999', member, token: 'tok', data: { custom_id, components: Object.entries(valores).map(([id, v]) => ({ type: 18, component: { custom_id: id, ...(Array.isArray(v) ? { values: v } : { value: v }) } })) } });
const verTela = (r) => { const t = []; const ver = (c) => { if (c.type === 10) t.push(c.content); [...(c.components || []), c.accessory].filter(Boolean).forEach(ver); }; (r.dados?.data?.components || []).forEach(ver); return t.join('\n'); };

const ping = await enviar({ type: 1 });
conferir('PING responde', ping.dados?.type === 1);
conferir('assinatura falsa é recusada', (await enviar({ type: 1 }, false)).status === 401);

let r = await adm('configurar');
conferir('/adm configurar adia a resposta', r.dados?.type === 5);

r = await adm('temporada', [op('nome', 'Temporada teste')]);
conferir('/adm temporada', /criada/.test(textoDe(r)), textoDe(r));

r = await adm('etapa', [op('numero', 1), op('data', '18/08/2026'), op('hora', '20:00'), op('pista', 'Cascavel'), op('carro', 'Stock Car')]);
conferir('/adm etapa', /Etapa 1 marcada/.test(textoDe(r)), textoDe(r).split('\n')[0]);
r = await adm('etapa', [op('numero', 2), op('data', '31/02/2026'), op('hora', '20:00'), op('pista', 'X')]);
conferir('/adm etapa recusa data que não existe', /não existe/.test(textoDe(r)), textoDe(r));

r = await adm('temporada', [op('nome', 'Outra')], PILOTO);
conferir('piloto não usa /adm', /Só quem tem o cargo/.test(textoDe(r)));

r = await enviar({ type: 4, guild_id: '999', member: ADM, data: { name: 'adm', options: [{ type: 1, name: 'etapa', options: [{ name: 'pista', value: 'interl', focused: true }] }] } });
conferir('autocompletar pista', r.dados?.data?.choices?.length > 0, r.dados?.data?.choices?.slice(0, 3).map((c) => c.name).join(', '));

const FALCAO = { user: { id: '555555555555555555', username: 'falcao', global_name: 'Falcao' }, roles: [], permissions: '0' };
r = await mandar('l:inscrever', { nick: 'XYZ Falcao ®' }, FALCAO);
conferir('inscrição com outro nick antes da primeira corrida', /Inscrição feita/.test(verTela(r)) && /Nick no AMS2: XYZ Falcao/.test(verTela(r)), verTela(r));
r = await cmd('liga', [], PILOTO);
conferir('/liga abre as telas só para quem pediu', r.dados?.type === 4 && r.dados.data.flags === (64 | (1 << 15)) && /Corridas/.test(verTela(r)), verTela(r).split('\n').slice(0, 3).join(' / '));
r = await cmd('inscrever', [], PILOTO);
conferir('comando antigo indica o /liga', /\/liga/.test(textoDe(r)));

if (process.argv[2] !== 'parte2') console.log(falhas ? `\n${falhas} falha(s) na primeira parte.` : '\nPrimeira parte ok. Rode o envio de resultados e depois: node tools/testar.mjs parte2');
process.exitCode = falhas ? 1 : 0;

if (process.argv[2] === 'parte2') {
  falhas = 0;
  r = await enviar({ type: 4, guild_id: '999', member: ADM, data: { name: 'adm', options: [{ type: 1, name: 'usar', options: [{ name: 'recebida', value: '', focused: true }] }] } });
  const recebidas = r.dados?.data?.choices || [];
  conferir('corridas recebidas aparecem no autocompletar', recebidas.length > 0, recebidas.slice(0, 2).map((c) => c.name).join(' | '));
  const cascavel = recebidas.find((c) => /18\/08.*Cascavel/.test(c.name));
  const spa = recebidas.find((c) => /18\/08.*Spa/.test(c.name));
  // Botão "Corrida 1 da etapa 1" na corrida de Cascavel
  r = await enviar({ type: 3, guild_id: '999', member: ADM, token: 'tok', data: { custom_id: `usar:${cascavel?.value}:1:1` } });
  conferir('botão salva a corrida 1', r.dados?.type === 7 && /Salva como corrida 1/.test(r.dados?.data?.content), r.dados?.data?.content);
  r = await enviar({ type: 3, guild_id: '999', member: ADM, token: 'tok', data: { custom_id: `usar:${cascavel?.value}:1:1` } });
  conferir('segundo clique é recusado', /já foi decidida/.test(textoDe(r)));
  r = await adm('usar', [op('recebida', spa?.value), op('etapa', 1), op('corrida', 2)]);
  conferir('/adm usar salva a corrida 2', /Salva como corrida 2/.test(textoDe(r)), textoDe(r));

  r = await clicar('l:v:perfil', FALCAO);
  conferir('inscrito com nick foi ligado sozinho na importação', /## Falcao/.test(verTela(r)) && /1 vitória,/.test(verTela(r)), verTela(r));

  r = await clicar('l:v:tabela', PILOTO);
  conferir('classificação', /1 de 1 etapas disputadas/.test(verTela(r)) && /# +Piloto +Pts/.test(verTela(r)), verTela(r).split('\n').slice(0, 8).join(' / '));
  r = await clicar('l:v:corridas', PILOTO);
  conferir('corridas mostra quem venceu cada uma', /Venceu: .+ na corrida 1, .+ na corrida 2/.test(verTela(r)), verTela(r));

  r = await clicar('l:v:perfil', PILOTO);
  conferir('perfil sem inscrição diz o que fazer', /ainda não está inscrito/.test(verTela(r)) && /Para correr: pague/.test(verTela(r)), verTela(r));
  r = await mandar('l:inscrever', { nick: 'Valdir' }, PILOTO);
  conferir('inscrição junta as corridas de quem tem o mesmo nome', /## Valdir/.test(verTela(r)) && /2 corridas,/.test(verTela(r)), verTela(r));
  r = await mandar('l:inscrever', { nick: 'Valdir' }, PILOTO);
  conferir('enviar a inscrição de novo não duplica', r.dados?.type === 4 && !/Inscrição feita/.test(verTela(r)));
  const NOVATO = { user: { id: '333333333333333333', username: 'novato', global_name: 'Novato' }, roles: [], permissions: '0' };
  r = await mandar('l:inscrever', { nick: 'Novato AMS' }, NOVATO);
  conferir('nick que ainda não correu é aceito', /Inscrição feita/.test(verTela(r)));
  const SEMNICK = { user: { id: '444444444444444444', username: 'tampinha2', global_name: 'Tampinha' }, roles: [], permissions: '0' };
  r = await mandar('l:inscrever', { nick: 'Tampinha' }, SEMNICK);
  conferir('nome do Discord igual ao do jogo já traz as corridas', /## Tampinha/.test(verTela(r)) && /2 corridas,/.test(verTela(r)), verTela(r));
  r = await adm('pix', [op('chave', 'teste@exemplo.com')]);
  conferir('/adm pix fora do #adm-liga é recusado', /Use esse comando no/.test(textoDe(r)), textoDe(r));
  r = await adm('pago', [op('membro', PILOTO.user.id)]);
  conferir('/adm pago', /paga/.test(textoDe(r)), textoDe(r));

  r = await enviar({ type: 4, guild_id: '999', member: ADM, data: { name: 'adm', options: [{ type: 1, name: 'punir', options: [{ name: 'piloto', value: 'lobo', focused: true }] }] } });
  const lobo = r.dados?.data?.choices?.[0];
  r = await adm('punir', [op('piloto', lobo?.value), op('pontos', 2), op('motivo', 'Contato na largada')]);
  conferir('/adm punir', /Punição/.test(textoDe(r)), textoDe(r).split('\n')[0]);

  r = await clicar('l:pil', PILOTO, [lobo?.value]);
  conferir('ver um piloto compara com quem clicou', /## loboazul/.test(verTela(r)) && /Você/.test(verTela(r)) && /Vitórias +\d+ +\d+/.test(verTela(r)), verTela(r));

  r = await adm('vincular', [op('membro', NOVATO.user.id), op('piloto', lobo?.value)]);
  conferir('/adm vincular junta o inscrito ao piloto das corridas', /ligado às corridas de \*\*loboazul\*\*.*Novato/.test(textoDe(r)), textoDe(r));
  r = await clicar('l:v:perfil', NOVATO);
  conferir('perfil do vinculado mostra as corridas', /## Novato/.test(verTela(r)) && /1 vitória,/.test(verTela(r)), verTela(r));

  r = await clicar('l:sair', SEMNICK);
  conferir('sair mostra que as corridas ficam', /As suas 2 corridas continuam/.test(verTela(r)), verTela(r));
  r = await clicar('l:sairx', SEMNICK);
  conferir('saiu da liga com corridas', /Você saiu da liga/.test(verTela(r)) && /continuam na classificação/.test(verTela(r)), verTela(r));
  r = await clicar('l:v:perfil', SEMNICK);
  conferir('depois de sair, o perfil pede inscrição', /ainda não está inscrito/.test(verTela(r)));
  const SEMCORRIDA = { user: { id: '666666666666666666', username: 'semcorrida', global_name: 'Sem Corrida' }, roles: [], permissions: '0' };
  await mandar('l:inscrever', { nick: 'Sem Corrida' }, SEMCORRIDA);
  r = await clicar('l:sair', SEMCORRIDA);
  conferir('sair sem corridas avisa que a inscrição é apagada', /inscrição é apagada/.test(verTela(r)));
  r = await clicar('l:sairx', SEMCORRIDA);
  conferir('sair da liga sem corridas', /Você saiu/.test(verTela(r)) && !/continuam/.test(verTela(r)));
  r = await clicar('l:sair', SEMCORRIDA);
  conferir('sair de quem não está inscrito', /não está inscrito/.test(textoDe(r)));

  r = await adm('desfazer', [op('etapa', 1), op('corrida', 2)]);
  conferir('/adm desfazer', /apagado/.test(textoDe(r)), textoDe(r));
  r = await clicar('l:v:tabela', PILOTO);
  console.log('\nClassificação depois de desfazer a corrida 2:\n' + verTela(r));
  console.log(falhas ? `\n${falhas} falha(s) na segunda parte.` : '\nSegunda parte ok.');
  process.exitCode = falhas ? 1 : 0;
}
