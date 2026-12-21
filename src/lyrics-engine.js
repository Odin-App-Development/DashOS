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
      const sing = Math.min(next - l.t, text.length * 0.075 + 1.3);
      const end = l.t + Math.max(0.6, sing);
      // Wörter bekommen Zeit nach ihrer Länge
      const words = text.split(/\s+/);
      const weights = words.map((w) => w.length + 1.5);
      const total = weights.reduce((a, b) => a + b, 0);
      let acc = l.t;
      const wt = words.map((w, k) => {
        const d = ((end - l.t) * weights[k]) / total;
        const r = { w, s: acc, e: acc + d };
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
            s.className = 'lx-w';
            s.textContent = w.w;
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
