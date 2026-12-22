// Formatação de tempos, datas e tabelas para as mensagens do Discord.

export function volta(ms) {
  if (!ms || ms <= 0) return '—';
  const m = Math.floor(ms / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export function dataEtapa(iso) {
  if (!iso) return '—';
  const [d, h] = iso.split('T');
  const [a, m, dia] = d.split('-').map(Number);
  const sem = SEMANA[new Date(Date.UTC(a, m - 1, dia)).getUTCDay()];
  return `${sem}, ${String(dia).padStart(2, '0')}/${String(m).padStart(2, '0')}${h ? ` às ${h}` : ''}`;
}

// '2027-01-15T20:00', horário de Brasília → unix
export const unixDaEtapa = (iso) => Math.floor(Date.parse(`${iso.length > 10 ? iso.slice(0, 16) : `${iso}T00:00`}:00-03:00`) / 1000);
// O Discord escreve "em 24 dias" e mantém em dia sozinho.
export const daquiA = (iso) => `<t:${unixDaEtapa(iso)}:R>`;

export const pontos = (n) => `${n} ${Math.abs(n) === 1 ? 'ponto' : 'pontos'}`;

export function dataUnix(seg) {
  if (!seg) return '—';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(seg * 1000));
}

const ESTADOS = { Finished: 'terminou', Retired: 'abandonou', DNF: 'abandonou', DNS: 'não largou', Disqualified: 'desclassificado', Disconnected: 'desconectou' };
export const estado = (e) => ESTADOS[e] || (e ? String(e).toLowerCase() : '—');

// Cabe na coluna de tempo da tabela de resultado.
export const estadoCurto = (e) => ({ Disqualified: 'desclass.', Disconnected: 'caiu' }[e] || estado(e));

export const media = (v) => (v == null ? '—' : v.toFixed(1).replace('.', ','));

// Nome cortado/preenchido para caber na tabela em bloco de código.
export function col(texto, largura, direita = false) {
  let t = String(texto ?? '').replace(/`/g, "'");
  if (t.length > largura) t = `${t.slice(0, largura - 1)}…`;
  return direita ? t.padStart(largura) : t.padEnd(largura);
}

export const bloco = (linhas) => `\`\`\`\n${linhas.join('\n')}\n\`\`\``;

export const COR = 0x22d3ee;

// 15 → R$ 15,00. Texto que já vem escrito de outro jeito fica como está.
export function emReais(v) {
  const m = String(v ?? '').trim().match(/^(?:R\$\s*)?(\d+)(?:[.,](\d{1,2}))?$/i);
  return m ? `R$ ${m[1]},${(m[2] || '').padEnd(2, '0')}` : String(v ?? '');
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// 2027-01 → janeiro de 2027
export const mesPorExtenso = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

export const CONSUMOS = ['1x', '2x', '3x', '4x', '5x'];
export const HORARIOS = ['19:30', '20:00', '20:30', '21:00', '21:30', '22:00'];

// Qualy de 10 min, prova de 20 min. Combustível 3x, pneu 2x.
export function formatoDaEtapa(e) {
  if (!e || e.prova == null) return '';
  const consumo = (v) => (/^\d/.test(v) ? v : v.toLowerCase());
  return `${e.qualy ? `Qualy de ${e.qualy} min, prova` : 'Sem qualy, prova'} de ${e.prova} min. Combustível ${consumo(e.combustivel)}, pneu ${consumo(e.pneu)}.`;
}