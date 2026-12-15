# Übergabe: Stand und Weiterarbeit

Stand 04.12.2026. Damit man auf einem anderen Rechner (oder in einer neuen Claude-Session) direkt weitermachen kann. Claudes Gedächtnis liegt nur lokal auf dem alten PC, deshalb steht hier alles Nötige.

## Wo was steht

| Datei | Inhalt |
|---|---|
| `CLAUDE.md` | Architektur, Regeln, Gotchas: zuerst lesen |
| `README.md` | Befehle, Steuerung, Desktop-App, Hosting kurz |
| `docs/mechanics.md` | Spielregeln |
| `docs/campaign.md` | Kampagnen-Design, Stand, Sim-Befunde, offene Entscheidungen |
| `docs/roadmap.md` | Langfristig: Standalone → Kampagne → Mobile → Steam |
| `docs/hosting.md` | Laptop + Cloudflare Tunnel, Deploy, Monitoring |
| `docs/shorts.md`, `docs/shorts-upload.md` | YouTube-Shorts-Pipeline |
| `docs/marketing.md` | Reichweite, Zahlen, Post-Entwürfe (Discord, itch.io) |
| `note.md` | Feedback-/Ideenliste des Owners aus dem Spielen |

## Neuen Rechner einrichten

```
git clone https://github.com/melknoo/ai_legion_td.git
cd ai_legion_td
npm install
npm test && npm run typecheck
npm run dev            # http://localhost:5173, Solo + Kampagne laufen ohne Server
npm run dev:server     # nur für Online-Spiele
```

- `reference/` (Rohdaten der Map) ist nicht im Git: von Hand vom alten PC kopieren. Ohne läuft das Spiel, nur der Fighter-Export (`tools/map-extract`) geht nicht.
- `media/` (Shorts-Clips) ist ebenfalls gitignored, bei Bedarf kopieren.
- Desktop-App: `npm --prefix desktop install` (eigenes Paket).
- Deploy: `npm run deploy` braucht den SSH-Alias `legion-home` (Tailscale + Key, siehe `docs/hosting.md`). Ohne den auf dem Laptop selbst: `bash ~/legion-pixel/scripts/deploy-on-server.sh` (deployt `main` von GitHub).

## Was bisher gebaut ist (Überblick)

- **Klassik-Spiel:** deterministische Sim (20 Hz), 18 Builder + Chimera (232 Fighter), Abilities, Arena nach Welle 10/20, Bosse, Sends, Food, König-Upgrades. Modi AP/AR/SD/All Prophet, solo gegen Bots oder online (Colyseus, Lobby, private Räume per Code, Rejoin, Chat).
- **Client:** Phaser 4, FF6-Look mit Ninja-Adventure-Pack (CC0), WC3-artiges HUD, vertikale Karte mit Minimap, Sound, Optionen, Tutorial/How to Play, Mobile/PWA mit Touch, Pausemenü (Solo/Kampagne), Spiele laufen im Hintergrund weiter.
- **Betrieb:** live auf https://legion.schleiweb.de (Laptop des Owners, Cloudflare Tunnel), Monitoring `/health`, `/stats`, Client-Fehler-Reports. Electron-Desktop-App. itch.io-Seite, Discord-Server, YouTube-Kanal @LegionPixel67.

## Zuletzt gemacht (Branch `campaign-act1`, jetzt in `main`)

1. **Kampagne M0 + M1** (05.11.): Roguelike-Akt 1 gegen die Wellen. Sim-Hooks (`GameConfig.campaign`, `game.pve`, `campaignState()`), Golden-Test pinnt Klassik-Partien bit-genau. `shared/src/campaign/` (Karte, Draft, Relikte, Run-Übergänge), `CampaignScene`, Autosave, Headless-Sim `tools/campaign/sim.ts`.
2. **Wellen nur durch Kämpfe** (05.11.): Umwege überspringen keine Wellen mehr, mindestens 4 Kämpfe pro Pfad, Save-Version 2.
3. **Pausemenü, Link-Previews, Feedback/Legal** (10.11.): P/Esc-Pause, OG-Tags + `og.png`, Version + FEEDBACK/LEGAL auf dem Titel, `legal.html` (Impressum + Datenschutz), diverse Kampagnen-Fixes.
4. **Marketing** (10./11.11.): Discord-Server (Link als `FEEDBACK_URL` in `client/src/links.ts`), itch.io-Devlog, dritter Shorts-Satz (geplant bis 15.11. veröffentlicht), `docs/marketing.md`.
5. **Kampagne: GO-Button + Relikte im Pausemenü** (11.11., Commit „wip“): Befehl `startWave` beendet die Bauphase (nur PvE), Pausemenü listet die Relikte des Runs.
6. **Kampagne: beide Starter, Elites ab Zeile 4, Sim-Trace** (12.11.): Run startet mit T1 + T2 des Builders ohne Auswahl; `sim.ts --trace` / `--bot`. Sim: 42/95 Runs gewonnen (44 %).
7. **`note.md` abgearbeitet** (04.12., Branch `owner-notes`), ein Commit pro Block:
   - Client: Bögen zeigen zum Ziel, Projektile fliegen Kopf voran, große Effekte kleiner, Wisps `n/7` in der Top-Bar, Arena-Zähler zeigt die Armeen, 5 Aktionsknöpfe (alle Upgrade-Wahlen + Verkaufen).
   - Auren sichtbar: Punkte über betroffenen Einheiten, Bonusliste im Infopanel; `sumAuras()` teilen sich Sim und Client. „SPEED“ heißt jetzt `ATK SPD`, Nova zeigt ihren Cooldown.
   - Thorns: keine „0“ mehr (kleine Treffer summiert), Thorns-Aura für Chillcaster/Rimeseer.
   - Leaks brauchen 7 s zum King (`leakDelayMs`, `TRANSIT_AREA`).
   - READY-Knopf (Taste `L`, oben links): solo sofort, online wenn alle bereit sind.
   - Modus Prophet Shuffle (`aps`): neuer Roster nach jeder Welle.
   - Summons: neuer Effekttyp, 7 Kämpfer rufen echte Helfer.
   - Zweite Upgrade-Stufe, Pilot Clockwork (`shared/src/data/ascended.ts`).

## Nächste Schritte

1. **Deployen** (`main`) und 2–3 Kampagnen-Runs selbst spielen: Spielgefühl ist die offene Grundlage für alle Balance-Entscheidungen.
2. **Leak-Puffer für den König:** Bricht die Linie, leaken 20+ Creeps und der König stirbt in derselben Welle; Run-HP wirken kaum als Puffer (Befunde in `docs/campaign.md`). Idee: Schaden pro Welle deckeln oder Leaks gestaffelt.
3. Wellen 5–6 (Gale Hawk) sind die häufigste Todesstelle; Builder-Spreizung (einige 5/5, andere 0/5) prüfen, teils Bot-Schwäche.
4. Kampagne weiter nach Meilensteinen in `docs/campaign.md`: **M2** (3 Profil-Slots, Renown, Builder-Freischaltung, Hub), **M3** (Akte 2–3, Events, Flüche, Talente, Story), **M4** (Balance, Polish, Mobile-Check). Offene Entscheidungen dort in Abschnitt 12.
5. Die Neuerungen aus Punkt 7 anspielen: Summons und Clockwork-Stufe 2 (Balance-Gefühl), dann Stufe 2 für weitere Builder ausrollen. Den Arena-Zähler bei Welle 10 im echten Spiel ansehen (Bots sterben vorher, deshalb nicht im Browser geprüft).
6. Shorts: der letzte geplante Clip lief am 15.11.; nächster Satz und Auswertung offen (`docs/shorts.md`, `docs/marketing.md`).
7. Später/offen: Mana (vorerst nicht, siehe `note.md`), Musik, externe VFX-Packs (Owner-OK nötig), `npm audit`, Play Store (TWA), Steam (`docs/roadmap.md`).

## Hinweise für Claude

- Owner schreibt Deutsch; Hard Rules in `CLAUDE.md` beachten (keine Blizzard-Inhalte, `reference/` nie committen, Downloads und neue npm-Pakete nur nach Rückfrage).
- Klassik-Modi dürfen sich nicht ändern: `shared/src/sim/golden.test.ts` muss grün bleiben.
- Bash-Heredocs mit Backticks oder `${}` gehen unter Windows/Git-Bash leicht kaputt: Patch-Skripte in eine Datei schreiben und ausführen.
- Browser-Tests: Chrome-Fenster im Hintergrund drosselt das Rendering, `?timeout&fast` nutzen.
- Shorts hochladen nur für Einträge, die der Owner in `tools/shorts/schedule.json` committet hat (= Freigabe).
