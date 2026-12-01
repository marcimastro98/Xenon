# -Mode native|icue skips the interactive surface prompt (used by the native
# app's bootstrap, where env vars don't survive the -Verb RunAs elevation).
#
# -SkipNativeApp leaves the Tauri shell alone. The bootstrap passes it because
# the shell it would "install" is the very app that LAUNCHED the bootstrap: an
# outdated one would be silently reinstalled over itself here, and a silent NSIS
# install terminates the running exe, killing the kiosk halfway through the
# setup the user is watching. The shell has its own updater for that.
#
# -LogPath appends this run to a log file. The bootstrap passes the file it is
# already writing, so ONE file holds the whole story - the download and the
# elevated install that follows it, which runs in a console of its own that
# closes the moment it ends. Absent, the installer picks its own file (that is
# the INSTALL.bat path, which had nowhere to look either).
param(
  [ValidateSet('native', 'icue', '')][string]$Mode = '',
  [switch]$SkipNativeApp,
  [string]$LogPath = ''
)

$ErrorActionPreference = 'Stop'

# ---- PATH repair -------------------------------------------------------------
# Every native tool this script reaches for - schtasks, robocopy, sc.exe, cmd -
# lives in System32, and is found only because System32 is on PATH. That is not
# a given. A PATH edited past the 2047-character limit of the old System
# Properties dialog is truncated in place, and "debloat" scripts rewrite it
# wholesale; either can leave a perfectly healthy Windows with no System32 entry.
# The first native call then dies with "The term 'x' is not recognized" and the
# user is told a file is missing that is exactly where it belongs (issue #127).
#
# Repaired for THIS PROCESS only. Nothing on the machine is changed, and a PATH
# that is already correct is left untouched.
foreach ($dir in @(
  (Join-Path $env:SystemRoot 'System32'),
  (Join-Path $env:SystemRoot 'System32\Wbem'),
  (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0')
)) {
  if ((Test-Path -LiteralPath $dir) -and (($env:Path -split ';') -notcontains $dir)) {
    $env:Path = "$dir;$env:Path"
  }
}

$appName = 'Xenon Edge Widget'
# Required npm runtime deps - the server won't even boot without them. Single
# source of truth for the install step AND the final component check.
$requiredNodeDeps = @('ws', 'koffi', 'msedge-tts')
$hardwareMonitorPackageId = 'LibreHardwareMonitor.LibreHardwareMonitor'
$pawnIoPackageId = 'namazso.PawnIO'
$root = Split-Path -Parent $PSScriptRoot
$filesDir = Join-Path $root 'server'
$serverPath = Join-Path $filesDir 'server.js'
$runner = Join-Path $filesDir 'start-hidden.vbs'
$url = 'http://127.0.0.1:3030/'

function Write-Step($Message) {
  Write-Host "==> $Message" -ForegroundColor Cyan
}

# ---- The install log ---------------------------------------------------------
# An install that fails leaves nothing behind to read: this console belongs to
# the installer alone, so it closes with it, and the elevated one the bootstrap
# opens closes twice as fast. Every run is now written to a file that outlives
# the window, so "which step failed" is a question with an answer.
#
# %LOCALAPPDATA%\Xenon is the native app's folder: no elevation needed, present
# on any machine that can run this, and already removed by uninstall.ps1.
$script:InstallLog = ''
function Start-InstallLog {
  $path = $LogPath
  if (-not $path) {
    try {
      $dir = Join-Path $env:LOCALAPPDATA 'Xenon'
      New-Item -ItemType Directory -Path $dir -Force | Out-Null
      $path = Join-Path $dir 'setup.log'
    } catch { return }
  }
  try {
    Start-Transcript -Path $path -Append -Force | Out-Null
    $script:InstallLog = $path
  } catch { }
}
function Stop-InstallLog {
  if (-not $script:InstallLog) { return }
  try { Stop-Transcript | Out-Null } catch { }
}
function Show-InstallLogHint {
  if (-not $script:InstallLog) { return }
  Write-Host ''
  Write-Host '   A log of this install is in:' -ForegroundColor Gray
  Write-Host "     $($script:InstallLog)" -ForegroundColor Gray
  Write-Host '   Attach it to a bug report - it says which step failed.' -ForegroundColor DarkGray
}

# Unhandled terminating error: say what it was, in the log as well as on screen,
# instead of letting the window close over a red line nobody got to read.
trap {
  Write-Host ''
  Write-Host "   The install stopped: $($_.Exception.Message)" -ForegroundColor Red
  if ($_.InvocationInfo) {
    Write-Host "   at line $($_.InvocationInfo.ScriptLineNumber): $($_.InvocationInfo.Line.Trim())" -ForegroundColor DarkGray
  }
  Show-InstallLogHint
  Stop-InstallLog
  exit 1
}

# Read the version we are installing straight from package.json so the banner
# never drifts from the real release. Falls back gracefully if the file moved.
function Get-AppVersion {
  try {
    $pkg = Get-Content (Join-Path $root 'package.json') -Raw -ErrorAction Stop | ConvertFrom-Json
    if ($pkg.version) { return [string]$pkg.version }
  } catch { }
  return 'unknown'
}

# Compose the "XENON" wordmark from fixed-width (7x6) ASCII glyphs. Building it
# programmatically - rather than as one hand-typed here-string - guarantees the
# columns line up perfectly: every glyph row is exactly 7 chars, joined by a
# single space, so all five letters stay in register. Plain ASCII only (no
# box-drawing) so it renders identically under Windows PowerShell 5.1 regardless
# of the console code page. Single-quoted strings keep the backtick in the "N"
# literal.
function Get-BannerLines {
  $glyphs = @{
    'X' = @('__   __', '\ \ / /', ' \ V / ', '  > <  ', ' / . \ ', '/_/ \_\')
    'E' = @(' _____ ', '| ____|', '| |__  ', '|  __| ', '| |___ ', '|_____|')
    'N' = @(' _   _ ', '| \ | |', '|  \| |', '| . ` |', '| |\  |', '|_| \_|')
    'O' = @(' _____ ', '|  _  |', '| | | |', '| | | |', '| |_| |', '|_____|')
  }
  $order = @('X', 'E', 'N', 'O', 'N')
  $lines = @()
  for ($r = 0; $r -lt 6; $r++) {
    $lines += (($order | ForEach-Object { $glyphs[$_][$r] }) -join ' ')
  }
  return $lines
}

# Animated "power-on" reveal: the wordmark is scanned in left-to-right with a
# bright leading edge (feels like it's being drawn by a beam), then pulses white
# once and settles to cyan. Uses absolute cursor positioning so all six rows
# animate together. Falls back to a plain static print when the console can't be
# positioned (output redirected / unattended install) so nothing ever hangs or
# prints garbage into a log. Indent keeps the art off the left edge.
function Write-BannerReveal {
  param([string[]]$Lines, [int]$Indent = 3)

  $pad = ' ' * $Indent
  $maxLen = ($Lines | ForEach-Object { $_.Length } | Measure-Object -Maximum).Maximum

  $canAnimate = $false
  try { $canAnimate = ([Environment]::UserInteractive -and -not [Console]::IsOutputRedirected) } catch { $canAnimate = $false }

  if (-not $canAnimate) {
    foreach ($line in $Lines) { Write-Host ($pad + $line) -ForegroundColor Cyan }
    return
  }

  try {
    # Reserve the six rows, then anchor to the top one (absolute buffer coords).
    foreach ($line in $Lines) { Write-Host '' }
    $top = [Console]::CursorTop - $Lines.Count

    for ($w = 1; $w -le $maxLen; $w++) {
      for ($r = 0; $r -lt $Lines.Count; $r++) {
        $line = $Lines[$r]
        if ($w -gt $line.Length) { continue }
        [Console]::SetCursorPosition(0, $top + $r)
        Write-Host ($pad + $line.Substring(0, $w - 1)) -NoNewline -ForegroundColor Cyan
        Write-Host $line.Substring($w - 1, 1) -NoNewline -ForegroundColor White
      }
      Start-Sleep -Milliseconds 12
    }

    # Settle: one quick white pulse, then cyan.
    foreach ($color in @('White', 'Cyan')) {
      for ($r = 0; $r -lt $Lines.Count; $r++) {
        [Console]::SetCursorPosition(0, $top + $r)
        Write-Host ($pad + $Lines[$r]) -NoNewline -ForegroundColor $color
      }
      Start-Sleep -Milliseconds 60
    }
    [Console]::SetCursorPosition(0, $top + $Lines.Count)
  } catch {
    # Any positioning failure mid-way: drop to a clean static render.
    Write-Host ''
    foreach ($line in $Lines) { Write-Host ($pad + $line) -ForegroundColor Cyan }
  }
}

# Type a short line out character-by-character for a subtle "terminal" feel.
# Static print when non-interactive.
function Write-Typed {
  param([string]$Text, [ConsoleColor]$Color = [ConsoleColor]::DarkCyan, [int]$DelayMs = 12)
  $canAnimate = $false
  try { $canAnimate = ([Environment]::UserInteractive -and -not [Console]::IsOutputRedirected) } catch { $canAnimate = $false }
  if (-not $canAnimate) { Write-Host $Text -ForegroundColor $Color; return }
  foreach ($ch in $Text.ToCharArray()) {
    Write-Host $ch -NoNewline -ForegroundColor $Color
    Start-Sleep -Milliseconds $DelayMs
  }
  Write-Host ''
}

# Can we redraw a single line in place? Same guard the banner uses: false when
# output is redirected or the session isn't interactive (unattended/logged
# installs), so those paths keep the plain blocking calls and never emit control
# characters or animate into a log file.
function Test-CanAnimate {
  try { return ([Environment]::UserInteractive -and -not [Console]::IsOutputRedirected) } catch { return $false }
}

# Animate an indeterminate spinner + elapsed seconds on one line while $While
# keeps returning $true, then wipe the line. Purely cosmetic reassurance for the
# long, SILENT steps (winget --silent, downloads, the /S native installer) that
# otherwise look frozen for a minute with zero output. Plain ASCII frames so it
# renders under any console code page; never touches the work it waits on. The
# caller must have already started that work asynchronously (a process, a job)
# so $While can observe it finishing.
function Show-Spinner {
  param([string]$Activity, [scriptblock]$While)
  if (-not (Test-CanAnimate)) { return }
  $frames = @('|', '/', '-', '\')
  $i = 0
  $start = Get-Date
  try {
    while (& $While) {
      $elapsed = [int]((Get-Date) - $start).TotalSeconds
      Write-Host ("`r  {0} {1}... ({2}s) " -f $frames[$i % $frames.Count], $Activity, $elapsed) -NoNewline -ForegroundColor DarkCyan
      $i++
      Start-Sleep -Milliseconds 120
    }
  } catch { }
  # Clear the spinner line so the next Write-Step prints cleanly over it.
  try {
    $width = [Console]::WindowWidth
    if ($width -lt 1) { $width = 80 }
    Write-Host ("`r" + (' ' * ($width - 1)) + "`r") -NoNewline
  } catch { Write-Host '' }
}

# Run a process to completion with a spinner instead of a dead console. Mirrors
# Start-Process -Wait -PassThru (returns the exit code); when the console can't
# animate it IS exactly that. Used for winget --silent and the /S native
# installer, whose windows produce no output in this console.
function Invoke-ProcessWithSpinner {
  param([string]$FilePath, [string[]]$ArgumentList, [string]$WorkingDirectory, [string]$Activity = 'Working')
  $params = @{ FilePath = $FilePath; PassThru = $true }
  if ($ArgumentList -and $ArgumentList.Count -gt 0) { $params.ArgumentList = $ArgumentList }
  if ($WorkingDirectory) { $params.WorkingDirectory = $WorkingDirectory }
  if (-not (Test-CanAnimate)) {
    $params.Wait = $true
    return (Start-Process @params).ExitCode
  }
  $proc = Start-Process @params
  Show-Spinner -Activity $Activity -While { -not $proc.HasExited }
  try { $proc.WaitForExit() } catch { }
  return $proc.ExitCode
}

# Download a file with a spinner. The work runs in a background job so the
# foreground can animate; on completion any download error is rethrown exactly
# as a direct Invoke-WebRequest would throw it, so every caller's existing
# try/catch + retry logic is unchanged. Falls back to a plain blocking
# Invoke-WebRequest when the console can't animate.
function Invoke-DownloadWithSpinner {
  param([string]$Uri, [string]$OutFile, [hashtable]$Headers, [int]$TimeoutSec = 120, [string]$Activity = 'Downloading')
  if (-not (Test-CanAnimate)) {
    Invoke-WebRequest -Uri $Uri -OutFile $OutFile -Headers $Headers -TimeoutSec $TimeoutSec -UseBasicParsing
    return
  }
  $job = Start-Job -ScriptBlock {
    param($u, $o, $h, $t)
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $u -OutFile $o -Headers $h -TimeoutSec $t -UseBasicParsing
  } -ArgumentList $Uri, $OutFile, $Headers, $TimeoutSec
  try {
    # 'NotStarted' too: Start-Job's transition to Running is asynchronous, and a
    # spinner that exits during that window would let the finally's forced
    # Remove-Job kill the in-flight download. -Wait on Receive-Job is the
    # backstop for the same reason (it also covers a spinner that threw).
    Show-Spinner -Activity $Activity -While { $job.State -eq 'NotStarted' -or $job.State -eq 'Running' }
    Receive-Job -Job $job -Wait -ErrorAction Stop | Out-Null
  } finally {
    Remove-Job -Job $job -Force -ErrorAction SilentlyContinue
  }
}

# Cosmetic-only intro: the animated "XENON" wordmark, the version being installed,
# and a short summary of what the installer sets up. Pure console output - it
# changes nothing about the install and is fully suppressed to a static render
# for unattended installs (XENON_INSTALL_MODE set) so logs stay clean.
function Show-Banner {
  param([string]$Version)

  Write-Host ''
  Write-BannerReveal -Lines (Get-BannerLines)
  Write-Host ''
  Write-Typed '        S M A R T   P C   D A S H B O A R D'
  Write-Host ''
  Write-Host '   ---------------------------------------------------' -ForegroundColor DarkGray
  Write-Host '    Version   ' -NoNewline -ForegroundColor Gray;      Write-Host "v$Version" -ForegroundColor White
  Write-Host '    Display   ' -NoNewline -ForegroundColor Gray;      Write-Host 'CORSAIR Xeneon Edge 14.5" LCD' -ForegroundColor White
  Write-Host '    Dashboard ' -NoNewline -ForegroundColor Gray;      Write-Host $url -ForegroundColor White
  Write-Host '    Project   ' -NoNewline -ForegroundColor Gray;      Write-Host 'https://github.com/marcimastro98/Xenon' -ForegroundColor White
  Write-Host '   ---------------------------------------------------' -ForegroundColor DarkGray
  Write-Host ''
  Write-Host '   This one-click setup will, only if needed:' -ForegroundColor Gray
  Write-Host '     - install Node.js, FFmpeg and hardware-sensor support' -ForegroundColor DarkGray
  Write-Host '     - set up the native Xenon Helper and PresentMon (FPS)' -ForegroundColor DarkGray
  Write-Host '     - start Xenon now and launch it automatically at login' -ForegroundColor DarkGray
  Write-Host ''
}

function Refresh-Path {
  $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = @($machinePath, $userPath, $env:Path) -join ';'
}

function Test-IsElevated {
  try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object System.Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch { }
  return $false
}

# -- Where node.exe is, for the launcher -------------------------------------
# start-hidden.vbs runs the engine, and it runs with whatever environment the
# per-logon scheduled task hands it - NOT with this installer's. Here node is
# resolved against the machine and user PATH freshly merged in (Refresh-Path),
# or against the usual install folders; there, neither is a given. A PC with
# node at F:\Nodejs installed every component cleanly, registered the task, and
# then never started the engine once - reported on Discord, Sep 2026, on a fresh
# install and on a full reinstall alike.
#
# So the launcher no longer has to guess: this writes down the exact node.exe
# this install checked, and start-hidden.vbs reads it before looking anywhere
# else. Beside setup.log and server.log - no elevation needed, survives an
# update of the install folder, and already removed by uninstall.ps1 with the
# rest of that folder.
$script:nodePathFile = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Xenon\node-path.txt' } else { '' }

function Save-NodePath {
  param([string]$NodePath)
  if (-not $NodePath -or -not $script:nodePathFile) { return }
  try {
    $dir = Split-Path -Parent $script:nodePathFile
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    # Unicode (UTF-16LE), read back by the launcher as Unicode: a profile name
    # can hold characters the system codepage cannot, and a path written in the
    # wrong encoding points nowhere.
    Set-Content -LiteralPath $script:nodePathFile -Value $NodePath -Encoding Unicode -Force
  } catch {
    # A launcher hint that could not be written is not worth failing an install
    # over - the launcher still has its own search to fall back on.
  }
}

function Get-NodePath {
  Refresh-Path
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $programFilesX86 = ${env:ProgramFiles(x86)}
  $candidates = @()
  if ($env:ProgramFiles) { $candidates += Join-Path $env:ProgramFiles 'nodejs\node.exe' }
  if ($programFilesX86) { $candidates += Join-Path $programFilesX86 'nodejs\node.exe' }
  if ($env:LOCALAPPDATA) { $candidates += Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe' }
  $candidates = $candidates | Where-Object { $_ -and (Test-Path $_) }

  if ($candidates.Count -gt 0) { return $candidates[0] }
  return $null
}

# -- Minimum Node.js version -------------------------------------------------
# The backend is a local HTTP server, so the Node.js running it matters.
# CVE-2026-111497 ("Node2Shell", a flaw in the Brotli decoder) is fixed in
# 22.23.4, 24.22.1 and 26.12.1; Node 18 and 20 are end of life and get no fixes
# at all, and the odd-numbered lines (23, 25) are short-lived and end of life
# too. A node.exe below that is upgraded instead of being used as found. Same
# rule as the native app's xenon-bootstrap.ps1; keep the two in lockstep.
function Get-NodeVersion([string]$Path) {
  try {
    $vi = (Get-Item -LiteralPath $Path).VersionInfo
    foreach ($raw in @($vi.ProductVersion, $vi.FileVersion)) {
      if (('' + $raw) -match '^\s*v?(\d+)\.(\d+)\.(\d+)') {
        return New-Object -TypeName Version -ArgumentList @([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])
      }
    }
  } catch { }
  return $null
}

function Test-NodeVersionSupported([string]$Path) {
  $v = Get-NodeVersion $Path
  if (-not $v) { return $false }
  switch ($v.Major) {
    22 { return ($v -ge [Version]'22.23.4') }
    24 { return ($v -ge [Version]'24.22.1') }
    26 { return ($v -ge [Version]'26.12.1') }
  }
  # Below 22, or 23 / 25: unsupported. A future major (27+) is accepted.
  return ($v.Major -ge 27)
}

# Brings a too-old Node.js up to the current LTS through winget. Returns the
# node.exe to use afterwards (the same one when nothing could be done: Xenon
# still runs on it, and the user is told plainly what to update).
function Update-NodeIfTooOld([string]$NodePath) {
  if (Test-NodeVersionSupported $NodePath) { return $NodePath }
  $old = Get-NodeVersion $NodePath
  Write-Host "Node.js $old at $NodePath is too old: it has a known security flaw (CVE-2026-111497) or is end of life." -ForegroundColor Yellow
  if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
    Write-Step 'Updating Node.js to the current LTS...'
    # upgrade covers a winget-installed Node; install covers one that winget
    # did not put there (it then adds the LTS beside it).
    if (-not (Invoke-WingetUpgrade -PackageId 'OpenJS.NodeJS.LTS')) {
      Invoke-WingetInstall -PackageId 'OpenJS.NodeJS.LTS' | Out-Null
    }
    $now = Get-NodePath
    if ($now) { $NodePath = $now }
  }
  if (-not (Test-NodeVersionSupported $NodePath)) {
    Write-Host "Node.js at $NodePath is still version $(Get-NodeVersion $NodePath). Please update it to the current LTS from https://nodejs.org (22.23.4, 24.22.1 or 26.12.1 or newer)." -ForegroundColor Yellow
  }
  return $NodePath
}

# Silent winget install with automatic retries. winget failures are very often
# transient (source sync, network hiccup) - and a component that failed on the
# first pass used to just scroll away as a yellow line, leaving the user to
# notice and re-run INSTALL.bat by hand (issue #87). Returns $true on success;
# $false when winget is missing or every attempt failed.
function Invoke-WingetInstall {
  param([string]$PackageId, [int]$Attempts = 2, [string[]]$ExtraArgs = @())
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) { return $false }
  $arguments = @(
    'install',
    '--id', $PackageId,
    '--exact',
    '--source', 'winget',
    '--accept-package-agreements',
    '--accept-source-agreements',
    '--silent'
  ) + @($ExtraArgs | Where-Object { $_ })
  for ($attempt = 1; $attempt -le $Attempts; $attempt++) {
    if ($attempt -gt 1) {
      Write-Host "  Retrying $PackageId (attempt $attempt of $Attempts)..." -ForegroundColor Yellow
      Start-Sleep -Seconds 5
    }
    $exitCode = Invoke-ProcessWithSpinner -FilePath $winget.Source -ArgumentList $arguments -Activity "Installing $PackageId"
    if ($exitCode -eq 0) { return $true }
    Write-Host "  winget exited with code $exitCode for $PackageId." -ForegroundColor Yellow
  }
  return $false
}

# Brings an installed package up to date. True when winget updated it; false
# when there was nothing to update (its usual answer) or the update failed,
# which the caller treats the same: what is installed keeps working as before.
function Invoke-WingetUpgrade {
  param([string]$PackageId, [string[]]$ExtraArgs = @())
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) { return $false }
  $arguments = @(
    'upgrade',
    '--id', $PackageId,
    '--exact',
    '--source', 'winget',
    '--accept-package-agreements',
    '--accept-source-agreements',
    '--silent'
  ) + @($ExtraArgs | Where-Object { $_ })
  $exitCode = Invoke-ProcessWithSpinner -FilePath $winget.Source -ArgumentList $arguments -Activity "Checking $PackageId for updates"
  return ($exitCode -eq 0)
}

function Install-NodeIfNeeded {
  $nodePath = Get-NodePath
  if ($nodePath) {
    $nodePath = Update-NodeIfTooOld $nodePath
    Write-Step "Node.js found: $nodePath"
    return $nodePath
  }

  Write-Step 'Node.js is missing. Installing Node.js LTS with Windows Package Manager...'
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host ''
    Write-Host 'Windows Package Manager (winget) is not available on this PC.' -ForegroundColor Yellow
    Write-Host 'The Node.js download page will open now. Install the LTS version, then run INSTALL.bat again.' -ForegroundColor Yellow
    Start-Process 'https://nodejs.org/'
    throw 'Node.js installation requires winget or a manual Node.js install.'
  }

  if (-not (Invoke-WingetInstall -PackageId 'OpenJS.NodeJS.LTS')) {
    throw 'winget could not install Node.js.'
  }

  $nodePath = Get-NodePath
  if (-not $nodePath) {
    throw 'Node.js was installed, but node.exe was not found yet. Restart Windows, then run INSTALL.bat again.'
  }

  $nodePath = Update-NodeIfTooOld $nodePath
  Write-Step "Node.js installed: $nodePath"
  return $nodePath
}

function Get-FfmpegPath {
  Refresh-Path
  $command = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $candidates = @()
  if ($env:ProgramFiles) { $candidates += Join-Path (Join-Path (Join-Path $env:ProgramFiles 'ffmpeg') 'bin') 'ffmpeg.exe' }
  if ($env:LOCALAPPDATA) {
    $localFfmpegBin = Join-Path (Join-Path (Join-Path $env:LOCALAPPDATA 'Microsoft') 'ffmpeg') 'bin'
    $candidates += Join-Path $localFfmpegBin 'ffmpeg.exe'
  }
  $candidates = $candidates | Where-Object { $_ -and (Test-Path $_) }

  if ($candidates.Count -gt 0) { return $candidates[0] }

  $wingetPackages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
  if (Test-Path $wingetPackages) {
    $wingetFfmpeg = Get-ChildItem -Path $wingetPackages -Filter ffmpeg.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($wingetFfmpeg) { return $wingetFfmpeg.FullName }
  }

  return $null
}

function Get-CurrentTaskUserId {
  try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    if ($identity -and $identity.Name -and $identity.Name.Contains('\')) { return $identity.Name }
  } catch { }

  if ($env:USERDOMAIN -and $env:USERNAME) { return "$($env:USERDOMAIN)\$($env:USERNAME)" }
  return $env:USERNAME
}

# ---------------------------------------------------------------------------
# The install root must be a REAL folder the user chose - never a temporary one.
#
# Double-clicking Xenon-x.y.z.zip in Explorer opens the zip VIEWER, and running
# INSTALL.bat from inside it makes Windows extract to
# %TEMP%\<guid>_Xenon-x.y.z.zip.<3 chars>\Xenon-x.y.z\. Everything installs and
# works from there, so nothing looks wrong - until Windows clears TEMP weeks
# later and the per-logon task points at a start-hidden.vbs that no longer
# exists ("Can not find script file ..."), taking the user's server\data with
# it. Detect that BEFORE installing anything and move the tree to the same
# canonical per-user root the native bootstrap uses.
# ---------------------------------------------------------------------------
function Get-VolatileRootReason([string]$Path) {
  if (-not $Path) { return $null }
  try { $full = [System.IO.Path]::GetFullPath($Path) } catch { $full = $Path }
  $full = $full.TrimEnd('\')

  foreach ($segment in $full.Split('\')) {
    # "Xenon-4.7.1.zip.0ed" - the zip viewer's extraction folder.
    if ($segment -match '\.zip($|\.)') {
      return 'inside a zip archive that Windows only opened temporarily'
    }
  }

  $tempRoots = @($env:TEMP, $env:TMP)
  if ($env:LOCALAPPDATA) { $tempRoots += (Join-Path $env:LOCALAPPDATA 'Temp') }
  if ($env:WINDIR) { $tempRoots += (Join-Path $env:WINDIR 'Temp') }
  foreach ($tempRoot in $tempRoots) {
    if (-not $tempRoot) { continue }
    try { $resolved = [System.IO.Path]::GetFullPath($tempRoot).TrimEnd('\') } catch { continue }
    if ([string]::Equals($full, $resolved, [StringComparison]::OrdinalIgnoreCase) -or
        $full.StartsWith("$resolved\", [StringComparison]::OrdinalIgnoreCase)) {
      return 'in the Windows temporary folder, which Windows empties on its own'
    }
  }

  return $null
}

# Copies the tree to %LOCALAPPDATA%\Programs\Xenon and re-runs the installer
# from there, then exits with the child's code. Never returns on success.
function Invoke-RelocateFromVolatileRoot([string]$Reason) {
  $dest = Join-Path $env:LOCALAPPDATA 'Programs\Xenon'

  Write-Host ''
  Write-Host "  Xenon is being installed from a temporary location - it is $Reason." -ForegroundColor Yellow
  Write-Host '  Installing from there works today and breaks in a few weeks, when' -ForegroundColor Yellow
  Write-Host '  Windows deletes that folder along with your Xenon settings.' -ForegroundColor Yellow
  Write-Host ''
  Write-Step "Moving Xenon to a permanent folder: $dest"

  try {
    New-Item -ItemType Directory -Path $dest -Force | Out-Null

    # node_modules is rebuilt at the destination by Install-NpmDependenciesIfNeeded.
    # server\data is only excluded when the destination ALREADY has one: a user
    # who has been running from the temp copy for weeks keeps their settings,
    # and a real install at the destination never has them overwritten.
    $robocopy = Join-Path $env:WINDIR 'System32\robocopy.exe'
    $copied = $false
    if (Test-Path $robocopy) {
      $roboArgs = @($root, $dest, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:1', '/W:1',
                    '/XD', (Join-Path $root 'node_modules'))
      if (Test-Path (Join-Path $dest 'server\data')) {
        $roboArgs += @('/XD', (Join-Path $root 'server\data'))
      }
      & $robocopy @roboArgs | Out-Null
      # robocopy: 0-7 are success codes, 8+ are real failures.
      $copied = ($LASTEXITCODE -lt 8)
      $global:LASTEXITCODE = 0
    }
    if (-not $copied) {
      Get-ChildItem -Path $root -Force | Where-Object { $_.Name -ne 'node_modules' } | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force -ErrorAction Stop
      }
    }
  } catch {
    Write-Host ''
    Write-Host "  Xenon could not copy itself to $dest ($($_.Exception.Message))." -ForegroundColor Red
    Write-Host '  Extract the Xenon zip to a normal folder yourself (for example' -ForegroundColor Gray
    Write-Host '  C:\Xenon or your Documents folder) and run INSTALL.bat from there.' -ForegroundColor Gray
    Write-Host ''
    exit 1
  }

  $relocatedInstaller = Join-Path $dest 'server\install.ps1'
  if (-not (Test-Path $relocatedInstaller)) {
    Write-Host ''
    Write-Host "  The copy to $dest is incomplete - install.ps1 is missing." -ForegroundColor Red
    Write-Host '  Extract the Xenon zip to a normal folder yourself and run INSTALL.bat from there.' -ForegroundColor Gray
    Write-Host ''
    exit 1
  }

  Write-Step 'Continuing the installation from the permanent folder...'
  $psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $childArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $relocatedInstaller)
  if ($Mode) { $childArgs += @('-Mode', $Mode) }
  if ($SkipNativeApp) { $childArgs += '-SkipNativeApp' }
  # Hand the log over with the install: the child appends to the same file, and
  # it cannot do that while this process still holds it open.
  $log = $script:InstallLog
  if ($log) { $childArgs += @('-LogPath', $log) }
  Stop-InstallLog
  & $psExe @childArgs
  exit $LASTEXITCODE
}

function Install-FfmpegIfNeeded {
  $ffmpegPath = Get-FfmpegPath
  if ($ffmpegPath) {
    Write-Step "FFmpeg found: $ffmpegPath"
    return $ffmpegPath
  }

  Write-Step 'FFmpeg is missing. Installing FFmpeg (required for AI voice, audio capture, and MP4 background conversion)...'
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host 'winget is not available. FFmpeg is required for AI voice features (wake word, TTS) and MP4 backgrounds.' -ForegroundColor Yellow
    Write-Host 'Download it from https://www.gyan.dev/ffmpeg/builds/ and add ffmpeg.exe to your PATH, then run INSTALL.bat again.' -ForegroundColor Yellow
    return $null
  }

  foreach ($packageId in @('Gyan.FFmpeg.Essentials', 'Gyan.FFmpeg')) {
    if (Invoke-WingetInstall -PackageId $packageId) {
      $ffmpegPath = Get-FfmpegPath
      if ($ffmpegPath) {
        Write-Step "FFmpeg installed: $ffmpegPath"
        return $ffmpegPath
      }
    }
  }

  Write-Host 'FFmpeg could not be installed automatically. AI voice and MP4 conversion will be unavailable.' -ForegroundColor Yellow
  Write-Host 'Download it from https://www.gyan.dev/ffmpeg/builds/ and add ffmpeg.exe to PATH, then run INSTALL.bat again.' -ForegroundColor Yellow
  return $null
}

# Which of the runtime dependencies the SERVER cannot load, asked of node itself.
#
# This used to be `Test-Path node_modules\<dep>`, and a folder is not a module: an
# npm install that was interrupted - a closed window, a dropped connection, an
# antivirus grabbing a file mid-write - leaves the directory behind with nothing
# usable in it. Test-Path says yes, `require('ws')` says MODULE_NOT_FOUND, and
# the two disagreed forever: the setup reported "dependencies already installed"
# and skipped the repair, the engine died on startup every time, and the app's
# "Try setup again" led straight back to the same skip. That loop is what was
# reported on Discord, with the engine's own error naming `ws` exactly.
#
# require.resolve is the very call the server makes, so agreeing with it is the
# only check that means anything. Run from $root, which is the folder whose
# node_modules the server resolves against.
function Get-UnloadableNodeDeps {
  param([string]$NodePath)

  # No node, no answer - report everything missing so the caller installs rather
  # than skipping on a question it could not ask.
  if (-not $NodePath) { return @($requiredNodeDeps) }

  $missing = @()
  foreach ($dep in $requiredNodeDeps) {
    # No spaces in the script, so it needs no quoting gymnastics of its own.
    $probe = "try{require.resolve('$dep');process.exit(0)}catch(e){process.exit(1)}"
    try {
      $probeProcess = Start-Process -FilePath $NodePath `
        -ArgumentList '-e', "`"$probe`"" `
        -WorkingDirectory $root `
        -Wait -PassThru -NoNewWindow
      if ($probeProcess.ExitCode -ne 0) { $missing += $dep }
    } catch {
      # A probe that cannot even run is not evidence the module is fine.
      $missing += $dep
    }
  }
  return @($missing)
}

# What to type when the setup could not do it for you.
#
# It used to say `npm install`, and after v4.11.6 that advice walks straight
# back into the wall this release exists to avoid: msedge-tts's preinstall guard
# is what breaks the install in the first place, so the manual command has to
# carry --ignore-scripts too. And because that flag also skips OUR postinstall,
# the link step has to be named beside it or the engine comes up without the
# shared modules the dashboard loads.
#
# One place, so the two commands cannot drift apart or be given by halves.
function Show-ManualInstallHint {
  Write-Host ''
  Write-Host '   Open a terminal and run BOTH of these:' -ForegroundColor Gray
  Write-Host "     cd /d `"$root`"" -ForegroundColor White
  Write-Host '     npm install --ignore-scripts' -ForegroundColor White
  Write-Host '     node tools\link-shared.mjs' -ForegroundColor White
  Write-Host '   The second is not optional - the first one skips it.' -ForegroundColor DarkGray
  Write-Host '   Then run INSTALL.bat again.' -ForegroundColor Gray
}

# Our OWN postinstall, run explicitly.
#
# package.json's postinstall is `node tools/link-shared.mjs`, which creates the
# junctions server\shared and widget\shared -> packages\core. They are not in
# the release tree (git-ignored, created at install time) and the dashboard
# serves /shared/src/*.js through them, so without this the engine starts and
# the page is missing its shared modules.
#
# npm ran it for us until the install above became --ignore-scripts, which skips
# our scripts along with the dependency tree's. Doing it here rather than
# re-enabling scripts keeps the reason in one place: we want OUR step, not
# theirs. Idempotent and soft-failing by design (see the script's own header),
# so it is safe to run on every pass, including one where nothing was installed.
function Restore-SharedFolderLinks {
  $linkScript = Join-Path $root 'tools\link-shared.mjs'
  if (-not (Test-Path $linkScript)) { return }   # trimmed tree: nothing to link
  $nodeForLink = Get-NodePath
  if (-not $nodeForLink) { return }              # reported already by the caller
  try {
    Start-Process -FilePath $nodeForLink -ArgumentList "`"$linkScript`"" `
      -WorkingDirectory $root -Wait -NoNewWindow | Out-Null
  } catch {
    Write-Host "  Could not create the shared folder links: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}

function Install-NpmDependenciesIfNeeded {
  # The widget needs all three runtime dependencies: ws (the server's WebSocket relay,
  # required to even start), koffi (RGB bridge) and msedge-tts (local AI voice). Only
  # skip the install when every one actually LOADS - a partial node_modules must not
  # pass, or the server crashes on require('ws').
  $deps = $requiredNodeDeps
  $probeNode = Get-NodePath
  $missing = Get-UnloadableNodeDeps -NodePath $probeNode
  if ($missing.Count -eq 0) {
    Write-Step 'Node.js dependencies already installed.'
    # Still ensure the junctions: a tree unzipped fresh has none, and the npm
    # install that would have made them is the very step being skipped here.
    Restore-SharedFolderLinks
    return
  }

  Write-Step 'Installing Node.js dependencies (ws, koffi, msedge-tts)...'
  Refresh-Path

  # Run npm by invoking node.exe directly on npm-cli.js. Do NOT resolve npm via
  # Get-Command: PowerShell returns npm.ps1 ahead of npm.cmd, and handing a .ps1 path to
  # cmd.exe makes Windows "open" it with its file association (Notepad) instead of running
  # it - npm never executes, returns exit code 0, node_modules stays empty, and the server
  # then crashes on require('ws'). node.exe is a real executable, so Start-Process
  # -NoNewWindow launches it reliably regardless of PATHEXT ordering.
  $nodePath = Get-NodePath
  if (-not $nodePath) {
    Write-Host 'Node.js not found. Install Node.js, then run the two commands under' -ForegroundColor Yellow
    Show-ManualInstallHint
    return
  }
  $nodeDir = Split-Path -Parent $nodePath
  $npmCli = Join-Path $nodeDir 'node_modules\npm\bin\npm-cli.js'
  $npmCmd = Join-Path $nodeDir 'npm.cmd'
  if (-not (Test-Path $npmCli) -and -not (Test-Path $npmCmd)) {
    Write-Host 'npm not found next to Node.js. Reinstall Node.js, then:' -ForegroundColor Yellow
    Show-ManualInstallHint
    return
  }

  # --ignore-scripts, and the reason is a dependency that refuses to be installed
  # by npm at all: msedge-tts declares `preinstall: npx only-allow pnpm`, a guard
  # whose whole purpose is to fail the install unless the caller is pnpm. On most
  # machines npx quietly satisfies it; on one where %APPDATA%\npm does not exist
  # (that folder only appears once something is installed globally, and cleanup
  # tools remove it) npx itself dies with ENOENT, the preinstall fails, npm aborts
  # the whole tree, and node_modules is left half-written - which is exactly the
  # broken install reported on Discord, with the engine then dying on
  # require('ws') at every launch.
  #
  # Nothing we need is lost by skipping scripts. ws has none. koffi's native
  # binary arrives as a per-platform PACKAGE (@koromix/koffi-<os>-<arch>), not as
  # a build step - its `install` script is only the fallback for a platform with
  # no prebuilt, and it is not one Xenon ships to. msedge-tts's only script is the
  # guard above. Verified by installing all three with --ignore-scripts and
  # calling into koffi's native layer.
  #
  # It is also the right default for an installer running on someone else's PC:
  # a dependency tree's lifecycle scripts are arbitrary code, and we do not need
  # any of it. What IS needed is our OWN postinstall, which --ignore-scripts also
  # skips - see Restore-SharedFolderLinks, called below.
  #
  # Registry/network hiccups make npm fail transiently, and a single failed pass
  # used to just tell the user to do it by hand (issue #87) - retry it instead.
  $maxAttempts = 3
  for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    if ($attempt -gt 1) {
      Write-Host "  Retrying npm install (attempt $attempt of $maxAttempts)..." -ForegroundColor Yellow
      Start-Sleep -Seconds 5
    }

    if (Test-Path $npmCli) {
      $process = Start-Process -FilePath $nodePath `
        -ArgumentList "`"$npmCli`"", 'install', '--ignore-scripts' `
        -WorkingDirectory $root `
        -Wait -PassThru -NoNewWindow
    } else {
      # Fallback: invoke npm.cmd explicitly (never npm.ps1) through cmd.exe.
      $process = Start-Process -FilePath $env:ComSpec `
        -ArgumentList '/c', "`"$npmCmd`"", 'install', '--ignore-scripts' `
        -WorkingDirectory $root `
        -Wait -PassThru -NoNewWindow
    }

    if ($process.ExitCode -ne 0) {
      Write-Host "  npm install failed (exit code $($process.ExitCode))." -ForegroundColor Yellow
      continue
    }

    # A zero exit code alone is not proof of success - the old npm.ps1/Notepad failure
    # returned 0 while installing nothing. Verify the modules actually LOAD, for the
    # same reason as the check above: a directory left behind by an interrupted
    # install passes any test that only asks whether a path exists.
    $stillMissing = Get-UnloadableNodeDeps -NodePath $nodePath
    if ($stillMissing.Count -eq 0) {
      Write-Step 'Node.js dependencies installed.'
      Restore-SharedFolderLinks
      return
    }
    Write-Host "  Dependencies still missing after npm install: $($stillMissing -join ', ')." -ForegroundColor Yellow
  }

  Write-Host "Node.js dependencies could not be installed after $maxAttempts attempts." -ForegroundColor Red
  Show-ManualInstallHint
}

function Get-LibreHardwareMonitorPath {
  Refresh-Path
  $candidates = @()

  # Program Files first (writable by administrators only, and the one place the
  # elevated sensor scripts accept), then winget's machine-wide portable folder
  # (an install made with --scope machine), then the per-user locations.
  if ($env:ProgramFiles) { $candidates += Join-Path $env:ProgramFiles 'LibreHardwareMonitor\LibreHardwareMonitor.exe' }
  $programFilesX86 = ${env:ProgramFiles(x86)}
  if ($programFilesX86) { $candidates += Join-Path $programFilesX86 'LibreHardwareMonitor\LibreHardwareMonitor.exe' }
  if ($env:ProgramFiles) {
    try {
      foreach ($packageDir in @(Get-ChildItem -Path (Join-Path $env:ProgramFiles 'WinGet\Packages') -Directory -Filter 'LibreHardwareMonitor*' -ErrorAction SilentlyContinue)) {
        $found = Get-ChildItem -Path $packageDir.FullName -Filter LibreHardwareMonitor.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $candidates += $found.FullName }
      }
    } catch { }
  }

  $command = Get-Command LibreHardwareMonitor.exe -ErrorAction SilentlyContinue
  if ($command) { $candidates += $command.Source }

  if ($env:LOCALAPPDATA) {
    $wingetPackages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    try {
      $packageDirs = @(Get-ChildItem -Path $wingetPackages -Directory -Filter 'LibreHardwareMonitor*' -ErrorAction SilentlyContinue)
      foreach ($packageDir in $packageDirs) {
        $found = Get-ChildItem -Path $packageDir.FullName -Filter LibreHardwareMonitor.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $candidates += $found.FullName }
      }
    } catch { }
  }

  if ($env:LOCALAPPDATA) { $candidates += Join-Path $env:LOCALAPPDATA 'Programs\LibreHardwareMonitor\LibreHardwareMonitor.exe' }

  foreach ($candidate in $candidates | Where-Object { $_ -and (Test-Path $_) }) {
    $libraryPath = Join-Path (Split-Path -Parent $candidate) 'LibreHardwareMonitorLib.dll'
    if (Test-Path $libraryPath) { return $candidate }
  }

  return ($candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1)
}

# LibreHardwareMonitor before 0.9.5 installs the WinRing0 kernel driver
# (CVE-2020-14979: any local user can read and write physical memory and MSRs
# through it) and Microsoft Defender flags it. cpu-temp.ps1 and gpu.ps1 refuse
# to load a library older than this; here an old install is brought up to date.
$script:lhmMinVersion = [Version]'0.9.5'

function Get-LibreHardwareMonitorLibVersion([string]$MonitorPath) {
  try {
    $lib = Join-Path (Split-Path -Parent $MonitorPath) 'LibreHardwareMonitorLib.dll'
    if (-not (Test-Path -LiteralPath $lib)) { return $null }
    $raw = '' + (Get-Item -LiteralPath $lib).VersionInfo.FileVersion
    if ($raw -match '^\s*(\d+)\.(\d+)(?:\.(\d+))?') {
      $build = if ($Matches[3]) { [int]$Matches[3] } else { 0 }
      return New-Object -TypeName Version -ArgumentList @([int]$Matches[1], [int]$Matches[2], $build)
    }
  } catch { }
  return $null
}

# True when the library sits where only administrators can write: Program Files
# (and winget's machine-wide Packages folder inside it). cpu-temp.ps1 and gpu.ps1
# load it ELEVATED only from there.
function Test-LibreHardwareMonitorPathTrusted([string]$MonitorPath) {
  foreach ($sf in @([Environment+SpecialFolder]::ProgramFiles, [Environment+SpecialFolder]::ProgramFilesX86)) {
    $pf = [Environment]::GetFolderPath($sf)
    if ($pf -and $MonitorPath.StartsWith($pf.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { return $true }
  }
  return $false
}

function Install-LibreHardwareMonitorIfNeeded {
  # An elevated install also installs the sensor service (enable-sensors.ps1),
  # which runs elevated and accepts LibreHardwareMonitor only from Program
  # Files. winget installs this portable package per user unless told otherwise.
  $scopeArgs = @()
  if (Test-IsElevated) { $scopeArgs = @('--scope', 'machine') }
  $monitorPath = Get-LibreHardwareMonitorPath
  if ($monitorPath -and $scopeArgs.Count -and -not (Test-LibreHardwareMonitorPathTrusted $monitorPath)) {
    Write-Host "LibreHardwareMonitor is installed per user ($monitorPath). Xenon's elevated sensor reader only loads it from Program Files, so a machine-wide copy is added..." -ForegroundColor Yellow
    if (Invoke-WingetInstall -PackageId $hardwareMonitorPackageId -ExtraArgs $scopeArgs) {
      $monitorPath = Get-LibreHardwareMonitorPath
    } else {
      Write-Host 'The machine-wide copy could not be installed. CPU temperature may stay hidden while Xenon runs with administrator rights.' -ForegroundColor Yellow
    }
  }
  if ($monitorPath) {
    $libVersion = Get-LibreHardwareMonitorLibVersion $monitorPath
    if (-not $libVersion -or $libVersion -lt $script:lhmMinVersion) {
      Write-Host "LibreHardwareMonitor $libVersion is older than $($script:lhmMinVersion) and uses the WinRing0 driver (CVE-2020-14979). Updating it..." -ForegroundColor Yellow
      if (Get-Command winget.exe -ErrorAction SilentlyContinue) { Invoke-WingetUpgrade -PackageId $hardwareMonitorPackageId -ExtraArgs $scopeArgs | Out-Null }
      $monitorPath = Get-LibreHardwareMonitorPath
      $libVersion = if ($monitorPath) { Get-LibreHardwareMonitorLibVersion $monitorPath } else { $null }
      if (-not $libVersion -or $libVersion -lt $script:lhmMinVersion) {
        Write-Host "LibreHardwareMonitor could not be updated to $($script:lhmMinVersion) or newer. CPU temperature stays hidden until it is updated: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases" -ForegroundColor Yellow
      }
    }
    if ($monitorPath) {
      Write-Step "LibreHardwareMonitor found: $monitorPath"
      return $monitorPath
    }
  }

  Write-Step 'LibreHardwareMonitor is missing. Installing it for automatic CPU temperature readings...'
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host 'winget is not available. CPU temperature will stay hidden until LibreHardwareMonitor is installed manually.' -ForegroundColor Yellow
    Write-Host 'Download it from: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases' -ForegroundColor Yellow
    return $null
  }

  if (-not (Invoke-WingetInstall -PackageId $hardwareMonitorPackageId -ExtraArgs $scopeArgs)) {
    Write-Host 'LibreHardwareMonitor could not be installed automatically. CPU temperature will stay hidden until it is installed manually.' -ForegroundColor Yellow
    return $null
  }

  $monitorPath = Get-LibreHardwareMonitorPath
  if ($monitorPath) {
    Write-Step "LibreHardwareMonitor installed: $monitorPath"
    return $monitorPath
  }

  Write-Host 'LibreHardwareMonitor was installed, but its executable was not found yet. Restart Windows if CPU temperature is still unavailable.' -ForegroundColor Yellow
  return $null
}

function Get-PawnIoDriver {
  try {
    return Get-CimInstance Win32_SystemDriver -Filter "Name = 'PawnIO'" -ErrorAction SilentlyContinue
  } catch { }
  return $null
}

function Install-PawnIoIfNeeded {
  $driver = Get-PawnIoDriver
  if ($driver) {
    Write-Step "PawnIO driver found: $($driver.State)"
    # Found is not enough: the LibreHardwareMonitor winget installs needs a
    # recent PawnIO, and with an older one the CPU readings stay empty while
    # this line said all was well (Discord, Oct 2026: a 7800X3D with no CPU
    # temperature until LHM's own window offered to update PawnIO). winget
    # does nothing when it is already current, so this costs only that check.
    if (Get-Command winget.exe -ErrorAction SilentlyContinue) { Invoke-WingetUpgrade -PackageId $pawnIoPackageId | Out-Null }
    $driver = Get-PawnIoDriver
    if ($driver -and $driver.State -ne 'Running') {
      try { & (Join-Path $env:WINDIR 'System32\sc.exe') start pawnio | Out-Null } catch { }
    }
    return
  }

  Write-Step 'PawnIO driver is missing. Installing it for low-level CPU sensor access...'
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host 'winget is not available. Some CPU temperature sensors may stay unavailable until PawnIO is installed manually.' -ForegroundColor Yellow
    return
  }

  if (-not (Invoke-WingetInstall -PackageId $pawnIoPackageId)) {
    Write-Host 'PawnIO could not be installed automatically. Some CPU temperature sensors may stay unavailable.' -ForegroundColor Yellow
    return
  }

  $driver = Get-PawnIoDriver
  if ($driver) {
    Write-Step "PawnIO installed: $($driver.State)"
  } else {
    Write-Host 'PawnIO was installed, but the driver is not visible yet. Restart Windows if CPU temperature is still unavailable.' -ForegroundColor Yellow
  }
}

function Install-PresentMonIfNeeded {
  $dir = Join-Path $filesDir 'presentmon'
  $exe = Join-Path $dir 'PresentMon.exe'
  if (Test-Path $exe) { Write-Step "PresentMon found: $exe"; return }

  Write-Step 'Installing PresentMon for real in-game FPS (including exclusive fullscreen)...'
  $maxAttempts = 3
  for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    if ($attempt -gt 1) {
      Write-Host "  Retrying the PresentMon download (attempt $attempt of $maxAttempts)..." -ForegroundColor Yellow
      Start-Sleep -Seconds 5
    }
    try {
      if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      # Pin the last classic 1.x release: its single-binary CLI (-output_stdout)
      # is what server/performance/fpsmon.js parses. (2.x uses a different service-based CLI.)
      # Pinned to the exact asset AND its SHA-256 (the same pair server.js uses
      # for the Settings button): the server runs this exe elevated for its ETW
      # session, so a release asset swapped upstream or a tampered download must
      # not get that far. Bump $pmUrl and $pmSha together.
      $pmUrl = 'https://github.com/GameTechDev/PresentMon/releases/download/v1.10.0/PresentMon-1.10.0-x64.exe'
      $pmSha = 'e57a2f8ee1de1ef1a5516d875f1b115e881943cd729fe9c5a2f88b1dc79a8a3b'
      $part = "$exe.download"
      Invoke-DownloadWithSpinner -Uri $pmUrl -OutFile $part -Headers @{ 'User-Agent' = 'XenonEdgeHub' } -TimeoutSec 120 -Activity 'Downloading PresentMon'
      if (-not (Test-Path $part)) { throw 'download did not produce PresentMon.exe' }
      $got = (Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash
      if ($got -ne $pmSha) {
        Remove-Item -LiteralPath $part -Force -ErrorAction SilentlyContinue
        throw "PresentMon checksum mismatch (expected $pmSha, got $got)"
      }
      Move-Item -LiteralPath $part -Destination $exe -Force
      Write-Step "PresentMon installed: $exe"; return
    } catch {
      if ($attempt -eq $maxAttempts) {
        Write-Host "PresentMon could not be installed automatically ($($_.Exception.Message)). In-game FPS will fall back to the windowed-only method until PresentMon.exe is placed in server\presentmon\." -ForegroundColor Yellow
      }
    }
  }
}

function Install-ICueSdkIfNeeded {
  # The download, the pinned version/hash and the licence rationale live in
  # icue-sdk-update.ps1, the single source of truth shared with the in-app fetch
  # button on the lighting page. Invoke it as a CHILD process (never dot-source)
  # so its exit code can't abort the installer.
  $script = Join-Path $filesDir 'icue-sdk-update.ps1'
  if (-not (Test-Path $script)) {
    Write-Host 'icue-sdk-update.ps1 not found; skipping the iCUE SDK component (CORSAIR RGB stays unavailable).' -ForegroundColor Yellow
    return
  }
  Write-Step 'Setting up the CORSAIR iCUE SDK component for RGB lighting...'
  $psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  try {
    & $psExe -NoProfile -ExecutionPolicy Bypass -File $script -SdkDir (Join-Path $filesDir 'icue-sdk')
  } catch {
    Write-Host "The iCUE SDK component could not be installed automatically ($($_.Exception.Message)). Everything else works normally; CORSAIR RGB control stays unavailable until it is fetched from the lighting page." -ForegroundColor Yellow
  }
}

function Install-XenonHelperIfNeeded {
  # The helper download + required-version gate live in helper-update.ps1, the
  # single source of truth shared with the in-app self-update (server.js runs the
  # same script at boot to refresh an outdated exe). Invoke it as a CHILD process
  # (never dot-source it) so its exit code can't abort the installer.
  $script = Join-Path $filesDir 'helper-update.ps1'
  if (-not (Test-Path $script)) {
    Write-Host 'helper-update.ps1 not found; skipping the Xenon Helper (the PowerShell fallback path is used).' -ForegroundColor Yellow
    return
  }
  Write-Step 'Setting up the Xenon Helper (native media/game-mode companion)...'
  $psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  # The download is verified in Node (release-asset-cli.js) against the signed
  # release list, so the script is handed the node.exe this install already
  # checked. Without one it fails closed, and the server installs the helper
  # itself, verified, once it runs.
  $helperArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script, '-InstallIfMissing', '-HelperDir', (Join-Path $filesDir 'helper'))
  $nodeForHelper = Get-NodePath
  if ($nodeForHelper) { $helperArgs += @('-NodePath', $nodeForHelper) }
  try {
    & $psExe @helperArgs
  } catch {
    Write-Host "The Xenon Helper could not be installed automatically ($($_.Exception.Message)). Xenon works fine without it - media and game detection simply use the classic PowerShell path until server\helper\xenon-helper.exe appears." -ForegroundColor Yellow
  }
}

function Register-StartupTask {
  Write-Step 'Registering startup task in Task Scheduler...'
  # Remove old Startup folder shortcut if left over from a previous install
  $startup = [Environment]::GetFolderPath([Environment+SpecialFolder]::Startup)
  $oldLnk = Join-Path $startup "$appName.lnk"
  if (Test-Path $oldLnk) { Remove-Item $oldLnk -Force }

  # A task can be REGISTERED and switched OFF, in which case nothing ever starts
  # Xenon and every symptom looks like a broken install: the app waits on a
  # backend that is never coming, and reinstalling "does nothing" because the
  # files were never the problem. Windows offers that switch in Task Manager
  # under "Startup apps", and cleanup tools reach it too (reported on Discord,
  # Aug 2026 on a machine where nobody had touched it). Re-registering below
  # already turns it back on, because -Force replaces the whole definition, but
  # it does it in silence. This is the one moment we can say what was wrong.
  $wasDisabled = $false
  try {
    $existing = Get-ScheduledTask -TaskName $appName -ErrorAction Stop
    $wasDisabled = ($existing.State -eq 'Disabled') -or ($existing.Settings.Enabled -eq $false)
  } catch { }

  $taskUser = Get-CurrentTaskUserId
  $isElevated = Test-IsElevated
  # Always normal rights: the engine's files are the user's to change, so an
  # elevated task would hand administrator rights to whatever changed them. The
  # sensors that need those rights come from the sensor service instead.
  $runLevel = 'Limited'
  if (-not $isElevated) {
    Write-Host 'CPU temperature sensors on some systems require elevated access.' -ForegroundColor Yellow
    Write-Host 'For full automatic CPU temperature support, run INSTALL.bat once as Administrator.' -ForegroundColor Yellow
  }
  $action   = New-ScheduledTaskAction -Execute (Join-Path $env:WINDIR 'System32\wscript.exe') -Argument "`"$runner`"" -WorkingDirectory $filesDir
  $trigger  = New-ScheduledTaskTrigger -AtLogon -User $taskUser
  $principal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel $runLevel
  # The two battery flags are NOT cosmetic and NOT defaults we can leave alone:
  # New-ScheduledTaskSettingsSet turns BOTH on unless told otherwise, so every
  # laptop install so far refused to start Xenon while on battery and STOPPED it
  # the moment the charger came out (reported on Discord, Aug 2026): the task
  # read "Stop On Battery Mode, No Start On Batteries". A dashboard that
  # disappears when you unplug is indistinguishable from a crash.
  $settings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries

  try {
    Register-ScheduledTask `
      -TaskName $appName `
      -Action $action `
      -Trigger $trigger `
      -Principal $principal `
      -Settings $settings `
      -Force | Out-Null
  } catch {
    Write-Host "PowerShell task registration failed: $($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host 'Retrying with schtasks.exe...' -ForegroundColor Yellow

    $schtasks = Join-Path $env:WINDIR 'System32\schtasks.exe'
    $taskRun = '"{0}" "{1}"' -f (Join-Path $env:WINDIR 'System32\wscript.exe'), $runner
    & $schtasks /Create /TN $appName /TR $taskRun /SC ONLOGON /RL LIMITED /F | Out-Host
    if ($LASTEXITCODE -ne 0) {
      throw "schtasks.exe could not register the startup task (exit code $LASTEXITCODE)."
    }
    # schtasks.exe has no switch for the battery conditions, so the task it
    # creates carries the same two defaults described above. Try to clear them
    # through the cmdlets anyway, best-effort, because this branch only runs
    # when those cmdlets already failed once.
    try {
      $task = Get-ScheduledTask -TaskName $appName -ErrorAction Stop
      $task.Settings.DisallowStartIfOnBatteries = $false
      $task.Settings.StopIfGoingOnBatteries = $false
      Set-ScheduledTask -InputObject $task -ErrorAction Stop | Out-Null
    } catch {
      Write-Host 'Xenon will not start while this PC runs on battery (Task Scheduler default). Fix it in Task Scheduler > Xenon Edge Widget > Properties > Conditions.' -ForegroundColor Yellow
    }
  }

  if ($wasDisabled) {
    Write-Host 'Xenon startup task was switched OFF on this PC and has been switched back on.' -ForegroundColor Yellow
    Write-Host 'Xenon never does that itself. Windows (Task Manager > Startup apps) and cleanup or' -ForegroundColor Gray
    Write-Host 'antivirus tools can, and while it is off nothing starts the dashboard when you sign in.' -ForegroundColor Gray
  }
  # Registering is not the same as having registered: if the task somehow ends
  # up off anyway, say so here rather than let the user find out at the next
  # sign-in, when there is nothing on screen to explain it.
  try {
    $registered = Get-ScheduledTask -TaskName $appName -ErrorAction Stop
    if ($registered.State -eq 'Disabled') {
      Write-Host 'The startup task is registered but still switched off. Turn it on in Task Manager > Startup apps (Xenon), or run: schtasks /Change /TN "Xenon Edge Widget" /ENABLE' -ForegroundColor Yellow
    }
  } catch { }
}

# -- "Installed apps" entry ---------------------------------------------------
# Xenon installs from a folder, not from an MSI, so Windows had no idea it was
# there: nothing under Settings > Apps > Installed apps, nothing in Control
# Panel. The only way out was UNINSTALL.bat, and someone who no longer has the
# folder open in Explorer has no way to guess that it exists. What people do
# instead is delete the folder - which takes the files and leaves behind every
# footprint outside them. Chief among those: the per-logon tasks, which keep
# firing at scripts that are gone, so Windows raises
# "Can not find script file ...\server\start-hidden.vbs" in a modal at every
# single sign-in, forever, with nothing left on the machine to explain where it
# comes from (reported on Discord, Sep 2026, from a 4.0.0 folder run straight
# out of Downloads). Registering here puts Xenon where Windows users actually
# look for it, and hands the removal to the script that knows about the tasks.
#
# Per-user (HKCU) to match the install: no admin rights needed, and it belongs
# to the account that installed it rather than to everyone on the PC.
#
# On a native install the kiosk's own NSIS entry (also "Xenon", written by the
# Tauri bundle) sits beside this one. Both roads end in a clean machine: ours
# runs the NSIS uninstaller as one of its steps, and the NSIS one removes only
# the kiosk and leaves this entry in place, so the rest is still one click away.
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XenonEdge'

function Register-UninstallEntry {
  Write-Step 'Registering Xenon in Windows "Installed apps"...'
  $bat = Join-Path $root 'UNINSTALL.bat'
  if (-not (Test-Path -LiteralPath $bat)) {
    Write-Host 'UNINSTALL.bat is not in the install folder - skipping the "Installed apps" entry rather than registering one whose Uninstall button leads nowhere.' -ForegroundColor Yellow
    return
  }
  $values = [ordered]@{
    DisplayName     = 'Xenon'
    DisplayVersion  = (Get-AppVersion)
    Publisher       = 'marcimastro98'
    InstallLocation = $root
    UninstallString = ('"{0}"' -f $bat)
    NoModify        = 1
    NoRepair        = 1
  }
  # "Uninstall" in Windows' own list must not stop to ask questions in a console
  # the user never opened, so the quiet form skips the confirmation prompt. It is
  # the same script either way.
  $ps1 = Join-Path $filesDir 'uninstall.ps1'
  if (Test-Path -LiteralPath $ps1) {
    $psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $values['QuietUninstallString'] = ('"{0}" -NoProfile -ExecutionPolicy Bypass -File "{1}" -Yes' -f $psExe, $ps1)
  }
  foreach ($candidate in @(
    (Join-Path $root 'apps\native\src-tauri\icons\icon.ico'),
    (Join-Path $env:LOCALAPPDATA 'Xenon\xenon-native.exe')
  )) {
    if (Test-Path -LiteralPath $candidate) { $values['DisplayIcon'] = $candidate; break }
  }
  # The size Windows shows beside the entry, in KB. Best-effort: a blank column
  # is not worth failing the install over, and node_modules makes the walk the
  # slowest thing here.
  try {
    $bytes = (Get-ChildItem -LiteralPath $root -Recurse -File -Force -ErrorAction SilentlyContinue |
      Measure-Object -Property Length -Sum).Sum
    if ($bytes) { $values['EstimatedSize'] = [int][math]::Round($bytes / 1KB) }
  } catch { }

  try {
    if (-not (Test-Path -LiteralPath $uninstallKey)) { New-Item -Path $uninstallKey -Force | Out-Null }
    foreach ($name in $values.Keys) {
      $type = if ($values[$name] -is [int]) { 'DWord' } else { 'String' }
      New-ItemProperty -Path $uninstallKey -Name $name -Value $values[$name] -PropertyType $type -Force | Out-Null
    }
    Write-Host 'Xenon is now listed in Settings > Apps > Installed apps, with an Uninstall button.' -ForegroundColor Gray
  } catch {
    Write-Host "Could not register the 'Installed apps' entry: $($_.Exception.Message). UNINSTALL.bat in the install folder still removes everything." -ForegroundColor Yellow
  }
}

function Test-WidgetServer {
  try {
    $response = Invoke-WebRequest -Uri "$url/status" -UseBasicParsing -TimeoutSec 2
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Get-WidgetServerProcesses {
  try {
    $resolvedServerPath = (Resolve-Path $serverPath).Path
    return @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
      Where-Object { $_.CommandLine -and $_.CommandLine -like "*$resolvedServerPath*" })
  } catch { }
  return @()
}

# -- A SECOND Xenon, installed somewhere else --------------------------------
# Everything above asks about THIS install: our node, running our server.js. That
# was the whole picture while there was one way to install Xenon. There are two
# now - INSTALL.bat unpacks and runs wherever the zip was extracted (a Downloads
# folder, typically), while the setup .exe always installs into
# %LOCALAPPDATA%\Programs\Xenon - and somebody who was told to "reinstall over the
# top" with the other one ends up with both.
#
# The two cannot coexist: port 3030 belongs to whichever started first. And the
# checks around it could not tell them apart. Test-WidgetServer asks whether
# ANYTHING answers on 3030, Stop-WidgetServer only knows how to stop OUR node, so
# a setup run over an older folder install went: something is answering, stop it
# (nothing matched, so nothing stopped), wait for the port (never freed), start
# our engine (dies instantly on EADDRINUSE), ask whether something answers - the
# OLD one still does - and report a clean, successful install. Every time, on
# every rerun, with no error anywhere. Reported on Discord by someone who ran the
# 4.11.7 setup twice and restarted in between, still on the install he had.
#
# So this half of the file has to be able to see the other install. Same rule
# uninstall.ps1 uses, in miniature: a server.js is far too common a name to go
# killing node processes over, but a server.js sitting next to one of our own
# PowerShell hosts is unmistakably ours.
$xenonServerMarkers = @('media.ps1', 'gpu.ps1', 'performance.ps1', 'deck-actions.ps1')

function Get-XenonServerDirFromCommandLine($commandLine) {
  if (-not $commandLine) { return $null }
  $needle = '\server\server.js'
  # IndexOf rather than -like: a legal Windows path may contain [ and ], which
  # -like would read as wildcards.
  $at = $commandLine.IndexOf($needle, [System.StringComparison]::OrdinalIgnoreCase)
  while ($at -ge 0) {
    $upTo = $commandLine.Substring(0, $at + $needle.Length)
    # An unquoted command line runs several paths together, so try every
    # drive-letter start and let the filesystem say which one is real.
    foreach ($start in [regex]::Matches($upTo, '[A-Za-z]:\\')) {
      $path = $upTo.Substring($start.Index)
      if (Test-Path -LiteralPath $path -PathType Leaf) {
        $dir = Split-Path -Parent $path
        foreach ($m in $xenonServerMarkers) {
          if (Test-Path -LiteralPath (Join-Path $dir $m) -PathType Leaf) { return $dir }
        }
      }
    }
    $at = $commandLine.IndexOf($needle, $at + 1, [System.StringComparison]::OrdinalIgnoreCase)
  }
  return $null
}

# Every running Xenon engine on this PC, ours included, as
# @{ ProcessId; ServerDir }.
function Get-AllXenonEngines {
  try {
    return @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop |
      ForEach-Object {
        $dir = Get-XenonServerDirFromCommandLine $_.CommandLine
        if ($dir) { [pscustomobject]@{ ProcessId = [int]$_.ProcessId; ServerDir = $dir } }
      })
  } catch { }
  return @()
}

# Who is actually holding port 3030:
#   'free'    - nobody
#   'ours'    - this install's engine (or we could not read the listener and one
#               of ours is running, which is no evidence of a stranger)
#   'foreign' - a Xenon engine from another folder; $script:foreignServerDir says
#               which one
#   'other'   - something on the port that is not Xenon at all
#
# The unknown-listener case deliberately resolves in our favour: reading the TCP
# table can fail, and treating that as "a stranger has the port" would restart a
# perfectly healthy engine on every setup run.
$script:foreignServerDir = ''
function Get-Port3030Identity {
  $script:foreignServerDir = ''
  $answering = Test-WidgetServer
  $owner = 0
  try {
    $conn = @(Get-NetTCPConnection -LocalPort 3030 -State Listen -ErrorAction Stop)
    if ($conn.Count -gt 0) { $owner = [int]$conn[0].OwningProcess }
  } catch { }
  if (-not $answering -and $owner -le 0) { return 'free' }

  $ourPids = @(Get-WidgetServerProcesses | ForEach-Object { [int]$_.ProcessId })
  if ($owner -le 0) { return $(if ($ourPids.Count -gt 0) { 'ours' } else { 'other' }) }
  if ($ourPids -contains $owner) { return 'ours' }

  $engine = @(Get-AllXenonEngines | Where-Object { $_.ProcessId -eq $owner })
  if ($engine.Count -gt 0) {
    $script:foreignServerDir = Split-Path -Parent $engine[0].ServerDir
    return 'foreign'
  }
  # A listener we cannot attribute, with one of ours running, is far more likely
  # to be ours seen through a failed lookup than a stranger.
  if ($ourPids.Count -gt 0) { return 'ours' }
  return 'other'
}

# Stop the Xenon engine that is holding the port when it is not ours. Only ever a
# process Get-AllXenonEngines has already identified as a Xenon engine, so no
# unrelated node is ever touched.
function Stop-ForeignWidgetServer {
  $dir = $script:foreignServerDir
  foreach ($engine in (Get-AllXenonEngines)) {
    if ((Split-Path -Parent $engine.ServerDir) -eq $dir) {
      try {
        Stop-Process -Id $engine.ProcessId -Force -ErrorAction Stop
        Write-Step "Stopped the Xenon engine still running from $dir (PID $($engine.ProcessId))."
      } catch {
        Write-Host "Could not stop the Xenon engine running from $dir (PID $($engine.ProcessId)): $($_.Exception.Message)" -ForegroundColor Yellow
      }
    }
  }
}

function Stop-WidgetServer {
  $processes = @(Get-WidgetServerProcesses)
  foreach ($process in $processes) {
    try {
      Stop-Process -Id $process.ProcessId -Force -ErrorAction Stop
      Write-Step "Stopped existing widget server (PID $($process.ProcessId)) so elevated sensor access can take effect."
    } catch {
      Write-Host "Could not stop existing widget server (PID $($process.ProcessId)): $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
}

function Start-WidgetServer {
  param([switch]$RestartExisting)

  # WHO is on the port, not merely whether somebody is. "Something answers on
  # 3030" used to be the whole test, and a Xenon from another folder answers it
  # just as convincingly as ours - which is how a setup could run to a cheerful
  # end while leaving the machine on the install it started with. See
  # Get-Port3030Identity.
  $who = Get-Port3030Identity
  if ($who -eq 'foreign') {
    Write-Host ''
    Write-Host "Another Xenon is already running from $script:foreignServerDir and holds port 3030." -ForegroundColor Yellow
    Write-Host 'Stopping it so this install can take over. Remove that copy when you get a chance:' -ForegroundColor Gray
    Write-Host "  $script:foreignServerDir\UNINSTALL.bat" -ForegroundColor White
    Write-Host '  (or Settings > Apps > Installed apps, if it registered an entry there)' -ForegroundColor DarkGray
    Stop-ForeignWidgetServer
    for ($i = 0; $i -lt 20; $i++) {
      Start-Sleep -Milliseconds 300
      if ((Get-Port3030Identity) -ne 'foreign') { break }
    }
  } elseif ($who -eq 'other') {
    Write-Host ''
    Write-Host 'Port 3030 is held by a program that is not Xenon. The engine cannot start while it is.' -ForegroundColor Yellow
    Write-Host '  Find it with:  Get-Process -Id (Get-NetTCPConnection -LocalPort 3030 -State Listen).OwningProcess' -ForegroundColor White
  } elseif ($who -eq 'ours') {
    if ($RestartExisting) {
      Stop-WidgetServer
      for ($i = 0; $i -lt 10; $i++) {
        Start-Sleep -Milliseconds 300
        if (-not (Test-WidgetServer)) { break }
      }
    } else {
      Write-Step 'Widget server is already running.'
      return
    }
  }

  # A just-stopped instance (e.g. the old service's node during a reinstall)
  # can keep port 3030 bound for a few seconds after it stops answering HTTP;
  # a fresh node started in that window dies on EADDRINUSE and the user ends
  # up with no backend at all. Wait for the listener to actually vanish.
  for ($i = 0; $i -lt 30; $i++) {
    if (-not (Get-NetTCPConnection -LocalPort 3030 -State Listen -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 500
  }

  # Written immediately before the launch, so the launcher - here and at every
  # logon from now on - starts the same node this install verified, whatever
  # PATH it is handed. See Save-NodePath.
  Save-NodePath (Get-NodePath)

  Write-Step 'Starting the widget server in the background...'
  Start-Process -FilePath (Join-Path $env:WINDIR 'System32\wscript.exe') -ArgumentList ('"' + $runner + '"') -WorkingDirectory $filesDir

  # Success is OUR engine holding the port, not an answer from the port. The
  # difference is the whole bug: our node dies on EADDRINUSE in milliseconds and
  # the other install keeps answering, so the old test passed on a start that had
  # already failed.
  for ($i = 0; $i -lt 10; $i++) {
    Start-Sleep -Milliseconds 500
    $who = Get-Port3030Identity
    if ($who -eq 'ours') { return }
    if ($who -eq 'foreign') { break }
  }
  if ($script:foreignServerDir) {
    Write-Host ''
    Write-Host "   The engine could not start: another Xenon, in $script:foreignServerDir," -ForegroundColor Red
    Write-Host '   is still holding port 3030. Remove that copy and run this setup again:' -ForegroundColor Yellow
    Write-Host "     $script:foreignServerDir\UNINSTALL.bat" -ForegroundColor White
    Write-Host '   Nothing here is broken - there are simply two Xenons on this PC.' -ForegroundColor Gray
    return
  }

  # Five seconds and nothing answering is not "still starting" - node is spawned
  # by start-hidden.vbs with the window hidden, so it either bound the port in
  # that time or it died. Calling it a maybe is what closed the loop reported on
  # Discord: the setup ended cheerfully, the app still had no engine, its splash
  # offered "Try setup again", and this ran again to the same cheerful end.
  #
  # The engine writes down why it failed since v4.11.6 (server/engine/startup-log.js),
  # so there is now something to point at rather than a shrug - and since
  # v4.11.9 start-hidden.vbs writes into the same file when it cannot find a
  # node.exe to start, which is the failure that used to leave it empty.
  Write-Host ''
  Write-Host '   The engine did not answer after starting it.' -ForegroundColor Red
  Write-Host '   Everything is installed - it is the start itself that failed, so running' -ForegroundColor Yellow
  Write-Host '   this setup again will not change anything.' -ForegroundColor Yellow
  $engineLog = Join-Path $env:LOCALAPPDATA 'Xenon\server.log'
  if (Test-Path $engineLog) {
    Write-Host ''
    Write-Host '   The engine wrote down why:' -ForegroundColor Gray
    try {
      Get-Content -Path $engineLog -Tail 6 -ErrorAction Stop |
        ForEach-Object { Write-Host "     $_" -ForegroundColor DarkGray }
    } catch { }
    Write-Host ''
    Write-Host "   Full log: $engineLog" -ForegroundColor Gray
  } else {
    Write-Host ''
    Write-Host "   Nothing was written to $engineLog either - so the launcher" -ForegroundColor Gray
    Write-Host '   itself never ran. Check that the task "Xenon Edge Widget" is enabled in' -ForegroundColor Gray
    Write-Host '   Task Manager > Startup apps, and that nothing is blocking .vbs scripts.' -ForegroundColor Gray
  }
  Write-Host '   Send that with a bug report - it names the cause.' -ForegroundColor DarkGray
}

# The backend must run in the USER'S interactive session - never as a session-0
# Windows service. An early v4 beta registered it as a WinSW service; Windows
# isolates services from the interactive desktop, which silently broke every
# desktop integration: Deck open app/site/file, SMTC media detection, hotkeys,
# window actions, screen capture and TTS audio. This removes that service from
# machines that still have it, so the per-logon task can own startup again.
function Remove-BackendServiceIfPresent {
  if (-not (Get-Service -Name 'XenonEdgeService' -ErrorAction SilentlyContinue)) { return $true }
  if (-not (Test-IsElevated)) {
    Write-Host 'An earlier beta registered the Xenon backend as a Windows service, which breaks app launching and media detection.' -ForegroundColor Yellow
    Write-Host 'Run INSTALL.bat once as Administrator so it can be removed.' -ForegroundColor Yellow
    return $false
  }
  try {
    Write-Step 'Removing the old backend Windows service (the backend now runs in your session)...'
    $script = Join-Path (Split-Path -Parent $PSScriptRoot) 'service\uninstall-service.ps1'
    if (Test-Path $script) {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
      if ($LASTEXITCODE -ne 0) { throw "service uninstaller exited with code $LASTEXITCODE" }
    } else {
      & sc.exe stop 'XenonEdgeService' 2>$null | Out-Null
      & sc.exe delete 'XenonEdgeService' 2>$null | Out-Null
    }
    # The SCM keeps the registration alive ("delete pending") until the service
    # process fully exits - and the node backend shuts down gracefully over a few
    # seconds. Wait it out so the fresh backend doesn't race the dying one for
    # port 3030 (Start-WidgetServer additionally waits for the listener to clear).
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Service -Name 'XenonEdgeService' -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) {
      Start-Sleep -Milliseconds 500
    }
    return $true
  } catch {
    Write-Host "Could not remove the backend service: $($_.Exception.Message)" -ForegroundColor Yellow
    return $false
  }
}

# Windows 11 claims touch swipes that start at the screen edge for its own
# gestures (taskbar reveal, Start, notification centre), so the native app's
# "swipe up to the desktop" gesture loses the race on the touchscreen. The only
# switch Windows honours is the MACHINE policy AllowEdgeSwipe=0 under HKLM (the
# HKCU twin is silently ignored), which needs elevation, and the shell only
# re-reads it when Explorer restarts or the user signs in - so this applies it
# and restarts Explorer once. Native installs only; UNINSTALL.bat removes it.
# Mouse/keyboard and the taskbar itself are unaffected - only the touch
# edge-swipe gesture is reserved for Xenon.
function Disable-WindowsEdgeSwipe {
  $key = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI'
  # Clean up the value older builds wrote under HKCU - Windows ignores it there.
  try { Remove-ItemProperty -Path 'HKCU:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI' -Name 'AllowEdgeSwipe' -ErrorAction Stop } catch { }
  try {
    $current = (Get-ItemProperty -Path $key -Name 'AllowEdgeSwipe' -ErrorAction SilentlyContinue).AllowEdgeSwipe
    if ($current -eq 0) { return } # already applied - never restart Explorer on a re-run
    if (-not (Test-IsElevated)) {
      Write-Host 'Note: Windows may intercept the touchscreen swipe-up gesture (it opens Start/taskbar instead of Xenon).' -ForegroundColor Yellow
      Write-Host 'Rerun INSTALL.bat once as Administrator to reserve the edge swipe for Xenon.' -ForegroundColor Yellow
      return
    }
    if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
    New-ItemProperty -Path $key -Name 'AllowEdgeSwipe' -PropertyType DWord -Value 0 -Force | Out-Null
    Write-Step 'Reserved the touchscreen bottom-edge swipe for Xenon (Windows edge gestures off).'
    # Explorer only reads this policy at startup/sign-in; restart it so the
    # gesture works right away instead of after the next sign-out.
    try {
      Stop-Process -Name explorer -Force -ErrorAction Stop
      Start-Sleep -Milliseconds 1200
      if (-not (Get-Process -Name explorer -ErrorAction SilentlyContinue)) { Start-Process 'explorer.exe' }
      Write-Step 'Restarted Windows Explorer to apply the gesture change immediately.'
    } catch {
      Write-Host 'Sign out and back in once to finish applying the gesture change.' -ForegroundColor Yellow
    }
  } catch {
    Write-Host "Could not adjust the Windows edge-swipe policy: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}

# Install the native kiosk app (Tauri/NSIS) from its bundled installer if one
# shipped with this release (built by `npm run native:build`). It ensures the
# WebView2 runtime and sets its own login autostart. Entirely optional: the
# browser and iCUE iframe surfaces work from the service without it.
function Install-NativeAppIfPresent {
  # An exe already on disk does NOT short-circuit outright: re-running the
  # installer over an old or broken shell must keep repairing/upgrading it
  # (README promises exactly that). The version-aware skip lives in the
  # download branch below, once the latest release version is known - the
  # bootstrap-launched case (fresh shell just installed by the setup) lands
  # there as "already current" and skips the pointless re-download.
  #
  # /NOBOOTSTRAP is inert on current installers (the post-install hook that
  # honoured it is gone - the app now offers the bootstrap from its splash
  # instead, see run_backend_bootstrap in lib.rs). It is still passed because a
  # dev machine can have an older locally-built setup.exe in the branch below,
  # and there the flag is what breaks the install->bootstrap->install recursion.
  $installedExe = Get-NativeAppExe
  $root = Split-Path -Parent $PSScriptRoot
  $dirs = @(
    (Join-Path $root 'installers'),
    (Join-Path $root 'apps\native\src-tauri\target\release\bundle\nsis')
  )
  # 1) A locally-built bundle - only present on a dev machine that ran
  # `npm run native:build`. A downloaded release source zip has neither dir.
  foreach ($dir in $dirs) {
    if (-not (Test-Path $dir)) { continue }
    $exe = Get-ChildItem -Path $dir -Filter '*-setup.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($exe) {
      try {
        Write-Step "Installing the native Xenon app ($($exe.Name))..."
        Invoke-ProcessWithSpinner -FilePath $exe.FullName -ArgumentList '/S', '/NOBOOTSTRAP' -Activity 'Installing the native app' | Out-Null
        return $true
      } catch {
        Write-Host "Native app install failed: $($_.Exception.Message)" -ForegroundColor Yellow
        return $false
      }
    }
  }
  # 2) The normal case: no local bundle. Download the signed *-setup.exe from the latest
  # GitHub release (a beta engine: its own), the asset the dashboard's install button uses
  # (install-native.ps1); without it "Native app" got no app and fell back to the browser.
  $maxAttempts = 2
  for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    if ($attempt -gt 1) {
      Write-Host "  Retrying the native app download (attempt $attempt of $maxAttempts)..." -ForegroundColor Yellow
      Start-Sleep -Seconds 5
    }
    try {
      Write-Step 'Downloading the native Xenon app installer...'
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      $headers = @{ 'User-Agent' = 'XenonEdgeHub'; 'Accept' = 'application/vnd.github+json' }
      $relPath = if ((Get-AppVersion) -match '^v?(\d+\.\d+\.\d+-[0-9A-Za-z.-]+)$') { "tags/v$($Matches[1])" } else { 'latest' }
      $release = Invoke-RestMethod -Uri "https://api.github.com/repos/marcimastro98/Xenon/releases/$relPath" -Headers $headers -TimeoutSec 25
      $asset = $release.assets | Where-Object { $_.name -like '*-setup.exe' } | Select-Object -First 1
      if (-not $asset) {
        Write-Host 'The native app installer is not attached to the latest release yet - you can install it later from the dashboard: Settings -> General.' -ForegroundColor Gray
        return $false
      }
      # Version-aware skip: an installed shell that already matches the latest
      # release needs no re-download (the setup.exe bootstrap path always lands
      # here - the shell it just installed IS the latest). An unreadable version
      # falls through to a reinstall, which doubles as the repair path.
      if ($installedExe) {
        $installedVer = ''
        try { $installedVer = ('' + (Get-Item $installedExe).VersionInfo.ProductVersion).Trim() -replace '^[vV]', '' } catch { }
        $latestVer = ('' + $release.tag_name).Trim() -replace '^[vV]', ''
        if ($installedVer -and $latestVer -and $installedVer -eq $latestVer) {
          Write-Step "Native app already up to date (v$installedVer)."
          return $true
        }
      }
      # The installer runs silently (/S), so it is held to the same check as
      # every update: the release's SHA256SUMS must carry a valid signature
      # from the pinned key, and the file must hash to its line. Node does the
      # check (native-installer-cli.js, shared with the dashboard's one-tap
      # install); anything that does not verify is deleted and never run.
      $dlDir = Join-Path $PSScriptRoot 'data\native-installer'
      $nodeExe = Get-NodePath
      if (-not $nodeExe) { throw 'Node.js is not available to verify the download' }
      $verifier = Join-Path $PSScriptRoot 'native-installer-cli.js'
      New-Item -ItemType Directory -Path $dlDir -Force | Out-Null
      # Start-Process with the answer written to a file, like the other node
      # calls here: a native command's stderr under ErrorActionPreference Stop
      # would otherwise turn any warning line into a terminating error.
      $answerFile = Join-Path $dlDir 'verify.json'
      Remove-Item -LiteralPath $answerFile -Force -ErrorAction SilentlyContinue
      Start-Process -FilePath $nodeExe -ArgumentList "`"$verifier`"", "`"$dlDir`"" `
        -WorkingDirectory $PSScriptRoot -Wait -NoNewWindow -RedirectStandardOutput $answerFile | Out-Null
      $verified = $null
      try { $verified = (Get-Content -LiteralPath $answerFile -Raw).Trim() | ConvertFrom-Json } catch { }
      Remove-Item -LiteralPath $answerFile -Force -ErrorAction SilentlyContinue
      if (-not $verified -or -not $verified.ok) {
        $why = if ($verified -and $verified.error) { $verified.error } else { 'no answer' }
        if ($why -eq 'no_installer') {
          Write-Host 'The native app installer is not attached to the latest release yet - you can install it later from the dashboard: Settings -> General.' -ForegroundColor Gray
          return $false
        }
        throw "the installer could not be verified ($why)"
      }
      $exe = [string]$verified.path
      # Hashed again right before it starts, so a file swapped after the check
      # is refused too.
      if (-not (Test-Path -LiteralPath $exe) -or ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant() -ne ([string]$verified.sha256).ToLowerInvariant())) {
        throw 'the installer changed after it was verified'
      }
      Write-Step 'Installing the native Xenon app (verified)...'
      Invoke-ProcessWithSpinner -FilePath $exe -ArgumentList '/S', '/NOBOOTSTRAP' -Activity 'Installing the native app' | Out-Null
      return $true
    } catch {
      if ($attempt -eq $maxAttempts) {
        Write-Host "Could not download the native app installer: $($_.Exception.Message). You can install it later from the dashboard: Settings -> General." -ForegroundColor Yellow
        return $false
      }
    }
  }
  return $false
}

# Resolve the installed native app exe. The Tauri NSIS bundle installs per-user
# (installMode currentUser) into %LOCALAPPDATA%\Xenon; the binary keeps the
# cargo name (xenon-native.exe), not the product name. Fall back to the NSIS
# uninstall registry key in case a future bundle changes the location - note
# its InstallLocation value is stored WITH literal quotes.
function Get-NativeAppExe {
  $dirs = @((Join-Path $env:LOCALAPPDATA 'Xenon'))
  try {
    $reg = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Xenon' -ErrorAction Stop
    if ($reg.InstallLocation) { $dirs += $reg.InstallLocation.Trim('"') }
  } catch { }
  foreach ($dir in ($dirs | Select-Object -Unique)) {
    foreach ($name in @('xenon-native.exe', 'Xenon.exe')) {
      $path = Join-Path $dir $name
      if (Test-Path $path) { return $path }
    }
  }
  return $null
}

# Launch the freshly installed kiosk. The silent NSIS install never starts the
# app, and the app registers its own login autostart only on first run - so
# without this the user ends the install with nothing on screen. Safe to call
# when already running: the app is single-instance and just refocuses.
function Start-NativeAppIfInstalled {
  $exe = Get-NativeAppExe
  if (-not $exe) { return $false }
  try {
    Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
    return $true
  } catch {
    Write-Host "Could not start the native app: $($_.Exception.Message)" -ForegroundColor Yellow
    return $false
  }
}

# Ask which surface to set up. BOTH modes set up the shared backend (per-logon
# task); only Native additionally installs the Tauri kiosk app. iCUE mode installs
# nothing Tauri-related - the user imports the iCUE widget into iCUE themselves,
# and can switch to the native app later from the dashboard Settings. Set
# XENON_INSTALL_MODE=native|icue to run unattended.
function Read-InstallMode {
  # The -Mode parameter wins: the setup.exe bootstrap launches this script
  # elevated, and environment variables don't survive -Verb RunAs.
  if ($Mode -eq 'native' -or $Mode -eq 'icue') { return $Mode }
  if ($env:XENON_INSTALL_MODE -eq 'native' -or $env:XENON_INSTALL_MODE -eq 'icue') { return $env:XENON_INSTALL_MODE }
  Write-Host ''
  Write-Host '   How do you want to use Xenon on the CORSAIR Xeneon Edge?' -ForegroundColor Cyan
  Write-Host ''
  Write-Host '   [1] Native app       ' -NoNewline -ForegroundColor White
  Write-Host 'Dedicated full-screen kiosk - sharper and' -ForegroundColor Gray
  Write-Host '                        independent of iCUE. Recommended (beta).' -ForegroundColor DarkGray
  Write-Host ''
  Write-Host '   [2] iCUE / Browser   ' -NoNewline -ForegroundColor White
  Write-Host 'Show the same dashboard inside Corsair iCUE' -ForegroundColor Gray
  Write-Host '                        or in any web browser at' -ForegroundColor DarkGray
  Write-Host "                        $url" -ForegroundColor DarkGray
  Write-Host ''
  $choice = Read-Host '  Enter 1 or 2 (default 1)'
  if ($choice.Trim() -eq '2') { return 'icue' }
  return 'native'
}

# Record the chosen surface so the dashboard can adapt (e.g. offer the native
# app from Settings when the user is on iCUE). Written into DATA_DIR (server/data),
# which is never HTTP-reachable; the server reads it and exposes only a status.
function Write-InstallModeMarker {
  param([string]$Mode)
  try {
    $dataDir = Join-Path $PSScriptRoot 'data'
    if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Path $dataDir -Force | Out-Null }
    $payload = [pscustomobject]@{ mode = $Mode; at = (Get-Date).ToString('o') } | ConvertTo-Json -Compress
    Set-Content -Path (Join-Path $dataDir 'install-mode.json') -Value $payload -Encoding UTF8
  } catch { }
}

# Snapshot of what is actually on disk after the install steps ran. Used for
# the automatic second pass on anything that failed (issue #87) and for the
# clear OK/MISSING summary at the end - a failed component must never again be
# just a yellow line that scrolled away.
function Get-ComponentStatus {
  return [ordered]@{
    'Node.js'               = [bool](Get-NodePath)
    # Asked of node, not of the filesystem. This entry decides two things: the
    # OK/MISSING summary the user reads at the end, and whether the retry pass
    # re-runs the npm install. A path check reported OK for a node_modules an
    # interrupted install had left half-written, so the summary said everything
    # was installed, the retry never fired, and the engine died on require('ws')
    # every time. See Get-UnloadableNodeDeps.
    'Dashboard libraries'   = ((Get-UnloadableNodeDeps -NodePath (Get-NodePath)).Count -eq 0)
    'FFmpeg (AI voice)'     = [bool](Get-FfmpegPath)
    'LibreHardwareMonitor'  = [bool](Get-LibreHardwareMonitorPath)
    'PawnIO driver'         = [bool](Get-PawnIoDriver)
    'PresentMon (game FPS)' = (Test-Path (Join-Path $filesDir 'presentmon\PresentMon.exe'))
    'Xenon Helper'          = (Test-Path (Join-Path $filesDir 'helper\xenon-helper.exe'))
  }
}

# One automatic second pass over whatever failed (every installer is an
# idempotent "IfNeeded", so re-running only touches the missing pieces).
function Invoke-ComponentRetryPass {
  $status = Get-ComponentStatus
  $failed = @($status.GetEnumerator() | Where-Object { -not $_.Value } | ForEach-Object { $_.Key })
  if ($failed.Count -eq 0) { return }
  Write-Host ''
  Write-Step "Retrying components that did not install on the first pass: $($failed -join ', ')..."
  if ($failed -contains 'Node.js') { try { Install-NodeIfNeeded | Out-Null } catch { } }
  if ($failed -contains 'Dashboard libraries') { Install-NpmDependenciesIfNeeded }
  if ($failed -contains 'FFmpeg (AI voice)') { Install-FfmpegIfNeeded | Out-Null }
  if ($failed -contains 'LibreHardwareMonitor') { Install-LibreHardwareMonitorIfNeeded | Out-Null }
  if ($failed -contains 'PawnIO driver') { Install-PawnIoIfNeeded }
  if ($failed -contains 'PresentMon (game FPS)') { Install-PresentMonIfNeeded }
  if ($failed -contains 'Xenon Helper') { Install-XenonHelperIfNeeded }
}

function Write-ComponentSummary {
  $status = Get-ComponentStatus
  Write-Host ''
  Write-Host '   Components:' -ForegroundColor Gray
  foreach ($entry in $status.GetEnumerator()) {
    if ($entry.Value) {
      Write-Host ('     [OK]      {0}' -f $entry.Key) -ForegroundColor Green
    } else {
      Write-Host ('     [MISSING] {0}' -f $entry.Key) -ForegroundColor Yellow
    }
  }
  if (-not $status['Dashboard libraries']) {
    Write-Host ''
    Write-Host '   The dashboard libraries are REQUIRED - check your connection and run INSTALL.bat again.' -ForegroundColor Red
  }
}

$appVersion = Get-AppVersion
Show-Banner -Version $appVersion

# From here on, everything printed is also written down. Started AFTER the
# banner on purpose: the intro is cosmetic and animated, and a log wants the
# steps, not the frames.
Start-InstallLog

# Before ANY component is installed or any task is registered: refuse to make a
# temporary folder the permanent home of the backend (never returns if it fires).
$volatileReason = Get-VolatileRootReason $root
if ($volatileReason) { Invoke-RelocateFromVolatileRoot $volatileReason }

$installMode = Read-InstallMode
$installerElevated = Test-IsElevated
Install-NodeIfNeeded | Out-Null
Install-NpmDependenciesIfNeeded
Install-FfmpegIfNeeded | Out-Null
Install-LibreHardwareMonitorIfNeeded | Out-Null
Install-PawnIoIfNeeded | Out-Null
Install-PresentMonIfNeeded
Install-XenonHelperIfNeeded
Install-ICueSdkIfNeeded
# Anything that failed above gets ONE automatic second pass before the backend
# starts (the dashboard libraries are required for it to even boot).
Invoke-ComponentRetryPass
# The free local AI provider (Ollama + Whisper.cpp) is OPT-IN: it is NOT set up
# here so the installer stays fast for everyone. When the user actually switches
# Xenon AI to the local provider, the dashboard (Settings -> Xenon AI) downloads
# Whisper on demand and links to the Ollama installer.
# The backend starts via the per-logon scheduled task and runs IN the user's
# session - the only place SMTC media, Deck app/site launching, hotkeys, window
# actions and screen capture can work. (A session-0 service cannot touch the
# interactive desktop; see Remove-BackendServiceIfPresent.) Migrate old beta
# installs off the service first, then register the task and start the backend.
Remove-BackendServiceIfPresent | Out-Null
Register-StartupTask
# Elevated: the sensors that need administrator rights get their own service,
# under Program Files; the engine itself stays at normal rights.
if ($installerElevated) {
  try { & (Join-Path $PSScriptRoot 'enable-sensors.ps1') -NoRestart | Out-Null }
  catch { Write-Host "The sensor service could not be installed: $($_.Exception.Message)" -ForegroundColor Yellow }
}
Register-UninstallEntry
Start-WidgetServer -RestartExisting:$installerElevated

# Record the chosen surface, then act on it. Native installs the Tauri kiosk;
# iCUE installs nothing Tauri-related and points the user at the iframe URL.
Write-InstallModeMarker -Mode $installMode
$nativeLaunched = $false
if ($installMode -eq 'native') {
  # Reserve the touchscreen edge swipe before the kiosk appears, so its
  # swipe-up-to-desktop gesture wins over Windows' Start/taskbar gestures.
  Disable-WindowsEdgeSwipe
  if ($SkipNativeApp) {
    # The kiosk is already on screen - it is what started this install - so it
    # needs neither installing nor launching. Its splash is probing 3030 and
    # takes over on its own the moment the server below comes up.
    Write-Step 'Native Xenon app is already running - left untouched.'
    $nativeLaunched = $true
  } elseif (Install-NativeAppIfPresent) {
    Write-Step 'Native Xenon app installed (full-screen kiosk on the Xeneon Edge).'
    $nativeLaunched = Start-NativeAppIfInstalled
    if (-not $nativeLaunched) {
      Write-Host 'Could not launch the native app automatically - start "Xenon" from the Start menu.' -ForegroundColor Yellow
    }
  } else {
    Write-Host 'The native app could not be installed automatically (offline, or not yet attached to the release). You can install it anytime from the dashboard: Settings -> General.' -ForegroundColor Gray
  }
} else {
  Write-Step 'iCUE mode selected - backend installed; the native app was skipped.'
  Write-Host 'To show the dashboard in iCUE: open Corsair iCUE, add a Web/HTML widget and point it at the URL below.' -ForegroundColor Gray
  Write-Host 'You can switch to the native app anytime from the dashboard: Settings -> General.' -ForegroundColor Gray
}

# Native launched -> the kiosk IS the dashboard; opening a browser tab on top of
# it would be confusing. Every other outcome still gets the browser.
if ($nativeLaunched) {
  Write-Step 'Native Xenon app started - it will also launch automatically at login.'
} else {
  Write-Step 'Opening the dashboard...'
  Start-Process $url
}

Write-ComponentSummary

Write-Host ''
Write-Host '   ---------------------------------------------------' -ForegroundColor DarkGray
Write-Host "   All set - Xenon v$appVersion is installed and running." -ForegroundColor Green
Write-Host '   It will start automatically every time you sign in to Windows.' -ForegroundColor Gray
Write-Host ''
Write-Host '   Open the dashboard in iCUE or any browser at:' -ForegroundColor Gray
Write-Host "     $url" -ForegroundColor White
if (-not $installerElevated) {
  Write-Host ''
  Write-Host '   Tip: for automatic CPU temperature on hardware that requires' -ForegroundColor Yellow
  Write-Host '   admin sensor access, rerun INSTALL.bat once as Administrator.' -ForegroundColor Yellow
}
Write-Host '   ---------------------------------------------------' -ForegroundColor DarkGray
Show-InstallLogHint
Stop-InstallLog
