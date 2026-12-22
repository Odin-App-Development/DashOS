// DashOS – Lyrics (Neubau)
// Wort-genaue Songs: jedes Wort füllt sich im Takt, gehaltene Wörter ziehen sich auseinander.
// Zeilen-genaue Songs: die ganze Zeile leuchtet auf – nichts wird geraten.
(function () {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const letters = (w) => (w || '').replace(/[^\p{L}\p{N}]/gu, '').length || 1;

  function prepare(raw) {
    const src = (raw || []).filter((l) => l && typeof l.t === 'number').sort((a, b) => a.t - b.t);
    const out = [];
    if (src.length && src[0].t > 4) out.push({ t: 0, end: src[0].t - 0.2, dots: true });
    src.forEach((l, i) => {
      const next = i + 1 < src.length ? src[i + 1].t : l.t + 6;
      const text = (l.text || '').trim();
      if (!text || /^[♪♫\s.…]+$/.test(text)) { out.push({ t: l.t, end: next - 0.2, dots: true }); return; }

      if (l.words && l.words.length) {
        const words = l.words.map((w) => {
          const d = w.e - w.s;
          return { w: w.w, s: w.s, e: w.e, held: d > 0.7 && d / letters(w.w) > 0.2 };
        });
        const end = Math.max(l.end || 0, words[words.length - 1].e);
        out.push({ t: l.t, end, words, word: true });
        if (next - end > 5) out.push({ t: end + 0.3, end: next - 0.2, dots: true });
      } else {
        // Nur Zeilen-Zeiten: Wörter füllen sich gleichmäßig über die Zeile (ruhig, ohne Dehnen)
        const ws = text.split(/\s+/);
        const sing = Math.max(0.8, Math.min(next - l.t - 0.2, ws.length * 0.5 + 0.6));
        const weights = ws.map((w) => letters(w) + 2);
        const total = weights.reduce((a, b) => a + b, 0);
        let acc = l.t;
        const words = ws.map((w, k) => {
          const d = (sing * weights[k]) / total;
          const r = { w: w + (k < ws.length - 1 ? ' ' : ''), s: acc, e: acc + d, held: false };
          acc += d;
          return r;
        });
        out.push({ t: l.t, end: l.t + sing, words, word: true, est: true });
      }
    });
    return out;
  }

  function create(root, opts = {}) {
    const center = opts.center ?? 0.4;
    const track = document.createElement('div');
    track.className = 'lx-track';
    root.classList.add('lx-root');
    root.innerHTML = '';
    root.appendChild(track);

    let lines = [], els = [], active = -2;
    let time = 0, playing = false, at = performance.now();
    let offset = 0;
    let raf = 0, paused = false;

    function set(lyrics) {
      lines = prepare(lyrics && lyrics.lines);
      track.innerHTML = '';
      els = [];
      active = -2;
      track.style.transform = 'translate3d(0,0,0)';
      root.classList.remove('lx-plainmode');
      if (!lines.length) {
        const plain = lyrics && !lyrics.loading && typeof lyrics.plain === 'string' ? lyrics.plain.trim() : '';
        if (plain) {
          // Text ohne Zeiten: ruhig zum Mitlesen, scrollbar
          root.classList.add('lx-plainmode');
          const e = document.createElement('div');
          e.className = 'lx-plain';
          e.textContent = plain;
          track.appendChild(e);
          return;
        }
        const e = document.createElement('div');
        e.className = 'lx-empty';
        e.textContent = lyrics && lyrics.loading ? 'Lyrics werden gesucht …' : (opts.emptyText || 'Keine Lyrics');
        track.appendChild(e);
        return;
      }
      lines.forEach((l) => {
        const el = document.createElement('div');
        el.className = 'lx-line' + (l.dots ? ' lx-dots' : '') + (l.word ? ' lx-word' : '');
        if (l.dots) {
          el.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
        } else if (l.word) {
          l.words.forEach((w) => {
            const s = document.createElement('span');
            s.className = 'lx-w' + (w.held ? ' held' : '');
            if (w.held) {
              // gehaltene Wörter: jeder Buchstabe einzeln, damit sie auseinanderrücken können
              const chars = [...w.w.replace(/\s+$/, '')];
              const trail = w.w.slice(chars.join('').length);
              w.lts = chars.map((c, i) => {
                const lt = document.createElement('span');
                lt.className = 'lt';
                lt.textContent = c;
                lt.style.setProperty('--i', i);
                s.appendChild(lt);
                return lt;
              });
              s.style.setProperty('--n', Math.max(0, chars.length - 1));
              if (trail) s.appendChild(document.createTextNode(trail));
            } else {
              s.textContent = w.w;
            }
            el.appendChild(s);
            w.el = s;
          });
        } else {
          el.textContent = l.text;
        }
        if (opts.onSeek) el.addEventListener('click', () => opts.onSeek(l.t));
        track.appendChild(el);
        els.push(el);
      });
      reserve();
      layout();
      kick();
    }

    function reserve() { /* Platz wird per CSS reserviert */ }

    // Zeit glätten: kleine Abweichungen weich nachziehen, echte Sprünge sofort übernehmen
    function setTime(t, isPlaying) {
      t = t || 0;
      const cur = time + (playing ? (performance.now() - at) / 1000 : 0);
      if (playing && isPlaying && Math.abs(t - cur) < 0.5) time = cur + (t - cur) * 0.25;
      else time = t;
      playing = !!isPlaying;
      at = performance.now();
    }
    const now = () => time + (playing ? (performance.now() - at) / 1000 : 0) + offset;

    function layout() {
      if (!els.length) return;
      const idx = Math.max(0, active);
      const target = els[idx];
      const y = target.offsetTop + target.offsetHeight / 2 - root.clientHeight * center;
      track.style.transform = `translate3d(0, ${-Math.round(y)}px, 0)`;
      els.forEach((el, i) => {
        el.classList.toggle('lx-on', i === active);
        if (i !== active && el.style.getPropertyValue('--sx')) el.style.removeProperty('--sx');
        el.classList.toggle('lx-past', i < active);
        el.style.setProperty('--d', Math.min(4, Math.abs(i - idx)));
      });
    }

    // Lange Zeilen (S/XL sind einzeilig): mitwandern, damit das gesungene Wort sichtbar bleibt
    function follow(el, l, t) {
      const over = el.scrollWidth - root.clientWidth;
      if (over <= 4) { if (el.style.getPropertyValue('--sx')) el.style.removeProperty('--sx'); return; }
      let x;
      if (l.word) {
        let cur = l.words[0];
        for (const w of l.words) if (w.s <= t) cur = w;
        x = cur.el.offsetLeft + cur.el.offsetWidth / 2 - root.clientWidth / 2;
      } else {
        const p = clamp((t - l.t) / Math.max(1, (l.end || l.t + 4) - l.t), 0, 1);
        x = p * over;
      }
      el.style.setProperty('--sx', -Math.round(clamp(x, 0, over)) + 'px');
    }

    function kick() { if (!raf && !paused && els.length) raf = requestAnimationFrame(frame); }

    function frame() {
      raf = 0;
      if (paused || !els.length) return; // nichts zu tun: Schleife ruht
      {
        const t = now();
        let idx = -1;
        for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) idx = i; else break; }
        // kein Zurückspringen durch kleine Zeit-Wackler
        const back = idx < active && lines[active] && t > lines[active].t - 0.8;
        if (idx !== active && !back) { active = idx; layout(); }

        const l = lines[active], el = els[active];
        if (l && el) {
          if (l.dots) {
            const p = clamp((t - l.t) / Math.max(0.5, l.end - l.t), 0, 1);
            el.style.setProperty('--p', p.toFixed(3));
            el.classList.toggle('lx-ending', p > 0.85);
          } else if (l.word) {
            for (const w of l.words) {
              const p = clamp((t - w.s) / Math.max(0.08, w.e - w.s), 0, 1);
              w.el.style.setProperty('--p', p.toFixed(3));
              w.el.classList.toggle('on', p > 0);
              w.el.classList.toggle('done', p >= 1);
              if (w.held) {
                // erst normal singen, dann beim Halten auseinanderziehen
                const h = clamp((t - w.s - 0.3) / Math.max(0.2, w.e - w.s - 0.3), 0, 1);
                const ease = p >= 1 ? 0 : 1 - Math.pow(1 - h, 2);
                w.el.style.setProperty('--h', ease.toFixed(3));
                const n = w.lts.length;
                w.lts.forEach((lt, i) => lt.style.setProperty('--q', clamp(p * n - i, 0, 1).toFixed(2)));
              }
            }
          }
          if (opts.follow && !l.dots) follow(el, l, t);
        }
      }
      raf = requestAnimationFrame(frame);
    }
    kick();
    window.addEventListener('resize', () => { reserve(); layout(); });

    return {
      set, setTime, layout,
      pause() { paused = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
      resume() { paused = false; kick(); },
      relayout() { reserve(); layout(); },
      setOffset(o) { offset = +o || 0; },
      // Musik-Energie: e = Lautstärke, b = Bass, k = Kick
      setEnergy(lv) {
        if (!lv) return;
        root.style.setProperty('--e', lv.e);
        root.style.setProperty('--b', lv.b);
        if (lv.k) {
          const el = els[active];
          if (el) { el.classList.remove('kick'); void el.offsetWidth; el.classList.add('kick'); }
          root.classList.remove('beat'); void root.offsetWidth; root.classList.add('beat');
        }
      },
      setTempo() { /* nicht mehr nötig: es wird nichts mehr geschätzt */ }
    };
  }

  window.LyricsEngine = { create };
})();
