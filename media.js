// DashOS – liest aus, was gerade auf dem PC läuft (Windows-Mediensteuerung)
// Funktioniert mit allem, was Windows kennt: Browser (YouTube Music, YouTube), Spotify, usw.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'
})[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$cmdFile = $args[0]
$lastKey = ''
$tick = 0
while ($true) {
  $did = $false
  if (Test-Path $cmdFile) {
    $cmd = (Get-Content $cmdFile -Raw).Trim()
    Remove-Item $cmdFile -Force
    $s = $mgr.GetCurrentSession()
    if ($s) {
      $parts = $cmd -split ' '
      switch ($parts[0]) {
        'toggle' { Await ($s.TryTogglePlayPauseAsync()) ([bool]) | Out-Null }
        'next'   { Await ($s.TrySkipNextAsync()) ([bool]) | Out-Null }
        'prev'   { Await ($s.TrySkipPreviousAsync()) ([bool]) | Out-Null }
        'seek'   { Await ($s.TryChangePlaybackPositionAsync([long]([double]$parts[1] * 10000000))) ([bool]) | Out-Null }
      }
      Start-Sleep -Milliseconds 150
    }
    $did = $true
  }

  if ($did -or $tick % 5 -eq 0) {
    try {
      $s = $mgr.GetCurrentSession()
      if (-not $s) { '{"ready":false}' }
      else {
        $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $info = $s.GetPlaybackInfo()
        $tl = $s.GetTimelineProperties()
        $playing = ($info.PlaybackStatus -eq 'Playing')
        $key = "$($p.Title)|$($p.Artist)"
        $art = $null
        if ($key -ne $lastKey) {
          $lastKey = $key
          $art = ''
          if ($p.Thumbnail) {
            try {
              $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
              $ns = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st)
              $ms = New-Object System.IO.MemoryStream
              $ns.CopyTo($ms)
              $type = if ($st.ContentType) { $st.ContentType } else { 'image/png' }
              $art = "data:$type;base64," + [Convert]::ToBase64String($ms.ToArray())
            } catch { $art = '' }
          }
        }
        $pos = $tl.Position.TotalSeconds
        $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
        if ($playing) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
        if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
        $o = [ordered]@{ ready = $true; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; playing = $playing; time = $pos; duration = $dur; app = $s.SourceAppUserModelId }
        if ($art -ne $null) { $o.art = $art }
        $o | ConvertTo-Json -Compress
      }
    } catch { '{"ready":false}' }
  }
  $tick++
  Start-Sleep -Milliseconds 200
}
`;

function startMedia(dataDir, onState) {
  if (process.platform !== 'win32') return { send: () => {} };

  const scriptPath = path.join(dataDir, 'dashos-media.ps1');
  const cmdPath = path.join(dataDir, 'dashos-media.cmd.txt');
  fs.writeFileSync(scriptPath, '\ufeff' + SCRIPT, 'utf8');

  let state = { ready: false };
  let art = '';
  let child = null;

  function run() {
    child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, cmdPath], { windowsHide: true });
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
          if (typeof s.art === 'string') art = s.art;
          if (!s.ready) art = '';
          state = { ...s, art };
          onState(state);
        } catch (e) { /* ignorieren */ }
      }
    });
    child.on('exit', () => setTimeout(run, 2000)); // falls es abstürzt: neu starten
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
