// Recebe cada corrida que o servidor de AMS2 grava (enviada por tools\enviar-resultados.ps1).
// Se houver etapa da liga no mesmo dia, avisa no #adm-liga com botões para o ADM decidir.
import { carregarLiga } from '../../src/calculo.js';
import { ErroDeEntrada, limparCorrida } from '../../src/corridas.js';
import { temporadaAtual, postar } from '../../src/mensagens.js';
import { dataUnix, COR } from '../../src/formato.js';

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });

function chaveConfere(recebida, certa) {
  if (!certa || !recebida || recebida.length !== certa.length) return false;
  let d = 0;
  for (let i = 0; i < certa.length; i++) d |= recebida.charCodeAt(i) ^ certa.charCodeAt(i);
  return d === 0;
}

export async function onRequestPost({ request, env, waitUntil }) {
  const chave = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!chaveConfere(chave.trim(), (env.INGEST_KEY || '').trim())) return json({ erro: 'Chave inválida.' }, 401);
  let corrida;
  try {
    corrida = limparCorrida(await request.json());
  } catch (e) {
    return json({ erro: e instanceof ErroDeEntrada ? e.message : 'Dados inválidos.' }, 400);
  }

  const ja = await env.DB.prepare('SELECT id FROM pendentes WHERE sessao_ts = ?').bind(corrida.sessao_ts).first();
  if (ja) return json({ ok: true, repetida: true, id: ja.id });

  await env.DB.prepare('INSERT INTO pendentes (sessao_ts, inicio, pista, dados) VALUES (?,?,?,?)')
    .bind(corrida.sessao_ts, corrida.inicio, corrida.pista, JSON.stringify(corrida)).run();
  const pend = await env.DB.prepare('SELECT id FROM pendentes WHERE sessao_ts = ?').bind(corrida.sessao_ts).first();

  // Só avisa os ADMs quando a corrida cai no dia de uma etapa; as outras ficam em Corridas recebidas, no painel.
  const liga = await carregarLiga(env.DB);
  const t = temporadaAtual(liga);
  const dia = new Date((corrida.inicio - 3 * 3600) * 1000).toISOString().slice(0, 10);
  const etapa = t?.ativa ? t.etapas.find((e) => e.data.slice(0, 10) === dia) : null;
  if (!etapa) return json({ ok: true, id: pend.id, aviso: false });

  const feitas = etapa.corridas.map((c) => c.numero);
  const sugestao = [1, 2].find((n) => !feitas.includes(n)) || 2;
  const ordem = [...corrida.resultados].sort((a, b) => (a.posicao ?? 999) - (b.posicao ?? 999));
  const pole = corrida.resultados.find((r) => r.posicao_qualy === 1);
  const botoes = [1, 2].map((n) => ({
    type: 2, style: n === sugestao ? 1 : 2, custom_id: `usar:${pend.id}:${etapa.id}:${n}`,
    label: `Corrida ${n} da etapa ${etapa.numero}${feitas.includes(n) ? ' (substitui)' : ''}`,
  }));
  botoes.push({ type: 2, style: 2, custom_id: `descartar:${pend.id}`, label: 'Não é da liga' });

  waitUntil((async () => {
    const msg = await postar(env, 'canal_adm', {
      embeds: [{
        color: COR,
        title: 'Corrida recebida do servidor',
        description: [
          `${dataUnix(corrida.inicio)} · ${corrida.pista || 'pista ?'} · ${corrida.resultados.length} pilotos`,
          `Venceu: ${ordem[0]?.nome || '—'}${pole ? ` · Pole: ${pole.nome}` : ''}`,
        ].join('\n'),
      }],
      components: [{ type: 1, components: botoes }],
    });
    if (msg?.id) await env.DB.prepare('UPDATE pendentes SET mensagem_id = ? WHERE id = ?').bind(msg.id, pend.id).run();
  })().catch((e) => console.error(e)));

  return json({ ok: true, id: pend.id, aviso: true });
}
