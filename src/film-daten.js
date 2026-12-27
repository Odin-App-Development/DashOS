// Der Film zum Update. Bei jeder neuen Version hier die Szenen austauschen und FILM in main.js hochsetzen.
// n: großes Wort, t: ein Satz dazu, b: Bild im kleinen Browser (siehe BILD in film.js), tun: was „Ausprobieren“ öffnet
window.FILM = {
  version: '1.1', titel: 'Neu gemacht.',
  szenen: [
    { n: 'Neuer Look', t: 'Kreise, Stern und Wellen. Der Stern wandert mit der Uhrzeit.', b: 'neuertab', tun: 'm:newtab' },
    { n: 'Dashboard', t: 'Ein Satz sagt dir, was los ist. Darunter liegen deine Programme.', b: 'dash', tun: 't:dash' },
    { n: 'Räume', t: 'Schule hier, Zocken da. Jeder Raum hat eigene Tabs.', b: 'raum', tun: 'w:raeume' },
    { n: 'Nebeneinander', t: 'Zwei Seiten gleichzeitig, der Balken lässt sich ziehen.', b: 'teil', tun: 'x:teilen' },
    { n: 'Alle Tabs', t: 'Jeder Tab als Bild. Zieh ihn einfach in einen anderen Raum.', b: 'alle', tun: 't:alle' },
    { n: 'Klangwelt', t: 'Regen, Feuer oder Wellen, so laut du willst.', b: 'klang', tun: 't:klang' },
    { n: 'Dienste', t: 'Postfach, Forms, Pages und Meet. Ein Konto, kostenlos.', b: 'dienste', tun: 't:dienste' }
  ]
};
