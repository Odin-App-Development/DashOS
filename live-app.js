// Live-Modus in der installierten App: schaut alle 20 Sekunden auf GitHub nach neuem Code
// und übernimmt ihn sofort, ohne Installation. Gilt nur bis ENDE, danach läuft wieder alles
// ganz normal über die richtigen Updates.
// Ausnahme: die Fassung ohne Installation (ZIP). Sie hat keinen Installer für Updates und holt sich
// deshalb auf demselben Weg dauerhaft jede veröffentlichte Version (v1.2.3), nicht den Zwischenstand.
const { app, net } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ENDE = new Date(2026, 11, 22).getTime(); // beendet: die ständigen Neustarts haben DashOS zugehen lassen
const TAKT = 20000;
const REPO = 'Odin-App-Development/DashOS';
const GIT = `https://github.com/${REPO}.git/info/refs?service=git-upload-pack`;
const TREE = (sha) => `https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`;
const RAW = (sha, f) => `https://raw.githubusercontent.com/${REPO}/${sha}/${f}`;

const BASE = () => path.join(app.getPath('userData'), 'live');
const CODE = () => path.join(BASE(), 'code');
const INFO = () => path.join(BASE(), 'info.json');
const MARK = () => path.join(BASE(), 'startet');
const NEU = () => path.join(BASE(), 'neu');
const zip = () => { try { return app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'ohne-installation.txt')); } catch (e) { return false; } };
const aktiv = () => app.isPackaged && (Date.now() < ENDE || zip());
const PAKET = () => JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
const neuer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
exports.zip = zip;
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
    // Läuft DashOS schon, hier nichts anfassen: main.js beendet diesen zweiten Start gleich
    if (!app.requestSingleInstanceLock()) return false;
    let i = lesen();
    if (i.basis && i.basis !== PAKET().version) { fs.rmSync(BASE(), { recursive: true, force: true }); return false; }
    if (i.neu && fs.existsSync(path.join(NEU(), 'main.js'))) { // fertig geladene Version übernehmen
      fs.rmSync(CODE(), { recursive: true, force: true });
      fs.renameSync(NEU(), CODE());
      try { fs.unlinkSync(MARK()); } catch (e) { /* gab keine */ }
      merken({ sha: i.neu.sha, version: i.neu.version, neu: null });
      i = lesen();
    }
    if (!i.sha || !fs.existsSync(path.join(CODE(), 'main.js'))) return false;
    if (fs.existsSync(MARK())) { // letzter Start mit diesem Code ging schief: weglassen
      fs.rmSync(CODE(), { recursive: true, force: true });
      fs.unlinkSync(MARK());
      merken({ sha: '', version: '', kaputt: i.sha });
      return false;
    }
    fs.writeFileSync(MARK(), i.sha);
    global.__dashosLive = i.sha;
    if (i.version && app.setVersion) app.setVersion(i.version); // sonst zeigt die ZIP-Fassung ihre alte Nummer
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

exports.start = ({ selten, log, neuladen, neustart, bereit, zuAlt }) => {
  if (!aktiv()) return;
  const laeuftGut = () => { try { fs.unlinkSync(MARK()); } catch (e) { /* egal */ } };
  if (global.__dashosLive) { setTimeout(laeuftGut, 6000); app.on('will-quit', laeuftGut); }
  let fertig = global.__dashosLive || '';
  let laeuft = false;
  let zuletzt = 0;
  const pruefen = async (sofort) => {
    if (laeuft) return;
    const fest = Date.now() >= ENDE; // nach dem Live-Tag nur noch veröffentlichte Versionen
    if (fest && !zip()) { clearInterval(uhr); return; }
    if (fest && sofort !== true && Date.now() - zuletzt < 20000) return; // alle 20 Sekunden
    zuletzt = Date.now();
    laeuft = true;
    try {
      const refs = (await hol(GIT)).toString('latin1');
      let sha = '', version = '';
      if (fest) {
        version = lesen().neu ? lesen().neu.version : lesen().version || PAKET().version;
        for (const t of refs.matchAll(/([0-9a-f]{40}) refs\/tags\/v(\d+\.\d+\.\d+)(\^\{\})?(?=\n|$)/g)) if (neuer(t[2], version) || (t[2] === version && sha)) { sha = t[1]; version = t[2]; }
      } else { const m = refs.match(/([0-9a-f]{40}) refs\/heads\/main\b/); sha = m && m[1]; }
      if (!sha || sha === fertig || sha === lesen().kaputt) return;
      const baum = JSON.parse(await hol(TREE(sha))).tree.filter((x) => x.type === 'blob' && laufzeit(x.path));
      if (!baum.some((x) => x.path === 'main.js') || !baum.some((x) => x.path === 'live-app.js')) return;
      if (fest) { // neue Bausteine stecken nur in einer neuen ZIP
        const p = JSON.parse(await hol(RAW(sha, 'package.json'))), alt = PAKET();
        const el = String((p.build || {}).electronVersion || '').split('+')[0];
        if (JSON.stringify(p.dependencies) !== JSON.stringify(alt.dependencies) || (el && el !== process.versions.electron.split('+')[0])) { fertig = sha; log('ZIP zu alt für', version); zuAlt(version); return; }
      }
      const geaendert = [];
      for (const x of baum) {
        let alt = null; try { alt = fs.readFileSync(path.join(__dirname, x.path)); } catch (e) { /* neu */ }
        if (!alt || !gleich(alt, x.sha)) geaendert.push(x);
      }
      if (!geaendert.length && !fest) { fertig = sha; if (global.__dashosLive) merken({ sha }); return; }
      const neu = new Map();
      for (const x of geaendert) {
        const buf = await hol(RAW(sha, x.path));
        if (!gleich(buf, x.sha)) throw new Error('Prüfsumme passt nicht: ' + x.path);
        if (/^[\w-]+\.js$/.test(x.path)) new vm.Script(`(function(){${buf.toString('utf8')}\n})`, { filename: x.path }); // Tippfehler abfangen
        neu.set(x.path, buf);
      }
      const schreib = (dir, f, buf) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buf); };
      if (fest) { // vollständig daneben legen, übernommen wird beim nächsten Start
        fs.rmSync(NEU(), { recursive: true, force: true });
        for (const x of baum) if (x.path !== 'main.js') schreib(NEU(), x.path, neu.get(x.path) || fs.readFileSync(path.join(__dirname, x.path)));
        schreib(NEU(), 'main.js', neu.get('main.js') || fs.readFileSync(path.join(__dirname, 'main.js')));
        merken({ neu: { sha, version }, basis: PAKET().version });
        fertig = sha;
        log('Neue Version geladen:', version);
        bereit(version);
        return;
      }
      const nurOberflaeche = geaendert.every((x) => x.path.startsWith('src/'));
      if (!global.__dashosLive) {
        // erster Live-Stand: alles einmal vollständig neben die App legen
        fs.rmSync(CODE(), { recursive: true, force: true });
        for (const x of baum) schreib(CODE(), x.path, neu.get(x.path) || fs.readFileSync(path.join(__dirname, x.path)));
      } else for (const [f, buf] of neu) schreib(CODE(), f, buf);
      merken({ sha, basis: PAKET().version });
      fertig = sha;
      log('Live: neu', sha.slice(0, 7), geaendert.map((x) => x.path).join(', '));
      if (global.__dashosLive && nurOberflaeche) neuladen(); else neustart();
    } catch (e) { log('Live:', e && e.message); } finally { laeuft = false; }
  };
  let geschaut = 0; // ist der Browser zu, reicht alle fünf Minuten
  const uhr = setInterval(() => { if (selten && selten() && Date.now() - geschaut < 300000) return; geschaut = Date.now(); pruefen(); }, TAKT);
  setTimeout(pruefen, 5000);
  exports.jetzt = () => pruefen(true);
};
