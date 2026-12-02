# Dot-sourced by install.ps1, install-native.ps1 and uninstall.ps1. The Xenon
# app's setup (Tauri NSIS, per user) proposes %LOCALAPPDATA%\Xenon but installs
# wherever the person points it, and its next setups keep that folder. A tester
# moved the app into the folder the engine lives in (Discord, Dec 2026): looking
# only in %LOCALAPPDATA%\Xenon, the dashboard then reported a finished install as
# failed and the full uninstall left the app behind with its entry gone. The
# app's "Installed apps" entry names its real folder, quoted by NSIS.

# The app's entry; a test points this at a key of its own.
$NativeAppEntryKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Xenon'

# The folder the entry names comes first: every setup rewrites it, so it is the
# app in use even if an older copy was left in the default folder. Only a full
# path with a drive letter counts: anything else is not a folder the setup wrote.
function Get-NativeAppDirs {
  $dirs = @()
  try {
    $entry = Get-ItemProperty -LiteralPath $NativeAppEntryKey -ErrorAction Stop
    $listed = ('' + $entry.InstallLocation).Trim().Trim('"').TrimEnd('\')
    if ($listed -match '^[A-Za-z]:\\') { $dirs += $listed }
  } catch { }
  if ($env:LOCALAPPDATA) {
    $default = Join-Path $env:LOCALAPPDATA 'Xenon'
    # -notcontains compares without case, as Windows does with paths.
    if ($dirs -notcontains $default) { $dirs += $default }
  }
  return $dirs
}

# The app's program: xenon-native.exe is the cargo name the setup installs,
# Xenon.exe the product name an older bundle used.
function Get-NativeAppExe {
  foreach ($dir in @(Get-NativeAppDirs)) {
    foreach ($name in @('xenon-native.exe', 'Xenon.exe')) {
      $path = Join-Path $dir $name
      if (Test-Path -LiteralPath $path -PathType Leaf) { return $path }
    }
  }
  return $null
}

# For the full uninstall: the app's own uninstaller in each folder that holds the
# app's program. A folder chosen in the setup is the person's (it can be the
# engine's own), so that uninstaller, which removes only the app's files, is all
# that runs there.
function Get-NativeAppUninstallers {
  foreach ($dir in @(Get-NativeAppDirs)) {
    $uninstaller = Join-Path $dir 'uninstall.exe'
    $app = @('xenon-native.exe', 'Xenon.exe') | Where-Object { Test-Path -LiteralPath (Join-Path $dir $_) -PathType Leaf }
    if ($app -and (Test-Path -LiteralPath $uninstaller -PathType Leaf)) { $uninstaller }
  }
}
