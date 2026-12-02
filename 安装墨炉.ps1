param([switch]$DryRun)

$root = $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$trayVbs = Join-Path $root '墨炉托盘.vbs'
$autostart = Join-Path $root 'scripts\autostart.ps1'

$targets = @(
  (Join-Path $desktop '墨炉.lnk'),
  (Join-Path $programs '墨炉.lnk')
)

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

if (-not (Test-Path $trayVbs)) {
  Write-Error "找不到托盘入口：$trayVbs"
  exit 1
}

if ($DryRun) {
  Write-Output '[DryRun] 将创建快捷方式：'
  $targets | ForEach-Object { Write-Output "  $_" }
  Write-Output '[DryRun] 将启用开机自启（启动菜单快捷方式）'
  Write-Output '[DryRun] 将启动托盘程序'
  exit 0
}

foreach ($p in $targets) {
  $dir = Split-Path -Parent $p
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Set-Shortcut -Path $p -Target 'wscript.exe' -Arguments ('"' + $trayVbs + '"') -WorkDir $root
  Write-Output "已创建：$p"
}

& powershell -NoProfile -ExecutionPolicy Bypass -File $autostart -Enable
Start-Process -FilePath 'wscript.exe' -ArgumentList ('"' + $trayVbs + '"') -WorkingDirectory $root
Write-Output '墨炉已安装：桌面与开始菜单有快捷方式，托盘已在后台运行。'
Write-Output '数据仍保存在程序目录的 data 文件夹；卸载不会删除数据。'
