// Der Film zum Update. Bei jeder neuen Version hier die Szenen austauschen und FILM in main.js hochsetzen.
// n: großes Wort, t: ein Satz dazu, b: Bild im kleinen Browser (siehe BILD in film.js), tun: was „Ausprobieren“ öffnet
window.FILM = {
  version: '1.2', titel: 'Aufgetaucht.',
  szenen: [
    { n: 'Dashboard', t: 'Komplett neu, im Stil unserer Webseite: Deine Programme schwimmen auf dem Meer.', b: 'dash', tun: 't:dash' },
    { n: 'Sparsam', t: 'Browser zu heißt jetzt Speicher frei. Und beim Zocken schlafen deine Tabs im Hintergrund.', b: 'spar', tun: 't:dash' },
    { n: 'Google', t: 'Alles, was Google zeigt, jetzt in unserem Look. Abschalten geht in den Einstellungen.', b: 'google', tun: 'm:adresse' },
    { n: 'Dienste', t: 'Postfach, Forms, Pages und Meet, jeder mit eigener Bühne.', b: 'dienste', tun: 't:dienste' },
    { n: 'Neue Icons', t: 'Ein Stil für ganz DashOS, vom Menü bis zum Dashboard.', b: 'icons', tun: 'schnell' }
  ]
};
