// DashOS live: startet DashOS direkt aus dem Code und holt neue Änderungen von GitHub.
// Nur zum gemeinsamen Bauen. Die installierte Version und andere Nutzer betrifft das nicht.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ENDE = new Date(2026, 11, 23).getTime(); // Live-Modus gilt nur am 22.12.2026
const TAKT = 20000;
const SIGNAL = path.join(os.tmpdir(), `dashos-live-${process.pid}.txt`);

const sag = (t) => console.log(`[${new Date().toLocaleTimeString('de-DE')}] ${t}`);
const git = (...a) => spawnSync('git', a, { cwd: __dirname, encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const wert = (...a) => (git(...a).stdout || '').trim();
const npmInstall = () => spawnSync('npm install --no-audit --no-fund', { cwd: __dirname, stdio: 'inherit', shell: true });

if (Date.now() >= ENDE) { sag('Der Live-Modus war nur für den 22.12. gedacht und ist vorbei. Nimm wieder das normale DashOS.'); process.exit(0); }
if (wert('rev-parse', '--abbrev-ref', 'HEAD') !== 'main' || wert('status', '--porcelain', '--untracked-files=no')) {
  sag('In diesem Ordner liegt eigene Arbeit. Starte DashOS-Live.cmd, das nimmt einen eigenen Ordner.');
  process.exit(1);
}

let kind = null;
let startZeit = 0;
let neustart = false;
let nr = 0;
const signal = (was) => fs.writeFileSync(SIGNAL, `${was} ${++nr}`);

function start() {
  neustart = false;
  startZeit = Date.now();
  signal('start');
  const p = kind = spawn(require('electron'), ['.'], { cwd: __dirname, stdio: 'ignore', env: { ...process.env, DASHOS_LIVE: SIGNAL } });
  p.on('error', (e) => sag('Start klappt nicht: ' + e.message));
  p.on('exit', (code) => {
    if (kind === p) kind = null;
    if (neustart) return start();
    if (Date.now() - startZeit < 6000) {
      sag(code ? 'DashOS ist abgestürzt. Ich warte auf die nächste Änderung.' : 'Es läuft schon ein DashOS. Bitte unten rechts am Symbol beenden, ich versuche es gleich nochmal.');
      if (!code) setTimeout(() => { if (!kind) start(); }, 6000);
      return;
    }
    if (code) return sag('DashOS ist abgestürzt. Ich warte auf die nächste Änderung.');
    sag('DashOS wurde beendet.');
    process.exit(0);
  });
}

function pruefen() {
  if (Date.now() >= ENDE) { sag('Der Live-Modus ist für heute vorbei. DashOS läuft weiter, holt aber nichts Neues mehr.'); clearInterval(uhr); return; }
  if (git('fetch', '-q', 'origin', 'main').status !== 0) return; // kein Internet: nächstes Mal
  const alt = wert('rev-parse', 'HEAD');
  const neu = wert('rev-parse', 'origin/main');
  if (!neu || alt === neu) return;
  const dateien = wert('diff', '--name-only', alt, neu).split('\n').filter(Boolean);
  if (git('merge', '--ff-only', '-q', 'origin/main').status !== 0) return sag('Die Änderung lässt sich nicht einfach übernehmen. Schließ das Fenster und starte DashOS-Live.cmd neu.');
  sag('Neu: ' + wert('log', '-1', '--format=%s'));
  const kaputt = dateien.filter((f) => f.endsWith('.js') && fs.existsSync(path.join(__dirname, f)) && spawnSync(process.execPath, ['--check', f], { cwd: __dirname }).status !== 0);
  if (kaputt.length) return sag('Da ist ein Tippfehler im Code (' + kaputt.join(', ') + '). DashOS bleibt, wie es ist, bis er behoben ist.');
  if (dateien.includes('package.json') || dateien.includes('package-lock.json')) npmInstall();
  if (!kind) return start();
  // Nur Oberfläche geändert: kurz neu laden. Sonst: kurz neu starten, die Tabs kommen wieder.
  if (dateien.every((f) => f.startsWith('src/') || f.endsWith('.md'))) { if (dateien.some((f) => f.startsWith('src/'))) signal('neuladen'); return; }
  if (dateien.every((f) => ['live.js', 'DashOS-Live.cmd', '.gitignore'].includes(f) || f.startsWith('.github/') || f.endsWith('.md'))) return;
  neustart = true;
  signal('beenden');
}

process.on('exit', () => { try { fs.unlinkSync(SIGNAL); } catch (e) { /* egal */ } });
sag('DashOS live läuft. Neue Änderungen kommen alle 20 Sekunden von selbst. Dieses Fenster offen lassen.');
start();
const uhr = setInterval(pruefen, TAKT);
