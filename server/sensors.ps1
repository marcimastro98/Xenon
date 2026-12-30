# Every hardware sensor Xenon can read, by LibreHardwareMonitor's own
# identifier (/amdcpu/0/temperature/2, /gpu-nvidia/0/power/0...), for
# Settings -> Performance -> Sensor sources and the SDK `sensors` stream.
#
#   sensors.ps1 list          every temperature, fan, power, clock and load
#   sensors.ps1 read "a|b"    only the sensors with those identifiers
#   sensors.ps1 ram           the hottest RAM stick, only for who turned it on
#
# Worker-only, and it opens no session of its own: it walks the LHM sessions cpu-temp.ps1
# ($global:XenonCpuLhm, plus the direct Corsair PSU) and gpu.ps1
# ($global:XenonGpuLhm) already keep alive. A second Computer would load the
# kernel driver twice and double the ring-0 reads the worker is careful to
# amortize. Until those two have run once, or on a PC without LHM, the list is
# simply empty.
#
# Cost: the CPU session is Update()d by cpu-temp.ps1 on every system poll, so
# its values are as fresh as the dashboard's and nothing is re-read here. The
# GPU session is NOT (on NVIDIA gpu.ps1 reads fans straight from NVAPI, because
# a GPU Update() costs 60-80 ms), so a GPU is refreshed here only when a
# requested sensor lives on it, and at most once every two seconds.
param([string]$Mode = 'list', [string]$Ids = '')

$ErrorActionPreference = 'Stop'

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8NoBom
$OutputEncoding = $utf8NoBom

$TypeMap = @{ Temperature = 'temperature'; Fan = 'fan'; Power = 'power'; Clock = 'clock'; Load = 'load' }
$GpuFreshMs = 2000

# $null = everything (list mode); otherwise the identifiers asked for.
$want = $null
if ($Mode -eq 'read') {
  $want = @{}
  foreach ($id in ($Ids -split '\|')) { if ($id) { $want[$id] = $true } }
}

$script:rows = New-Object System.Collections.Generic.List[object]

function Get-HwKind([string]$Type) {
  switch -Regex ($Type) {
    '^Cpu$' { return 'cpu' }
    '^Gpu' { return 'gpu' }
    'Motherboard|SuperIO|EmbeddedController' { return 'board' }
    '^Psu$' { return 'psu' }
    '^Cooler$' { return 'cooler' }
    '^Memory$' { return 'memory' }
    'Storage' { return 'storage' }
  }
  return 'other'
}

function Test-Wanted([string]$HwId) {
  if ($null -eq $want) { return $true }
  foreach ($k in $want.Keys) { if ($k.StartsWith($HwId + '/')) { return $true } }
  return $false
}

function Update-GpuIfStale($Hardware) {
  $hwId = [string]$Hardware.Identifier
  if (-not (Test-Wanted $hwId)) { return }
  if ($null -eq $global:XenonLhmUpdatedAt) { $global:XenonLhmUpdatedAt = @{} }
  $at = $global:XenonLhmUpdatedAt[$hwId]
  if ($at -and ((Get-Date) - $at).TotalMilliseconds -lt $GpuFreshMs) { return }
  try { $Hardware.Update(); $global:XenonLhmUpdatedAt[$hwId] = Get-Date } catch { }
}

function Add-HardwareRows($Hardware, [string]$Kind, [string]$HwName) {
  if ($null -eq $Hardware) { return }
  foreach ($sensor in @($Hardware.Sensors)) {
    try {
      $type = $TypeMap[$sensor.SensorType.ToString()]
      if (-not $type) { continue }
      $id = [string]$sensor.Identifier
      if ($null -ne $want -and -not $want.ContainsKey($id)) { continue }
      $value = $null
      # NaN/Infinity would serialize as bare NaN, which is not JSON.
      if ($null -ne $sensor.Value) { $v = [double]$sensor.Value; if (-not ([double]::IsNaN($v) -or [double]::IsInfinity($v))) { $value = [Math]::Round($v, 1) } }
      $script:rows.Add([pscustomobject]@{ id = $id; hw = $HwName; hwKind = $Kind; type = $type; name = [string]$sensor.Name; value = $value })
    } catch { }
  }
  # Sub-hardware (the SuperIO chip under a motherboard) keeps its parent's kind
  # and shows its own name, which is the one other monitoring apps use.
  foreach ($sub in @($Hardware.SubHardware)) {
    $subName = try { ([string]$sub.Name).Trim() } catch { $HwName }
    Add-HardwareRows $sub $Kind $subName
  }
}

# RAM sticks, read apart from the rest: one goes over the board's SMBus, which
# other programs share, and they warm slowly.
$RamEveryS = 10
$RamStaleS = 60
$RamBusWaitMs = 200

# LibreHardwareMonitor waits for this lock with no time limit, so a program that
# keeps it (iCUE, HWiNFO) would stop every sensor reading. It is taken here
# first, with a limit; it is re-entrant, so the library's own wait returns at once.
function Get-RamBusLock {
  if (-not $global:XenonRamBus) {
    $everyone = New-Object Security.Principal.SecurityIdentifier([Security.Principal.WellKnownSidType]::WorldSid, $null)
    $security = New-Object Security.AccessControl.MutexSecurity
    $security.AddAccessRule((New-Object Security.AccessControl.MutexAccessRule($everyone, 'FullControl', 'Allow')))
    $created = $false
    $global:XenonRamBus = New-Object Threading.Mutex -ArgumentList $false, 'Global\Access_SMBUS.HTP.Method', ([ref]$created), $security
  }
  return $global:XenonRamBus
}

# The sticks' own temperature sensors: the rest of what LHM lists for a stick is
# its limits, which must never pass for readings.
function Get-RamSensors($Computer) {
  foreach ($stick in @($Computer.Hardware)) {
    if ([string]$stick.Identifier -notlike '/memory/dimm/*') { continue }
    foreach ($sensor in @($stick.Sensors)) {
      if ($sensor.SensorType.ToString() -eq 'Temperature' -and [string]$sensor.Name -like 'DIMM #*') { [pscustomobject]@{ stick = $stick; sensor = $sensor } }
    }
  }
}

function Update-RamTemp($Computer) {
  $lock = Get-RamBusLock
  $held = $false
  try { $held = $lock.WaitOne($RamBusWaitMs) } catch [Threading.AbandonedMutexException] { $held = $true }
  if (-not $held) { return }   # busy: the last reading stands until it is stale
  try {
    if (-not $Computer.IsMemoryEnabled) { $Computer.IsMemoryEnabled = $true }
    $hottest = $null
    foreach ($ram in @(Get-RamSensors $Computer)) {
      # LHM leaves the old value in place when a read fails: emptied first, a
      # failed one stays empty and never passes for a new reading.
      $ram.sensor.Value = $null
      $ram.stick.Update()
      $v = $ram.sensor.Value
      if ($null -ne $v -and $v -gt 0 -and $v -lt 130 -and ($null -eq $hottest -or $v -gt $hottest)) { $hottest = [double]$v }
    }
    if ($null -ne $hottest) {
      $global:XenonRamTemp = $hottest
      $global:XenonRamTempAt = Get-Date
    }
  } finally { $lock.ReleaseMutex() }
}

function Test-RamFresh { return $global:XenonRamTempAt -and ((Get-Date) - $global:XenonRamTempAt).TotalSeconds -lt $RamStaleS }

# Null without the CPU session, without administrator rights (the SMBus needs
# them) and on Threadripper boards, where reading the sticks can leave the board
# without standby power after shutdown (Blacktempel/RAMSPDToolkit#14).
function Get-RamTemp {
  $computer = $global:XenonCpuLhm
  if (-not $computer) { return $null }
  if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { return $null }
  if (@($computer.Hardware | Where-Object { [string]$_.Name -match 'Threadripper' }).Count) { return $null }
  if (-not $global:XenonRamReadAt -or ((Get-Date) - $global:XenonRamReadAt).TotalSeconds -ge $RamEveryS) {
    $global:XenonRamReadAt = Get-Date
    Update-RamTemp $computer
  }
  if (Test-RamFresh) { return $global:XenonRamTemp }
  return $null
}

if ($Mode -eq 'ram') {
  $ramTemp = $null
  try { $ramTemp = Get-RamTemp } catch { }
  [pscustomobject]@{ ramTemp = $ramTemp } | ConvertTo-Json -Compress
  return
}

function Add-ComputerRows($Computer, [switch]$RefreshGpu) {
  if ($null -eq $Computer) { return }
  foreach ($hardware in @($Computer.Hardware)) {
    $htype = $hardware.HardwareType.ToString()
    if ($htype -eq 'Memory') { continue }
    if ($RefreshGpu -and $htype -match '^Gpu') { Update-GpuIfStale $hardware }
    $name = try { ([string]$hardware.Name).Trim() } catch { '' }
    Add-HardwareRows $hardware (Get-HwKind $htype) $name
  }
}

# A stick's temperature, while it is being read (turned off, its last value would
# only get older).
function Add-RamRows($Computer) {
  if (-not (Test-RamFresh)) { return }
  foreach ($ram in @(Get-RamSensors $Computer)) {
    if ($null -eq $ram.sensor.Value) { continue }
    if ($null -ne $want -and -not $want.ContainsKey([string]$ram.sensor.Identifier)) { continue }
    $script:rows.Add([pscustomobject]@{ id = [string]$ram.sensor.Identifier; hw = ([string]$ram.stick.Name).Trim(); hwKind = 'memory'; type = 'temperature'; name = [string]$ram.sensor.Name; value = [Math]::Round([double]$ram.sensor.Value, 1) })
  }
}

$lhm = $false
try {
  if ($global:XenonCpuLhm) { $lhm = $true; Add-ComputerRows $global:XenonCpuLhm; Add-RamRows $global:XenonCpuLhm }
  if ($global:XenonCorsairPsu) {
    $psuName = if ($global:XenonCorsairPsuModel) { [string]$global:XenonCorsairPsuModel } else { 'PSU' }
    Add-HardwareRows $global:XenonCorsairPsu 'psu' $psuName
  }
  if ($global:XenonGpuLhm) { $lhm = $true; Add-ComputerRows $global:XenonGpuLhm -RefreshGpu }
  # ToArray(), not @(): Windows PowerShell 5.1's ConvertTo-Json throws on a
  # generic List wrapped that way ("argument types do not match").
  [pscustomobject]@{ ok = $true; lhm = $lhm; sensors = $script:rows.ToArray() } | ConvertTo-Json -Compress -Depth 4
} catch {
  [pscustomobject]@{ ok = $false; lhm = $lhm; sensors = @() } | ConvertTo-Json -Compress -Depth 4
}
