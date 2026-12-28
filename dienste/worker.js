// DashOS-Dienste: Konto, Forms, Pages und Meet. Läuft als Cloudflare-Pages-Projekt, einmal für die Dienste und einmal (…seiten) für die Webseiten der Nutzer.
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE', 'access-control-max-age': '86400', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...H, 'content-type': 'application/json' } });
class Nein extends Error { constructor(t, s = 400) { super(t); this.s = s; } }
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hash = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const rnd = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
const T = (v, n) => String(v == null ? '' : v).slice(0, n), HX = (v, n) => { if (typeof v !== 'string' || !new RegExp(`^[a-f0-9]{${n}}$`).test(v)) throw new Nein('Ungültige Daten'); return v; };
const B64 = (v, n) => { if (typeof v !== 'string' || v.length > n || !/^[A-Za-z0-9+/=]*$/.test(v)) throw new Nein('Ungültige Daten'); return v; };
const NAME = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/, TAG = 864e5;
const WEG = new Set(['api', 'admin', 'dashos', 'www', 'mail', 'login', 'konto', 'hilfe', 'support', 'studio', 'google', 'paypal', 'sparkasse', 'amazon', 'microsoft', 'apple', 'anthropic', 'claude']);

export default { async fetch(req, env, ctx) {
  const u = new URL(req.url), db = env.DB;
  if (req.method === 'OPTIONS') return new Response(null, { headers: H });
  if (u.hostname.includes('seiten')) return seite(u, env);
  try {
    const p = u.pathname.split('/').filter(Boolean); if (p.shift() !== 'api') return Response.redirect('https://odin-app-development.github.io/DashOS/', 302);
    const m = req.method, w = p[0] || '', q = (s, ...a) => db.prepare(s).bind(...a), jetzt = Date.now();
    let len = +req.headers.get('content-length') || 0; if (len > 9e6) throw new Nein('Zu groß (höchstens 8 MB)', 413);
    const roh = m === 'GET' || m === 'DELETE' ? '' : await req.text(); let b = {}; if (roh) try { b = JSON.parse(roh); } catch (e) { throw new Nein('Ungültige Daten'); } if (!b || typeof b !== 'object') b = {};
    // Bremse gegen Ausprobieren und Spam; die Adresse wird nur als täglich wechselnde Prüfsumme gemerkt
    const ip = await hash((req.headers.get('cf-connecting-ip') || '') + Math.floor(jetzt / TAG) + 'dashos');
    const bremse = async (k, n, min) => { const r = await q('INSERT INTO bremse(k,n,bis) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN bis<?3 THEN 1 ELSE n+1 END,bis=CASE WHEN bis<?3 THEN ?2 ELSE bis END RETURNING n', k, jetzt + min * 6e4, jetzt).first(); if (r.n > n) throw new Nein('Zu viele Versuche. Warte ein paar Minuten.', 429); };
    const ich = async () => { const t = (req.headers.get('authorization') || '').replace(/^Bearer /, ''); if (!/^[a-f0-9]{64}$/.test(t)) throw new Nein('Bitte melde dich an', 401); const k = await q('SELECT k.* FROM sitz s JOIN konten k ON k.id=s.konto WHERE s.schl=? AND s.bis>?', await hash(t), jetzt).first(); if (!k) throw new Nein('Bitte melde dich neu an', 401); return k; };
    const sitz = async (id) => { const t = rnd(32); await q('INSERT INTO sitz VALUES(?,?,?)', await hash(t), id, jetzt + 90 * TAG).run(); return t; };
    if (Math.random() < .01) ctx.waitUntil(db.batch([q('DELETE FROM meet WHERE seit<?', jetzt - TAG), q('DELETE FROM bremse WHERE bis<?', jetzt), q('DELETE FROM sitz WHERE bis<?', jetzt)]));

    /* Konto: Das Passwort verlässt nie das Gerät, hier kommt nur ein daraus berechneter Schlüssel an. */
    if (w === 'neu' && m === 'POST') {
      await bremse('neu' + ip, 6, 60); const name = T(b.name, 30).toLowerCase(); if (!NAME.test(name) || WEG.has(name)) throw new Nein('Dieser Name geht nicht. Nimm 3 bis 30 Zeichen: a bis z, Zahlen und Bindestrich.');
      const id = rnd(8), salz = rnd(16);
      try { await q('INSERT INTO konten(id,name,salz,probe,ersatz,fach1,fach2,seit) VALUES(?,?,?,?,?,?,?,?)', id, name, salz, await hash(salz + HX(b.probe, 64)), await hash(HX(b.ersatz, 64)), B64(b.fach1, 400), B64(b.fach2, 400), jetzt).run(); } catch (e) { if (/UNIQUE/i.test(e.message)) throw new Nein('Diesen Namen gibt es schon'); throw e; }
      return j({ name, schl: await sitz(id), fach1: b.fach1 });
    }
    if (w === 'rein' && m === 'POST') {
      const name = T(b.name, 30).toLowerCase(); await bremse('r' + ip, 20, 10); await bremse('n' + name, 12, 10);
      const k = await q('SELECT * FROM konten WHERE name=?', name).first(); if ((await hash((k ? k.salz : 'x') + HX(b.probe, 64))) !== (k && k.probe)) throw new Nein('Name oder Passwort stimmt nicht', 401);
      return j({ name: k.name, schl: await sitz(k.id), fach1: k.fach1 });
    }
    if (w === 'ersatz' && m === 'POST') { // Passwort vergessen: mit dem Ersatzschlüssel ein neues setzen
      await bremse('e' + ip, 10, 60); const k = await q('SELECT * FROM konten WHERE name=? AND ersatz=?', T(b.name, 30).toLowerCase(), await hash(HX(b.ersatz, 64))).first(); if (!k) throw new Nein('Name oder Ersatzschlüssel stimmt nicht', 401);
      if (!b.probe) return j({ fach2: k.fach2 });
      await db.batch([q('UPDATE konten SET probe=?,fach1=? WHERE id=?', await hash(k.salz + HX(b.probe, 64)), B64(b.fach1, 400), k.id), q('DELETE FROM sitz WHERE konto=?', k.id)]); return j({ name: k.name, schl: await sitz(k.id), fach1: b.fach1 });
    }
    if (w === 'raus') { await q('DELETE FROM sitz WHERE schl=?', await hash((req.headers.get('authorization') || '').slice(7))).run(); return j({ ok: 1 }); }
    if (w === 'konto') {
      const k = await ich();
      if (m === 'GET') { const z = await q('SELECT (SELECT COUNT(*) FROM formulare WHERE konto=?1) f,(SELECT COUNT(*) FROM seiten WHERE konto=?1) s,(SELECT COUNT(*) FROM antworten a JOIN formulare f ON f.id=a.form WHERE f.konto=?1) a', k.id).first(); return j({ name: k.name, seit: k.seit, admin: k.admin, ...z }); }
      if (m === 'DELETE') { for (const s of (await q('SELECT * FROM seiten WHERE konto=?', k.id).all()).results) await loesch(env, s); await db.batch([q('DELETE FROM antworten WHERE form IN(SELECT id FROM formulare WHERE konto=?)', k.id), q('DELETE FROM formulare WHERE konto=?', k.id), q('DELETE FROM seiten WHERE konto=?', k.id), q('DELETE FROM sitz WHERE konto=?', k.id), q('DELETE FROM konten WHERE id=?', k.id)]); return j({ ok: 1 }); }
    }
    if (w === 'tresor') { // Ende-zu-Ende verschlüsselt: Lesezeichen usw. kann hier niemand lesen
      const k = await ich(); if (m === 'GET') return j({ tresor: k.tresor, stand: k.stand });
      const r = await q('UPDATE konten SET tresor=?,stand=stand+1 WHERE id=? AND stand=?', B64(b.tresor, 9e5), k.id, +b.stand || 0).run(); if (!r.meta.changes) throw new Nein('Auf einem anderen Gerät hat sich etwas geändert', 409); return j({ stand: (+b.stand || 0) + 1 });
    }

    /* Forms */
    if (w === 'f' && p[1]) {
      const f = await q('SELECT * FROM formulare WHERE id=?', p[1]).first(); if (!f) throw new Nein('Dieses Formular gibt es nicht', 404); const i = JSON.parse(f.inhalt); if (m === 'GET') return j({ ...i, offen: f.offen });
      if (!f.offen) throw new Nein('Dieses Formular ist geschlossen'); await bremse('f' + f.id + ip, 8, 10); const a = {};
      for (const x of i.felder) { let v = b[x.id]; if (x.art === 'mehrere') v = (Array.isArray(v) ? v : []).map((y) => T(y, 200)).filter((y) => x.wahl.includes(y)); else { v = T(v, x.art === 'lang' ? 4000 : 500).trim(); if (x.art === 'eine' && v && !x.wahl.includes(v)) v = ''; if (x.art === 'sterne' && v && !/^[1-5]$/.test(v)) v = ''; } if (x.muss && !v.length) throw new Nein(`„${x.frage}“ fehlt noch`); if (v.length) a[x.id] = v; }
      if (!Object.keys(a).length) throw new Nein('Da steht noch nichts'); const n = await q('SELECT COUNT(*) n FROM antworten WHERE form=?', f.id).first(); if (n.n >= 2000) throw new Nein('Dieses Formular ist voll'); await q('INSERT INTO antworten(form,inhalt,seit) VALUES(?,?,?)', f.id, JSON.stringify(a), jetzt).run(); return j({ ok: 1 });
    }
    if (w === 'formulare') {
      const k = await ich(), id = p[1]; if (m === 'GET' && !id) return j((await q('SELECT f.*,(SELECT COUNT(*) FROM antworten a WHERE a.form=f.id) n FROM formulare f WHERE konto=? ORDER BY seit DESC', k.id).all()).results.map((f) => ({ id: f.id, offen: f.offen, seit: f.seit, n: f.n, ...JSON.parse(f.inhalt) })));
      if (id) { const f = await q('SELECT * FROM formulare WHERE id=? AND konto=?', id, k.id).first(); if (!f) throw new Nein('Dieses Formular gibt es nicht', 404); if (m === 'GET') return j((await q('SELECT * FROM antworten WHERE form=? ORDER BY id DESC', id).all()).results.map((a) => ({ id: a.id, seit: a.seit, ...{ a: JSON.parse(a.inhalt) } }))); if (m === 'DELETE') { if (p[2]) await q('DELETE FROM antworten WHERE id=? AND form=?', +p[2], id).run(); else await db.batch([q('DELETE FROM antworten WHERE form=?', id), q('DELETE FROM formulare WHERE id=?', id)]); return j({ ok: 1 }); } }
      const felder = (Array.isArray(b.felder) ? b.felder : []).slice(0, 40).map((x) => ({ id: typeof x.id === 'string' && /^[a-z0-9]{4,12}$/.test(x.id) ? x.id : rnd(4), art: ['kurz', 'lang', 'mail', 'zahl', 'datum', 'eine', 'mehrere', 'sterne'].includes(x.art) ? x.art : 'kurz', frage: T(x.frage, 200).trim() || 'Frage', muss: x.muss ? 1 : 0, wahl: (Array.isArray(x.wahl) ? x.wahl : []).slice(0, 30).map((y) => T(y, 200).trim()).filter(Boolean) })); if (!felder.length) throw new Nein('Das Formular braucht mindestens eine Frage');
      if (felder.some((x) => /pass(wort|word)|kreditkarte|\bpin\b|\btan\b|iban/i.test(x.frage))) throw new Nein('Nach Passwörtern oder Bankdaten darf man hier nicht fragen');
      const inh = JSON.stringify({ titel: T(b.titel, 120).trim() || 'Formular', text: T(b.text, 600), farbe: /^#[0-9a-f]{6}$/i.test(b.farbe) ? b.farbe : '#2f6bff', danke: T(b.danke, 200) || 'Danke! Deine Antwort ist da.', felder }), offen = b.offen === 0 ? 0 : 1;
      if (id) { await q('UPDATE formulare SET inhalt=?,offen=? WHERE id=?', inh, offen, id).run(); return j({ id }); }
      if ((await q('SELECT COUNT(*) n FROM formulare WHERE konto=?', k.id).first()).n >= 50) throw new Nein('Mehr als 50 Formulare gehen nicht'); const neu = rnd(6); await q('INSERT INTO formulare VALUES(?,?,?,?,?)', neu, k.id, inh, offen, jetzt).run(); return j({ id: neu });
    }

    /* Pages */
    if (w === 'seiten') {
      const k = await ich(), name = T(p[1], 30).toLowerCase(); if (m === 'GET') return j((await q('SELECT name,seit,gesperrt,dateien FROM seiten WHERE konto=? ORDER BY seit DESC', k.id).all()).results);
      const alt = await q('SELECT * FROM seiten WHERE name=?', name).first(); if (alt && alt.konto !== k.id) throw new Nein('Diese Adresse ist schon vergeben');
      if (m === 'DELETE') { if (alt) { await loesch(env, alt); await q('DELETE FROM seiten WHERE name=?', name).run(); } return j({ ok: 1 }); }
      if (!NAME.test(name) || WEG.has(name)) throw new Nein('Diese Adresse geht nicht. Nimm 3 bis 30 Zeichen: a bis z, Zahlen und Bindestrich.'); if (alt && alt.gesperrt) throw new Nein('Diese Seite wurde gesperrt'); await bremse('s' + k.id, 30, 60);
      if (!alt && (await q('SELECT COUNT(*) n FROM seiten WHERE konto=?', k.id).first()).n >= 5) throw new Nein('Mehr als 5 Webseiten gehen gerade nicht');
      const d = Object.entries(b.dateien || {}).slice(0, 60); if (!d.some(([n]) => n === 'index.html') || d.some(([n, t]) => !/^[a-z0-9-]{1,60}\.html$/.test(n) || typeof t !== 'string')) throw new Nein('Ungültige Webseite'); if (roh.length > 8.4e6) throw new Nein('Zu groß (höchstens 8 MB). Nimm kleinere Bilder.');
      if (alt) await loesch(env, alt, d.map(([n]) => n)); for (const [n, t] of d) await env.KV.put(name + '/' + n, t);
      await q('INSERT INTO seiten(name,konto,dateien,seit) VALUES(?1,?2,?3,?4) ON CONFLICT(name) DO UPDATE SET dateien=?3,seit=?4 WHERE konto=?2', name, k.id, JSON.stringify(d.map(([n]) => n)), jetzt).run(); return j({ name });
    }

    /* Meet: vermittelt nur den Anfang, Bild und Ton gehen direkt von Gerät zu Gerät */
    if (w === 'meet' && /^[a-z0-9-]{8,40}$/.test(p[1] || '')) {
      if (m === 'POST') { await bremse('m' + ip, 900, 10); const t = JSON.stringify(b.inhalt || null); if (t.length > 3e4) throw new Nein('Zu groß'); await q('INSERT INTO meet(raum,von,an,inhalt,seit) VALUES(?,?,?,?,?)', p[1], T(b.von, 20), T(b.an, 20), t, jetzt).run(); return j({ ok: 1 }); }
      const i = T(u.searchParams.get('ich'), 20), ab = +u.searchParams.get('ab') || 0, l = (await q("SELECT * FROM meet WHERE raum=? AND id>? AND von<>? AND (an='' OR an=?) AND seit>? ORDER BY id LIMIT 80", p[1], ab, i, i, jetzt - (ab ? 6e5 : 3e4)).all()).results; return j({ ab: l.length ? l[l.length - 1].id : ab, l: l.map((x) => ({ von: x.von, inhalt: JSON.parse(x.inhalt) })) });
    }

    /* Melden und Aufräumen */
    if (w === 'melden' && m === 'POST') { await bremse('x' + ip, 5, 60); await q('INSERT INTO meldungen(was,grund,seit) VALUES(?,?,?)', T(b.was, 80), T(b.grund, 1000), jetzt).run(); return j({ ok: 1 }); }
    if (w === 'admin') { const k = await ich(); if (!k.admin) throw new Nein('Nur für Admins', 403); if (m === 'GET') return j({ anfragen: (await q("SELECT id,inhalt,seit FROM antworten WHERE form='studio' ORDER BY id DESC LIMIT 100").all()).results.map((a) => ({ id: a.id, seit: a.seit, ...JSON.parse(a.inhalt) })), meldungen: (await q('SELECT * FROM meldungen ORDER BY id DESC LIMIT 100').all()).results, seiten: (await q('SELECT s.name,s.seit,s.gesperrt,k.name konto FROM seiten s JOIN konten k ON k.id=s.konto ORDER BY s.seit DESC LIMIT 200').all()).results }); if (b.sperren) await q('UPDATE seiten SET gesperrt=1-gesperrt WHERE name=?', T(b.sperren, 30)).run(); if (b.zu) await q('UPDATE formulare SET offen=0 WHERE id=?', T(b.zu, 20)).run(); if (b.anfrage) await q("DELETE FROM antworten WHERE id=? AND form='studio'", +b.anfrage).run(); if (b.erledigt) await q('DELETE FROM meldungen WHERE id=?', +b.erledigt).run(); return j({ ok: 1 }); }
    throw new Nein('Gibt es nicht', 404);
  } catch (e) { if (!(e instanceof Nein)) console.log(e.stack); return j({ fehler: e instanceof Nein ? e.message : 'Da ist etwas schiefgegangen' }, e.s || 500); }
} };
async function loesch(env, s, ausser = []) { for (const n of JSON.parse(s.dateien)) if (!ausser.includes(n)) await env.KV.delete(s.name + '/' + n); }

// Webseiten der Nutzer: eigene Adresse, ohne Programmcode und ohne fremde Formulare, damit niemand damit Schaden anrichten kann
async function seite(u, env) {
  const p = u.pathname.split('/').filter(Boolean), kopf = { 'content-type': 'text/html;charset=utf-8', 'content-security-policy': "default-src 'none';img-src data: https:;style-src 'unsafe-inline';font-src data:;form-action 'none';base-uri 'none';frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'public,max-age=60' };
  const weg = (t) => new Response(`<!DOCTYPE html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DashOS Pages</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;background:linear-gradient(#1c2d50,#294376 40%,#7da6cb);color:#fff;font:20px 'Segoe UI',system-ui"><h1 style="font-size:56px;letter-spacing:-.04em;margin:0 20px 10px">${t}</h1><p>DashOS Pages</p>`, { status: 404, headers: kopf });
  if (!p.length) return weg('Hier wohnen Webseiten.'); if (p.length === 1 && !u.pathname.endsWith('/')) return Response.redirect(u.origin + u.pathname + '/', 301);
  const s = await env.DB.prepare('SELECT gesperrt FROM seiten WHERE name=?').bind(p[0]).first(); if (!s) return weg('Diese Seite gibt es nicht.'); if (s.gesperrt) return weg('Diese Seite wurde gesperrt.');
  const h = await env.KV.get(p[0] + '/' + (p[1] || 'index.html')); if (h == null) return weg('Diese Seite gibt es nicht.');
  return new Response(h.replace(/<\/body>/i, `<p style="margin:0;padding:14px;text-align:center;font:13px system-ui;background:#fff;color:#444">Gebaut mit DashOS · <a style="color:#1c57e5" href="https://odin-app-development.github.io/DashOS/melden.html?seite=${encodeURIComponent(p[0])}">Seite melden</a></p></body>`), { headers: kopf });
}
