# Backofen

Webapp fuers iPad neben dem Ofen: bis zu 12 Bleche (Standard 6) mit Stoppuhr und Sorte im Blick.
Alles laeuft im Browser, gespeichert wird im Browserstore (localStorage), kein Server noetig.

**Live:** https://stewie-steward.github.io/backofen-app/

## Benutzung
- Auf ein freies Fach tippen, Sorte waehlen: die Uhr laeuft. Anzeige `00:01:15 (00:05:00)` = bisher (Gesamtdauer der Sorte).
- Ist die Dauer erreicht, wird das Fach rot, es piept und vibriert (wenn aktiviert); die Zeit zaehlt weiter.
- Rechts neben der Zeit: **-** und **+** aendern bei einer Sorte das Soll (Gesamtdauer in Klammern) um 1 Minute, mindestens 1 Minute; die Ist-Zeit bleibt. Bei "Ohne Sorte" (kein Soll) verschieben sie die Ist-Zeit. Nur bei laufenden Faechern sichtbar.
- Alarmton waehlbar in den Einstellungen (5 Toene: Klassisch, Jingle Bells, Stille Nacht als Spieluhr, Tuerklingel, Kuckuck), alle werden im Browser synthetisiert (keine Audiodateien).
- Ton: wiederholt sich alle 8 s (max. 6x), bis man das Fach antippt. Einstellungen, "Ton testen" prueft Lautstaerke/Stummschaltung.
- Auf ein laufendes Fach tippen: "Blech rausgenommen" oder "Timer neu starten".
- Einstellungen: Anzahl Faecher, eigenes Backrohr-Bild (mit Bereichsreglern, damit die Faecher zu den Schienen passen), Keksliste mit Dauer.
- Timer ueberleben Neuladen und Schliessen der App (es wird die Startzeit gespeichert).

## Aufs iPad installieren
Safari oeffnen, Link aufrufen, Teilen-Symbol, "Zum Home-Bildschirm". Danach startet die App im Vollbild und funktioniert offline.
Android-Tablet: Chrome, Menue, "App installieren". Voraussetzung: iPadOS 16 oder neuer.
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
`tests/resolutions.e2e.mjs` prueft iPad mini, 10.2", 10.9", Air 11", Pro 11", Pro 12.9"/13" sowie ein Android-Tablet (Handys sind kein Ziel), jeweils hoch und quer: kein Scrollen, Faecher im Bild und gross genug zum Tippen, Zeit ueberlappt nicht den Namen, Einstellungen passen auf den Bildschirm. Screenshots landen in `test-results/screens` (in CI als Artefakt).
