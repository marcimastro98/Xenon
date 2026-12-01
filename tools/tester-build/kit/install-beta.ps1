# Installs a Xenon test build on this PC through Xenon's own updater.
#
# The build sits next to this script (app\ and beta.json). It is staged where
# Xenon's updater stages a downloaded release (server\data\update\app plus
# staged.json) and the installed update-apply.ps1 swaps it in: backup first,
# restart through the "Xenon Edge Widget" task, a check that the engine answers,
# and the previous version put back by itself if it does not. Settings and data
# in server\data are never copied over or touched.
#
# Made by tools/tester-build/cli.mjs. Windows PowerShell 5.1 or later.
param([switch]$Yes)

$ErrorActionPreference = 'Stop'
$TaskName = 'Xenon Edge Widget'
$Port = 3030
$WaitSeconds = 600
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

function Stop-WithMessage([string]$Message) {
  Write-Host ''
  Write-Host $Message -ForegroundColor Yellow
  Write-Host ''
  if (-not $Yes) { [void](Read-Host 'Press Enter to close') }
  exit 1
}

# The install root the engine task starts: wscript "<root>\server\start-hidden.vbs".
function Get-InstallRoot {
  $xml = ''
  try { $xml = [string](Export-ScheduledTask -TaskName $TaskName -ErrorAction Stop) } catch { return '' }
  $m = [regex]::Match($xml, '<Arguments>([^<]*)</Arguments>')
  if (-not $m.Success) { return '' }
  $arg = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value).Trim().Trim('"')
  if ((Split-Path -Leaf $arg) -ne 'start-hidden.vbs') { return '' }
  $serverDir = Split-Path -Parent $arg
  if ((Split-Path -Leaf $serverDir) -ne 'server') { return '' }
  return (Split-Path -Parent $serverDir)
}

function Read-Text([string]$Path) {
  if (Test-Path -LiteralPath $Path) { return [System.IO.File]::ReadAllText($Path) }
  return ''
}

function Write-Utf8([string]$Path, [string]$Text) {
  [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding $false))
}

$beta = (Read-Text (Join-Path $here 'beta.json')) | ConvertFrom-Json
$app = Join-Path $here 'app'
if (-not $beta -or -not (Test-Path -LiteralPath (Join-Path $app 'package.json'))) {
  Stop-WithMessage 'This folder is not a complete Xenon test build. Unzip the whole file first, then run "Install beta.cmd" from the unzipped folder.'
}

$root = Get-InstallRoot
if (-not $root) { Stop-WithMessage 'Xenon is not installed on this PC (no "Xenon Edge Widget" task found). Install Xenon first, then run this again.' }
if (Test-Path -LiteralPath (Join-Path $root '.git')) { Stop-WithMessage "Xenon here runs from a git checkout ($root). Update it with git instead." }
if (-not (Test-Path -LiteralPath (Join-Path $root 'server\update-apply.ps1'))) { Stop-WithMessage "The Xenon in $root has no updater (server\update-apply.ps1). Install the latest Xenon first." }
if (-not (Test-Path -LiteralPath (Join-Path $root 'server\data'))) { Stop-WithMessage "The Xenon in $root has no server\data folder. Open Xenon once, then run this again." }

$installed = '?'
try { $installed = ((Read-Text (Join-Path $root 'package.json')) | ConvertFrom-Json).version } catch { }

Write-Host ''
Write-Host "Xenon test build: $($beta.title)"
Write-Host "Xenon found in:   $root (version $installed)"
Write-Host "This build:       version $($beta.version) ($($beta.commit))"
Write-Host ''
Write-Host 'Your settings, layouts and data stay as they are. Xenon restarts once.'
Write-Host 'If the new build does not start, the previous one is put back by itself.'
Write-Host ''
if (-not $Yes) {
  $answer = Read-Host 'Install it now? (Y/N)'
  if ($answer -notmatch '^[Yy]') { Write-Host 'Nothing was changed.'; exit 0 }
}

$updDir = Join-Path $root 'server\data\update'
$staged = Join-Path $updDir 'app'
$resultPath = Join-Path $root 'server\data\update-result.json'
Write-Host 'Copying the build...'
New-Item -ItemType Directory -Force -Path $updDir | Out-Null
if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Recurse -Force }
$robocopy = Join-Path ([Environment]::SystemDirectory) 'robocopy.exe'
& $robocopy $app $staged /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Stop-WithMessage "Copying the build failed (robocopy exit $LASTEXITCODE). Nothing was installed." }
$stagedJson = [ordered]@{ version = $beta.version; source = 'tester-build'; ref = $beta.name; commit = $beta.commit; at = (Get-Date).ToUniversalTime().ToString('o') }
Write-Utf8 (Join-Path $updDir 'staged.json') ($stagedJson | ConvertTo-Json)

$before = Read-Text $resultPath
Write-Host 'Installing (Xenon restarts, this takes a minute or two)...'
# The running engine starts the applier, as the app's Update button does: only a
# process it started may stop it. With no engine answering, the installed
# applier runs directly.
$askedEngine = $false
try {
  $r = Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$Port/update/apply" -Body '{}' -ContentType 'application/json' -TimeoutSec 10
  if (-not $r.ok) { Stop-WithMessage "Xenon refused the install: $($r.error). Close Xenon's update window if one is open, then try again." }
  $askedEngine = $true
} catch {
  # An answer with an error status is a refusal; only "nobody listening" runs the applier directly.
  if ($_.Exception.Response) { Stop-WithMessage "Xenon refused the install ($($_.Exception.Message)). Nothing was installed." }
}
if (-not $askedEngine) {
  $ps = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
  $env:XENON_UPDATE_QUIET = '1'
  & $ps -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'server\update-apply.ps1') -NoElevate
}

$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  $now = Read-Text $resultPath
  if (-not $now -or $now -eq $before) { continue }
  $result = $null
  try { $result = $now.TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { continue }
  if ($result.ok -eq $true) {
    Write-Host ''
    Write-Host 'Done. The test build is installed.' -ForegroundColor Green
    Write-Host 'Close the Xenon window and open it again so it loads the new files.'
    Write-Host 'The next normal Xenon update replaces this build with the official one.'
    Write-Host ''
    if (-not $Yes) { [void](Read-Host 'Press Enter to close') }
    exit 0
  }
  $why = (@($result.reason, $result.detail) | Where-Object { $_ }) -join ': '
  $back = if ($result.rolledBack -eq $true) { 'Your previous Xenon was put back.' } else { 'The previous Xenon may not be back: please send the log below.' }
  Stop-WithMessage "The install did not work ($why). $back Log: $updDir\update.log"
}
Stop-WithMessage "No answer from Xenon's updater after $([int]($WaitSeconds / 60)) minutes. Log: $updDir\update.log"
