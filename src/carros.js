// Classes e carros do jogo, e a regra de carro de cada temporada.
import CARROS from './carros.json';
import CLASSES from './classes.json';
import { exigir } from './corridas.js';

const ordem = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });

// Uma lista do Discord aceita 25 opções e o jogo tem 100 classes: elas ficam em grupos.
export const GRUPOS = [
  ['Brasil e turismo', /^(StockCar|OldStock|Opala|CopaTruck|Montana|SprintRace|SuperV8|TSICup|CopaUno|CopaFusca|CopaClassic|Hot Cars|LancerCup|MiniChallenge|ARC_Cam)/],
  ['GT', /^(GT|Carrera Cup|Super Trofeo|G40Cup|G55Supercup|ST96|Procar)/],
  ['Protótipos', /^(LMDh|LMP|DPI|P\d|Group C|LES_)/],
  ['Fórmula clássica', /^F-(Classic|Retro|Vintage|Hitech|V10|V12)/],
  ['Fórmula moderna', /^F-/],
  ['Kart e off-road', /^(Kart|SuperKart|RX|STT)/],
  ['Rua e históricos', /./],
].map(([nome, re]) => ({ nome, re }));

export const LISTA_CLASSES = Object.entries(CLASSES).map(([chave, nome]) => ({
  chave, nome, grupo: GRUPOS.find((g) => g.re.test(chave)).nome,
  carros: CARROS.filter((c) => c[2] === chave).map(([id, n]) => ({ id, nome: n })).sort(ordem),
})).sort(ordem);

export const classesDoGrupo = (grupo) => LISTA_CLASSES.filter((c) => c.grupo === grupo);

const porChave = new Map(LISTA_CLASSES.map((c) => [c.chave, c]));
const porId = new Map(CARROS.map(([id, nome]) => [id, nome]));

export const classe = (chave) => porChave.get(chave) || null;

const simples = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s_.-]/g, '');

// Acha a classe pelo nome, pela chave do jogo ou pelo nome de um carro dela.
export function acharClasses(texto) {
  const t = simples(texto);
  if (!t) return [];
  const igual = LISTA_CLASSES.filter((c) => simples(c.nome) === t || simples(c.chave) === t);
  if (igual.length) return igual;
  return LISTA_CLASSES.filter((c) => simples(c.nome).includes(t) || simples(c.chave).includes(t) || c.carros.some((x) => simples(x.nome).includes(t)));
}

// Carro da temporada: 'livre' ou o id de um carro da classe. Não muda depois da primeira corrida.
export async function definirCarroDaTemporada(db, temporadaId, carro) {
  const t = await db.prepare('SELECT * FROM temporadas WHERE id = ?').bind(temporadaId).first();
  exigir(t?.classe, 'Escolha a classe da temporada antes.');
  const c = classe(t.classe);
  const novo = carro === 'livre' ? null : String(carro);
  exigir(!novo || c.carros.some((x) => x.id === novo), `Esse carro não é da ${c.nome}.`);
  if ((t.carro || null) === novo) return { t, mudou: false };
  exigir(!(await temporadaComecou(db, t.id)), 'A temporada já tem corrida. O carro não muda mais.');
  await db.prepare('UPDATE temporadas SET carro = ? WHERE id = ?').bind(novo, t.id).run();
  return { t: { ...t, carro: novo }, mudou: true };
}
export const nomeCarro = (id) => porId.get(String(id)) || 'carro desconhecido';

// tipo: 'sem' (temporada sem classe), 'fixo' (todos com o mesmo) ou 'livre' (cada um escolhe)
export function regraDoCarro(t) {
  const c = t && classe(t.classe);
  if (!c) return { tipo: 'sem', texto: '' };
  const fixo = t.carro || (c.carros.length === 1 ? c.carros[0].id : null);
  if (fixo) return { tipo: 'fixo', carro: fixo, classe: c, texto: `${c.nome}, todos de ${nomeCarro(fixo)}` };
  return { tipo: 'livre', classe: c, carros: c.carros, texto: `${c.nome}, carro livre` };
}

export const escolhaDe = async (db, temporadaId, pilotoId) => (await db.prepare('SELECT carro FROM escolhas WHERE temporada_id = ? AND piloto_id = ?').bind(temporadaId, pilotoId).first())?.carro || null;

// Depois da primeira corrida, quem já escolheu não troca mais; só um ADM muda.
export const temporadaComecou = async (db, temporadaId) => !!(await db.prepare('SELECT 1 FROM corridas c JOIN etapas e ON e.id = c.etapa_id WHERE e.temporada_id = ? LIMIT 1').bind(temporadaId).first());

export async function escolherCarro(db, t, pilotoId, carro, porAdm = false) {
  const regra = regraDoCarro(t);
  exigir(regra.tipo === 'livre', 'Nesta temporada o carro não é escolhido pelo piloto.');
  exigir(regra.carros.some((c) => c.id === String(carro)), `Esse carro não é da ${regra.classe.nome}.`);
  const antes = await escolhaDe(db, t.id, pilotoId);
  if (antes === String(carro)) return nomeCarro(carro);
  exigir(porAdm || !antes || !(await temporadaComecou(db, t.id)), `A temporada já começou e o seu carro é o ${nomeCarro(antes)}. Só um ADM pode trocar.`);
  await db.prepare('INSERT OR REPLACE INTO escolhas (temporada_id, piloto_id, carro) VALUES (?, ?, ?)').bind(t.id, pilotoId, String(carro)).run();
  return nomeCarro(carro);
}

// Compara o carro de cada inscrito na corrida com o carro que ele devia usar.
export async function conferirCarros(db, corridaId) {
  const t = await db.prepare('SELECT t.* FROM temporadas t JOIN etapas e ON e.temporada_id = t.id JOIN corridas c ON c.etapa_id = e.id WHERE c.id = ?').bind(corridaId).first();
  const regra = regraDoCarro(t);
  if (regra.tipo === 'sem') return '';
  const { results } = await db.prepare(`SELECT p.nome, r.veiculo, x.carro FROM resultados r JOIN pilotos p ON p.id = r.piloto_id
    LEFT JOIN escolhas x ON x.piloto_id = p.id AND x.temporada_id = ? WHERE r.corrida_id = ? AND r.veiculo IS NOT NULL AND p.discord_id IS NOT NULL ORDER BY p.nome COLLATE NOCASE`).bind(t.id, corridaId).all();
  const trocados = [], semEscolha = [];
  for (const r of results) {
    const certo = regra.tipo === 'fixo' ? regra.carro : r.carro;
    if (!certo) semEscolha.push(`${r.nome} (${nomeCarro(r.veiculo)})`);
    else if (certo !== r.veiculo) trocados.push(`${r.nome} correu de ${nomeCarro(r.veiculo)}, o carro dele é ${nomeCarro(certo)}`);
  }
  return [
    trocados.length && `**Carro diferente:** ${trocados.join('; ')}.`,
    semEscolha.length && `**Sem carro escolhido:** ${semEscolha.join(', ')}.`,
  ].filter(Boolean).join('\n');
}
