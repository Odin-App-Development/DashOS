// DashOS – liest aus, was gerade auf dem PC läuft (Windows-Mediensteuerung) + Lautstärke
// Funktioniert mit allem, was Windows kennt: Browser (YouTube Music, YouTube), Spotify, usw.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT = String.raw`
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$cmdFile = $args[0]
$logFile = $args[1]
function Log($m) { try { Add-Content -Path $logFile -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) } catch {} }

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
    var en = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice dev = null; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
    IAudioEndpointVolume v = null; var id = typeof(IAudioEndpointVolume).GUID;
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
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public class DashWin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
  [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public struct RECT { public int L, T, R, B; }
  public static bool Fullscreen(int w, int h) {
    IntPtr f = GetForegroundWindow();
    if (f == IntPtr.Zero || f == GetShellWindow() || f == GetDesktopWindow()) return false;
    var sb = new StringBuilder(256); GetClassName(f, sb, 256); string c = sb.ToString();
    if (c == "WorkerW" || c == "Progman" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return false;
    RECT r; if (!GetWindowRect(f, out r)) return false;
    return (r.R - r.L) >= w && (r.B - r.T) >= h;
  }
}
'@
  $hasWin = $true
} catch { $hasWin = $false; Log ("Vollbild: " + $_) }
function IsFull() {
  if (-not $hasWin) { return $false }
  try { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; return [DashWin]::Fullscreen($b.Width, $b.Height) } catch { return $false }
}

# ---------- Mediensteuerung (WinRT) ----------
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'
})[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
try {
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { Log ("Manager: " + $_) }

# Die Wiedergabe wählen, die gerade wirklich spielt – und dabei bleiben
$script:cur = $null
function PickSession() {
  if (-not $mgr) { return $null }
  $list = @($mgr.GetSessions())
  foreach ($x in $list) {
    try { if ($x.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { $script:cur = $x; return $x } } catch {}
  }
  if ($script:cur) {
    foreach ($x in $list) { if ([object]::ReferenceEquals($x, $script:cur) -or $x.Equals($script:cur)) { return $script:cur } }
    try { $null = $script:cur.GetPlaybackInfo(); return $script:cur } catch { $script:cur = $null }
  }
  $c = $mgr.GetCurrentSession()
  if ($c) { $script:cur = $c }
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

$lastKey = ''
$artTries = 0
$tick = 0
while ($true) {
  $did = $false
  if (Test-Path $cmdFile) {
    $cmd = (Get-Content $cmdFile -Raw).Trim()
    Remove-Item $cmdFile -Force
    $parts = $cmd -split ' '
    try {
      if ($parts[0] -eq 'vol' -and $hasAudio) { [DashAudio]::Set([float]$parts[1]) }
      elseif ($parts[0] -eq 'volstep' -and $hasAudio) { [DashAudio]::Set([DashAudio]::Get() + [float]$parts[1]) }
      else {
        $s = PickSession
        if ($s) {
          switch ($parts[0]) {
            'toggle' { Await ($s.TryTogglePlayPauseAsync()) ([bool]) | Out-Null }
            'next'   { Await ($s.TrySkipNextAsync()) ([bool]) | Out-Null }
            'prev'   { Await ($s.TrySkipPreviousAsync()) ([bool]) | Out-Null }
            'seek'   { Await ($s.TryChangePlaybackPositionAsync([long]([double]$parts[1] * 10000000))) ([bool]) | Out-Null }
          }
          Start-Sleep -Milliseconds 150
        }
      }
    } catch { Log ("Befehl " + $cmd + ": " + $_) }
    $did = $true
  }

  if ($did -or $tick % 5 -eq 0) {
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
        if ($key -ne $lastKey) { $lastKey = $key; $artTries = 0; $art = '' }
        # Cover kommt bei Browsern oft erst kurz nach dem Titel: ein paar Mal nachfragen
        if ($artTries -lt 6 -and $p.Thumbnail) {
          try { $a = ReadArt $p.Thumbnail; if ($a) { $art = $a; $artTries = 99 } else { $artTries++ } }
          catch { $artTries++; Log ("Cover: " + $_) }
        } elseif ($artTries -lt 6) { $artTries++ }
        $pos = $tl.Position.TotalSeconds
        $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
        if ($playing) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
        if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
        $o = [ordered]@{ ready = $true; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; playing = $playing; time = $pos; duration = $dur; app = $s.SourceAppUserModelId; volume = $vol; fs = $fs }
        if ($art -ne $null) { $o.art = $art }
        $o | ConvertTo-Json -Compress
      }
    } catch { Log ("Status: " + $_); (@{ ready = $false; volume = $vol; fs = $fs } | ConvertTo-Json -Compress) }
  }
  $tick++
  Start-Sleep -Milliseconds 200
}
`;

function startMedia(dataDir, onState) {
  if (process.platform !== 'win32') return { send: () => {}, stop: () => {} };

  const scriptPath = path.join(dataDir, 'dashos-media.ps1');
  const cmdPath = path.join(dataDir, 'dashos-media.cmd.txt');
  const logPath = path.join(dataDir, 'dashos-media.log');
  fs.writeFileSync(scriptPath, '\ufeff' + SCRIPT, 'utf8');
  try { fs.writeFileSync(logPath, ''); } catch (e) { /* egal */ }

  let state = { ready: false };
  let art = '';
  let child = null;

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
        if (!line.startsWith('{')) continue;
        try {
          const s = JSON.parse(line);
          if (typeof s.art === 'string' && s.art) art = s.art;
          if (s.art === '') art = '';
          if (!s.ready) art = '';
          state = { ...s, art };
          onState(state);
        } catch (e) { /* ignorieren */ }
      }
    });
    child.stderr.on('data', (d) => { try { fs.appendFileSync(logPath, String(d)); } catch (e) { /* egal */ } });
    child.on('exit', () => setTimeout(run, 2000));
  }
  run();

  return {
    send(cmd, arg) {
      try { fs.writeFileSync(cmdPath, arg != null ? `${cmd} ${arg}` : cmd, 'utf8'); } catch (e) { /* egal */ }
    },
    get state() { return state; },
    stop() { if (child) { child.removeAllListeners('exit'); child.kill(); } }
  };
}

module.exports = { startMedia };
