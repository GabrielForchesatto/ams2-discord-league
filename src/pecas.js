// Peças das telas do bot (Components V2), usadas pelo painel do ADM e pelo do piloto.
// Limites do Discord: 40 componentes e 4.000 letras por mensagem, 5 botões por linha, 25 opções por lista.
export const V2 = 1 << 15;
export const POR_TELA = 6;
export const PRINCIPAL = 1, PERIGO = 4;

// Nome de piloto pode ter * ou _; sem a barra, o Discord formata o texto.
export const md = (s) => String(s ?? '').replace(/([\\*_~`|>#[\]])/g, '\\$1');
export const texto = (content) => ({ type: 10, content });
export const botao = (custom_id, label, style = 2, extra = {}) => ({ type: 2, style, custom_id, label, ...extra });
export const link = (url, label) => ({ type: 2, style: 5, url, label });
export const linha = (...c) => ({ type: 1, components: c.filter(Boolean) });
export const item = (conteudo, acao) => (acao ? { type: 9, components: [texto(conteudo)], accessory: acao } : texto(conteudo));
export const lista = (custom_id, placeholder, opcoes, atual = null) => linha({
  type: 3, custom_id, placeholder,
  options: opcoes.slice(0, 25).map(([value, label]) => ({ value: String(value), label: String(label).slice(0, 100), default: String(value) === String(atual) })),
});
export const divisor = { type: 14 };

// aviso = { texto, corrigir: 'etapa:nova', lista: { id, placeholder, opcoes: [[valor, nome]] }, usarAssim: 'nova', acoes: [[id, nome]] }
export function montar(aviso, ...partes) {
  const topo = [];
  if (aviso) {
    topo.push(texto(aviso.texto.slice(0, 1800)));
    if (aviso.lista) topo.push(lista(aviso.lista.id, aviso.lista.placeholder, aviso.lista.opcoes.map(([v, n]) => [String(v).slice(0, 100), n])));
    const acoes = [
      aviso.corrigir && botao(`a:c:${aviso.corrigir}`, 'Corrigir', aviso.lista ? 2 : PRINCIPAL),
      aviso.usarAssim && botao(`a:pa:${aviso.usarAssim}`, 'Usar essa pista assim mesmo'),
      ...(aviso.acoes || []).map(([id, nome]) => botao(id, nome)),
    ];
    if (acoes.some(Boolean)) topo.push(linha(...acoes));
    topo.push(divisor);
  }
  const components = [...topo, ...partes.flat().filter(Boolean)].filter((c) => c.type !== 1 || c.components.length);
  return { flags: V2, components: [{ type: 17, components }], allowed_mentions: { parse: [] } };
}

export function paginas(prefixo, pagina, total) {
  const n = Math.ceil(total / POR_TELA);
  if (n <= 1) return null;
  return linha(
    botao(`${prefixo}:${pagina - 1}:ant`, 'Anteriores', 2, { disabled: pagina === 0 }),
    botao(`${prefixo}:${pagina + 1}:prox`, 'Próximos', 2, { disabled: pagina >= n - 1 }),
  );
}
export const recorte = (itens, pagina) => itens.slice(pagina * POR_TELA, (pagina + 1) * POR_TELA);
export const paginaValida = (pagina, total) => Math.min(Math.max(0, Number(pagina) || 0), Math.max(0, Math.ceil(total / POR_TELA) - 1));
