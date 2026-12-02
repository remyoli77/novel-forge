param([switch]$DryRun)

$root = $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$startup = [Environment]::GetFolderPath('Startup')
$autostart = Join-Path $root 'scripts\autostart.ps1'

$targets = @(
  (Join-Path $desktop '墨炉.lnk'),
  (Join-Path $programs '墨炉.lnk'),
  (Join-Path $startup '墨炉.lnk')
)

if ($DryRun) {
  Write-Output '[DryRun] 将删除快捷方式：'
  $targets | ForEach-Object { Write-Output "  $_" }
  Write-Output '[DryRun] 将关闭开机自启并尝试停止后台服务'
  Write-Output '[DryRun] 不会删除 data 文件夹'
  exit 0
}

foreach ($p in $targets) {
  if (Test-Path $p) { Remove-Item $p -Force; Write-Output "已删除：$p" }
}
& powershell -NoProfile -ExecutionPolicy Bypass -File $autostart -Disable

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'node' }
try {
  Start-Process -FilePath $node -ArgumentList @('scripts/desktop.mjs', '--stop') -WorkingDirectory $root -WindowStyle Hidden -Wait
} catch {}
Write-Output '墨炉快捷方式与开机自启已移除；data 文件夹保留。'
