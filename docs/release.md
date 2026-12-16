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
npm run dev                  # Demo im Browser
npm run dev:full             # Vollversion im Browser, nur Dev-Server (braucht full/)
npm run desktop              # Desktop-Demo starten
npm run desktop:dist         # Demo: Installer + portable .exe in desktop/release
npm run desktop:full         # Desktop-Vollversion starten
npm run desktop:dist:full    # Vollversion: desktop/release-full, Dateien LegionPixel-Full-*
npx vitest run --root full   # Tests des Inhaltspakets
```

`full/` ist ein eigenes Git-Repo im Hauptordner (gitignored). Bisher nur lokal committet: **es gibt noch kein Remote und damit kein Backup.**

## Schutz: die Vollversion darf nie gratis online landen

Grundsatz: Die Vollversion wird nur gebaut, wenn man sie beim Namen nennt (`…:full`). Kein Standard-Build, keine Umgebungsvariable und kein herumliegender Ordner macht aus einem Build die Vollversion. Dahinter mehrere Sperren, jede am 16.12. einzeln geprüft:

| Weg, auf dem es schiefgehen könnte | Sperre |
|---|---|
| Web-Build mit Vollinhalt (`vite build --mode full`) | wird verweigert (`client/vite.config.ts`). Geprüft: bricht ab. |
| Demo-Build zieht doch Vollinhalt | `demoGuard`: bricht ab bei einem Modul aus `full/` oder der Marke des Pakets. Geprüft mit absichtlichem Import. |
| Vollinhalt läuft im Web trotzdem | Der Client aktiviert das Paket nur in der Desktop-App und im Dev-Server (`client/src/campaign/pack.ts`). |
| Server-Image | `Dockerfile` bricht den Image-Bau ab, wenn `client/dist` die Marke enthält; `full/` und `desktop/` sind nicht im Build-Kontext. Der alte Container läuft dann weiter. |
| `npm run deploy` kopiert den Arbeitsordner | `full/`, `desktop/app` und `desktop/release*` bleiben draußen; vor dem Upload prüft das Skript die Dateiliste und sucht die Marke, nach dem Start den ausgelieferten Client (bei Fund: Container stoppen). Vorher wäre ein gebauter Desktop-Client mit hochgeladen worden (auf die Platte des Servers, nicht ausgeliefert). |
| Deploy vom Laptop aus GitHub (`deploy-on-server.sh`) | `full/` ist nie im öffentlichen Repo; dazu die Dockerfile-Sperre. |
| Gratis-Installer aus einem Vollbuild (itch.io) | `desktop:dist` ist immer die Demo; jedes Desktop-Skript prüft `desktop/app` auf die passende Edition; die Vollversion liegt in eigenem Ordner mit eigenen Dateinamen. Zur Gratis-Seite gehen nur Dateien aus `desktop/release`. |
| Man sieht es nicht | Vollbuilds zeigen `FULL` neben der Versionsnummer auf dem Titelbild. |

Was die Sperren **nicht** abdecken:
- Die Engine ist öffentlich. Wer das Repo klont, kann lokal drei Akte mit den Demo-Inhalten spielen (im Dev-Server `?acts=3`; die Wellen 11–31 sind ohnehin Teil des Klassik-Modus). Privat sind die Inhalte: Relikte, Events, Flüche, Story, Talente, Freischaltungen. Soll auch das zu bleiben, darf dieser Branch nicht ins öffentliche Repo, oder das Repo wird privat.
- Kopiert jemand Inhalte aus `full/` von Hand in öffentliche Dateien und lässt die Marke weg, merkt das nur ein Mensch beim Review.
- Der Dev-Server lauscht im LAN (`host: true`), auch `dev:full`.

## Noch nicht geprüft

- Controller mit echter Hardware und am Steam Deck (getestet mit simuliertem Gamepad im Browser: Menüs, Raster-Cursor, Bauen, Pause, König-Tab).
- Akte 2–3 von Hand durchgespielt, Run-Dauer (Ziel 45–60 min).
- Musik auf iOS (Ogg Vorbis; ältere Safari-Versionen bleiben stumm, das Spiel läuft trotzdem).
- Desktop-Vollversion als gebauter Installer (geprüft: Dateisaves in der App aus dem Quellcode gestartet, Vollbuild des Clients).
- 1280×800 (Steam Deck) im Vollbild.

## Checkliste Owner

**Sofort**
- [ ] Privates Repo für `full/` anlegen und pushen (z. B. `legion-pixel-full`): sonst liegt der Bezahlinhalt nur auf diesem PC.
- [ ] Branch `campaign-full` ansehen. Vor dem Mergen entscheiden, ob die Engine (3 Akte spielbar, ohne die Bezahlinhalte) öffentlich sein darf, siehe „Schutz". Danach deployen: die Web-Version bleibt Demo.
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
