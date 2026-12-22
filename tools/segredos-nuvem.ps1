# Envia os segredos ao Cloudflare sem mostrar na tela:
# - DISCORD_BOT_TOKEN, lido do .dev.vars;
# - INGEST_KEY, uma chave nova para o programa do servidor, gravada também em enviar-resultados.config.json.
param([Parameter(Mandatory)] [string]$Url)
$ErrorActionPreference = 'Stop'
$pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
$raiz = Split-Path -Parent $pasta
Set-Location $raiz

$token = (Get-Content (Join-Path $raiz '.dev.vars') | Where-Object { $_ -match '^\s*DISCORD_BOT_TOKEN\s*=' } | Select-Object -First 1) -replace '^\s*DISCORD_BOT_TOKEN\s*=\s*', ''
if (-not $token) { Write-Host 'Falta guardar o token: rode tools\guardar-token.ps1 antes.' -ForegroundColor Yellow; exit 1 }

$bytes = New-Object byte[] 24
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$chave = -join ($bytes | ForEach-Object { $_.ToString('x2') })

$token | npx.cmd wrangler pages secret put DISCORD_BOT_TOKEN --project-name minha-liga-ams2 | Out-Null
if ($LASTEXITCODE) { throw 'Falhou ao gravar DISCORD_BOT_TOKEN.' }
$chave | npx.cmd wrangler pages secret put INGEST_KEY --project-name minha-liga-ams2 | Out-Null
if ($LASTEXITCODE) { throw 'Falhou ao gravar INGEST_KEY.' }

$cfg = [ordered]@{
  url = "$($Url.TrimEnd('/'))/api/ingest"
  chave = $chave
  arquivo = 'C:\Program Files (x86)\Steam\steamapps\common\Automobilista 2 - Dedicated Server\lua_config\sms_stats_data.json'
}
[IO.File]::WriteAllText((Join-Path $pasta 'enviar-resultados.config.json'), ($cfg | ConvertTo-Json))
Remove-Item (Join-Path $pasta 'enviar-resultados.enviadas.txt') -ErrorAction SilentlyContinue
Write-Host 'Segredos gravados no Cloudflare e programa do servidor apontado para o site publicado.' -ForegroundColor Green
