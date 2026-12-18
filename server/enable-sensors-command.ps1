# The unelevated half of enable-sensors.ps1: the short command the elevated
# PowerShell runs (-EncodedCommand), holding the SHA-256 of every file it reads.
# Dot-sourced only on the way to the prompt; the elevated step runs from the
# checked bytes and never reads this file.

# Every file the elevated step reads, read once and checked: the scripts, and
# PresentMon when this install has it.
function Get-CheckedHashes([string]$Dir) {
  $leaves = @('enable-sensors.ps1') + $ServiceFiles
  if ([IO.File]::Exists((Join-Path $Dir $PresentMonLeaf))) { $leaves += $PresentMonLeaf }
  $hashes = @{}
  foreach ($f in $leaves) { $hashes[$f] = Get-Sha256Hex ([IO.File]::ReadAllBytes((Join-Path $Dir $f))) }
  return $hashes
}

# A value as a PowerShell single-quoted literal. Inside single quotes only the
# quote character is special, and PowerShell accepts four Unicode quote marks
# (U+2018 to U+201B) as that character too, so every one of the five is doubled.
function ConvertTo-PsLiteral([string]$Value) {
  $quotes = [string]([char]0x27) + [char]0x2018 + [char]0x2019 + [char]0x201A + [char]0x201B
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $Value.ToCharArray()) {
    if ($quotes.IndexOf($ch) -ge 0) { [void]$sb.Append($ch) }
    [void]$sb.Append($ch)
  }
  return "'" + $sb.ToString() + "'"
}

# The command the elevated PowerShell runs: read each script once, refuse it
# unless its hash is the one taken before the prompt, then run this script from
# those bytes. $global:XenonSensorFiles hands the same bytes to Install-SensorService.
function New-ElevatedCommand([string]$Dir, [hashtable]$Hashes, [string]$Sid, [switch]$Restart) {
  $pairs = ($Hashes.Keys | Sort-Object | ForEach-Object { (ConvertTo-PsLiteral $_) + '=' + (ConvertTo-PsLiteral $Hashes[$_]) }) -join ';'
  # First, before any command can load a module: system folders only, so no
  # module or program from the user's folders runs with these rights.
  $lines = @(
    "`$ErrorActionPreference='Stop';`$y=[Environment]::SystemDirectory;`$env:PSModulePath=`$y+'\WindowsPowerShell\v1.0\Modules';`$env:PATH=`$y+';'+[Environment]::GetFolderPath('Windows')"
    "`$d=" + (ConvertTo-PsLiteral $Dir) + ";`$h=@{" + $pairs + "};`$f=@{}"
    "foreach(`$k in `$h.Keys){`$b=[IO.File]::ReadAllBytes((Join-Path `$d `$k));`$s=[Security.Cryptography.SHA256]::Create();if(([BitConverter]::ToString(`$s.ComputeHash(`$b)) -replace '-','') -ne `$h[`$k]){exit 3};`$f[`$k]=`$b}"
    "`$global:XenonSensorFiles=`$f"
    "`$t=[Text.Encoding]::UTF8.GetString(`$f['enable-sensors.ps1']).TrimStart([char]0xFEFF)"
    "& ([ScriptBlock]::Create(`$t)) -TaskName " + (ConvertTo-PsLiteral $TaskName) + ' -DataDir ' + (ConvertTo-PsLiteral $DataDir) + ' -UserSid ' + (ConvertTo-PsLiteral $Sid) + ' -Elevated' + $(if ($Restart) { ' -RestartEngine' } else { '' })
  )
  return ($lines -join "`n")
}
