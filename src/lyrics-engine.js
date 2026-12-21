// DashOS – lebendige Lyrics
// Wort für Wort mitsingen, Zeilen rutschen wie eine Welle nach, Punkte atmen in Pausen.
(function () {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Zeilen vorbereiten: Wort-Zeiten schätzen + Pausen einfügen
  function prepare(raw, tempo = 1) {
    const src = (raw || []).filter((l) => l && typeof l.t === 'number');
    const out = [];
    if (src.length && src[0].t > 5) out.push({ t: 0, end: src[0].t - 0.3, dots: true });
    src.forEach((l, i) => {
      const next = i + 1 < src.length ? src[i + 1].t : l.t + 8;
      const text = (l.text || '').trim();
      // Echte Zeiten pro Wort aus der Datenbank: genau so übernehmen
      if (l.words && l.words.length && text) {
        const wt = l.words.map((w) => {
          const letters = (w.w || '').replace(/[^\p{L}\p{N}]/gu, '').length || 1;
          const d = w.e - w.s;
          // wirklich gehalten: lang im Verhältnis zur Wortlänge
          return { w: w.w, s: w.s, e: w.e, raw: true, held: d > 0.85 && d / letters > 0.22 };
        });
        const end = l.end || wt[wt.length - 1].e;
        out.push({ t: l.t, end, words: wt, real: true });
        if (next - end > 5.5) out.push({ t: end + 0.4, end: next - 0.3, dots: true });
        return;
      }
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
        wt.forEach((w) => { if (w.e - w.s > 0.9) w.held = true; });
        if (wt.length) { out.push({ t: l.t, end: wt[wt.length - 1].e, words: wt }); return; }
      }
      const words = text.split(/\s+/);
      const room = next - l.t;
      // Gesungenes Tempo: pro Wort eine kurze Grundzeit + etwas pro Buchstabe
      const stretched = words.map(() => false); // ohne echte Wort-Zeiten wird nicht geraten
      const wordDur = words.map((w, k) => (0.16 + w.replace(/[^\p{L}\p{N}]/gu, '').length * 0.045) * (stretched[k] ? 2.2 : 1));
      const natural = wordDur.reduce((a, b) => a + b, 0) + 0.2;
      const sing = Math.max(0.3, Math.min(room * 0.95, natural / tempo));
      const end = l.t + sing;
      const total = wordDur.reduce((a, b) => a + b, 0);
      let acc = l.t;
      const wt = words.map((w, k) => {
        const d = (sing * wordDur[k]) / total;
        const r = { w, s: acc, e: acc + d, held: stretched[k] };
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
    let offset = 0;
    let tempo = 1;
    let raw = null;

    function set(lyrics) {
      raw = lyrics;
      lines = prepare(lyrics && lyrics.lines, tempo);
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
            if (!w.raw && k < l.words.length - 1) el.appendChild(document.createTextNode(' '));
          });
        }
        if (opts.onSeek) el.addEventListener('click', () => opts.onSeek(l.t));
        track.appendChild(el);
        els.push(el);
      });
      layout();
    }

    // Zeit glätten: kleine Abweichungen von Windows ignorieren, nur echte Sprünge übernehmen
    function setTime(t, isPlaying) {
      t = t || 0;
      const cur = time + (playing ? (performance.now() - at) / 1000 : 0);
      const drift = t - cur;
      if (playing && isPlaying && Math.abs(drift) < 0.45) {
        // sanft nachziehen statt springen
        time = cur + drift * 0.15; at = performance.now();
        return;
      }
      time = t; playing = !!isPlaying; at = performance.now();
    }

    function now() { return time + (playing ? (performance.now() - at) / 1000 : 0) + 0.1 + offset; }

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
        el.style.transitionDelay = `${clamp(dist, 0, 6) * 30}ms`;
        el.style.transform = `translateY(${-y}px)`;
        el.classList.toggle('lx-on', i === active);
        el.classList.toggle('lx-past', i < active);
        el.classList.toggle('lx-near', Math.abs(dist) === 1);
        el.style.setProperty('--d', Math.min(4, Math.abs(dist)));
      });
    }

    function frame() {
      if (els.length) {
        const t = now();
        let idx = -1;
        for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) idx = i; else break; }
        // nicht hin und her springen: rückwärts nur bei echtem Zurückspulen
        if (idx !== active && !(idx === active - 1 && lines[active] && t > lines[active].t - 0.6)) { active = idx; layout(); }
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

    return { set, setTime, layout, setOffset(o) { offset = +o || 0; active = -2; },
      setTempo(x) { x = +x || 1; if (x === tempo) return; tempo = x; if (raw) set(raw); }, get count() { return els.length; } };
  }

  window.LyricsEngine = { create };
})();
