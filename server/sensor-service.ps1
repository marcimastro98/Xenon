# Xenon's sensor service: the one part of Xenon that runs with administrator
# rights, so LibreHardwareMonitor can reach the kernel sensors (CPU temperature,
# fans, CPU and PSU watts, CPU clock).
#
# Why it exists: the engine (node + server) lives in a folder the user can write,
# so it must never run elevated: any program running as the user could change a
# file there and be handed administrator rights at the next sign-in. This script
# is copied, with cpu-temp.ps1 and sensors.ps1, to "%ProgramFiles%\Xenon Sensors"
# by enable-sensors.ps1 (after one UAC prompt) and started by the "Xenon Sensors"
# scheduled task, as SYSTEM: an account whose environment, profile and registry
# the user cannot touch (a task as the user, even elevated, loads the user's
# environment, and with it, for example, a .NET profiler DLL). Only
# administrators can change those files.
#
# It takes nothing from the engine but the NAME and time of the newest entry in
# "%ProgramData%\Xenon Sensors\want" (want-<ms>, touched by the engine while
# someone looks; nothing for 30 s = nobody is looking, nothing is read). Both
# come from the folder listing: no file the user can write is ever opened, so no
# link can lead this process anywhere. It writes three files to
# "%ProgramData%\Xenon Sensors", which enable-sensors.ps1 creates owned by
# Administrators with Users read-only (in its want folder this user may add files):
#   cpu.json      {"at": <ms>, "data": <cpu-temp.ps1 output>}
#   sensors.json  {"at": <ms>, "data": <sensors.ps1 list output>}
#   service.json  {"v": 1, "hash": <sha256 of the scripts>, "pid", "at", "wanted", "fan", "fps"}
# The engine reads them (server/sensor-service/reader.js) and compares the hash
# with its own copies of the scripts to tell an out-of-date service.
#
# Airflow (fan control) rides the same loop: fan-hands.ps1 takes the engine's
# commands as file NAMES in the "fan" folder (same rules as "want"), answers in
# fan.json and keeps fan-held.json; while it is asked, or holds a fan, the loop
# ticks every second. Its own rules hand every fan back if the engine goes quiet.
#
# Frame rates ride it too: fps-relay.ps1 runs PresentMon as SYSTEM on the same
# kind of request (fps-* names in "want") and hands its rows to the engine
# through a pipe only the user named by -UserSid (the task's own argument) may
# open; service.json's "fps" says where.
#
# -OutDir and -Once exist for the tests, which run unelevated. An elevated run
# is accepted only from the Program Files folder, with its fixed folder.

param(
  [string]$OutDir,
  [string]$UserSid,
  [switch]$Once
)

$ErrorActionPreference = 'Stop'

$utf8NoBom = New-Object System.Text.UTF8Encoding $false

function Test-Elevated {
  try {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch { return $false }
}

$here = $PSScriptRoot
$elevated = Test-Elevated
if ($elevated) {
  # Only the copy administrators own may run elevated, and only with the fixed
  # folders: a copy anywhere else would be a file the user can change.
  $expected = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFiles)) 'Xenon Sensors'
  if (-not [string]::Equals($here.TrimEnd('\'), $expected, [StringComparison]::OrdinalIgnoreCase)) { exit 2 }
  $OutDir = $null
}
if (-not $OutDir) { $OutDir = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::CommonApplicationData)) 'Xenon Sensors' }
$WantDir = Join-Path $OutDir 'want'

# Nothing from the user's environment decides what this process loads: system
# folders only on PATH and the module path, and its own folder as the current one.
$sys = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
$env:PATH = $sys + ';' + [Environment]::GetFolderPath([Environment+SpecialFolder]::Windows) + ';' + (Join-Path $sys 'WindowsPowerShell\v1.0')
$env:PSModulePath = Join-Path $sys 'WindowsPowerShell\v1.0\Modules'
Set-Location -LiteralPath $here

# cpu-temp.ps1 loads LibreHardwareMonitor only from Program Files when this is set.
$global:XenonTrustedLhmOnly = $true

$CpuScript = Join-Path $here 'cpu-temp.ps1'
$SensorsScript = Join-Path $here 'sensors.ps1'
$WantedForMs = 30000
$IdleCheckMs = 2000
$HeartbeatMs = 15000
$ReleaseAfterIdleMs = 600000
$FpsTickMs = 500

function Get-ScriptsHash {
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $all = New-Object System.Collections.Generic.List[byte]
    foreach ($f in @('sensor-service.ps1', 'cpu-temp.ps1', 'sensors.ps1', 'fan-hands.ps1', 'fan-hands-lhm.ps1', 'fps-relay.ps1')) {
      $all.AddRange([IO.File]::ReadAllBytes((Join-Path $here $f)))
    }
    return ([BitConverter]::ToString($sha.ComputeHash($all.ToArray())) -replace '-', '').ToLowerInvariant()
  } finally { $sha.Dispose() }
}

function Get-NowMs { return [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

# The interval the engine asked for, while it keeps asking: $null = not wanted.
# Name, time and attributes come from the directory listing (FindFirstFile
# data): nothing is opened, so an entry that is a link leads nowhere, and one
# is skipped anyway.
function Get-WantedInterval {
  try {
    $di = New-Object IO.DirectoryInfo $WantDir
    if (-not $di.Exists -or ($di.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $null }
    $best = $null
    foreach ($fi in $di.EnumerateFiles('want-*')) {
      if ($fi.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      if ($fi.Name -notmatch '^want-(\d{4,5})$') { continue }
      if (-not $best -or $fi.LastWriteTimeUtc -gt $best.LastWriteTimeUtc) { $best = $fi }
    }
    if (-not $best -or ([DateTime]::UtcNow - $best.LastWriteTimeUtc).TotalMilliseconds -gt $WantedForMs) { return $null }
    return [Math]::Min(10000, [Math]::Max(1000, [int]$best.Name.Substring(5)))
  } catch { return $null }
}

# RAM temperatures are asked for apart (Settings): want\ram-temp, listed like
# the rest and never opened.
function Test-RamWanted {
  try {
    foreach ($fi in (New-Object IO.DirectoryInfo $WantDir).EnumerateFiles('ram-temp')) {
      if ($fi.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      if (([DateTime]::UtcNow - $fi.LastWriteTimeUtc).TotalMilliseconds -le $WantedForMs) { return $true }
    }
  } catch { }
  return $false
}

# Elevated, the folder must still be the one enable-sensors.ps1 made: no link,
# owned by Administrators or SYSTEM (a folder the user made could hold links).
function Test-OutDir {
  try {
    $di = New-Object IO.DirectoryInfo $OutDir
    if (-not $di.Exists -or ($di.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
    if (-not $elevated) { return $true }
    $owner = $di.GetAccessControl([Security.AccessControl.AccessControlSections]::Owner).GetOwner([Security.Principal.SecurityIdentifier]).Value
    return ($owner -eq 'S-1-5-32-544' -or $owner -eq 'S-1-5-18')
  } catch { return $false }
}

# File.Replace stalls as SYSTEM while every core is busy: on a real PC up to 13 s a
# write under a full-core load, while a rename over the old file stayed under 10 ms
# (23 Nov 2026). A stalled write stalls the loop, fan.json goes stale and the fans fall
# back to the BIOS. MoveFileEx with MOVEFILE_REPLACE_EXISTING is the same atomic swap.
# It is declared in memory: Add-Type would compile through a temp folder, and this
# process loads no code from a folder someone else can write. $null = File.Replace.
function New-SnapshotMove {
  try {
    $asm = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'XenonSnapshotMove'), [Reflection.Emit.AssemblyBuilderAccess]::Run)
    $type = $asm.DefineDynamicModule('XenonSnapshotMove').DefineType('XenonSnapshotMove', 'Public, Abstract, Sealed')
    $m = $type.DefinePInvokeMethod('MoveFileExW', 'kernel32.dll', 'Public, Static, PinvokeImpl', [Reflection.CallingConventions]::Standard,
      [bool], [Type[]]@([string], [string], [int]), [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode)
    $m.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
    return $type.CreateType()
  } catch { return $null }
}
$SnapshotMove = New-SnapshotMove
$MoveReplaceExisting = 1

function Write-Snapshot([string]$Leaf, [string]$Json) {
  if (-not (Test-OutDir)) { return }
  $dest = Join-Path $OutDir $Leaf
  $tmp = "$dest.tmp"
  # A leftover .tmp is deleted, never written through: deleting a link removes
  # the link itself.
  if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
  [IO.File]::WriteAllText($tmp, $Json, $utf8NoBom)
  # A swap that fails throws: fan-held.json must never be taken as written when it is not.
  # NullString: Windows PowerShell passes a plain $null to a [string] as "", which Replace rejects.
  if ($SnapshotMove) { if (-not $SnapshotMove::MoveFileExW($tmp, $dest, $MoveReplaceExisting)) { throw "$Leaf could not be moved into place" } }
  elseif ([IO.File]::Exists($dest)) { [IO.File]::Replace($tmp, $dest, [Management.Automation.Language.NullString]::Value) } else { [IO.File]::Move($tmp, $dest) }
}

function Write-Reading([string]$Leaf, [string]$Script, [object[]]$ScriptArgs) {
  try {
    $raw = ((& $Script @ScriptArgs) | Out-String).Trim()
    if (-not $raw.StartsWith('{')) { return }
    Write-Snapshot $Leaf ('{"at":' + (Get-NowMs) + ',"data":' + $raw + '}')
  } catch { }
}

function Close-Sessions {
  foreach ($name in @('XenonCpuLhm', 'XenonCorsairPsu')) {
    $v = Get-Variable -Scope Global -Name $name -ValueOnly -ErrorAction SilentlyContinue
    if ($v) { try { $v.Close() } catch { } }
    Set-Variable -Scope Global -Name $name -Value $null
  }
}

# One service per session, even if the task is started twice.
$mutex = New-Object Threading.Mutex($false, 'Global\XenonSensorService')
try { if (-not $mutex.WaitOne(0)) { exit 0 } } catch [Threading.AbandonedMutexException] { }

. (Join-Path $here 'fan-hands.ps1')
. (Join-Path $here 'fan-hands-lhm.ps1')
Initialize-FanHands
$FpsUserSid = $UserSid
. (Join-Path $here 'fps-relay.ps1')

$hash = Get-ScriptsHash
$lastBeat = 0
$lastRead = 0
$lastWanted = Get-NowMs
try {
  while ($true) {
    $interval = Get-WantedInterval
    $now = Get-NowMs
    $fanName = Get-FanCommandName $FanDir
    $fanActive = Test-FanHandsActive $fanName $now
    Set-FanHandsPriority $fanActive
    # The frame readers can tick faster than this: the sensors and the hands keep their own pace.
    $readDue = ($fanActive -and ($now - $lastRead) -ge 950) -or ($interval -and ($now - $lastRead) -ge ($interval - 50))
    if ($readDue) {
      $lastWanted = $now
      $lastRead = $now
      # Also opens the LHM session the fan hands use, and refreshes its CPU tree.
      Write-Reading 'cpu.json' $CpuScript @()
      if ($interval) { Write-Reading 'sensors.json' $SensorsScript @('list') }
      if ($fanActive) { try { Invoke-FanHands $fanName $now } catch { } }
      # Last: the first RAM reading looks for the sticks, which takes seconds.
      if ($interval -and (Test-RamWanted)) { Write-Reading 'ram.json' $SensorsScript @('ram') }
    } elseif (-not $interval -and -not $fanActive -and $global:XenonCpuLhm -and ($now - $lastWanted) -gt $ReleaseAfterIdleMs) {
      Close-Sessions
    }
    $fpsActive = $false
    try { $fpsActive = Update-FpsRelays } catch { $global:XenonFps.error = 'relay: ' + $_.Exception.Message }
    if ($Once -or ($now - $lastBeat) -ge $HeartbeatMs) {
      $beat = [ordered]@{ v = 1; hash = $hash; pid = $PID; at = $now; wanted = [bool]$interval; fan = [bool]$fanActive; fps = (Get-FpsBeat) }
      try { Write-Snapshot 'service.json' ($beat | ConvertTo-Json -Compress -Depth 3) } catch { }
      $lastBeat = $now
    }
    if ($Once) { break }
    $sleep = if ($fanActive) { 1000 } elseif ($interval) { $interval } else { $IdleCheckMs }
    # A frame request is seen within the idle tick even while the sensors ask
    # for a slower pace; an open reader is looked at twice a second.
    $fpsTick = $fpsActive -or (Test-FpsReady)
    if ($fpsActive) { $sleep = [Math]::Min($sleep, $FpsTickMs) } elseif ($fpsTick) { $sleep = [Math]::Min($sleep, $IdleCheckMs) }
    # Those ticks never push a reading past its time: wake when it is due.
    $untilRead = $lastRead + $interval - (Get-NowMs)
    if ($fpsTick -and $interval -and -not $fanActive) { $sleep = [Math]::Max(1, [Math]::Min($sleep, $untilRead)) }
    Start-Sleep -Milliseconds $sleep
  }
} finally {
  try { Stop-FpsRelays } catch { }
  try { Stop-FanHands } catch { }
  Close-Sessions
  try { $mutex.ReleaseMutex() } catch { }
}
