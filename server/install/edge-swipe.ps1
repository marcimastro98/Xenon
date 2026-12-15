# Dot-sourced by install.ps1 (native installs).
#
# Windows 11 claims touch swipes that start at the screen edge for its own
# gestures (taskbar reveal, Start, notification centre), so the native app's
# "swipe up to the desktop" gesture loses the race on the touchscreen. The only
# switch Windows honours is the MACHINE policy AllowEdgeSwipe=0 under HKLM (the
# HKCU twin is silently ignored), which needs elevation, and the shell only
# re-reads it when Explorer restarts or the user signs in - so this applies it
# and restarts Explorer once. UNINSTALL.bat removes it.
# Mouse/keyboard and the taskbar itself are unaffected - only the touch
# edge-swipe gesture is reserved for Xenon.
#
# The policy holds for the whole PC, so it is written only where Windows reports
# a touchscreen: a PC without one has no edge swipe to take back, and a user
# reported Xenon "changing Windows by itself" there. A policy already in place is
# left as it is, and Explorer restarts only when the value was just written.

$EdgeUiPolicyKey = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI'
# GetSystemMetrics: SM_DIGITIZER (digitizer kinds) and SM_MAXIMUMTOUCHES.
$SmDigitizer = 94
$SmMaximumTouches = 95
# NID_INTEGRATED_TOUCH | NID_EXTERNAL_TOUCH in the SM_DIGITIZER mask.
$TouchDigitizers = 0x03

# A touch digitizer in the mask, or any touch points at all: Microsoft documents
# the mask as set only while the Tablet PC Input service runs, so the count is
# asked too. A pen alone is no touchscreen.
function Test-TouchScreenMetrics([int]$Digitizer, [int]$MaxTouches) {
  return [bool](($Digitizer -band $TouchDigitizers) -or ($MaxTouches -gt 0))
}

# Whether this PC has a touchscreen, built in or plugged in (the Xeneon Edge is
# an external one). False when Windows cannot be asked: then nothing is changed.
function Test-TouchScreenPresent {
  try {
    if (-not ('XenonInstall.TouchMetrics' -as [type])) {
      Add-Type -Namespace XenonInstall -Name TouchMetrics -MemberDefinition '[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);'
    }
    return Test-TouchScreenMetrics ([XenonInstall.TouchMetrics]::GetSystemMetrics($SmDigitizer)) ([XenonInstall.TouchMetrics]::GetSystemMetrics($SmMaximumTouches))
  } catch { return $false }
}

# What to do: 'no_touch' (leave Windows alone), 'already' (the policy is in
# place: no write, no Explorer restart), 'needs_admin' (say how to apply it) or
# 'apply' (write it and restart Explorer).
function Get-EdgeSwipeAction([bool]$HasTouch, $Current, [bool]$Elevated) {
  if (-not $HasTouch) { return 'no_touch' }
  if ($null -ne $Current -and [int]$Current -eq 0) { return 'already' }
  if (-not $Elevated) { return 'needs_admin' }
  return 'apply'
}

function Disable-WindowsEdgeSwipe {
  # Clean up the value older builds wrote under HKCU - Windows ignores it there.
  try { Remove-ItemProperty -Path 'HKCU:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI' -Name 'AllowEdgeSwipe' -ErrorAction Stop } catch { }
  try {
    $current = (Get-ItemProperty -Path $EdgeUiPolicyKey -Name 'AllowEdgeSwipe' -ErrorAction SilentlyContinue).AllowEdgeSwipe
    $action = Get-EdgeSwipeAction (Test-TouchScreenPresent) $current (Test-IsElevated)
    if ($action -eq 'no_touch') {
      Write-Step 'No touchscreen on this PC: Windows edge swipes left as they are.'
      return
    }
    if ($action -eq 'already') { return }
    if ($action -eq 'needs_admin') {
      Write-Host 'Note: Windows may intercept the touchscreen swipe-up gesture (it opens Start/taskbar instead of Xenon).' -ForegroundColor Yellow
      Write-Host 'Rerun INSTALL.bat once as Administrator to reserve the edge swipe for Xenon.' -ForegroundColor Yellow
      return
    }
    if (-not (Test-Path $EdgeUiPolicyKey)) { New-Item -Path $EdgeUiPolicyKey -Force | Out-Null }
    New-ItemProperty -Path $EdgeUiPolicyKey -Name 'AllowEdgeSwipe' -PropertyType DWord -Value 0 -Force | Out-Null
    Write-Step 'Touchscreen found: turned off Windows touch edge swipes for this PC, so the swipe up reaches Xenon. UNINSTALL.bat turns them back on.'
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
