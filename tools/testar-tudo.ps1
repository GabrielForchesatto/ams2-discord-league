# Roda todos os testes no PC, sem tocar no Discord nem no banco da nuvem.
# Guarda de lado os arquivos de produção (token e chave de envio) e devolve no fim, mesmo se der erro.
$raiz = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $raiz
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$env:CI = '1'
$guardar = @('.dev.vars', 'tools\enviar-resultados.config.json', 'tools\enviar-resultados.enviadas.txt')
foreach ($a in $guardar) { if (Test-Path "$a.producao") { Write-Host "Existe $a.producao de um teste interrompido. Devolva esse arquivo antes."; exit 1 } }
if (Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) { Write-Host 'A porta 8788 está em uso. Feche o servidor local antes.'; exit 1 }

$servidor = $null
$falhou = $false
try {
  foreach ($a in $guardar) { if (Test-Path $a) { Move-Item $a "$a.producao" } }
  node tools\preparar-teste.mjs
  Remove-Item -Recurse -Force .wrangler\state\v3\d1 -ErrorAction SilentlyContinue
  npx.cmd wrangler d1 migrations apply minha-liga-ams2 --local | Out-Null
  # Imagem PNG de 1 pixel, para o teste do QR code
  [IO.File]::WriteAllBytes("$raiz\public\_teste-qr.png", [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
  $servidor = Start-Process cmd.exe -ArgumentList '/c', 'npx.cmd wrangler pages dev --port 8788 --ip 127.0.0.1 > .wrangler\teste.log 2>&1' -WindowStyle Hidden -PassThru
  for ($n = 0; $n -lt 60; $n++) {
    try { Invoke-WebRequest http://127.0.0.1:8788/ -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep -Seconds 1 }
  }
  node tools\testar.mjs; if ($LASTEXITCODE) { $falhou = $true }
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\enviar-resultados.ps1 -UmaVez -Teste | Select-Object -Last 1
  node tools\testar.mjs parte2 | Select-Object -Skip 10; if ($LASTEXITCODE) { $falhou = $true }
  node tools\testar-painel.mjs; if ($LASTEXITCODE) { $falhou = $true }
  $erros = Select-String -Path .wrangler\teste.log -Pattern 'Error|\[ERROR\]|D1_ERROR'
  if ($erros) { $falhou = $true; Write-Host 'Erros no servidor:'; $erros | Select-Object -First 10 | ForEach-Object { $_.Line } }
} finally {
  if ($servidor) { taskkill.exe /PID $servidor.Id /T /F | Out-Null }
  Remove-Item "$raiz\public\_teste-qr.png" -ErrorAction SilentlyContinue
  foreach ($a in $guardar) {
    if (Test-Path $a) { Remove-Item $a }
    if (Test-Path "$a.producao") { Move-Item "$a.producao" $a }
  }
}
if ($falhou) { Write-Host 'Há falhas.'; exit 1 }
Write-Host 'Todos os testes passaram.'
