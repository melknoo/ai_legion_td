# Veröffentlichung: Stand und Checkliste

Stand 16.12.2026. Was für einen Verkauf (itch.io, Steam) da ist, was fehlt und was nur der Owner erledigen kann. Spielinhalt: [campaign.md](campaign.md), langfristig: [roadmap.md](roadmap.md).

## Was das Spiel jetzt hat

| Bereich | Stand |
|---|---|
| Kampagne | Prolog, 3 Akte, Finale, Story, Events, Relikte, Flüche, 2 Schwierigkeiten |
| Speicherstände | 3 Slots, Autosave nach jedem Schritt, Desktop als Dateien mit `.bak`, beschädigte Slots geschützt |
| Meta | Renown, 15 Talente, Builder-Freischaltung, Rekorde, Relikt-Sammlung |
| Achievements | 21, im Slot gespeichert, Toast; Andockpunkt für Steam in `client/src/platform.ts` |
| Musik | 11 Stücke (CC0), Lautstärke in den Optionen |
| Steuerung | Maus, Tastatur, Touch, Controller (Menüs und Kampf) |
| Komfort | Pause, Tempo x1/x2/x3, Optionen im Spiel per Tastatur/Controller, Credits, QUIT (Desktop) |
| Demo/Voll | ein Schalter im Build, Schutz gegen Vollinhalt im Demo-Build |

## Bauen

```sh
npm run dev                         # Demo im Browser
FULL=1 npm run dev                  # Vollversion im Browser (braucht full/)
npm run desktop                     # Desktop-App: Vollversion, wenn full/ da ist
DEMO=1 npm run desktop:dist         # Desktop-Demo (Git Bash)
npm run desktop:dist                # Installer + portable .exe der Vollversion
npx vitest run --root full          # Tests des Inhaltspakets
```

`full/` ist ein eigenes Git-Repo im Hauptordner (gitignored, nicht im Docker-Image, nicht im Upload von `deploy-home.sh`). Bisher nur lokal committet: **es gibt noch kein Remote und damit kein Backup.**

## Noch nicht geprüft

- Controller mit echter Hardware und am Steam Deck (getestet mit simuliertem Gamepad im Browser: Menüs, Raster-Cursor, Bauen, Pause, König-Tab).
- Akte 2–3 von Hand durchgespielt, Run-Dauer (Ziel 45–60 min).
- Musik auf iOS (Ogg Vorbis; ältere Safari-Versionen bleiben stumm, das Spiel läuft trotzdem).
- Desktop-Vollversion als gebauter Installer (geprüft: Dateisaves in der App aus dem Quellcode gestartet, Vollbuild des Clients).
- 1280×800 (Steam Deck) im Vollbild.

## Checkliste Owner

**Sofort**
- [ ] Privates Repo für `full/` anlegen und pushen (z. B. `legion-pixel-full`): sonst liegt der Bezahlinhalt nur auf diesem PC.
- [ ] Branch `campaign-full` ansehen, nach `main` mergen, deployen (die Web-Version bleibt Demo).
- [ ] 2–3 Runs spielen; Balance-Notizen (schwache Builder, Bosse) nach `note.md`.
- [ ] Credits: eigener Name/Handle in `client/src/scenes/TitleScene.ts` (`CREDITS`), wenn gewünscht.

**Vor einem Verkauf (itch.io reicht dafür schon)**
- [ ] Preis und Modell festlegen; `STORE_URL` in `client/src/links.ts` zeigt bis dahin auf die itch-Seite.
- [ ] Gewerbe/Steuer klären (Kleinunternehmer, Umsatzsteuer bei digitalen Verkäufen in der EU), Impressum in `legal.html` passend zum Verkauf.
- [ ] Name und Texte: nicht als Remake bewerben, keine fremden Marken in Titel und Store-Text. Die Credits nennen nur „inspired by lane defense custom maps".
- [ ] Datenschutz: Die Desktop-App meldet Fehler und Solo-Ergebnisse an den eigenen Server (`/client-error`, `/solo`). In der Datenschutzerklärung nennen oder in der Kaufversion abschaltbar machen.

**Steam**
- [ ] Steamworks-Konto, Steam Direct (100 $ je App), Steuer- und Bankdaten; Wartezeiten einplanen.
- [ ] Store-Seite früh als „Coming soon": Capsules, 5+ Screenshots, Trailer (aus der Showcase-Pipeline), Kurz- und Langtext.
- [ ] Inhaltsfragebogen: Altersfreigabe für Deutschland (Pflicht) und die Angabe zu KI-erzeugten Inhalten (Code und Texte entstanden mit KI-Hilfe; Grafik, Sound und Musik stammen aus dem CC0-Pack).
- [ ] Danach technisch (eigene Runde): `steamworks.js` in `desktop/` (Achievements über `platform.unlock`, Overlay), App-ID, Depot aus `electron-builder --dir`, Steam Auto-Cloud auf den Ordner `saves/` legen (kein Code nötig), Demo als eigene App.
- [ ] Code-Signing ist für Steam nicht nötig; für die itch-.exe weiter die SmartScreen-Warnung.

## Bekannte Lücken

- Tastenbelegung ist fest; keine Lokalisierung (Englisch, Font ohne Umlaute).
- Die Optionen im Kampf sind per Controller bedienbar, das Tutorial-Hinweisfenster („OK") nur per Maus/Touch; es blockiert nichts.
- Online-Lobby und Chat brauchen Tastatur.
- Abbruch mitten im Kampf: der Knoten beginnt neu (gleicher Seed), so gewollt.
