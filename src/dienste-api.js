// DashOS-Konto: Anmeldung und Verschlüsselung. Das Passwort bleibt immer auf dem Gerät.
(() => {
'use strict';
const test = (() => { try { const t = localStorage.getItem('dienste-test') || ''; return /^http:\/\/localhost:\d+$/.test(t) ? t : ''; } catch (e) { return ''; } })();
const BASIS = test || 'https://dashos-dienste.pages.dev', SEITEN = 'https://dashos-seiten.pages.dev/', WEB = 'https://odin-app-development.github.io/DashOS/';
const te = new TextEncoder(), td = new TextDecoder(), hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(''), un = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, unb = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let k = null; try { k = JSON.parse(localStorage.getItem('dashos-konto')); } catch (e) { /* noch keins */ }
const merk = (n) => { k = n; if (n) localStorage.setItem('dashos-konto', JSON.stringify(n)); else localStorage.removeItem('dashos-konto'); dispatchEvent(new Event('konto')); };
addEventListener('storage', (e) => { if (e.key !== 'dashos-konto') return; try { k = JSON.parse(e.newValue); } catch (x) { k = null; } dispatchEvent(new Event('konto')); });
async function ruf(m, p, b) {
  const zu = 'Die DashOS-Dienste sind gerade nicht erreichbar. Versuch es später nochmal.'; let r, j;
  try { r = await fetch(BASIS + '/api/' + p, { method: m, headers: { ...(k ? { authorization: 'Bearer ' + k.schl } : {}), ...(b ? { 'content-type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(30000) }); } catch (e) { throw new Error(navigator.onLine ? zu : 'Du bist gerade offline.'); }
  try { j = await r.json(); } catch (e) { throw new Error(zu); }
  if (!r.ok) { if (r.status === 401 && k && !/^(rein|ersatz)/.test(p)) merk(null); throw Object.assign(new Error(j.fehler || 'Das hat nicht geklappt.'), { status: r.status }); } return j;
}
async function ausPass(name, pass) { const s = await crypto.subtle.importKey('raw', te.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: te.encode('dashos:' + name), iterations: 400000 }, s, 512)); return { probe: hex(b.slice(0, 32)), s: b.slice(32) }; }
async function ausErsatz(name, code) { const b = new Uint8Array(await crypto.subtle.digest('SHA-512', te.encode('dashos-ersatz:' + name + ':' + code.toUpperCase().replace(/[^A-Z2-9]/g, '')))); return { probe: hex(b.slice(0, 32)), s: b.slice(32) }; }
const aes = (s) => crypto.subtle.importKey('raw', s, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function zu(s, b) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(s), b)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return b64(o); }
async function auf(s, t) { const b = unb(t); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(s), b.slice(12))); }
const codeNeu = () => { const Z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(24))].map((x, i) => (i && i % 4 === 0 ? '-' : '') + Z[x & 31]).join(''); };
const nam = (n) => String(n || '').trim().toLowerCase();
window.DK = {
  SEITEN: test ? test + '/seiten/' : SEITEN, WEB, test, ruf, wer: () => (k ? k.name : null),
  async neu(name, pass) { name = nam(name); const a = await ausPass(name, pass), code = codeNeu(), e = await ausErsatz(name, code), mk = crypto.getRandomValues(new Uint8Array(32)), r = await ruf('POST', 'neu', { name, probe: a.probe, ersatz: e.probe, fach1: await zu(a.s, mk), fach2: await zu(e.s, mk) }); merk({ name: r.name, schl: r.schl, mk: hex(mk) }); return code; },
  async rein(name, pass) { name = nam(name); const a = await ausPass(name, pass), r = await ruf('POST', 'rein', { name, probe: a.probe }); merk({ name: r.name, schl: r.schl, mk: hex(await auf(a.s, r.fach1)) }); },
  async ersatz(name, code, pass) { name = nam(name); const e = await ausErsatz(name, code), f = await ruf('POST', 'ersatz', { name, ersatz: e.probe }), mk = await auf(e.s, f.fach2), a = await ausPass(name, pass), r = await ruf('POST', 'ersatz', { name, ersatz: e.probe, probe: a.probe, fach1: await zu(a.s, mk) }); merk({ name: r.name, schl: r.schl, mk: hex(mk) }); },
  async raus() { try { await ruf('POST', 'raus', {}); } catch (e) { /* dann eben nur hier */ } merk(null); },
  async loeschen() { await ruf('DELETE', 'konto'); merk(null); },
  async tresor() { const r = await ruf('GET', 'tresor'); return { stand: r.stand, inhalt: r.tresor ? JSON.parse(td.decode(await auf(un(k.mk), r.tresor))) : {} }; },
  async tresorSetz(inhalt, stand) { return ruf('PUT', 'tresor', { tresor: await zu(un(k.mk), te.encode(JSON.stringify(inhalt))), stand }); }
};
})();
