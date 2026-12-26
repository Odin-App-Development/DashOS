// DashOS – KI-Stimme „Thorsten“ für Nachrichten und Wetterbericht.
// Wird einmal geladen (67 MB), geprüft und läuft danach ohne Internet. Nach drei Minuten Pause gibt sie den Speicher wieder frei.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const URL_ = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium.tar.bz2';
const SHA = '50487d9c95fdf2191f31d2588569381063ba1591dcd4c7d4bdd30f12b2191714';

function createStimme({ dir, fetch, fork, log, melde }) {
  const ziel = path.join(dir, 'stimme-thorsten'), fertig = path.join(ziel, 'fertig');
  let stand = fs.existsSync(fertig) ? 'da' : 'fehlt', prozent = 0, proz = null, bereit = null, laeuft = null, ruhe = null, nr = 0;
  let schlange = []; const offen = new Map();
  const setz = (s, p = 0) => { stand = s; prozent = p; melde({ stand, prozent }); };
  function aus() { clearTimeout(ruhe); if (proz) { const p = proz; proz = null; bereit = null; try { p.kill(); } catch (e) { /* schon weg */ } } laeuft = null; schlange = []; for (const o of offen.values()) o(null); offen.clear(); }
  function an() {
    if (proz) return;
    const p = proz = fork(path.join(__dirname, 'stimme-prozess.js'));
    p.on('message', (m) => { if (p.auf) p.auf(m); if (m.was === 'ton' || (m.was === 'fehler' && m.id)) { const o = offen.get(m.id); offen.delete(m.id); laeuft = null; if (m.was === 'fehler') log('Stimme:', m.text); if (o) o(m.was === 'ton' ? { rate: m.rate, ton: m.ton } : null); weiter(); } });
    p.on('exit', () => { if (proz === p) { log('Stimme: Prozess beendet'); aus(); } });
  }
  const frag = (m, will) => new Promise((ok, no) => { an(); const p = proz; p.auf = (a) => { if (a.was === will) ok(); else if (a.was === 'fehler' && !a.id) no(new Error(a.text)); }; p.once('exit', () => no(new Error('Prozess beendet'))); p.postMessage(m); });
  const start = () => { if (!bereit) { bereit = frag({ was: 'laden', dir: ziel }, 'bereit'); bereit.catch((e) => { log('Stimme laden:', e.message); aus(); }); } return bereit; };
  function weiter() { clearTimeout(ruhe); if (laeuft || !proz) return; const j = schlange.shift(); if (!j) { ruhe = setTimeout(aus, 180000); return; } laeuft = j; proz.postMessage({ was: 'sprich', id: j.id, text: j.text }); }
  return {
    stand: () => ({ stand, prozent }),
    async hol() {
      if (stand !== 'fehlt') return; setz('laedt'); const datei = path.join(dir, 'stimme.tar.bz2');
      try {
        const r = await fetch(URL_); if (!r.ok) throw new Error('HTTP ' + r.status); const ges = +r.headers.get('content-length') || 67214254, h = crypto.createHash('sha256'), f = await fs.promises.open(datei, 'w'); let da = 0, alt = 0;
        try { for (const l = r.body.getReader(); ;) { const { done, value } = await l.read(); if (done) break; h.update(value); await f.write(value); da += value.length; const p = Math.floor(da / ges * 100); if (p > alt) { alt = p; setz('laedt', Math.min(99, p)); } } } finally { await f.close(); }
        if (h.digest('hex') !== SHA) throw new Error('Datei stimmt nicht');
        fs.rmSync(ziel, { recursive: true, force: true }); fs.mkdirSync(ziel, { recursive: true }); await frag({ was: 'auspacken', datei, ziel }, 'ausgepackt'); aus(); fs.writeFileSync(fertig, '1'); setz('da', 100);
      } catch (e) { log('Stimme holen:', e.message); aus(); setz('fehlt'); } finally { fs.rm(datei, { force: true }, () => {}); }
    },
    // eilig: kommt vor allem dran, was nur vorbereitet wird
    async sprich(text, eilig) { if (stand !== 'da') return null; try { await start(); } catch (e) { return null; } clearTimeout(ruhe); return new Promise((ok) => { const j = { id: ++nr, text: String(text).slice(0, 600) }; offen.set(j.id, ok); eilig ? schlange.unshift(j) : schlange.push(j); weiter(); }); },
    leer() { for (const j of schlange) { const o = offen.get(j.id); offen.delete(j.id); if (o) o(null); } schlange = []; }, aus
  };
}
module.exports = { createStimme };
