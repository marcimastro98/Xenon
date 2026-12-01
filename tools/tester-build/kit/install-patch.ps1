# Puts a few changed Xenon files on this PC, for a test build small enough to send
# in a chat. patch.json, next to this script, lists each file with the SHA-256 it
# has in the release it was made for and the one it has in the test build; a file
# is replaced only when it still holds exactly the release's bytes, so a different
# version or a hand-edited install is refused before anything changes. The files
# replaced are kept, and -Undo (Undo beta.cmd) puts them back. Then the engine
# restarts through the "Xenon Edge Widget" task; if it does not answer, the old
# files go back by themselves. Settings and data (the data folder) are never touched.
#
# Made by tools/tester-build/cli.mjs --base. Windows PowerShell 5.1 or later.
# -Root, -Port and -TaskName exist for the kit's own trial on a stand-in install.
param([switch]$Undo, [switch]$Yes, [string]$Root = '', [int]$Port = 3030, [string]$TaskName = 'Xenon Edge Widget')

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

function Stop-WithMessage([string]$Message) {
  Write-Host ''
  Write-Host $Message -ForegroundColor Yellow
  Write-Host ''
  if (-not $Yes) { [void](Read-Host 'Press Enter to close') }
  exit 1
}

function Close-Done([string]$Message) {
  Write-Host ''
  Write-Host $Message -ForegroundColor Green
  Write-Host ''
  if (-not $Yes) { [void](Read-Host 'Press Enter to close') }
  exit 0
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

function Get-Sha([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return '' }
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Test-Engine([int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/version" -TimeoutSec 3
      if ($r.version) { return $true }
    } catch { }
    Start-Sleep -Seconds 2
  }
  return $false
}

# Stop the engine listening on the port and start it again through its task, with
# the rights it was installed with. $false when it could not be stopped (an engine
# installed as administrator): the new files load at the next sign-in instead.
function Restart-Engine {
  $owner = $null
  try { $owner = (Get-NetTCPConnection -LocalPort $Port -RemotePort 0 -ErrorAction Stop | Select-Object -First 1).OwningProcess } catch { }
  if ($owner) {
    try { Stop-Process -Id $owner -Force -ErrorAction Stop } catch { return $false }
    Start-Sleep -Seconds 2
  }
  & (Join-Path ([Environment]::SystemDirectory) 'schtasks.exe') /Run /TN $TaskName | Out-Null
  return $true
}

# Each file from one place to the other, the folder made when missing.
function Copy-Files($Pairs) {
  foreach ($p in $Pairs) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p.To) | Out-Null
    Copy-Item -LiteralPath $p.From -Destination $p.To -Force
  }
}

$patch = [System.IO.File]::ReadAllText((Join-Path $here 'patch.json')) | ConvertFrom-Json
$root = if ($Root) { $Root } else { Get-InstallRoot }
if (-not $root) { Stop-WithMessage 'Xenon is not installed on this PC (no "Xenon Edge Widget" task found). Install Xenon first, then run this again.' }
if (Test-Path -LiteralPath (Join-Path $root '.git')) { Stop-WithMessage "Xenon here runs from a git checkout ($root). Update it with git instead." }
$backup = Join-Path $env:LOCALAPPDATA ("Xenon test builds\" + $patch.name)

$rows = foreach ($f in $patch.files) {
  $rel = $f.path -replace '/', '\'
  [pscustomobject]@{ Rel = $rel; Target = (Join-Path $root $rel); Base = $f.base; New = $f.new; Now = (Get-Sha (Join-Path $root $rel)); Kit = (Join-Path $here ('files\' + $rel)); Kept = (Join-Path $backup $rel) }
}

Write-Host ''
Write-Host "Xenon test build: $($patch.title)"
Write-Host "Xenon found in:   $root"
Write-Host ''

if ($Undo) {
  $back = @($rows | Where-Object { $_.Now -eq $_.New })
  if (-not $back.Count) { Close-Done 'The test build is not on this PC: nothing to undo.' }
  $missing = @($back | Where-Object { -not (Test-Path -LiteralPath $_.Kept) })
  if ($missing.Count) { Stop-WithMessage "The saved copies are missing in $backup. Reinstall Xenon from the website to go back." }
  if (-not $Yes -and (Read-Host 'Put the previous files back? (Y/N)') -notmatch '^[Yy]') { Write-Host 'Nothing was changed.'; exit 0 }
  Copy-Files ($back | ForEach-Object { @{ From = $_.Kept; To = $_.Target } })
  if (-not (Restart-Engine)) { Close-Done 'The previous files are back. Restart the PC to finish.' }
  Close-Done 'The previous files are back. Close the Xenon window and open it again.'
}

$foreign = @($rows | Where-Object { $_.Now -ne $_.Base -and $_.Now -ne $_.New })
if ($foreign.Count) {
  $names = ($foreign | ForEach-Object { $_.Rel }) -join ', '
  Stop-WithMessage "This test build is made for Xenon $($patch.baseVersion), and these files on this PC are different: $names. Nothing was changed. Update Xenon to $($patch.baseVersion), then run this again."
}
$todo = @($rows | Where-Object { $_.Now -ne $_.New })
if (-not $todo.Count) { Close-Done 'The test build is already installed. Close the Xenon window and open it again if it still looks the same.' }

Write-Host "It replaces $($todo.Count) file(s) of Xenon $($patch.baseVersion). Your settings, layouts and data stay as they are."
Write-Host 'Xenon restarts once. "Undo beta.cmd" in this folder puts the previous files back.'
Write-Host ''
if (-not $Yes -and (Read-Host 'Install it now? (Y/N)') -notmatch '^[Yy]') { Write-Host 'Nothing was changed.'; exit 0 }

Copy-Files ($todo | Where-Object { $_.Now } | ForEach-Object { @{ From = $_.Target; To = $_.Kept } })
Copy-Files ($todo | ForEach-Object { @{ From = $_.Kit; To = $_.Target } })
$bad = @($todo | Where-Object { (Get-Sha $_.Target) -ne $_.New })
if ($bad.Count) {
  Copy-Files ($todo | Where-Object { $_.Now } | ForEach-Object { @{ From = $_.Kept; To = $_.Target } })
  Stop-WithMessage 'A file did not copy correctly, so the previous files were put back. Nothing else changed.'
}

Write-Host 'Restarting Xenon...'
if (-not (Restart-Engine)) { Close-Done 'Installed. Xenon could not be restarted from here: restart the PC to finish.' }
if (Test-Engine 90) { Close-Done 'Done. Close the Xenon window and open it again so it loads the new files.' }

Write-Host 'Xenon did not answer after the restart. Putting the previous files back...'
Copy-Files ($todo | Where-Object { $_.Now } | ForEach-Object { @{ From = $_.Kept; To = $_.Target } })
[void](Restart-Engine)
Stop-WithMessage 'The test build did not start, so the previous files are back. Please tell us, it helps.'
