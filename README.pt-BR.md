# AMS2 Liga no Discord

[English](README.md) · Parte de [Ideias de AMS2 para a Reiza](https://github.com/GabrielForchesatto/ams2-ideas-for-reiza/blob/main/README.pt-BR.md)

Um bot que toca uma liga de Automobilista 2 dentro do Discord: inscrição, calendário, classificação e resultados que chegam sozinhos do servidor dedicado. Roda de graça na Cloudflare.

## O que resolve

Reúne no Discord a inscrição, o calendário, a classificação e os resultados de uma liga. O resultado de cada corrida vem direto do servidor dedicado, um aplicativo separado do jogo, instalado pela Steam em **Biblioteca › Ferramentas › Automobilista 2 - Dedicated Server**.

Exemplo da resposta ao botão **Classificação**: a posição do piloto, os pontos que faltam para o segundo lugar e a tabela com pontos, vitórias e pódios. Os pilotos são inventados.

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

## Recursos

| Recurso | Descrição |
|---|---|
| **Botões em um canal** | Inscrição, corridas, classificação e perfil, também pelo comando `/liga` |
| **Resultado automático** | O servidor envia a corrida e o organizador confirma a etapa |
| **Pontuação por temporada** | Pontos, pole e volta mais rápida configuráveis, com classificação por categoria de carro |
| **Eventos do Discord** | Cada etapa vira um evento, com lembrete para quem marcou interesse |
| **Punições** | Desconto de pontos com o motivo visível para todos |
| **Desfazer** | Remove um resultado atribuído à etapa errada |
| **Mensalidade** | Pagamento por Pix, com comprovante enviado em particular |

## Sugestões para o jogo base

1. **Ligas dentro do jogo**: calendário, inscrição, carros e pistas de cada etapa, pontos e classificação, com o servidor configurado pela etapa.
2. Um link da liga que abre o lobby certo, com o carro e a pintura certos.
3. **Um webhook de resultados** no servidor dedicado. Hoje isso exige um addon Lua, um arquivo no disco e um programa lendo esse arquivo.
4. Um identificador fixo do piloto nos resultados que o organizador vê, para a troca de nick não dividir os pontos de alguém.

## Download

O [Source code (zip)](https://github.com/GabrielForchesatto/ams2-discord-league/releases/latest) em Releases é o projeto inteiro. Não há .exe: o bot roda na Cloudflare.

## Testar no seu PC

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo. Usa pilotos inventados e não fala com o Discord nem com o seu servidor. O banco do teste é local.

```powershell
npm install
powershell -ExecutionPolicy Bypass -File tools\testar-tudo.ps1
```

## Colocar no ar

1. Crie uma conta grátis na [Cloudflare](https://dash.cloudflare.com) e rode `npx wrangler login`.
2. No [portal de desenvolvedores do Discord](https://discord.com/developers/applications), crie um app. Coloque o **Application ID** e a **Public Key** dele no `wrangler.toml`.
3. Na página **Bot**, clique em **Reset Token**, copie, rode `tools\guardar-token.ps1` e cole. Ele fica no `.dev.vars`, que o Git ignora.
4. Crie o banco e o projeto:

   ```powershell
   npx wrangler d1 create minha-liga-ams2
   npm run banco:nuvem
   npx wrangler pages project create minha-liga-ams2 --production-branch main
   npm run publicar
   powershell -ExecutionPolicy Bypass -File tools\segredos-nuvem.ps1 -Url https://minha-liga-ams2.pages.dev
   npm run publicar
   npm run comandos
   ```

   Copie o `database_id` que o primeiro comando mostra para o `wrangler.toml` antes do segundo. Se o nome já existir, a Cloudflare dá outro endereço: use esse.
5. No portal, **Informações gerais › URL de endpoint de interações**: `https://minha-liga-ams2.pages.dev/discord`.
6. Rode `npm run convite`, abra o link e adicione o bot ao seu servidor. Depois use `/adm configurar`, que cria os canais e os cargos. Deixe o cargo do bot acima dos dois que ele cria.

Na noite da corrida, ligue o addon `sms_stats`, que já vem com o servidor (`luaApiAddons` no `server.cfg`), e deixe o `iniciar-envio.bat` aberto no PC do servidor. A configuração dele foi gravada pelo `segredos-nuvem.ps1` no passo 4; o [`tools/enviar-resultados.config.exemplo.json`](tools/enviar-resultados.config.exemplo.json) mostra o formato, caso o servidor esteja em outra pasta.

## Amostras

[`amostras/sms_stats_data.exemplo.json`](amostras/sms_stats_data.exemplo.json): três corridas com 14 pilotos inventados, no formato gravado pelo `sms_stats`.

## Bom saber

- Os testes automáticos passam e o bot está no ar. Ainda não foi usado numa corrida oficial.
- O banco guarda nomes, SteamIDs, IDs do Discord e comprovantes de pagamento. Ele é de quem publica o bot e precisa ser tratado como privado.

## Licença

[MIT](LICENSE). Projeto da comunidade, sem ligação com a Reiza Studios. Automobilista 2 e as suas marcas pertencem aos seus donos.
