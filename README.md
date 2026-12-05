# Backofen

Webapp fuers iPad (und iPhone) neben dem Ofen: bis zu 12 Bleche (Standard 4) mit Stoppuhr und Sorte im Blick.
Alles laeuft im Browser, gespeichert wird im Browserstore (localStorage), kein Server noetig.

**Live:** https://stewie-steward.github.io/backofen-app/

## Benutzung
- Auf ein freies Fach tippen, Sorte waehlen: die Uhr laeuft. Anzeige `00:01:15 (00:05:00)` = bisher (Gesamtdauer der Sorte).
- Ist die Dauer erreicht, wird das Fach rot, es piept und vibriert (wenn aktiviert); die Zeit zaehlt weiter.
- Rechts neben der Zeit: **-** und **+** aendern bei einer Sorte das Soll (Gesamtdauer in Klammern) um 1 Minute, mindestens 1 Minute; die Ist-Zeit bleibt. Bei "Ohne Sorte" (kein Soll) verschieben sie die Ist-Zeit. Nur bei laufenden Faechern sichtbar.
- Alarmton waehlbar in den Einstellungen (5 Toene: Jingle Bells (Standard), Klassisch, Stille Nacht als Spieluhr, Tuerklingel, Kuckuck), alle werden im Browser synthetisiert (keine Audiodateien).
- Ton: wiederholt sich alle 8 s (max. 6x), bis man das Fach antippt. Einstellungen, "Ton testen" prueft Lautstaerke/Stummschaltung.
- Auf ein laufendes Fach tippen: "Blech rausgenommen" oder "Timer neu starten".
- Einstellungen: Anzahl Faecher, eigenes Backrohr-Bild (mit Bereichsreglern, damit die Faecher zu den Schienen passen), Keksliste mit Dauer.
- Keksliste exportieren/importieren (Einstellungen, Keksliste): "Exportieren" kopiert Sorten und Dauer als JSON in die Zwischenablage (`{"app":"backofen","version":1,"cookies":[{"name":"Lebkuchen","duration":900}]}`, Dauer in Sekunden). "Importieren" liest das JSON aus dem Textfeld bzw. (bei leerem Feld) aus der Zwischenablage; alles ausser dem JSON wird ignoriert; die Liste wird nach Rueckfrage ersetzt. Ohne gueltiges JSON bleibt alles unveraendert.
- Signalton und Vibration sind getrennte Schalter (Einstellungen). **Ton aus** heisst: Die Seite greift gar nicht auf Audio zu (kein AudioContext, kein Audio-Element, keine Audio-Sitzung; beim Ausschalten wird alles freigegeben), damit z. B. Spotify im Hintergrund nicht unterbrochen wird. Vibration gibt es nur, wo der Browser sie kann (nicht in Safari auf iPad/iPhone; dort ist der Schalter gesperrt und mit Hinweis versehen).
- Farbschema (Einstellungen): Farbvorschlaege oder Regler fuer den Farbton, Standard ist Orange. Rot (fertig) und Gruen bleiben Signalfarben. Die Schrift auf Akzentflaechen hat bei jedem Farbton Kontrast 7 oder mehr (Unit-Test ueber alle 360 Farbtoene). App-Symbol und Manifest bleiben orange.
- Der Ton wird beim Laden und beim ersten Antippen nur lautlos entsperrt (kein Alarmton ausser bei einem fertigen Blech oder "Ton testen"/Ton-Auswahl).
- Timer ueberleben Neuladen und Schliessen der App (es wird die Startzeit gespeichert).

## Aufs iPad / iPhone installieren
Safari oeffnen, Link aufrufen, Teilen-Symbol, "Zum Home-Bildschirm". Danach startet die App im Vollbild und funktioniert offline.
iPhone: gleiches Vorgehen (iOS 16 oder neuer); im Hochformat zeigt jedes Fach Nummer und Sorte oben und die Zeit gross darunter, im Querformat eine Zeile pro Fach. Android-Tablet/-Handy: Chrome, Menue, "App installieren". Voraussetzung: iPadOS 16 oder neuer.
Tipp: iPad-Einstellungen, Anzeige und Helligkeit, Automatische Sperre auf "Nie" (die App fordert zusaetzlich einen Wake Lock an, wo verfuegbar).

## Entwicklung
```
npm install
npm start                # http://localhost:4173
npm test                 # Unit-Tests der Logik
npm run test:e2e         # Browser-Tests inkl. iPad-Aufloesungen (Playwright)
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e   # mit System-Chromium
npm run icons            # PNG-Icons neu erzeugen (Pillow)
```
Kein Build-Schritt: reines HTML/CSS/ES-Module. `.github/workflows/ci.yml` testet bei jedem Push, `pages.yml` veroeffentlicht `main` auf GitHub Pages.

## Aufloesungstests
`tests/resolutions.e2e.mjs` prueft iPad mini, 10.2", 10.9", Air 11", Pro 11", Pro 12.9"/13" ein Android-Tablet sowie iPhones (SE 3, 12 mini, 14, 16, 16 Pro, 14 Plus, 16 Pro Max) und ein Android-Handy, jeweils hoch und quer: kein Scrollen, Faecher im Bild und gross genug zum Tippen, Zeit ueberlappt nicht den Namen, Sortenname nicht abgeschnitten, Sortenwahl und Einstellungen passen auf den Bildschirm. Screenshots landen in `test-results/screens` (in CI als Artefakt).

## Tests mit vielen Sorten
`tests/many-cookies.e2e.mjs` laedt 100 Kekssorten (ueber den Import) und prueft auf iPad, iPhone und Handy quer, dass Sortenwahl und Einstellungen im Bild bleiben, scrollen, "Abbrechen"/"Fertig" sichtbar bleiben und die 100. Sorte startbar, bearbeitbar und loeschbar ist.
