param([switch]$Test)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$port = 4477
$url = "http://127.0.0.1:$port/"
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'node' }
$autostart = Join-Path $root 'scripts\autostart.ps1'
$trayVbs = Join-Path $root '墨炉托盘.vbs'

function Test-Health {
  try {
    $r = Invoke-WebRequest -Uri ($url + 'api/health') -UseBasicParsing -TimeoutSec 2
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

function Start-App {
  Start-Process -FilePath $node -ArgumentList @('scripts/desktop.mjs') -WorkingDirectory $root -WindowStyle Hidden
}

function Start-Background {
  Start-Process -FilePath $node -ArgumentList @('scripts/desktop.mjs', '--no-open') -WorkingDirectory $root -WindowStyle Hidden
}

function Stop-App {
  Start-Process -FilePath $node -ArgumentList @('scripts/desktop.mjs', '--stop') -WorkingDirectory $root -WindowStyle Hidden -Wait
}

function New-TrayIcon {
  $bmp = New-Object System.Drawing.Bitmap(32, 32)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(38, 32, 28))
  $font = New-Object System.Drawing.Font('Microsoft YaHei UI', 20, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 235, 220))
  $g.DrawString('墨', $font, $brush, -1, -3)
  $h = $bmp.GetHicon()
  $script:iconBitmap = $bmp
  $script:iconFont = $font
  $script:iconBrush = $brush
  return [System.Drawing.Icon]::FromHandle($h)
}

$icon = New-TrayIcon
if ($Test) {
  Write-Output 'icon-ok'
  exit 0
}

$mutex = New-Object System.Threading.Mutex($false, 'Local\MingluTray')
if (-not $mutex.WaitOne(0)) { exit 0 }

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$itemOpen = $menu.Items.Add('打开墨炉')
$itemOpen.add_Click({ Start-App })
$itemBrowser = $menu.Items.Add('在浏览器打开')
$itemBrowser.add_Click({ Start-Process $url })
$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$itemRestart = $menu.Items.Add('重启服务')
$itemRestart.add_Click({
  Stop-App
  Start-Sleep -Milliseconds 700
  Start-Background
})
$itemStop = $menu.Items.Add('停止服务')
$itemStop.add_Click({ Stop-App })
$itemData = $menu.Items.Add('打开数据目录')
$itemData.add_Click({ Start-Process explorer.exe (Join-Path $root 'data') })
$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$script:autoItem = $menu.Items.Add('开机自启')
$script:autoItem.CheckOnClick = $true
try {
  $status = & powershell -NoProfile -ExecutionPolicy Bypass -File $autostart -Status
  $script:autoItem.Checked = ($status -eq 'enabled')
} catch {}
$script:autoItem.add_Click({
  $flag = if ($script:autoItem.Checked) { '-Enable' } else { '-Disable' }
  Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $autostart, $flag) -WindowStyle Hidden -Wait
})
$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$itemExit = $menu.Items.Add('退出托盘')
$itemExit.add_Click({
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
})
$itemExitAll = $menu.Items.Add('停止服务并退出')
$itemExitAll.add_Click({
  Stop-App
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $icon
$notify.Text = '墨炉 · 长篇小说工作台'
$notify.ContextMenuStrip = $menu
$notify.Visible = $true
$notify.add_DoubleClick({ Start-App })
$notify.add_BalloonTipClicked({ Start-App })

if (-not (Test-Health)) {
  Start-Background
  Start-Sleep -Milliseconds 1600
}
$notify.ShowBalloonTip(3000, '墨炉', '已在后台运行。双击图标打开工作台。', [System.Windows.Forms.ToolTipIcon]::Info)

[System.Windows.Forms.Application]::Run()
