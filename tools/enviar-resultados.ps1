# Envia ao bot da liga cada corrida que o servidor de AMS2 grava.
# Roda no PC que hospeda o servidor. Confere o arquivo a cada minuto.
# Configuração: enviar-resultados.config.json na mesma pasta (url, chave, arquivo).
param([switch]$UmaVez, [switch]$Teste)

$ErrorActionPreference = 'Stop'
$pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = Get-Content (Join-Path $pasta 'enviar-resultados.config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$estadoArq = Join-Path $pasta 'enviar-resultados.enviadas.txt'
$log = Join-Path $pasta 'enviar-resultados.log'
$pistas = Get-Content (Join-Path $pasta '..\src\pistas.json') -Raw -Encoding UTF8 | ConvertFrom-Json

function Escrever($texto) {
  $linha = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $texto
  Write-Host $linha
  Add-Content -Path $log -Value $linha -Encoding UTF8
}

function Lista($x) {
  if ($null -eq $x) { return @() }
  if ($x -is [array]) { return $x }
  return @($x.PSObject.Properties | ForEach-Object { $_.Value })
}

function Montar-Corrida($s) {
  $nomes = @($s.stages.PSObject.Properties.Name)
  $chaveCorrida = $nomes | Where-Object { $_ -like 'race*' } | Select-Object -First 1
  if (-not $chaveCorrida) { return $null }
  $corrida = $s.stages.$chaveCorrida
  $chaveQualy = $nomes | Where-Object { $_ -like 'qualifying*' } | Select-Object -First 1
  $steamDe = {
    param($r)
    $m = $s.members."$($r.refid)"
    if ($m -and $m.steamid) { return [string]$m.steamid }
    $p = $s.participants."$($r.participantid)"
    if ($p -and $p.SteamID) { return [string]$p.SteamID }
    return ''
  }
  $porSteam = [ordered]@{}
  foreach ($r in (Lista $corrida.results | Where-Object { $_.is_player })) {
    $a = $r.attributes
    $id = & $steamDe $r
    $porSteam[$id] = [ordered]@{
      steam_id = $id; nome = [string]$r.name; posicao = $a.RacePosition; estado = [string]$a.State
      voltas = $a.Lap; tempo_total = $a.TotalTime; melhor_volta = $a.FastestLapTime; posicao_qualy = $null; volta_qualy = $null; veiculo = $a.VehicleId
    }
  }
  if ($chaveQualy) {
    foreach ($r in (Lista $s.stages.$chaveQualy.results | Where-Object { $_.is_player })) {
      $a = $r.attributes
      $id = & $steamDe $r
      if (-not $porSteam.Contains($id)) {
        $porSteam[$id] = [ordered]@{ steam_id = $id; nome = [string]$r.name; posicao = $null; estado = 'DNS'; voltas = $null; tempo_total = $null; melhor_volta = 0; posicao_qualy = $null; volta_qualy = $null; veiculo = $a.VehicleId }
      }
      $porSteam[$id].posicao_qualy = $a.RacePosition
      $porSteam[$id].volta_qualy = $a.FastestLapTime
    }
  }
  $validos = @($porSteam.Values | Where-Object { $_.steam_id.Length -eq 17 })
  if ($validos.Count -eq 0) { return $null }
  $trackId = [string]$s.setup.TrackId
  $pista = $pistas.$trackId
  if (-not $pista) { $pista = "Pista $trackId" }
  $inicio = $corrida.start_time
  if (-not $inicio) { $inicio = $s.start_time }
  return [ordered]@{ sessao_ts = $s.start_time; inicio = $inicio; pista = $pista; resultados = $validos }
}

function Rodada {
  if (-not (Test-Path $cfg.arquivo)) { Escrever "Arquivo não encontrado: $($cfg.arquivo)"; return }
  $texto = $null
  for ($t = 0; $t -lt 3 -and -not $texto; $t++) {
    try { $texto = [IO.File]::ReadAllText($cfg.arquivo) } catch { Start-Sleep -Seconds 2 }
  }
  $dados = [regex]::Replace($texto, '(?m)^\s*//.*$', '') | ConvertFrom-Json
  $enviadas = @{}
  if (Test-Path $estadoArq) { Get-Content $estadoArq | ForEach-Object { $enviadas[$_] = $true } }
  $primeiraVez = -not (Test-Path $estadoArq)
  foreach ($s in (Lista $dados.stats.history | Sort-Object start_time)) {
    $ts = [string]$s.start_time
    if (-not $ts -or $enviadas.ContainsKey($ts)) { continue }
    if (-not $s.finished) { continue }
    # Na primeira execução, só marca o que já existia, sem enviar o histórico antigo.
    if ($primeiraVez -and -not $Teste) { Add-Content $estadoArq $ts; continue }
    $c = Montar-Corrida $s
    if (-not $c) { Add-Content $estadoArq $ts; continue }
    $corpo = $c | ConvertTo-Json -Depth 6 -Compress
    try {
      $resp = Invoke-RestMethod -Method Post -Uri $cfg.url -Headers @{ Authorization = "Bearer $($cfg.chave)" } -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo))
      Add-Content $estadoArq $ts
      Escrever ("Enviada: {0} · {1} pilotos · aviso aos ADMs: {2}" -f $c.pista, $c.resultados.Count, $resp.aviso)
    } catch {
      Escrever "Falhou ao enviar $($c.pista) ($ts): $($_.Exception.Message). Tento de novo na próxima rodada."
    }
  }
  if ($primeiraVez -and -not $Teste) { Escrever 'Primeira execução: corridas antigas marcadas como já vistas. As próximas serão enviadas.' }
}

Escrever "Envio de resultados ligado. Arquivo: $($cfg.arquivo)"
do {
  try { Rodada } catch { Escrever "Erro: $($_.Exception.Message)" }
  if (-not $UmaVez) { Start-Sleep -Seconds 60 }
} while (-not $UmaVez)
