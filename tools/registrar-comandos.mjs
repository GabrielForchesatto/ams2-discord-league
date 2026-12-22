// Registra os comandos de barra do bot no Discord. Uso: npm.cmd run comandos
// Precisa da linha DISCORD_BOT_TOKEN=... no .dev.vars (o token nunca é mostrado).
import { COMANDOS } from '../src/comandos.js';
import { lerVars, APP_ID } from './segredos.mjs';

const token = lerVars().DISCORD_BOT_TOKEN;
if (!token) {
  console.error('Falta a linha DISCORD_BOT_TOKEN=... no arquivo .dev.vars.');
  process.exit(1);
}
const resp = await fetch(`https://discord.com/api/v10/applications/${APP_ID}/commands`, {
  method: 'PUT',
  headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(COMANDOS),
});
const dados = await resp.json().catch(() => null);
if (!resp.ok) {
  console.error(`O Discord recusou (${resp.status}):`, JSON.stringify(dados?.errors || dados?.message || dados).slice(0, 1500));
  process.exit(1);
}
console.log(`${dados.length} comandos registrados: ${dados.map((c) => `/${c.name}`).join(', ')}`);
