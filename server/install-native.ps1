# -------------------------------------------------------------------------
# install-native.ps1 - one-click install of the native Xenon kiosk app,
# triggered from the dashboard (POST /api/native/install).
#
# Launches the native app's NSIS installer silently. The DOWNLOAD is not done
# here: server.js fetches Xenon-Setup-x64.exe through native-installer.js, which
# checks it against the release's Ed25519-signed SHA256SUMS with the pinned key,
# and only then starts this script with the verified file and its signed hash.
# This script refuses to run anything it was not handed that way, and hashes the
# file once more right before launching it, so a path that skipped the check (or
# a file changed after it) is never executed silently.
#
# When the backend runs as the LocalSystem service (session 0), a GUI/user
# install must run in the INTERACTIVE user session, so we hand off through a
# one-shot scheduled task in that user's context; when the backend runs in the
# user session (dev), we launch directly.
#
# Best-effort and fail-soft: every step is wrapped so a failure just leaves the
# user on iCUE/browser (they can retry). On success it records install-mode.json
# = native so the dashboard stops offering the install.
# -------------------------------------------------------------------------

[CmdletBinding()]
param(
  # The installer server.js downloaded and verified, and the SHA-256 the signed
  # SHA256SUMS records for it. Both are required: there is no unverified path.
  [string]$InstallerPath,
  [string]$ExpectedSha256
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
$Repo = 'marcimastro98/Xenon'
. (Join-Path $PSScriptRoot 'install\native-app-dirs.ps1')

# Progress marker the dashboard polls (GET /api/native/install-status) so the
# install button can show downloading -> installing -> done/error instead of a
# single optimistic "launched" that looks frozen (the install is silent, so there
# is no window to watch). Best-effort: a write failure never aborts the install.
function Write-InstallStatus([string]$State, [string]$Err) {
  try {
    $dir = Join-Path $PSScriptRoot 'data'
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $obj = [ordered]@{ state = $State; error = $Err; at = (Get-Date).ToString('o') }
    # WriteAllText = UTF-8 WITHOUT a BOM. Windows PowerShell's `-Encoding UTF8`
    # prepends one, and JSON.parse on the Node side rejects a BOM'd payload -
    # which froze the dashboard's progress feedback on the first message forever.
    [System.IO.File]::WriteAllText((Join-Path $dir 'native-install-status.json'), ($obj | ConvertTo-Json -Compress))
  } catch { }
}

$lock = $null
try {
  $dataDir = Join-Path $PSScriptRoot 'data'
  $dlDir = Join-Path $dataDir 'native-installer'
  New-Item -ItemType Directory -Path $dlDir -Force | Out-Null

  # 1) Only ever run the file server.js verified, from the folder it downloads
  # into. A missing or malformed hash means the caller skipped verification, and
  # the answer to that is to run nothing.
  if (-not $InstallerPath -or -not $ExpectedSha256 -or $ExpectedSha256 -notmatch '^[0-9a-fA-F]{64}$') {
    # No Write-Error here: under 'Stop' it would throw into the catch below and
    # overwrite the reason code the dashboard maps to a sentence.
    Write-InstallStatus 'error' 'integrity_missing'; exit 2
  }
  $exe = [System.IO.Path]::GetFullPath($InstallerPath)
  $dlRoot = [System.IO.Path]::GetFullPath($dlDir).TrimEnd('\') + '\'
  if (-not $exe.StartsWith($dlRoot, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    Write-InstallStatus 'error' 'integrity_missing'; exit 2
  }

  # 2) Hash it again immediately before running it. server.js already checked it
  # against the signed manifest, but the file sat on disk in between, and this is
  # the last moment anything can still refuse to execute a substituted binary.
  #
  # The hash is computed from a handle that is then KEPT OPEN until the installer
  # has started. It allows other readers (the installer itself opens its own
  # file) but no writer and no delete or rename, so the bytes that were hashed
  # are the bytes that run: hashing by path and launching by path left a window
  # in which the file could be swapped between the two.
  $lock = [System.IO.File]::Open($exe, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { $actual = ([System.BitConverter]::ToString($sha.ComputeHash($lock))).Replace('-', '') } finally { $sha.Dispose() }
  if ($actual -ne $ExpectedSha256.ToUpperInvariant()) {
    $lock.Dispose(); $lock = $null
    Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue
    Write-InstallStatus 'error' 'hash_mismatch'; exit 3
  }
  Write-InstallStatus 'installing' ''

  # 3) Launch the silent installer in the right session, then start the app:
  # the silent NSIS install never launches it, and the kiosk registers its own
  # login autostart only on first run.
  $isSystem = [System.Security.Principal.WindowsIdentity]::GetCurrent().IsSystem
  if ($isSystem) {
    # Running as LocalSystem: bounce through a one-shot interactive-user task so
    # the per-user install lands in the logged-in user's profile, not SYSTEM's.
    # The task runs a tiny cmd runner: install silently, then start the kiosk
    # (%LOCALAPPDATA% expands in the interactive user's context, where the
    # per-user NSIS bundle installs).
    $user = (Get-CimInstance Win32_ComputerSystem).UserName
    if (-not $user) { Write-Error 'No interactive user is logged on.'; exit 4 }
    $runner = Join-Path $dlDir 'install-and-launch.cmd'
    Set-Content -Path $runner -Encoding ASCII -Value @(
      '@echo off',
      ('"' + $exe + '" /S /NOBOOTSTRAP'),
      'if exist "%LOCALAPPDATA%\Xenon\xenon-native.exe" start "" "%LOCALAPPDATA%\Xenon\xenon-native.exe"'
    )
    $taskName = 'XenonInstallNativeOnce'
    try { schtasks /Delete /TN $taskName /F 2>$null | Out-Null } catch { }
    # /IT = run only when that user is logged on, in their interactive session.
    schtasks /Create /TN $taskName /TR "`"$runner`"" /SC ONCE /ST 00:00 /RU "$user" /IT /F | Out-Null
    schtasks /Run /TN $taskName | Out-Null
    # The installer starts in the user's session, out of our hands; keep the
    # hash handle until it is seen running (or give up after a minute), so the
    # file the task launches is still the one that was hashed.
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
      $seen = $null
      try { $seen = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -eq $exe } | Select-Object -First 1 } catch { }
      if ($seen) { break }
      Start-Sleep -Milliseconds 500
    }
    $lock.Dispose(); $lock = $null
    # The task self-cleans on the next run of this script; leaving it is harmless.
    # We handed off to the interactive task and can't observe its result from here,
    # so leave the marker on 'installing' - the dashboard's poll times out gently.
    Write-InstallStatus 'installing' ''
  }
  else {
    # Backend runs in the user session already: install, then start the kiosk
    # (single-instance, so a second launch just refocuses).
    $proc = Start-Process -FilePath $exe -ArgumentList '/S', '/NOBOOTSTRAP' -PassThru
    # Started from the file the hash handle still holds: released only now.
    $lock.Dispose(); $lock = $null
    $proc.WaitForExit()
    # Where the setup put it: a reinstall keeps a folder the person chose.
    $appExe = Get-NativeAppExe
    if ($appExe) {
      try { Start-Process -FilePath $appExe -WorkingDirectory (Split-Path -Parent $appExe) } catch { }
      Write-InstallStatus 'done' ''
    } else {
      Write-InstallStatus 'error' 'launch_missing'
    }
  }

  # 4) Record that native is now the chosen surface (hides the dashboard promo).
  try {
    $payload = [pscustomobject]@{ mode = 'native'; at = (Get-Date).ToString('o') } | ConvertTo-Json -Compress
    Set-Content -Path (Join-Path $dataDir 'install-mode.json') -Value $payload -Encoding UTF8
  } catch { }

  exit 0
}
catch {
  try { if ($lock) { $lock.Dispose() } } catch { }
  Write-InstallStatus 'error' $_.Exception.Message
  Write-Error $_.Exception.Message
  exit 1
}
