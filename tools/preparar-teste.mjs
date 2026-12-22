// Prepara o teste local: chave Ed25519 de teste (para assinar interações falsas) e chave de envio de teste.
// Escreve o .dev.vars de teste sem mostrar valores. Não apaga um DISCORD_BOT_TOKEN que já esteja lá.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lerVars } from './segredos.mjs';

const aqui = (p) => fileURLToPath(new URL(p, import.meta.url));
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
writeFileSync(aqui('./.chave-teste.json'), JSON.stringify({ privada: privateKey.export({ format: 'pem', type: 'pkcs8' }) }));

const antigos = existsSync(aqui('../.dev.vars')) ? lerVars() : {};
const ingest = randomBytes(24).toString('hex');
const linhas = [`DISCORD_PUBLIC_KEY=${pub}`, `INGEST_KEY=${ingest}`];
if (antigos.DISCORD_BOT_TOKEN) linhas.push(`DISCORD_BOT_TOKEN=${antigos.DISCORD_BOT_TOKEN}`);
writeFileSync(aqui('../.dev.vars'), `${linhas.join('\n')}\n`);
writeFileSync(aqui('./enviar-resultados.config.json'), JSON.stringify({
  url: 'http://127.0.0.1:8788/api/ingest',
  chave: ingest,
  arquivo: aqui('../amostras/sms_stats_data.exemplo.json'),
}, null, 2));
console.log('Teste local preparado (.dev.vars e enviar-resultados.config.json).');
