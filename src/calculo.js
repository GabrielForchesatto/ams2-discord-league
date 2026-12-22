// Carrega a liga inteira do banco e calcula pontos, classificação e estatísticas.
// A liga é pequena (dezenas de pilotos, poucas temporadas), então cabe tudo em memória.

export async function carregarLiga(db) {
  const [temporadas, etapas, corridas, resultados, punicoes, pilotos] = (await db.batch([
    db.prepare('SELECT * FROM temporadas ORDER BY id'),
    db.prepare('SELECT * FROM etapas ORDER BY temporada_id, numero'),
    db.prepare('SELECT * FROM corridas ORDER BY etapa_id, numero'),
    db.prepare('SELECT * FROM resultados'),
    db.prepare('SELECT * FROM punicoes ORDER BY id'),
    db.prepare('SELECT id, nome, numero, steam_id, discord_id FROM pilotos ORDER BY nome COLLATE NOCASE'),
  ])).map((r) => r.results);

  const pilotoPorId = new Map(pilotos.map((p) => [p.id, p]));
  const tempPorId = new Map(temporadas.map((t) => [t.id, { ...t, etapas: [] }]));
  const etapaPorId = new Map();
  for (const e of etapas) {
    const etapa = { ...e, corridas: [] };
    etapaPorId.set(e.id, etapa);
    tempPorId.get(e.temporada_id)?.etapas.push(etapa);
  }
  const corridaPorId = new Map();
  for (const c of corridas) {
    const corrida = { ...c, resultados: [], punicoes: [] };
    corridaPorId.set(c.id, corrida);
    etapaPorId.get(c.etapa_id)?.corridas.push(corrida);
  }
  for (const r of resultados) corridaPorId.get(r.corrida_id)?.resultados.push({ ...r });
  for (const p of punicoes) corridaPorId.get(p.corrida_id)?.punicoes.push(p);

  const liga = { temporadas: [...tempPorId.values()], pilotoPorId, corridaPorId };
  for (const t of liga.temporadas) pontuarTemporada(t, pilotoPorId);
  return liga;
}

function tabelaPontos(t) {
  return String(t.pontos || '').split(',').map((n) => parseInt(n, 10) || 0);
}

function terminou(r) {
  return r.estado === 'Finished' && r.posicao != null;
}

function pontuarTemporada(t, pilotoPorId) {
  const tabela = tabelaPontos(t);
  const linhas = new Map();
  const linha = (pid) => {
    if (!linhas.has(pid)) {
      const p = pilotoPorId.get(pid) || { id: pid, nome: '—' };
      linhas.set(pid, {
        piloto_id: pid, nome: p.nome, numero: p.numero ?? null,
        pontos: 0, punicao: 0, corridas: 0, vitorias: 0, podios: 0, poles: 0,
        voltas_rapidas: 0, terminadas: 0, soma_pos: 0, por_etapa: {},
      });
    }
    return linhas.get(pid);
  };

  for (const etapa of t.etapas) {
    for (const c of etapa.corridas) {
      const validas = c.resultados.filter((r) => terminou(r) && r.melhor_volta > 0);
      const recorde = validas.length ? Math.min(...validas.map((r) => r.melhor_volta)) : null;
      c.resultados.sort((a, b) => (a.posicao ?? 999) - (b.posicao ?? 999));
      for (const r of c.resultados) {
        const p = pilotoPorId.get(r.piloto_id);
        r.nome = p?.nome ?? '—';
        r.numero = p?.numero ?? null;
        r.volta_rapida = recorde != null && terminou(r) && r.melhor_volta === recorde;
        r.pole = r.posicao_qualy === 1;
        let pts = 0;
        if (terminou(r)) pts += tabela[r.posicao - 1] || 0;
        if (r.pole) pts += t.ponto_pole;
        if (r.volta_rapida) pts += t.ponto_volta;
        r.pontos = pts;

        const l = linha(r.piloto_id);
        l.pontos += pts;
        if (r.posicao != null) l.corridas += 1;
        if (terminou(r)) {
          l.terminadas += 1;
          l.soma_pos += r.posicao;
          if (r.posicao === 1) l.vitorias += 1;
          if (r.posicao <= 3) l.podios += 1;
        }
        if (r.pole) l.poles += 1;
        if (r.volta_rapida) l.voltas_rapidas += 1;
        l.por_etapa[etapa.id] = (l.por_etapa[etapa.id] || 0) + pts;
      }
      for (const pu of c.punicoes) {
        const l = linha(pu.piloto_id);
        l.punicao += pu.pontos;
        l.pontos -= pu.pontos;
        l.por_etapa[etapa.id] = (l.por_etapa[etapa.id] || 0) - pu.pontos;
        pu.nome = pilotoPorId.get(pu.piloto_id)?.nome ?? '—';
      }
    }
  }

  const classificacao = [...linhas.values()]
    .map((l) => ({ ...l, media: l.terminadas ? l.soma_pos / l.terminadas : null }))
    .sort((a, b) => b.pontos - a.pontos || b.vitorias - a.vitorias || b.podios - a.podios
      || (a.media ?? 99) - (b.media ?? 99) || a.nome.localeCompare(b.nome));
  classificacao.forEach((l, i) => { l.posicao = i + 1; delete l.soma_pos; });
  t.classificacao = classificacao;
  t.corridas_feitas = t.etapas.reduce((n, e) => n + e.corridas.length, 0);
  t.encerrada = !t.ativa && t.corridas_feitas > 0;
  t.campeao = t.encerrada && classificacao[0] ? { piloto_id: classificacao[0].piloto_id, nome: classificacao[0].nome } : null;
}

export function resumoTemporada(t) {
  return {
    id: t.id, nome: t.nome, ativa: !!t.ativa, encerrada: t.encerrada,
    etapas: t.etapas.length, corridas: t.corridas_feitas,
    etapas_feitas: t.etapas.filter((e) => e.corridas.length).length,
    campeao: t.campeao, lider: t.classificacao[0] ? { piloto_id: t.classificacao[0].piloto_id, nome: t.classificacao[0].nome, pontos: t.classificacao[0].pontos } : null,
  };
}

// Estatísticas de um piloto em toda a história da liga.
export function estatisticasPiloto(liga, pilotoId) {
  const total = { corridas: 0, vitorias: 0, podios: 0, poles: 0, voltas_rapidas: 0, terminadas: 0, titulos: 0, pontos: 0, soma: 0 };
  const porTemporada = [];
  const corridas = [];
  for (const t of liga.temporadas) {
    const l = t.classificacao.find((x) => x.piloto_id === pilotoId);
    if (!l) continue;
    porTemporada.push({
      temporada_id: t.id, temporada: t.nome, ativa: !!t.ativa, posicao: l.posicao, de: t.classificacao.length,
      pontos: l.pontos, corridas: l.corridas, vitorias: l.vitorias, podios: l.podios, poles: l.poles,
      media: l.media, campeao: t.campeao?.piloto_id === pilotoId,
    });
    for (const k of ['corridas', 'vitorias', 'podios', 'poles', 'voltas_rapidas', 'terminadas', 'pontos']) total[k] += l[k];
    if (l.media != null) total.soma += l.media * l.terminadas;
    if (t.campeao?.piloto_id === pilotoId) total.titulos += 1;
    for (const e of t.etapas) {
      for (const c of e.corridas) {
        const r = c.resultados.find((x) => x.piloto_id === pilotoId);
        if (!r) continue;
        corridas.push({
          temporada_id: t.id, temporada: t.nome, etapa: e.numero, etapa_id: e.id, data: e.data,
          pista: c.pista || e.pista, corrida: c.numero, posicao: r.posicao, estado: r.estado,
          posicao_qualy: r.posicao_qualy, melhor_volta: r.melhor_volta, pontos: r.pontos,
          volta_rapida: r.volta_rapida, de: c.resultados.length,
        });
      }
    }
  }
  total.media = total.terminadas ? total.soma / total.terminadas : null;
  delete total.soma;
  corridas.sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.corrida - a.corrida);
  return { total, por_temporada: porTemporada.reverse(), corridas };
}

export function hojeBrasilia() {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}
