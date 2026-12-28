// DashOS – liest aus, was gerade auf dem PC läuft (Windows-Mediensteuerung) + Lautstärke
// Funktioniert mit allem, was Windows kennt: Browser (YouTube Music, YouTube), Spotify, usw.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

/* ------------------------------------------------------------------
   Gemeinsamer C#-Teil für alle PowerShell-Helfer:
   Befehle zeilenweise über stdin (eigener Lese-Thread, blockiert die
   Hauptschleife nie) und Prüfung, ob DashOS noch läuft.
   Muss als C# 5 kompilieren (Windows PowerShell 5.1 / Add-Type).
------------------------------------------------------------------- */
const STDIN_CS = String.raw`
using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
public static class DashIn {
  static readonly ConcurrentQueue<string> q = new ConcurrentQueue<string>();
  // Hat einen Namen, damit auch die Windows-Taste den Helfer sofort wecken kann
  static readonly EventWaitHandle signal = new EventWaitHandle(false, EventResetMode.AutoReset, "DashOS-Helfer-" + Process.GetCurrentProcess().Id);
  static volatile bool closed = false;
  static Thread reader;
  public static void Start() {
    if (reader != null) return;
    reader = new Thread(Run);
    reader.IsBackground = true;
    reader.Start();
  }
  static void Run() {
    try {
      StreamReader r = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
      string line;
      while ((line = r.ReadLine()) != null) {
        line = line.Trim();
        if (line.Length > 0) { q.Enqueue(line); signal.Set(); }
      }
    } catch (Exception) { }
    closed = true;
    signal.Set();
  }
  // true, wenn stdin zu ist (DashOS weg oder beendet)
  public static bool Closed { get { return closed; } }
  // alle wartenden Befehle in Reihenfolge holen (jeder genau einmal)
  public static string[] Drain() {
    List<string> list = new List<string>();
    string s;
    while (q.TryDequeue(out s)) list.Add(s);
    return list.ToArray();
  }
  // bis zu ms warten, kehrt sofort zurück, wenn ein Befehl kommt
  public static bool Wait(int ms) { return signal.WaitOne(ms); }
  public static bool Alive(int pid) {
    if (pid <= 0) return true;
    try {
      Process p = Process.GetProcessById(pid);
      bool gone = p.HasExited;
      p.Dispose();
      return !gone;
    } catch (ArgumentException) { return false; }
    catch (Exception) { return true; }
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

# ---------- Befehle über stdin ----------
Add-Type -TypeDefinition @'
${STDIN_CS}
'@
[DashIn]::Start()

# ---------- Lautstärke (Windows Core Audio) ----------
try {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class DashAudio {
  static IAudioEndpointVolume Vol() {
    IMMDeviceEnumerator en = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice dev = null; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
    IAudioEndpointVolume v = null; Guid id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(dev.Activate(ref id, 23, 0, out v)); return v;
  }
  public static float Get() { float v = -1; Vol().GetMasterVolumeLevelScalar(out v); return v; }
  public static void Set(float v) { if (v < 0) v = 0; if (v > 1) v = 1; Vol().SetMasterVolumeLevelScalar(v, Guid.Empty); }
}
'@
  $hasAudio = $true
} catch { $hasAudio = $false; Log ("Audio: " + $_) }

# ---------- Vollbild-Erkennung (Spiele, Videos) ----------
try {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public class DashWin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
  [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetMonitorInfoW")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW")] static extern bool Process32First(IntPtr s, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32NextW")] static extern bool Process32Next(IntPtr s, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PROCESSENTRY32 {
    public uint dwSize; public uint cntUsage; public uint th32ProcessID; public IntPtr th32DefaultHeapID;
    public uint th32ModuleID; public uint cntThreads; public uint th32ParentProcessID; public int pcPriClassBase;
    public uint dwFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
  }

  const int GWL_STYLE = -16;
  const int WS_CAPTION = 0x00C00000;
  static readonly string[] Shell = new string[] {
    "WorkerW", "Progman", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow",
    "XamlExplorerHostIslandWindow", "TopLevelWindowForOverflowXamlIsland", "MultitaskingViewFrame",
    "TaskSwitcherWnd", "ForegroundStaging", "NotifyIconOverflowWindow", "Shell_InputSwitchTopLevelWindow"
  };

  public static string Aware() {
    try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return "ok"; } catch (Exception) { }
    try { if (SetProcessDPIAware()) return "fallback"; } catch (Exception) { }
    return "failed";
  }

  static uint lastPid = 0;
  static bool lastOwn = false;
  // gehört der Prozess zu DashOS (DashOS selbst oder eins seiner Kinder)?
  static bool IsOwn(uint pid, uint own) {
    if (own == 0) return false;
    if (pid == own) return true;
    if (pid == lastPid) return lastOwn;
    Dictionary<uint, uint> parent = new Dictionary<uint, uint>();
    IntPtr snap = CreateToolhelp32Snapshot(0x2, 0);
    if (snap != IntPtr.Zero && snap != new IntPtr(-1)) {
      try {
        PROCESSENTRY32 e = new PROCESSENTRY32();
        e.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
        if (Process32First(snap, ref e)) {
          do { parent[e.th32ProcessID] = e.th32ParentProcessID; } while (Process32Next(snap, ref e));
        }
      } finally { CloseHandle(snap); }
    }
    bool res = false;
    uint cur = pid;
    for (int i = 0; i < 8; i++) {
      uint p;
      if (!parent.TryGetValue(cur, out p) || p == 0 || p == cur) break;
      if (p == own) { res = true; break; }
      cur = p;
    }
    lastPid = pid; lastOwn = res;
    return res;
  }

  public static bool Fullscreen(int ownPid) {
    IntPtr f = GetForegroundWindow();
    if (f == IntPtr.Zero || f == GetShellWindow() || f == GetDesktopWindow() || !IsWindowVisible(f)) return false;
    StringBuilder sb = new StringBuilder(256); GetClassName(f, sb, 256); string c = sb.ToString();
    if (Array.IndexOf(Shell, c) >= 0) return false;
    uint pid; GetWindowThreadProcessId(f, out pid);
    if (IsOwn(pid, (uint)Math.Max(0, ownPid))) return false;
    int style = GetWindowLong(f, GWL_STYLE);
    if (IsZoomed(f) && (style & WS_CAPTION) == WS_CAPTION) return false; // normales maximiertes Fenster
    RECT r; if (!GetWindowRect(f, out r)) return false;
    IntPtr mon = MonitorFromWindow(f, 2);
    if (mon == IntPtr.Zero) return false;
    MONITORINFO mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (!GetMonitorInfo(mon, ref mi)) return false;
    RECT m = mi.rcMonitor;
    return r.L == m.L && r.T == m.T && r.R == m.R && r.B == m.B;
  }
}
'@
  $hasWin = $true
  $dpi = [DashWin]::Aware()
  if ($dpi -ne 'ok') { Log ("DPI-Bewusstsein: " + $dpi) }
} catch { $hasWin = $false; Log ("Vollbild: " + $_) }
function IsFull() {
  if (-not $hasWin) { return $false }
  try { return [DashWin]::Fullscreen($ppid) } catch { return $false }
}

# ---------- Mediensteuerung (WinRT) ----------
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'
})[0]
# jedes Warten auf WinRT hat ein Zeitlimit – nie mehr ewig hängen
function Await($op, [Type]$t, [int]$ms = 3000) {
  $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op))
  if (-not $task.Wait($ms)) { throw ("WinRT-Zeitlimit (" + $ms + " ms)") }
  return $task.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$script:mgr = $null
$script:mgrNext = 0
function GetMgr() {
  if ($script:mgr) { return $script:mgr }
  if ($sw.ElapsedMilliseconds -lt $script:mgrNext) { return $null }
  $script:mgrNext = $sw.ElapsedMilliseconds + 5000
  try {
    $script:mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  } catch { Log ("Manager: " + $_); $script:mgr = $null }
  return $script:mgr
}

function IsPlaying($x) {
  try { return ($x.GetPlaybackInfo().PlaybackStatus -eq 'Playing') } catch { return $false }
}

# Wiedergabe wählen: aktuelle behalten, solange sie spielt; sonst die erste, die spielt.
# Gemerkt wird sie über die App-ID; ist die App weg, wird sie vergessen.
$script:cur = $null
$script:curId = $null
function PickSession() {
  $m = GetMgr
  if (-not $m) { return $null }
  $list = @()
  try { $list = @($m.GetSessions()) } catch { Log ("Sitzungen: " + $_); $script:mgr = $null; return $null }
  $match = $null
  if ($script:curId) {
    foreach ($x in $list) { if ($x.SourceAppUserModelId -eq $script:curId) { $match = $x; break } }
    if (-not $match) { $script:cur = $null; $script:curId = $null }
  }
  if ($match -and (IsPlaying $match)) { $script:cur = $match; return $match }
  foreach ($x in $list) {
    if (IsPlaying $x) { $script:cur = $x; $script:curId = $x.SourceAppUserModelId; return $x }
  }
  if ($match) { $script:cur = $match; return $match }
  $c = $null
  try { $c = $m.GetCurrentSession() } catch {}
  if (-not $c -and $list.Count -gt 0) { $c = $list[0] }
  if ($c) { $script:cur = $c; $script:curId = $c.SourceAppUserModelId }
  return $c
}

function ReadArt($thumb) {
  $st = Await ($thumb.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  $type = 'image/png'
  if ($st.ContentType) { $type = $st.ContentType }
  $bytes = $null
  try {
    $size = [uint32]$st.Size
    $rd = [Windows.Storage.Streams.DataReader]::new($st.GetInputStreamAt(0))
    Await ($rd.LoadAsync($size)) ([uint32]) | Out-Null
    $bytes = New-Object byte[] $size
    $rd.ReadBytes($bytes)
  } catch {
    Log ("Cover (DataReader): " + $_)
    $ns = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st)
    $ms = New-Object System.IO.MemoryStream
    $ns.CopyTo($ms)
    $bytes = $ms.ToArray()
  }
  if ($bytes -and $bytes.Length -gt 0) { return "data:$type;base64," + [Convert]::ToBase64String($bytes) }
  return ''
}

function RunCmd($cmd) {
  $parts = $cmd -split ' '
  try {
    if ($parts[0] -eq 'takt') { $script:takt = [math]::Max(500, [int]$parts[1]) }
    elseif ($parts[0] -eq 'vol') { if ($hasAudio) { [DashAudio]::Set([float]$parts[1]) } }
    elseif ($parts[0] -eq 'volstep') { if ($hasAudio) { [DashAudio]::Set([DashAudio]::Get() + [float]$parts[1]) } }
    else {
      $s = PickSession
      if ($s) {
        switch ($parts[0]) {
          'toggle' { Await ($s.TryTogglePlayPauseAsync()) ([bool]) | Out-Null }
          'play'   { Await ($s.TryPlayAsync()) ([bool]) | Out-Null }
          'pause'  { Await ($s.TryPauseAsync()) ([bool]) | Out-Null }
          'next'   { Await ($s.TrySkipNextAsync()) ([bool]) | Out-Null }
          'prev'   { Await ($s.TrySkipPreviousAsync()) ([bool]) | Out-Null }
          'seek'   { Await ($s.TryChangePlaybackPositionAsync([long]([double]$parts[1] * 10000000))) ([bool]) | Out-Null }
        }
        Start-Sleep -Milliseconds 150
      }
    }
  } catch { Log ("Befehl " + $cmd + ": " + $_) }
}

# So oft wird nach der Musik gesehen. DashOS stellt das ein: schnell nur, wenn man es auch sieht
$takt = 3000
$lastKey = ''
$artTries = 0
function Status() {
  $vol = -1
  if ($hasAudio) { try { $vol = [math]::Round([DashAudio]::Get(), 3) } catch {} }
  $fs = IsFull
  try {
    $s = PickSession
    if (-not $s) { (@{ ready = $false; volume = $vol; fs = $fs } | ConvertTo-Json -Compress) }
    else {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $s.GetPlaybackInfo()
      $tl = $s.GetTimelineProperties()
      $playing = ($info.PlaybackStatus -eq 'Playing')
      $key = "$($p.Title)|$($p.Artist)"
      $art = $null
      if ($key -ne $script:lastKey) { $script:lastKey = $key; $script:artTries = 0; $art = '' }
      # Cover kommt bei Browsern oft erst kurz nach dem Titel: ein paar Mal nachfragen
      if ($script:artTries -lt 6 -and $p.Thumbnail) {
        try { $a = ReadArt $p.Thumbnail; if ($a) { $art = $a; $script:artTries = 99 } else { $script:artTries++ } }
        catch { $script:artTries++; Log ("Cover: " + $_) }
      } elseif ($script:artTries -lt 6) { $script:artTries++ }
      $pos = $tl.Position.TotalSeconds
      $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
      if ($playing) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
      if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
      if ($pos -lt 0) { $pos = 0 }
      $o = [ordered]@{ ready = $true; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; playing = $playing; time = $pos; duration = $dur; app = $s.SourceAppUserModelId; volume = $vol; fs = $fs }
      if ($art -ne $null) { $o.art = $art }
      $o | ConvertTo-Json -Compress
    }
  } catch { Log ("Status: " + $_); (@{ ready = $false; volume = $vol; fs = $fs } | ConvertTo-Json -Compress) }
}

$nextStatus = 0
$nextParent = 0
$quit = $false
while (-not $quit) {
  $now = $sw.ElapsedMilliseconds
  if ([DashIn]::Closed) { break }
  if ($now -ge $nextParent) {
    $nextParent = $now + 5000
    if ([DashIn]::Closed -or -not [DashIn]::Alive($ppid)) { Log 'DashOS ist weg – Mediensteuerung beendet sich'; break }
  }
  $cmds = [DashIn]::Drain()
  $did = $false
  if ($cmds.Length -gt 0) {
    # schnelle Lautstärke-Befehle zusammenfassen: nur der letzte zählt
    $lastVol = -1
    for ($i = 0; $i -lt $cmds.Length; $i++) { if ($cmds[$i] -like 'vol *') { $lastVol = $i } }
    for ($i = 0; $i -lt $cmds.Length; $i++) {
      $c = $cmds[$i]
      if ($c -eq 'exit') { $quit = $true; break }
      if ($c -like 'vol *' -and $i -ne $lastVol) { continue }
      RunCmd $c
      $did = $true
    }
  }
  if ($quit) { break }
  if ($did -or $sw.ElapsedMilliseconds -ge $nextStatus) {
    $nextStatus = $sw.ElapsedMilliseconds + $takt
    Status
  }
  # schlafen, bis die nächste Runde fällig ist oder ein Befehl kommt
  [void][DashIn]::Wait([int][math]::Max(50, [math]::Min(5000, $nextStatus - $sw.ElapsedMilliseconds)))
}
exit 0
`;

/* ------------------------------------------------------------------
   Gemeinsamer Starter für PowerShell-Helfer (auch von desk.js genutzt):
   stdin-Befehle, Neustart mit Wartezeit (2 s, 4 s, 8 s … max. 60 s),
   sanftes Beenden, Status.
------------------------------------------------------------------- */
function runHelper({ name, dataDir, script, onLine, onStart, staleFiles }) {
  const scriptPath = path.join(dataDir, `dashos-${name}.ps1`);
  const logPath = path.join(dataDir, `dashos-${name}.log`);
  for (const f of staleFiles || []) { try { fs.unlinkSync(path.join(dataDir, f)); } catch (e) { /* gibt es nicht */ } }
  fs.writeFileSync(scriptPath, '\ufeff' + script, 'utf8');
  try { fs.writeFileSync(logPath, ''); } catch (e) { /* egal */ }
  const logLine = (m) => { try { fs.appendFileSync(logPath, m.endsWith('\n') ? m : m + '\n'); } catch (e) { /* egal */ } };

  let child = null;
  let stopped = false;
  let restartNow = false;
  let delay = 2000;
  let startedAt = 0;
  let lastAt = 0;
  let timer = null;
  let killTimer = null;
  const pending = [];

  function write(line) {
    if (child && child.stdin && child.stdin.writable) {
      try { child.stdin.write(line + '\n'); return; } catch (e) { /* unten puffern */ }
    }
    if (stopped) return;
    pending.push(line);
    if (pending.length > 50) pending.shift();
  }

  function run() {
    timer = null;
    if (stopped) return;
    startedAt = Date.now();
    let c;
    try {
      c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, logPath, String(process.pid)],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { logLine('Start-Fehler: ' + e.message); schedule(); return; }
    child = c;
    c.on('error', (e) => logLine('Start-Fehler: ' + e.message));
    c.stdin.on('error', () => { /* Prozess schon weg */ });
    let buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;
        let obj;
        try { obj = JSON.parse(line); } catch (e) { continue; }
        lastAt = Date.now();
        try { onLine(obj); } catch (e) { logLine('Fehler beim Verarbeiten: ' + e.message); }
      }
    });
    c.stderr.on('data', (d) => logLine(String(d)));
    c.on('exit', (code) => {
      if (child === c) child = null;
      clearTimeout(killTimer);
      if (stopped) return;
      if (restartNow) { restartNow = false; delay = 2000; run(); return; }
      logLine(`Helfer beendet (Code ${code}), Neustart in ${delay / 1000} s`);
      schedule();
    });
    if (onStart) { try { onStart(); } catch (e) { /* egal */ } }
    while (pending.length) write(pending.shift());
  }

  function schedule() {
    if (startedAt && Date.now() - startedAt >= 60000) delay = 2000; // lief eine Minute sauber
    timer = setTimeout(run, delay);
    delay = Math.min(delay * 2, 60000);
  }

  function gracefulKill(c) {
    try { c.stdin.write('exit\n'); c.stdin.end(); } catch (e) { /* egal */ }
    clearTimeout(killTimer);
    killTimer = setTimeout(() => { try { c.kill(); } catch (e) { /* egal */ } }, 3000);
  }

  run();

  return {
    write,
    shutdown() {
      stopped = true;
      clearTimeout(timer); timer = null;
      pending.length = 0;
      const c = child;
      if (!c) return Promise.resolve();
      return new Promise((resolve) => { c.once('exit', () => resolve()); gracefulKill(c); });
    },
    restart() {
      stopped = false;
      delay = 2000;
      if (timer) { clearTimeout(timer); timer = null; }
      if (child) { restartNow = true; gracefulKill(child); } else run();
    },
    kill() {
      stopped = true;
      clearTimeout(timer); timer = null;
      if (child) { try { child.kill(); } catch (e) { /* egal */ } }
    },
    get status() { return { running: !!child, lastAt }; }
  };
}

function startMedia(dataDir, onState) {
  if (process.platform !== 'win32') {
    return { send() {}, stop() {}, shutdown() { return Promise.resolve(); }, restart() {}, get state() { return { ready: false }; }, get status() { return { running: false, lastAt: 0 }; } };
  }

  let state = { ready: false };
  let art = '';
  const h = runHelper({
    name: 'media', dataDir, script: SCRIPT,
    staleFiles: ['dashos-media.cmd.txt'],
    onLine(s) {
      if (typeof s.art === 'string' && s.art) art = s.art;
      if (s.art === '') art = '';
      if (!s.ready) art = '';
      state = { ...s, art };
      onState(state);
    }
  });

  return {
    send(cmd, arg) { h.write(arg != null ? `${cmd} ${arg}` : String(cmd)); },
    get state() { return state; },
    stop() { return h.shutdown(); },
    shutdown() { return h.shutdown(); },
    restart() { h.restart(); },
    get status() { return h.status; }
  };
}

module.exports = { startMedia, runHelper, STDIN_CS, MEDIA_SCRIPT: SCRIPT };
