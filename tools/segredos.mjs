// Lê o .dev.vars sem mostrar nada na tela.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function lerVars() {
  const caminho = fileURLToPath(new URL('../.dev.vars', import.meta.url));
  const vars = {};
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return vars;
}

// O ID do app é público e fica no wrangler.toml.
const toml = readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8');
export const APP_ID = toml.match(/^DISCORD_APP_ID\s*=\s*"(\d+)"/m)?.[1];
if (!APP_ID) { console.error('Coloque o ID do app em DISCORD_APP_ID, no wrangler.toml.'); if (/convite|comandos/.test(process.argv[1] || '')) process.exit(1); }
