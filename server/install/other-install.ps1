# Dot-sourced by install.ps1. Run from a second folder - a zip extracted into
# Downloads, a copy of the code from GitHub - INSTALL.bat used to take the
# autostart over from the Xenon the person already had and start that copy with
# an empty data folder. Settings, widgets and Bit looked gone, and nothing said
# they were still in the other folder (reported on Discord, Dec 2026). This
# finds that other Xenon before anything is installed and asks which one to use.

# server\data\settings.json is written by the engine on its first run, so a
# folder that has one is a Xenon somebody has been using.
function Test-XenonInstallHasData([string]$Dir) {
  return Test-Path -LiteralPath (Join-Path $Dir 'server\data\settings.json') -PathType Leaf
}

function Resolve-XenonInstallDir([string]$Dir) {
  if (-not $Dir) { return '' }
  try { return [System.IO.Path]::GetFullPath($Dir.Trim().Trim('"')).TrimEnd('\') } catch { return '' }
}

# The copy robocopy makes, for a PC where it is missing or failed: node_modules
# and .git stay behind, and so does server\data whenever $To already has one, so
# the data of the Xenon being copied into is never overwritten.
function Copy-XenonTree([string]$From, [string]$To) {
  $skip = @('node_modules', '.git')
  if (Test-Path -LiteralPath (Join-Path $To 'server\data')) { $skip += 'server\data' }
  $base = (Resolve-XenonInstallDir $From).Length + 1
  foreach ($file in @(Get-ChildItem -LiteralPath $From -Recurse -Force -File)) {
    $rel = $file.FullName.Substring($base)
    $skipped = @($skip | Where-Object { $rel -eq $_ -or $rel.StartsWith("$_\", [StringComparison]::OrdinalIgnoreCase) })
    if ($skipped.Count) { continue }
    $target = Join-Path $To $rel
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $target -Force -ErrorAction Stop
  }
}

# Every folder that may hold the Xenon this PC already runs: where the autostart
# points, where "Installed apps" says it is, any engine running now, and the
# folder the setup .exe installs into.
function Get-XenonInstallCandidates {
  $list = @()
  try {
    $task = Get-ScheduledTask -TaskName 'Xenon Edge Widget' -ErrorAction Stop
    foreach ($action in @($task.Actions)) {
      if ($action.WorkingDirectory) { $list += (Split-Path -Parent $action.WorkingDirectory) }
    }
  } catch { }
  try {
    $entry = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XenonEdge' -ErrorAction Stop
    if ($entry.InstallLocation) { $list += $entry.InstallLocation }
  } catch { }
  foreach ($engine in @(Get-AllXenonEngines)) { $list += (Split-Path -Parent $engine.ServerDir) }
  if ($env:LOCALAPPDATA) { $list += (Join-Path $env:LOCALAPPDATA 'Programs\Xenon') }
  return $list
}

# The other folder with the person's Xenon in it, or $null. Only asked when the
# folder being installed has no data of its own: run again in a folder already
# in use, INSTALL.bat is a repair of that Xenon and nothing else is in question.
# A git checkout is never offered as a place to copy files into.
function Find-OtherXenonInstall {
  param([string]$Root, [string[]]$Candidates)
  if (Test-XenonInstallHasData $Root) { return $null }
  $here = Resolve-XenonInstallDir $Root
  foreach ($candidate in $Candidates) {
    $dir = Resolve-XenonInstallDir $candidate
    if (-not $dir -or $dir -eq $here) { continue }
    if (-not (Test-Path -LiteralPath (Join-Path $dir 'server\server.js') -PathType Leaf)) { continue }
    if (Test-Path -LiteralPath (Join-Path $dir '.git')) { continue }
    if (Test-XenonInstallHasData $dir) { return $dir }
  }
  return $null
}

# 'update' (install this version into the Xenon already there, data kept) or
# 'separate' (carry on here, starting empty). Without a console to ask in - the
# setup bootstrap passes -Mode - it says what is happening and carries on.
function Read-OtherInstallChoice([string]$Other, [bool]$CanAsk) {
  Write-Host ''
  Write-Host '   You already have Xenon, with your settings, widgets and Bit, in:' -ForegroundColor Cyan
  Write-Host "     $Other" -ForegroundColor White
  Write-Host '   This folder starts empty, and would take over from that one.' -ForegroundColor Gray
  if (-not $CanAsk) {
    Write-Host '   Carrying on here. Your other Xenon keeps its data in its own folder.' -ForegroundColor Yellow
    return 'separate'
  }
  Write-Host ''
  Write-Host '   [1] Update that Xenon  ' -NoNewline -ForegroundColor White
  Write-Host 'Installs this version there. Everything you made stays.' -ForegroundColor Gray
  Write-Host '   [2] Start fresh here   ' -NoNewline -ForegroundColor White
  Write-Host 'A separate Xenon with nothing in it. The other' -ForegroundColor Gray
  Write-Host '                          one keeps its data in its own folder.' -ForegroundColor DarkGray
  Write-Host ''
  $choice = Read-Host '  Enter 1 or 2 (default 1)'
  if ($choice.Trim() -eq '2') { return 'separate' }
  return 'update'
}

# Called once, before any component is installed. 'update' never returns: the
# files are copied into the other folder (its data untouched) and the install
# carries on from there, like the move out of a temporary folder.
function Invoke-OtherInstallCheck {
  $other = Find-OtherXenonInstall -Root $root -Candidates (Get-XenonInstallCandidates)
  if (-not $other) { return }
  $canAsk = -not ($Mode -or $env:XENON_INSTALL_MODE)
  if ((Read-OtherInstallChoice -Other $other -CanAsk $canAsk) -ne 'update') { return }
  Write-Host "   When this finishes you can delete this folder: $root" -ForegroundColor Gray
  Invoke-RelocateFromVolatileRoot -Reason '' -Dest $other
}
