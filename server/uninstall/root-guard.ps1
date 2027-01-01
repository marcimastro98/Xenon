# Which folder uninstall.ps1 may delete whole. Dot-sourced by it.

# The install folder is only "the parent of server\". Unpacked loose into Downloads or
# copied somewhere a person keeps things, deleting it would take their files with it.
# A folder, and where it leads when it is a junction: Downloads can sit on another drive, and
# the engine hands over the place it really is.
function Get-FolderNames($path) {
  $next = [IO.Path]::GetFullPath($path).TrimEnd('\')
  for ($hop = 0; $next -and $hop -lt 8; $hop++) {   # a junction can lead to another one
    $next
    $target = (Get-Item -LiteralPath $next -Force -ErrorAction SilentlyContinue).Target | Select-Object -First 1
    $next = if ($target) { ([string]$target).TrimEnd('\') }
  }
}

function Test-UserFolder($path) {
  $full = @(Get-FolderNames $path)
  if ($full[0].Length -le 2) { return $true }   # a drive root
  $own = 'UserProfile', 'Desktop', 'MyDocuments', 'MyPictures', 'MyMusic', 'MyVideos', 'ProgramFiles', 'ProgramFilesX86', 'LocalApplicationData', 'ApplicationData' |
    ForEach-Object { [Environment]::GetFolderPath($_) }
  # Downloads has no name in GetFolderPath, and can be moved to another drive.
  $shell = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -ErrorAction SilentlyContinue
  $own += [Environment]::ExpandEnvironmentVariables([string]$shell.'{374DE290-123F-4565-9164-39C4925E467B}')
  $own += (Join-Path $env:USERPROFILE 'Downloads'), (Join-Path $env:LOCALAPPDATA 'Programs'), (Split-Path $env:USERPROFILE)
  return [bool]($own | Where-Object { $_ } | ForEach-Object { Get-FolderNames $_ } | Where-Object { $full -contains $_ })
}
