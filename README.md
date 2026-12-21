# ✦ Palstar

A free, open-source Palworld companion for Windows: an in-game overlay plus a planner that reads your save.
Answer eight quick questions and it builds **your** plan: it puts the tools you need first, writes a
"Next up" list, and tunes its advice to how you play (solo or co-op, Hard or not, early game or endgame
min-maxing).

> Palstar is a fan project. It is not made by or affiliated with Pocketpair. Palworld is a trademark of
> Pocketpair, Inc. Palstar ships no game art: pals are shown as colored monograms, and the map is a grid
> unless you add your own map picture.

## What it does

| | |
|---|---|
| **Quick search overlay** | Press **Alt+K** in game. Type a pal, boss, passive or place, and a card appears over the game: weaknesses, the pals you own that counter it, work levels, and where its alpha spawns (with the distance from you in live mode). |
| **Your plan** | The first-run questions (stage, top 3 goals, co-op or solo, Hard mode, mods OK, how much overlay, your favorite pals) decide the order of the tools and a checklist of next steps. Change your answers any time. |
| **Passive breeding planner** | Pick a pal and up to 4 passives. Palstar searches **your own pals** for the pairings with the fewest expected eggs, in one or two steps, with the real inheritance odds (Special Cake too). It also has routes from any pal to any other, a parent calculator, and shareable plan codes. |
| **My pals** | Reads your world's save: every pal you own, with level, condensed stars, passives, IVs and where it is (party, palbox, base). It also lists the pals you are missing and reloads by itself when the game saves. Co-op hosts see everyone's pals. |
| **Bosses** | Tower bosses, raid bosses and alphas, each with what beats it and which of your pals to bring. On Hard it puts the element first. |
| **Map** | Fast travel, towers, alphas and dungeons in the game's own coordinates. Use "Go to x, y", or add a map picture for terrain. |
| **Live minimap** (optional) | A tiny read-only mod (the Palstar Bridge) tells the overlay where you are, so a round minimap follows you and cards show distances. |
| **Help shape Palstar** | Vote for what to build next straight from the app. Votes are GitHub issues with the `vote` label, and the most-voted get built first. [See the votes](https://github.com/Muzell0/Palstar/issues?q=is%3Aissue+label%3Avote+sort%3Areactions-%2B1-desc). |

### Hotkeys (change them in Settings)

| Key | |
|---|---|
| Alt+K | Search in game |
| Alt+C | Open Palstar |
| Alt+N | Show or hide Next up |
| Alt+V | Show or hide the minimap |

## Install

1. Download `Palstar-Setup-<version>.exe` from [Releases](https://github.com/Muzell0/Palstar/releases/latest) and run it.
   It updates itself from then on.
2. In Palworld, set **Display Mode** to **Borderless** (Fullscreen Windowed). A Windows overlay can't draw over true fullscreen.
3. Open Palstar (Alt+C), answer the questions, and pick your world on **My pals**. Steam worlds are found
   automatically under `%LOCALAPPDATA%\Pal\Saved\SaveGames`.

Windows SmartScreen may warn about an unsigned app. Click **More info**, then **Run anyway**.

### Live minimap (optional)

Palworld 1.x has a built-in mod loader. In Palstar, open **Settings > Live mode** and click **Install**. Then:

1. Subscribe to **UE4SS Experimental (Palworld)** on the Steam Workshop.
2. In Palworld, open **Options > Mod Management** and switch on UE4SS and Palstar Bridge.
3. Restart the game. The sidebar shows **Live: in game** once it works.

The bridge only *reads* your position, facing and map markers, and writes them to
`%LOCALAPPDATA%\Palstar\live.json`. It changes nothing in the game or your save. It runs on your PC only, so
it works in co-op and on dedicated servers too. The source is [`mod/PalstarBridge/Scripts/main.lua`](mod/PalstarBridge/Scripts/main.lua).

## Compared with paid overlays

Palstar covers the same everyday jobs as the paid Palworld overlays (search, counters, a minimap, breeding)
and adds:

- planning against the pals you actually own,
- a plan built from your answers,
- votes on what to build next.

It does not have mission walkthroughs or habitat maps yet (vote for them!), and it doesn't read Xbox app saves yet.

## Development

```bash
npm install
npm start                  # run the app
npm run check              # syntax and data checks
npm test                   # core logic, save reader, live file, and the Lua mod in a VM
npm run build-data         # rebuild data/ from the pinned sources
npm run dist               # build the Windows installer
```

`PALSTAR_SMOKE=tour PALSTAR_TOUR=<dir> PALSTAR_WORLD=<world folder>` clicks through every page and
the overlay and saves screenshots. CI runs it on every push.

Layout:
- `src/core`: game logic (breeding, passives, elements, plan, search). Pure, and tested.
- `src/save`: the save reader (zlib and Oodle, GVAS).
- `src/main`: Electron main process.
- `src/ui`: the hub window and the overlay.
- `mod/`: the UE4SS bridge.

## Credits and licenses

Palstar is GPL-3.0-or-later (see [LICENSE](LICENSE)). It builds on:

- [PalCalc](https://github.com/tylercamp/palcalc) by tylercamp (MIT): breeding table and pal data.
- [Palworld Save Pal](https://github.com/oMaN-Rod/palworld-save-pal) by oMaN-Rod (GPL-3.0): passives, map points, boss data and a test save.
- [ooz-wasm](https://www.npmjs.com/package/ooz-wasm) (GPL-3.0): Oodle decompression for 1.x saves.
- [palworld-save-tools](https://github.com/cheahjs/palworld-save-tools) by cheahjs (MIT): save format reference and a test save.
- [PalNav](https://github.com/jacob-sabella/palnav) by jacob-sabella (MIT): the safe UE4SS patterns the bridge follows.

Details are in [NOTICE.md](NOTICE.md).
