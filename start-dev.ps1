$appDir = "C:\Users\User\ZCodeProject\app"
Set-Location $appDir

# 启动 Vite Dev Server (独立进程)
Write-Host "Starting Vite dev server..."
Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "npm run dev" `
  -WorkingDirectory $appDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput "$appDir\dev-stdout.log" `
  -RedirectStandardError "$appDir\dev-stderr.log"

Write-Host "Started. PID stored."
Start-Sleep -Seconds 25
Write-Host "---"
Write-Host "Electron processes:"
Get-Process electron -ErrorAction SilentlyContinue | Select-Object Id, ProcessName | Format-Table -AutoSize
Write-Host "Port 5173:"
$tcp = Test-NetConnection -ComputerName localhost -Port 5173 -InformationLevel Quiet -WarningAction SilentlyContinue
Write-Host "Listening: $tcp"
Write-Host "Dev log tail:"
Get-Content "$appDir\dev-stdout.log" -Tail 15