// Neuer Tab: unsere Kreise, und der Stern geht mit der Uhrzeit. Vormittags steigt er links, nachmittags sinkt er rechts
(() => {
  const c = document.getElementById('himmel'); if (new URLSearchParams(location.search).has('privat')) { c.remove(); return; }
  const ort = () => { const q = new URLSearchParams(location.search).get('uhr'), d = new Date(), h = q ? +q : d.getHours() + d.getMinutes() / 60; return h < 12 ? Math.PI - .62 + h / 12 * 1.24 : -.62 + (h - 12) / 12 * 1.24; };
  const f = Fluss(c, { w: ort(), y: .47, wellen: .1, gr: 30 }); setInterval(() => { if (!document.hidden) f.setz({ w: ort() }); }, 60000);
})();
