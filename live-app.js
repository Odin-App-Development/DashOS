// Live-Modus in der installierten App: schaut alle 20 Sekunden auf GitHub nach neuem Code
// und übernimmt ihn sofort, ohne Installation. Gilt nur bis ENDE, danach läuft wieder alles
// ganz normal über die richtigen Updates.
const { app, net } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ENDE = new Date(2026, 11, 23).getTime(); // nur am 22.12.2026
const TAKT = 20000;
const REPO = 'Odin-App-Development/DashOS';
const GIT = `https://github.com/${REPO}.git/info/refs?service=git-upload-pack`;
const TREE = (sha) => `https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`;
const RAW = (sha, f) => `https://raw.githubusercontent.com/${REPO}/${sha}/${f}`;

const BASE = () => path.join(app.getPath('userData'), 'live');
const CODE = () => path.join(BASE(), 'code');
const INFO = () => path.join(BASE(), 'info.json');
const MARK = () => path.join(BASE(), 'startet');
const aktiv = () => app.isPackaged && Date.now() < ENDE;
const lesen = () => { try { return JSON.parse(fs.readFileSync(INFO(), 'utf8')); } catch (e) { return {}; } };
const merken = (x) => { fs.mkdirSync(BASE(), { recursive: true }); fs.writeFileSync(INFO(), JSON.stringify({ ...lesen(), ...x })); };
const laufzeit = (f) => (/^[\w-]+\.js$/.test(f) && f !== 'live.js') || (/^src\/[\w./-]+$/.test(f) && !f.includes('..')) || f === 'build/icon.png';
// Prüfsumme wie bei Git; Windows-Zeilenenden zählen nicht als Unterschied
const gitHash = (buf) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
const gleich = (buf, sha) => gitHash(buf) === sha || gitHash(Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1')) === sha;

// Ganz am Anfang von main.js: gibt es neueren Live-Code, wird der gestartet
exports.boot = () => {
  if (global.__dashosLive) return false;
  try {
    if (!aktiv()) { fs.rmSync(BASE(), { recursive: true, force: true }); return false; }
    const i = lesen();
    if (!i.sha || i.basis !== app.getVersion() || !fs.existsSync(path.join(CODE(), 'main.js'))) return false;
    if (fs.existsSync(MARK())) { // letzter Start mit diesem Code ging schief: weglassen
      fs.rmSync(CODE(), { recursive: true, force: true });
      fs.unlinkSync(MARK());
      merken({ sha: '', kaputt: i.sha });
      return false;
    }
    fs.writeFileSync(MARK(), i.sha);
    global.__dashosLive = i.sha;
    process.env.NODE_PATH = path.join(app.getAppPath(), 'node_modules');
    require('module').Module._initPaths();
    require(path.join(CODE(), 'main.js'));
    return true;
  } catch (e) {
    try { fs.appendFileSync(path.join(app.getPath('userData'), 'dashos.log'), `Live-Start fehlgeschlagen: ${e && e.stack}\n`); } catch (x) { /* egal */ }
    if (global.__dashosLive) { app.relaunch(); app.exit(0); return true; } // beim nächsten Start ohne Live-Code
    return false;
  }
};

const hol = async (url) => {
  const r = await net.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
};

exports.start = ({ log, neuladen, neustart }) => {
  if (!aktiv()) return;
  if (global.__dashosLive) setTimeout(() => { try { fs.unlinkSync(MARK()); } catch (e) { /* egal */ } }, 6000);
  let fertig = global.__dashosLive || '';
  let laeuft = false;
  const pruefen = async () => {
    if (laeuft) return;
    if (Date.now() >= ENDE) { clearInterval(uhr); return; }
    laeuft = true;
    try {
      const m = (await hol(GIT)).toString('latin1').match(/([0-9a-f]{40}) refs\/heads\/main\b/);
      const sha = m && m[1];
      if (!sha || sha === fertig || sha === lesen().kaputt) return;
      const baum = JSON.parse(await hol(TREE(sha))).tree.filter((x) => x.type === 'blob' && laufzeit(x.path));
      if (!baum.some((x) => x.path === 'main.js') || !baum.some((x) => x.path === 'live-app.js')) return;
      const geaendert = [];
      for (const x of baum) {
        let alt = null; try { alt = fs.readFileSync(path.join(__dirname, x.path)); } catch (e) { /* neu */ }
        if (!alt || !gleich(alt, x.sha)) geaendert.push(x);
      }
      if (!geaendert.length) { fertig = sha; if (global.__dashosLive) merken({ sha }); return; }
      const neu = new Map();
      for (const x of geaendert) {
        const buf = await hol(RAW(sha, x.path));
        if (!gleich(buf, x.sha)) throw new Error('Prüfsumme passt nicht: ' + x.path);
        if (/^[\w-]+\.js$/.test(x.path)) new vm.Script(`(function(){${buf.toString('utf8')}\n})`, { filename: x.path }); // Tippfehler abfangen
        neu.set(x.path, buf);
      }
      const schreib = (dir, f, buf) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buf); };
      const nurOberflaeche = geaendert.every((x) => x.path.startsWith('src/'));
      if (!global.__dashosLive) {
        // erster Live-Stand: alles einmal vollständig neben die App legen
        fs.rmSync(CODE(), { recursive: true, force: true });
        for (const x of baum) schreib(CODE(), x.path, neu.get(x.path) || fs.readFileSync(path.join(__dirname, x.path)));
      } else for (const [f, buf] of neu) schreib(CODE(), f, buf);
      merken({ sha, basis: app.getVersion() });
      fertig = sha;
      log('Live: neu', sha.slice(0, 7), geaendert.map((x) => x.path).join(', '));
      if (global.__dashosLive && nurOberflaeche) neuladen(); else neustart();
    } catch (e) { log('Live:', e && e.message); } finally { laeuft = false; }
  };
  const uhr = setInterval(pruefen, TAKT);
  setTimeout(pruefen, 5000);
};
