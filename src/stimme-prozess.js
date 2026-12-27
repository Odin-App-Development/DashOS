// DashOS – KI-Stimme: läuft als eigener Prozess, damit der Browser dabei nie hakt
const fs = require('fs'), path = require('path');
const port = process.parentPort;
let tts = null;
console.log = () => {}; // die Bibliothek schreibt sonst ihre ganze Einstellung ins Protokoll
const raus = (m) => port.postMessage(m);
// Archiv (tar.bz2) selbst entpacken, damit es auf jedem Windows klappt
function packAus(datei, ziel) {
  const t = Buffer.from(require('./vendor/seek-bzip/index.js').decode(fs.readFileSync(datei)));
  for (let p = 0; p + 512 <= t.length;) {
    const k = t.subarray(p, p + 512); if (!k[0]) break;
    const s = (a, n) => k.subarray(a, a + n).toString('utf8').replace(/\0[\s\S]*$/, '').trim();
    const vor = s(345, 155), name = (vor ? vor + '/' : '') + s(0, 100), gr = parseInt(s(124, 12), 8) || 0, art = String.fromCharCode(k[156] || 48);
    const teile = name.split('/').slice(1).filter(Boolean); p += 512;
    if (teile.length && !teile.includes('..')) { const f = path.join(ziel, ...teile); if (art === '5') fs.mkdirSync(f, { recursive: true }); else if (art === '0') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t.subarray(p, p + gr)); } }
    p += Math.ceil(gr / 512) * 512;
  }
}
async function laden(dir) {
  process.chdir(dir); // mit kurzen Pfaden klappt es auch bei Umlauten und Laufwerksbuchstaben
  const M = await require('./vendor/sherpa/sherpa-onnx-wasm-nodejs.js')(), f = (n) => './' + n;
  tts = require('./vendor/sherpa/sherpa-onnx-tts.js').createOfflineTts(M, { offlineTtsModelConfig: { offlineTtsVitsModelConfig: { model: f('de_DE-thorsten-medium.onnx'), tokens: f('tokens.txt'), dataDir: f('espeak-ng-data'), noiseScale: 0.5, noiseScaleW: 0.4, lengthScale: 1 }, numThreads: 1, debug: 0, provider: 'cpu' }, maxNumSentences: 1 });
}
port.on('message', async ({ data: m }) => {
  try {
    if (m.was === 'auspacken') { packAus(m.datei, m.ziel); raus({ was: 'ausgepackt' }); }
    else if (m.was === 'laden') { await laden(m.dir); raus({ was: 'bereit' }); }
    else if (m.was === 'sprich') { const a = tts.generate({ text: m.text, sid: 0, speed: 1.02 }); raus({ was: 'ton', id: m.id, rate: a.sampleRate, ton: Float32Array.from(a.samples) }); }
  } catch (e) { raus({ was: 'fehler', id: m.id, text: String((e && e.message) || e) }); }
});
