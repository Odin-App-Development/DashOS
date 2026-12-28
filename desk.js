// DashOS – Windows-Helfer für den Desktop:
// Live-Hintergrund hinter die Desktop-Symbole setzen, Taskleiste umstylen, Netzwerk-Tempo messen,
// Zwischenablage und Explorer-Neustart bemerken.
const { runHelper, STDIN_CS } = require('./media');

const DESK_CS = String.raw`
using System; using System.Runtime.InteropServices; using System.Text;
using System.Net.NetworkInformation; using System.Text.RegularExpressions;
public class DashDesk {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string n);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr c, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW")] static extern bool SpiGet(uint a, uint p, StringBuilder s, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW")] static extern bool SpiSet(uint a, uint p, string s, uint f);
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCAD d);
  [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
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

  // "ok", "fallback" (nur System-DPI) oder "failed"
  public static string Aware() {
    try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return "ok"; } catch (Exception) { }
    try { if (SetProcessDPIAware()) return "fallback"; } catch (Exception) { }
    return "failed";
  }

  public static uint Clip() { return GetClipboardSequenceNumber(); }
  public static long Tray() { return FindWindow("Shell_TrayWnd", null).ToInt64(); }

  // Ziel hinter den Desktop-Symbolen finden.
  // Windows 11 24H2: SHELLDLL_DefView liegt direkt in Progman -> Ziel ist Progman, Platz direkt unter DefView.
  // Sonst klassisch: der WorkerW, der in der Z-Reihenfolge direkt nach dem Fenster mit DefView kommt.
  static IntPtr Target(out IntPtr below) {
    below = IntPtr.Zero;
    IntPtr progman = FindWindow("Progman", null);
    if (progman == IntPtr.Zero) return IntPtr.Zero;
    IntPtr r;
    SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(0x1), 0, 1000, out r);
    SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0, 1000, out r);
    IntPtr dv = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
    if (dv != IntPtr.Zero) {
      IntPtr innerWorker = FindWindowEx(progman, IntPtr.Zero, "WorkerW", null);
      if (innerWorker != IntPtr.Zero) { below = dv; return progman; } // 24H2-Aufbau
    }
    IntPtr worker = IntPtr.Zero;
    EnumWindows(delegate(IntPtr top, IntPtr p) {
      IntPtr shell = FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null);
      if (shell != IntPtr.Zero) {
        worker = FindWindowEx(IntPtr.Zero, top, "WorkerW", null);
        return false;
      }
      return true;
    }, IntPtr.Zero);
    if (worker != IntPtr.Zero) return worker;
    // DefView in Progman, aber (noch) kein WorkerW daneben: trotzdem unter DefView einordnen
    if (dv != IntPtr.Zero) { below = dv; return progman; }
    return IntPtr.Zero;
  }

  // Fenster hinter die Desktop-Symbole setzen; x/y = Position relativ zum gesamten Bildschirmbereich (Pixel)
  public static bool Behind(long hwnd, int x, int y, int w, int h) {
    IntPtr win = new IntPtr(hwnd);
    if (!IsWindow(win)) return false;
    IntPtr below;
    IntPtr target = Target(out below);
    if (target == IntPtr.Zero) return false;
    SetParent(win, target);
    if (GetParent(win) != target) return false;
    if (below != IntPtr.Zero) return SetWindowPos(win, below, x, y, w, h, 0x0010 | 0x0040);
    return SetWindowPos(win, IntPtr.Zero, x, y, w, h, 0x0004 | 0x0010 | 0x0040);
  }

  // Original-Hintergrund von Windows neu zeichnen lassen
  public static bool ResetWallpaper() {
    StringBuilder sb = new StringBuilder(1024);
    if (!SpiGet(0x0073, (uint)sb.Capacity, sb, 0)) return false;
    return SpiSet(0x0014, 0, sb.ToString(), 0x02);
  }

  // Taskleiste: 0 normal, 1 durchsichtig, 2 verschwommen, 3 Acryl schwarz, 4 schwarz
  public static void Taskbar(int mode) {
    foreach (string cls in new string[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) {
      IntPtr h = IntPtr.Zero;
      while ((h = FindWindowEx(IntPtr.Zero, h, cls, null)) != IntPtr.Zero) Apply(h, mode);
    }
  }
  static void Apply(IntPtr h, int mode) {
    ACCENT a = new ACCENT();
    switch (mode) {
      case 1: a.State = 2; a.Flags = 2; a.Color = 0x00000000; break;
      case 2: a.State = 3; a.Flags = 2; a.Color = 0x00000000; break;
      case 3: a.State = 4; a.Flags = 2; a.Color = 0xCC0E0C0C; break;
      case 4: a.State = 2; a.Flags = 2; a.Color = 0xFF0E0C0C; break;
      default: a.State = 0; break;
    }
    int size = Marshal.SizeOf(a);
    IntPtr p = Marshal.AllocHGlobal(size);
    try {
      Marshal.StructureToPtr(a, p, false);
      WCAD d = new WCAD(); d.Attr = 19; d.Data = p; d.Size = size;
      SetWindowCompositionAttribute(h, ref d);
    } finally { Marshal.FreeHGlobal(p); }
  }

  // Summe der Bytes über echte Netzwerkkarten (ohne Tunnel, Loopback, VPN, virtuelle Adapter)
  static readonly Regex skipName = new Regex("Virtual|VPN|Hyper-V|VMware|Loopback|Pseudo", RegexOptions.IgnoreCase);
  static readonly Regex skipTap = new Regex("\\bTAP\\b");
  public static long[] Net() {
    long rx = 0, tx = 0;
    foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
      if (n.OperationalStatus != OperationalStatus.Up) continue;
      if (n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
      string label = (n.Name ?? "") + " " + (n.Description ?? "");
      if (skipName.IsMatch(label) || skipTap.IsMatch(label)) continue;
      try {
        IPInterfaceStatistics s = n.GetIPStatistics();
        rx += s.BytesReceived; tx += s.BytesSent;
      } catch (Exception) { }
    }
    return new long[] { rx, tx };
  }

  /* ---------- Eigene Taskleiste: Fensterliste, AppBar, Windows-Leiste verstecken ---------- */
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int n);
  [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint m, ref APPBARDATA d);
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }

  static string Exe(uint pid) {
    IntPtr p = OpenProcess(0x1000, false, pid);
    if (p == IntPtr.Zero) return "";
    try { StringBuilder sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageName(p, 0, sb, ref n) ? sb.ToString() : ""; }
    finally { CloseHandle(p); }
  }
  static string Esc(string s) {
    StringBuilder b = new StringBuilder();
    foreach (char c in s) {
      if (c == '"' || c == '\\') { b.Append('\\'); b.Append(c); }
      else if (c < 32) b.Append(' ');
      else b.Append(c);
    }
    return b.ToString();
  }
  // Alle Fenster, die in eine Taskleiste gehören, als JSON-Liste
  public static string Windows(int ownPid) {
    StringBuilder json = new StringBuilder("[");
    IntPtr fg = GetForegroundWindow();
    bool first = true;
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      if (!IsWindowVisible(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true;          // hat einen Besitzer (Dialog)
      int ex = GetWindowLong(h, -20);
      if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;   // Werkzeugfenster
      if ((ex & 0x08000000) != 0 && (ex & 0x40000) == 0) return true; // NOACTIVATE
      int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (cloaked != 0) return true;                               // versteckte Store-Apps
      StringBuilder t = new StringBuilder(512); GetWindowText(h, t, 512);
      if (t.Length == 0) return true;
      StringBuilder c = new StringBuilder(256); GetClassName(h, c, 256);
      string cls = c.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if ((int)pid == ownPid) return true;
      if (!first) json.Append(",");
      first = false;
      json.Append("{\"h\":\"").Append(h.ToInt64()).Append("\",\"t\":\"").Append(Esc(t.ToString()))
          .Append("\",\"exe\":\"").Append(Esc(Exe(pid))).Append("\",\"pid\":").Append(pid)
          .Append(",\"act\":").Append(h == fg ? "true" : "false")
          .Append(",\"min\":").Append(IsIconic(h) ? "true" : "false").Append("}");
      return true;
    }, IntPtr.Zero);
    return json.Append("]").ToString();
  }
  // Klick in der eigenen Taskleiste: vorne -> minimieren, sonst nach vorne holen
  public static void Activate(long hwnd, bool toggle) {
    IntPtr h = new IntPtr(hwnd);
    if (!IsWindow(h)) return;
    if (toggle && h == GetForegroundWindow() && !IsIconic(h)) { ShowWindow(h, 6); return; }
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); // Windows erlaubt dann das Nach-vorne-Holen
    SetForegroundWindow(h);
  }
  public static void CloseWin(long hwnd) { PostMessage(new IntPtr(hwnd), 0x0010, IntPtr.Zero, IntPtr.Zero); }

  // Windows-Taskleiste verstecken (automatisch ausblenden + unsichtbar) und wiederherstellen
  static int savedState = -1;
  public static void HideTray(bool hide) {
    APPBARDATA d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    IntPtr tray = FindWindow("Shell_TrayWnd", null);
    d.hWnd = tray;
    if (hide) {
      if (savedState < 0) savedState = (int)SHAppBarMessage(4, ref d).ToUInt32(); // ABM_GETSTATE
      d.lParam = new IntPtr(1); SHAppBarMessage(10, ref d);                       // ABM_SETSTATE autohide
    } else if (savedState >= 0) {
      d.lParam = new IntPtr(savedState); SHAppBarMessage(10, ref d);
      savedState = -1;
    }
    foreach (string cls in new string[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) {
      IntPtr h = IntPtr.Zero;
      while ((h = FindWindowEx(IntPtr.Zero, h, cls, null)) != IntPtr.Zero) ShowWindow(h, hide ? 0 : 5);
    }
    // Windows 10: der Start-Knopf ist ein eigenes Fenster
    IntPtr start = FindWindow("Button", "Start");
    if (start != IntPtr.Zero) ShowWindow(start, hide ? 0 : 5);
  }
  public static bool TrayVisible() {
    IntPtr t = FindWindow("Shell_TrayWnd", null);
    return t != IntPtr.Zero && IsWindowVisible(t);
  }
  // Eigene Leiste als "AppBar" anmelden: maximierte Fenster lassen unten Platz frei
  static IntPtr bar = IntPtr.Zero;
  public static bool AppBar(long hwnd, int left, int top, int right, int bottom, int height) {
    APPBARDATA d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    if (hwnd == 0) {
      if (bar != IntPtr.Zero) { d.hWnd = bar; SHAppBarMessage(1, ref d); bar = IntPtr.Zero; } // ABM_REMOVE
      return true;
    }
    IntPtr h = new IntPtr(hwnd);
    if (bar != h) {
      if (bar != IntPtr.Zero) { APPBARDATA o = d; o.hWnd = bar; SHAppBarMessage(1, ref o); }
      d.hWnd = h; d.uCallbackMessage = 0x8000 + 77;
      if (SHAppBarMessage(0, ref d).ToUInt32() == 0) return false;                // ABM_NEW
      bar = h;
    }
    d.hWnd = h; d.uEdge = 3;                                                       // unten
    d.rc.L = left; d.rc.R = right; d.rc.B = bottom; d.rc.T = bottom - height;
    SHAppBarMessage(2, ref d);                                                     // ABM_QUERYPOS
    d.rc.T = d.rc.B - height;
    SHAppBarMessage(3, ref d);                                                     // ABM_SETPOS
    return true;
  }

  /* ---------- Windows-11-Look für Windows 10: Symbole in die Mitte ---------- */
  public static bool IsWin10() { return Environment.OSVersion.Version.Build < 22000; }
  public static long TaskList() {
    IntPtr tray = FindWindow("Shell_TrayWnd", null);
    IntPtr rebar = FindWindowEx(tray, IntPtr.Zero, "ReBarWindow32", null);
    IntPtr sw = FindWindowEx(rebar, IntPtr.Zero, "MSTaskSwWClass", null);
    return FindWindowEx(sw, IntPtr.Zero, "MSTaskListWClass", null).ToInt64();
  }
  // Symbolleiste verschieben: Mitte der Taskleiste - halbe Breite der Symbole
  public static void Center(long listH, int iconsWidth, bool on) {
    IntPtr list = new IntPtr(listH);
    if (!IsWindow(list)) return;
    IntPtr parent = GetParent(list);
    RECT pr; GetWindowRect(parent, out pr);
    RECT tr; GetWindowRect(FindWindow("Shell_TrayWnd", null), out tr);
    RECT lr; GetWindowRect(list, out lr);
    int x = 0;
    if (on && iconsWidth > 0) {
      int mid = (tr.L + tr.R) / 2;
      x = Math.Max(0, mid - iconsWidth / 2 - pr.L);
      x = Math.Min(x, Math.Max(0, (pr.R - pr.L) - iconsWidth));
    }
    if (lr.L - pr.L == x) return;
    SetWindowPos(list, IntPtr.Zero, x, 0, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x0400); // NOSIZE|NOZORDER|NOACTIVATE|NOSENDCHANGING
  }
}

/* Windows-Taste abfangen: allein gedrückt -> DashOS-Startmenü statt Windows-Start.
   Kombinationen (Win+E, Win+D, Win+Shift+S …) funktionieren weiter. */
public static class DashKeys {
  delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc fn, IntPtr mod, uint tid);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint tid, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint msg; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
  [StructLayout(LayoutKind.Sequential)] struct KB { public uint vk; public uint scan; public uint flags; public uint time; public IntPtr extra; }

  static HookProc proc;           // festhalten, sonst räumt .NET den Rückruf weg
  static IntPtr hook = IntPtr.Zero;
  static System.Threading.Thread th;
  static uint tid;
  static volatile bool winDown = false, other = false;
  static int pressed = 0;
  static System.Threading.EventWaitHandle wecker = null;
  public static bool Pressed() { return System.Threading.Interlocked.Exchange(ref pressed, 0) > 0; }

  public static void Enable(bool on) {
    if (on && th == null) {
      th = new System.Threading.Thread(Run);
      th.IsBackground = true;
      th.Start();
    } else if (!on && th != null) {
      PostThreadMessage(tid, 0x0012, IntPtr.Zero, IntPtr.Zero); // WM_QUIT
      th = null;
    }
  }
  static void Run() {
    tid = GetCurrentThreadId();
    proc = Callback;
    hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0); // WH_KEYBOARD_LL
    MSG m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
    if (hook != IntPtr.Zero) { UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
    winDown = false;
  }
  static IntPtr Callback(int code, IntPtr w, IntPtr l) {
    if (code >= 0) {
      KB k = (KB)Marshal.PtrToStructure(l, typeof(KB));
      bool injected = (k.flags & 0x10) != 0;
      int msg = w.ToInt32();
      bool down = msg == 0x0100 || msg == 0x0104, up = msg == 0x0101 || msg == 0x0105;
      bool isWin = k.vk == 0x5B || k.vk == 0x5C;
      if (!injected) {
        if (isWin && down) { if (!winDown) { winDown = true; other = false; } }
        else if (down && winDown) other = true;
        else if (isWin && up && winDown) {
          winDown = false;
          if (!other) {
            // eine "leere" Taste dazwischen: Windows denkt an eine Kombination und öffnet sein Startmenü nicht
            keybd_event(0xFF, 0, 0, UIntPtr.Zero);
            keybd_event(0xFF, 0, 2, UIntPtr.Zero);
            System.Threading.Interlocked.Exchange(ref pressed, 1);
            try { if (wecker == null) wecker = new System.Threading.EventWaitHandle(false, System.Threading.EventResetMode.AutoReset, "DashOS-Helfer-" + System.Diagnostics.Process.GetCurrentProcess().Id); wecker.Set(); } catch (Exception) { }
          }
        }
      }
    }
    return CallNextHookEx(hook, code, w, l);
  }
}
`;

const SCRIPT = String.raw`
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$logFile = $args[0]
$ppid = 0
if ($args.Count -gt 1) { $ppid = [int]$args[1] }
function Log($m) { try { Add-Content -Path $logFile -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) } catch {} }

Add-Type -TypeDefinition @'
${STDIN_CS}
'@
[DashIn]::Start()

Add-Type -TypeDefinition @'
${DESK_CS}
'@
$dpi = [DashDesk]::Aware()
if ($dpi -ne 'ok') { Log ("DPI-Bewusstsein: " + $dpi + " (Koordinaten können bei Skalierung abweichen)") }

$tb = 0
$placed = $false
$mode = 'windows'
$lastWins = ''
$nextWins = 0; $nextMode = 0; $netz = $false
$ownPid = $ppid
$uia = $false
try { Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $uia = $true } catch { Log ("UI-Automation fehlt: " + $_) }

# Breite aller Symbole in der Windows-10-Taskleiste (über UI-Automation)
function IconsWidth($listH) {
  if (-not $script:uia -or $listH -eq 0) { return 0 }
  try {
    $el = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$listH)
    $kids = $el.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    $w = 0
    foreach ($k in $kids) { $r = $k.Current.BoundingRectangle; if (-not $r.IsEmpty) { $w += [int]$r.Width } }
    return $w
  } catch { return 0 }
}
function SetMode($m) {
  $old = $script:mode
  $script:mode = $m
  if ($old -eq 'own' -and $m -ne 'own') { [DashDesk]::AppBar(0,0,0,0,0,0) | Out-Null; [DashDesk]::HideTray($false) }
  if ($old -eq 'win11' -and $m -ne 'win11') { [DashDesk]::Center([DashDesk]::TaskList(), 0, $false) }
  if ($m -eq 'own') { [DashDesk]::HideTray($true) }
  $script:lastWins = ''
}
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$nextParent = 0; $nextTb = 0; $nextNet = 0; $nextTray = 0
$lastRx = -1; $lastTx = -1; $lastNetMs = 0
$tray = [DashDesk]::Tray()
$clip = [DashDesk]::Clip()
(@{ clip = $clip } | ConvertTo-Json -Compress)

function Cleanup() {
  try { [DashKeys]::Enable($false) } catch {}
  try { SetMode 'windows' } catch { Log ("Aufräumen Taskleisten-Modus: " + $_) }
  try { [DashDesk]::Taskbar(0) } catch { Log ("Aufräumen Taskleiste: " + $_) }
  if ($script:placed) { try { [void][DashDesk]::ResetWallpaper() } catch { Log ("Aufräumen Hintergrund: " + $_) } }
}

$quit = $false
while (-not $quit) {
  $now = $sw.ElapsedMilliseconds

  # DashOS noch da?
  if ($now -ge $nextParent) {
    $nextParent = $now + 5000
    if ([DashIn]::Closed -or -not [DashIn]::Alive($ppid)) { Log 'DashOS ist weg – räume auf und beende'; break }
  }

  foreach ($cmd in [DashIn]::Drain()) {
    $p = $cmd -split ' '
    try {
      switch ($p[0]) {
        'exit' { $quit = $true }
        'netz' { $netz = ($p[1] -eq 'on'); $lastRx = -1; $nextNet = 0 }
        'behind' {
          $ok = $false
          try { $ok = [DashDesk]::Behind([long]$p[1], [int]$p[2], [int]$p[3], [int]$p[4], [int]$p[5]) } catch { Log ("Hintergrund: " + $_) }
          if ($ok) { $placed = $true } else { Log 'Hintergrund: kein Platz hinter den Symbolen gefunden' }
          (@{ behind = @{ hwnd = [string]$p[1]; ok = [bool]$ok } } | ConvertTo-Json -Compress)
        }
        'resetwall' { [void][DashDesk]::ResetWallpaper(); $placed = $false }
        'tb' { $tb = [int]$p[1]; [DashDesk]::Taskbar($tb); $nextTb = $now + 1500 }
        'round' { [DashDesk]::Round([long]$p[1], [int]$p[2]) }
        'tbmode' { SetMode $p[1] }
        'winkey' { [DashKeys]::Enable($p[1] -eq 'on') }
        'appbar' { [void][DashDesk]::AppBar([long]$p[1], [int]$p[2], [int]$p[3], [int]$p[4], [int]$p[5], [int]$p[6]) }
        'activate' { [DashDesk]::Activate([long]$p[1], $p[2] -eq '1') }
        'closewin' { [DashDesk]::CloseWin([long]$p[1]) }
        'showtray' { $script:keepHidden = $false; [DashDesk]::HideTray($false) }
        'hidetray' { $script:keepHidden = $true; if ($mode -eq 'own') { [DashDesk]::HideTray($true) } }
      }
    } catch { Log ("Befehl " + $cmd + ": " + $_) }
    if ($quit) { break }
  }
  if ($quit) { break }

  # Windows-Taste allein gedrückt?
  if ([DashKeys]::Pressed()) { [Console]::Out.WriteLine('{"winkey":true}'); [Console]::Out.Flush() }

  # Zwischenablage geändert? (billig, jede Runde)
  $c = [DashDesk]::Clip()
  if ($c -ne $clip) { $clip = $c; (@{ clip = $clip } | ConvertTo-Json -Compress) }

  # Explorer neu gestartet? (Taskleiste hat ein neues Fenster)
  if ($now -ge $nextTray) {
    $nextTray = $now + 2500
    $t = [DashDesk]::Tray()
    if ($t -ne 0 -and $t -ne $tray) {
      if ($tray -ne 0) {
        Log 'Explorer wurde neu gestartet'
        (@{ explorer = $true } | ConvertTo-Json -Compress)
        if ($tb -ne 0) { try { [DashDesk]::Taskbar($tb) } catch {} }
      }
      $tray = $t
    } elseif ($t -eq 0) { $tray = 0 }
  }

  # Explorer setzt die Taskleiste gern zurück – regelmäßig nachziehen
  if ($tb -ne 0 -and $now -ge $nextTb) { $nextTb = $now + 1500; try { [DashDesk]::Taskbar($tb) } catch {} }

  # Eigene Leiste: Fensterliste melden, Windows-Leiste versteckt halten
  if ($mode -eq 'own' -and $now -ge $nextWins) {
    $nextWins = $now + 500
    try {
      $w = [DashDesk]::Windows($ownPid)
      if ($w -ne $lastWins) { $lastWins = $w; [Console]::Out.WriteLine('{"wins":' + $w + '}'); [Console]::Out.Flush() }
    } catch { Log ("Fensterliste: " + $_) }
  }
  if ($now -ge $nextMode) {
    $nextMode = $now + 1500
    if ($mode -eq 'own' -and $script:keepHidden -ne $false -and [DashDesk]::TrayVisible()) { try { [DashDesk]::HideTray($true) } catch {} }
    if ($mode -eq 'win11' -and [DashDesk]::IsWin10()) {
      try { $l = [DashDesk]::TaskList(); [DashDesk]::Center($l, (IconsWidth $l), $true) } catch {}
    }
  }

  # Netzwerk-Tempo (jede Sekunde), nie negativ
  if ($netz -and $now -ge $nextNet) {
    $nextNet = $now + 1000
    try {
      $n = [DashDesk]::Net()
      $rx = $n[0]; $tx = $n[1]
      $dt = ($now - $lastNetMs) / 1000.0
      if ($lastRx -ge 0 -and $dt -gt 0 -and $rx -ge $lastRx -and $tx -ge $lastTx) {
        $o = @{ net = @{ down = [math]::Round(($rx - $lastRx) / $dt); up = [math]::Round(($tx - $lastTx) / $dt) } }
        $o | ConvertTo-Json -Compress
      }
      # Zähler gesunken (Adapter weg/neu): neue Basis, nichts melden
      $lastRx = $rx; $lastTx = $tx; $lastNetMs = $now
    } catch { Log ("Netzwerk: " + $_) }
  }

  # Die Windows-Taste und Befehle wecken sofort, sonst reicht zweimal pro Sekunde
  [void][DashIn]::Wait(500)
}
Cleanup
exit 0
`;

function startDesk(dataDir, onData) {
  if (process.platform !== 'win32') {
    return { send() {}, stop() {}, shutdown() { return Promise.resolve(); }, restart() {}, get status() { return { running: false, lastAt: 0 }; } };
  }
  let lastTb = null;
  let lastMode = null;
  let lastWinkey = null;
  const h = runHelper({
    name: 'desk', dataDir, script: SCRIPT,
    staleFiles: ['dashos-desk.cmd.txt', 'dashos-desk.cmd.txt.run'],
    onLine: (o) => onData(o),
    // nach einem Neustart des Helfers den Taskleisten-Stil wieder setzen
    onStart() {
      if (lastTb != null && lastTb !== '0') h && h.write('tb ' + lastTb);
      if (lastMode && lastMode !== 'windows') h && h.write('tbmode ' + lastMode);
      if (lastWinkey === 'on') h && h.write('winkey on');
    }
  });
  return {
    send(...parts) {
      const line = parts.map((p) => String(p)).join(' ');
      if (parts[0] === 'tb') lastTb = String(parts[1]);
      if (parts[0] === 'tbmode') lastMode = String(parts[1]);
      if (parts[0] === 'winkey') lastWinkey = String(parts[1]);
      h.write(line);
    },
    stop() { return h.shutdown(); },
    shutdown() { return h.shutdown(); },
    restart() { h.restart(); },
    get status() { return h.status; }
  };
}

module.exports = { startDesk, DESK_SCRIPT: SCRIPT, DESK_CS };
