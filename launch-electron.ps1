$electronExe = "C:\Users\User\ZCodeProject\app\node_modules\electron\dist\electron.exe"
$appDir = "C:\Users\User\ZCodeProject\app"

# Production 模式下,Electron 直接加载打包后的 index.html
# 需要修改 main 进程以支持 production 模式(ELECTRON_RENDERER_URL 为空)
# 现在先尝试直接启动
Write-Host "Launching Electron (production)..."
Write-Host "Binary: $electronExe"
Write-Host "Working dir: $appDir"

# 使用 cmd start 启动(真正独立)
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $electronExe
$psi.WorkingDirectory = $appDir
$psi.UseShellExecute = $true
$psi.WindowStyle = 'Normal'

try {
  [System.Diagnostics.Process]::Start($psi)
  Write-Host "Started!"
} catch {
  Write-Host "Error: $_"
}

Start-Sleep -Seconds 5
Write-Host "---PROCS---"
Get-Process electron -ErrorAction SilentlyContinue | Select-Object Id, ProcessName, StartTime | Format-Table -AutoSize