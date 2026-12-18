# The sensor service's frame reader: PresentMon run as SYSTEM, its rows handed to
# the engine through a named pipe only this user can open.
#
# Why: the engine never runs elevated, and PresentMon needs ETW. Through the
# Performance Log Users group that worked only from the next Windows sign-in,
# and not at all while some games run (7 Nov 2026: no new trace could start). As
# SYSTEM it reads from the first second, whatever the game.
#
# Dot-sourced by sensor-service.ps1, which supplies $here, $WantDir and
# $FpsUserSid. The engine asks the same way it asks for sensors: it touches
# empty files whose NAME is the request, in the want folder:
#   fps-main          the main reader (every presenter, display tracking on)
#   fps-game-<pid>    a second reader on one composed game (fps-game-session.js)
# A name older than $FpsWantedForMs is no request. Nothing there is ever opened.
#
# Each reader is one pipe, "\\.\pipe\XenonFps-<nonce>-main" or "-game": the
# nonce is new at every service start and is published in service.json. The
# pipe is created first; PresentMon starts only once the engine is connected, and
# ends with it: the engine closing the pipe ends the copy, which ends the reader.
# Only PresentMon.exe from this folder (Program Files, written by
# enable-sensors.ps1 after checking its pinned SHA-256) is ever run, with a
# fixed argv: the only value from the engine is a process id, digits only.

$FpsWantedForMs = 10000
$FpsConnectWaitMs = 30000
$FpsGameNamesKeptMs = 60000
$FpsExe = Join-Path $here 'PresentMon.exe'
$FpsLogman = Join-Path ([Environment]::SystemDirectory) 'logman.exe'
# Not the engine's session names (XenonFps, XenonFpsGame): an engine that reads
# on its own must never stop this reader's trace, or the reverse.
$FpsSessions = @{ main = 'XenonFpsService'; game = 'XenonFpsServiceGame' }
$FpsSidPattern = '^S-1-(5-21|12-1)(-\d{1,10}){4}$'
$global:XenonFps = @{ nonce = [Guid]::NewGuid().ToString('N'); readers = @{}; error = $null }

# PresentMon ends with this service, however it ends. Task Scheduler's /End (an
# update, the uninstaller) kills only this PowerShell: measured 18 Dec 2026, both
# readers kept running as SYSTEM, held PresentMon.exe open (the update could not
# replace it, the uninstaller could not remove the folder) and stopped the next
# service's traces by name. A job that kills its processes when its last handle
# closes, which only this process holds, takes them with it. Declared in memory
# like New-SnapshotMove: Add-Type would compile through a temp folder.
function New-FpsJob {
  try {
    $asm = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'XenonFpsJob'), [Reflection.Emit.AssemblyBuilderAccess]::Run)
    $type = $asm.DefineDynamicModule('XenonFpsJob').DefineType('XenonFpsJob', 'Public, Abstract, Sealed')
    foreach ($fn in @(
        @('CreateJobObjectW', [IntPtr], [Type[]]@([IntPtr], [string])),
        @('SetInformationJobObject', [bool], [Type[]]@([IntPtr], [int], [IntPtr], [int])),
        @('AssignProcessToJobObject', [bool], [Type[]]@([IntPtr], [IntPtr])))) {
      $m = $type.DefinePInvokeMethod($fn[0], 'kernel32.dll', 'Public, Static, PinvokeImpl', [Reflection.CallingConventions]::Standard,
        $fn[1], $fn[2], [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode)
      $m.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
    }
    $api = $type.CreateType()
    $job = $api::CreateJobObjectW([IntPtr]::Zero, [NullString]::Value)
    if ($job -eq [IntPtr]::Zero) { return $null }
    # JOBOBJECT_EXTENDED_LIMIT_INFORMATION, zeroed, with LimitFlags (offset 16 on
    # both widths) = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE; class 9 is that struct.
    $size = if ([IntPtr]::Size -eq 8) { 144 } else { 112 }
    $info = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
    try {
      for ($i = 0; $i -lt $size; $i += 4) { [Runtime.InteropServices.Marshal]::WriteInt32($info, $i, 0) }
      [Runtime.InteropServices.Marshal]::WriteInt32($info, 16, 0x2000)
      if (-not $api::SetInformationJobObject($job, 9, $info, $size)) { return $null }
    } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($info) }
    return @{ api = $api; handle = $job }
  } catch { return $null }
}
$FpsJob = New-FpsJob

# Without the job no reader is offered, and the engine reads on its own as before.
function Test-FpsReady {
  return ($FpsUserSid -match $FpsSidPattern) -and [IO.File]::Exists($FpsExe) -and $null -ne $FpsJob
}

# What the engine asks for, from the folder listing alone: @{ main = bool; game = '<pid>' or $null }.
# A game name nobody has touched for a minute is deleted (by name, never followed:
# deleting a link removes the link), so one name per game ever played does not pile up.
function Get-FpsWants {
  $wants = @{ main = $false; game = $null }
  try {
    $di = New-Object IO.DirectoryInfo $WantDir
    if (-not $di.Exists -or ($di.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $wants }
    $now = [DateTime]::UtcNow
    $newestGame = $null
    foreach ($fi in $di.EnumerateFiles('fps-*')) {
      if ($fi.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      $age = ($now - $fi.LastWriteTimeUtc).TotalMilliseconds
      if ($fi.Name -eq 'fps-main') { if ($age -le $FpsWantedForMs) { $wants.main = $true }; continue }
      if ($fi.Name -notmatch '^fps-game-(\d{1,10})$') { continue }
      if ($age -gt $FpsGameNamesKeptMs) { try { [IO.File]::Delete($fi.FullName) } catch { }; continue }
      if ($age -le $FpsWantedForMs -and (-not $newestGame -or $fi.LastWriteTimeUtc -gt $newestGame.LastWriteTimeUtc)) { $newestGame = $fi }
    }
    if ($newestGame) { $wants.game = $newestGame.Name.Substring(9) }
  } catch { }
  return $wants
}

# SYSTEM full; the user only what libuv's net.connect needs to read an outbound
# pipe (it retries with GENERIC_READ | FILE_WRITE_ATTRIBUTES when read-write is
# refused). Measured on Windows 26300, 18 Dec 2026: without the read rights
# READ_CONTROL and EA, the engine got EPERM.
function New-FpsPipe([string]$Name) {
  $sec = New-Object IO.Pipes.PipeSecurity
  $system = New-Object Security.Principal.SecurityIdentifier 'S-1-5-18'
  $user = New-Object Security.Principal.SecurityIdentifier $FpsUserSid
  $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($system, [IO.Pipes.PipeAccessRights]::FullControl, 'Allow')))
  $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($user, [IO.Pipes.PipeAccessRights]'Read, WriteAttributes, Synchronize', 'Allow')))
  return New-Object IO.Pipes.NamedPipeServerStream($Name, [IO.Pipes.PipeDirection]::Out, 1,
    [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous, 0, 65536, $sec)
}

function Get-FpsArguments([string]$Kind, [string]$Target) {
  $common = '-output_stdout -stop_existing_session -no_top -session_name ' + $FpsSessions[$Kind]
  if ($Kind -eq 'main') { return $common }
  return $common + ' -process_id ' + $Target + ' -no_track_display -terminate_on_proc_exit'
}

function Open-FpsReader([string]$Kind, [string]$Target) {
  $pipe = New-FpsPipe ('XenonFps-' + $global:XenonFps.nonce + '-' + $Kind)
  # Asynchronous, and nothing is chained to it: a .NET continuation cannot run
  # PowerShell code off this thread. The loop looks at the tasks instead.
  $global:XenonFps.readers[$Kind] = @{ pipe = $pipe; connect = $pipe.WaitForConnectionAsync(); target = $Target; openedAt = [DateTime]::UtcNow; proc = $null; copy = $null; err = $null; errText = $null }
}

function Start-FpsPresentMon($Reader, [string]$Kind) {
  $psi = New-Object Diagnostics.ProcessStartInfo $FpsExe, (Get-FpsArguments $Kind $Reader.target)
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  # Drained, or a full stderr pipe would stall PresentMon; its "error:" line is
  # what the engine logs when a reader ends (fps-reader-log.js).
  $psi.RedirectStandardError = $true
  $psi.WorkingDirectory = $here
  $Reader.proc = [Diagnostics.Process]::Start($psi)
  # Not in the job, it would outlive an ended service: no reader then.
  $api = if ($FpsJob) { $FpsJob.api }
  if (-not ($api -and $api::AssignProcessToJobObject($FpsJob.handle, $Reader.proc.Handle))) {
    try { $Reader.proc.Kill() } catch { }
    throw 'PresentMon could not be tied to this service (job object)'
  }
  $Reader.copy = $Reader.proc.StandardOutput.BaseStream.CopyToAsync($Reader.pipe)
  $Reader.errText = New-Object IO.MemoryStream
  $Reader.err = $Reader.proc.StandardError.BaseStream.CopyToAsync($Reader.errText)
}

function Close-FpsReader([string]$Kind) {
  $r = $global:XenonFps.readers[$Kind]
  if (-not $r) { return }
  $global:XenonFps.readers.Remove($Kind)
  if ($r.proc) {
    # Only an end PresentMon chose is worth reporting, never the kill below.
    $ownEnd = $false
    try { $ownEnd = $r.proc.HasExited } catch { }
    try { if (-not $r.proc.HasExited) { $r.proc.Kill(); [void]$r.proc.WaitForExit(2000) } } catch { }
    try {
      if ($ownEnd -and $r.proc.ExitCode -ne 0 -and $r.errText) {
        $text = [Text.Encoding]::UTF8.GetString($r.errText.ToArray())
        $line = @($text -split "\r?\n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^error\b' }) | Select-Object -First 1
        $global:XenonFps.error = 'code ' + $r.proc.ExitCode + $(if ($line) { ', ' + $line.Substring(0, [Math]::Min(200, $line.Length)) } else { '' })
      }
    } catch { }
    # A killed PresentMon leaves its ETW session behind until reboot, and
    # DxgKrnl allows eight: stop it by name.
    try { & $FpsLogman stop $FpsSessions[$Kind] -ets 2>&1 | Out-Null } catch { }
  }
  try { $r.pipe.Dispose() } catch { }
}

# One reader's step: start PresentMon once the engine is connected, close the
# reader when the engine never came, left, or PresentMon ended.
function Step-FpsReader([string]$Kind) {
  $r = $global:XenonFps.readers[$Kind]
  if (-not $r.proc) {
    if ($r.connect.IsFaulted -or $r.connect.IsCanceled) { Close-FpsReader $Kind; return }
    if (-not $r.connect.IsCompleted) {
      if (([DateTime]::UtcNow - $r.openedAt).TotalMilliseconds -gt $FpsConnectWaitMs) { Close-FpsReader $Kind }
      return
    }
    try { Start-FpsPresentMon $r $Kind } catch { $global:XenonFps.error = 'start: ' + $_.Exception.Message; Close-FpsReader $Kind }
    return
  }
  if ($r.copy.IsCompleted -or $r.proc.HasExited) { Close-FpsReader $Kind }
}

# Called every tick. True while a reader is asked for or open: the loop then
# ticks often enough to start PresentMon soon after the engine connects.
function Update-FpsRelays {
  if (-not (Test-FpsReady)) { return $false }
  $wants = Get-FpsWants
  $readers = $global:XenonFps.readers
  if (-not $wants.main) { Close-FpsReader 'main' } elseif (-not $readers['main']) { Open-FpsReader 'main' '' }
  if (-not $wants.game -or ($readers['game'] -and $readers['game'].target -ne $wants.game)) { Close-FpsReader 'game' }
  if ($wants.game -and -not $readers['game']) { Open-FpsReader 'game' $wants.game }
  foreach ($kind in @($readers.Keys)) { Step-FpsReader $kind }
  return ($readers.Count -gt 0)
}

function Stop-FpsRelays {
  foreach ($kind in @($global:XenonFps.readers.Keys)) { Close-FpsReader $kind }
}

# The heartbeat's part: where the engine connects, $null while this service
# cannot read frames (no PresentMon here, a task without the user's SID, no job).
function Get-FpsBeat {
  if (-not (Test-FpsReady)) { return $null }
  return [ordered]@{ v = 1; pipe = 'XenonFps-' + $global:XenonFps.nonce; error = $global:XenonFps.error }
}
