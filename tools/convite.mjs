// Mostra o link para adicionar o bot a um servidor, com só as permissões que ele usa.
import { PERMISSOES_DO_BOT } from '../src/discord.js';
import { APP_ID } from './segredos.mjs';

const url = new URL('https://discord.com/oauth2/authorize');
url.search = new URLSearchParams({ client_id: APP_ID, scope: 'bot applications.commands', permissions: PERMISSOES_DO_BOT.toString() });
console.log(url.toString());
