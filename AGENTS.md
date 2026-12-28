# Regeln für jede KI, die an DashOS arbeitet

An DashOS arbeiten mehrere Leute, jeder mit seiner eigenen KI. Lies diese Datei vor jeder Aufgabe ganz durch und halte dich daran.

Antworte auf Deutsch, kurz und einfach. Die Person im Chat muss selbst keinen Code schreiben und keine Git-Befehle kennen: Das machst du.

## Was ist DashOS?

Ein eigener Browser für Windows, gebaut mit Electron und normalem JavaScript, HTML und CSS (kein React, kein Build-Schritt). Dazu gehören ein Dashboard als erster Tab, ein Mini-Dock am rechten Bildschirmrand, eine eigene Taskleiste und ein Startmenü.

## Ablauf bei jeder Aufgabe

1. **Stand prüfen:** `git status`. Liegen noch ungespeicherte Änderungen da, frag zuerst, was damit passieren soll. Niemals einfach löschen.
2. **Neuesten Stand holen:** `git switch main`, dann `git pull`.
3. **Eigenen Branch anlegen:** `git switch -c kurzer-name-der-aufgabe`. Nie direkt auf `main` arbeiten.
4. **Nur die Aufgabe umsetzen.** Nichts nebenbei umbauen, umbenennen oder neu formatieren.
5. **Testen:** `npm start` (vorher `npm install`, falls `node_modules` fehlt oder sich `package.json` geändert hat). Ein installiertes DashOS muss vorher komplett beendet werden, weil immer nur eins gleichzeitig läuft.
6. **Hochladen:** Änderungen mit einer kurzen deutschen Beschreibung committen, dann `git push -u origin BRANCHNAME`.
7. **Pull Request öffnen** oder der Person den Link dafür geben, den Git nach dem Hochladen anzeigt.

Bei weiteren Wünschen zur selben Aufgabe auf demselben Branch bleiben.

## Das darfst du nicht

- **Die `version` in `package.json` ändern.** Kommt eine neue Version auf `main`, baut GitHub sofort ein Update und alle Nutzer bekommen es automatisch. Das entscheidet nur der Projektinhaber, wenn er es ausdrücklich sagt.
- `package.json` ohne Absprache ändern. Jede Änderung daran startet auf `main` den Release-Ablauf.
- `.github/workflows` ändern oder Releases und Tags anlegen.
- Selbst in `main` zusammenführen, ohne dass der Projektinhaber zugestimmt hat.
- `git push --force` oder `git reset --hard` benutzen.
- Passwörter, Schlüssel oder echte persönliche Daten in den Code schreiben. Das Projekt ist öffentlich. Für Beispiele nur erfundene Namen nehmen.

## Wo ist was?

| Datei | Wofür |
|---|---|
| `main.js` | Hauptprogramm: Fenster, Einstellungen, Updates |
| `browser.js` | Browser: Tabs, schlafende Tabs, Werbeblocker, Claude-Seitenleiste |
| `desk.js` | Windows-Helfer: Hintergrund, Taskleiste, Netzwerk-Tempo |
| `media.js` | Musik, die gerade läuft, und Lautstärke |
| `services.js` | Wetter und Songtexte |
| `voice.js` | Sprachbefehle |
| `preload.js`, `preload-newtab.js` | Verbindung zwischen Oberfläche und Hauptprogramm |
| `src/browser.*` | Leiste mit Tabs und Adresse |
| `src/newtab.*` | Neuer-Tab-Seite |
| `src/dashboard.*` | Großes Dashboard |
| `src/meer.js` | Das Meer im Dashboard |
| `src/dock.*` | Mini-Dock |
| `src/bar.*` | Eigene Taskleiste |
| `src/taskbar.*` | Anzeige unten rechts (WLAN, Lautstärke, Uhr) |
| `src/start.*` | Startmenü |
| `src/lyrics*` | Songtexte |

Eine neue `.js`-Datei im Hauptordner muss in `package.json` unter `build.files` stehen, sonst fehlt sie im fertigen Programm. Sag das im Pull Request dazu, statt es selbst zu ändern.

## Stil

- Clean und minimalistisch, wenig Farbe, flüssige Animationen.
- Das Dock bleibt mini. Dort kommt nichts Neues hinein.
- Icons statt Emojis für Knöpfe.
- Wenig CPU und RAM verbrauchen: keine Dauerschleifen, wenn nichts zu sehen ist.
- Texte in der Oberfläche auf Deutsch, Kommentare im Code auch.

## Damit sich niemand in die Quere kommt

Vor einer größeren Aufgabe mit `git fetch` und `git branch -r` nachsehen, woran gerade gearbeitet wird. Betrifft es dieselben Dateien, sag der Person, dass sie sich kurz absprechen sollen. Bei einem Konflikt nie einfach eine Seite wegwerfen, sondern erklären, was sich überschneidet.
