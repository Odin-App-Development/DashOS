// Baut die Rechtsseiten der Webseite (docs/*.html) aus einer gemeinsamen Vorlage.
// Aufruf: node build/legal-pages.js
const fs = require('fs');
const path = require('path');

const STAND = '23. Dezember 2026';
const PAGES = [
  ['impressum', 'Impressum'],
  ['datenschutz', 'Datenschutz'],
  ['privacy', 'Privacy Policy'],
  ['cookies', 'Cookies'],
  ['nutzungsbedingungen', 'Terms of Service'],
  ['lizenzen', 'Lizenzen']
];
const HIDDEN = (label = 'Noch nicht enthüllt') => `<button class="hidden" type="button" aria-expanded="false">${label}</button><span class="hint" role="status">Diese Angabe wird später veröffentlicht.</span>`;

function page(id, title, kicker, lang, body) {
  const nav = PAGES.map(([p, t]) => `<a href="${p}.html"${p === id ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} – DashOS</title>
<link rel="icon" href="img/icon.svg">
<link rel="stylesheet" href="legal.css">
</head>
<body>
<header class="top">
  <a class="logo" href="index.html"><svg width="17" height="20" viewBox="104 88 296 336" aria-hidden="true"><path fill="currentColor" d="M148 88H232A168 168 0 0 1 232 424H148A44 44 0 0 1 104 380V132A44 44 0 0 1 148 88Z"/></svg>DashOS</a>
  <nav aria-label="Rechtliches">${nav}</nav>
</header>
<section class="hero"><div><p class="k">${kicker}</p><h1>${title}</h1><p class="stand">${lang === 'en' ? 'Last updated' : 'Stand'}: ${STAND}</p></div></section>
<main>
${body.trim()}
</main>
<footer><a href="index.html">Startseite</a>${PAGES.map(([p, t]) => `<a href="${p}.html">${t}</a>`).join('')}</footer>
<script>
document.querySelectorAll('.hidden').forEach((b) => b.addEventListener('click', () => {
  const h = b.nextElementSibling, on = !h.classList.contains('on');
  h.classList.toggle('on', on); b.setAttribute('aria-expanded', on);
}));
</script>
</body>
</html>
`;
}

const BODY = {};

BODY.impressum = `
<p>Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG).</p>
<dl class="card">
  <dt>Verantwortlich</dt><dd>${HIDDEN()}</dd>
  <dt>Anschrift</dt><dd>${HIDDEN()}</dd>
  <dt>Kontakt</dt><dd>${HIDDEN()}</dd>
</dl>
<h2>Verantwortlich für den Inhalt</h2>
<p>Verantwortlich für den Inhalt nach § 18 Abs. 2 Medienstaatsvertrag (MStV): ${HIDDEN()}</p>
<h2>Projekt</h2>
<p>DashOS ist ein kostenloses, privat entwickeltes Projekt. Der Quellcode liegt öffentlich auf <a href="https://github.com/Odin-App-Development/DashOS">GitHub</a>. DashOS gehört nicht zu Anthropic, Google, Microsoft oder einem anderen genannten Unternehmen.</p>
<h2>Haftung für Inhalte</h2>
<p>Wir erstellen die Inhalte dieser Seite mit Sorgfalt, übernehmen aber keine Gewähr für Richtigkeit, Vollständigkeit und Aktualität. Als Diensteanbieter sind wir nach den allgemeinen Gesetzen für eigene Inhalte verantwortlich. Wir sind nicht verpflichtet, übermittelte oder gespeicherte fremde Informationen zu überwachen. Sobald uns eine Rechtsverletzung bekannt wird, entfernen wir den betreffenden Inhalt umgehend.</p>
<h2>Haftung für Links</h2>
<p>Diese Seite enthält Links zu fremden Webseiten, auf deren Inhalte wir keinen Einfluss haben. Für diese Inhalte ist der jeweilige Anbieter verantwortlich. Bei Bekanntwerden von Rechtsverletzungen entfernen wir solche Links umgehend.</p>
<h2>Urheberrecht</h2>
<p>Texte, Bilder und das DashOS-Logo auf dieser Seite sind urheberrechtlich geschützt. Der Programmcode von DashOS steht unter der MIT-Lizenz, siehe <a href="lizenzen.html">Lizenzen</a>. Marken und Logos anderer Unternehmen gehören ihren jeweiligen Inhabern.</p>
`;

BODY.datenschutz = `
<p class="note">Kurz gesagt: Diese Webseite setzt keine Cookies und hat kein Tracking. DashOS sammelt keine Nutzungsdaten und schickt nichts an uns. Was der Browser speichert, bleibt auf deinem Computer.</p>
<h2>1. Verantwortlicher</h2>
<p>Verantwortlich im Sinne der Datenschutz-Grundverordnung (DSGVO) ist der im <a href="impressum.html">Impressum</a> genannte Anbieter.</p>

<h2>2. Diese Webseite</h2>
<h3>Hosting bei GitHub Pages</h3>
<p>Die Webseite wird über GitHub Pages bereitgestellt (GitHub Inc., 88 Colin P Kelly Jr St, San Francisco, CA 94107, USA). Beim Aufruf verarbeitet GitHub technisch notwendige Daten wie IP-Adresse, Datum und Uhrzeit, aufgerufene Seite und Browser-Kennung, um die Seite auszuliefern und vor Angriffen zu schützen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer sicheren, funktionierenden Webseite). GitHub kann Daten in den USA verarbeiten; GitHub ist nach dem EU-US Data Privacy Framework zertifiziert. Mehr dazu in der <a href="https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement">Datenschutzerklärung von GitHub</a>.</p>
<h3>Aktuelle Version abfragen</h3>
<p>Die Startseite fragt bei der GitHub-API (api.github.com) ab, welche DashOS-Version gerade aktuell ist, damit der Download-Knopf auf die richtige Datei zeigt. Dabei wird deine IP-Adresse an GitHub übertragen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.</p>
<h3>Download</h3>
<p>Der Installer wird direkt von GitHub heruntergeladen. Es gilt die Datenschutzerklärung von GitHub.</p>
<h3>Speicher im Browser</h3>
<p>Die Webseite speichert nichts in deinem Browser: keine Cookies und auch nichts im lokalen Speicher. Mehr dazu unter <a href="cookies.html">Cookies</a>.</p>
<h3>Schrift</h3>
<p>Die Schrift Inter liegt direkt auf unserer Seite. Es werden keine Schriften von Google oder anderen Anbietern nachgeladen.</p>

<h2>3. Das Programm DashOS</h2>
<h3>Lokal gespeicherte Daten</h3>
<p>Einstellungen, Verlauf, Lesezeichen, Notizen, Sitzungen, Berechtigungen und Anmeldungen auf Webseiten speichert DashOS nur auf deinem Computer. Wir haben darauf keinen Zugriff. Du kannst alles in den Einstellungen löschen oder DashOS mit allen Daten deinstallieren. Im Inkognito-Modus wird nichts auf die Festplatte geschrieben.</p>
<h3>Automatische Updates</h3>
<p>DashOS fragt regelmäßig bei GitHub nach neuen Versionen und lädt Updates von dort herunter. Dabei werden IP-Adresse und technische Daten wie die Programmversion an GitHub übertragen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (sicherer, aktueller Browser).</p>
<h3>Suche und Suchvorschläge</h3>
<p>Was du in die Adressleiste tippst, geht an die eingestellte Suchmaschine (Standard: Google), damit Vorschläge angezeigt werden können. Es gelten die Datenschutzbestimmungen der jeweiligen Suchmaschine.</p>
<h3>Werbe- und Trackerblocker</h3>
<p>Der eingebaute Blocker lädt öffentliche Filterlisten aus dem Internet. Dabei wird deine IP-Adresse an den Anbieter der Listen übertragen. Welche Seiten du besuchst, wird nicht übertragen; das Prüfen passiert auf deinem Computer.</p>
<h3>Claude und KI-Funktionen</h3>
<p>Die Claude-Seitenleiste öffnet claude.ai von Anthropic. Dort gelten die Bedingungen und die Datenschutzerklärung von Anthropic. Für die schnellen KI-Antworten kannst du einen eigenen API-Schlüssel eintragen. Dann schickt DashOS nur die Texte, die du bewusst an die KI gibst (zum Beispiel markierten Text oder den Inhalt einer Seite, die du zusammenfassen lässt), direkt an die Anthropic-API. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du durch Nutzung der Funktion erteilst. Ohne Schlüssel wird nichts gesendet. Der Schlüssel bleibt auf deinem Computer.</p>
<h3>Webseiten, die du besuchst</h3>
<p>DashOS ist ein Browser. Für jede Webseite, die du öffnest, ist ihr Betreiber verantwortlich und es gelten dessen Datenschutzbestimmungen.</p>
<h3>Wetter</h3>
<p>Für das Wetter fragt DashOS den Dienst Open-Meteo ab. Hast du in den Einstellungen einen Ort eingetragen, wird dieser Ort übertragen. Ohne Eintrag schätzt der Dienst ipapi.co deinen ungefähren Ort anhand deiner IP-Adresse. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.</p>
<h3>Songtexte und Cover</h3>
<p>Läuft auf deinem Computer Musik, sucht DashOS dazu Songtexte und Cover. Dafür gehen Titel und Interpret an lrclib.net, lrcmux.dev und die iTunes-Suche von Apple.</p>
<h3>Symbole von Webseiten</h3>
<p>Die kleinen Symbole neben Lesezeichen, Verlauf und Lieblingsseiten lädt DashOS über einen Dienst von Google. Dabei wird der Name der jeweiligen Webseite (zum Beispiel beispiel.de) an Google übertragen, aber nicht die genaue Unterseite. Im Inkognito-Modus passiert das nicht.</p>
<h3>Speedtest</h3>
<p>Startest du den Speedtest, tauscht DashOS Testdaten mit Servern von Cloudflare (speed.cloudflare.com) aus. Dabei wird deine IP-Adresse übertragen. Ohne deinen Klick passiert nichts.</p>
<h3>Webseitenbauer</h3>
<p>Alles, was du im Webseitenbauer erstellst, bleibt auf deinem Computer.</p>
<h3>Keine Statistik, keine Absturzberichte</h3>
<p>DashOS sendet keine Nutzungsstatistiken, keine Absturzberichte und keine Werbe-IDs. Eine Diagnose-Datei aus dem Entwicklermodus wird nur auf deinem Computer gespeichert.</p>

<h2>4. Deine Rechte</h2>
<p>Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21). Eine erteilte Einwilligung kannst du jederzeit für die Zukunft widerrufen. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der Behörde deines Bundeslandes.</p>
<h2>5. Änderungen</h2>
<p>Wenn DashOS neue Funktionen bekommt, passen wir diese Erklärung an. Es gilt immer die Fassung auf dieser Seite.</p>
`;

BODY.privacy = `
<p class="note">In short: this website sets no cookies and uses no tracking. DashOS collects no usage data and sends nothing to us. What the browser stores stays on your computer. The German <a href="datenschutz.html">Datenschutzerklärung</a> is the binding version.</p>
<h2>1. Controller</h2>
<p>The controller under the GDPR is the provider named in the <a href="impressum.html">Impressum</a> (legal notice).</p>
<h2>2. This website</h2>
<p><strong>Hosting.</strong> The site is served by GitHub Pages (GitHub Inc., USA). GitHub processes technically necessary data such as your IP address, time of access, requested page and browser identifier to deliver the site and protect it from attacks (Art. 6(1)(f) GDPR). GitHub is certified under the EU-US Data Privacy Framework.</p>
<p><strong>Latest version.</strong> The start page asks the GitHub API which DashOS version is current, so the download button points to the right file. Your IP address is sent to GitHub (Art. 6(1)(f) GDPR).</p>
<p><strong>Browser storage.</strong> The site stores nothing in your browser: no cookies and no local storage.</p>
<p><strong>Fonts.</strong> The Inter font is hosted on our own site. No fonts are loaded from Google or others.</p>
<h2>3. The DashOS app</h2>
<p><strong>Local data.</strong> Settings, history, bookmarks, notes, sessions, permissions and website logins are stored only on your computer. We have no access to them. Incognito mode writes nothing to disk.</p>
<p><strong>Updates.</strong> DashOS checks GitHub for new versions and downloads updates from there. Your IP address and technical data such as the app version are sent to GitHub (Art. 6(1)(f) GDPR).</p>
<p><strong>Weather.</strong> Weather data comes from Open-Meteo. If you set a location, it is sent there. Otherwise ipapi.co estimates your rough location from your IP address.</p>
<p><strong>Lyrics and covers.</strong> When music is playing, title and artist are sent to lrclib.net, lrcmux.dev and Apple's iTunes search.</p>
<p><strong>Site icons.</strong> Small icons next to bookmarks, history and favourites are loaded through a Google service, which receives the site's name (not the exact page). Not in incognito mode.</p>
<p><strong>Speed test.</strong> If you start it, test data is exchanged with Cloudflare servers, which receive your IP address.</p>
<p><strong>Search.</strong> What you type into the address bar goes to your chosen search engine (default: Google) to show suggestions.</p>
<p><strong>Ad and tracker blocker.</strong> The built-in blocker downloads public filter lists. The sites you visit are never sent anywhere; filtering happens on your computer.</p>
<p><strong>Claude and AI features.</strong> The Claude side panel opens claude.ai, where Anthropic's terms and privacy policy apply. If you enter your own API key, DashOS sends only the text you choose to give the AI directly to the Anthropic API (Art. 6(1)(a) GDPR, consent). Without a key, nothing is sent. The key stays on your computer.</p>
<p><strong>Websites you visit.</strong> Each website's operator is responsible for it, and its own privacy policy applies.</p>
<p><strong>No analytics.</strong> DashOS sends no usage statistics, crash reports or advertising IDs.</p>
<h2>4. Your rights</h2>
<p>You have the right to access, rectification, erasure, restriction, data portability and objection (Art. 15–21 GDPR), and you may withdraw consent at any time. You may also lodge a complaint with a data protection supervisory authority.</p>
`;

BODY.cookies = `
<p class="note">Diese Webseite setzt keine Cookies. Deshalb gibt es hier auch kein Cookie-Banner.</p>
<h2>Was wir im Browser speichern</h2>
<p>Nichts. Die Webseite legt weder Cookies noch andere Einträge in deinem Browser ab, auch nicht für die Startanimation. Dein Browser hebt höchstens Bilder und Schriften kurz auf, damit die Seite schneller lädt. Das macht er bei jeder Webseite.</p>
<h2>Keine Tracker</h2>
<p>Wir nutzen keine Analyse-Werkzeuge, keine Werbung, keine Social-Media-Knöpfe und keine eingebetteten Inhalte, die Cookies setzen könnten.</p>
<h2>Cookies im Programm DashOS</h2>
<p>Webseiten, die du in DashOS öffnest, können wie in jedem Browser eigene Cookies setzen. Diese liegen nur auf deinem Computer. Du kannst sie in den DashOS-Einstellungen löschen. Im Inkognito-Modus werden sie beim Schließen des letzten Inkognito-Tabs gelöscht. Der eingebaute Blocker verhindert außerdem viele Tracking-Cookies.</p>
`;

BODY.nutzungsbedingungen = `
<p class="note">Kurz gesagt: DashOS ist kostenlos, du nutzt es auf eigene Verantwortung, und es ist noch in der Testphase.</p>
<h2>1. Geltung</h2>
<p>Diese Bedingungen gelten für die Nutzung des Programms DashOS und dieser Webseite. Mit dem Herunterladen oder Nutzen von DashOS stimmst du ihnen zu.</p>
<h2>2. Kostenlos und Testphase</h2>
<p>DashOS ist kostenlos. Es befindet sich in der Testphase. Funktionen können sich ändern, wegfallen oder Fehler enthalten. Es besteht kein Anspruch auf eine bestimmte Funktion, auf Updates oder darauf, dass DashOS dauerhaft angeboten wird.</p>
<h2>3. Lizenz</h2>
<p>Der Programmcode von DashOS steht unter der MIT-Lizenz. Enthaltene Bestandteile anderer Projekte stehen unter ihren eigenen Lizenzen, siehe <a href="lizenzen.html">Lizenzen</a>. Name und Logo von DashOS darfst du nicht so verwenden, dass der Eindruck entsteht, eine veränderte Fassung sei das offizielle DashOS.</p>
<h2>4. Updates</h2>
<p>DashOS installiert Updates automatisch, damit Sicherheitslücken schnell geschlossen werden.</p>
<h2>5. Erlaubte Nutzung</h2>
<p>Du darfst DashOS nicht nutzen, um Gesetze zu verletzen, andere zu schädigen oder fremde Systeme anzugreifen. Für alles, was du im Internet mit DashOS tust, bist du selbst verantwortlich.</p>
<h2>6. Dienste anderer Anbieter</h2>
<p>DashOS öffnet Webseiten und Dienste anderer Anbieter, etwa Google, YouTube, Netflix oder Claude von Anthropic. Für deren Nutzung gelten ausschließlich deren eigene Bedingungen. Wir sind für diese Dienste nicht verantwortlich und mit diesen Unternehmen nicht verbunden. Manche Webseiten funktionieren mit eingeschaltetem Werbeblocker nicht richtig; du kannst ihn dann ausschalten.</p>
<h2>7. Haftung</h2>
<p>DashOS wird ohne Gewähr bereitgestellt. Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit. Im Übrigen ist die Haftung ausgeschlossen, soweit das gesetzlich zulässig ist. Da DashOS unentgeltlich überlassen wird, gelten außerdem die gesetzlichen Haftungsbeschränkungen für Schenkungen (§ 521 BGB). Sichere wichtige Daten bitte regelmäßig.</p>
<h2>8. Änderungen</h2>
<p>Wir können diese Bedingungen ändern, zum Beispiel wenn neue Funktionen dazukommen. Die aktuelle Fassung steht immer auf dieser Seite.</p>
<h2>9. Recht</h2>
<p>Es gilt deutsches Recht. Zwingende Verbraucherschutzvorschriften deines Wohnsitzlandes bleiben unberührt.</p>
`;

BODY.lizenzen = `
<h2>DashOS</h2>
<p>Der Programmcode von DashOS steht unter der <a href="https://github.com/Odin-App-Development/DashOS/blob/main/LICENSE">MIT-Lizenz</a>.</p>
<h2>Verwendete Software</h2>
<p>DashOS baut auf Open-Source-Projekten auf. Danke an alle, die daran mitarbeiten.</p>
<table>
  <thead><tr><th>Projekt</th><th>Wofür</th><th>Lizenz</th></tr></thead>
  <tbody>
    <tr><td><a href="https://www.chromium.org/">Chromium</a></td><td>Darstellung der Webseiten</td><td>BSD-3-Clause und weitere¹</td></tr>
    <tr><td><a href="https://www.electronjs.org/">Electron</a> (Fassung von castlabs)</td><td>Grundgerüst des Programms</td><td>MIT</td></tr>
    <tr><td><a href="https://github.com/ghostery/adblocker">@ghostery/adblocker-electron</a></td><td>Werbe- und Trackerblocker</td><td>MPL-2.0</td></tr>
    <tr><td><a href="https://easylist.to/">EasyList / EasyPrivacy</a></td><td>Filterlisten des Blockers</td><td>GPL-3.0 / CC BY-SA 3.0</td></tr>
    <tr><td><a href="https://www.electron.build/auto-update">electron-updater</a></td><td>Automatische Updates</td><td>MIT</td></tr>
    <tr><td><a href="https://www.electron.build/">electron-builder</a></td><td>Bau des Installers</td><td>MIT</td></tr>
    <tr><td><a href="https://rsms.me/inter/">Inter</a></td><td>Schrift dieser Webseite</td><td>SIL Open Font License 1.1</td></tr>
  </tbody>
</table>
<p>¹ Chromium enthält viele Bestandteile mit eigenen Lizenzen. Die vollständige Liste liegt jedem DashOS-Download bei (Datei <code>LICENSES.chromium.html</code> im Programmordner).</p>
<h2>Kopierschutz für Streaming</h2>
<p>Für Dienste wie Netflix nutzt DashOS das Widevine-Modul von Google. Es wird von Google bereitgestellt, gehört nicht zu DashOS und unterliegt den Bedingungen von Google.</p>
<h2>Marken</h2>
<p>Chrome, Chromium, Google, YouTube und Widevine sind Marken von Google LLC. Claude ist eine Marke von Anthropic. Windows ist eine Marke von Microsoft. Netflix ist eine Marke von Netflix, Inc. Alle genannten Marken gehören ihren Inhabern. DashOS ist mit keinem dieser Unternehmen verbunden.</p>
`;

const META = {
  impressum: ['Rechtliches', 'de'], datenschutz: ['Rechtliches', 'de'], privacy: ['Legal', 'en'],
  cookies: ['Rechtliches', 'de'], nutzungsbedingungen: ['Rechtliches', 'de'], lizenzen: ['Rechtliches', 'de']
};
const TITLE = { nutzungsbedingungen: 'Nutzungsbedingungen', datenschutz: 'Datenschutzerklärung' };

for (const [id, label] of PAGES) {
  const [kicker, lang] = META[id];
  fs.writeFileSync(path.join(__dirname, '..', 'docs', id + '.html'), page(id, TITLE[id] || label, kicker, lang, BODY[id]));
}
console.log('fertig:', PAGES.map((p) => p[0] + '.html').join(', '));
