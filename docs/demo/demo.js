// Echte Neuer-Tab-Seite von DashOS als Vorschau: Eingaben gehen an die Webseite, nicht ins Netz
const tell = (type, text) => parent.postMessage({ dashos: type, text }, location.origin);
window.nt = {
  data: async () => ({ name: '', tiles: [['https://www.youtube.com/', 'YouTube'], ['https://claude.ai/', 'Claude'], ['https://de.wikipedia.org/', 'Wikipedia'], ['https://www.netflix.com/', 'Netflix'], ['https://www.tiktok.com/', 'TikTok'], ['https://www.roblox.com/', 'Roblox']].map(([url, title]) => ({ url, title })), artifacts: [], recent: [], music: null, weather: null, engine: 'google' }),
  go: (t) => tell('go', t), open: (u) => tell('open', u), claude: (t) => tell('claude', t), removeTile() {}
};
