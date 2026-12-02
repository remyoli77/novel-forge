param(
  [switch]$Enable,
  [switch]$Disable,
  [switch]$Status
)

$root = Split-Path -Parent $PSScriptRoot
$startup = [Environment]::GetFolderPath('Startup')
$link = Join-Path $startup '墨炉.lnk'
$trayVbs = Join-Path $root '墨炉托盘.vbs'

function Set-Shortcut {
  param([string]$Path, [string]$Target, [string]$Arguments, [string]$WorkDir)
  $ws = New-Object -ComObject WScript.Shell
  $sc = $ws.CreateShortcut($Path)
  $sc.TargetPath = $Target
  $sc.Arguments = $Arguments
  $sc.WorkingDirectory = $WorkDir
  $sc.Description = '墨炉 · 长篇小说创作工作台'
  $sc.Save()
}

if ($Status) {
  if (Test-Path $link) { Write-Output 'enabled' } else { Write-Output 'disabled' }
  exit 0
}

if ($Enable) {
  if (-not (Test-Path $trayVbs)) { Write-Error "找不到 $trayVbs"; exit 1 }
  Set-Shortcut -Path $link -Target 'wscript.exe' -Arguments ('"' + $trayVbs + '"') -WorkDir $root
  Write-Output "已启用开机自启：$link"
  exit 0
}

if ($Disable) {
  if (Test-Path $link) { Remove-Item $link -Force }
  Write-Output '已关闭开机自启'
  exit 0
}

Write-Output '用法：autostart.ps1 -Enable | -Disable | -Status'
