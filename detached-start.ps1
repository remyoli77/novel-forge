# 用 P/Invoke CreateProcess + CREATE_NEW_PROCESS_GROUP + DETACHED_PROCESS
# 完全切断与父 session 的关系

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Diagnostics;
public class Detached {
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
  static extern bool CreateProcess(
    string lpApplicationName,
    string lpCommandLine,
    IntPtr lpProcessAttributes,
    IntPtr lpThreadAttributes,
    bool bInheritHandles,
    uint dwCreationFlags,
    IntPtr lpEnvironment,
    string lpCurrentDirectory,
    [In] ref STARTUPINFO lpStartupInfo,
    out PROCESS_INFORMATION lpProcessInformation);

  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct STARTUPINFO {
    public int cb;
    public string lpReserved;
    public string lpDesktop;
    public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize;
    public int dwXCountChars, dwYCountChars;
    public int dwFillAttribute;
    public int dwFlags;
    public short wShowWindow;
    public short cbReserved2;
    public IntPtr lpReserved2;
    public IntPtr hStdInput;
    public IntPtr hStdOutput;
    public IntPtr hStdError;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct PROCESS_INFORMATION {
    public IntPtr hProcess;
    public IntPtr hThread;
    public int dwProcessId;
    public int dwThreadId;
  }

  public static int Spawn(string cmd, string workDir) {
    var si = new STARTUPINFO();
    si.cb = Marshal.SizeOf(si);
    var pi = new PROCESS_INFORMATION();
    // CREATE_NEW_PROCESS_GROUP = 0x00000200
    // DETACHED_PROCESS = 0x00000008
    // CREATE_BREAKAWAY_FROM_JOB = 0x01000000
    uint flags = 0x00000008 | 0x00000200 | 0x01000000;
    bool ok = CreateProcess(null, cmd, IntPtr.Zero, IntPtr.Zero, false, flags,
      IntPtr.Zero, workDir, ref si, out pi);
    if (!ok) {
      Console.WriteLine($"CreateProcess failed: {Marshal.GetLastWin32Error()}");
      return -1;
    }
    return pi.dwProcessId;
  }
}
"@

$appDir = "C:\Users\User\ZCodeProject\app"
$cmd = "cmd.exe /c cd /d `"$appDir`" && npm run dev > `"$appDir\dev-stdout.log`" 2> `"$appDir\dev-stderr.log`""

Write-Host "Spawning detached dev process..."
$pid = [Detached]::Spawn($cmd, $appDir)
Write-Host "Spawned PID: $pid"

Start-Sleep -Seconds 25
Write-Host "---PROCS---"
Get-Process electron -ErrorAction SilentlyContinue | Select-Object Id, ProcessName | Format-Table -AutoSize
Write-Host "---PORT---"
$tcp = Test-NetConnection -ComputerName localhost -Port 5173 -InformationLevel Quiet -WarningAction SilentlyContinue
Write-Host "Port 5173 listening: $tcp"
Write-Host "---LOG---"
Get-Content "$appDir\dev-stdout.log" -Tail 10