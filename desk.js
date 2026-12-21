// DashOS – Windows-Helfer für den Desktop:
// Live-Hintergrund hinter die Desktop-Symbole setzen, Taskleiste umstylen, Netzwerk-Tempo messen.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT = String.raw`
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$cmdFile = $args[0]
$logFile = $args[1]
function Log($m) { try { Add-Content -Path $logFile -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) } catch {} }

Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public class DashDesk {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string n);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr c, IntPtr p);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint p, StringBuilder s, uint f);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint p, string s, uint f);
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCAD d);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int x1, int y1, int x2, int y2, int w, int h);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool redraw);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }

  // Fenster mit runden Ecken: Windows 11 nativ, Windows 10 über eine runde Fensterform
  public static void Round(long hwnd, int r) {
    IntPtr h = new IntPtr(hwnd);
    int pref = r > 0 ? 2 : 1;
    int hr = DwmSetWindowAttribute(h, 33, ref pref, 4);
    if (hr == 0) { SetWindowRgn(h, IntPtr.Zero, true); return; } // Windows 11 rundet selbst
    if (r <= 0) { SetWindowRgn(h, IntPtr.Zero, true); return; }
    RECT rc; GetWindowRect(h, out rc);
    SetWindowRgn(h, CreateRoundRectRgn(0, 0, rc.R - rc.L + 1, rc.B - rc.T + 1, r * 2, r * 2), true);
  }

  [StructLayout(LayoutKind.Sequential)] struct ACCENT { public int State; public int Flags; public uint Color; public int Anim; }
  [StructLayout(LayoutKind.Sequential)] struct WCAD { public int Attr; public IntPtr Data; public int Size; }

  public static void Aware() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch {} }

  static IntPtr Worker() {
    IntPtr progman = FindWindow("Progman", null);
    IntPtr r;
    SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(0x1), 0, 1000, out r);
    SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0, 1000, out r);
    IntPtr worker = IntPtr.Zero;
    EnumWindows((top, p) => {
      IntPtr shell = FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null);
      if (shell != IntPtr.Zero) worker = FindWindowEx(IntPtr.Zero, top, "WorkerW", null);
      return true;
    }, IntPtr.Zero);
    if (worker == IntPtr.Zero) worker = FindWindowEx(progman, IntPtr.Zero, "WorkerW", null); // Windows 11 24H2
    return worker;
  }

  // Fenster hinter die Desktop-Symbole setzen; x/y = Position relativ zum gesamten Bildschirmbereich (Pixel)
  public static bool Behind(long hwnd, int x, int y, int w, int h) {
    IntPtr wk = Worker();
    if (wk == IntPtr.Zero) return false;
    SetParent(new IntPtr(hwnd), wk);
    SetWindowPos(new IntPtr(hwnd), IntPtr.Zero, x, y, w, h, 0x0004 | 0x0010 | 0x0040);
    return true;
  }

  // Original-Hintergrund von Windows neu zeichnen lassen
  public static void ResetWallpaper() {
    var sb = new StringBuilder(512);
    SystemParametersInfo(0x0073, 512, sb, 0);
    SystemParametersInfo(0x0014, 0, sb.ToString(), 0x02);
  }

  // Taskleiste: 0 normal, 1 durchsichtig, 2 verschwommen, 3 Acryl schwarz, 4 schwarz
  public static void Taskbar(int mode) {
    foreach (var cls in new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) {
      IntPtr h = IntPtr.Zero;
      while ((h = FindWindowEx(IntPtr.Zero, h, cls, null)) != IntPtr.Zero) Apply(h, mode);
    }
  }
  static void Apply(IntPtr h, int mode) {
    var a = new ACCENT();
    switch (mode) {
      case 1: a.State = 2; a.Flags = 2; a.Color = 0x00000000; break;
      case 2: a.State = 3; a.Flags = 2; a.Color = 0x00000000; break;
      case 3: a.State = 4; a.Flags = 2; a.Color = 0xCC0E0C0C; break;
      case 4: a.State = 2; a.Flags = 2; a.Color = 0xFF0E0C0C; break;
      default: a.State = 0; break;
    }
    int size = Marshal.SizeOf(a);
    IntPtr p = Marshal.AllocHGlobal(size);
    Marshal.StructureToPtr(a, p, false);
    var d = new WCAD { Attr = 19, Data = p, Size = size };
    SetWindowCompositionAttribute(h, ref d);
    Marshal.FreeHGlobal(p);
  }
}
'@
[DashDesk]::Aware()

$tb = 0
$lastRx = 0; $lastTx = 0; $lastT = Get-Date
$tick = 0
while ($true) {
  if (Test-Path $cmdFile) {
    $tmp = $cmdFile + '.run'
    try { Move-Item -Path $cmdFile -Destination $tmp -Force } catch { }
    $lines = @()
    if (Test-Path $tmp) { $lines = Get-Content $tmp; Remove-Item $tmp -Force }
    foreach ($cmd in $lines) {
      $p = $cmd.Trim() -split ' '
      try {
        switch ($p[0]) {
          'behind' { $ok = [DashDesk]::Behind([long]$p[1], [int]$p[2], [int]$p[3], [int]$p[4], [int]$p[5]); if (-not $ok) { Log 'Hintergrund: WorkerW nicht gefunden' } }
          'resetwall' { [DashDesk]::ResetWallpaper() }
          'tb' { $tb = [int]$p[1]; [DashDesk]::Taskbar($tb) }
          'round' { [DashDesk]::Round([long]$p[1], [int]$p[2]) }
        }
      } catch { Log ("Befehl " + $cmd + ": " + $_) }
    }
  }
  # Explorer setzt die Taskleiste gern zurück – regelmäßig nachziehen
  if ($tb -ne 0 -and $tick % 2 -eq 0) { try { [DashDesk]::Taskbar($tb) } catch {} }

  # Netzwerk-Tempo (jede Sekunde)
  if ($tick % 10 -eq 0) {
    try {
      $rx = 0; $tx = 0
      foreach ($n in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($n.OperationalStatus -ne 'Up' -or $n.NetworkInterfaceType -eq 'Loopback') { continue }
        $s = $n.GetIPStatistics(); $rx += $s.BytesReceived; $tx += $s.BytesSent
      }
      $now = Get-Date; $dt = ($now - $lastT).TotalSeconds
      if ($lastRx -gt 0 -and $dt -gt 0) {
        $o = @{ net = @{ down = [math]::Round(($rx - $lastRx) / $dt); up = [math]::Round(($tx - $lastTx) / $dt) } }
        $o | ConvertTo-Json -Compress
      }
      $lastRx = $rx; $lastTx = $tx; $lastT = $now
    } catch {}
  }
  $tick++
  Start-Sleep -Milliseconds 100
}
`;

function startDesk(dataDir, onData) {
  if (process.platform !== 'win32') return { send() {}, stop() {} };
  const scriptPath = path.join(dataDir, 'dashos-desk.ps1');
  const cmdPath = path.join(dataDir, 'dashos-desk.cmd.txt');
  const logPath = path.join(dataDir, 'dashos-desk.log');
  fs.writeFileSync(scriptPath, '\ufeff' + SCRIPT, 'utf8');
  try { fs.writeFileSync(logPath, ''); } catch (e) { /* egal */ }

  let child = null;
  let stopped = false;
  const queue = [];
  function flush() {
    if (!queue.length) return;
    try {
      // anhängen, falls noch Befehle offen sind
      fs.appendFileSync(cmdPath, queue.splice(0).join('\n') + '\n', 'utf8');
    } catch (e) { /* egal */ }
  }
  function run() {
    child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, cmdPath, logPath], { windowsHide: true });
    child.on('error', (e) => { try { fs.appendFileSync(logPath, 'Start-Fehler: ' + e.message + '\n'); } catch (x) { /* egal */ } });
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line.startsWith('{')) { try { onData(JSON.parse(line)); } catch (e) { /* egal */ } }
      }
    });
    child.stderr.on('data', (d) => { try { fs.appendFileSync(logPath, String(d)); } catch (e) { /* egal */ } });
    child.on('exit', () => { if (!stopped) setTimeout(run, 2000); });
  }
  run();
  return {
    send(...parts) { queue.push(parts.join(' ')); flush(); },
    stop() { stopped = true; if (child) child.kill(); }
  };
}

module.exports = { startDesk };
