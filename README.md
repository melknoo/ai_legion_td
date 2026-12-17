# Legion Pixel

Multiplayer browser tower defense in a SNES/FF6 pixel style: build fighters on your lane, send mercenaries to the enemy, defend your king. Solo against bots or online, 1v1 up to 4v4.

Inspired by the Warcraft III custom map *Legion TD Mega*. A fan project, not affiliated with Blizzard Entertainment or AutoAttack Games; builders, fighters and art are our own (art from a CC0 pack, see Credits).

Play: https://legion.schleiweb.de

- `shared/` – deterministic game simulation, content (`src/data/legion.ts`) and the wire protocol
- `server/` – Colyseus 0.18 game server: lobby + authoritative simulation, bots fill empty seats
- `client/` – Phaser 4 + Vite client (local play vs. a bot, or online via the server)
- `tools/map-extract/` – pipeline that extracted the original map data (raw data stays in the gitignored `reference/`).
  Fighters are generated: names/sprites in `rename-fighters.json` + `rename-parts/*.json`, then
  `node tools/map-extract/export-fighters.mjs reference/analysis/builders.json tools/map-extract/rename-fighters.json shared/src/data/fighters.generated.ts client/src/assets/sprites.generated.ts client/public/assets/ninja`.
  Abilities per builder live in `shared/src/data/abilities/`.
- `docs/mechanics.md` – mechanics specification

## Run

```sh
npm install
npm run dev          # client, http://localhost:5173 (also reachable from the LAN)
npm run dev:server   # game server on :2567 (needed for online play)
npm test             # simulation tests
npm run typecheck
```

- Open `http://localhost:5173`: the title menu offers a solo game (1v1 to 4v4 with bots), creating an online game (with a name, public or private), joining one from the list of open public games or by room code (or pasted invite link), and setting your name.
- Online rooms: the host picks the mode (All Pick, All Random, Single Draft, All Prophet, Prophet Shuffle: everyone is a Prophet and rolls new fighters after every wave), adds bots, switches the room between public (listed for everyone) and private (code/link only) and starts; others pick team and builder and get ready. Friends on your network use your LAN IP instead of localhost. A dropped player (reload, lost network) can rejoin a running game within 60 s: the tab keeps the reconnection token (`client/src/net/rejoin.ts`) and a bot plays the seat meanwhile.
- Deep links: `?room=CODE` joins, `?online` creates a private room, `?builder=grove&size=2&mode=ar` (`ap`, `ar`, `sd`, `apr`) starts a solo game directly.
- Dev options: `?fast` (short build phases), `?timeout` (setTimeout game loop for throttled/background windows), `?showcase` (bots only, 9:16 canvas and clip recording for Shorts, parameters in `docs/shorts.md`), `?auto` (a bot plays your seat in a normal solo game with HUD; `seed`/`wave` as in showcase, for screenshots and promo clips; also in campaign battles), `?campaign` (opens the campaign; `&builder=x&seed=n` starts a run at once, `&act=2` in that act with gold and the builder's roster, `&hard` on hard; in dev `&acts=3` plays three acts and a finale with the demo's content).
- Server smoke test: `cd server && npx tsx scripts/smoke.ts` (with the server running).

## Campaign

**Campaign** has three save slots. Each holds its own village, records and one active run. Clearing *The Last Watch* opens two routes. *The Long Road* continues with Pip and the survivor you rescued. *Free Run* starts a fresh expedition with a builder of your choice and the original economy.

- Follow the branching map, recruit fighters, meet travellers, collect relics and fight the boss of each act. Your army and the king's health carry between encounters. The guard normally caps damage to the king at 35% of his maximum health per wave. Bosses bypass the guard.
- This repo is the **demo**: the prologue and act 1. The **full game** adds acts 2–3, the Rift, more relics, events and curses, talents and builder unlocks for renown (earned by every finished run), and a second difficulty. Its content lives outside this repo in a private `full/` folder (gitignored): only `npm run dev:full` (dev server) and the `desktop:full` scripts build it; every other build is the demo, and the public web build and the server image fail if they would contain it. See [the campaign notes](docs/campaign.md) and [the release notes](docs/release.md).
- Run `node --experimental-transform-types tools/campaign/sim.ts all 5 --story=forge` on Node 24 for five seeds per builder. Use `--story=post` for the other rescue or omit the story flag for Free Run. Add `--demo`, `--hard`, `--trace` or `--second-choice` to test a specific path.

### The Last Watch

Choose **Campaign → a slot → Start the Last Watch** for a six-wave story chapter. Place Pip with your 25 gold, then press GO when ready. Each wave pays a fixed reward. After wave three, save the forge or the watchpost. From wave four, select a fighter and then an empty tile to reposition for free. Before facing Bellbreaker, select Pip to promote him.

The game saves between waves and at the rescue. Leaving a fight restarts that wave. Losing the gate costs a barricade, and losing the third ends the chapter. Victory opens the hub and *The Long Road*.

### The Long Road

After the Bellbreaker, the first story expedition leaves with Clockwork, Pip's current armour, 60 gold and no workers. The other defenders stay at the gate. Save as many carts as possible in two short waves to reach the lumber camp. At the bridge, the smith needs a fixed defence budget while the captain wants you to rescue a missing patrol.

- During planning, select any fighter and then an empty tile to move. Press GO when ready. Night watches are timed.
- At a draft, **Army** or ↑ opens the formation and roster. Inspect by pointer or ← / →. Return with Enter or Esc. **More** or ↓ cycles through extra offers. Number keys select a card on the current page. **Hide** or Esc puts the offer aside to look at the map and roster (hover a face for its stats). With a full roster the swap shows both fighters and asks before one is dropped.
- Choose **Home** on the map to return to the village. Each new facility offers a service. Pick one with **Village** or → before the next expedition. New story runs can recruit other unlocked builders.

## Controls

The HUD also supports mouse controls.
- Command card `Q W E R` / `A S D F` / `Y X C V` (`Z` works for `Y` on QWERTY) or click a portrait: arm a fighter / send a merc; click a tile to place one, hold `Shift` to place several
- The command card has three tabs on its left: `1` BUILD (fighters for gold), `2` SEND (sends for lumber; `2` again, a click on the open tab or `N` turns the page) and `3` KING (wisp, farm and the king's HP/attack/regen upgrades). Sends work in the build phase too; each build phase opens on BUILD, each wave on SEND
- Prophet (or the All Prophet / Prophet Shuffle modes): one random fighter per tier; `V` rerolls them (7 times, rising gold and lumber cost)
- `L` or the wave counter in the top-left (build phase): READY. Solo the wave starts at once; online it starts once every human player is ready ("READY 1/2"; again: take it back). The campaign has its GO tab (`2`) instead
- `T` or the `?` button in the info panel's corner: attack-vs-armor damage chart. Slot corners show attack type (icon) and armor (shield) in their type colours; a green/red backing means strong/weak against the coming wave
- `I` or the wave button in the top bar (next to the king bars): pin the next wave's preview in the info panel; click again, `Esc` or selecting a unit unpins it
- click a unit to select it (any unit, including creeps and enemies; hover shows its HP and stats); a dashed red line and ring mark what the selected or hovered unit attacks; `U` upgrade (first choice; the buttons under the info panel show all of them), `Del` sell. Units inside an aura carry small coloured pips over their HP bar, and the info panel lists the aura bonuses
- damage numbers only show hits by your own units; your own units flash red when they are hit
- `Esc` / right click: cancel placement and selection; with nothing selected `Esc` pauses a solo or campaign game
- `P` or the `P` button in the top bar: pause menu (solo and campaign only: resume, options, how to play, quit / back to the map). Without it the game keeps running in the background, also in an inactive tab or behind other windows
- `B` buy wisp, `G` farm, `H/J/K` king HP/attack/regen: the KING tab's buys, from any tab
- `SPACE`: jump to my lane (again: my king)
- `O` or the `O` button in the top bar: options (sound on/off, volume, screen shake, tips; turning tips back on replays them, HOW TO PLAY opens the rules pages); also on the title screen, which has its own HOW TO PLAY entry
- Online: `Enter` team chat, `Shift+Enter` all chat (`Tab` switches while typing, `Esc` cancels); hotkeys pause while typing. The lobby has an all chat and a NAME button to rename yourself before the start
- Every game opens with a short intro card (builder, team, goal in two lines); your own fighters, lane frame and names are gold, everyone else wears their team colour (WEST blue, EAST red)
- The battlefield is one map with every area stacked top to bottom: your lane, ally lanes, your king, the arena battle, the foe king, foe lanes (`client/src/render/fieldMap.ts`). The view shows one whole lane at a time: mouse wheel, `↑`/`↓` or `TAB`/`Shift+TAB` step to the next area, the minimap (bottom right of the HUD, one bar per area) jumps there on click (drag to scroll; it settles on the nearest area). No edge scrolling
- Creeps and sends are drawn at 0.75 of their size, so the fighters stand out
- `M` (solo and campaign): game speed x1/x2/x3, also OPTIONS → GAME SPEED
- Number pad `4 6 8 2`: a cursor over the build grid, `5` acts on its tile (place the armed fighter, select or move one); `Page Up`/`Page Down` step through the command card, `,`/`.` change its tab
- `R` restart after game over
- Gold, lumber, income and food sit in the top bar; the HUD below the field holds the command card, the info panel and the minimap
- Menus/HUD are laid out at 480x270 and drawn 2x on a 960x540 canvas, the field at 2x

Controller (`client/src/ui/gamepad.ts`; buttons become the keys above, so every screen works):
- menus: d-pad or left stick moves, `A` confirms, `B` goes back, `X` skips or leaves (campaign rewards, shop), `Y` deletes a save slot
- battle: d-pad or left stick moves the grid cursor, `A` acts on its tile, `LB`/`RB` step through the command card (arming that fighter), `LT`/`RT` change its tab, `X` upgrade, `Y` sell, `B` cancel, `Start` pause, `Back` ready / start the wave, right stick scrolls the map, `R3` jumps home

Phones and tablets (landscape; `client/src/ui/touch.ts`):
- tap a button to press it, hold it (~0.35 s) for its tooltip
- tap a slot, then tap a free tile twice (first tap previews, second builds); the slot stays armed until tapped again or a tap lands off the grid
- tap a unit to select it, empty ground to deselect; swipe up/down or tap the minimap for other lanes and kings; the end screen has PLAY AGAIN / MENU buttons
- name, room code and chat use a hidden DOM input over the field, so the on-screen keyboard opens; in the game the `C` button next to `O` opens the chat, in the lobby tap the CHAT heading
- installable as a PWA ("Add to home screen"): `client/public/manifest.webmanifest`, service worker `client/public/sw.js` (production builds only, one cache per build, solo games also start offline). Icons come from `node tools/make-icons.mjs`

## Desktop app (Windows)

`desktop/` wraps the client in Electron: solo games run without any server, online games connect to `https://legion.schleiweb.de`. It is a separate npm package (not a workspace), so Electron stays out of the server image.

```sh
npm --prefix desktop install   # once; downloads the Electron binary (~100 MB)
npm run desktop                # builds the client (vite --mode desktop) into desktop/app and starts the app
npm run desktop:dist           # NSIS installer + portable .exe in desktop/release (build on Windows)
npm run desktop:full           # the full game (needs the private full/ folder)
npm run desktop:dist:full      # its installer + portable .exe, in desktop/release-full as LegionPixel-Full-*
```

- The page is served from `app://legion/` (`desktop/src/main.cjs`); settings and name live in the app's localStorage under `%APPDATA%/Legion Pixel`, the window size in `window.json` there, the campaign's save slots in `saves/slot-N.json` (written beside the file and swapped in, the previous one stays as `.bak`).
- `desktop` and `desktop:dist` are always the free demo, also with `full/` on disk; the full game has its own scripts, folder and file names. Each script checks that `desktop/app` is the edition it is about to start or package (`desktop/scripts/check-edition.cjs`). Only files from `desktop/release` go to the free itch.io channel.
- Game server: OPTIONS → SERVER in the title menu (address or LAN IP such as `192.168.1.5:2567`, empty = official), or `--server=URL` on the command line, which wins.
- F11 or Alt+Enter toggles fullscreen (also OPTIONS → FULLSCREEN); no menu bar, so Ctrl+R/Ctrl+W do nothing. F12 opens the developer tools when run from source.
- The build is not code-signed: Windows SmartScreen warns on the first start ("More info" → "Run anyway").
- itch.io: `butler push desktop/release/LegionPixel-<version>-portable.exe <user>/<game>:windows` (butler from itch.io, logged in once with `butler login`).

## Hosting

The server can serve the built client itself (`CLIENT_DIR`), so one process on one port runs page and game:

```sh
npm run build -w @legion/client
cd server && CLIENT_DIR=../client/dist PORT=8080 npx tsx src/index.ts   # http://localhost:8080
```

The `Dockerfile` builds exactly that. Rooms live in memory, so run a single instance.

### At home (Cloudflare Tunnel)

Any always-on Linux box with Docker works, even behind CGNAT (Starlink): `cloudflared` only dials out, so no router port is opened and the home IP stays hidden.

1. Cloudflare Zero Trust → Networks → Tunnels → create a `cloudflared` tunnel, copy its token, and add a public hostname (e.g. `legion.example.com`) → service `http://legion:8080`.
2. On the box:

```sh
git clone <repo> && cd ai_legion_td
cp deploy/home/.env.example deploy/home/.env   # paste TUNNEL_TOKEN
docker compose -f deploy/home/compose.yml up -d --build
```

Updates: `git pull` and the same `up -d --build` (running games end, rooms live in memory), or `npm run deploy` from a dev machine with the SSH alias from `docs/hosting.md`. The game container runs as non-root on a read-only filesystem without capabilities and is only bound to `127.0.0.1`. Keep the host firewall closed to incoming traffic (e.g. `ufw default deny incoming`, SSH only over Tailscale).

## Credits

Graphics, sound effects and music: [Ninja Adventure Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by Pixel-boy & AAA (CC0). The music in `client/public/assets/ninja/Audio/Music` is eleven tracks from the pack's `Audio/Musics`, unchanged (Ogg Vorbis, loaded on first use). The sounds in `client/public/assets/ninja/Audio` are picks from the pack's `Audio/Sounds` and `Jingles`, converted to mono mp3 (`ffmpeg -i in.wav -ac 1 -ar 32000 -b:a 56k out.mp3`).
