# AMS2 Discord League

[Português](README.pt-BR.md) · Part of [AMS2 ideas for Reiza](https://github.com/GabrielForchesatto/ams2-ideas-for-reiza)

A bot that runs an Automobilista 2 league inside Discord: registration, calendar, standings and results that arrive by themselves from the dedicated server. It runs for free on Cloudflare.

## What it solves

Brings registration, calendar, standings and results of a league to Discord. The result of each race comes straight from the dedicated server, a separate application from the game, installed through Steam in **Library › Tools › Automobilista 2 - Dedicated Server**.

Example of the answer to the **Classificação** (standings) button: the driver's position, the points needed for second place, and the table with points (Pts), wins (Vit) and podiums (Pód). The drivers are invented and the bot is in Brazilian Portuguese.

```text
Classificação
Temporada teste: 1 de 1 etapas disputadas
Você está em 3º, com 15 pontos. Faltam 3 para o 2º lugar.

#  Piloto          Pts Vit Pód
1  Falcao           26   1   1
2  Carla Nogueira   18   0   1
3  Valdir           15   0   1 você
4  Novato           13   0   0
```

## Features

| Feature | Description |
|---|---|
| **Buttons in one channel** | Registration, races, standings and profile, also through the `/liga` command |
| **Automatic results** | The server sends the race and the organiser confirms the round |
| **Points per season** | Configurable points, pole and fastest lap, with standings per car class |
| **Discord events** | Each round becomes an event, with a reminder for whoever marked interest |
| **Penalties** | Points deducted, with the reason visible to everyone |
| **Undo** | Removes a result assigned to the wrong round |
| **Monthly fee** | Payment by Pix, with the receipt sent in private |

## Suggestions for the base game

1. **Leagues inside the game**: calendar, registration, cars and tracks for each round, points and standings, with the server set up by the round.
2. A league link that opens the right lobby, with the right car and livery.
3. **A results webhook** in the dedicated server. Today it takes a Lua addon, a file on disk and a program reading that file.
4. A stable driver identifier in the results shown to organisers, so changing the nickname does not split someone's points.

## Download

[Source code (zip)](https://github.com/GabrielForchesatto/ams2-discord-league/releases/latest) in Releases is the whole project. There is no .exe: the bot runs on Cloudflare.

## Test on your PC

Needs [Node.js](https://nodejs.org) 22 or newer. It uses invented drivers and talks neither to Discord nor to your server. The test database is local.

```powershell
npm install
powershell -ExecutionPolicy Bypass -File tools\testar-tudo.ps1
```

## Put it online

1. Create a free [Cloudflare](https://dash.cloudflare.com) account and run `npx wrangler login`.
2. In the [Discord developer portal](https://discord.com/developers/applications), create an app. Put its **Application ID** and **Public Key** in `wrangler.toml`.
3. On the **Bot** page, press **Reset Token**, copy it, run `tools\guardar-token.ps1` and paste it. It stays in `.dev.vars`, which Git ignores.
4. Create the database and the project:

   ```powershell
   npx wrangler d1 create minha-liga-ams2
   npm run banco:nuvem
   npx wrangler pages project create minha-liga-ams2 --production-branch main
   npm run publicar
   powershell -ExecutionPolicy Bypass -File tools\segredos-nuvem.ps1 -Url https://minha-liga-ams2.pages.dev
   npm run publicar
   npm run comandos
   ```

   Copy the `database_id` shown by the first command to `wrangler.toml` before the second. If the name is taken, Cloudflare gives another address: use that one.
5. In the portal, **General Information › Interactions Endpoint URL**: `https://minha-liga-ams2.pages.dev/discord`.
6. Run `npm run convite`, open the link and add the bot to your server. Then use `/adm configurar`, which creates the channels and roles. Keep the bot's role above the two it creates.

On race night, turn on the `sms_stats` addon that comes with the server (`luaApiAddons` in `server.cfg`) and leave `iniciar-envio.bat` open on the server's PC. Its settings were written by `segredos-nuvem.ps1` in step 4; [`tools/enviar-resultados.config.exemplo.json`](tools/enviar-resultados.config.exemplo.json) shows the format, in case the server is in another folder.

## Samples

[`amostras/sms_stats_data.exemplo.json`](amostras/sms_stats_data.exemplo.json): three races with 14 invented drivers, in the format written by `sms_stats`.

## Good to know

- The automatic tests pass and the bot is online. It has not been used in an official race yet.
- The database keeps names, SteamIDs, Discord IDs and payment receipts. It belongs to whoever publishes the bot, and must be treated as private.

## Licence

[MIT](LICENSE). Community project, not affiliated with Reiza Studios. Automobilista 2 and its trademarks belong to their owners.
