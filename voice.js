// DashOS – Sprachbefehle („Hey Dock, öffne Discord“) über die Windows-Spracherkennung (offline)
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$logFile = $args[0]
function Log($m) { try { Add-Content -Path $logFile -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) } catch {} }
function Out($o) { ($o | ConvertTo-Json -Compress); [Console]::Out.Flush() }

try { Add-Type -AssemblyName System.Speech } catch { Out @{ error = 'no-speech' }; exit }

$recs = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
$rec = $recs | Where-Object { $_.Culture.Name -like 'de*' } | Select-Object -First 1
if (-not $rec) { $rec = $recs | Select-Object -First 1 }
if (-not $rec) { Out @{ error = 'no-recognizer' }; exit }
$culture = $rec.Culture

# ---------- Programme aus dem Startmenü + Desktop ----------
$dirs = @(
  "$env:ProgramData\Microsoft\Windows\Start Menu\Programs",
  "$env:APPDATA\Microsoft\Windows\Start Menu\Programs",
  [Environment]::GetFolderPath('Desktop'),
  "$env:PUBLIC\Desktop"
)
$apps = @{}
foreach ($d in $dirs) {
  if (-not (Test-Path $d)) { continue }
  Get-ChildItem -Path $d -Recurse -Include *.lnk, *.url -ErrorAction SilentlyContinue | ForEach-Object {
    $n = $_.BaseName.ToLower() -replace '[^\p{L}\p{N} ]', ' ' -replace '\s+', ' '
    $n = $n.Trim()
    if ($n -and $n.Length -lt 32 -and $n -notmatch 'uninstall|deinstall|readme|hilfe|help|update|setup|website') {
      if (-not $apps.ContainsKey($n)) { $apps[$n] = @{ path = $_.FullName; name = $_.BaseName } }
    }
  }
}

function Choices($list) { $c = New-Object System.Speech.Recognition.Choices; foreach ($x in $list) { $c.Add([string]$x) }; return $c }
function Builder() { $g = New-Object System.Speech.Recognition.GrammarBuilder; $g.Culture = $culture; return $g }

$wake = Choices @('hey dock', 'hallo dock', 'hey dash')
$verbs = Choices @('öffne', 'starte', 'öffne mal', 'mach auf')
$targets = @($apps.Keys) + @('explorer', 'den explorer', 'dashboard', 'das dashboard')
$gOpen = Builder; $gOpen.Append($wake); $gOpen.Append($verbs); $gOpen.Append((Choices $targets))

$simple = @{
  'nächstes lied' = 'next'; 'nächster song' = 'next'; 'skip' = 'next';
  'vorheriges lied' = 'prev'; 'letztes lied' = 'prev';
  'pause' = 'toggle'; 'stopp' = 'toggle'; 'play' = 'toggle'; 'abspielen' = 'toggle'; 'weiter spielen' = 'toggle';
  'lauter' = 'volup'; 'leiser' = 'voldown'
}
$gCmd = Builder; $gCmd.Append($wake); $gCmd.Append((Choices @($simple.Keys)))

$eng = New-Object System.Speech.Recognition.SpeechRecognitionEngine($rec)
$eng.LoadGrammar((New-Object System.Speech.Recognition.Grammar($gOpen)))
$eng.LoadGrammar((New-Object System.Speech.Recognition.Grammar($gCmd)))
try { $eng.SetInputToDefaultAudioDevice() } catch { Out @{ error = 'no-mic' }; Log ("Mikrofon: " + $_); exit }

Out @{ ready = $true; apps = $apps.Count; culture = $culture.Name }

while ($true) {
  try {
    $r = $eng.Recognize([TimeSpan]::FromSeconds(10))
    if (-not $r -or $r.Confidence -lt 0.55) { continue }
    $t = $r.Text.ToLower()
    Log ("Gehört: " + $t + " (" + [math]::Round($r.Confidence, 2) + ")")
    $hit = $null
    foreach ($k in $simple.Keys) { if ($t.EndsWith($k)) { $hit = @{ cmd = $simple[$k] } } }
    if (-not $hit) {
      if ($t -match 'explorer$') { $hit = @{ cmd = 'open'; target = 'explorer' } }
      elseif ($t -match 'dashboard$') { $hit = @{ cmd = 'open'; target = 'dashboard' } }
      else {
        $best = ''
        foreach ($k in $apps.Keys) { if ($t.EndsWith($k) -and $k.Length -gt $best.Length) { $best = $k } }
        if ($best) { $hit = @{ cmd = 'open'; path = $apps[$best].path; name = $apps[$best].name } }
      }
    }
    if ($hit) { $hit.heard = $t; Out $hit }
  } catch { Log ("Fehler: " + $_); Start-Sleep -Seconds 1 }
}
`;

function startVoice(dataDir, onEvent) {
  if (process.platform !== 'win32') return { stop: () => {} };
  const scriptPath = path.join(dataDir, 'dashos-voice.ps1');
  const logPath = path.join(dataDir, 'dashos-voice.log');
  fs.writeFileSync(scriptPath, '\ufeff' + SCRIPT, 'utf8');
  try { fs.writeFileSync(logPath, ''); } catch (e) { /* egal */ }

  let child = null;
  let stopped = false;
  let fatal = false;

  function run() {
    child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, logPath], { windowsHide: true });
    child.on('error', (e) => { fatal = true; onEvent({ error: 'no-speech' }); try { fs.appendFileSync(logPath, 'Start-Fehler: ' + e.message + '\n'); } catch (x) { /* egal */ } });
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
          const ev = JSON.parse(line);
          if (ev.error) fatal = true;
          onEvent(ev);
        } catch (e) { /* ignorieren */ }
      }
    });
    child.stderr.on('data', (d) => { try { fs.appendFileSync(logPath, String(d)); } catch (e) { /* egal */ } });
    child.on('exit', () => { if (!stopped && !fatal) setTimeout(run, 3000); });
  }
  run();

  return { stop() { stopped = true; if (child) child.kill(); } };
}

module.exports = { startVoice };
