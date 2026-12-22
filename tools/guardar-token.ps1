# Guarda o token do bot no .dev.vars (arquivo local, fora do git) e confere se ele funciona.
# O token não aparece na tela.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$vars = Join-Path $raiz '.dev.vars'

$seguro = Read-Host 'Cole o token do bot (Discord > Bot > Reset Token) e aperte Enter' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto($ptr).Trim()
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
if ($token.Length -lt 50) { Write-Host 'Isso não parece um token de bot (é bem mais longo). Nada foi salvo.' -ForegroundColor Yellow; exit 1 }

try {
  $eu = Invoke-RestMethod -Uri 'https://discord.com/api/v10/users/@me' -Headers @{ Authorization = "Bot $token" }
} catch {
  Write-Host 'O Discord recusou esse token. Gere outro em Bot > Reset Token e tente de novo. Nada foi salvo.' -ForegroundColor Yellow
  exit 1
}

$linhas = @()
if (Test-Path $vars) { $linhas = @(Get-Content $vars | Where-Object { $_ -notmatch '^\s*DISCORD_BOT_TOKEN\s*=' }) }
$linhas += "DISCORD_BOT_TOKEN=$token"
[IO.File]::WriteAllLines($vars, $linhas)
Write-Host "Token guardado. Bot: $($eu.username)" -ForegroundColor Green
