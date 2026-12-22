// Grava uma corrida vinda do servidor de AMS2 dentro de uma etapa da liga.

export class ErroDeEntrada extends Error {}
export const exigir = (cond, msg) => { if (!cond) throw new ErroDeEntrada(msg); };
export const texto = (v, max = 200) => (v == null ? '' : String(v).trim().slice(0, max));
export const inteiro = (v) => (v === '' || v == null ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);

// Confere e normaliza a corrida enviada pelo programa do servidor.
export function limparCorrida(corpo) {
  const lista = Array.isArray(corpo?.resultados) ? corpo.resultados : [];
  exigir(lista.length > 0 && lista.length <= 64, 'A corrida não tem resultados.');
  const resultados = lista.map((r) => ({
    steam_id: texto(r.steam_id, 20).replace(/\D/g, ''),
    nome: texto(r.nome, 60) || 'Sem nome',
    posicao: inteiro(r.posicao),
    estado: texto(r.estado, 20) || 'Finished',
    voltas: inteiro(r.voltas),
    tempo_total: inteiro(r.tempo_total),
    melhor_volta: inteiro(r.melhor_volta) || 0,
    posicao_qualy: inteiro(r.posicao_qualy),
    volta_qualy: inteiro(r.volta_qualy),
    veiculo: /^-?\d{1,12}$/.test(String(r.veiculo ?? '')) ? String(r.veiculo) : null,
  })).filter((r) => r.steam_id.length === 17);
  exigir(resultados.length > 0, 'Nenhum piloto com SteamID na corrida.');
  for (const r of resultados) exigir(!Number.isNaN(r.posicao) && !Number.isNaN(r.posicao_qualy), `Posição inválida para ${r.nome}.`);
  const sessao = inteiro(corpo.sessao_ts);
  exigir(sessao > 0, 'Corrida sem horário de início.');
  return { sessao_ts: sessao, inicio: inteiro(corpo.inicio) || sessao, pista: texto(corpo.pista, 80) || null, resultados };
}

// Salva a corrida como corrida 1 ou 2 da etapa. Substitui se já houver.
export async function salvarCorrida(db, etapaId, numero, corrida) {
  exigir(numero === 1 || numero === 2, 'A corrida da noite precisa ser 1 ou 2.');
  const etapa = await db.prepare('SELECT id FROM etapas WHERE id = ?').bind(etapaId).first();
  exigir(etapa, 'Etapa não encontrada.');
  const { resultados } = corrida;

  const marcas = resultados.map(() => '?').join(',');
  const steams = resultados.map((r) => r.steam_id);
  // Inscrito ainda sem corrida é ligado sozinho quando o nome no jogo bate com o nick informado
  // no /inscrever ou, sem nick, com o nome do Discord.
  const conhecidos = new Set((await db.prepare(`SELECT steam_id FROM pilotos WHERE steam_id IN (${marcas})`).bind(...steams).all()).results.map((p) => p.steam_id));
  const novos = resultados.filter((r) => !conhecidos.has(r.steam_id));
  if (novos.length) {
    await db.batch(novos.map((r) => db.prepare(
      `UPDATE pilotos SET steam_id = ? WHERE id = (SELECT id FROM pilotos WHERE steam_id IS NULL AND discord_id IS NOT NULL
         AND (nick = ? COLLATE NOCASE OR (nick IS NULL AND nome = ? COLLATE NOCASE)) ORDER BY nick IS NULL LIMIT 1)`,
    ).bind(r.steam_id, r.nome, r.nome)));
  }
  // Os outros entram com o nome do jogo; os já cadastrados mantêm o nome da liga.
  await db.batch(resultados.map((r) => db.prepare('INSERT OR IGNORE INTO pilotos (nome, steam_id) VALUES (?, ?)').bind(r.nome, r.steam_id)));
  const { results } = await db.prepare(`SELECT id, steam_id, nome, discord_id FROM pilotos WHERE steam_id IN (${marcas})`).bind(...steams).all();
  const ids = new Map(results.map((p) => [p.steam_id, p.id]));
  const semInscricao = results.filter((p) => !p.discord_id).map((p) => p.nome);

  const anterior = await db.prepare('SELECT id FROM corridas WHERE etapa_id = ? AND numero = ?').bind(etapaId, numero).first();
  const lote = [];
  if (anterior) lote.push(db.prepare('DELETE FROM corridas WHERE id = ?').bind(anterior.id));
  lote.push(db.prepare('INSERT INTO corridas (etapa_id, numero, pista, inicio, sessao_ts) VALUES (?,?,?,?,?)')
    .bind(etapaId, numero, corrida.pista, corrida.inicio, corrida.sessao_ts));
  await db.batch(lote);
  const nova = await db.prepare('SELECT id FROM corridas WHERE etapa_id = ? AND numero = ?').bind(etapaId, numero).first();
  await db.batch(resultados.map((r) => db.prepare(
    'INSERT OR REPLACE INTO resultados (corrida_id, piloto_id, posicao, estado, voltas, tempo_total, melhor_volta, posicao_qualy, volta_qualy, veiculo) VALUES (?,?,?,?,?,?,?,?,?,?)',
  ).bind(nova.id, ids.get(r.steam_id), r.posicao, r.estado, r.voltas, r.tempo_total, r.melhor_volta, r.posicao_qualy, r.volta_qualy, r.veiculo)));
  return { corrida_id: nova.id, pilotos: resultados.length, substituiu: !!anterior, sem_inscricao: semInscricao };
}
