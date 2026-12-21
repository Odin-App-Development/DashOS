// DashOS – lebendige Lyrics
// Wort für Wort mitsingen, Zeilen rutschen wie eine Welle nach, Punkte atmen in Pausen.
(function () {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Zeilen vorbereiten: Wort-Zeiten schätzen + Pausen einfügen
  function prepare(raw) {
    const src = (raw || []).filter((l) => l && typeof l.t === 'number');
    const out = [];
    if (src.length && src[0].t > 5) out.push({ t: 0, end: src[0].t - 0.3, dots: true });
    src.forEach((l, i) => {
      const next = i + 1 < src.length ? src[i + 1].t : l.t + 8;
      const text = (l.text || '').trim();
      if (!text || /^[♪♫\s.…]+$/.test(text)) {
        out.push({ t: l.t, end: next - 0.3, dots: true });
        return;
      }
      // Erweiterte LRC-Zeiten pro Wort: <00:12.34>Wort
      if (/<\d+:\d+(?:\.\d+)?>/.test(text)) {
        const parts = [...text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)/g)];
        const wt = [];
        parts.forEach((m, k) => {
          const s0 = +m[1] * 60 + +m[2];
          const nx = k + 1 < parts.length ? +parts[k + 1][1] * 60 + +parts[k + 1][2] : Math.min(next, s0 + 1.5);
          m[3].trim().split(/\s+/).filter(Boolean).forEach((w, j, arr) => {
            const d = (nx - s0) / arr.length;
            wt.push({ w, s: s0 + j * d, e: s0 + (j + 1) * d });
          });
        });
        wt.forEach((w) => { if (w.e - w.s > 0.9 || /(\p{L})\1\1/u.test(w.w)) w.held = true; });
        if (wt.length) { out.push({ t: l.t, end: wt[wt.length - 1].e, words: wt }); return; }
      }
      const natural = text.length * 0.075 + 1.3;
      const room = next - l.t;
      const words = text.split(/\s+/);
      // Lang gezogene Wörter: Buchstaben-Wiederholung (ooooh) oder viel Luft bis zur nächsten Zeile
      const stretched = words.map((w) => /(\p{L})\1\1/u.test(w));
      const extra = Math.max(0, Math.min(room - 0.4, natural + 4) - natural);
      const holdLast = extra > 0.9;
      const sing = Math.min(room - 0.2, natural + (holdLast ? Math.min(extra, 4) : 0));
      const end = l.t + Math.max(0.6, sing);
      const weights = words.map((w, k) => (w.length + 1.5) * (stretched[k] ? 2.4 : 1));
      if (holdLast) {
        const base = weights.reduce((a, b) => a + b, 0);
        weights[weights.length - 1] += base * (Math.min(extra, 4) / natural);
      }
      const total = weights.reduce((a, b) => a + b, 0);
      let acc = l.t;
      const wt = words.map((w, k) => {
        const d = ((end - l.t) * weights[k]) / total;
        const r = { w, s: acc, e: acc + d, held: stretched[k] || (holdLast && k === words.length - 1) };
        acc += d;
        return r;
      });
      out.push({ t: l.t, end, words: wt });
      if (next - end > 5.5) out.push({ t: end + 0.4, end: next - 0.3, dots: true });
    });
    return out;
  }

  function create(root, opts = {}) {
    const center = opts.center ?? 0.4;
    const track = document.createElement('div');
    track.className = 'lx-track';
    root.innerHTML = '';
    root.appendChild(track);

    let lines = [];
    let els = [];
    let active = -2;
    let time = 0, playing = false, at = performance.now();
    let msg = '';

    function set(lyrics) {
      lines = prepare(lyrics && lyrics.lines);
      track.innerHTML = '';
      els = [];
      active = -2;
      if (!lines.length) {
        msg = lyrics && lyrics.loading ? 'Lyrics werden gesucht …' : (opts.emptyText || 'Keine Lyrics');
        const e = document.createElement('div');
        e.className = 'lx-empty';
        e.textContent = msg;
        track.appendChild(e);
        return;
      }
      lines.forEach((l, i) => {
        const el = document.createElement('div');
        el.className = 'lx-line' + (l.dots ? ' lx-dots' : '');
        if (l.dots) {
          el.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
        } else {
          l.words.forEach((w, k) => {
            const s = document.createElement('span');
            s.className = 'lx-w' + (w.held ? ' held' : '') +
              (/[!]$/.test(w.w) ? ' shout' : '') + (/\?$/.test(w.w) ? ' ask' : '') +
              (w.w.length > 1 && w.w === w.w.toUpperCase() && /\p{L}/u.test(w.w) ? ' loud' : '');
            s.textContent = w.w;
            s._orig = w.w;
            el.appendChild(s);
            if (k < l.words.length - 1) el.appendChild(document.createTextNode(' '));
          });
        }
        if (opts.onSeek) el.addEventListener('click', () => opts.onSeek(l.t));
        track.appendChild(el);
        els.push(el);
      });
      layout();
    }

    function setTime(t, isPlaying) { time = t || 0; playing = !!isPlaying; at = performance.now(); }

    function now() { return time + (playing ? (performance.now() - at) / 1000 : 0) + 0.15; }

    // Gehaltene Wörter: der Vokal wächst mit (Plan -> Plaaaan)
    function stretch(span, w, p) {
      const m = w.w.match(/[aeiouäöüyAEIOUÄÖÜY]/);
      if (!m) return;
      const vi = m.index;
      const max = clamp(Math.round((w.e - w.s) * 2), 2, 7);
      const h = clamp((p - 0.35) / 0.65, 0, 1); // erst normal, dann dehnen
      span.style.setProperty('--h', h.toFixed(3));
      const n = Math.round(h * max);
      if (span._n === n) return;
      span._n = n;
      const ch = w.w[vi].toLowerCase();
      span.textContent = w.w.slice(0, vi + 1) + ch.repeat(n) + w.w.slice(vi + 1);
    }
    function unstretch(el) {
      el.querySelectorAll('.lx-w.held').forEach((sp) => { if (sp._n) { sp._n = 0; sp.textContent = sp._orig; } });
    }

    // Welle: jede Zeile bewegt sich mit kleiner Verzögerung
    function layout() {
      if (!els.length) return;
      const idx = Math.max(0, active);
      const box = root.clientHeight;
      const target = els[idx];
      const y = target.offsetTop + target.offsetHeight / 2 - box * center;
      els.forEach((el, i) => {
        const dist = i - idx;
        el.style.transitionDelay = `${clamp(dist, -2, 6) * 45 + 0}ms`;
        el.style.transform = `translateY(${-y}px)`;
        el.classList.toggle('lx-on', i === active);
        el.classList.toggle('lx-past', i < active);
        el.classList.toggle('lx-near', Math.abs(dist) === 1);
        el.style.setProperty('--d', Math.min(4, Math.abs(dist)));
        if (i !== active && Math.abs(dist) <= 2) unstretch(el);
      });
    }

    function frame() {
      if (els.length) {
        const t = now();
        let idx = -1;
        for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) idx = i; else break; }
        if (idx !== active) { active = idx; layout(); }
        const l = lines[active];
        const el = els[active];
        if (l && el) {
          if (l.dots) {
            const p = clamp((t - l.t) / Math.max(0.5, l.end - l.t), 0, 1);
            el.style.setProperty('--p', p.toFixed(3));
            el.classList.toggle('lx-ending', p > 0.85);
          } else {
            const spans = el.querySelectorAll('.lx-w');
            l.words.forEach((w, k) => {
              const p = clamp((t - w.s) / Math.max(0.12, w.e - w.s), 0, 1);
              spans[k].style.setProperty('--p', p.toFixed(3));
              if (w.held) stretch(spans[k], w, p);
              spans[k].classList.toggle('sung', p >= 1);
              spans[k].classList.toggle('singing', p > 0 && p < 1);
            });
          }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.addEventListener('resize', layout);

    return { set, setTime, layout, get count() { return els.length; } };
  }

  window.LyricsEngine = { create };
})();
