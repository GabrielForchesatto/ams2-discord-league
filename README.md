# AMS2 Discord League

[Português](README.pt-BR.md) · Part of [AMS2 ideas for Reiza](https://github.com/GabrielForchesatto/ams2-ideas-for-reiza)

A bot that runs an Automobilista 2 league inside Discord: registration, calendar, standings and results that arrive by themselves from the dedicated server. It runs for free on Cloudflare.

## How it started

It was going to be a website. I had it working, with standings, driver profiles and a page for the organiser, and dropped it the same day. The league already lived on Discord, and a website would be one more address to open just to check your points. The site became a bot.

The bot started with six channels and a list of commands. That was too much to remember on both sides, so the commands turned into buttons. Today the driver sees one channel, with the next race, the standings and four buttons: sign up, races, standings and my profile.

The results come from the server by themselves. When a race ends, a small program on the server's PC sends it to the bot, and the organiser only confirms which round it was. The bot runs on Cloudflare's free plan, so no computer has to stay on for it.

For example, this is what the driver Valdir sees after pressing **Classificação** (standings): his position, how many points he needs for second place, and the table with points (Pts), wins (Vit) and podiums (Pód). It comes from the test, with invented drivers; the bot speaks Brazilian Portuguese.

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

## What it does

| What | Why |
|---|---|
| **Everything through buttons** in one channel, or `/liga` | The driver finds the next race, the points and the registration without asking anyone |
| **Results straight from the server**: the organiser only confirms which round the race belongs to | Typing results from a screenshot takes time and creates errors |
| **Points, pole and fastest lap** set per season, with standings per car class | Each league has its own rules |
| **Each round becomes a Discord event** | Discord itself reminds whoever is interested |
| **Points penalties with a reason**, shown to everyone | The driver knows why, and nobody has to edit a spreadsheet |
| **Undo** for a result | Picking the wrong race is easy to fix |
| **Monthly fee** by Pix, with receipt sent in private | The organiser does not have to keep track of payments by hand |

## What Reiza could bring to the base game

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

- All automatic tests pass. It is online in my group's Discord; the first real race through it is still pending.
- The database keeps names, SteamIDs, Discord IDs and payment receipts. It belongs to whoever publishes the bot, and must be treated as private.

## Licence

[MIT](LICENSE). Community project, not affiliated with Reiza Studios. Automobilista 2 and its trademarks belong to their owners.
