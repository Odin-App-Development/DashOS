// DashOS – Wetter (Open-Meteo, ohne Schlüssel) und Lyrics (LRCLIB, ohne Schlüssel)

const UA = { 'User-Agent': 'DashOS (https://github.com/Odin-App-Development/DashOS)' };

async function json(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/* ---------- Wetter ---------- */

const CODES = {
  0: ['Klar', 'sun'], 1: ['Fast klar', 'sun'], 2: ['Teils bewölkt', 'cloudsun'], 3: ['Bewölkt', 'cloud'],
  45: ['Nebel', 'fog'], 48: ['Nebel', 'fog'],
  51: ['Nieselregen', 'rain'], 53: ['Nieselregen', 'rain'], 55: ['Nieselregen', 'rain'],
  56: ['Gefrierender Niesel', 'rain'], 57: ['Gefrierender Niesel', 'rain'],
  61: ['Leichter Regen', 'rain'], 63: ['Regen', 'rain'], 65: ['Starker Regen', 'rain'],
  66: ['Eisregen', 'rain'], 67: ['Eisregen', 'rain'],
  71: ['Leichter Schnee', 'snow'], 73: ['Schnee', 'snow'], 75: ['Starker Schnee', 'snow'], 77: ['Schneegriesel', 'snow'],
  80: ['Schauer', 'rain'], 81: ['Schauer', 'rain'], 82: ['Starke Schauer', 'rain'],
  85: ['Schneeschauer', 'snow'], 86: ['Schneeschauer', 'snow'],
  95: ['Gewitter', 'storm'], 96: ['Gewitter', 'storm'], 99: ['Gewitter', 'storm']
};

async function locate(city) {
  if (city && city.trim()) {
    const g = await json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.trim())}&count=1&language=de`);
    if (g.results && g.results.length) {
      const r = g.results[0];
      return { lat: r.latitude, lon: r.longitude, name: r.name };
    }
  }
  const ip = await json('https://ipapi.co/json/');
  return { lat: ip.latitude, lon: ip.longitude, name: ip.city };
}

async function getWeather(city) {
  const loc = await locate(city);
  const w = await json(
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    '&current=temperature_2m,weather_code,is_day,apparent_temperature,wind_speed_10m' +
    '&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=4&timezone=auto'
  );
  const code = w.current.weather_code;
  const [text, icon] = CODES[code] || ['Wetter', 'cloud'];
  return {
    place: loc.name,
    lat: loc.lat,
    lon: loc.lon,
    temp: Math.round(w.current.temperature_2m),
    feels: Math.round(w.current.apparent_temperature),
    wind: Math.round(w.current.wind_speed_10m),
    text,
    icon: icon === 'sun' && !w.current.is_day ? 'moon' : icon,
    days: w.daily.time.slice(1, 4).map((d, i) => ({
      day: new Date(d).toLocaleDateString('de-DE', { weekday: 'short' }),
      max: Math.round(w.daily.temperature_2m_max[i + 1]),
      min: Math.round(w.daily.temperature_2m_min[i + 1]),
      icon: (CODES[w.daily.weather_code[i + 1]] || ['', 'cloud'])[1]
    }))
  };
}

/* ---------- Lyrics ---------- */

function parseLrc(lrc) {
  const lines = [];
  for (const raw of (lrc || '').split('\n')) {
    // eine Zeile kann mehrere Zeitmarken haben: [00:12.00][01:30.00]Text
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim();
    for (const m of stamps) lines.push({ t: +m[1] * 60 + +m[2], text });
  }
  return lines.sort((a, b) => a.t - b.t);
}

// LRCMux: sammelt viele Quellen und liefert oft echte Zeiten pro Wort
async function getLrcmux(artist, title, duration) {
  const q = new URLSearchParams({ title, level: 'word', format: 'json' });
  if (artist) q.set('artist', artist);
  if (duration) q.set('duration', String(Math.round(duration)));
  const r = await json(`https://api.lrcmux.dev/get?${q}`);
  if (!r || !r.lines || !r.lines.length || !r.meta || r.meta.level === 'none') return null;
  const lines = r.lines
    .filter((l) => typeof l.start === 'number')
    .map((l) => ({
      t: l.start / 1000,
      end: typeof l.end === 'number' ? l.end / 1000 : undefined,
      text: l.text || '',
      words: (l.words || []).map((w) => ({ w: w.text, s: w.start / 1000, e: w.end / 1000 }))
    }));
  if (!lines.length) return null;
  const cover = r.track && r.track.cover ? (r.track.cover.big || r.track.cover.medium || '') : '';
  return { lines, plain: '', level: r.meta.level, source: r.meta.source ? r.meta.source.name : 'LRCMux', cover };
}

async function getLyrics(artist, title, duration) {
  if (!title) return null;
  try {
    const mux = await getLrcmux(artist, title, duration);
    if (mux) return mux;
  } catch (e) { /* weiter mit LRCLIB */ }
  let hit = null;
  if (artist) {
    try {
      const q = `artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}` +
        (duration ? `&duration=${Math.round(duration)}` : '');
      hit = await json(`https://lrclib.net/api/get?${q}`);
    } catch (e) { hit = null; }
  }
  if (!hit || !hit.syncedLyrics) {
    let list = [];
    try {
      const q = artist ? `track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}` : `q=${encodeURIComponent(title)}`;
      list = await json(`https://lrclib.net/api/search?${q}`);
    } catch (e) { list = []; }
    if (!list || !list.length) {
      try { list = await json(`https://lrclib.net/api/search?q=${encodeURIComponent(`${artist || ''} ${title}`.trim())}`); } catch (e) { list = []; }
    }
    const synced = (list || []).filter((x) => x.syncedLyrics);
    // Version wählen, deren Länge am besten zum Song passt – zu weit daneben heißt: falsche Version
    if (duration && synced.length) synced.sort((a, b) => Math.abs(a.duration - duration) - Math.abs(b.duration - duration));
    const pick = synced[0];
    if (pick && (!duration || !pick.duration || Math.abs(pick.duration - duration) < 8)) hit = pick;
    else if (!hit) hit = (list || []).find((x) => x.plainLyrics) || null;
  }
  if (!hit) return null;
  const synced = hit.syncedLyrics && (!duration || !hit.duration || Math.abs(hit.duration - duration) < 8);
  return { lines: synced ? parseLrc(hit.syncedLyrics) : [], plain: hit.plainLyrics || '', level: synced ? 'line' : '', source: 'LRCLIB' };
}

/* ---------- Cover (iTunes-Suche, ohne Schlüssel) ---------- */

async function getCover(artist, title) {
  if (!title) return '';
  const term = `${artist || ''} ${title}`.trim();
  const r = await json(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5&country=DE`);
  const list = (r && r.results) || [];
  const low = (x) => (x || '').toLowerCase();
  const norm = (x) => low(x).replace(/[^\p{L}\p{N}]/gu, '');
  const t = norm(title).slice(0, 14);
  const a = norm((artist || '').split(/[,&]| feat| x /i)[0]);
  // nur ein Cover nehmen, das wirklich zum Titel passt – lieber keins als ein falsches
  const best = list.find((x) => norm(x.trackName).includes(t) && (!a || norm(x.artistName).includes(a.slice(0, 10))))
    || (a ? null : list.find((x) => norm(x.trackName).includes(t)));
  if (!best || !best.artworkUrl100) return '';
  return best.artworkUrl100.replace('100x100bb', '600x600bb');
}

module.exports = { getWeather, getLyrics, getCover };
