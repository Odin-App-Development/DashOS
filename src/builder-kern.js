// DashOS – Webseitenbauer, Teil 1: Aufbau einer Seite, Aussehen, Bausteine, Vorlagen und das Speichern als fertige Webseite
(() => {
'use strict';
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- Farben und Schriften der ganzen Webseite ---------- */
const FARBEN = [['bg', 'Hintergrund'], ['ink', 'Text'], ['ac', 'Akzent'], ['soft', 'Fläche'], ['on', 'Text auf Akzent']];
const THEMES = {
  himmel: ['Himmel', '#fdfdfb', '#1e2f52', '#2f6bff', '#e3f0fc', '#ffffff'], wald: ['Wald', '#fbfdf9', '#12322a', '#1f8a5b', '#dff1e4', '#ffffff'],
  abend: ['Abend', '#fffaf6', '#3a1d3f', '#d9481e', '#ffe3d3', '#ffffff'], beere: ['Beere', '#fffafc', '#3b1230', '#c7306e', '#fbdde9', '#ffffff'],
  nacht: ['Nacht', '#10141f', '#f3f7ff', '#7fb4ff', '#1d2537', '#0d1424'], pur: ['Schwarz und Weiß', '#ffffff', '#111111', '#111111', '#ededed', '#ffffff']
};
const FONTS = {
  klar: ['Klar', '"Segoe UI Variable Display","Segoe UI",system-ui,-apple-system,sans-serif'], rund: ['Rund', '"Trebuchet MS","Segoe UI",sans-serif'],
  schmal: ['Schmal', 'Bahnschrift,"DIN Alternate","Arial Narrow",sans-serif'], weich: ['Weich', 'Candara,Optima,"Segoe UI",sans-serif'],
  buch: ['Buch', 'Georgia,"Times New Roman",serif'], edel: ['Edel', '"Palatino Linotype",Palatino,"Book Antiqua",serif'],
  fett: ['Plakat', 'Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif'], code: ['Technik', '"Cascadia Code",Consolas,Menlo,monospace']
};
const thema = (k) => { const t = THEMES[k] || THEMES.himmel; return { bg: t[1], ink: t[2], ac: t[3], soft: t[4], on: t[5] }; };

/* ---------- Icons zum Einsetzen ---------- */
const ICONS = {
  stern: '<path d="m12 3.500 2.600 5.300 5.900.9-4.200 4.100 1 5.800-5.300-2.700-5.300 2.700 1-5.800-4.200-4.100 5.900-.9z"/>', herz: '<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z"/>',
  haken: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', blitz: '<path d="M13 3 5 13.500h6L10 21l9-11h-6.500z"/>', haus: '<path d="m4 11 8-7 8 7v9h-5.500v-6h-5v6H4z"/>', uhr: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  ort: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>', post: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="m4 7.500 8 6 8-6"/>', telefon: '<path d="M6 4h3.500l1.500 4-2 1.500a11 11 0 0 0 5 5l1.500-2 4 1.500V17.500A2.500 2.500 0 0 1 17 20C10 20 4 14 4 7a3 3 0 0 1 2-3z"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500a7.500 7.500 0 0 1 15 0"/>', bild: '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.700"/><path d="m4 17 5-4 4 3 3-2.500 4 3.500"/>', play: '<path d="M8 5.500v13l10-6.500z"/>',
  schild: '<path d="M12 3 5 6v5.500c0 4.500 2.800 7.700 7 9.500 4.200-1.800 7-5 7-9.500V6z"/>', pfeil: '<path d="M5 12h14M13 6l6 6-6 6"/>', welt: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.200 3 14.800 0 18M12 3c-3 3.200-3 14.800 0 18"/>', korb: '<path d="M4 5h2.500l2 11h9l2-8H7.500"/><circle cx="10" cy="19.500" r="1.300"/><circle cx="16.500" cy="19.500" r="1.300"/>',
  funke: '<path d="M12 3c.9 5.500 3.500 8.100 9 9-5.500.9-8.100 3.500-9 9-.9-5.500-3.500-8.100-9-9 5.500-.9 8.100-3.500 9-9z"/>', zitat: '<path d="M9.500 7C6.500 8 5 10.300 5 13.500V17h5v-5H7.500M18.500 7c-3 1-4.500 3.300-4.500 6.500V17h5v-5h-2.500"/>', code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>', musik: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>'
};

/* ---------- Aussehen: aus den Eigenschaften eines Elements wird CSS ---------- */
const farbe = (v) => (!v ? '' : v[0] === '$' ? `var(--${v.slice(1)})` : v);
const AL = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', between: 'space-between' };
const SCHATTEN = ['', '0 2px 8px rgba(15,25,50,.12)', '0 14px 34px -10px rgba(15,25,50,.28)', '0 34px 70px -20px rgba(15,25,50,.45)'];
const px = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 'px' : v);
// Was auf Tablet und Handy von selbst passt, solange man dort nichts eigenes einstellt
function auto(n, s, bp) {
  const o = {};
  if (!bp) return o;
  if (s.fs > 30) o.fs = Math.round(bp === 1 ? (s.fs > 40 ? 40 + (s.fs - 40) * .62 : s.fs) : 30 + (s.fs - 30) * .26);
  const grenze = bp === 1 ? 44 : 22;
  if (s.pl > grenze) o.pl = grenze; if (s.pr > grenze) o.pr = grenze;
  for (const k of ['pt', 'pb', 'gap']) if (s[k] > 40) o[k] = Math.round(bp === 1 ? 40 + (s[k] - 40) * .7 : 40 + (s[k] - 40) * .4);
  if (s.pos === 'free' && s.pin !== 'right' && s.x) o.x = Math.round(s.x * (bp === 1 ? .64 : .3)); // frei Platziertes rutscht mit nach innen
  if (s.dir === 'grid') o.cols = bp === 1 ? Math.min(s.cols || 1, s.cols === 4 ? 2 : 3) : (s.cols >= 4 ? 2 : 1);
  if (bp === 2 && s.dir === 'row' && s.stack) { o.dir = 'col'; if (s.al === 'center' && s.ju !== 'center') o.al = 'stretch'; }
  return o;
}
const eff = (n, bp) => { const s = { ...n.s }; if (!bp) return s; Object.assign(s, auto(n, s, bp), n.t || {}); if (bp === 2) Object.assign(s, auto(n, { ...n.s, ...(n.t || {}) }, 2), n.m || {}); return s; };
function css(n, bp, P, root) { // P = Aussehen des Elternteils, root = oberste Ebene
  const s = eff(n, bp), c = {}, f = n.k === 'box';
  c.position = s.pos === 'free' ? 'absolute' : 'relative';
  if (s.pos === 'free') {
    c['z-index'] = s.hin ? 0 : 1; // frei heißt: liegt über dem Rest, außer man schickt es nach hinten
    if (s.pin === 'right') c.right = px(s.x || 0); else if (s.pin === 'center') c.left = `calc(50% + ${px(s.x || 0)})`; else c.left = px(s.x || 0);
    c.top = px(s.y || 0);
  }
  if (f) {
    c.isolation = 'isolate';
    if (s.dir === 'grid') { c.display = 'grid'; c['grid-template-columns'] = `repeat(${s.cols || 2},minmax(0,1fr))`; c['align-items'] = AL[s.al] || 'stretch'; }
    else { c.display = 'flex'; c['flex-direction'] = s.dir === 'row' ? 'row' : 'column'; c['align-items'] = AL[s.al] || 'stretch'; c['justify-content'] = AL[s.ju] || 'flex-start'; if (s.wrap) c['flex-wrap'] = 'wrap'; }
    if (s.gap) c.gap = px(s.gap);
  }
  if (s.pt || s.pr || s.pb || s.pl) c.padding = [s.pt, s.pr, s.pb, s.pl].map((v) => px(v || 0)).join(' ');
  if (s.mb) c['margin-bottom'] = px(s.mb);
  const reihe = P && P.dir === 'row', gitter = P && P.dir === 'grid', frei = s.pos === 'free';
  // Breite: füllen, so breit wie der Inhalt oder fest
  if (s.w === 'fill') { if (frei) c.width = '100%'; else if (reihe) { c.flex = '1 1 0'; c['min-width'] = 0; } else { c.width = '100%'; c['min-width'] = 0; } }
  else if (typeof s.w === 'number') { c.width = px(s.w); if (!frei) { c['max-width'] = '100%'; if (reihe) c['flex-shrink'] = 1; } }
  else if (!root) { c.width = frei ? 'max-content' : 'fit-content'; c['max-width'] = '100%'; }
  if (frei && bp && !s.maxw) c['max-width'] = '100%';
  if (s.maxw) c['max-width'] = px(s.maxw);
  if ((s.maxw || typeof s.w === 'number') && !frei && !reihe && !gitter && P && P.al === 'center') c['align-self'] = 'center';
  if (typeof s.h === 'number') c[f ? 'min-height' : 'height'] = px(s.h); else if (s.h === 'fill') { if (reihe || gitter) c['align-self'] = 'stretch'; else c.flex = '1 1 auto'; if (gitter) c.height = '100%'; }
  if (s.ar && typeof s.h !== 'number') c['aspect-ratio'] = s.ar;
  if (s.fs) c['font-size'] = px(s.fs); if (s.fw) c['font-weight'] = s.fw; if (s.lh) c['line-height'] = s.lh; if (s.ls) c['letter-spacing'] = s.ls + 'em';
  if (s.ta) c['text-align'] = s.ta; if (s.it) c['font-style'] = 'italic'; if (s.up) c['text-transform'] = 'uppercase'; if (s.un) c['text-decoration'] = 'underline';
  if (s.ff && s.ff !== 'site') c['font-family'] = s.ff === 'eigen' ? 'var(--eigen)' : (FONTS[s.ff] || FONTS.klar)[1].replace(/"/g, "'");
  if (s.co) c.color = farbe(s.co);
  if (s.bg2) c.background = `linear-gradient(${+s.ga || 0}deg,${farbe(s.bg || '$bg')},${farbe(s.bg2)})`; else if (s.bg) c.background = farbe(s.bg);
  if (s.bw) c.border = `${px(s.bw)} solid ${farbe(s.bc || '$ink')}`;
  if (s.br) c['border-radius'] = s.br >= 999 ? '999px' : px(s.br);
  if (s.clip) c.overflow = 'hidden'; if (root) c['overflow-x'] = 'clip';
  if (SCHATTEN[s.sh]) c['box-shadow'] = SCHATTEN[s.sh];
  if (s.glas) c['backdrop-filter'] = `blur(${px(s.glas)}) saturate(1.4)`;
  if (s.blur) c.filter = `blur(${px(s.blur)})`;
  if (s.op != null && s.op < 100) c.opacity = s.op / 100;
  if (s.rot) c.rotate = s.rot + 'deg';
  if (s.fit) c['object-fit'] = s.fit;
  if (s.hide) c.display = 'none';
  if (n.k === 'icon') { c.width = px(s.w || 32); c.height = c.width; c.flex = 'none'; }
  return c;
}
// Feste Regeln für alle Seiten: ruhige Grundlage, Maus-Effekte und Einblenden beim Scrollen (alles ohne Programmcode)
const BASIS = `.w{background:var(--bg);color:var(--ink);font-family:var(--font);font-size:18px;line-height:1.55;overflow-wrap:break-word;-webkit-font-smoothing:antialiased}
.w *{box-sizing:border-box;margin:0;padding:0}.w a{color:inherit;text-decoration:none}.w img{display:block;object-fit:cover}.w svg{display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.w h1,.w h2,.w h3{font-weight:inherit;font-size:inherit;text-wrap:balance}.w p{text-wrap:pretty}
.hv{transition:transform .35s cubic-bezier(.2,1.2,.3,1),box-shadow .35s,filter .25s,opacity .25s}.hv-heben:hover{transform:translateY(-6px);box-shadow:0 24px 44px -16px rgba(15,25,50,.4)}.hv-gross:hover{transform:scale(1.05)}.hv-hell:hover{filter:brightness(1.12)}.hv-blass:hover{opacity:.65}
.w a:focus-visible{outline:3px solid var(--ac);outline-offset:3px}`;
const ANIM = `@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){.an{animation:an-auf linear both;animation-timeline:view();animation-range:entry 0% entry 70%}.an-seite{animation-name:an-seite}.an-gross{animation-name:an-gross}.an-blur{animation-name:an-blur}
@keyframes an-auf{from{opacity:0;translate:0 60px}}@keyframes an-seite{from{opacity:0;translate:-90px 0}}@keyframes an-gross{from{opacity:0;scale:.82}}@keyframes an-blur{from{opacity:0;filter:blur(18px)}}}}`;

/* ---------- Bausteine ---------- */
const N = (k, name, s, x) => ({ id: uid(), k, name, s: s || {}, ...(x || {}) });
const box = (name, s, c, x) => N('box', name, { dir: 'col', ...s }, { c: c || [], ...(x || {}) });
const T = (tx, s, x) => N('text', (x && x.name) || 'Text', { ...s }, { tx, tag: 'p', ...(x || {}) });
const H1 = (t, s) => T(t, { fs: 88, fw: 680, lh: 1.03, ls: -.045, ...s }, { tag: 'h1', name: 'Titel' });
const H2 = (t, s) => T(t, { fs: 54, fw: 660, lh: 1.08, ls: -.035, ...s }, { tag: 'h2', name: 'Überschrift' });
const H3 = (t, s) => T(t, { fs: 23, fw: 640, lh: 1.25, ls: -.015, ...s }, { tag: 'h3', name: 'Zwischentitel' });
const P = (t, s) => T(t, { fs: 18, lh: 1.55, op: 84, ...s });
const KNOPF = (t, s) => N('text', 'Knopf', { fs: 17, fw: 640, pt: 15, pb: 15, pl: 28, pr: 28, br: 999, bg: '$ac', co: '$on', ta: 'center', ...s }, { tx: t, tag: 'a', href: '', hov: 'heben' });
const KNOPF2 = (t, s) => KNOPF(t, { bg: '', bw: 2, bc: '$ink', co: '$ink', pt: 13, pb: 13, ...s });
const LINK = (t) => N('text', 'Link', { fs: 16, fw: 560 }, { tx: t, tag: 'a', href: '', hov: 'blass' });
const BILD = (s) => N('img', 'Bild', { w: 'fill', ar: '16/10', br: 26, bg: '$soft', bg2: '$ac', ga: 140, fit: 'cover', ...s }, { alt: '' });
const ICON = (i, s) => N('icon', 'Icon', { w: 34, co: '$ac', ...s }, { ic: i });
const SEK = (name, s, c) => box(name, { w: 'fill', pt: 110, pb: 110, pl: 80, pr: 80, gap: 24, ...s }, c, { sek: 1 });
const innen = (s, c) => box('Inhalt', { w: 'fill', maxw: 1180, gap: 24, ...s }, c);
const karte = (i, t, x) => box('Karte', { w: 'fill', h: 'fill', pt: 32, pb: 32, pl: 30, pr: 30, gap: 12, br: 26, bg: '$soft' }, [ICON(i, { mb: 8 }), H3(t), P(x, { fs: 17 })], { hov: 'heben', an: 'auf' });
const preis = (n, p, l, an) => box('Preis', { w: 'fill', h: 'fill', pt: 36, pb: 36, pl: 32, pr: 32, gap: 18, br: 28, bg: an ? '$ac' : '$soft', co: an ? '$on' : '$ink' }, [H3(n), T(p, { fs: 50, fw: 680, ls: -.04, lh: 1 }, { name: 'Betrag' }), ...l.map((x) => box('Punkt', { dir: 'row', gap: 10, al: 'center' }, [ICON('haken', { w: 20, co: an ? '$on' : '$ac' }), P(x, { fs: 16, op: 100 })])), KNOPF('Auswählen', { w: 'fill', ...(an ? { bg: '$bg', co: '$ink' } : {}) })], { an: 'auf' });
const stimme = (t, n) => box('Stimme', { w: 'fill', h: 'fill', pt: 30, pb: 30, pl: 28, pr: 28, gap: 18, br: 26, bw: 1, bc: '$soft' }, [ICON('zitat', { w: 28 }), T(t, { fs: 19, lh: 1.5 }), P(n, { fs: 15 })], { an: 'auf' });
const frage = (f, a) => box('Frage', { w: 'fill', gap: 8, pt: 24, pb: 24, pl: 28, pr: 28, br: 22, bg: '$soft' }, [H3(f, { fs: 20 }), P(a, { fs: 17 })]);
const zahl = (z, t) => box('Zahl', { w: 'fill', gap: 4 }, [T(z, { fs: 64, fw: 690, ls: -.05, lh: 1, co: '$ac' }, { name: 'Zahl' }), P(t, { fs: 17 })], { an: 'auf' });

const SEKTIONEN = {
  kopf: ['Kopfzeile', 'Anfang', () => SEK('Kopfzeile', { dir: 'row', al: 'center', ju: 'between', wrap: 1, pt: 22, pb: 22, gap: 20 }, [T('Meine Seite', { fs: 22, fw: 680, ls: -.02 }, { name: 'Name' }), box('Menü', { dir: 'row', gap: 28, al: 'center', wrap: 1 }, [LINK('Über uns'), LINK('Angebot'), LINK('Kontakt')])])],
  held: ['Großer Titel', 'Anfang', () => SEK('Großer Titel', { al: 'center', pt: 130 }, [H1('Hallo Welt.', { ta: 'center', maxw: 980 }), P('Schreib hier in einem Satz, worum es geht.', { fs: 22, ta: 'center', maxw: 620 }), box('Knöpfe', { dir: 'row', gap: 12, wrap: 1, ju: 'center', pt: 10 }, [KNOPF('Los geht’s'), KNOPF2('Mehr erfahren')]), BILD({ maxw: 1180, ar: '21/9', br: 34 })])],
  geteilt: ['Titel mit Bild', 'Anfang', () => SEK('Titel mit Bild', { al: 'center' }, [innen({ dir: 'row', al: 'center', gap: 70, stack: 1 }, [box('Text', { w: 'fill', gap: 22 }, [H1('Etwas Neues beginnt.', { fs: 74 }), P('Zwei Sätze, die neugierig machen. Mehr braucht es hier nicht.', { fs: 20 }), KNOPF('Jetzt ansehen')]), BILD({ ar: '4/5', br: 34 })])])],
  buehne: ['Farbige Bühne', 'Anfang', () => SEK('Farbige Bühne', { al: 'center', ju: 'center', h: 640, bg: '$ink', bg2: '$ac', ga: 150, co: '$bg' }, [T('NEU', { fs: 14, fw: 700, ls: .16, pt: 8, pb: 8, pl: 16, pr: 16, br: 999, bw: 1, bc: '$bg' }, { name: 'Schildchen' }), H1('Groß gedacht. Einfach gemacht.', { ta: 'center', maxw: 960 }), P('Der erste Eindruck zählt.', { fs: 22, ta: 'center' }), KNOPF('Mitmachen', { bg: '$bg', co: '$ink' })])],
  text: ['Text', 'Inhalt', () => SEK('Text', { al: 'center' }, [innen({ maxw: 760 }, [H2('Eine Überschrift'), P('Hier ist Platz für deine Geschichte. Doppelklick auf den Text, und schon kannst du schreiben.', { fs: 20 })])])],
  duo: ['Bild und Text', 'Inhalt', () => SEK('Bild und Text', { al: 'center' }, [innen({ dir: 'row', al: 'center', gap: 70, stack: 1 }, [BILD({ ar: '5/4' }), box('Text', { w: 'fill', gap: 18 }, [H2('Zeig, was du machst', { fs: 46 }), P('Links ein Bild, rechts ein paar Sätze dazu.', { fs: 19 }), LINK('Mehr dazu')])])])],
  karten: ['Karten', 'Inhalt', () => SEK('Karten', { al: 'center' }, [innen({ gap: 40 }, [H2('Das gibt es hier'), box('Raster', { dir: 'grid', cols: 3, gap: 20, w: 'fill' }, [karte('blitz', 'Schnell', 'Kurz erklärt, was dahinter steckt.'), karte('herz', 'Mit Liebe', 'Noch etwas, das wichtig ist.'), karte('schild', 'Sicher', 'Und eine Sache zum Schluss.')])])])],
  bento: ['Kacheln', 'Inhalt', () => SEK('Kacheln', { al: 'center' }, [innen({ gap: 20 }, [box('Obere Reihe', { dir: 'row', gap: 20, w: 'fill', stack: 1 }, [box('Große Kachel', { w: 'fill', h: 380, ju: 'end', pt: 34, pb: 34, pl: 34, pr: 34, gap: 10, br: 32, bg: '$ink', bg2: '$ac', ga: 160, co: '$bg' }, [H2('Das Wichtigste groß', { fs: 40 }), P('Eine Kachel, die sofort auffällt.')], { an: 'gross' }), box('Kachel', { w: 380, h: 380, ju: 'between', pt: 34, pb: 34, pl: 34, pr: 34, br: 32, bg: '$soft' }, [ICON('funke', { w: 46 }), H3('Und daneben etwas Kleines', { fs: 28 })], { an: 'gross' })]), box('Untere Reihe', { dir: 'grid', cols: 3, gap: 20, w: 'fill' }, [karte('uhr', 'Immer da', 'Rund um die Uhr.'), karte('welt', 'Überall', 'Auf jedem Gerät.'), karte('stern', 'Beliebt', 'Frag einfach mal rum.')])])])],
  galerie: ['Galerie', 'Inhalt', () => SEK('Galerie', { al: 'center' }, [innen({ gap: 40 }, [H2('Bilder'), box('Raster', { dir: 'grid', cols: 3, gap: 16, w: 'fill' }, Array.from({ length: 6 }, () => ({ ...BILD({ ar: '1/1', br: 22 }), hov: 'gross' })))])])],
  zahlen: ['Zahlen', 'Inhalt', () => SEK('Zahlen', { al: 'center', bg: '$soft', pt: 80, pb: 80 }, [innen({ dir: 'grid', cols: 3, gap: 40 }, [zahl('12', 'eigene Zahl eintragen'), zahl('3', 'noch eine Zahl'), zahl('100 %', 'und eine zum Schluss')])])],
  satz: ['Großer Satz', 'Inhalt', () => SEK('Großer Satz', { al: 'center', bg: '$ink', co: '$bg', pt: 140, pb: 140 }, [{ ...H2('Ein Satz, der hängen bleibt.', { fs: 66, ta: 'center', maxw: 900 }), an: 'blur' }, P('Und wer ihn gesagt hat', { ta: 'center' })])],
  preise: ['Preise', 'Verkaufen', () => SEK('Preise', { al: 'center' }, [innen({ gap: 44, al: 'center' }, [H2('Was es kostet', { ta: 'center' }), box('Raster', { dir: 'grid', cols: 3, gap: 20, w: 'fill' }, [preis('Klein', '0 €', ['Das Nötigste', 'Für den Anfang']), preis('Mittel', '9 €', ['Alles aus Klein', 'Und noch mehr', 'Mit Hilfe'], 1), preis('Groß', '29 €', ['Alles aus Mittel', 'Für Teams'])])])])],
  stimmen: ['Stimmen', 'Verkaufen', () => SEK('Stimmen', { al: 'center' }, [innen({ gap: 40 }, [H2('Das sagen andere'), box('Raster', { dir: 'grid', cols: 3, gap: 20, w: 'fill' }, [1, 2, 3].map(() => stimme('Trag hier ein, was dir jemand wirklich gesagt hat.', 'Name der Person')))])])],
  fragen: ['Fragen', 'Verkaufen', () => SEK('Fragen', { al: 'center' }, [innen({ maxw: 820, gap: 14 }, [H2('Häufige Fragen', { mb: 22 }), frage('Wie fange ich an?', 'Schreib hier die Antwort hin.'), frage('Was kostet das?', 'Kurz und ehrlich antworten.'), frage('Wen kann ich fragen?', 'Zum Beispiel per E-Mail.')])])],
  team: ['Team', 'Verkaufen', () => SEK('Team', { al: 'center' }, [innen({ gap: 40 }, [H2('Wer dahinter steckt'), box('Raster', { dir: 'grid', cols: 3, gap: 24, w: 'fill' }, ['Name eins', 'Name zwei', 'Name drei'].map((n) => box('Person', { w: 'fill', gap: 14 }, [BILD({ ar: '1/1' }), H3(n), P('Macht was genau?', { fs: 16 })], { an: 'auf' })))])])],
  aufruf: ['Aufruf', 'Ende', () => SEK('Aufruf', { al: 'center' }, [innen({ al: 'center', ju: 'center', pt: 90, pb: 90, pl: 40, pr: 40, br: 40, bg: '$ac', co: '$on' }, [H2('Schreib mir!', { ta: 'center' }), P('Ich freue mich über Post.', { fs: 20, ta: 'center' }), KNOPF('Nachricht schreiben', { bg: '$bg', co: '$ink' })])])],
  kontakt: ['Kontakt', 'Ende', () => SEK('Kontakt', { al: 'center' }, [innen({ dir: 'row', gap: 70, stack: 1 }, [box('Text', { w: 'fill', gap: 16 }, [H2('Kontakt'), P('So erreichst du mich am besten.', { fs: 20 })]), box('Wege', { w: 'fill', gap: 20 }, [['post', 'name@beispiel.de'], ['telefon', '01234 567890'], ['ort', 'Musterweg 1, Musterstadt']].map(([i, t]) => box('Zeile', { dir: 'row', gap: 16, al: 'center' }, [ICON(i, { w: 28 }), T(t, { fs: 20, fw: 560 })])))])])],
  fuss: ['Fußzeile', 'Ende', () => SEK('Fußzeile', { dir: 'row', al: 'center', ju: 'between', wrap: 1, pt: 34, pb: 34, gap: 20, bg: '$ink', co: '$bg' }, [T('© Meine Seite', { fs: 15 }), box('Links', { dir: 'row', gap: 24, wrap: 1 }, [LINK('Impressum'), LINK('Datenschutz')])])]
};
const ELEMENTE = {
  h: ['Überschrift', () => H2('Überschrift')], t: ['Text', () => P('Schreib hier etwas.')], b: ['Knopf', () => KNOPF('Klick mich')], i: ['Bild', () => BILD({ w: 480 })],
  r: ['Kasten', () => box('Kasten', { w: 320, h: 200, br: 24, bg: '$soft', pt: 24, pb: 24, pl: 24, pr: 24, gap: 12 })], z: ['Reihe', () => box('Reihe', { dir: 'row', w: 'fill', gap: 20, al: 'center', h: 80, stack: 1 })], g: ['Raster', () => box('Raster', { dir: 'grid', cols: 3, w: 'fill', gap: 20, h: 120 })],
  k: ['Karte', () => karte('stern', 'Karte', 'Etwas Text dazu.')], s: ['Icon', () => ICON('stern', { w: 48 })], l: ['Linie', () => box('Linie', { w: 'fill', h: 2, bg: '$soft' })], o: ['Kreis', () => box('Kreis', { w: 160, h: 160, br: 999, bg: '$ac' })], a: ['Link', () => LINK('Ein Link')]
};
const VORLAGEN = {
  leer: ['Leere Seite', 'himmel', 'klar', []], person: ['Über mich', 'abend', 'edel', ['kopf', 'geteilt', 'text', 'galerie', 'kontakt', 'fuss']], produkt: ['Produkt oder App', 'himmel', 'klar', ['kopf', 'held', 'bento', 'duo', 'preise', 'fragen', 'aufruf', 'fuss']],
  laden: ['Laden oder Café', 'wald', 'buch', ['kopf', 'geteilt', 'karten', 'galerie', 'stimmen', 'kontakt', 'fuss']], team: ['Team oder Verein', 'nacht', 'schmal', ['kopf', 'buehne', 'zahlen', 'team', 'fragen', 'aufruf', 'fuss']]
};
const seite = (name, c) => ({ id: uid(), name, titel: '', text: '', c: c || [] });
const neu = (v) => { const [, th, f, l] = VORLAGEN[v] || VORLAGEN.leer; return { v: 2, name: 'Meine Seite', farben: thema(th), font: f, seiten: [seite('Start', l.map((k) => SEKTIONEN[k][2]()))], bilder: {}, eigen: [], schrift: null }; };

/* ---------- Dateien von außen prüfen, bevor sie benutzt werden ---------- */
const HEX = /^#[0-9a-f]{3,8}$/i, okFarbe = (v) => typeof v === 'string' && (HEX.test(v) || /^\$(bg|ink|ac|soft|on)$/.test(v));
const TEXTE = { dir: ['col', 'row', 'grid'], al: Object.keys(AL), ju: Object.keys(AL), pos: ['free'], pin: ['left', 'center', 'right'], ta: ['left', 'center', 'right'], fit: ['cover', 'contain'], ff: ['site', 'eigen', ...Object.keys(FONTS)] };
function putzStil(s) {
  const o = {};
  for (const [k, v] of Object.entries(s && typeof s === 'object' ? s : {})) {
    if (['co', 'bg', 'bg2', 'bc'].includes(k)) { if (v === '' || okFarbe(v)) o[k] = v; }
    else if (TEXTE[k]) { if (TEXTE[k].includes(v) || v === '') o[k] = v; }
    else if (k === 'ar') { if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(v)) o[k] = v; }
    else if ((k === 'w' || k === 'h') && ['fill', 'hug'].includes(v)) o[k] = v;
    else if (/^[a-z]{1,5}$/.test(k) && typeof v === 'number' && isFinite(v)) o[k] = Math.max(-9999, Math.min(9999, v));
  }
  return o;
}
const okBild = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|avif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(v);
const okLink = (v) => { v = String(v || '').trim(); if (!v) return ''; if (/^(https?:\/\/|mailto:|tel:|#|seite:)/i.test(v)) return v; if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(v)) return 'mailto:' + v; if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return ''; return 'https://' + v; };
function putz(n, tief = 0) {
  if (!n || typeof n !== 'object' || tief > 30 || !['box', 'text', 'img', 'icon'].includes(n.k)) return null;
  const o = { id: typeof n.id === 'string' && /^[a-z0-9]{4,12}$/.test(n.id) ? n.id : uid(), k: n.k, name: String(n.name || 'Element').slice(0, 60), s: putzStil(n.s) };
  if (n.t) o.t = putzStil(n.t); if (n.m) o.m = putzStil(n.m);
  if (['heben', 'gross', 'hell', 'blass'].includes(n.hov)) o.hov = n.hov; if (['auf', 'seite', 'gross', 'blur'].includes(n.an)) o.an = n.an;
  if (n.zu) o.zu = 1; if (n.sek) o.sek = 1; if (n.href) o.href = okLink(n.href); if (n.tab) o.tab = 1;
  if (n.k === 'text') { o.tx = String(n.tx == null ? '' : n.tx).slice(0, 20000); o.tag = ['p', 'h1', 'h2', 'h3', 'a', 'span'].includes(n.tag) ? n.tag : 'p'; }
  if (n.k === 'img') { o.src = typeof n.src === 'string' && /^[a-z0-9]{4,12}$/.test(n.src) ? n.src : ''; o.alt = String(n.alt || '').slice(0, 300); }
  if (n.k === 'icon') o.ic = ICONS[n.ic] ? n.ic : 'stern';
  if (n.k === 'box') o.c = (Array.isArray(n.c) ? n.c : []).slice(0, 400).map((x) => putz(x, tief + 1)).filter(Boolean);
  return o;
}
function pruef(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.seiten) || !d.seiten.length) return null;
  const o = neu('leer'); o.name = String(d.name || 'Meine Seite').slice(0, 60); o.font = FONTS[d.font] || d.font === 'eigen' ? d.font : 'klar';
  for (const [k] of FARBEN) if (d.farben && HEX.test(d.farben[k])) o.farben[k] = d.farben[k];
  o.seiten = d.seiten.slice(0, 60).map((s) => ({ id: typeof s.id === 'string' && /^[a-z0-9]{4,12}$/.test(s.id) ? s.id : uid(), name: String(s.name || 'Seite').slice(0, 40), titel: String(s.titel || '').slice(0, 120), text: String(s.text || '').slice(0, 300), c: (Array.isArray(s.c) ? s.c : []).map((x) => putz(x)).filter(Boolean) }));
  // jede Kennung nur einmal
  const da = new Set(), geh = (l) => l.forEach((n) => { if (da.has(n.id)) n.id = uid(); da.add(n.id); if (n.c) geh(n.c); }); o.seiten.forEach((s) => geh(s.c));
  for (const [k, v] of Object.entries(d.bilder || {})) if (/^[a-z0-9]{4,12}$/.test(k) && okBild(v)) o.bilder[k] = v;
  o.eigen = (Array.isArray(d.eigen) ? d.eigen : []).slice(0, 60).map((e) => ({ name: String((e && e.name) || 'Baustein').slice(0, 40), n: putz(e && e.n) })).filter((e) => e.n);
  if (typeof d.adresse === 'string' && /^[a-z0-9-]{3,30}$/.test(d.adresse)) o.adresse = d.adresse;
  if (d.schrift && /^data:(font\/[a-z0-9-]+|application\/[a-z0-9.-]+);base64,[a-z0-9+/=]+$/i.test(d.schrift.src)) o.schrift = { name: String(d.schrift.name || 'Eigene').slice(0, 40), src: d.schrift.src };
  if (o.font === 'eigen' && !o.schrift) o.font = 'klar';
  return o;
}

/* ---------- Seiten aus dem alten Webseitenbauer übernehmen ---------- */
function ausAlt(a) {
  const d = neu('leer'); d.name = String(a.name || 'Meine Seite').slice(0, 60); d.farben = thema(a.theme); d.font = FONTS[a.font] ? a.font : 'klar';
  const art = { kopf: 'kopf', titel: 'held', text: 'text', duo: 'duo', kart: 'karten', gal: 'galerie', zit: 'satz', ruf: 'aufruf', fuss: 'fuss' }, r = a.edge ? 4 : 26;
  d.seiten[0].c = (a.blocks || []).filter((b) => b && art[b.type]).map((b) => {
    const t = document.createElement('template'); t.innerHTML = String(b.html || ''); const q = t.content, tx = (x) => (x ? x.textContent.trim() : ''), n = SEKTIONEN[art[b.type]][2]();
    const bild = (e) => { const i = e && e.querySelector('img'), z = BILD({ br: r }); if (i && okBild(i.src)) { const id = uid(); d.bilder[id] = i.src; z.src = id; } return z; };
    const alle = (l, f) => l.forEach((x) => { f(x); if (x.c) alle(x.c, f); });
    const texte = [...q.querySelectorAll('[data-e]')].filter((e) => !e.closest('nav,.it')), ziele = []; alle(n.c, (x) => { if (x.k === 'text') ziele.push(x); });
    if (b.type === 'kopf' || b.type === 'fuss') { ziele[0].tx = tx(texte[0]); const m = n.c[1]; m.c = [...q.querySelectorAll('a')].map((e) => { const l = LINK(tx(e)); l.href = okLink(e.getAttribute('href') === '#' ? '' : e.getAttribute('href')); return l; }); }
    else if (b.type === 'kart') { const g = n.c[0].c[1]; n.c[0].c[0].tx = tx(texte[0]); g.c = [...q.querySelectorAll('.it')].map((e) => { const k = karte('stern', tx(e.querySelector('h3')), tx(e.querySelector('p'))); k.c.shift(); k.s.br = r; return k; }); }
    else if (b.type === 'gal') { n.c[0].c[0].tx = tx(texte[0]); n.c[0].c[1].c = [...q.querySelectorAll('.ph')].map((e) => { const z = bild(e); z.s.ar = '1/1'; return z; }); }
    else {
      texte.forEach((e, i) => { if (ziele[i]) { ziele[i].tx = tx(e); if (e.tagName === 'A') ziele[i].href = okLink(e.getAttribute('href') === '#' ? '' : e.getAttribute('href')); } });
      const weg = new Set(ziele.slice(texte.length)); const siebe = (l) => l.filter((x) => { if (x.c) x.c = siebe(x.c); return !weg.has(x); }); n.c = siebe(n.c);
      const ph = q.querySelector('.ph'), erst = (l) => { for (let i = 0; i < l.length; i++) { if (l[i].k === 'img') { const z = bild(ph); z.s = { ...l[i].s, br: r }; l[i] = z; return true; } if (l[i].c && erst(l[i].c)) return true; } return false; }; if (ph) erst(n.c);
      if (b.type === 'duo' && b.um) n.c[0].c.reverse();
    }
    const ton = [{}, { bg: '$soft' }, { bg: '$ink', co: '$bg' }, { bg: '$ac', co: '$on' }][b.tone || 0]; if (b.type !== 'ruf') Object.assign(n.s, { bg: '', co: '' }, ton);
    return n;
  });
  return d;
}

/* ---------- Fertige Webseite ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const slug = (s) => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'seite';
function dateien(d) { const da = new Set(), m = {}; d.seiten.forEach((s, i) => { let n = i ? slug(s.name) : 'index', k = n, z = 2; while (da.has(k)) k = n + '-' + z++; da.add(k); m[s.id] = k + '.html'; }); return m; }
const vars = (d) => `--bg:${d.farben.bg};--ink:${d.farben.ink};--ac:${d.farben.ac};--soft:${d.farben.soft};--on:${d.farben.on};--eigen:'Eigene',${FONTS.klar[1].replace(/"/g, "'")};--font:${d.font === 'eigen' ? 'var(--eigen)' : FONTS[d.font][1].replace(/"/g, "'")}`;
const schrift = (d) => (d.schrift ? `@font-face{font-family:'Eigene';src:url(${d.schrift.src});font-display:swap}` : '');
const klassen = (n) => [n.hov ? 'hv hv-' + n.hov : '', n.an ? 'an an-' + n.an : ''].filter(Boolean).join(' ');
const tagVon = (n, i, l) => (n.k === 'text' ? (n.href && n.tag !== 'a' ? 'a' : n.tag || 'p') : n.href ? 'a' : n.sek ? (i === 0 && /kopf/i.test(n.name) ? 'header' : i === l - 1 && /fu(ß|ss)/i.test(n.name) ? 'footer' : 'section') : 'div');
function html(d, s) {
  const D = dateien(d), st = [[], [], []], text = (c) => Object.entries(c).map(([k, v]) => k + ':' + String(v).replace(/[<>{};]/g, '')).join(';');
  const ziel = (h) => { h = okLink(h); return h.startsWith('seite:') ? D[h.slice(6)] || '#' : h || '#'; };
  const bau = (n, i, l, E, root) => {
    const c = [0, 1, 2].map((b) => css(n, b, E && E[b], root)), kl = ('e' + n.id + ' ' + klassen(n)).trim(), sel = '.w .e' + n.id;
    st[0].push(`${sel}{${text(c[0])}}`);
    [1, 2].forEach((b) => { const v = c[b - 1], u = {}; for (const k in c[b]) if (c[b][k] !== v[k]) u[k] = c[b][k]; for (const k in v) if (!(k in c[b])) u[k] = 'unset'; if (Object.keys(u).length) st[b].push(`${sel}{${text(u)}}`); });
    const a = n.href ? ` href="${esc(ziel(n.href))}"${n.tab ? ' target="_blank" rel="noopener"' : ''}` : '', t = tagVon(n, i, l);
    if (n.k === 'text') return `<${t} class="${kl}"${a}>${esc(n.tx).replace(/\n/g, '<br>')}</${t}>`;
    if (n.k === 'icon') return n.href ? `<a class="${kl}"${a}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n.ic]}</svg></a>` : `<svg class="${kl}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n.ic]}</svg>`;
    if (n.k === 'img') { const q = d.bilder[n.src], im = q ? `<img class="${kl}" src="${q}" alt="${esc(n.alt)}"${root ? '' : ' loading="lazy"'}>` : `<div class="${kl}"></div>`; return n.href ? `<a${a} style="display:contents">${im}</a>` : im; }
    const S = [0, 1, 2].map((b) => eff(n, b));
    return `<${t} class="${kl}"${a}>\n${n.c.map((x, j) => bau(x, j, n.c.length, S)).join('\n')}\n</${t}>`;
  };
  const body = s.c.map((n, i) => bau(n, i, s.c.length, null, true)).join('\n');
  // Jede Ansicht liegt in einer eigenen Ebene, so überschreibt das Handy sauber den Computer
  return `<!DOCTYPE html>\n<html lang="de">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(s.titel || (d.seiten[0] === s ? d.name : s.name + ' – ' + d.name))}</title>\n${s.text ? `<meta name="description" content="${esc(s.text)}">\n` : ''}<style>\n${schrift(d)}body{margin:0}.w{min-height:100vh;${vars(d)}}\n@layer basis,computer,tablet,handy,effekte;\n@layer basis{${BASIS}}\n@layer computer{${st[0].join('\n')}}\n@media(max-width:900px){@layer tablet{${st[1].join('\n')}}}\n@media(max-width:600px){@layer handy{${st[2].join('\n')}}}\n@layer effekte{${BASIS.split('\n').slice(2).join('\n')}}\n${ANIM}\n</style>\n</head>\n<body>\n<div class="w">\n${body}\n</div>\n</body>\n</html>\n`;
}
// Mehrere Seiten kommen als ZIP (ungepackt, dafür ohne fremde Bibliothek)
function zip(l) {
  const tab = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = (b) => { let c = ~0; for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const enc = new TextEncoder(), teile = [], ende = []; let pos = 0;
  for (const [name, inhalt] of l) {
    const n = enc.encode(name), b = enc.encode(inhalt), k = new DataView(new ArrayBuffer(26)); k.setUint16(0, 20, true); k.setUint16(2, 0x800, true); k.setUint16(8, 0x5c21, true); k.setUint32(10, crc(b), true); k.setUint32(14, b.length, true); k.setUint32(18, b.length, true); k.setUint16(22, n.length, true);
    const kopf = new Uint8Array(k.buffer); teile.push(new Uint8Array([80, 75, 3, 4]), kopf, n, b);
    const z = new DataView(new ArrayBuffer(14)); z.setUint32(10, pos, true); ende.push(new Uint8Array([80, 75, 1, 2, 20, 0]), kopf.slice(0, 24), new Uint8Array(2), new Uint8Array(z.buffer), n); pos += 30 + n.length + b.length;
  }
  const gr = ende.reduce((a, x) => a + x.length, 0), s = new DataView(new ArrayBuffer(22)); s.setUint32(0, 0x06054b50, true); s.setUint16(8, l.length, true); s.setUint16(10, l.length, true); s.setUint32(12, gr, true); s.setUint32(16, pos, true);
  return new Blob([...teile, ...ende, new Uint8Array(s.buffer)], { type: 'application/zip' });
}

window.Kern = { slug, uid, FARBEN, THEMES, FONTS, ICONS, SEKTIONEN, ELEMENTE, VORLAGEN, BASIS, ANIM, thema, farbe, eff, css, klassen, tagVon, neu, seite, box, putz, pruef, ausAlt, okLink, okBild, dateien, vars, schrift, html, zip, esc };
})();
