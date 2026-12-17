# CAMPAIGN – Roguelike-Kampagne (Phase 2)

Design-Dokument für den neuen Modus. Kurzfassung in [roadmap.md](roadmap.md), Spielregeln in [mechanics.md](mechanics.md), Veröffentlichung in [release.md](release.md).

## Stand 17.12.2026 – Vom Wachposten zur Legion

Der Einstieg über **The Last Watch** bleibt bei 25 Gold und sechs Wellen. Nach dem Bellbreaker startet **The Long Road** direkt mit Clockwork. Bei weiteren Reisen wählt man den Builder im Dorf. **Free Run** bleibt als eigener Modus mit 300 Gold, 97 Holz, einem Arbeiter und Bauzeitlimit erhalten. Alte laufende Expeditionen ohne `journey` laufen nach den Regeln des freien Modus weiter. Alte Siege übernehmen Pips Rüstung, wenn der gespeicherte Prolog sie noch enthält. Fehlt die Rettungswahl, ist die Schmiede die Vorgabe für eine neue Story.

| Abschnitt | Was die Spieler entscheiden |
|---|---|
| Evakuierung | Mit Pip und 60 Gold gegen 14 und 22 Gegner antreten. Jeder Durchbruch kostet einen der drei Wagen. Jeder gerettete Wagen bringt 15 Gold. Am Holzlager werden Arbeiter, Holz und Rekrutierung verfügbar. |
| Schmiede | Orin verbilligt Verbesserungen um 10 %. Die vierte Welle erlaubt nur Umstellen. Nach der Brücke erhält Pip einen Rang. Verbesserte Einheiten bekommen einen Rüstungspunkt, Bosse verlieren bis zu vier. |
| Wachposten | Vale begleitet Pip mit ihrer Aura. Gerettete Späher bringen Gold. Nach der Brücke werden Hauptleute rekrutierbar. |
| Dorf | Holzlager, Markt, Taverne, königliches Lager und Bibliothek erscheinen mit dem Fortschritt. Die Demo reicht bis zur Taverne. Ein ausgewählter Dienst gilt ab der nächsten Reise. |
| Spätere Akte im privaten Paket | Karawane, Hinterhalt, Nachtwache und Belagerung. Die Entscheidung nach dem zweiten Akt beeinflusst den weiteren Weg und das Ende. Das Finale hat drei Phasen, Verstärkung und eine eigene Lebensleiste. |

Pip behält seine persönliche Ausbaustufe. Jeder Veteranenrang gibt nur ihm 150 LP und 15 Schaden. Planung wartet auf GO und stoppt die Zeit, außer bei der Nachtwache. Eine feste Holzschicht pro abgeschlossener Welle gleicht die entfallene Bauzeit aus. Die normale Holzernte im Gefecht bleibt erhalten. Wo der Timer läuft (Free Run, Nachtwache), zahlt GO die restliche Bauzeit als Holz und Königs-Regeneration sofort aus. Der ursprüngliche Bonus auf Startgold wird unter derselben Talent-ID in zusätzliche Auswahlmöglichkeiten umgewandelt.

Bei der Auswahl öffnet **ARMY** (↑) die aktuelle Aufstellung, **HIDE** (Esc) legt das Fenster beiseite, damit Karte und Roster sichtbar sind. Die Karten nennen die Reichweite. Bei vollem Roster zeigt der Tausch die Werte beider Kämpfer und fragt vor dem Verwerfen nach. **MORE** (↓) blättert durch Angebote mit mehr als drei Karten. Die Vorschau zeigt auch bereits gebaute und verbesserte Einheiten, deren Typ nicht mehr im Baumenü ist. Auf der Karte führt **HOME** zum Dorf. **VILLAGE** (→) zeigt die Dienste.

### Simulation vom 17.12.2026

Node 24, normale Schwierigkeit, 19 Builder, Seeds 1 bis 5, keine Talente oder Dorfdienste, erste Glockenwahl. Der Bot beginnt je nach Rettungsweg mit Gearknight oder Cogling und Vale, ohne die optionale Beförderung vor dem Bellbreaker. Die Zahlen messen die Bot-Strategie. Für die Spielerfahrung stehen komplette manuelle Durchläufe noch aus.

| Weg | Akt 1 | Akt 2 | Akt 3 | Sieg |
|---|---:|---:|---:|---:|
| Schmiede | 93/95 | 72/95 | 57/95 | 39/95 |
| Wachposten | 92/95 | 71/95 | 60/95 | 49/95 |

Zusammen 88 Siege in 190 Läufen. Jeder Builder gewann über beide Routen mindestens einmal. Der Wachposten lag vorn. Primal und Spectral gewannen auf dem Schmiedeweg bei diesen fünf Seeds nie. Mit zusätzlicher Beförderung gewannen die Clockwork-Bots 6/10 bzw. 5/10 Läufe.

```powershell
node --experimental-transform-types tools/campaign/sim.ts all 5 --story=forge
node --experimental-transform-types tools/campaign/sim.ts all 5 --story=post
node --experimental-transform-types tools/campaign/sim.ts clockwork 10 --story=forge --pip=cog-templar
node --experimental-transform-types tools/campaign/sim.ts clockwork 10 --story=post --pip=gearknight
```

`--second-choice` testet die zweite Glockenwahl. `--compare-hp=34000,44000,54000` verwendet dieselben Armeen für mehrere Lebenspunktwerte im Finale. Demo und Vollversion bleiben technisch getrennt, insbesondere die späteren Missionen, Texte, Bosswerte und Pixelgrafiken.

## Historischer Stand vom 16.12.2026 (M2–M4)

Die folgenden Abschnitte dokumentieren den früheren Stand und die Entstehung der Kampagne.

**Ablauf:** CAMPAIGN → Slot (3 Stück) → Prolog *The Last Watch* (einmal) → Hub im Dorf → Run *The Long Road*: Akt 1 → 2 → 3 → Finale → Abrechnung (Renown) → Hub.

| Teil | Wellen | Boss | Region |
|---|---|---|---|
| Akt 1 | 1–9 | Warlord Ignis (10) | The Borderlands |
| Akt 2 | 11–19 | Shell Dragon (20) | The Drowned Coast |
| Akt 3 | 21–29 | Mountain Titan (30) | The Ashen Peaks |
| Finale | 31 | 28 Abyss Lords, eine feste Welle | The Rift |

**Demo und Vollversion** (Entscheidung 15.12.): Dieses öffentliche Repo ist die Demo (Prolog + Akt 1 + Multiplayer). Die Vollversion ist ein Inhaltspaket (`CampaignPack`, `shared/src/campaign/pack.ts`) in `full/`: gitignored, eigenes privates Git-Repo. Die Engine ist öffentlich, privat sind Inhalte und ihre Werte.

| | Demo (hier) | Vollversion (`full/`) |
|---|---|---|
| Akte | 1 | 3 + Finale |
| Relikte | 10 | + 16, davon 6 Boss-Relikte |
| Events | 4 | + 6 |
| Flüche | 2 | + 2 |
| Story | Akt 1, Enden | Akt 2–3, Finale, Sieg |
| Renown | wird gezählt | Talente (15) und Builder (3 Starter, 16 für 40–120) |
| Achievements | 9 | + 12 |

Einbindung: Vite-Alias `@legion/full` zeigt nur in den Modi `full` (Dev-Server) und `desktop-full` auf `full/index.ts`, sonst auf einen Stub. Die Vollversion entsteht nie von selbst; die Sperren gegen ein versehentliches Veröffentlichen stehen in [release.md](release.md).

**Neu gegenüber Akt 1 (M1):**
- **Aktwechsel:** Boss besiegt → Boss-Relikt 1 aus 3, Draft ein Tier höher, König +50 % HP, Szene, neue Karte. Das Finale hat davor nur Rast oder Shop.
- **King's Guard:** Die Leaks einer Welle kosten den König höchstens 35 % seiner Max-HP; danach räumt die Wache alles ab, was ihn erreicht (kein Kopfgeld). Bosswellen und das Finale haben keine Wache. Das löst das alte „Alles oder nichts": Ohne Wache starb ein gesunder König in einer Welle (Test `king guard`). Sim-Hook `CampaignConfig.kingGuard`, klassische Spiele unberührt (Golden-Test).
- **Events** (Knoten mit Sprechblase): 2–3 Wahlmöglichkeiten, Ergebnis als Text, einige mit Folgen (Draft, Relikt, Fluch, Elite-Kampf sofort). **Flüche** bleiben bis zum Run-Ende; ein Shop hebt den ältesten für Lumber auf.
- **Relikte:** Seltenheit `boss` (nur von Aktbossen). Relikte können Run-Werte ändern (`RunMods`: Draft-Optionen, Shop-Rabatt, Rast-Heilung, Income, Akt-Heilung, Wache, Skip-Lumber).
- **Schwierigkeit:** HARD (Creeps +15 % HP, +10 % Schaden, Renown ×1,5) öffnet mit dem ersten Sieg.
- **Story:** Szenen bei Aktbeginn, vor dem Boss, nach dem Boss und am Ende, in der Dialogbox des Prologs; die Rettung im Prolog (Forge/Post) färbt einzelne Zeilen. Der König spricht nie selbst (er hat kein Portrait): Bram kommentiert ihn.
- **Meta:** Renown = Wellen + 5 je Elite + 15 je Boss + 25 für den Sieg, auch bei Niederlage. Gebucht wird beim Speichern des beendeten Runs, nicht erst auf dem Ergebnisbild. Talente gelten für neue Runs (der Run merkt sich den Stand beim Start).
- **Saves:** 3 Slots mit `{ version, name, created, playtime, meta, run? }`. Browser: localStorage `legion.campaign.slot.N`. Desktop: `%APPDATA%/Legion Pixel/saves/slot-N.json` (erst daneben geschrieben, dann getauscht; die vorige Fassung bleibt als `.bak`). Beschädigte Slots werden angezeigt, nie geöffnet oder überschrieben; löschen nur mit Rückfrage. Der alte Einzel-Autosave wandert in Slot 1. Run-Version 3 (v1 und v2 werden gelesen).

**Wo was steht:** `shared/src/campaign/`: `pack.ts`, `run.ts` (Übergänge), `ops.ts` (Bausteine, auch für Events), `map.ts`, `relics.ts`, `curses.ts`, `events.ts`, `story.ts`, `talents.ts`, `meta.ts`, `achievements.ts`, `profile.ts`, `rules.ts` (Werte, `TUNING`), `checks.ts` (`contentProblems()`: prüft Texte, Ids und Abläufe eines Builds; läuft in den Tests hier und in `full/`). Client: `client/src/campaign/` (`CampaignScene.ts`, `hub.ts`, `save.ts`, `pack.ts`).

**Balance (Headless, 95 Runs, Bot spielt):**

| | Akt 1 | Akt 2 | Akt 3 | Finale = Sieg |
|---|---|---|---|---|
| vor dem Abgleich | 41 | 29 | 20 | 20 (21 %) |
| Normal jetzt | 62 | 41 | 32 | 24 (25 %) |
| Hard jetzt | 29 | 16 | 11 | 8 (8 %) |
| Demo (nur Akt 1) | 64 (67 %) | – | – | – |

- Gesetzt (`TUNING` in `rules.ts`, Finale im Paket): Aktbosse 70 % HP, Basis-Income × Aktnummer, Finale 28 Creeps (bei 20 gewannen 31 von 32 Ankommenden, bei 40 nur 7), Hard +15/+10 % (mit +25/+15 % nur 3 Siege).
- Mehr Income allein brachte nichts (×1,25: 45 statt 41 in Akt 1). Stärkerer König ab Akt 2 (Rüstung/Tempo wie klassisch) ebenfalls nicht messbar: verworfen.
- **Nicht erreicht:** Der Plan wollte 35–50 % Siege und jeden Builder mit mindestens 1 von 5. Stand: 25 %, und Feral, Grove, Order, Spectral, Sylvan, Tidal, Tinker gewinnen mit dem Bot keinen Run. Feral, Order, Spectral, Grove fallen schon bei Welle 7–8 (Fernkampf-Starter, bekanntes Bot-Problem), Tinker am ersten Boss. Hier fehlt weiter das Spielgefühl: erst spielen, dann an Zahlen drehen.
- In Akt 2 enden Runs vor allem bei Welle 17–18 (Patchwork Golem, Muck Slinger), nicht am Boss.

**Offen:**
- Echte Durchläufe der Akte 2–3 von Hand (bisher: Headless komplett, im Browser Übergänge, Events, Shop, Hub, ein Autopilot-Knoten).
- Schwache Builder (siehe oben), Boss-Härte nach Gefühl.
- Builder in der Demo: alle offen (wie bisher). Vollversion: 3 Starter. So belassen?
- Der König hat kein Portrait; ein eigenes Faceset wäre schöner als Brams Berichte.
- Später: Koop, Daily-Seed, Prophet als Draft-Builder, Lokalisierung (Font ohne Umlaute).

## Kapitel I – The Last Watch

Der normale Einstieg über CAMPAIGN führt zuerst ins Grenzdorf. Die Story ist ein eigenes Kapitel mit sechs einzeln gespeicherten Wellen. Ein Sieg öffnet den Hub und den Run (*The Long Road*). Spielstände der bisherigen Kampagne bleiben spielbar.

| Welle | Gegner | Lohn und Fortschritt |
|---|---|---|
| 1 | 4 Shellbacks | 60 Gold und Rifler im Baumenü |
| 2 | 8 Bog Gobblers | 60 Gold |
| 3 | 8 Dune Stingers | Schmiede retten und Pip zum Gearknight befördern oder den Wachposten retten und Vale mit Schadensaura gewinnen |
| 4 | 12 Spinehogs | 85 Gold. Ab dieser Bauphase dürfen Truppen kostenlos umgestellt werden. |
| 5 | 16 Gale Hawks | 125 Gold für die letzte Vorbereitung im Dorf |
| 6 | Bellbreaker | Ein Golem mit Flächenschaden. Je nach Rettung kann Pip vor dem Kampf Gearknight oder Cog Templar werden. |

- Start mit 25 Gold und einem Cogling. Jede Bauphase wartet auf GO und stoppt die Simulationszeit. Es gibt keine Kopfgelder, passives Einkommen, Arbeiter, Farmen, Königsupgrades oder Drafts.
- Die Lebenspunkte des Torwächters bleiben zwischen den Wellen erhalten. Fällt das Tor, kostet das eine von drei Barrikaden. Die Welle beginnt mit der vorherigen Truppe, ihrem Gold und einem erholten Torwächter erneut. Die dritte Niederlage beendet den Durchlauf.
- Die Regeln stehen in `shared/src/campaign/watch.ts` und `run.ts`. Die Tests in `watch.test.ts` spielen beide Wege durch. Dialoge und Dorf liegen in `client/src/campaign/CampaignScene.ts` und `village.ts`. Die Freischaltung steht im Profil des Slots (`meta.watch`, mit der gewählten Rettung).
- Der Direktstart mit `?campaign&builder=clockwork&seed=7` bleibt ein Testzugang zum Run (`&act=2`, `&hard`). Mit `?campaign` beginnt der reguläre Einstieg.

## Verlauf: M0 und M1 (November 2026)

Akt 1 ist von Start bis Boss spielbar (Menü CAMPAIGN oder `?campaign`). Technik siehe `CLAUDE.md` (Abschnitt Architecture, Campaign).

Umgesetzt:
- **M0**: optionale Sim-Hooks `GameConfig.campaign` (nur Team 0, Wellen-Ausschnitt, Start-Snapshot, Elite-Affix), `game.campaignState()`, `game.pve`. Der Golden-Test (`shared/src/sim/golden.test.ts`) pinnt drei klassische Bot-Partien, eine davon durch die Arena nach Welle 10.
- **M1**: Karte (6 gemischte Zeilen, Rest-Zeile, Boss), Knoten Battle, Elite (5 Affixe), Shop, Rest, Treasure, Boss. Dazu Draft, 7 Relikte und König-HP über den Run. Ein Autosave hält den Run (Profil-Slots kommen in M2). Ein abgebrochener Kampf startet am Knotenanfang neu.

Entscheidungen beim Umsetzen (weichen teils von unten ab):
- **Start** mit beiden Einheiten aus T1 und T2 des Builders. Einige T1 sind reine Support-Einheiten (z. B. die Pop Mine von Tinker) und halten Welle 1 allein nicht.
- **Draft:**
  - Jeder Builder hat genau 6 Basis-Fighter. Fehlende eigene im Tier-Fenster kommen zuerst, höchstens 2 pro Draft; der Rest kommt aus anderen Buildern.
  - Tier-Fenster in Akt 1: T1–3, bei Elite und Boss +1.
  - Roster-Cap 10. Beim Ersetzen bleiben gebaute Einheiten stehen.
- **Wellen:** Wellen laufen fortlaufend, nur Kämpfe bringen sie weiter. Battle und Elite spielen die nächsten 2 Wellen; Loot, Shop und Rest überspringen nichts. Nach Welle 9 wiederholen weitere Kämpfe die Wellen 8–9, der Boss spielt Welle 10. Die Karte garantiert mindestens 4 Kämpfe pro Pfad (`MIN_FIGHTS`). Zuerst hing die Welle an der Kartenzeile: Wer Umwege nahm, kam zu schwach in Welle 8 an.
- **Karte:** Pro Zeile gibt es höchstens 1 Elite, 1 Shop und 1 Rest.
- **Income:** `incomeAt(welle) = 4 + 2·welle` als Basis pro Knoten. König-Upgrades geben weiter +3.
- **König:** Wellen-Buffs und Grants sind aus, weil sich Wellennummern über Knoten wiederholen. Der König wächst nur über Upgrades und Relikte.
- **Preise (Lumber):** Relikt 90, Heilung 50 (+25 %), Rekrut 60. Draft überspringen: +20. Rest: +30 % HP oder +1 Wisp.

Headless-Sim (`npx tsx tools/campaign/sim.ts all 5`, Stand 12.11.2026): 42/95 Runs gewonnen (44 %). Die Sim spielt den Klassik-Bot, gibt Fernkämpfern aber nie mehr Gold als der Front; mit dem reinen Bot (`--bot`) baut sie nur nach Preis und Typ. `--trace` zeigt jeden Kampf (Wellen, Leaks, Armee, Gold).

Stand 04.12.2026 mit 7 s Leak-Weg zum König (`leakDelayMs`): unverändert 42/95. Der Weg verschiebt nur, wann Leaks ankommen; das „Alles oder nichts“ unten löst er nicht.

Befunde (11.11.2026, noch mit einem wählbaren Starter und Elites ab Zeile 3: 38/95):
- **Starter-Falle:** Ein Fernkämpfer als einziger Starter (Grove, Order, Warclan: der teurere der beiden) leakte schon in Welle 1–2 rund 25 Creeps und starb in Welle 3–4. Deshalb startet ein Run jetzt mit beiden Startern (T1 + T2), ohne Auswahl.
- **Wellen 5–6 (Gale Hawk):** Hier enden die meisten Runs, früher vor allem an einer Elite in Zeile 3 mit nur 3 Fightern im Roster. Elites kommen jetzt erst ab Zeile 4; die Wellen 5–6 bleiben auch als normaler Kampf die häufigste Todesstelle.
- **Alles oder nichts:** Bricht die Linie, leaken 20+ Creeps und der König stirbt in derselben Welle. König-HP ×2 brachte nur +3 Siege, doppelter Königsschaden +10: Der König verliert nicht langsam HP, die Run-HP wirken kaum als Puffer.
- **Boss:** Drei Leaks der Warlord-Bosse töten den König.
- **Spreizung:** Wildfolk, Umbral, Abyss, Warclan, Clockwork 5/5; Feral, Order, Tidal, Grove, Spectral, Crypt, Tinker 0/5. Ein Teil davon ist der Bot (billige T1 in Masse, bis das Food voll ist), kein sicheres Balance-Signal.

Für M4 mit Spielgefühl nachjustieren.

## 1. Ziel und Leitplanken

- **CAMPAIGN** ist ein zusätzlicher Solo-Modus im Hauptmenü. Ein Run dauert ~45–60 min: 3 Akte auf einer Lane gegen Wellen, mit Draft, Relikten und Events. Zwischen den Runs gibt es Meta-Progression in Profil-Slots.
- Die klassischen Modi (AP/AR/SD/All Prophet, online und solo) bleiben **unverändert**. Ein Golden-Test stellt sicher, dass klassische Partien mit festen Seeds vor und nach jeder Kampagnen-Änderung identisch ablaufen.
- Die Sim bleibt deterministisch. Ein Run hat einen Seed, jeder Knoten leitet seinen Seed daraus ab.
- Namen und Texte sind eigene Erfindungen (Englisch, wie die UI). Keine Blizzard-Inhalte.
- Koop kommt später, die Architektur soll es zulassen (Abschnitt 10).

## 2. Run-Ablauf

```
Titel → CAMPAIGN → Slot wählen → Hub (Talente, Freischaltungen)
  → Builder wählen → Akt 1: Karte → Knoten … → Boss
  → Akt 2 → Akt 3 → Sieg   (oder: König tot = Niederlage)
  → Renown-Abrechnung → Hub
```

| Akt | Wellenstufen | Boss | Dauer |
|---|---|---|---|
| 1 | 1–9 | Warlord Ignis (Welle 10) | ~15–20 min |
| 2 | 11–19 | Shell Dragon (Welle 20) | ~15–20 min |
| 3 | 21–29 | Mountain Titan (Welle 30) | ~15–20 min |
| (Finale, später) | – | Abyss Lord (Welle 31) | Freischaltung |

Die Creeps kommen aus den bestehenden `WAVES` in `shared/src/data/legion.ts`. Die Wellen laufen **fortlaufend**: Jeder Kampf spielt die nächsten Wellen, Umwege über Loot, Shop oder Rest überspringen keine. Jeder Pfad hat mindestens 4 Kämpfe, damit das Heer vor dem Boss genug gewachsen ist.

## 3. Karte und Knoten

Jeder Akt hat eine eigene, geseedete Karte, die von Anfang an sichtbar ist. Sie hat 8 Zeilen mit je 2–4 Knoten, verzweigte Pfade (man wählt jeweils einen der verbundenen Knoten der nächsten Zeile) und oben den Boss.

| Knoten | Inhalt | Lohn |
|---|---|---|
| **Battle** | 2 Wellen der Zeilenstufe | Gold aus den Wellen + Draft |
| **Elite** | 2 Wellen + Affix (siehe unten) | Draft + Relikt |
| **Shop** | Fighter, Relikte, König-Upgrades, Heilung, Roster-Slot entfernen; bezahlt mit Lumber | – |
| **Event** | Textszene mit 2–3 Optionen (Abschnitt 6) | je nach Wahl |
| **Rest** | entweder **Heal** (König +30 % HP) oder **Train** (ein Gratis-Upgrade bzw. +1 Worker) | – |
| **Treasure** | 1 Relikt aus 2 zur Wahl | Relikt |
| **Boss** | Aktboss-Welle | Draft (höheres Tier) + Boss-Relikt + volle Heilung beim Aktwechsel? (offen) |

Regeln für den Generator:
- Zeile 1 ist immer ein Battle.
- Direkt vor dem Boss liegt immer ein Rest.
- Es gibt mindestens einen Shop pro Akt.
- Elites kommen frühestens in Zeile 4.
- Zwei Nicht-Kampf-Knoten folgen nie direkt aufeinander.

**Elite-Affixe** sind Modifier auf den Creeps einer Welle. Technisch nutzen sie `UnitState.mods`/`granted`, die es schon gibt (heute nur für Könige):
- **Armored**: +Rüstung
- **Swift**: +Laufgeschwindigkeit
- **Regenerating**: +Regen
- **Shielded**: Nova-Schild beim Spawn
- **Thorny**: Thorns
- **Horde**: +30 % Anzahl, −20 % HP

## 4. Kampf im Run

- Es ist die bestehende Sim mit einer einzigen eigenen Lane und dem eigenen König.
- Bauen, Upgraden und Verkaufen funktionieren wie klassisch.
- Die Armee bleibt über alle Knoten eines Runs stehen.
- Gold aus den Wellen (Levelbonus) bleibt erhalten.
- Leaks laufen zum eigenen König und schaden ihm. **Die König-HP bleiben über den ganzen Run erhalten.** Heilung gibt es über Rest, Shop, Events, Relikte und König-Regen. Stirbt der König, ist der Run vorbei.
- Es gibt **keine Mercs/Sends und keine Arena**.
- **Lumber** kommt weiter von den Workern und ist die Run-Währung: Shop, Draft-Rerolls, König-Upgrades.
- Ohne Sends fehlt die klassische Income-Quelle. Kandidaten:
  - ein Basis-Income, das pro Akt steigt
  - ein Zins-Relikt
  - Train beim Rest

  Das wird per Headless-Simulation entschieden (offen).

## 5. Draft und Roster

- **Start:** Man wählt einen freigeschalteten Builder und beginnt mit dessen Tier-1- und Tier-2-Fighter (ohne Auswahl: ein einzelner Fernkämpfer als Starter hielt die ersten Wellen nicht).
- **Nach jedem Kampfknoten** wählt man 1 aus 3 Fightern. Alternativ überspringt man und bekommt dafür Lumber.
  - Herkunft: ~80 % aus dem eigenen Builder-Pool, ~20 % aus anderen *freigeschalteten* Buildern.
  - Tier-Gewichtung: Akt 1 = T1–2, Akt 2 = T2–4, Akt 3 = T4–6. Elites und Bosse liefern ein Tier höher.
  - Reroll kostet Lumber (Kosten steigen pro Akt).
- Ein gedrafteter Fighter bringt seinen **Upgrade-Baum** mit (`upgradesTo`), die Builder-Identität bleibt also erhalten.
- **Roster-Cap: 10**. Das passt in das 4×3-Build-Grid, die restlichen Slots sind für Reroll und Ähnliches. Ist das Roster voll, ersetzt man einen Fighter (bereits gebaute Einheiten bleiben stehen).
- Technisch ist das `PlayerState.fighters`, wie beim Prophet. Die Build-Prüfung `player.fighters.includes(unitId)` (`game.ts`) funktioniert unverändert.
- Chimera funktioniert wie sie ist (Morph-Eier schlüpfen über `morphPool`).

## 6. Relikte, Flüche, Events

### Relikt-Kategorien

- **Stat**: Multiplikator mit Filter (Tier, Builder, Melee/Ranged, Rüstungstyp)
- **Grant**: verleiht eine der 12 Ability-Arten (`shared/src/sim/abilities.ts`) an gefilterte Einheiten
- **Economy**: Zinsen, Lumber, Rabatte, Verkaufswert
- **King**: HP, Regen, Upgrades
- **Draft**: mehr Optionen, Rerolls, Tier
- **Risk**: starker Bonus mit eingebautem Fluch

Seltenheiten: Common, Rare, Boss (nur von Bossen).

### Beispiel-Relikte

| Name | Seltenheit | Effekt |
|---|---|---|
| Whetstone | Common | Melee +8 % Schaden |
| Fletcher's Kit | Common | Ranged +10 % Angriffstempo |
| Tin Crown | Common | König +15 % Max-HP |
| Piggy Bank | Common | Bei Wellenende +5 % Zinsen auf ungenutztes Gold (max. 25) |
| Woodsman's Axe | Common | +1 Lumber pro Worker-Tick |
| Lucky Clover | Rare | +1 Draft-Option |
| Veteran's Medal | Rare | Upgrades 15 % billiger |
| Vampire Fang | Rare | Alle Melee 8 % Lifesteal |
| Frost Charm | Rare | Ranged-Treffer verlangsamen kurz |
| Bramble Cloak | Rare | Tier-1/2-Fighter bekommen Thorns |
| Old War Banner | Boss | Aura: +2 Rüstung für alle Fighter |
| Cursed Idol | Boss/Risk | Alle Fighter +25 % Schaden, Creeps +15 % HP |

### Flüche

Flüche kommen aus Events und Risk-Relikten:
- **Leaky Roof**: König-Regen 0
- **Heavy Pockets**: −1 Draft-Option
- **Swarm**: +1 Creep pro Welle
- **Rusty Tools**: Worker sammeln 20 % weniger

### Beispiel-Events

Ton: leicht und charmant, 2–3 Optionen pro Event.

1. **The Wandering Merchant**: Tausche einen Roster-Fighter gegen einen zufälligen eine Tier-Stufe höher – oder kaufe ein Relikt für Lumber – oder geh weiter.
2. **A Goblin Asks for Directions**: Hilf ihm (−30 Gold, 50 % Chance auf ein Relikt) oder schick ihn weg.
3. **The Sleepy Dragon** (Akt 2): Schleich vorbei – oder stups ihn an (Elite-Kampf mit großer Belohnung).
4. **Training Grounds**: Eine Einheit bekommt ein Gratis-Upgrade, der König verliert 10 % HP.
5. **The Lost Recruit**: Ein Gratis-Fighter (Tier +1) kommt ins Roster, dazu ein zufälliger Fluch.
6. **The Fortune Teller**: Für Lumber werden die Affixe aller Elites des Akts aufgedeckt und der nächste Draft bekommt +1 Option.
7. **Royal Banquet**: König +30 % HP – oder dauerhaft +1 Worker-Limit.
8. **A Mysterious Egg**: Bekomme ein Morph-Ei (Chimera-Mechanik) ins Roster.
9. **Friendly Rival**: Die nächsten 2 Drafts kommen aus einem anderen Builder-Pool.
10. **Shrine of Echoes**: Opfere ein Relikt und wähle dafür eins aus 3 neuen.

## 7. Meta-Progression (pro Profil)

**Renown** (Arbeitsname) ist die Meta-Währung. Man bekommt sie nach Fortschritt, **auch bei einer Niederlage**. Vorschlag:
- 1 pro geschaffter Welle
- +5 pro Elite
- +15 pro Boss
- +25 für einen Run-Sieg

Renown fließt in drei Bereiche:

1. **Builder freischalten**
   - Man startet mit 3 Buildern. Vorschlag: die 3, die in Bot-Sims (`tools/shorts/scout.ts`) in den Wellen 1–10 am stabilsten sind.
   - Die übrigen gibt es für Renown (gestaffelt 50–150) oder über Bedingungen, z. B. „Akt 2 mit Frost schaffen“ oder „ein Run mit 3 Tidal-Fightern“.
   - Prophet folgt später als reiner Draft-Builder: Er startet ohne eigenen Pool und draftet quer durch alle Builder.
2. **Talentbaum**: ~15 kleine, dauerhafte Boni in drei Ästen. Absichtlich klein, damit Können wichtiger bleibt als Grind.
   - **Treasury**: Startgold +25 (×3), +1 Start-Worker, Shop −10 %
   - **Crown**: König +5 % HP (×3), Rest heilt +10 %, König-Regen +1
   - **Scouting**: +1 Draft-Reroll pro Akt, Elite-Affixe sichtbar, Start mit 2 statt 1 Einheit, Start-Relikt aus 3 wählen
3. **Pool-Erweiterung**: Meilensteine bringen neue Relikte, Events und Knotenvarianten in den Pool, z. B. „Akt 1 geschafft → Treasure-Knoten“, „10 Elites → Rare-Relikte im Shop“, „Akt 3 geschafft → Finale freigeschaltet“.

Bewusst nicht geplant (später vielleicht): Ascension-Stufen und Kosmetik.

## 8. Story

- **Ton:** leicht und charmant, im SNES/FF6-Stil.
- **Präsentation:** Eine Berater-Figur mit Portrait und Textbox (Ninja-Adventure-Facesets: 234 im Pack, `client/public/assets/ninja/Actor/**/Faceset.png`) kommentiert Akt-Intros und -Outros, Bosse und Events.
- **Rahmen (Vorschlag):** Das kleine Königreich des Spielers wird von Horden überrannt. Jeder Akt ist eine Region mit eigenem Bodenstil, passend zu den Creeps der Wellenstufe. Der König ist eitel, aber liebenswert, der Berater trocken.
- **Umfang MVP:** 3 Akt-Intros, 3 Boss-Sprüche, 1 Sieg- und 1 Niederlagen-Text, alles kurz.
- **Sprache:** Englisch. Der Bitmap-Font hat keine Umlaute, i18n kommt später.

## 9. Speicherstände

- **3 Profil-Slots.** Jeder Slot hat eigene Meta-Progression und höchstens einen laufenden Run.
- Slot-Inhalt:
  ```ts
  { version, name, created, playtime,
    meta: { renown, builders, talents, pool, stats },
    run?: RunState }
  ```
- **Autosave** nach jedem Knoten und nach jeder Meta-Änderung (Talent gekauft, Builder freigeschaltet). Ein manuelles Speichern gibt es nicht.
- **Abbruch mitten im Knoten** (Tab zu, Absturz): Beim Fortsetzen beginnt der Knoten von vorn, mit demselben Seed. Dieselben Wellen und Draft-Optionen verhindern Save-Scumming.
- **Run-Snapshot nur an Knotengrenzen.** Dort ist Bauphase und es sind keine Creeps unterwegs, das hält den Snapshot klein. Er enthält:
  - platzierte Einheiten (id, Position, Upgrade-Stand)
  - Gold, Lumber, Worker, Farm-Level
  - König-HP und -Level
  - Roster, Relikte, Flüche
  - Karte, Position und besuchte Knoten
  - Run-Seed und Statistik
- **Speicher-Backend** über ein kleines `SaveStore`-Interface (`list/load/save/delete`). Die erste Umsetzung nutzt localStorage, das funktioniert auch in Electron (liegt dort im userData-Ordner). Später kommen eine Datei im App-Datenordner (mit Phase 1 abstimmen) und Steam Cloud dazu. JSON-Export/-Import als Backup ist optional.
- Jedes Save trägt ein **Versionsfeld** mit Migrationsfunktionen. Ein kaputtes oder unbekanntes Save wird nie überschrieben, sondern als „beschädigt“ angezeigt.
- **Löschen** nur mit Bestätigung im Spiel (kein Browser-Dialog).

## 10. Technik

### Neue, reine Module in `shared/src/campaign/`

Sie sind deterministisch und mit Vitest testbar:
- `run.ts`: `RunState` und Übergänge (`startRun`, `enterNode`, `finishNode`, `applyReward`, …), reine Funktionen
- `map.ts`: Kartengenerator (Seed → Akt-Karte, Regeln aus Abschnitt 3)
- `relics.ts`, `curses.ts`, `events.ts`, `talents.ts`: Daten und Effekte
- `meta.ts`: Renown-Abrechnung, Freischaltungen
- `save.ts`: Schema, Version, Migration

### Relikte als GameData-Transformation

Wo möglich, kopiert ein Relikt die `GameData` und ändert sie: Stats skalieren, Abilities an Unit-Defs hängen, `rules` überschreiben. Das Muster gibt es schon (`?fast` in `client/src/scenes/BattleScene.ts:164`, `withRules` in `shared/src/sim/game.test.ts`). Stat-, Grant- und Economy-Relikte brauchen so **keine Sim-Änderung**.

### Minimale Sim-Hooks

Alle Hooks sind optional in `GameConfig`. Fehlt das Feld, läuft das Spiel klassisch:
- **PvE ohne Gegnerteam.** Heute baut der Game-Konstruktor immer zwei Könige (`game.ts:203`), und Arena und Sends setzen ein zweites Team voraus.
- **Wellenauswahl:** Liste von Wellenstufen pro Knoten, Ende nach N Wellen statt `finish()` nach Welle 30.
- **Start-Snapshot:** Einheiten, Ressourcen, König-HP und -Level.
- **Affixe:** Mods und Grants für gespawnte Creeps (`spawnAttacker`, `game.ts:998`).
- **Golden-Test** für die klassischen Modi.

### Ein Codepfad für Spielen und Laden

Jeder Knoten baut eine frische `Game` aus dem `RunState`-Snapshot. Damit wird Save/Load bei jedem Knoten mitgetestet, statt als selten genutzter Sonderweg zu verrotten.

### Client

- `CampaignSession` auf Basis von `LocalSession` (`client/src/session/LocalSession.ts`)
- neue Szenen: **Slot**, **Hub**, **RunMap**, **Reward**
- Menüpunkt CAMPAIGN in `TitleScene.show('main')`
- Draft, Relikt-Wahl und Events über die bestehenden `showBanner`/`showChoices`, wo das reicht
- Layout 480×270, touch-tauglich (Kampagne = Mobile-Modus)
- In der HUD-Topbar werden König-HP (Run), Lumber und eine Relikt-Leiste sichtbar.

### Balancing

Ein Headless-Run-Simulator `tools/campaign/sim.ts` (Muster `tools/shorts/scout.ts`): Der Bot spielt die Kämpfe (`botCommands` funktioniert für jede Seat), dazu kommen einfache Heuristiken für Pfad, Draft, Relikte und Shop. Ausgabe: Siegquote und mittlere Akt-Erreichung pro Builder über N Seeds. Daran werden Renown-Raten, Income und Elite-Stärke eingestellt.

### Koop später

`RunState` ist pro Spieler indiziert (Roster, Relikte, Lane), Karte und König sind gemeinsam. Die Sim kann schon mehrere Spieler pro Team. Online-Koop wäre dann ein `LegionRoom`-Ableger, der `RunState` statt Lobby-Modus fährt.

### Mit Phase 1 (Standalone, Cloud-Session) abstimmen

Die Kampagne lebt fast nur in neuen Dateien. Gemeinsame Berührungspunkte:
- `TitleScene` (Menüpunkt)
- `SaveStore`-Backend
- ggf. `package.json`

## 11. Meilensteine

| | Inhalt | Fertig wenn |
|---|---|---|
| **M0** | Sim-Hooks (PvE-Lane, Wellenauswahl, Snapshot, Affixe) + Golden-Test | Klassik-Seeds identisch; ein PvE-Knoten läuft headless |
| **M1** | Vertical Slice: 1 Akt, Karte, Battle/Rest/Shop/Boss, Draft, 5 Relikte, König-HP über den Run | Akt 1 im Browser von Start bis Boss spielbar |
| **M2** ✔ 16.12. | 3 Profil-Slots, Autosave, Renown, Builder-Freischaltung, Hub | Run abbrechen und fortsetzen klappt; Builder-Freischaltung klappt |
| **M3** ✔ 16.12. | Inhalt: 3 Akte, Elites + Affixe, 10 Events, 26 Relikte, Flüche, Talentbaum, Story-Szenen | kompletter Run 45–60 min (Dauer noch nicht von Hand gemessen) |
| **M4** teils | Balance per Headless-Sim ✔, Musik ✔, Controller ✔; Mobile-Check und Spielgefühl offen | Siegquoten im Zielkorridor (25 % statt 35–50 %), keine Console-Fehler ✔ |
| Später | Incremental-Schicht („Festung“, produziert Renown zwischen Runs), Ascension, Finale, Prophet-Draft-Builder, Daily-Seed-Run, Koop, Steam-Achievements | – |

## 12. Offene Entscheidungen

- ~~Welche 3 Starter-Builder~~ → Clockwork, Wildfolk, Warclan (Vollversion; Demo alle)
- ~~Roster-Cap / Ersetzen~~ → Cap 10, gebaute Einheiten bleiben
- ~~Wellen pro Knoten~~ → Battle 2, Elite 2 + Affix
- ~~Volle Heilung beim Aktwechsel~~ → +50 % nach dem Boss
- ~~Income-Quelle ohne Sends~~ → steigendes Basis-Income, Werte per Sim/Spielgefühl justieren
- Boss-Härte: Bosse haben 70 % HP und keine Wache; nach Gefühl prüfen
- ~~Renown-Raten und Freischaltkosten~~, ~~Talentliste~~ → erste Fassung in `meta.ts` und `full/meta.ts`
- ~~Story~~ → Berater Bram, Regionen siehe oben; der König bleibt namenlos
- Incremental-Schicht: ja oder nein, Entscheidung nach M3
